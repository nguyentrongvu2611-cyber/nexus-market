from __future__ import annotations

from datetime import timedelta
from decimal import Decimal, ROUND_HALF_UP
from typing import Optional

from sqlalchemy import func, select, update
from sqlalchemy.orm import Session, selectinload

from app.core.exceptions import APIError
from app.models.base import utcnow
from app.models.catalog import Voucher
from app.models.finance import Commission, Refund, ShopBalance
from app.models.marketplace import Shop, SystemConfig
from app.models.orders import ParentOrder, Payment, SubOrder
from app.services.ledger_service import LedgerLine, post_journal


# ---------------------------------------------------------------- Config
def _get_int_config(db: Session, key: str, default: int) -> int:
    cfg = db.get(SystemConfig, key)
    if cfg is None:
        return default
    try:
        return int(cfg.config_value)
    except (ValueError, TypeError):
        return default


# ---------------------------------------------------------------- Balance
def _get_or_create_shop_balance(db: Session, shop_id: int) -> ShopBalance:
    shop = db.get(Shop, shop_id)
    if shop is None:
        raise APIError("SHOP_NOT_FOUND", "Shop không tồn tại.", status_code=404)
    if shop.is_platform_shop:
        raise APIError(
            "PLATFORM_SHOP_NO_BALANCE",
            "Platform Shop không có số dư ví.",
            status_code=422,
        )
    sb = db.scalar(
        select(ShopBalance)
        .where(ShopBalance.shop_id == shop_id)
        .with_for_update()
    )
    if sb is None:
        sb = ShopBalance(
            shop_id=shop_id,
            pending_amount=0,
            available_amount=0,
            lifetime_earned_amount=0,
            lifetime_paid_out_amount=0,
            is_payout_frozen=0,
            version=0,
        )
        db.add(sb)
        db.flush()
        sb = db.scalar(
            select(ShopBalance).where(ShopBalance.shop_id == shop_id).with_for_update()
        )
        assert sb is not None
    return sb


# ---------------------------------------------------------------- Parent recompute
def _recompute_parent_status(db: Session, parent: ParentOrder) -> None:
    subs = db.scalars(
        select(SubOrder).where(SubOrder.parent_order_id == parent.id)
    ).all()
    if not subs:
        return
    statuses = {s.status for s in subs}

    if statuses == {"CANCELLED"}:
        parent.status = "CANCELLED"
    elif statuses == {"COMPLETED"}:
        parent.status = "COMPLETED"
    elif statuses == {"AWAITING_PAYMENT"}:
        parent.status = "AWAITING_PAYMENT"
    elif "AWAITING_PAYMENT" in statuses:
        parent.status = "AWAITING_PAYMENT"
    elif {"COMPLETED", "CANCELLED", "REFUNDED"} & statuses and len(statuses) > 1:
        parent.status = "PARTIALLY_FULFILLED"
    else:
        parent.status = "PAID"


def _recompute_parent_payment_status(db: Session, parent: ParentOrder) -> None:
    payment_ids = db.scalars(
        select(Payment.id).where(Payment.parent_order_id == parent.id)
    ).all()
    if not payment_ids:
        return
    refunded = (
        db.scalar(
            select(func.coalesce(func.sum(Refund.amount), 0))
            .where(Refund.payment_id.in_(payment_ids))
            .where(Refund.status != "FAILED")
        )
        or 0
    )

    if refunded == 0:
        if parent.paid_at:
            parent.payment_status = "PAID"
        return
    if refunded >= parent.grand_total_amount:
        parent.payment_status = "FULLY_REFUNDED"
    else:
        parent.payment_status = "PARTIALLY_REFUNDED"


# ---------------------------------------------------------------- Commission helpers
def _create_commission(db: Session, sub: SubOrder) -> Commission:
    base = sub.items_subtotal_amount - sub.shop_discount_amount
    rate = sub.commission_rate_snapshot
    amount = int(
        (Decimal(base) * Decimal(rate)).quantize(Decimal("1"), rounding=ROUND_HALF_UP)
    )
    net = base - amount + sub.shipping_fee_amount
    comm = Commission(
        sub_order_id=sub.id,
        shop_id=sub.shop_id,
        commission_base_amount=base,
        rate_snapshot=rate,
        commission_amount=amount,
        shop_net_amount=net,
        status="ESTIMATED",
    )
    db.add(comm)
    db.flush()
    return comm


