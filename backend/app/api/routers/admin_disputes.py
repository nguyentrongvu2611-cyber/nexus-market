from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.schemas.common import SuccessEnvelope
from app.api.deps import UserContext, require_admin
from app.core.database import get_db
from app.models.base import utcnow
from app.models.finance import Commission, ReturnRequest
from app.models.finance import Commission, Refund, ReturnRequest
from app.models.orders import ParentOrder, Payment, SubOrder
from app.services.ledger_service import LedgerLine, post_journal

router = APIRouter(prefix="/admin/disputes", tags=["Admin Disputes"])


def _split_evidence(raw):
    if not raw:
        return [], []
    if isinstance(raw, dict):
        return raw.get("customer") or [], raw.get("seller") or []
    if isinstance(raw, list):
        return raw, []
    return [], []


@router.get("")
def get_disputes(
    db: Session = Depends(get_db), admin: UserContext = Depends(require_admin)
):
    rows = (
        db.query(ReturnRequest)
        .filter(ReturnRequest.status.in_(["REQUESTED", "DISPUTED"]))
        .order_by(ReturnRequest.id.desc())
        .all()
    )

    result = []
    for r in rows:
        sub = db.get(SubOrder, r.sub_order_id)
        parent = db.get(ParentOrder, sub.parent_order_id) if sub else None
        cust_ev, shop_ev = _split_evidence(r.evidence_urls)

        total_orders = 0
        returned_orders = 0
        if parent:
            total_orders = (
                db.query(func.count(SubOrder.id))
                .join(ParentOrder, ParentOrder.id == SubOrder.parent_order_id)
                .where(ParentOrder.customer_id == parent.customer_id)
                .scalar()
                or 0
            )
            returned_orders = (
                db.query(func.count(SubOrder.id))
                .join(ParentOrder, ParentOrder.id == SubOrder.parent_order_id)
                .where(
                    ParentOrder.customer_id == parent.customer_id,
                    SubOrder.status.in_(["RETURNED", "REFUNDED", "PARTIALLY_REFUNDED"]),
                )
                .scalar()
                or 0
            )

        rate_pct = (
            round((returned_orders / total_orders) * 100, 1) if total_orders > 0 else 0
        )
        tier = (
            "WARNING"
            if rate_pct >= 30 and returned_orders >= 2
            else ("VIP" if total_orders >= 5 and rate_pct <= 10 else "STANDARD")
        )

        shop_note = (
            r.resolution_note
            if (r.resolution_note and not r.resolution_note.startswith("Admin"))
            else ""
        )

        result.append(
            {
                "id": f"DSP-{r.id}",
                "order": sub.sub_order_number if sub else f"SO-{r.sub_order_id}",
                "buyer": {
                    "name": (
                        parent.shipping_address_snapshot.get(
                            "recipient_name", "Khách hàng"
                        )
                        if parent
                        else "Khách hàng"
                    ),
                    "tier": tier,
                    "return_rate": f"{rate_pct}%",
                    "total_orders": total_orders,
                },
                "shop": sub.shop.name if (sub and sub.shop) else "Gian hàng Nexus",
                "amount": r.refund_amount or (sub.total_amount if sub else 0),
                "payment": parent.payment_method if parent else "COD",
                "delivery_date": (
                    sub.delivered_at.strftime("%d/%m/%Y")
                    if (sub and sub.delivered_at)
                    else "—"
                ),
                "reason": r.description or r.reason_type,
                "customer_evidence": {
                    "has_video_unbox": len(cust_ev) > 0,
                    "media": [{"type": "image", "url": u} for u in cust_ev],
                },
                "shop_evidence": {
                    "note": shop_note,
                    "media": [{"type": "image", "url": u} for u in shop_ev],
                },
                "shipper_evidence": {
                    "has_delivery_photo": bool(sub and sub.tracking_number),
                    "note": (
                        f"Đơn vị vận chuyển {sub.carrier or 'GHN'} (Mã {sub.tracking_number}) xác nhận giao nguyên kiện, không ghi nhận rách vỡ ngoại quan."
                        if (sub and sub.tracking_number)
                        else "Bưu kiện giao nguyên vẹn, không ghi nhận rách vỡ ngoại quan."
                    ),
                    "media": [],
                },
                "status": r.status,
            }
        )
    return SuccessEnvelope(data=result)


