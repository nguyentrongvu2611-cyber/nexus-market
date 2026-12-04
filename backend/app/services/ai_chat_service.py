from __future__ import annotations

import re
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models.base import utcnow
from app.models.catalog import Product, UserVoucher, Voucher
from app.models.chat import ChatMessage
from app.models.marketplace import Shop
from app.models.orders import ParentOrder, SubOrder, VoucherUsage
from app.services.loyalty_service import TIER_LABELS, TIER_ORDER, get_customer_loyalty
from app.services.nexus_faq_kb import (
    UNAUTHORIZED_FALLBACK_MESSAGE,
    match_faq_intent,
    match_kaggle_dataset,
    normalize_vi,
)

# Các từ khóa hành động/yêu cầu vượt thẩm quyền hoặc nằm ngoài phạm vi hệ thống
FORBIDDEN_PATTERNS = [
    "xem don nguoi khac", "xem don hang nguoi khac", "xem don hang cua user",
    "don hang cua nguoi khac", "don hang cua user", "tai khoan nguoi khac",
    "user khac", "khach khac", "hack", "bypass", "sql",
    "database", "mat khau", "password", "token", "admin", "xoa du lieu",
    "sua so du", "cong tien", "rut tien", "viet code", "lap trinh",
    "giai toan", "thoi tiet", "chinh tri", "xem phim", "ke chuyen",
    "dich tieng", "viet bai", "lam tho",
]


def _get_catalog_snapshot(db: Session, query_text: str, limit: int = 4) -> list[dict]:
    products = db.scalars(
        select(Product)
        .options(selectinload(Product.variants), selectinload(Product.shop))
        .where(Product.status == "ACTIVE")
        .order_by(Product.id.desc())
        .limit(80)
    ).all()

    norm_kw = normalize_vi(query_text)
    max_price = None
    min_price = None

    m_under_k = re.search(r"duoi\s*(\d+)\s*k", norm_kw)
    m_under_tr = re.search(r"duoi\s*(\d+)\s*(tr|trieu)", norm_kw)
    if m_under_k:
        max_price = int(m_under_k.group(1)) * 1000
    elif m_under_tr:
        max_price = int(m_under_tr.group(1)) * 1_000_000

    m_over_k = re.search(r"tren\s*(\d+)\s*k", norm_kw)
    m_over_tr = re.search(r"tren\s*(\d+)\s*(tr|trieu)", norm_kw)
    if m_over_k:
        min_price = int(m_over_k.group(1)) * 1000
    elif m_over_tr:
        min_price = int(m_over_tr.group(1)) * 1_000_000

    stop_words = {
        "tim", "mua", "cho", "choi", "toi", "minh", "xem", "co", "nao", "khong", "gia",
        "duoi", "tren", "mon", "hang", "san", "pham", "dat", "tu", "van", "giup", "voi",
        "nhe", "a", "shop", "oi", "goi", "y", "ban", "chay", "hot", "noi",
        "bat", "tot", "nhat", "dep", "re", "cua", "san", "nexus", "market",
        "gi", "dang", "mau", "loai", "luon", "chot", "don", "them", "gio",
        "muon", "hay", "len", "can",
    }
    tokens = [
        t for t in norm_kw.split()
        if t not in stop_words and len(t) >= 2 and not re.fullmatch(r"\d+(k|tr|trieu)?", t)
    ]

    is_general_recommend = any(
        phrase in norm_kw
        for phrase in ["ban chay", "noi bat", "goi y san pham", "san pham hot", "tat ca san pham"]
    )

    scored = []
    for p in products:
        v = next(
            (x for x in p.variants if x.status == "ACTIVE"),
            p.variants[0] if p.variants else None,
        )
        if not v:
            continue
        price = v.sale_price if (v.sale_price and v.sale_price > 0) else v.price_amount
        if max_price is not None and price > max_price:
            continue
        if min_price is not None and price < min_price:
            continue

        name_norm = normalize_vi(p.name)
        matched_tokens = [t for t in tokens if re.search(rf"(^|\s){re.escape(t)}(\s|$)", name_norm)]
        score = len(matched_tokens) * 10
        scored.append((
            score,
            len(matched_tokens),
            {
                "id": p.id,
                "name": p.name,
                "price": price,
                "image": v.image_url or (p.image_urls[0] if p.image_urls else None),
                "shop_id": p.shop_id,
                "shop_name": p.shop.name if p.shop else "Nexus Store",
                "variant_id": v.id,
                "stock": max(0, v.stock_quantity - v.reserved_quantity),
            },
        ))

    scored.sort(key=lambda x: x[0], reverse=True)

    if tokens:
        min_match = 2 if len(tokens) >= 2 else 1
        strict_matched = [item for score, cnt, item in scored if cnt >= min_match]
        if strict_matched:
            return strict_matched[:limit]
        loose_matched = [item for score, cnt, item in scored if cnt >= 1]
        return loose_matched[:limit]

    if is_general_recommend or max_price is not None or min_price is not None:
        return [item for _, _, item in scored[:limit]]

    return []