def _void_commission(db: Session, sub_order_id: int) -> Optional[Commission]:
    comm = db.scalar(
        select(Commission)
        .where(Commission.sub_order_id == sub_order_id)
        .with_for_update()
    )
    if comm is None or comm.status != "ESTIMATED":
        return comm
    comm.status = "VOIDED"
    comm.reversed_at = utcnow()
    return comm


# ---------------------------------------------------------------- Refund helper
def _create_refund_and_release_escrow(
    db: Session,
    *,
    sub: SubOrder,
    parent: ParentOrder,
    reason_code: str,
) -> Refund:
    payment = db.scalar(
        select(Payment)
        .where(
            Payment.parent_order_id == parent.id,
            Payment.status == "SUCCEEDED",
        )
        .order_by(Payment.id.desc())
        .limit(1)
    )
    if payment is None:
        raise APIError(
            "PAYMENT_NOT_FOUND",
            "Không tìm thấy giao dịch gốc để hoàn tiền.",
            status_code=422,
        )

    refund = Refund(
        payment_id=payment.id,
        sub_order_id=sub.id,
        amount=sub.total_amount,
        reason_code=reason_code,
        status="PENDING",
    )
    db.add(refund)
    db.flush()

    post_journal(
        db,
        lines=[
            LedgerLine(
                entry_type="ORDER_CANCELLED_REFUND",
                account_type="ESCROW",
                amount=-sub.total_amount,
                sub_order_id=sub.id,
                parent_order_id=parent.id,
                refund_id=refund.id,
                description=f"Hủy đơn {sub.sub_order_number}: rời escrow",
            ),
            LedgerLine(
                entry_type="ORDER_CANCELLED_REFUND",
                account_type="EXTERNAL_CUSTOMER",
                amount=sub.total_amount,
                sub_order_id=sub.id,
                parent_order_id=parent.id,
                refund_id=refund.id,
                description=f"Hoàn tiền khách cho {sub.sub_order_number}",
            ),
        ],
        idempotency_prefix=f"cancel:{sub.id}",
    )
    return refund


# ---------------------------------------------------------------- State transitions
_CANCELLABLE = ("AWAITING_PAYMENT", "CONFIRMED", "PROCESSING")


def _load_sub_for_update(
    db: Session,
    sub_order_id: int,
    *,
    require_shop_id: Optional[int] = None,
    require_customer_id: Optional[int] = None,
) -> tuple[SubOrder, ParentOrder]:
    sub = db.scalar(
        select(SubOrder).where(SubOrder.id == sub_order_id).with_for_update()
    )
    if sub is None:
        raise APIError(
            "SUB_ORDER_NOT_FOUND", "Sub-order không tồn tại.", status_code=404
        )
    if require_shop_id is not None and sub.shop_id != require_shop_id:
        raise APIError(
            "SUB_ORDER_NOT_FOUND", "Sub-order không tồn tại.", status_code=404
        )
    parent = db.get(ParentOrder, sub.parent_order_id)
    if parent is None:
        raise APIError(
            "ORDER_NOT_FOUND", "Đơn hàng gốc không tồn tại.", status_code=404
        )
    if require_customer_id is not None and parent.customer_id != require_customer_id:
        raise APIError(
            "SUB_ORDER_NOT_FOUND", "Sub-order không tồn tại.", status_code=404
        )
    return sub, parent