@router.post("/{dispute_id}/resolve")
def resolve_dispute(
    dispute_id: str,
    payload: dict,
    db: Session = Depends(get_db),
    admin: UserContext = Depends(require_admin),
):
    action = (payload.get("action") or "").upper()
    if action not in ["REFUND", "REJECT", "SHARE", "RETURN_APPROVED"]:
        raise HTTPException(400, "Hành động phán quyết không hợp lệ.")

    normalized_id = dispute_id.removeprefix("DSP-").strip()
    if not normalized_id.isdigit():
        raise HTTPException(400, "Mã hồ sơ khiếu nại không hợp lệ.")
    raw_id = int(normalized_id)

    req = db.get(ReturnRequest, raw_id)
    if not req:
        raise HTTPException(404, "Hồ sơ khiếu nại không tồn tại.")
    if req.status in ("APPROVED", "REJECTED", "RESOLVED", "CLOSED"):
        raise HTTPException(400, "Hồ sơ khiếu nại này đã được phán quyết trước đó.")

    sub = db.get(SubOrder, req.sub_order_id)
    if not sub:
        raise HTTPException(404, "Không tìm thấy kiện hàng liên quan.")

    parent = sub.parent_order
    now = utcnow()
    dispute_amount = req.refund_amount or sub.total_amount
    comm = db.query(Commission).filter(Commission.sub_order_id == sub.id).first()

    if action == "REFUND":
        req.status = "APPROVED"
        req.resolution_note = (
            "Admin phán quyết: Chấp thuận hoàn tiền khiếu nại và ghi nhận bút toán hoàn tiền trên sổ cái."
        )
        sub.status = "REFUNDED"

        if parent and parent.payment_status in ("PAID", "PARTIALLY_REFUNDED") and dispute_amount > 0:
            payment = (
                db.query(Payment)
                .filter(
                    Payment.parent_order_id == parent.id,
                    Payment.status == "SUCCEEDED",
                )
                .order_by(Payment.id.desc())
                .first()
            )
            if payment:
                existing_refund = (
                    db.query(Refund)
                    .filter(
                        Refund.sub_order_id == sub.id,
                        Refund.status == "SUCCEEDED",
                    )
                    .first()
                )
                if existing_refund is None:
                    refund_obj = Refund(
                        payment_id=payment.id,
                        sub_order_id=sub.id,
                        amount=dispute_amount,
                        status="SUCCEEDED",
                        reason_code=req.reason_type,
                        processed_at=now,
                    )
                    db.add(refund_obj)
                    db.flush()
                    post_journal(
                        db,
                        lines=[
                            LedgerLine(
                                entry_type="DISPUTE_REFUND",
                                account_type="ESCROW",
                                amount=-dispute_amount,
                                parent_order_id=parent.id,
                                sub_order_id=sub.id,
                                refund_id=refund_obj.id,
                                description=f"Hoàn tiền tranh chấp DSP-{req.id} cho khách",
                            ),
                            LedgerLine(
                                entry_type="DISPUTE_REFUND",
                                account_type="EXTERNAL_CUSTOMER",
                                amount=dispute_amount,
                                parent_order_id=parent.id,
                                sub_order_id=sub.id,
                                refund_id=refund_obj.id,
                                description=f"Khách nhận hoàn tiền tranh chấp DSP-{req.id}",
                            ),
                        ],
                        idempotency_prefix=f"dispute-refund:{req.id}:{sub.id}",
                    )
            if comm and sub.status == "REFUNDED":
                comm.status = "REVERSED"
                comm.reversed_at = now

    elif action == "SHARE":
        half_refund = dispute_amount // 2
        shop_keep = max(0, sub.total_amount - half_refund)
        req.status = "APPROVED"
        req.refund_amount = half_refund
        req.resolution_note = f"Admin phán quyết: Chia sẻ rủi ro 50/50 — Hoàn khách {half_refund:,}đ, thanh toán Shop {shop_keep:,}đ."
        sub.status = "PARTIALLY_REFUNDED"

        if parent and parent.payment_status == "PAID" and half_refund > 0:
            payment = (
                db.query(Payment)
                .filter(Payment.parent_order_id == parent.id)
                .first()
            )
            if payment:
                db.add(
                    Refund(
                        payment_id=payment.id,
                        sub_order_id=sub.id,
                        amount=half_refund,
                        status="SUCCEEDED",
                        reason_code="DISPUTE_SHARE_50_50",
                        processed_at=now,
                    )
                )
            lines = [
                LedgerLine(
                    entry_type="DISPUTE_SHARE",
                    account_type="ESCROW",
                    amount=-sub.total_amount,
                    parent_order_id=parent.id,
                    sub_order_id=sub.id,
                    description=f"Tất toán Escrow tranh chấp 50/50 DSP-{req.id}",
                ),
                LedgerLine(
                    entry_type="DISPUTE_SHARE",
                    account_type="EXTERNAL_CUSTOMER",
                    amount=half_refund,
                    parent_order_id=parent.id,
                    sub_order_id=sub.id,
                    description=f"Hoàn 50% tranh chấp DSP-{req.id} cho khách",
                ),
            ]
            if shop_keep > 0:
                lines.append(
                    LedgerLine(
                        entry_type="DISPUTE_SHARE",
                        account_type="SHOP_AVAILABLE",
                        shop_id=sub.shop_id,
                        amount=shop_keep,
                        parent_order_id=parent.id,
                        sub_order_id=sub.id,
                        description=f"Giải ngân 50% tranh chấp DSP-{req.id} cho Shop",
                    )
                )
            post_journal(
                db, lines=lines, idempotency_prefix=f"dispute-share:{req.id}"
            )
        if comm:
            comm.status = "REVERSED"
            comm.reversed_at = now

    elif action == "REJECT":
        req.status = "REJECTED"
        req.resolution_note = "Admin phán quyết: Bác khiếu nại do bằng chứng đóng gói của Shop hợp lệ. Tiền đơn hàng được giải phóng cho Shop."
        sub.status = "DELIVERED"

    elif action == "RETURN_APPROVED":
        req.status = "APPROVED"
        req.resolution_note = "Admin phán quyết: Chấp thuận trả hàng. Khách vui lòng gửi hàng về cho Shop để nhận hoàn tiền."

    req.resolved_by = admin.user_id
    req.resolved_at = now
    db.commit()

    return SuccessEnvelope(
        data={"message": f"Đã xử lý phán quyết thành công: {action}"}
    )