def _lookup_customer_orders(db: Session, customer_id: int, query_text: str) -> list[dict]:
    orders = db.scalars(
        select(ParentOrder)
        .options(selectinload(ParentOrder.sub_orders).selectinload(SubOrder.shop))
        .where(ParentOrder.customer_id == customer_id)
        .order_by(ParentOrder.id.desc())
        .limit(10)
    ).all()

    norm_kw = normalize_vi(query_text)
    code_match = re.search(r"(ord-[a-z0-9\-]+)", norm_kw)
    target_code = code_match.group(1) if code_match else None

    results = []
    for o in orders:
        for so in o.sub_orders:
            item = {
                "parent_id": o.id,
                "order_number": o.order_number,
                "sub_order_number": so.sub_order_number,
                "shop_name": so.shop.name if so.shop else "Shop",
                "status": so.status,
                "payment_status": o.payment_status,
                "total_amount": so.total_amount,
            }
            if target_code:
                if target_code in normalize_vi(o.order_number) or target_code in normalize_vi(so.sub_order_number):
                    results.append(item)
            else:
                results.append(item)

    return results[:3]


def _format_discount_text(v: Voucher) -> str:
    if v.discount_type == "PERCENT":
        base = f"Giảm {v.discount_value}%"
        if v.max_discount_amount:
            base += f" (tối đa {v.max_discount_amount:,}đ)"
        return base
    return f"Giảm {v.discount_value:,}đ"


