from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import UserContext, require_seller, require_seller_active
from app.core.database import get_db
from app.core.exceptions import APIError
from app.models.base import utcnow
from app.models.catalog import ProductVariant
from app.models.orders import ParentOrder, Payment, SubOrder
from app.schemas.common import SuccessEnvelope
from app.services.ledger_service import LedgerLine, post_journal
from app.models.finance import Commission, Refund, ReturnRequest, ShopBalance
router = APIRouter(prefix="/seller/disputes", tags=["Seller Disputes"])


def _extract_customer_evidence(raw):
    if not raw:
        return []
    if isinstance(raw, dict):
        return raw.get("customer") or []
    if isinstance(raw, list):
        return raw
    return []


@router.get("")
def list_seller_disputes(
    ctx: UserContext = Depends(require_seller),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        select(ReturnRequest, SubOrder)
        .join(SubOrder, SubOrder.id == ReturnRequest.sub_order_id)
        .where(SubOrder.shop_id == ctx.shop.id)
        .order_by(ReturnRequest.id.desc())
    ).all()

    data = []
    for r, sub in rows:
        parent = sub.parent_order
        addr = (parent.shipping_address_snapshot or {}) if parent else {}
        data.append(
            {
                "id": r.id,
                "sub_order_id": sub.id,
                "sub_order_number": sub.sub_order_number,
                "sub_order_status": sub.status,
                "order_number": parent.order_number if parent else None,
                "payment_method": parent.payment_method if parent else "COD",
                "buyer_name": addr.get("recipient_name", "Khách hàng"),
                "buyer_phone": addr.get("phone", ""),
                "delivered_at": sub.delivered_at.isoformat() if sub.delivered_at else None,
                "items": [
                    {
                        "id": it.id,
                        "product_name": it.product_name_snapshot,
                        "sku": it.sku_snapshot,
                        "image_url": it.image_snapshot,
                        "quantity": it.quantity,
                        "unit_price_amount": it.unit_price_amount,
                        "line_net_amount": it.line_net_amount,
                    }
                    for it in sub.items
                ],
                "reason_type": r.reason_type,
                "description": r.description,
                "evidence_urls": _extract_customer_evidence(r.evidence_urls),
                "refund_amount": r.refund_amount or sub.total_amount,
                "status": r.status,
                "resolution_note": r.resolution_note,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
        )

    return SuccessEnvelope(data=data)


@router.post("/{dispute_id}/respond")
def respond_seller_dispute(
    dispute_id: int,
    payload: dict,
    ctx: UserContext = Depends(require_seller_active),
    db: Session = Depends(get_db),
):
    row = db.execute(
        select(ReturnRequest, SubOrder)
        .join(SubOrder, SubOrder.id == ReturnRequest.sub_order_id)
        .where(ReturnRequest.id == dispute_id, SubOrder.shop_id == ctx.shop.id)
    ).first()
    if not row:
        raise APIError(
            "DISPUTE_NOT_FOUND", "Không tìm thấy yêu cầu khiếu nại.", status_code=404
        )

    req, sub = row
    action = (payload.get("action") or "").upper()
    note = (payload.get("note") or "").strip()
    shop_evidence = payload.get("evidence_urls") or []
    now = utcnow()

    if action == "APPROVE":
        if req.status != "REQUESTED":
            raise APIError(
                "INVALID_STATUS", "Yêu cầu này đã được xử lý trước đó.", status_code=400
            )
        req.status = "APPROVED"
        req.resolution_note = (
            note
            or "Shop đồng ý nhận hàng hoàn. Đơn vị vận chuyển sẽ liên hệ thu hồi hàng hoàn."
        )
        req.resolved_at = now
        sub.status = "RETURN_REQUESTED"

    elif action == "CONFIRM_RECEIPT":
        if req.status != "APPROVED":
            raise APIError(
                "INVALID_STATUS",
                "Chỉ xác nhận nhận hàng hoàn sau khi đã chấp thuận trả hàng.",
                status_code=400,
            )
        if sub.status == "REFUNDED":
            raise APIError(
                "ALREADY_REFUNDED",
                "Kiện hàng này đã được hoàn tiền trước đó.",
                status_code=400,
            )

        refund_amt = req.refund_amount or sub.total_amount

        # Giữ req.status = "APPROVED" để tuân thủ chk_return_requests_status
        req.status = "APPROVED"
        req.resolution_note = (
            note
            or "Shop đã nhận lại hàng hoàn nguyên vẹn. Hệ thống đã hoàn tiền vào Ví Nexus của khách hàng."
        )
        req.resolved_at = now

        # Luôn dùng "REFUNDED" để tuân thủ CheckConstraint của sub_orders.status
        sub.status = "REFUNDED"

        # 1. Hoàn trả tồn kho cho các sản phẩm trong kiện hàng hoàn
        for it in sub.items:
            v_id = getattr(it, "product_variant_id", None)
            variant = db.get(ProductVariant, v_id) if v_id else None
            if variant is None and getattr(it, "sku_snapshot", None):
                variant = db.scalar(
                    select(ProductVariant).where(ProductVariant.sku == it.sku_snapshot)
                )
            if variant:
                variant.stock_quantity = (variant.stock_quantity or 0) + (
                    it.quantity or 0
                )

        # 2. Ghi sổ cái hoàn tiền vào Ví Nexus (EXTERNAL_CUSTOMER) & điều chỉnh Sổ tạm Shop
        parent = sub.parent_order
        comm = db.query(Commission).filter(Commission.sub_order_id == sub.id).first()
        sb = db.get(ShopBalance, sub.shop_id)

        if parent and parent.payment_status in ("PAID", "PARTIALLY_REFUNDED") and refund_amt > 0:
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
                        amount=refund_amt,
                        status="SUCCEEDED",
                        reason_code=req.reason_type,
                        processed_at=now,
                    )
                )

            # Nếu tiền đang nằm ở Sổ tạm của Shop (SHOP_PENDING) -> khấu trừ lại từ SHOP_PENDING & PLATFORM_REVENUE
            if comm and comm.status == "CONFIRMED" and comm.released_at is None and sb and sb.pending_amount > 0:
                # Thu hồi toàn bộ khoản tiền ròng đã ghi Sổ tạm của kiện hàng này (ví dụ 97.500đ)
                shop_deduct = min(sb.pending_amount, comm.shop_net_amount or refund_amt)
                diff_platform = shop_deduct - refund_amt  # phần chênh lệch ship/hoa hồng (22.500đ)

                lines = [
                    LedgerLine(
                        entry_type="COMPLETED_REFUND",
                        account_type="SHOP_PENDING",
                        amount=-shop_deduct,
                        shop_id=sub.shop_id,
                        parent_order_id=parent.id,
                        sub_order_id=sub.id,
                        description=f"Thu hồi doanh thu Sổ tạm do hoàn trả hàng #RET-{req.id}",
                    ),
                    LedgerLine(
                        entry_type="COMPLETED_REFUND",
                        account_type="EXTERNAL_CUSTOMER",
                        amount=refund_amt,
                        parent_order_id=parent.id,
                        sub_order_id=sub.id,
                        description=f"Hoàn tiền trả hàng #RET-{req.id} vào Ví Nexus",
                    ),
                ]
                if diff_platform != 0:
                    lines.append(
                        LedgerLine(
                            entry_type="COMPLETED_REFUND",
                            account_type="PLATFORM_REVENUE",
                            amount=diff_platform,
                            parent_order_id=parent.id,
                            sub_order_id=sub.id,
                            description=f"Điều chỉnh phí ship & hoa hồng hoàn trả #RET-{req.id}",
                        )
                    )
                post_journal(
                    db,
                    lines=lines,
                    idempotency_prefix=f"seller-return-refund:{req.id}",
                )
                sb.pending_amount = max(0, sb.pending_amount - shop_deduct)
                sb.lifetime_earned_amount = max(0, sb.lifetime_earned_amount - shop_deduct)
                sb.version += 1
            else:
                # Fallback nếu tiền vẫn nằm ở ESCROW
                post_journal(
                    db,
                    lines=[
                        LedgerLine(
                            entry_type="COMPLETED_REFUND",
                            account_type="ESCROW",
                            amount=-refund_amt,
                            parent_order_id=parent.id,
                            sub_order_id=sub.id,
                            description=f"Hoàn tiền trả hàng #RET-{req.id} rời Escrow",
                        ),
                        LedgerLine(
                            entry_type="COMPLETED_REFUND",
                            account_type="EXTERNAL_CUSTOMER",
                            amount=refund_amt,
                            parent_order_id=parent.id,
                            sub_order_id=sub.id,
                            description=f"Hoàn tiền trả hàng #RET-{req.id} vào Ví Nexus",
                        ),
                    ],
                    idempotency_prefix=f"seller-return-refund:{req.id}",
                )

        if comm and comm.status in ("ESTIMATED", "CONFIRMED"):
            comm.status = "REVERSED"
            comm.reversed_at = now

    elif action == "DISPUTE":
        if req.status != "REQUESTED":
            raise APIError(
                "INVALID_STATUS", "Yêu cầu này đã được xử lý trước đó.", status_code=400
            )
        req.status = "DISPUTED"
        req.resolution_note = note or "Shop khiếu nại lên Admin để phân xử."
        old_ev = req.evidence_urls or []
        cust_ev = _extract_customer_evidence(old_ev)
        req.evidence_urls = {"customer": cust_ev, "seller": shop_evidence}

    else:
        raise APIError(
            "INVALID_ACTION",
            "Hành động phải là APPROVE, DISPUTE hoặc CONFIRM_RECEIPT.",
            status_code=400,
        )

    db.commit()
    return SuccessEnvelope(
        data={
            "id": req.id,
            "status": req.status,
            "sub_order_status": sub.status,
            "message": "Đã cập nhật xử lý khiếu nại thành công.",
        }
    )