def confirm_sub_order(
    db: Session,
    sub_order_id: int,
    *,
    actor_id: Optional[int],
    require_shop_id: Optional[int] = None,
) -> SubOrder:
    sub, parent = _load_sub_for_update(
        db, sub_order_id, require_shop_id=require_shop_id
    )
    if sub.status != "AWAITING_PAYMENT":
        raise APIError(
            "INVALID_STATUS_TRANSITION",
            f"Không thể xác nhận Sub-order ở trạng thái {sub.status}.",
            status_code=422,
        )
    sub.status = "CONFIRMED"
    sub.confirmed_at = utcnow()
    _recompute_parent_status(db, parent)
    db.commit()
    return sub


def process_sub_order(
    db: Session,
    sub_order_id: int,
    *,
    actor_id: Optional[int],
    require_shop_id: Optional[int] = None,
) -> SubOrder:
    sub, _ = _load_sub_for_update(
        db, sub_order_id, require_shop_id=require_shop_id
    )
    if sub.status != "CONFIRMED":
        raise APIError(
            "INVALID_STATUS_TRANSITION",
            f"Không thể xử lý Sub-order ở trạng thái {sub.status}.",
            status_code=422,
        )
    sub.status = "PROCESSING"
    db.commit()
    return sub


def ship_sub_order(
    db: Session,
    sub_order_id: int,
    *,
    actor_id: Optional[int],
    carrier: str,
    tracking_number: str,
    require_shop_id: Optional[int] = None,
) -> SubOrder:
    sub, _ = _load_sub_for_update(
        db, sub_order_id, require_shop_id=require_shop_id
    )
    if sub.status != "PROCESSING":
        raise APIError(
            "INVALID_STATUS_TRANSITION",
            f"Không thể giao hàng ở trạng thái {sub.status}.",
            status_code=422,
        )
    sub.status = "SHIPPED"
    sub.carrier = carrier
    sub.tracking_number = tracking_number
    sub.shipped_at = utcnow()
    db.commit()
    return sub


def deliver_sub_order(
    db: Session,
    sub_order_id: int,
    *,
    actor_id: Optional[int],
    require_shop_id: Optional[int] = None,
) -> SubOrder:
    sub, parent = _load_sub_for_update(
        db, sub_order_id, require_shop_id=require_shop_id
    )
    if sub.status != "SHIPPED":
        raise APIError(
            "INVALID_STATUS_TRANSITION",
            f"Không thể đánh dấu đã giao ở trạng thái {sub.status}.",
            status_code=422,
        )
    complaint_days = _get_int_config(db, "complaint_window_days", 7)
    now = utcnow()
    sub.status = "DELIVERED"
    sub.delivered_at = now
    sub.complaint_deadline_at = now + timedelta(days=complaint_days)

    # Ghi nhận thu tiền COD nếu là đơn COD
    is_cod = parent.payment_method == "COD"
    if is_cod:
        post_journal(
            db,
            lines=[
                LedgerLine(
                    entry_type="PAYMENT_RECEIVED",
                    account_type="EXTERNAL_CUSTOMER",
                    amount=-sub.total_amount,
                    sub_order_id=sub.id,
                    parent_order_id=parent.id,
                    description=f"Thu tiền COD đơn {sub.sub_order_number}",
                ),
                LedgerLine(
                    entry_type="PAYMENT_RECEIVED",
                    account_type="ESCROW",
                    amount=sub.total_amount,
                    sub_order_id=sub.id,
                    parent_order_id=parent.id,
                    description=f"Tiền COD vào Escrow đơn {sub.sub_order_number}",
                ),
            ],
            idempotency_prefix=f"cod_pay:{sub.id}",
        )
        if parent.paid_at is None:
            parent.paid_at = now
            parent.payment_status = "PAID"
            payment = db.scalar(
                select(Payment)
                .where(Payment.parent_order_id == parent.id)
                .order_by(Payment.id.desc())
                .limit(1)
            )
            if payment and payment.status == "PENDING":
                payment.status = "SUCCEEDED"
                payment.paid_at = now

    # Ghi ngay doanh thu ròng của Shop vào SỔ TẠM (SHOP_PENDING - chờ hết 7 ngày khiếu nại)
    shop = db.get(Shop, sub.shop_id)
    if shop and not shop.is_platform_shop and sub.legacy_order_id is None:
        commission = db.scalar(
            select(Commission)
            .where(Commission.sub_order_id == sub.id)
            .with_for_update()
        )
        if commission is None:
            commission = _create_commission(db, sub)

        if commission.status == "ESTIMATED":
            commission.status = "CONFIRMED"
            commission.confirmed_at = now
            commission.release_at = sub.complaint_deadline_at

            sb = _get_or_create_shop_balance(db, sub.shop_id)
            subsidy_amount = (sub.platform_discount_amount or 0) + (
                sub.shipping_discount_amount or 0
            )
            lines = [
                LedgerLine(
                    entry_type="DELIVERED_TO_PENDING",
                    account_type="ESCROW",
                    amount=-sub.total_amount,
                    sub_order_id=sub.id,
                    parent_order_id=parent.id,
                    description=f"Chuyển Escrow sang chờ đối soát 7 ngày ({sub.sub_order_number})",
                ),
                LedgerLine(
                    entry_type="DELIVERED_TO_PENDING",
                    account_type="PLATFORM_REVENUE",
                    amount=commission.commission_amount,
                    sub_order_id=sub.id,
                    parent_order_id=parent.id,
                    description=f"Hoa hồng sàn {sub.sub_order_number}",
                ),
                LedgerLine(
                    entry_type="DELIVERED_TO_PENDING",
                    account_type="SHOP_PENDING",
                    amount=commission.shop_net_amount,
                    shop_id=sub.shop_id,
                    sub_order_id=sub.id,
                    parent_order_id=parent.id,
                    description=f"Ghi Sổ tạm (Chờ 7 ngày khiếu nại) {sub.sub_order_number}",
                ),
            ]
            if subsidy_amount > 0:
                lines.append(
                    LedgerLine(
                        entry_type="DELIVERED_TO_PENDING",
                        account_type="PLATFORM_SUBSIDY",
                        amount=-subsidy_amount,
                        sub_order_id=sub.id,
                        parent_order_id=parent.id,
                        description=f"Sàn trợ giá voucher/freeship {sub.sub_order_number}",
                    )
                )
            post_journal(
                db, lines=lines, idempotency_prefix=f"deliver-pending:{sub.id}"
            )
            sb.pending_amount += commission.shop_net_amount
            sb.lifetime_earned_amount += commission.shop_net_amount
            sb.version += 1

    db.commit()
    return sub


