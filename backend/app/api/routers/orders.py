from __future__ import annotations
from sqlalchemy import select
from typing import Optional

from fastapi import APIRouter, Depends, Header, Query, status, HTTPException
from sqlalchemy.orm import Session
from app.services.order_service import complete_sub_order
from app.api.deps import UserContext, require_customer, get_user_context
from app.core.database import get_db
from app.core.exceptions import APIError
from app.models.finance import ReturnRequest
from app.models.orders import SubOrder
from app.schemas.common import Meta, SuccessEnvelope
from app.schemas.orders import (
    CancelSubOrderResponse,
    CheckoutRequest,
    CheckoutResponse,
    CheckoutVoucherEvalRequest,
    CommissionResponse,
    OrderItemPreview,
    ParentOrderListItem,
    ParentOrderResponse,
    PreviewVoucherRequest,
    PreviewVoucherResponse,
    RefundResponse,
    SubOrderSummary,
)
from app.services import checkout_service, order_service
from app.services.checkout_service import _build_response
from app.services.order_service import cancel_sub_order
from app.models.orders import ParentOrder, SubOrder
from app.models.finance import ReturnRequest, TransactionLedger
from app.models.base import utcnow
router = APIRouter(prefix="/orders", tags=["Orders"])


@router.post(
    "/preview-voucher",
    response_model=SuccessEnvelope[PreviewVoucherResponse],
    summary="Kiểm tra mã giảm giá của Shop và tính số tiền được giảm",
)
def preview_voucher(
    payload: PreviewVoucherRequest,
    ctx: UserContext = Depends(require_customer),
    db: Session = Depends(get_db),
):
    result = checkout_service.preview_shop_voucher(
        db=db, customer_id=ctx.user_id, request=payload
    )
    return SuccessEnvelope(data=result)


@router.post("/checkout-vouchers")
def get_checkout_vouchers(
    payload: CheckoutVoucherEvalRequest,
    ctx: UserContext = Depends(require_customer),
    db: Session = Depends(get_db),
):
    result = checkout_service.evaluate_checkout_vouchers(
        db=db, customer_id=ctx.user_id, request=payload
    )
    return SuccessEnvelope(data=result)