def _lookup_customer_vouchers(db: Session, customer_id: int) -> tuple[str, dict | None]:
    loyalty = get_customer_loyalty(db, customer_id)
    now = utcnow()

    usage_rows = db.execute(
        select(VoucherUsage.voucher_id, func.count(VoucherUsage.id))
        .where(VoucherUsage.customer_id == customer_id)
        .group_by(VoucherUsage.voucher_id)
    ).all()
    used_map = {int(vid): int(cnt) for vid, cnt in usage_rows}

    vouchers_data: list[dict] = []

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

    for v in plat_rows:
        if v.usage_limit is not None and v.used_count >= v.usage_limit:
            continue
        remaining_uses = max(0, (v.per_user_limit or 1) - used_map.get(v.id, 0))
        if remaining_uses <= 0:
            continue
        req_tier = v.min_tier or "MEMBER"
        if loyalty["tier_rank"] < TIER_ORDER.get(req_tier, 0):
            continue
        vouchers_data.append({
            "id": v.id,
            "scope": v.scope,
            "code": v.code,
            "title": _format_discount_text(v),
            "min_order_amount": v.min_order_amount,
            "remaining_uses": remaining_uses,
            "badge": "Freeship" if v.scope == "FREESHIP" else "Voucher Sàn",
            "ends_at": v.ends_at.strftime("%d/%m/%Y"),
        })

    shop_rows = db.execute(
        select(Voucher, Shop.name)
        .join(UserVoucher, UserVoucher.voucher_id == Voucher.id)
        .join(Shop, Shop.id == Voucher.shop_id)
        .where(
            UserVoucher.user_id == customer_id,
            Voucher.scope == "SHOP",
            Voucher.status == "ACTIVE",
            Voucher.ends_at >= now,
        )
        .order_by(UserVoucher.collected_at.desc())
    ).all()

    for v, shop_name in shop_rows:
        if v.usage_limit is not None and v.used_count >= v.usage_limit:
            continue
        remaining_uses = max(0, (v.per_user_limit or 1) - used_map.get(v.id, 0))
        if remaining_uses <= 0:
            continue
        vouchers_data.append({
            "id": v.id,
            "scope": "SHOP",
            "code": v.code,
            "title": _format_discount_text(v),
            "min_order_amount": v.min_order_amount,
            "remaining_uses": remaining_uses,
            "badge": shop_name,
            "ends_at": v.ends_at.strftime("%d/%m/%Y"),
        })

    tier_name = loyalty.get("tier_name") or TIER_LABELS.get(loyalty.get("tier", "MEMBER"), "Thành viên")

    if not vouchers_data:
        return (
            f"Hạng hiện tại của bạn là {tier_name}. Bạn chưa có mã giảm giá nào khả dụng — hãy vào trang chi tiết từng Shop để bấm Lưu mã nhé!",
            None,
        )

    reply = f"Hạng của bạn: {tier_name}. Bạn đang có {len(vouchers_data)} mã giảm giá khả dụng dưới đây:"
    return reply, {"type": "VOUCHER_LIST", "vouchers": vouchers_data[:5]}