def cancel_sub_order(
    db: Session,
    sub_order_id: int,
    *,
    cancelled_by_type: str,
    reason_code: str,
    actor_id: Optional[int],
    require_shop_id: Optional[int] = None,
    require_customer_id: Optional[int] = None,
) -> dict:
    sub, parent = _load_sub_for_update(
        db,
        sub_order_id,
        require_shop_id=require_shop_id,
        require_customer_id=require_customer_id,
    )
    if sub.status not in _CANCELLABLE:
        raise APIError(
            "CANNOT_CANCEL",
            f"Không thể hủy Sub-order ở trạng thái {sub.status}.",
            status_code=422,
        )

    is_legacy = sub.legacy_order_id is not None
    was_paid = parent.paid_at is not None and parent.payment_status in (
        "PAID",
        "PARTIALLY_REFUNDED",
    )

    now = utcnow()
    sub.status = "CANCELLED"
    sub.cancelled_at = now
    sub.cancelled_by_type = cancelled_by_type
    sub.cancel_reason_code = reason_code

    commission = _void_commission(db, sub.id)

    refund: Optional[Refund] = None
    if was_paid and not is_legacy:
        refund = _create_refund_and_release_escrow(
            db,
            sub=sub,
            parent=parent,
            reason_code=(
                "SHOP_SUSPENDED"
                if reason_code == "SHOP_SUSPENDED"
                else "ORDER_CANCELLED"
            ),
        )
        _recompute_parent_payment_status(db, parent)

    # Hoàn trả lượt sử dụng Voucher của Shop
    if sub.voucher_id is not None:
        db.execute(
            update(Voucher)
            .where(Voucher.id == sub.voucher_id, Voucher.used_count > 0)
            .values(used_count=Voucher.used_count - 1)
            .execution_options(synchronize_session=False)
        )

    _recompute_parent_status(db, parent)

    # Nếu toàn bộ đơn tổng đã bị hủy -> hoàn trả lượt Voucher Sàn & Freeship
    if parent.status == "CANCELLED":
        for vid in (parent.platform_voucher_id, parent.freeship_voucher_id):
            if vid is not None:
                db.execute(
                    update(Voucher)
                    .where(Voucher.id == vid, Voucher.used_count > 0)
                    .values(used_count=Voucher.used_count - 1)
                    .execution_options(synchronize_session=False)
                )

    db.commit()
    return {"sub_order": sub, "refund": refund, "commission": commission}


