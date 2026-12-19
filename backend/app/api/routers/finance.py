from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import UserContext, require_admin, require_seller, require_seller_active
from app.core.database import get_db
from app.models.base import utcnow
from app.models.finance import Commission, Payout, ShopBalance, TransactionLedger
from app.models.orders import SubOrder
from app.schemas.common import SuccessEnvelope
from app.services.ledger_service import LedgerLine, post_journal
from app.services.order_service import complete_sub_order, release_commission

router = APIRouter(tags=["Finance & Payouts"])


class PayoutRequestPayload(BaseModel):
    amount: int = Field(gt=0)
    bank_account: dict


@router.get("/seller/finance")
def get_seller_finance(
    ctx: UserContext = Depends(require_seller),
    db: Session = Depends(get_db),
):
    sb = db.get(ShopBalance, ctx.shop.id)
    payouts = db.scalars(
        select(Payout)
        .where(Payout.shop_id == ctx.shop.id)
        .order_by(Payout.id.desc())
        .limit(30)
    ).all()
    return SuccessEnvelope(
        data={
            "balance": {
                "pending_amount": sb.pending_amount if sb else 0,
                "available_amount": sb.available_amount if sb else 0,
                "lifetime_earned_amount": sb.lifetime_earned_amount if sb else 0,
                "lifetime_paid_out_amount": sb.lifetime_paid_out_amount if sb else 0,
                "is_payout_frozen": bool(sb.is_payout_frozen) if sb else False,
            },
            "payouts": [
                {
                    "id": p.id,
                    "amount": p.amount,
                    "status": p.status,
                    "bank_account_snapshot": p.bank_account_snapshot,
                    "requested_at": p.requested_at.isoformat(),
                    "processed_at": p.processed_at.isoformat() if p.processed_at else None,
                }
                for p in payouts
            ],
        }
    )


@router.post("/seller/finance/settle-now")
def settle_seller_finance_now(
    ctx: UserContext = Depends(require_seller),
    db: Session = Depends(get_db),
):
    delivered_ids = db.scalars(
        select(SubOrder.id).where(
            SubOrder.shop_id == ctx.shop.id,
            SubOrder.status == "DELIVERED",
        )
    ).all()

    completed_count = 0
    for sid in delivered_ids:
        try:
            complete_sub_order(db, sid, actor_id=ctx.user_id, force=True)
            completed_count += 1
        except Exception:
            db.rollback()

    comms = db.scalars(
        select(Commission).where(
            Commission.shop_id == ctx.shop.id,
            Commission.status == "CONFIRMED",
            Commission.released_at.is_(None),
        )
    ).all()

    released_count = 0
    for c in comms:
        c.release_at = utcnow()
        db.commit()
        try:
            release_commission(db, c.id, actor_id=ctx.user_id)
            released_count += 1
        except Exception:
            db.rollback()

    return SuccessEnvelope(
        data={
            "completed_orders": completed_count,
            "released_commissions": released_count,
            "message": f"Đã đối soát {completed_count} đơn và kết chuyển {released_count} khoản sang Sổ chính!",
        }
    )


@router.post("/seller/payouts")
def request_payout(
    payload: PayoutRequestPayload,
    ctx: UserContext = Depends(require_seller_active),
    db: Session = Depends(get_db),
):
    sb = db.scalar(
        select(ShopBalance)
        .where(ShopBalance.shop_id == ctx.shop.id)
        .with_for_update()
    )
    if not sb or sb.available_amount < payload.amount:
        raise HTTPException(
            status_code=400, detail="Số dư khả dụng không đủ để rút."
        )
    if sb.is_payout_frozen:
        raise HTTPException(
            status_code=403, detail="Ví gian hàng đang bị tạm khóa rút tiền."
        )

    sb.available_amount -= payload.amount
    sb.version += 1

    payout = Payout(
        shop_id=ctx.shop.id,
        amount=payload.amount,
        status="REQUESTED",
        bank_account_snapshot=payload.bank_account,
    )
    db.add(payout)
    db.commit()
    db.refresh(payout)
    return SuccessEnvelope(data={"id": payout.id, "status": payout.status})