@router.post(
    "",
    response_model=SuccessEnvelope[CheckoutResponse],
    status_code=status.HTTP_201_CREATED,
    summary="Checkout – tạo 1 Parent Order + N Sub-orders (atomic)",
)
def checkout(
    payload: CheckoutRequest,
    idempotency_key: str = Header(
        ..., alias="Idempotency-Key", min_length=8, max_length=64
    ),
    ctx: UserContext = Depends(require_customer),
    db: Session = Depends(get_db),
):
    pay_method = str(getattr(payload, "payment_method", "") or "").upper()
    MAX_ITEM_QTY = 20
    MAX_TOTAL_ORDER_QTY = 20 if pay_method == "COD" else 50

    total_qty = 0
    for it in getattr(payload, "items", []) or []:
        qty = int(getattr(it, "quantity", 0) or 0)
        if qty < 1 or qty > MAX_ITEM_QTY:
            raise APIError(
                "MAX_QUANTITY_EXCEEDED",
                f"Mỗi lần đặt hàng chỉ cho phép tối đa {MAX_ITEM_QTY} sản phẩm cho mỗi mặt hàng.",
                status_code=400,
            )
        total_qty += qty
    if total_qty > MAX_TOTAL_ORDER_QTY:
        raise APIError(
            "MAX_ORDER_QUANTITY_EXCEEDED",
            f"Tổng số lượng sản phẩm trong một lần đặt tối đa là {MAX_TOTAL_ORDER_QTY} món (20 món với COD, 50 món với Ví Nexus).",
            status_code=400,
        )

    # Nghiệp vụ Anti-Spam & Anti-Hoarding (chống tách đơn gom hàng / khóa kho ảo)
    from datetime import timedelta
    from sqlalchemy import text as _sql_text

    # 1. Giới hạn tốc độ tạo đơn: tối đa 3 đơn trong 5 phút
    five_mins_ago = utcnow() - timedelta(minutes=5)
    recent_orders_cnt = db.execute(
        _sql_text('''
            SELECT COUNT(*) FROM parent_orders
            WHERE customer_id = :cid
              AND created_at >= :since
              AND UPPER(COALESCE(status, '')) NOT IN ('CANCELLED', 'CANCELED')
        '''),
        {"cid": ctx.user_id, "since": five_mins_ago},
    ).scalar() or 0
    if int(recent_orders_cnt) >= 3:
        raise APIError(
            "ORDER_RATE_LIMIT_EXCEEDED",
            "Bạn thao tác đặt hàng quá nhanh (tối đa 3 đơn trong 5 phút). Vui lòng thử lại sau ít phút.",
            status_code=429,
        )

    # 2. Tổng số lượng sản phẩm đang chờ xử lý/giao trên toàn tài khoản không vượt 60 món
    active_qty = db.execute(
        _sql_text('''
            SELECT COALESCE(SUM(oi.quantity), 0)
            FROM order_items oi
            JOIN sub_orders so ON so.id = oi.sub_order_id
            JOIN parent_orders po ON po.id = so.parent_order_id
            WHERE po.customer_id = :cid
              AND UPPER(COALESCE(so.status, '')) NOT IN ('COMPLETED', 'DELIVERED', 'CANCELLED', 'CANCELED', 'REFUNDED')
        '''),
        {"cid": ctx.user_id},
    ).scalar() or 0
    if int(active_qty) + total_qty > 60:
        raise APIError(
            "ACTIVE_ORDER_QUOTA_EXCEEDED",
            "Tài khoản của bạn đang có quá nhiều sản phẩm chờ giao (tối đa 60 món). Nếu cần mua sỉ số lượng lớn, vui lòng bấm 'Chat với Shop'.",
            status_code=400,
        )

    # 3. Nếu chọn thanh toán COD: tối đa 2 đơn COD đang treo và tổng không quá 20 món COD
    pay_method = str(getattr(payload, "payment_method", "") or "").upper()
    if pay_method == "COD":
        cod_stats = db.execute(
            _sql_text('''
                SELECT COUNT(DISTINCT po.id) AS order_cnt, COALESCE(SUM(oi.quantity), 0) AS item_cnt
                FROM parent_orders po
                JOIN sub_orders so ON so.parent_order_id = po.id
                JOIN order_items oi ON oi.sub_order_id = so.id
                WHERE po.customer_id = :cid
                  AND UPPER(COALESCE(po.payment_method, '')) = 'COD'
                  AND UPPER(COALESCE(so.status, '')) NOT IN ('COMPLETED', 'DELIVERED', 'CANCELLED', 'CANCELED', 'REFUNDED')
            '''),
            {"cid": ctx.user_id},
        ).mappings().first()
        cod_orders = int((cod_stats or {}).get("order_cnt") or 0)
        cod_items = int((cod_stats or {}).get("item_cnt") or 0)
        if cod_orders >= 2 or (cod_items + total_qty) > 20:
            raise APIError(
                "COD_LIMIT_EXCEEDED",
                "Đơn thanh toán khi nhận hàng (COD) chỉ hỗ trợ tối đa 2 đơn và 20 sản phẩm đang chờ giao. Vui lòng hoàn tất đơn cũ hoặc chọn thanh toán trả trước qua Ví Nexus.",
                status_code=400,
            )

    result = checkout_service.create_order(
        db=db,
        customer=ctx.user,
        request=payload,
        idempotency_key=idempotency_key,
    )
    return SuccessEnvelope(data=result)


@router.post("/{order_id}/pay", response_model=SuccessEnvelope[CheckoutResponse])
def pay_order(
    order_id: int,
    ctx: UserContext = Depends(require_customer),
    db: Session = Depends(get_db),
):
    result = checkout_service.pay_parent_order(
        db=db, customer_id=ctx.user_id, order_id=order_id
    )
    return SuccessEnvelope(data=result)