def complete_sub_order(
    db: Session,
    sub_order_id: int,
    *,
    actor_id: Optional[int],
    force: bool = False,
    require_shop_id: Optional[int] = None,
) -> dict:
    sub, parent = _load_sub_for_update(
        db, sub_order_id, require_shop_id=require_shop_id
    )
    if sub.status == "COMPLETED":
        raise APIError(
            "ALREADY_COMPLETED", "Sub-order đã hoàn tất.", status_code=422
        )
    if sub.status != "DELIVERED":
        raise APIError(
            "INVALID_STATUS_TRANSITION",
            f"Không thể hoàn tất Sub-order ở trạng thái {sub.status}.",
            status_code=422,
        )
    if (
        not force
        and sub.complaint_deadline_at
        and sub.complaint_deadline_at > utcnow()
    ):
        raise APIError(
            "COMPLAINT_WINDOW_NOT_ELAPSED",
            "Chưa hết thời gian khiếu nại.",
            status_code=422,
            details={"complaint_deadline_at": sub.complaint_deadline_at.isoformat()},
        )

    is_cod = parent.payment_method == "COD"
    if not is_cod and parent.paid_at is None and getattr(parent, "status", None) != "PAID":
        raise APIError(
            "PARENT_NOT_PAID",
            "Đơn gốc chưa thanh toán, không thể hoàn tất.",
            status_code=422,
        )

    is_legacy = sub.legacy_order_id is not None
    if is_legacy:
        sub.status = "COMPLETED"
        sub.completed_at = utcnow()
        comm = db.scalar(
            select(Commission)
            .where(Commission.sub_order_id == sub.id)
            .with_for_update()
        )
        if comm and comm.status in ("ESTIMATED", "CONFIRMED"):
            comm.status = "CONFIRMED"
            if comm.confirmed_at is None:
                comm.confirmed_at = utcnow()
        _recompute_parent_status(db, parent)
        db.commit()
        return {"sub_order": sub, "commission": comm}

    shop = db.get(Shop, sub.shop_id)
    if shop is None:
        raise APIError("SHOP_NOT_FOUND", "Shop không tồn tại.", status_code=404)

    commission = db.scalar(
        select(Commission)
        .where(Commission.sub_order_id == sub.id)
        .with_for_update()
    )
    if commission is None:
        commission = _create_commission(db, sub)

    now = utcnow()

    # TRƯỜNG HỢP 1: Đã ghi vào Sổ tạm (SHOP_PENDING) lúc giao hàng thành công (DELIVERED)
    # Sau 7 ngày (hoặc khách bấm Đã nhận hàng) -> kết chuyển sang Sổ chính (SHOP_AVAILABLE) để rút
    if commission.status == "CONFIRMED" and commission.released_at is None:
        sb = _get_or_create_shop_balance(db, sub.shop_id)
        post_journal(
            db,
            lines=[
                LedgerLine(
                    entry_type="SETTLEMENT_RELEASED",
                    account_type="SHOP_PENDING",
                    amount=-commission.shop_net_amount,
                    shop_id=sub.shop_id,
                    sub_order_id=sub.id,
                    parent_order_id=parent.id,
                    description=f"Hết 7 ngày đối soát: rời Sổ tạm {sub.sub_order_number}",
                ),
                LedgerLine(
                    entry_type="SETTLEMENT_RELEASED",
                    account_type="SHOP_AVAILABLE",
                    amount=commission.shop_net_amount,
                    shop_id=sub.shop_id,
                    sub_order_id=sub.id,
                    parent_order_id=parent.id,
                    description=f"Cộng Sổ chính (Có thể rút) {sub.sub_order_number}",
                ),
            ],
            idempotency_prefix=f"release:{commission.id}",
        )
        sb.pending_amount = max(0, sb.pending_amount - commission.shop_net_amount)
        sb.available_amount += commission.shop_net_amount
        sb.version += 1

        commission.released_at = now
        sub.status = "COMPLETED"
        sub.completed_at = now

        _recompute_parent_status(db, parent)
        db.commit()
        return {"sub_order": sub, "commission": commission}

    # TRƯỜNG HỢP 2: Dự phòng cho các đơn cũ chưa ghi Sổ tạm lúc giao (status == ESTIMATED)
    if commission.status != "ESTIMATED":
        raise APIError(
            "INVALID_COMMISSION_STATE",
            f"Commission đang ở trạng thái {commission.status}.",
            status_code=422,
        )

    commission.status = "CONFIRMED"
    commission.confirmed_at = now
    commission.release_at = now
    commission.released_at = now

    sub.status = "COMPLETED"
    sub.completed_at = now

    if is_cod:
        post_journal(
            db,
            lines=[
                LedgerLine(
                    entry_type="PAYMENT_RECEIVED",
                    account_type="EXTERNAL_CUSTOMER",
                    amount=-sub.total_amount,
                    sub_order_id=sub.id,
                    parent_order_id=parent.id,
                    description=f"Thu tiền COD đơn {sub.sub_order_number}",
                ),
                LedgerLine(
                    entry_type="PAYMENT_RECEIVED",
                    account_type="ESCROW",
                    amount=sub.total_amount,
                    sub_order_id=sub.id,
                    parent_order_id=parent.id,
                    description=f"Tiền COD vào Escrow đơn {sub.sub_order_number}",
                ),
            ],
            idempotency_prefix=f"cod_pay:{sub.id}",
        )
        if parent.paid_at is None:
            parent.paid_at = now
            parent.payment_status = "PAID"
            payment = db.scalar(
                select(Payment)
                .where(Payment.parent_order_id == parent.id)
                .order_by(Payment.id.desc())
                .limit(1)
            )
            if payment and payment.status == "PENDING":
                payment.status = "SUCCEEDED"
                payment.paid_at = now

    subsidy_amount = (sub.platform_discount_amount or 0) + (
        sub.shipping_discount_amount or 0
    )
    gross_escrow_release = sub.total_amount + subsidy_amount

    if shop.is_platform_shop:
        lines = [
            LedgerLine(
                entry_type="SUB_ORDER_COMPLETED",
                account_type="ESCROW",
                amount=-sub.total_amount,
                sub_order_id=sub.id,
                parent_order_id=parent.id,
                description=f"[Platform Shop] release escrow {sub.sub_order_number}",
            ),
            LedgerLine(
                entry_type="SUB_ORDER_COMPLETED",
                account_type="PLATFORM_REVENUE",
                amount=gross_escrow_release,
                sub_order_id=sub.id,
                parent_order_id=parent.id,
                description=f"[Platform Shop] doanh thu {sub.sub_order_number}",
            ),
        ]
    else:
        sb = _get_or_create_shop_balance(db, sub.shop_id)
        lines = [
            LedgerLine(
                entry_type="SUB_ORDER_COMPLETED",
                account_type="ESCROW",
                amount=-sub.total_amount,
                sub_order_id=sub.id,
                parent_order_id=parent.id,
                description=f"Release escrow {sub.sub_order_number}",
            ),
            LedgerLine(
                entry_type="SUB_ORDER_COMPLETED",
                account_type="PLATFORM_REVENUE",
                amount=commission.commission_amount,
                sub_order_id=sub.id,
                parent_order_id=parent.id,
                description=f"Hoa hồng {sub.sub_order_number}",
            ),
            LedgerLine(
                entry_type="SUB_ORDER_COMPLETED",
                account_type="SHOP_AVAILABLE",
                amount=commission.shop_net_amount,
                shop_id=sub.shop_id,
                sub_order_id=sub.id,
                parent_order_id=parent.id,
                description=f"Cộng Sổ chính (Có thể rút) {sub.sub_order_number}",
            ),
        ]
        sb.available_amount += commission.shop_net_amount
        sb.lifetime_earned_amount += commission.shop_net_amount
        sb.version += 1

    if subsidy_amount > 0:
        lines.append(
            LedgerLine(
                entry_type="SUB_ORDER_COMPLETED",
                account_type="PLATFORM_SUBSIDY",
                amount=-subsidy_amount,
                sub_order_id=sub.id,
                parent_order_id=parent.id,
                description=f"Sàn trợ giá voucher/freeship {sub.sub_order_number}",
            )
        )

    post_journal(
        db,
        lines=lines,
        idempotency_prefix=f"complete:{sub.id}",
    )

    _recompute_parent_status(db, parent)
    db.commit()
    return {"sub_order": sub, "commission": commission}