@router.get("/admin/payouts")
def admin_list_payouts(
    status: str = None,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    stmt = select(Payout).order_by(Payout.id.desc()).limit(100)
    if status:
        stmt = stmt.where(Payout.status == status)
    rows = db.scalars(stmt).all()
    from app.models.marketplace import Shop
    shop_ids = list({p.shop_id for p in rows})
    shop_map = {}
    if shop_ids:
        for s in db.scalars(select(Shop).where(Shop.id.in_(shop_ids))).all():
            shop_map[s.id] = s.name
    return SuccessEnvelope(
        data=[
            {
                "id": p.id,
                "shop_id": p.shop_id,
                "shop_name": shop_map.get(p.shop_id) or f"Shop #{p.shop_id}",
                "amount": p.amount,
                "status": p.status,
                "bank_account_snapshot": p.bank_account_snapshot,
                "requested_at": p.requested_at.isoformat(),
                "processed_at": p.processed_at.isoformat() if p.processed_at else None,
            }
            for p in rows
        ]
    )


@router.post("/admin/payouts/{payout_id}/approve")
def admin_approve_payout(
    payout_id: int,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    payout = db.scalar(
        select(Payout).where(Payout.id == payout_id).with_for_update()
    )
    if not payout or payout.status != "REQUESTED":
        raise HTTPException(
            status_code=400, detail="Yêu cầu rút tiền không hợp lệ."
        )

    sb = db.scalar(
        select(ShopBalance)
        .where(ShopBalance.shop_id == payout.shop_id)
        .with_for_update()
    )
    jid = post_journal(
        db,
        lines=[
            LedgerLine(
                entry_type="PAYOUT_PAID",
                account_type="SHOP_AVAILABLE",
                amount=-payout.amount,
                shop_id=payout.shop_id,
                payout_id=payout.id,
                description=f"Giải ngân payout #{payout.id}",
            ),
            LedgerLine(
                entry_type="PAYOUT_PAID",
                account_type="EXTERNAL_PAYOUT",
                amount=payout.amount,
                shop_id=payout.shop_id,
                payout_id=payout.id,
                description=f"Chuyển khoản ngân hàng payout #{payout.id}",
            ),
        ],
        idempotency_prefix=f"payout:{payout.id}",
    )

    payout.status = "PAID"
    payout.journal_id = str(jid)
    payout.processed_at = utcnow()
    if sb:
        sb.lifetime_paid_out_amount += payout.amount
        sb.version += 1

    db.commit()
    return SuccessEnvelope(data={"message": "Đã duyệt chi trả thành công."})


@router.post("/admin/payouts/{payout_id}/reject")
def admin_reject_payout(
    payout_id: int,
    db: Session = Depends(get_db),
    admin=Depends(require_admin),
):
    payout = db.scalar(
        select(Payout).where(Payout.id == payout_id).with_for_update()
    )
    if not payout or payout.status != "REQUESTED":
        raise HTTPException(
            status_code=400, detail="Yêu cầu rút tiền không hợp lệ hoặc đã được xử lý."
        )
    sb = db.scalar(
        select(ShopBalance)
        .where(ShopBalance.shop_id == payout.shop_id)
        .with_for_update()
    )
    if sb:
        sb.available_amount += payout.amount
        sb.version += 1
    payout.status = "REJECTED"
    payout.processed_at = utcnow()
    db.commit()
    return SuccessEnvelope(data={"message": "Đã từ chối yêu cầu rút tiền và hoàn lại số dư khả dụng cho Shop."})


@router.get("/seller/ledgers")
def get_seller_ledgers(
    limit: int = 100,
    ctx: UserContext = Depends(require_seller),
    db: Session = Depends(get_db),
):
    sb = db.get(ShopBalance, ctx.shop.id)
    running_balances = {
        "SHOP_AVAILABLE": sb.available_amount if sb else 0,
        "SHOP_PENDING": sb.pending_amount if sb else 0,
    }

    rows = db.scalars(
        select(TransactionLedger)
        .where(
            TransactionLedger.shop_id == ctx.shop.id,
            TransactionLedger.account_type.in_(["SHOP_AVAILABLE", "SHOP_PENDING"]),
        )
        .order_by(TransactionLedger.id.desc())
        .limit(min(limit, 200))
    ).all()

    result = []
    for l in rows:
        acct = l.account_type
        bal_after = running_balances.get(acct, 0)
        # Số dư trước biến động này = Số dư sau biến động - lượng biến động
        running_balances[acct] = bal_after - (l.amount or 0)

        result.append(
            {
                "id": l.id,
                "journal_id": l.journal_id,
                "entry_type": l.entry_type,
                "account_type": acct,
                "sub_order_id": l.sub_order_id,
                "payout_id": l.payout_id,
                "amount": l.amount,
                "balance_after": bal_after,
                "description": l.description,
                "created_at": l.created_at.isoformat() if l.created_at else None,
            }
        )

    return SuccessEnvelope(data=result)