def _to_summary(
    sub: SubOrder, ret_req: Optional[ReturnRequest] = None
) -> SubOrderSummary:
    previews = [
        OrderItemPreview(
            id=it.id,
            product_id=it.product_id,
            product_name=it.product_name_snapshot,
            sku=it.sku_snapshot,
            unit_price_amount=it.unit_price_amount,
            line_net_amount=it.line_net_amount,
            quantity=it.quantity,
            image_url=it.image_snapshot,
        )
        for it in sub.items
    ]
    return SubOrderSummary(
        id=sub.id,
        sub_order_number=sub.sub_order_number,
        shop={
            "id": sub.shop.id,
            "name": sub.shop.name,
            "slug": sub.shop.slug,
        },
        status=sub.status,
        total_amount=sub.total_amount,
        carrier=sub.carrier,
        tracking_number=sub.tracking_number,
        items_preview=previews,
        can_cancel=sub.status in ("AWAITING_PAYMENT", "CONFIRMED"),
        can_return=(sub.status == "DELIVERED" and ret_req is None),
        return_request=(
            {
                "id": ret_req.id,
                "status": ret_req.status,
                "reason_type": ret_req.reason_type,
                "description": ret_req.description,
                "refund_amount": ret_req.refund_amount,
                "resolution_note": ret_req.resolution_note,
                "created_at": (
                    ret_req.created_at.isoformat() if ret_req.created_at else None
                ),
            }
            if ret_req
            else None
        ),
    )


@router.get("", response_model=SuccessEnvelope[list[ParentOrderListItem]])
def list_my_orders(
    status_filter: Optional[str] = Query(default=None, alias="status"),
    cursor: Optional[str] = Query(default=None),
    limit: int = Query(default=20, ge=1, le=50),
    ctx: UserContext = Depends(require_customer),
    db: Session = Depends(get_db),
):
    rows, next_cursor = order_service.list_customer_orders(
        db,
        customer_id=ctx.user_id,
        status=status_filter,
        cursor=cursor,
        limit=limit,
    )

    all_sub_ids = [s.id for o in rows for s in o.sub_orders]
    ret_map: dict[int, ReturnRequest] = {}
    if all_sub_ids:
        ret_rows = (
            db.query(ReturnRequest)
            .filter(ReturnRequest.sub_order_id.in_(all_sub_ids))
            .order_by(ReturnRequest.id.asc())
            .all()
        )
        for r in ret_rows:
            ret_map[r.sub_order_id] = r

    data = [
        ParentOrderListItem(
            id=o.id,
            order_number=o.order_number,
            status=o.status,
            payment_status=o.payment_status,
            payment_method=o.payment_method,
            grand_total_amount=o.grand_total_amount,
            sub_order_count=o.sub_order_count,
            created_at=o.created_at,
            sub_orders=[_to_summary(s, ret_map.get(s.id)) for s in o.sub_orders],
        )
        for o in rows
    ]
    return SuccessEnvelope(data=data, meta=Meta(cursor=next_cursor, limit=limit))