def release_commission(
    db: Session, commission_id: int, *, actor_id: Optional[int]
) -> dict:
    commission = db.scalar(
        select(Commission)
        .where(Commission.id == commission_id)
        .with_for_update()
    )
    if commission is None:
        raise APIError(
            "COMMISSION_NOT_FOUND", "Commission không tồn tại.", status_code=404
        )
    if commission.status != "CONFIRMED":
        raise APIError(
            "INVALID_COMMISSION_STATE",
            f"Commission đang ở trạng thái {commission.status}.",
            status_code=422,
        )
    if commission.released_at is not None:
        raise APIError(
            "ALREADY_RELEASED", "Commission đã được giải phóng.", status_code=409
        )
    if commission.release_at and commission.release_at > utcnow():
        raise APIError(
            "HOLD_NOT_ELAPSED",
            "Chưa hết thời gian hold.",
            status_code=422,
            details={"release_at": commission.release_at.isoformat()},
        )

    shop = db.get(Shop, commission.shop_id)
    if shop is None or shop.is_platform_shop:
        raise APIError(
            "PLATFORM_SHOP_NO_BALANCE",
            "Platform Shop không có số dư ví.",
            status_code=422,
        )

    sb = _get_or_create_shop_balance(db, commission.shop_id)
    if sb.pending_amount < commission.shop_net_amount:
        raise APIError(
            "INSUFFICIENT_PENDING",
            "Số dư pending không đủ để giải phóng.",
            status_code=500,
        )

    post_journal(
        db,
        lines=[
            LedgerLine(
                entry_type="SETTLEMENT_RELEASED",
                account_type="SHOP_PENDING",
                amount=-commission.shop_net_amount,
                shop_id=commission.shop_id,
                sub_order_id=commission.sub_order_id,
                description=f"Pending → available cho SO {commission.sub_order_id}",
            ),
            LedgerLine(
                entry_type="SETTLEMENT_RELEASED",
                account_type="SHOP_AVAILABLE",
                amount=commission.shop_net_amount,
                shop_id=commission.shop_id,
                sub_order_id=commission.sub_order_id,
                description=f"Available cho SO {commission.sub_order_id}",
            ),
        ],
        idempotency_prefix=f"release:{commission.id}",
    )

    sb.pending_amount -= commission.shop_net_amount
    sb.available_amount += commission.shop_net_amount
    sb.version += 1
    commission.released_at = utcnow()
    db.commit()
    return {"commission": commission, "shop_balance": sb}