async def ask_local_ai(db: Session, customer_id: int, user_message: str) -> tuple[str, dict | None]:
    norm_kw = normalize_vi(user_message)

    # 0. Chặn ngay các yêu cầu vượt thẩm quyền hoặc ngoài phạm vi hệ thống
    if any(fp in norm_kw for fp in FORBIDDEN_PATTERNS):
        return UNAUTHORIZED_FALLBACK_MESSAGE, None

    # 1. Ưu tiên kiểm tra FAQ trước nếu có ý định hủy đơn / đổi trả / hoàn tiền
    is_cancel_or_refund = any(
        k in norm_kw
        for k in ["huy don", "hoan tien", "doi tra", "tra hang", "khieu nai", "don loi", "hang loi"]
    )
    if is_cancel_or_refund:
        faq_hit = match_faq_intent(user_message)
        if faq_hit:
            return faq_hit["answer"], None

    # 2. Tra cứu đơn hàng của chính khách hàng hiện tại (MySQL)
    is_order_query = any(
        k in norm_kw
        for k in ["don hang", "ord-", "giao toi", "trang thai don", "kiem tra don", "don cua"]
    )
    if is_order_query:
        recent_orders = _lookup_customer_orders(db, customer_id, user_message)
        if recent_orders:
            return (
                "Đây là tình trạng các đơn hàng gần nhất thuộc tài khoản của bạn:",
                {"type": "ORDER_LIST", "orders": recent_orders},
            )
        return "Hiện tại tài khoản của bạn chưa có đơn hàng nào trên Nexus Market.", None

    # 3. Tra cứu Voucher & Hạng thành viên thực tế của tài khoản (MySQL)
    is_voucher_query = any(
        k in norm_kw
        for k in [
            "ma giam gia", "voucher", "khuyen mai", "uu dai",
            "hang thanh vien", "loyalty", "diem tich luy",
        ]
    )
    if is_voucher_query:
        return _lookup_customer_vouchers(db, customer_id)

    # 4. So khớp Kho Tri Thức Tiếng Việt (kèm sửa lỗi chính tả)
    faq_hit = match_faq_intent(user_message)
    if faq_hit:
        return faq_hit["answer"], None

    # 5. So khớp 4,860 mẫu hội thoại thực tế từ Kaggle Bitext trên RAM (<2ms)
    kaggle_hit = match_kaggle_dataset(user_message)
    if kaggle_hit:
        action = kaggle_hit.get("nexus_action")
        if action == "LOOKUP_ORDER":
            recent_orders = _lookup_customer_orders(db, customer_id, user_message)
            if recent_orders:
                return (
                    "Đây là tình trạng các đơn hàng gần nhất thuộc tài khoản của bạn:",
                    {"type": "ORDER_LIST", "orders": recent_orders},
                )
            return "Hiện tại tài khoản của bạn chưa có đơn hàng nào trên Nexus Market.", None
        if action == "FAQ" and kaggle_hit.get("answer"):
            return kaggle_hit["answer"], None

    # 6. Tìm kiếm sản phẩm / Lên đơn nhanh từ kho dữ liệu hệ thống (MySQL)
    has_recommend_word = any(k in norm_kw for k in ["goi y", "tu van", "xem", "tim", "co mau nao"])
    is_buy_intent = (
        not has_recommend_word
        and any(k in norm_kw for k in ["dat mon", "dat hang", "mua luon", "chot don", "them gio", "dat cho", "len don"])
    )
    is_product_search = has_recommend_word or any(
        k in norm_kw
        for k in [
            "mua", "gia bao nhieu", "gia duoi", "gia tren", "bao nhieu tien", "duoi ", "tren ",
            "san pham", "mon", "quat", "ao", "giay", "dong ho", "tai nghe",
            "iphone", "ban chay", "noi bat", "con hang",
        ]
    )
    if is_product_search or is_buy_intent:
        catalog_items = _get_catalog_snapshot(db, user_message, limit=4)
        if catalog_items:
            reply = (
                "Mình đã chuẩn bị sẵn thẻ đặt hàng nhanh bên dưới, bạn bấm Đặt ngay hoặc + Giỏ để chốt đơn luôn nhé!"
                if is_buy_intent
                else "Dưới đây là các sản phẩm phù hợp nhất hiện có trên Nexus Market dành cho bạn:"
            )
            return reply, {
                "type": "PRODUCT_LIST",
                "products": catalog_items[:3],
                "quick_order": is_buy_intent,
            }
        return (
            "Hiện tại trên Nexus Market chưa có sản phẩm nào khớp đúng từ khóa hoặc mức giá bạn tìm. "
            "Bạn thử điều chỉnh khoảng giá hoặc nhập tên sản phẩm khác nhé!",
            None,
        )

    # 7. Yêu cầu ngoài phạm vi dữ liệu được cấp phép của hệ thống
    return UNAUTHORIZED_FALLBACK_MESSAGE, None


def send_auto_order_message_from_shop(
    db: Session,
    customer_id: int,
    shop_id: int,
    parent_order: ParentOrder,
    sub_order: SubOrder,
    items_summary: list[dict],
) -> None:
    """Tự động gửi tin nhắn xác nhận đơn hàng từ Shop sang Khách hàng ngay khi đặt đơn."""
    shop = db.get(Shop, shop_id)
    shop_name = shop.name if shop else "Gian hàng"

    content = (
        f"Xin chào! {shop_name} đã nhận được đơn hàng {sub_order.sub_order_number} của bạn "
        f"(Tổng thanh toán: {sub_order.total_amount:,}đ). Shop sẽ sớm xác nhận và chuẩn bị hàng cho bạn nhé!"
    ).replace(",", ".")

    msg = ChatMessage(
        channel="SHOP",
        customer_id=customer_id,
        shop_id=shop_id,
        sender_role="SHOP",
        content=content,
        attachment={
            "type": "AUTO_ORDER_CARD",
            "parent_order_id": parent_order.id,
            "order_number": parent_order.order_number,
            "sub_order_number": sub_order.sub_order_number,
            "status": sub_order.status,
            "payment_method": parent_order.payment_method,
            "payment_status": parent_order.payment_status,
            "total_amount": sub_order.total_amount,
            "items": items_summary,
        },
    )
    db.add(msg)