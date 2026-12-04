from __future__ import annotations

from collections import defaultdict
from datetime import timedelta
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from typing import Optional
from uuid import uuid4

from sqlalchemy import func, or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload
from app.services.ai_chat_service import send_auto_order_message_from_shop
from app.core.exceptions import APIError
from app.models.base import utcnow
from app.models.catalog import (
    Cart,
    CartItem,
    Product,
    ProductVariant,
    UserVoucher,
    Voucher,
)
from app.models.finance import Commission, TransactionLedger
from app.models.identity import User
from app.models.marketplace import Shop, SystemConfig
from app.models.orders import (
    OrderItem,
    ParentOrder,
    Payment,
    SubOrder,
    VoucherUsage,
)
from app.schemas.orders import (
    CheckoutRequest,
    CheckoutResponse,
    CheckoutVoucherEvalRequest,
    OrderItemResponse,
    ParentOrderResponse,
    PaymentResponse,
    PreviewVoucherRequest,
    PreviewVoucherResponse,
    ShopBrief,
    SubOrderResponse,
)
from app.services.loyalty_service import (
    TIER_LABELS,
    TIER_ORDER,
    get_customer_loyalty,
)
from app.services.ledger_service import LedgerLine, post_journal


# ============================================================== helpers
def _generate_order_number() -> str:
    ts = utcnow().strftime("%Y%m%d%H%M%S")
    return f"ORD-{ts}-{uuid4().hex[:6].upper()}"


def _get_int_config(db: Session, key: str, default: int) -> int:
    cfg = db.get(SystemConfig, key)
    if cfg is None:
        return default
    try:
        return int(cfg.config_value)
    except (ValueError, TypeError):
        return default


def _get_default_commission_rate(db: Session) -> Decimal:
    cfg = db.get(SystemConfig, "default_commission_rate")
    if cfg is None:
        return Decimal("0.1000")
    try:
        return Decimal(cfg.config_value)
    except (InvalidOperation, ValueError):
        return Decimal("0.1000")


def _get_effective_variant(
    product: Product, variant_id: Optional[int] = None
) -> Optional[ProductVariant]:
    if variant_id is not None:
        for v in product.variants:
            if v.id == variant_id and v.status == "ACTIVE":
                return v
        return None
    active_vars = [v for v in product.variants if v.status == "ACTIVE"]
    return (
        active_vars[0]
        if active_vars
        else (product.variants[0] if product.variants else None)
    )


def _effective_price(variant: ProductVariant) -> int:
    return (
        variant.sale_price
        if (variant.sale_price is not None and variant.sale_price > 0)
        else variant.price_amount
    )


def _allocate_discount(line_subtotals: list[int], total_discount: int) -> list[int]:
    n = len(line_subtotals)
    if n == 0 or total_discount <= 0:
        return [0] * n
    total = sum(line_subtotals)
    if total <= 0:
        return [0] * n

    allocated: list[int] = []
    remaining = total_discount
    for i, sub in enumerate(line_subtotals):
        if i == n - 1:
            allocated.append(remaining)
        else:
            share = (sub * total_discount) // total
            allocated.append(share)
            remaining -= share
    return allocated


def _get_customer_wallet_balance(db: Session, customer_id: int) -> int:
    """Tính số dư Ví Nexus khả dụng hiện tại của khách hàng từ TransactionLedger."""
    rows = (
        db.query(TransactionLedger, SubOrder, ParentOrder)
        .outerjoin(ParentOrder, ParentOrder.id == TransactionLedger.parent_order_id)
        .outerjoin(SubOrder, SubOrder.id == TransactionLedger.sub_order_id)
        .filter(TransactionLedger.account_type == "EXTERNAL_CUSTOMER")
        .all()
    )
    balance = 0
    seen_sub_ids = set()
    for led, sub, parent in rows:
        amt = led.amount or 0
        idem = led.idempotency_key or ""
        is_withdraw = idem.startswith(f"user-withdraw:{customer_id}:")
        is_deposit = idem.startswith(f"user-deposit:{customer_id}:")
        is_refund = bool(parent and parent.customer_id == customer_id and amt > 0)
        is_wallet_pay = bool(
            parent
            and parent.customer_id == customer_id
            and parent.payment_method == "NEXUS_WALLET"
            and amt < 0
        )
        if not (is_withdraw or is_deposit or is_refund or is_wallet_pay):
            continue
        balance += amt
        if sub:
            seen_sub_ids.add(sub.id)

    cod_refunded = (
        db.query(SubOrder, ParentOrder)
        .join(ParentOrder, ParentOrder.id == SubOrder.parent_order_id)
        .filter(
            ParentOrder.customer_id == customer_id,
            SubOrder.status.in_(["REFUNDED", "PARTIALLY_REFUNDED"]),
        )
        .all()
    )
    for sub, _ in cod_refunded:
        if sub.id not in seen_sub_ids:
            balance += sub.total_amount or 0

    return max(0, balance)