@router.get("/my-wallet")
def get_customer_wallet(
    ctx: UserContext = Depends(require_customer),
    db: Session = Depends(get_db),
):
    ledger_rows = (
        db.query(TransactionLedger, SubOrder, ParentOrder)
        .outerjoin(ParentOrder, ParentOrder.id == TransactionLedger.parent_order_id)
        .outerjoin(SubOrder, SubOrder.id == TransactionLedger.sub_order_id)
        .filter(
            TransactionLedger.account_type == "EXTERNAL_CUSTOMER",
        )
        .order_by(TransactionLedger.id.desc())
        .all()
    )

    history = []
    seen_sub_ids = set()
    available_balance = 0
    total_refunded = 0
    total_withdrawn = 0

    for led, sub, parent in ledger_rows:
        amt = led.amount or 0
        idem = led.idempotency_key or ""
        is_withdraw = idem.startswith(f"user-withdraw:{ctx.user_id}:")
        is_deposit = idem.startswith(f"user-deposit:{ctx.user_id}:")
        is_refund = bool(
            parent
            and parent.customer_id == ctx.user_id
            and amt > 0
        )
        is_wallet_pay = bool(
            parent
            and parent.customer_id == ctx.user_id
            and parent.payment_method == "NEXUS_WALLET"
            and amt < 0
        )
        if not (is_withdraw or is_deposit or is_refund or is_wallet_pay):
            continue

        available_balance += amt
        if is_refund:
            total_refunded += amt
        elif is_withdraw:
            total_withdrawn += abs(amt)

        if sub:
            seen_sub_ids.add(sub.id)

        tx_type = (
            "DEPOSIT_IN"
            if is_deposit
            else ("REFUND_IN" if amt > 0 else ("PAYMENT_OUT" if is_wallet_pay else "WITHDRAW_OUT"))
        )
        history.append(
            {
                "id": f"LED-{led.id}",
                "type": tx_type,
                "reference_type": "WALLET_DEPOSIT" if is_deposit else ("ORDER_PAYMENT" if is_wallet_pay else None),
                "sub_order_number": (
                    "Nạp tiền Ví Nexus"
                    if is_deposit
                    else (
                        sub.sub_order_number
                        if sub
                        else (parent.order_number if parent else "Rút tiền Ví Nexus")
                    )
                ),
                "order_id": parent.id if parent else None,
                "shop_name": sub.shop.name if (sub and sub.shop) else "Ví Nexus Market",
                "amount": amt,
                "description": led.description
                or (
                    "Hoàn tiền vào Ví Nexus"
                    if amt > 0
                    else (
                        f"Thanh toán đơn {parent.order_number} bằng Ví Nexus"
                        if is_wallet_pay and parent
                        else "Rút tiền về tài khoản ngân hàng"
                    )
                ),
                "payment_method": parent.payment_method if parent else "BANK_TRANSFER",
                "created_at": led.created_at.isoformat() if led.created_at else None,
            }
        )

    # Bổ sung các đơn COD đã chốt REFUNDED qua khiếu nại (nếu chưa có bút toán sổ cái)
    cod_refunded_subs = (
        db.query(SubOrder, ParentOrder)
        .join(ParentOrder, ParentOrder.id == SubOrder.parent_order_id)
        .filter(
            ParentOrder.customer_id == ctx.user_id,
            SubOrder.status.in_(["REFUNDED", "PARTIALLY_REFUNDED"]),
        )
        .order_by(SubOrder.id.desc())
        .all()
    )
    for sub, parent in cod_refunded_subs:
        if sub.id in seen_sub_ids:
            continue
        rr = (
            db.query(ReturnRequest)
            .filter(ReturnRequest.sub_order_id == sub.id)
            .order_by(ReturnRequest.id.desc())
            .first()
        )
        amt = (rr.refund_amount if rr and rr.refund_amount else sub.total_amount) or 0
        available_balance += amt
        total_refunded += amt
        history.append(
            {
                "id": f"SUB-{sub.id}",
                "type": "REFUND_IN",
                "sub_order_number": sub.sub_order_number,
                "order_id": parent.id,
                "shop_name": sub.shop.name if sub.shop else "Gian hàng",
                "amount": amt,
                "description": (
                    rr.resolution_note
                    if (rr and rr.resolution_note)
                    else "Hoàn tiền khiếu nại đơn hàng vào Ví Nexus"
                ),
                "payment_method": parent.payment_method,
                "created_at": (
                    rr.resolved_at.isoformat()
                    if (rr and rr.resolved_at)
                    else (sub.updated_at.isoformat() if sub.updated_at else None)
                ),
            }
        )

    return SuccessEnvelope(
        data={
            "available_balance": max(0, available_balance),
            "total_refunded_amount": total_refunded,
            "total_withdrawn_amount": total_withdrawn,
            "transaction_count": len(history),
            "transactions": history,
        }
    )


@router.post("/my-wallet/withdraw")
def withdraw_customer_wallet(
    payload: dict,
    ctx: UserContext = Depends(require_customer),
    db: Session = Depends(get_db),
):
    amount = int(payload.get("amount") or 0)
    bank_label = (payload.get("bank_label") or "").strip()

    if amount < 10000:
        raise APIError(
            "INVALID_AMOUNT", "Số tiền rút tối thiểu là 10.000đ.", status_code=400
        )
    if not bank_label:
        raise APIError(
            "BANK_REQUIRED",
            "Vui lòng chọn hoặc nhập tài khoản ngân hàng nhận tiền.",
            status_code=400,
        )

    # Khóa dòng User để chống rút tiền đúp khi gửi request song song
    from app.models.identity import User
    db.commit()
    db.scalar(select(User).where(User.id == ctx.user_id).with_for_update())

    # Kiểm tra số dư khả dụng hiện tại
    wallet_res = get_customer_wallet(ctx=ctx, db=db)
    current_balance = wallet_res.data["available_balance"]
    if amount > current_balance:
        raise APIError(
            "INSUFFICIENT_BALANCE",
            f"Số dư khả dụng không đủ (tối đa {current_balance:,}đ).",
            status_code=400,
        )

    import uuid
    now = utcnow()
    db.add(
        TransactionLedger(
            journal_id=str(uuid.uuid4()),
            entry_type="PAYOUT_PAID",
            account_type="EXTERNAL_CUSTOMER",
            amount=-amount,
            idempotency_key=f"user-withdraw:{ctx.user_id}:{int(now.timestamp() * 1000)}",
            description=f"Rút tiền từ Ví Nexus về {bank_label}",
            created_at=now,
        )
    )
    db.commit()

    return SuccessEnvelope(
        data={"message": f"Đã rút thành công {amount:,}đ về {bank_label}!"}
    )