def complete_eligible_sub_orders(db: Session, *, limit: int = 100) -> int:
    now = utcnow()
    ids = db.scalars(
        select(SubOrder.id)
        .where(
            SubOrder.status == "DELIVERED",
            SubOrder.complaint_deadline_at.is_not(None),
            SubOrder.complaint_deadline_at <= now,
        )
        .order_by(SubOrder.complaint_deadline_at.asc())
        .limit(limit)
    ).all()

    count = 0
    for sid in ids:
        try:
            complete_sub_order(db, sid, actor_id=None, force=False)
            count += 1
        except APIError:
            db.rollback()
            continue
    return count


# ---------------------------------------------------------------- Lists
def list_customer_orders(
    db: Session,
    customer_id: int,
    *,
    status: Optional[str] = None,
    cursor: Optional[str] = None,
    limit: int = 20,
) -> tuple[list[ParentOrder], Optional[str]]:
    stmt = (
        select(ParentOrder)
        .options(
            selectinload(ParentOrder.sub_orders).selectinload(SubOrder.shop),
            selectinload(ParentOrder.sub_orders).selectinload(SubOrder.items),
        )
        .where(ParentOrder.customer_id == customer_id)
        .order_by(ParentOrder.id.desc())
        .limit(limit + 1)
    )
    if status:
        stmt = stmt.where(ParentOrder.status == status)
    if cursor:
        try:
            stmt = stmt.where(ParentOrder.id < int(cursor))
        except ValueError:
            raise APIError("INVALID_CURSOR", "cursor không hợp lệ.", status_code=400)
    rows = list(db.scalars(stmt).all())
    has_more = len(rows) > limit
    rows = rows[:limit]
    next_cursor = str(rows[-1].id) if has_more and rows else None
    return rows, next_cursor