# ============================================================== voucher
def _load_and_validate_voucher(
    db: Session,
    shop_id: int,
    code: str,
    customer_id: int,
    items_list: list[tuple[Product, ProductVariant, int]],
) -> Voucher:
    voucher = db.scalar(
        select(Voucher).where(Voucher.shop_id == shop_id, Voucher.code == code)
    )
    if voucher is None:
        raise APIError(
            "VOUCHER_INVALID",
            f"Voucher '{code}' không tồn tại cho shop này.",
            status_code=422,
        )

    now = utcnow()
    if voucher.status != "ACTIVE":
        raise APIError(
            "VOUCHER_INVALID", "Voucher không còn hiệu lực.", status_code=422
        )
    if now < voucher.starts_at or now > voucher.ends_at:
        raise APIError(
            "VOUCHER_INVALID",
            "Voucher ngoài khoảng thời gian áp dụng.",
            status_code=422,
        )
    if voucher.usage_limit is not None and voucher.used_count >= voucher.usage_limit:
        raise APIError(
            "VOUCHER_INVALID", "Voucher đã hết lượt sử dụng.", status_code=422
        )

    if voucher.per_user_limit is not None:
        used_by_user = (
            db.scalar(
                select(func.count())
                .select_from(VoucherUsage)
                .where(
                    VoucherUsage.voucher_id == voucher.id,
                    VoucherUsage.customer_id == customer_id,
                )
            )
            or 0
        )
        if used_by_user >= voucher.per_user_limit:
            raise APIError(
                "VOUCHER_INVALID",
                "Bạn đã sử dụng voucher này tối đa số lần cho phép.",
                status_code=422,
            )

    subtotal = sum(_effective_price(v) * qty for _, v, qty in items_list)
    if subtotal < voucher.min_order_amount:
        raise APIError(
            "VOUCHER_INVALID",
            "Đơn hàng chưa đạt giá trị tối thiểu để áp voucher.",
            status_code=422,
            details={"min_order_amount": voucher.min_order_amount},
        )
    return voucher


def _calculate_voucher_discount(
    voucher: Voucher, items_list: list[tuple[Product, ProductVariant, int]]
) -> int:
    subtotal = sum(_effective_price(v) * qty for _, v, qty in items_list)
    if voucher.discount_type == "PERCENT":
        discount = (subtotal * voucher.discount_value) // 100
    else:
        discount = voucher.discount_value

    if voucher.max_discount_amount is not None:
        discount = min(discount, voucher.max_discount_amount)
    return max(0, min(discount, subtotal))


def _count_user_voucher_usage(db: Session, voucher_id: int, customer_id: int) -> int:
    return (
        db.scalar(
            select(func.count())
            .select_from(VoucherUsage)
            .where(
                VoucherUsage.voucher_id == voucher_id,
                VoucherUsage.customer_id == customer_id,
            )
        )
        or 0
    )


def _calc_discount_on_amount(voucher: Voucher, base_amount: int) -> int:
    if base_amount <= 0:
        return 0
    if voucher.discount_type == "PERCENT":
        disc = (base_amount * voucher.discount_value) // 100
    else:
        disc = voucher.discount_value
    if voucher.max_discount_amount is not None and voucher.max_discount_amount > 0:
        disc = min(disc, voucher.max_discount_amount)
    return max(0, min(disc, base_amount))


def _evaluate_platform_voucher_for_lines(
    db: Session,
    voucher: Voucher,
    customer_id: int,
    resolved_lines: list[tuple[Product, ProductVariant, int]],
    shipping_fee_per_shop: int = 30000,
) -> tuple[bool, int, str, set[int], set[int]]:
    """
    Trả về: (eligible, discount_amount, reason, eligible_shop_ids, eligible_product_ids)
    """
    now = utcnow()
    if voucher.status != "ACTIVE" or now < voucher.starts_at or now > voucher.ends_at:
        return False, 0, "Mã đã hết hạn hoặc tạm ngưng", set(), set()
    if voucher.usage_limit is not None and voucher.used_count >= voucher.usage_limit:
        return False, 0, "Mã đã hết lượt sử dụng", set(), set()
    if voucher.per_user_limit is not None:
        if _count_user_voucher_usage(db, voucher.id, customer_id) >= voucher.per_user_limit:
            return False, 0, "Bạn đã dùng hết lượt của mã này", set(), set()

    allowed_shops = set(voucher.applicable_shop_ids or [])
    allowed_cats = set(voucher.applicable_category_ids or [])

    matched_lines = []
    for p, v, qty in resolved_lines:
        if allowed_shops and p.shop_id not in allowed_shops:
            continue
        if allowed_cats and (p.category_id not in allowed_cats):
            continue
        matched_lines.append((p, v, qty))

    if not matched_lines:
        return False, 0, "Không có sản phẩm/Shop thuộc phạm vi áp dụng", set(), set()

    eligible_subtotal = sum(_effective_price(v) * qty for _, v, qty in matched_lines)
    if eligible_subtotal < voucher.min_order_amount:
        missing = voucher.min_order_amount - eligible_subtotal
        return False, 0, f"Mua thêm {missing:,}đ sản phẩm hợp lệ để dùng mã", set(), set()

    eligible_shop_ids = {p.shop_id for p, _, _ in matched_lines}
    eligible_product_ids = {p.id for p, _, _ in matched_lines}

    if voucher.scope == "FREESHIP":
        total_ship_eligible = len(eligible_shop_ids) * shipping_fee_per_shop
        discount = _calc_discount_on_amount(voucher, total_ship_eligible)
    else:
        discount = _calc_discount_on_amount(voucher, eligible_subtotal)

    return True, discount, "", eligible_shop_ids, eligible_product_ids