@router.post("/my-wallet/deposit")
def deposit_my_wallet(
    payload: dict,
    ctx: UserContext = Depends(require_customer),
    db: Session = Depends(get_db),
):
    amount = int(payload.get("amount") or 0)
    if amount < 10000:
        raise APIError(
            "INVALID_AMOUNT", "Số tiền nạp tối thiểu là 10.000đ.", status_code=400
        )
    if amount > 100_000_000:
        raise APIError(
            "INVALID_AMOUNT",
            "Số tiền nạp tối đa mỗi lần là 100.000.000đ.",
            status_code=400,
        )

    ref_code = (
        payload.get("ref_code")
        or f"NAP{ctx.user_id}{int(utcnow().timestamp()) % 100000}"
    ).strip()

    import uuid
    now = utcnow()
    db.add(
        TransactionLedger(
            journal_id=str(uuid.uuid4()),
            entry_type="WALLET_DEPOSIT",
            account_type="EXTERNAL_CUSTOMER",
            amount=amount,
            idempotency_key=f"user-deposit:{ctx.user_id}:{int(now.timestamp() * 1000)}",
            description=f"Nạp tiền vào Ví Nexus qua VietQR (Mã GD: {ref_code})",
            created_at=now,
        )
    )
    db.commit()

    return SuccessEnvelope(
        data={
            "message": f"Đã nạp thành công {amount:,}đ vào Ví Nexus!".replace(",", "."),
        }
    )

@router.get("/{order_id}", response_model=SuccessEnvelope[ParentOrderResponse])
def get_my_order(
    order_id: int,
    ctx: UserContext = Depends(require_customer),
    db: Session = Depends(get_db),
):
    order = order_service.get_customer_order(
        db, customer_id=ctx.user_id, order_id=order_id
    )
    resp = _build_response(db, order).parent_order
    return SuccessEnvelope(data=resp)


@router.post(
    "/{parent_id}/sub-orders/{sub_id}/cancel",
    response_model=SuccessEnvelope[CancelSubOrderResponse],
)
def customer_cancel_sub_order(
    parent_id: int,
    sub_id: int,
    payload: dict = None,
    ctx: UserContext = Depends(require_customer),
    db: Session = Depends(get_db),
):
    sub = db.get(SubOrder, sub_id)
    if sub is None or sub.parent_order_id != parent_id:
        raise APIError(
            "SUB_ORDER_NOT_FOUND", "Sub-order không tồn tại.", status_code=404
        )

    result = cancel_sub_order(
        db,
        sub_order_id=sub_id,
        cancelled_by_type="CUSTOMER",
        reason_code="CUSTOMER_REQUEST",
        actor_id=ctx.user_id,
        require_customer_id=ctx.user_id,
    )
    sub_after = result["sub_order"]
    refund = result["refund"]
    commission = result["commission"]
    return SuccessEnvelope(
        data=CancelSubOrderResponse(
            sub_order_id=sub_after.id,
            status=sub_after.status,
            cancelled_at=sub_after.cancelled_at,
            refund=(
                RefundResponse(
                    id=refund.id,
                    payment_id=refund.payment_id,
                    sub_order_id=refund.sub_order_id,
                    amount=refund.amount,
                    status=refund.status,
                    reason_code=refund.reason_code,
                    provider_refund_id=refund.provider_refund_id,
                    created_at=refund.created_at,
                    processed_at=refund.processed_at,
                )
                if refund
                else None
            ),
            commission=(
                CommissionResponse(
                    id=commission.id,
                    sub_order_id=commission.sub_order_id,
                    shop_id=commission.shop_id,
                    commission_base_amount=commission.commission_base_amount,
                    rate_snapshot=float(commission.rate_snapshot),
                    commission_amount=commission.commission_amount,
                    shop_net_amount=commission.shop_net_amount,
                    status=commission.status,
                    confirmed_at=commission.confirmed_at,
                    release_at=commission.release_at,
                    released_at=commission.released_at,
                    reversed_at=commission.reversed_at,
                )
                if commission
                else None
            ),
        )
    )