def get_customer_order(
    db: Session, customer_id: int, order_id: int
) -> ParentOrder:
    order = db.scalar(
        select(ParentOrder)
        .options(
            selectinload(ParentOrder.sub_orders).selectinload(SubOrder.shop),
            selectinload(ParentOrder.sub_orders).selectinload(SubOrder.items),
        )
        .where(ParentOrder.id == order_id, ParentOrder.customer_id == customer_id)
    )
    if order is None:
        raise APIError("ORDER_NOT_FOUND", "Đơn hàng không tồn tại.", status_code=404)
    return order


def list_seller_sub_orders(
    db: Session,
    shop_id: int,
    *,
    status: Optional[str] = None,
    cursor: Optional[str] = None,
    limit: int = 20,
) -> tuple[list[tuple[SubOrder, dict, Optional[str], str]], Optional[str]]:
    stmt = (
        select(
            SubOrder,
            ParentOrder.shipping_address_snapshot,
            ParentOrder.customer_note,
            ParentOrder.payment_method,
        )
        .join(ParentOrder, ParentOrder.id == SubOrder.parent_order_id)
        .options(selectinload(SubOrder.items))
        .where(SubOrder.shop_id == shop_id)
        .order_by(SubOrder.id.desc())
        .limit(limit + 1)
    )
    if status:
        stmt = stmt.where(SubOrder.status == status)
    if cursor:
        try:
            stmt = stmt.where(SubOrder.id < int(cursor))
        except ValueError:
            raise APIError("INVALID_CURSOR", "cursor không hợp lệ.", status_code=400)
    rows = list(db.execute(stmt).all())
    has_more = len(rows) > limit
    rows = rows[:limit]
    next_cursor = str(rows[-1][0].id) if has_more and rows else None
    return [(s, addr, note, pm) for s, addr, note, pm in rows], next_cursor


def get_seller_sub_order(
    db: Session, shop_id: int, sub_order_id: int
) -> tuple[SubOrder, dict, Optional[str], str]:
    row = db.execute(
        select(
            SubOrder,
            ParentOrder.shipping_address_snapshot,
            ParentOrder.customer_note,
            ParentOrder.payment_method,
        )
        .join(ParentOrder, ParentOrder.id == SubOrder.parent_order_id)
        .options(selectinload(SubOrder.items))
        .where(SubOrder.id == sub_order_id, SubOrder.shop_id == shop_id)
    ).first()
    if row is None:
        raise APIError(
            "SUB_ORDER_NOT_FOUND", "Sub-order không tồn tại.", status_code=404
        )
    sub, addr, note, pm = row
    return sub, addr, note, pm