def evaluate_checkout_vouchers(
    db: Session, customer_id: int, request: CheckoutVoucherEvalRequest
) -> dict:
    product_ids = list({i.product_id for i in request.items})
    products = db.scalars(
        select(Product)
        .options(selectinload(Product.variants))
        .where(Product.id.in_(product_ids), Product.status == "ACTIVE")
    ).all()
    product_map = {p.id: p for p in products}

    resolved_lines: list[tuple[Product, ProductVariant, int]] = []
    for item in request.items:
        p = product_map.get(item.product_id)
        if not p:
            continue
        v = _get_effective_variant(p, item.variant_id)
        if v:
            resolved_lines.append((p, v, item.quantity))

    shop_items: dict[int, list[tuple[Product, ProductVariant, int]]] = defaultdict(list)
    for p, v, qty in resolved_lines:
        shop_items[p.shop_id].append((p, v, qty))

    collected_ids = set(
        db.scalars(
            select(UserVoucher.voucher_id).where(UserVoucher.user_id == customer_id)
        ).all()
    )
    now = utcnow()
    shipping_fee = _get_int_config(db, "default_shipping_fee", 30000)

    # 1. Đánh giá Voucher của từng Shop
    shop_vouchers_out: dict[int, list[dict]] = {}
    recommended_shop: dict[int, Optional[str]] = {}

    for sid, lines in shop_items.items():
        subtotal = sum(_effective_price(v) * qty for _, v, qty in lines)
        v_rows = db.scalars(
            select(Voucher)
            .where(
                Voucher.scope == "SHOP",
                Voucher.shop_id == sid,
                Voucher.status == "ACTIVE",
                Voucher.starts_at <= now,
                Voucher.ends_at >= now,
            )
            .order_by(Voucher.id.desc())
        ).all()

        evaluated = []
        best_code = None
        best_discount = 0

        for v in v_rows:
            if v.usage_limit is not None and v.used_count >= v.usage_limit:
                continue
            used_by_me = _count_user_voucher_usage(db, v.id, customer_id)
            if v.per_user_limit is not None and used_by_me >= v.per_user_limit:
                continue

            is_collected = v.id in collected_ids
            meets_min = subtotal >= v.min_order_amount
            disc = _calc_discount_on_amount(v, subtotal) if meets_min else 0
            reason = ""
            if not is_collected:
                reason = "Bấm Thu thập để sử dụng"
            elif not meets_min:
                reason = f"Mua thêm {v.min_order_amount - subtotal:,}đ để dùng mã"

            eligible = is_collected and meets_min and disc > 0
            if eligible and disc > best_discount:
                best_discount = disc
                best_code = v.code

            evaluated.append(
                {
                    "id": v.id,
                    "code": v.code,
                    "description": v.description,
                    "discount_type": v.discount_type,
                    "discount_value": v.discount_value,
                    "max_discount_amount": v.max_discount_amount,
                    "min_order_amount": v.min_order_amount,
                    "ends_at": v.ends_at.isoformat(),
                    "is_collected": is_collected,
                    "eligible": eligible,
                    "discount_amount": disc,
                    "reason": reason,
                }
            )

        shop_vouchers_out[sid] = evaluated
        recommended_shop[sid] = best_code

    # 2. Đánh giá Voucher Sàn (PLATFORM) & Miễn phí vận chuyển (FREESHIP)
    plat_rows = db.scalars(
        select(Voucher)
        .where(
            Voucher.scope.in_(["PLATFORM", "FREESHIP"]),
            Voucher.status == "ACTIVE",
            Voucher.starts_at <= now,
            Voucher.ends_at >= now,
        )
        .order_by(Voucher.id.desc())
    ).all()

    platform_list = []
    freeship_list = []
    best_plat_code = None
    best_plat_disc = 0
    best_ship_code = None
    best_ship_disc = 0

    for v in plat_rows:
        eligible, disc, reason, _, elig_pids = _evaluate_platform_voucher_for_lines(
            db, v, customer_id, resolved_lines, shipping_fee
        )
        item_dict = {
            "id": v.id,
            "scope": v.scope,
            "code": v.code,
            "description": v.description,
            "discount_type": v.discount_type,
            "discount_value": v.discount_value,
            "max_discount_amount": v.max_discount_amount,
            "min_order_amount": v.min_order_amount,
            "applicable_shop_ids": v.applicable_shop_ids or [],
            "applicable_category_ids": v.applicable_category_ids or [],
            "eligible_product_ids": list(elig_pids),
            "ends_at": v.ends_at.isoformat(),
            "eligible": eligible,
            "discount_amount": disc,
            "reason": reason,
        }
        if v.scope == "FREESHIP":
            freeship_list.append(item_dict)
            if eligible and disc > best_ship_disc:
                best_ship_disc = disc
                best_ship_code = v.code
        else:
            platform_list.append(item_dict)
            if eligible and disc > best_plat_disc:
                best_plat_disc = disc
                best_plat_code = v.code

    return {
        "shop_vouchers": shop_vouchers_out,
        "platform_vouchers": platform_list,
        "freeship_vouchers": freeship_list,
        "recommended": {
            "shop_vouchers": recommended_shop,
            "platform_voucher": best_plat_code,
            "freeship_voucher": best_ship_code,
        },
    }