@router.post(
    "/sub-orders/{sub_id}/return-request",
    response_model=SuccessEnvelope[dict],
    status_code=status.HTTP_201_CREATED,
)
def create_sub_order_return_request(
    sub_id: int,
    payload: dict,
    ctx: UserContext = Depends(require_customer),
    db: Session = Depends(get_db),
):
    sub = db.get(SubOrder, sub_id)
    if sub is None or sub.parent_order.customer_id != ctx.user_id:
        raise APIError(
            "SUB_ORDER_NOT_FOUND", "Không tìm thấy kiện hàng.", status_code=404
        )

    if sub.status not in ("DELIVERED", "RETURN_REQUESTED"):
        raise APIError(
            "INVALID_STATUS",
            f"Chỉ có thể yêu cầu trả hàng/hoàn tiền khi đơn đã giao (hiện tại: {sub.status}).",
            status_code=422,
        )

    existing = (
        db.query(ReturnRequest)
        .filter(
            ReturnRequest.sub_order_id == sub.id,
            ReturnRequest.status.in_(["REQUESTED", "DISPUTED", "APPROVED"]),
        )
        .first()
    )
    if existing:
        raise APIError(
            "RETURN_ALREADY_EXISTS",
            "Kiện hàng này đang có yêu cầu trả hàng/hoàn tiền chờ xử lý.",
            status_code=409,
        )

    reason_type = (payload.get("reason_type") or "DEFECTIVE").strip()
    description = (payload.get("description") or "").strip()
    evidence_urls = payload.get("evidence_urls") or []
    selected_item_ids = set(payload.get("item_ids") or [])

    # Nếu khách chọn món cụ thể thì tính tiền hoàn theo đúng line_net_amount của các món đó
    target_items = (
        [it for it in sub.items if it.id in selected_item_ids]
        if selected_item_ids
        else list(sub.items)
    )
    if not target_items:
        target_items = list(sub.items)

    is_full_return = len(target_items) == len(sub.items)
    items_net = sum(it.line_net_amount for it in target_items)

    # Chỉ hoàn phí ship khi trả TOÀN BỘ kiện hàng VÀ lỗi do Shop (không phải khách đổi ý)
    if is_full_return and reason_type != "CHANGE_OF_MIND":
        refund_amount = sub.total_amount
    else:
        refund_amount = items_net

    item_names = ", ".join(
        f"{it.product_name_snapshot} (x{it.quantity})" for it in target_items
    )
    full_desc = f"[Món hoàn trả: {item_names}] {description}".strip()

    req = ReturnRequest(
        sub_order_id=sub.id,
        reason_type=reason_type,
        description=full_desc,
        evidence_urls={"customer": evidence_urls, "seller": []},
        refund_amount=refund_amount,
        status="REQUESTED",
    )
    sub.status = "RETURN_REQUESTED"

    db.add(req)
    db.commit()
    db.refresh(req)

    return SuccessEnvelope(
        data={
            "id": req.id,
            "sub_order_id": sub.id,
            "status": req.status,
            "refund_amount": req.refund_amount,
            "message": "Đã gửi yêu cầu trả hàng/hoàn tiền thành công.",
        }
    )

@router.post("/sub-orders/{sub_order_id}/complete")
def customer_complete_sub_order(
    sub_order_id: int,
    ctx: UserContext = Depends(require_customer),
    db: Session = Depends(get_db),
):
    # Kiểm tra quyền sở hữu kiện hàng của khách hàng hiện tại
    sub = db.get(SubOrder, sub_order_id)
    if not sub or not sub.parent_order or sub.parent_order.customer_id != ctx.user_id:
        raise APIError("SUB_ORDER_NOT_FOUND", "Không tìm thấy kiện hàng.", status_code=404)

    # force=True vì khách hàng chủ động xác nhận đã nhận hàng trước thời hạn 7 ngày
    res = complete_sub_order(db, sub_order_id, actor_id=ctx.user_id, force=True)
    return SuccessEnvelope(
        data={
            "id": res["sub_order"].id,
            "status": res["sub_order"].status,
            "message": "Đã xác nhận nhận hàng thành công!",
        }
    )