def preview_shop_voucher(
    db: Session,
    customer_id: int,
    request: PreviewVoucherRequest,
) -> PreviewVoucherResponse:
    code = request.code.strip().upper()
    product_ids = list({i.product_id for i in request.items})
    products = db.scalars(
        select(Product)
        .options(selectinload(Product.variants))
        .where(Product.id.in_(product_ids), Product.shop_id == request.shop_id)
    ).all()
    product_map = {p.id: p for p in products}

    items_list: list[tuple[Product, ProductVariant, int]] = []
    for item in request.items:
        p = product_map.get(item.product_id)
        if p is None or p.status != "ACTIVE":
            raise APIError(
                "PRODUCT_NOT_ACTIVE",
                "Sản phẩm không hợp lệ hoặc không thuộc Shop này.",
                status_code=422,
            )
        variant = _get_effective_variant(p, item.variant_id)
        if variant is None:
            raise APIError(
                "VARIANT_NOT_FOUND",
                f"Sản phẩm '{p.name}' chưa có phiên bản khả dụng.",
                status_code=422,
            )
        items_list.append((p, variant, item.quantity))

    voucher = _load_and_validate_voucher(
        db, request.shop_id, code, customer_id, items_list
    )
    subtotal = sum(_effective_price(v) * qty for _, v, qty in items_list)
    discount = _calculate_voucher_discount(voucher, items_list)

    return PreviewVoucherResponse(
        shop_id=request.shop_id,
        code=voucher.code,
        subtotal_amount=subtotal,
        discount_amount=discount,
        final_amount=max(0, subtotal - discount),
    )


# ============================================================== response
def _build_response(
    db: Session,
    parent: ParentOrder,
    payment: Optional[Payment] = None,
) -> CheckoutResponse:
    parent = db.scalar(
        select(ParentOrder)
        .options(
            selectinload(ParentOrder.sub_orders).selectinload(SubOrder.items),
            selectinload(ParentOrder.sub_orders).selectinload(SubOrder.shop),
            selectinload(ParentOrder.payments),
        )
        .where(ParentOrder.id == parent.id)
    )
    assert parent is not None

    sub_responses: list[SubOrderResponse] = []
    for so in parent.sub_orders:
        voucher_code: Optional[str] = None
        if so.voucher_id is not None:
            v = db.get(Voucher, so.voucher_id)
            voucher_code = v.code if v else None

        sub_responses.append(
            SubOrderResponse(
                id=so.id,
                sub_order_number=so.sub_order_number,
                shop=ShopBrief.model_validate(so.shop),
                status=so.status,
                items_subtotal_amount=so.items_subtotal_amount,
                shop_discount_amount=so.shop_discount_amount,
                shipping_fee_amount=so.shipping_fee_amount,
                total_amount=so.total_amount,
                voucher_code=voucher_code,
                commission_rate_snapshot=float(so.commission_rate_snapshot),
                items=[
                    OrderItemResponse(
                        id=it.id,
                        product_id=it.product_id,
                        product_name=it.product_name_snapshot,
                        sku=it.sku_snapshot,
                        image_url=it.image_snapshot,
                        unit_price_amount=it.unit_price_amount,
                        quantity=it.quantity,
                        line_subtotal_amount=it.line_subtotal_amount,
                        discount_allocated_amount=it.discount_allocated_amount,
                        line_net_amount=it.line_net_amount,
                        commission_rate_snapshot=float(it.commission_rate_snapshot),
                    )
                    for it in so.items
                ],
            )
        )

    parent_resp = ParentOrderResponse(
        id=parent.id,
        order_number=parent.order_number,
        status=parent.status,
        payment_status=parent.payment_status,
        items_subtotal_amount=parent.items_subtotal_amount,
        shop_discount_total_amount=parent.shop_discount_total_amount,
        shipping_total_amount=parent.shipping_total_amount,
        grand_total_amount=parent.grand_total_amount,
        sub_order_count=parent.sub_order_count,
        payment_method=parent.payment_method,
        payment_expires_at=parent.payment_expires_at,
        shipping_address_snapshot=parent.shipping_address_snapshot,
        customer_note=parent.customer_note,
        created_at=parent.created_at,
        sub_orders=sub_responses,
    )

    if payment is None and parent.payments:
        payment = parent.payments[-1]

    payment_resp = PaymentResponse(
        payment_id=payment.id if payment else 0,
        status=payment.status if payment else "PENDING",
        payment_url=None,
        expires_at=parent.payment_expires_at,
    )

    return CheckoutResponse(parent_order=parent_resp, payment=payment_resp)


# ============================================================== checkout
def _resolve_items(
    db: Session, customer_id: int, request: CheckoutRequest
) -> list[tuple[int, Optional[int], int]]:
    if request.source == "DIRECT":
        assert request.items is not None
        return [(i.product_id, i.variant_id, i.quantity) for i in request.items]

    cart = db.scalar(select(Cart).where(Cart.user_id == customer_id))
    if cart is None:
        raise APIError("CART_EMPTY", "Giỏ hàng trống.", status_code=422)
    items = db.scalars(select(CartItem).where(CartItem.cart_id == cart.id)).all()
    if not items:
        raise APIError("CART_EMPTY", "Giỏ hàng trống.", status_code=422)
    return [(ci.product_id, None, ci.quantity) for ci in items]


def _try_find_idempotent_order(
    db: Session, customer_id: int, idempotency_key: Optional[str]
) -> Optional[ParentOrder]:
    if not idempotency_key:
        return None
    return db.scalar(
        select(ParentOrder).where(
            ParentOrder.customer_id == customer_id,
            ParentOrder.idempotency_key == idempotency_key,
        )
    )


def create_order(
    db: Session,
    customer: User,
    request: CheckoutRequest,
    idempotency_key: str,
) -> CheckoutResponse:
    if not idempotency_key:
        raise APIError(
            "VALIDATION_ERROR", "Thiếu header Idempotency-Key.", status_code=400
        )

    existing = _try_find_idempotent_order(db, customer.id, idempotency_key)
    if existing is not None:
        return _build_response(db, existing)

    try:
        # (1) Resolve items
        items = _resolve_items(db, customer.id, request)
        if not items:
            raise APIError("CART_EMPTY", "Giỏ hàng trống.", status_code=422)

        # (2) Load & validate products + variants
        product_ids = list({pid for pid, _, _ in items})
        products = db.scalars(
            select(Product)
            .options(selectinload(Product.variants))
            .where(Product.id.in_(product_ids))
        ).all()
        product_map: dict[int, Product] = {p.id: p for p in products}
        resolved_lines: list[tuple[Product, ProductVariant, int]] = []

        for pid, vid, qty in items:
            if pid not in product_map:
                raise APIError(
                    "PRODUCT_NOT_FOUND",
                    f"Sản phẩm {pid} không tồn tại.",
                    status_code=422,
                    details={"product_id": pid},
                )
            p = product_map[pid]
            if p.status != "ACTIVE":
                raise APIError(
                    "PRODUCT_NOT_ACTIVE",
                    f"Sản phẩm '{p.name}' không còn bán.",
                    status_code=422,
                    details={"product_id": pid},
                )
            variant = _get_effective_variant(p, vid)
            if variant is None:
                raise APIError(
                    "VARIANT_NOT_FOUND",
                    f"Sản phẩm '{p.name}' chưa có phiên bản khả dụng.",
                    status_code=422,
                    details={"product_id": pid},
                )
            resolved_lines.append((p, variant, qty))

        # (3) Load & validate shops
        shop_ids = list({p.shop_id for p, _, _ in resolved_lines})
        shops = db.scalars(select(Shop).where(Shop.id.in_(shop_ids))).all()
        shop_map: dict[int, Shop] = {s.id: s for s in shops}

        for sid in shop_ids:
            shop = shop_map.get(sid)
            if shop is None or shop.status != "APPROVED":
                raise APIError(
                    "SHOP_NOT_APPROVED",
                    f"Shop {sid} chưa được duyệt hoặc đã đóng.",
                    status_code=422,
                    details={"shop_id": sid},
                )

        # (4) Chặn mua SP của Shop mình
        for p, _, _ in resolved_lines:
            if shop_map[p.shop_id].owner_id == customer.id:
                raise APIError(
                    "OWN_SHOP_PRODUCT",
                    "Không thể mua sản phẩm thuộc Shop của chính bạn.",
                    status_code=422,
                    details={"product_id": p.id},
                )

        # (5) Giới hạn số Sub-order
        max_sub = _get_int_config(db, "max_sub_orders_per_parent", 10)
        if len(shop_ids) > max_sub:
            raise APIError(
                "MAX_SUB_ORDERS_EXCEEDED",
                f"Một đơn chỉ được chứa tối đa {max_sub} Shop.",
                status_code=422,
                details={"count": len(shop_ids), "max": max_sub},
            )

        # (6) Group by shop
        shop_items: dict[int, list[tuple[Product, ProductVariant, int]]] = defaultdict(list)
        for p, v, qty in resolved_lines:
            shop_items[p.shop_id].append((p, v, qty))

        # (7) Validate + tính 3 tầng voucher (Shop + Sàn + Freeship)
        voucher_by_shop: dict[int, Voucher] = {}
        discount_by_shop: dict[int, int] = {}
        if request.voucher_codes:
            for shop_id, code in request.voucher_codes.items():
                if not code:
                    continue
                if shop_id not in shop_items:
                    raise APIError(
                        "VOUCHER_SHOP_MISMATCH",
                        f"Voucher của shop {shop_id} không có sản phẩm trong đơn.",
                        status_code=422,
                    )
                v = _load_and_validate_voucher(
                    db, shop_id, code.strip().upper(), customer.id, shop_items[shop_id]
                )
                has_collected = db.scalar(
                    select(UserVoucher.id).where(
                        UserVoucher.user_id == customer.id,
                        UserVoucher.voucher_id == v.id,
                    )
                )
                if not has_collected:
                    raise APIError(
                        "VOUCHER_NOT_COLLECTED",
                        f"Bạn cần thu thập mã '{v.code}' của Shop trước khi sử dụng.",
                        status_code=422,
                    )
                voucher_by_shop[shop_id] = v
                discount_by_shop[shop_id] = _calculate_voucher_discount(
                    v, shop_items[shop_id]
                )

        default_shipping_fee = _get_int_config(db, "default_shipping_fee", 30000)

        platform_voucher: Optional[Voucher] = None
        platform_discount_total = 0
        platform_eligible_shops: set[int] = set()
        platform_eligible_products: set[int] = set()
        if request.platform_voucher_code:
            pv = db.scalar(
                select(Voucher).where(
                    Voucher.scope == "PLATFORM",
                    Voucher.code == request.platform_voucher_code.strip().upper(),
                )
            )
            if pv is None:
                raise APIError("VOUCHER_INVALID", "Mã giảm giá sàn không tồn tại.", status_code=422)
            ok, disc, reason, elig_shops, elig_pids = _evaluate_platform_voucher_for_lines(
                db, pv, customer.id, resolved_lines, default_shipping_fee
            )
            if not ok:
                raise APIError("VOUCHER_INVALID", reason or "Mã giảm giá sàn không hợp lệ.", status_code=422)
            platform_voucher = pv
            platform_discount_total = disc
            platform_eligible_shops = elig_shops
            platform_eligible_products = elig_pids

        freeship_voucher: Optional[Voucher] = None
        shipping_discount_total = 0
        freeship_eligible_shops: set[int] = set()
        if request.freeship_voucher_code:
            fv = db.scalar(
                select(Voucher).where(
                    Voucher.scope == "FREESHIP",
                    Voucher.code == request.freeship_voucher_code.strip().upper(),
                )
            )
            if fv is None:
                raise APIError("VOUCHER_INVALID", "Mã miễn phí vận chuyển không tồn tại.", status_code=422)
            ok, disc, reason, elig_shops, _ = _evaluate_platform_voucher_for_lines(
                db, fv, customer.id, resolved_lines, default_shipping_fee
            )
            if not ok:
                raise APIError("VOUCHER_INVALID", reason or "Mã freeship không hợp lệ.", status_code=422)
            freeship_voucher = fv
            shipping_discount_total = disc
            freeship_eligible_shops = elig_shops

        # (8) RESERVE STOCK trên ProductVariant – atomic
        for p, v, qty in resolved_lines:
            stmt = (
                update(ProductVariant)
                .where(
                    ProductVariant.id == v.id,
                    ProductVariant.status == "ACTIVE",
                    ProductVariant.stock_quantity - ProductVariant.reserved_quantity >= qty,
                )
                .values(reserved_quantity=ProductVariant.reserved_quantity + qty)
                .execution_options(synchronize_session=False)
            )
            if db.execute(stmt).rowcount == 0:
                fresh = db.get(ProductVariant, v.id)
                available = (
                    (fresh.stock_quantity - fresh.reserved_quantity) if fresh else 0
                )
                raise APIError(
                    "OUT_OF_STOCK",
                    f"Sản phẩm '{p.name}' không đủ tồn kho.",
                    status_code=422,
                    details={
                        "product_id": p.id,
                        "variant_id": v.id,
                        "requested": qty,
                        "available": available,
                    },
                )

        # (9) Configs
        default_rate = _get_default_commission_rate(db)
        expiry_minutes = _get_int_config(db, "payment_expiry_minutes", 1440)

        now = utcnow()
        payment_expires_at = now + timedelta(minutes=expiry_minutes)

        # Phân bổ giảm giá Sàn & Freeship theo các shop hợp lệ
        elig_plat_list = [sid for sid in shop_items if sid in platform_eligible_shops]
        elig_plat_subs = [
            sum(
                _effective_price(v) * qty
                for p, v, qty in shop_items[sid]
                if p.id in platform_eligible_products
            )
            for sid in elig_plat_list
        ]
        plat_allocs = dict(
            zip(elig_plat_list, _allocate_discount(elig_plat_subs, platform_discount_total))
        )

        elig_ship_list = [sid for sid in shop_items if sid in freeship_eligible_shops]
        ship_allocs = dict(
            zip(
                elig_ship_list,
                _allocate_discount(
                    [default_shipping_fee] * len(elig_ship_list), shipping_discount_total
                ),
            )
        )

        # (10) Tạo Parent Order
        parent = ParentOrder(
            order_number=_generate_order_number(),
            customer_id=customer.id,
            status="AWAITING_PAYMENT",
            payment_status="UNPAID",
            platform_voucher_id=platform_voucher.id if platform_voucher else None,
            platform_discount_total_amount=platform_discount_total,
            freeship_voucher_id=freeship_voucher.id if freeship_voucher else None,
            shipping_discount_total_amount=shipping_discount_total,
            payment_method=request.payment_method,
            payment_expires_at=payment_expires_at,
            shipping_address_snapshot=request.shipping_address.model_dump(),
            customer_note=request.customer_note,
            idempotency_key=idempotency_key,
            sub_order_count=len(shop_ids),
        )
        db.add(parent)
        db.flush()

        # (11) Tạo Sub-orders + OrderItems + Commissions
        items_subtotal_total = 0
        shop_discount_total = 0
        shipping_total = 0
        sub_seq = 0
        first_sub_id: Optional[int] = None

        for shop_id, items_list in shop_items.items():
            sub_seq += 1
            shop = shop_map[shop_id]
            voucher = voucher_by_shop.get(shop_id)
            shop_discount = discount_by_shop.get(shop_id, 0)
            plat_disc = plat_allocs.get(shop_id, 0)
            ship_disc = ship_allocs.get(shop_id, 0)

            rate = (
                shop.override_commission_rate
                if shop.override_commission_rate is not None
                else default_rate
            )

            subtotal = sum(_effective_price(v) * qty for _, v, qty in items_list)
            shop_discount = min(shop_discount, subtotal)
            shipping_fee = default_shipping_fee
            total = max(0, subtotal - shop_discount - plat_disc + shipping_fee - ship_disc)

            sub = SubOrder(
                sub_order_number=f"{parent.order_number}-SO{sub_seq:02d}",
                parent_order_id=parent.id,
                shop_id=shop_id,
                voucher_id=voucher.id if voucher else None,
                status="AWAITING_PAYMENT",
                items_subtotal_amount=subtotal,
                shop_discount_amount=shop_discount,
                platform_discount_amount=plat_disc,
                shipping_discount_amount=ship_disc,
                shipping_fee_amount=shipping_fee,
                total_amount=total,
                commission_rate_snapshot=rate,
            )
            db.add(sub)
            db.flush()
            if first_sub_id is None:
                first_sub_id = sub.id

            line_subtotals = [_effective_price(v) * qty for _, v, qty in items_list]
            allocations = _allocate_discount(line_subtotals, shop_discount)

            for (p, v, qty), sub_line, disc in zip(
                items_list, line_subtotals, allocations
            ):
                img = v.image_url or (
                    p.image_urls[0]
                    if p.image_urls and isinstance(p.image_urls, list)
                    else None
                )
                unit_price = _effective_price(v)

                db.add(
                    OrderItem(
                        sub_order_id=sub.id,
                        product_id=p.id,
                        product_name_snapshot=p.name,
                        sku_snapshot=v.sku,
                        image_snapshot=img,
                        unit_price_amount=unit_price,
                        quantity=qty,
                        line_subtotal_amount=sub_line,
                        discount_allocated_amount=disc,
                        line_net_amount=sub_line - disc,
                        commission_rate_snapshot=rate,
                    )
                )

            commission_base = subtotal - shop_discount
            commission_amount = int(
                (Decimal(commission_base) * rate).quantize(
                    Decimal("1"), rounding=ROUND_HALF_UP
                )
            )
            shop_net = commission_base - commission_amount + shipping_fee

            db.add(
                Commission(
                    sub_order_id=sub.id,
                    shop_id=shop_id,
                    commission_base_amount=commission_base,
                    rate_snapshot=rate,
                    commission_amount=commission_amount,
                    shop_net_amount=shop_net,
                    status="ESTIMATED",
                )
            )

            if voucher is not None:
                upd = (
                    update(Voucher)
                    .where(
                        Voucher.id == voucher.id,
                        or_(
                            Voucher.usage_limit.is_(None),
                            Voucher.used_count < Voucher.usage_limit,
                        ),
                    )
                    .values(used_count=Voucher.used_count + 1)
                    .execution_options(synchronize_session=False)
                )
                if db.execute(upd).rowcount == 0:
                    raise APIError(
                        "VOUCHER_INVALID",
                        "Voucher vừa hết lượt. Vui lòng bỏ voucher và thử lại.",
                        status_code=422,
                        details={"shop_id": shop_id, "code": voucher.code},
                    )
                db.add(
                    VoucherUsage(
                        voucher_id=voucher.id,
                        customer_id=customer.id,
                        sub_order_id=sub.id,
                        discount_amount=shop_discount,
                    )
                )

            items_subtotal_total += subtotal
            shop_discount_total += shop_discount
            shipping_total += shipping_fee

        # Ghi nhận lượt sử dụng cho Voucher Sàn & Freeship
        if platform_voucher is not None:
            upd_pv = (
                update(Voucher)
                .where(
                    Voucher.id == platform_voucher.id,
                    or_(
                        Voucher.usage_limit.is_(None),
                        Voucher.used_count < Voucher.usage_limit,
                    ),
                )
                .values(used_count=Voucher.used_count + 1)
                .execution_options(synchronize_session=False)
            )
            if db.execute(upd_pv).rowcount == 0:
                raise APIError("VOUCHER_INVALID", "Mã giảm giá sàn vừa hết lượt.", status_code=422)
            if first_sub_id:
                db.add(
                    VoucherUsage(
                        voucher_id=platform_voucher.id,
                        customer_id=customer.id,
                        sub_order_id=first_sub_id,
                        discount_amount=platform_discount_total,
                    )
                )

        if freeship_voucher is not None:
            upd_fv = (
                update(Voucher)
                .where(
                    Voucher.id == freeship_voucher.id,
                    or_(
                        Voucher.usage_limit.is_(None),
                        Voucher.used_count < Voucher.usage_limit,
                    ),
                )
                .values(used_count=Voucher.used_count + 1)
                .execution_options(synchronize_session=False)
            )
            if db.execute(upd_fv).rowcount == 0:
                raise APIError("VOUCHER_INVALID", "Mã miễn phí vận chuyển vừa hết lượt.", status_code=422)

        # (12) Cập nhật totals Parent
        parent.items_subtotal_amount = items_subtotal_total
        parent.shop_discount_total_amount = shop_discount_total
        parent.shipping_total_amount = shipping_total
        parent.grand_total_amount = max(
            0,
            items_subtotal_total
            - shop_discount_total
            - platform_discount_total
            + shipping_total
            - shipping_discount_total,
        )

        # Kiểm tra số dư Ví Nexus trước khi tạo đơn nếu khách chọn thanh toán bằng Ví
        if request.payment_method == "NEXUS_WALLET":
            wallet_bal = _get_customer_wallet_balance(db, customer.id)
            if wallet_bal < parent.grand_total_amount:
                raise APIError(
                    "INSUFFICIENT_WALLET_BALANCE",
                    f"Số dư Ví Nexus không đủ (hiện có {wallet_bal:,}đ, cần {parent.grand_total_amount:,}đ).".replace(",", "."),
                    status_code=422,
                )

        # (13) Payment PENDING
        payment = Payment(
            parent_order_id=parent.id,
            provider=request.payment_method,
            amount=parent.grand_total_amount,
            status="PENDING",
        )
        db.add(payment)

        # Tự động gửi tin nhắn xác nhận đơn hàng từ từng Shop sang Khách hàng
        db.flush()
        created_subs = db.scalars(
            select(SubOrder)
            .options(selectinload(SubOrder.items))
            .where(SubOrder.parent_order_id == parent.id)
        ).all()
        for so in created_subs:
            items_brief = [
                {
                    "product_name": it.product_name_snapshot,
                    "quantity": it.quantity,
                    "unit_price": it.unit_price_amount,
                    "image_url": it.image_snapshot,
                }
                for it in so.items
            ]
            send_auto_order_message_from_shop(
                db=db,
                customer_id=customer.id,
                shop_id=so.shop_id,
                parent_order=parent,
                sub_order=so,
                items_summary=items_brief,
            )
            
        # (14) COMMIT
        db.commit()

        # Nếu thanh toán bằng Ví Nexus -> Xác nhận PAID + ghi ESCROW ngay lập tức
        if request.payment_method == "NEXUS_WALLET":
            return pay_parent_order(db, customer_id=customer.id, order_id=parent.id)

        return _build_response(db, parent, payment)

    except IntegrityError as exc:
        db.rollback()
        if "uq_parent_orders_idempotency" in str(exc.orig):
            existing = _try_find_idempotent_order(
                db, customer.id, idempotency_key
            )
            if existing is not None:
                return _build_response(db, existing)
        raise
    except Exception:
        db.rollback()
        raise


def pay_parent_order(
    db: Session, customer_id: int, order_id: int
) -> CheckoutResponse:
    """Xác nhận thanh toán thành công và ghi bút toán kép EXTERNAL_CUSTOMER -> ESCROW."""
    parent = db.scalar(
        select(ParentOrder)
        .options(
            selectinload(ParentOrder.sub_orders),
            selectinload(ParentOrder.payments),
        )
        .where(
            ParentOrder.id == order_id,
            ParentOrder.customer_id == customer_id,
        )
        .with_for_update()
    )
    if parent is None:
        raise APIError("ORDER_NOT_FOUND", "Đơn hàng không tồn tại.", status_code=404)
    if parent.payment_status == "PAID":
        return _build_response(db, parent)
    if parent.status != "AWAITING_PAYMENT":
        raise APIError(
            "INVALID_STATUS",
            f"Không thể thanh toán đơn ở trạng thái {parent.status}.",
            status_code=422,
        )

    now = utcnow()
    payment = (
        parent.payments[-1]
        if parent.payments
        else Payment(
            parent_order_id=parent.id,
            provider=parent.payment_method,
            amount=parent.grand_total_amount,
        )
    )
    payment.status = "SUCCEEDED"
    payment.provider_txn_id = f"TXN-{uuid4().hex[:12].upper()}"
    payment.paid_at = now
    db.add(payment)
    db.flush()

    parent.status = "PAID"
    parent.payment_status = "PAID"
    parent.paid_at = now

    for sub in parent.sub_orders:
        if sub.status == "AWAITING_PAYMENT":
            sub.status = "CONFIRMED"
            sub.confirmed_at = now

    pay_desc = (
        f"Thanh toán đơn {parent.order_number} bằng Ví Nexus"
        if parent.payment_method == "NEXUS_WALLET"
        else f"Khách thanh toán đơn {parent.order_number}"
    )

    post_journal(
        db,
        lines=[
            LedgerLine(
                entry_type="PAYMENT_RECEIVED",
                account_type="EXTERNAL_CUSTOMER",
                amount=-parent.grand_total_amount,
                parent_order_id=parent.id,
                description=pay_desc,
            ),
            LedgerLine(
                entry_type="PAYMENT_RECEIVED",
                account_type="ESCROW",
                amount=parent.grand_total_amount,
                parent_order_id=parent.id,
                description=f"Tiền vào Escrow đơn {parent.order_number}",
            ),
        ],
        idempotency_prefix=f"pay:{parent.id}",
    )

    db.commit()
    return _build_response(db, parent, payment)