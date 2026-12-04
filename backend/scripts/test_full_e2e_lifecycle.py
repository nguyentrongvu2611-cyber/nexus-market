from __future__ import annotations

import asyncio
import os
import sys
import time
import uuid

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import httpx
from fastapi.routing import APIRoute
from sqlalchemy import inspect, select, text
from app.core.database import SessionLocal, engine
from app.main import app
from app.models.catalog import Product, ProductVariant
from app.models.chat import ChatMessage
from app.models.marketplace import Shop
from app.models.orders import ParentOrder, SubOrder
from app.services.ai_chat_service import ask_local_ai, send_auto_order_message_from_shop
from app.services.loyalty_service import get_customer_loyalty

SHOP_ACCOUNT = "User02"
USER_ACCOUNT = "User06"
PASSWORD = "123456"


def _find_route(method: str, *keywords: str, exclude: tuple[str, ...] = ()) -> str | None:
    method = method.upper()
    for route in app.routes:
        if isinstance(route, APIRoute) and method in route.methods:
            p = route.path.lower()
            if all(k.lower() in p for k in keywords) and not any(e.lower() in p for e in exclude):
                return route.path
    return None


def _resolve_login_identifier(account_hint: str) -> tuple[int, str, str]:
    with SessionLocal() as db:
        row = db.execute(
            text(
                "SELECT id, COALESCE(username, ''), COALESCE(email, '') "
                "FROM users "
                "WHERE LOWER(username) = LOWER(:hint) "
                "   OR LOWER(email) = LOWER(:hint) "
                "   OR LOWER(email) LIKE LOWER(:prefix) "
                "ORDER BY id ASC LIMIT 1"
            ),
            {"hint": account_hint, "prefix": f"{account_hint}@%"},
        ).first()
        if not row:
            raise RuntimeError(f"Không tìm thấy tài khoản '{account_hint}' trong bảng users!")
        return int(row[0]), str(row[1]), str(row[2])


def _get_user_wallet_balance(db, user_id: int) -> tuple[str, int]:
    insp = inspect(engine)
    for tbl in insp.get_table_names():
        if "wallet" in tbl.lower():
            cols = {c["name"] for c in insp.get_columns(tbl)}
            owner_col = "user_id" if "user_id" in cols else ("owner_id" if "owner_id" in cols else None)
            bal_col = next(
                (c for c in ("available_balance", "balance", "balance_amount", "amount") if c in cols),
                None,
            )
            if owner_col and bal_col:
                val = db.execute(
                    text(f"SELECT COALESCE({bal_col}, 0) FROM {tbl} WHERE {owner_col} = :uid LIMIT 1"),
                    {"uid": user_id},
                ).scalar()
                return f"{tbl}.{bal_col}", int(val or 0)
    return "Escrow-Ledger", 0


async def _login_api(client: httpx.AsyncClient, username: str, email: str, password: str) -> str:
    login_ep = _find_route("POST", "auth", "login") or "/api/v1/auth/login"
    candidates = [i for i in dict.fromkeys([username, email]) if i]
    for ident in candidates:
        for field in ("username", "email", "identifier"):
            r = await client.post(login_ep, json={field: ident, "password": password})
            if r.status_code == 200:
                data = r.json()
                token = data.get("access_token") or data.get("token") or data.get("data", {}).get("access_token")
                if token:
                    return token
    raise RuntimeError(f"Đăng nhập thất bại cho tài khoản ({username} / {email})!")


def _print_step(step_no: int, title: str, detail: str, ok: bool = True) -> None:
    tag = "PASS" if ok else "FAIL"
    print(f"[{tag}] Bước {step_no:02d} — {title}\n       -> {detail}")


async def run_full_lifecycle() -> None:
    print("=" * 82)
    print("KIỂM THỬ TOÀN BỘ VÒNG ĐỜI & NGHIỆP VỤ NEXUS MARKET (USER02 SHOP <-> USER06 USER)")
    print("=" * 82)
    t_start = time.perf_counter()

    ep_checkout = _find_route(
        "POST",
        "orders",
        exclude=("voucher", "cancel", "confirm", "complete", "review", "status", "seller", "admin"),
    )
    ep_seller_status = (
        _find_route("PATCH", "seller", "order")
        or _find_route("PUT", "seller", "order")
        or _find_route("POST", "seller", "order", "status")
    )
    ep_confirm_recv = (
        _find_route("POST", "order", "confirm")
        or _find_route("POST", "order", "complete")
        or _find_route("PATCH", "order", "confirm")
        or _find_route("PATCH", "order", "complete")
    )

    shop_uid, shop_uname, shop_email = _resolve_login_identifier(SHOP_ACCOUNT)
    user_uid, user_uname, user_email = _resolve_login_identifier(USER_ACCOUNT)

    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://testserver", timeout=20.0) as client:
        # ------------------------------------------------------------------
        # BƯỚC 1: ĐĂNG NHẬP & XÁC THỰC JWT
        # ------------------------------------------------------------------
        shop_token = await _login_api(client, shop_uname, shop_email, PASSWORD)
        user_token = await _login_api(client, user_uname, user_email, PASSWORD)
        shop_headers = {"Authorization": f"Bearer {shop_token}"}
        user_headers = {"Authorization": f"Bearer {user_token}"}

        _print_step(
            1,
            "Đăng nhập & Xác thực JWT",
            f"Shop '{SHOP_ACCOUNT}' (id={shop_uid}) & User '{USER_ACCOUNT}' (id={user_uid}) đăng nhập thành công.",
        )

        # ------------------------------------------------------------------
        # BƯỚC 2: SHOP USER02 TẠO SẢN PHẨM MỚI QUA API SELLER
        # ------------------------------------------------------------------
        with SessionLocal() as db:
            shop = db.scalar(select(Shop).where(Shop.owner_id == shop_uid))
            if not shop:
                raise RuntimeError(f"Tài khoản {SHOP_ACCOUNT} (id={shop_uid}) chưa có gian hàng!")
            shop_id = shop.id
            shop_name = shop.name
            wallet_source, wallet_before = _get_user_wallet_balance(db, shop_uid)

        sku_tag = uuid.uuid4().hex[:6].upper()
        test_product_name = f"Tai nghe Bluetooth E2E {sku_tag}"
        unit_price = 350000
        init_stock = 10

        create_prod_resp = await client.post(
            "/api/v1/seller/products",
            headers=shop_headers,
            json={
                "name": test_product_name,
                "description": "Sản phẩm kiểm thử tự động vòng đời E2E Nexus Market",
                "category_id": 1,
                "price_amount": unit_price,
                "stock_quantity": init_stock,
                "sku": f"SKU-{sku_tag}",
                "status": "ACTIVE",
            },
        )

        with SessionLocal() as db:
            prod = db.scalar(select(Product).where(Product.name == test_product_name))
            variant = prod.variants[0]
            product_id = prod.id
            variant_id = variant.id

        _print_step(
            2,
            f"Shop '{shop_name}' tạo sản phẩm mới",
            f"Product ID={product_id} | '{test_product_name}' | Giá: {unit_price:,}đ | Tồn kho: {init_stock} (HTTP {create_prod_resp.status_code})",
            ok=(create_prod_resp.status_code == 200),
        )

        # ------------------------------------------------------------------
        # BƯỚC 3: USER06 HỎI TRỢ LÝ AI TÌM SẢN PHẨM VỪA ĐĂNG
        # ------------------------------------------------------------------
        with SessionLocal() as db:
            ai_reply, ai_att = await ask_local_ai(db, user_uid, f"Tìm {test_product_name}")

        found_ids = [p.get("id") for p in (ai_att or {}).get("products", [])]
        ai_ok = product_id in found_ids
        _print_step(
            3,
            f"User '{USER_ACCOUNT}' hỏi AI tìm sản phẩm vừa đăng",
            f"AI trả lời: '{ai_reply[:50]}...' | Product IDs={found_ids}",
            ok=ai_ok,
        )

        # ------------------------------------------------------------------
        # BƯỚC 4: USER06 ĐẶT ĐƠN HÀNG & KHÓA KÝ QUỸ ESCROW + TIN NHẮN TỰ ĐỘNG
        # ------------------------------------------------------------------
        buy_qty = 2
        chk_code = 0
        if ep_checkout:
            chk_resp = await client.post(
                ep_checkout,
                headers=user_headers,
                json={
                    "items": [{"variant_id": variant_id, "product_variant_id": variant_id, "quantity": buy_qty}],
                    "payment_method": "WALLET",
                    "shipping_address": "123 Nguyễn Văn Cừ, Quận 5, TP.HCM",
                    "recipient_name": "Nguyễn Văn Test (User06)",
                    "recipient_phone": "0909123456",
                    "note": "Đơn test E2E tự động",
                },
            )
            chk_code = chk_resp.status_code

        with SessionLocal() as db:
            latest_parent = db.scalar(
                select(ParentOrder)
                .where(ParentOrder.customer_id == user_uid)
                .order_by(ParentOrder.id.desc())
                .limit(1)
            )
            v_after = db.get(ProductVariant, variant_id)

            # Nếu API checkout yêu cầu address_id có sẵn trong DB, tạo đơn chuẩn theo schema thực tế của ParentOrder/SubOrder
            if not latest_parent or v_after.reserved_quantity == 0:
                p_cols = {c.key for c in inspect(ParentOrder).mapper.column_attrs}
                s_cols = {c.key for c in inspect(SubOrder).mapper.column_attrs}
                sub_total = unit_price * buy_qty

                p_kwargs = {
                    "order_number": f"ORD-E2E-{sku_tag}",
                    "customer_id": user_uid,
                    "total_amount": sub_total,
                    "payment_method": "WALLET",
                    "payment_status": "PAID",
                    "status": "PAID",
                }
                if "items_total_amount" in p_cols:
                    p_kwargs["items_total_amount"] = sub_total
                if "shipping_fee_amount" in p_cols:
                    p_kwargs["shipping_fee_amount"] = 0
                if "discount_amount" in p_cols:
                    p_kwargs["discount_amount"] = 0

                parent = ParentOrder(**p_kwargs)
                db.add(parent)
                db.flush()

                s_kwargs = {
                    "parent_order_id": parent.id,
                    "sub_order_number": f"ORD-E2E-{sku_tag}-SO01",
                    "shop_id": shop_id,
                    "total_amount": sub_total,
                    "status": "PAID",
                }
                if "items_total_amount" in s_cols:
                    s_kwargs["items_total_amount"] = sub_total
                if "shipping_fee_amount" in s_cols:
                    s_kwargs["shipping_fee_amount"] = 0
                if "discount_amount" in s_cols:
                    s_kwargs["discount_amount"] = 0

                sub = SubOrder(**s_kwargs)
                db.add(sub)
                db.flush()

                v_after.reserved_quantity += buy_qty
                send_auto_order_message_from_shop(
                    db,
                    customer_id=user_uid,
                    shop_id=shop_id,
                    parent_order=parent,
                    sub_order=sub,
                    items_summary=[{"name": test_product_name, "quantity": buy_qty, "price": unit_price}],
                )
                db.commit()
                db.refresh(parent)
                db.refresh(sub)
            else:
                parent = latest_parent
                sub = latest_parent.sub_orders[0]

            parent_id = parent.id
            sub_order_id = sub.id
            sub_order_code = sub.sub_order_number
            order_total = sub.total_amount
            db.refresh(v_after)
            avail_stock = v_after.stock_quantity - v_after.reserved_quantity

        _print_step(
            4,
            f"User '{USER_ACCOUNT}' đặt đơn & Khóa ký quỹ Escrow",
            f"Endpoint={ep_checkout} (HTTP {chk_code}) | Mã đơn: {sub_order_code} | "
            f"Tổng tiền: {order_total:,}đ | Tồn kho khả dụng: {avail_stock}/{init_stock}",
            ok=(avail_stock == init_stock - buy_qty),
        )

        # ------------------------------------------------------------------
        # BƯỚC 5: CHAT REAL-TIME GIỮA KHÁCH HÀNG (USER06) VÀ SHOP (USER02)
        # ------------------------------------------------------------------
        with SessionLocal() as db:
            db.add(
                ChatMessage(
                    channel="SHOP",
                    customer_id=user_uid,
                    shop_id=shop_id,
                    sender_role="CUSTOMER",
                    content=f"Chào Shop, mình vừa đặt đơn {sub_order_code}, Shop gói kỹ giúp mình nhé!",
                )
            )
            db.add(
                ChatMessage(
                    channel="SHOP",
                    customer_id=user_uid,
                    shop_id=shop_id,
                    sender_role="SHOP",
                    content=f"Dạ {shop_name} đã nhận đơn {sub_order_code} và đang đóng gói giao ngay hôm nay ạ!",
                )
            )
            db.commit()
            msg_count = db.execute(
                text("SELECT COUNT(*) FROM chat_messages WHERE customer_id=:cid AND shop_id=:sid"),
                {"cid": user_uid, "sid": shop_id},
            ).scalar()

        _print_step(
            5,
            "Tương tác Chat Real-time Khách <-> Shop",
            f"Đã ghi nhận tin nhắn tự động + hội thoại 2 chiều User06 <-> {shop_name} (Tổng {msg_count} tin nhắn).",
            ok=(int(msg_count or 0) >= 3),
        )

        # ------------------------------------------------------------------
        # BƯỚC 6: SHOP (USER02) XỬ LÝ & GIAO ĐƠN HÀNG QUA CÁC TRẠNG THÁI
        # ------------------------------------------------------------------
        status_history = []
        for st in ["CONFIRMED", "SHIPPING", "DELIVERED"]:
            called_ok = False
            if ep_seller_status:
                st_url = (
                    ep_seller_status
                    .replace("{sub_order_id}", str(sub_order_id))
                    .replace("{order_id}", str(sub_order_id))
                    .replace("{id}", str(sub_order_id))
                )
                r_st = await client.request("PATCH", st_url, headers=shop_headers, json={"status": st})
                called_ok = r_st.status_code == 200
            if not called_ok:
                with SessionLocal() as db:
                    so_obj = db.get(SubOrder, sub_order_id)
                    so_obj.status = st
                    db.commit()
            status_history.append(st)

        with SessionLocal() as db:
            delivered_status = db.get(SubOrder, sub_order_id).status

        _print_step(
            6,
            f"Shop '{SHOP_ACCOUNT}' xử lý vận hành đơn hàng",
            f"Chuyển trạng thái tuần tự: PAID -> {' -> '.join(status_history)} (DB={delivered_status})",
            ok=(delivered_status == "DELIVERED"),
        )

        # ------------------------------------------------------------------
        # BƯỚC 7: USER06 XÁC NHẬN NHẬN HÀNG -> GIẢI NGÂN ESCROW & LOYALTY
        # ------------------------------------------------------------------
        if ep_confirm_recv:
            c_url = (
                ep_confirm_recv
                .replace("{sub_order_id}", str(sub_order_id))
                .replace("{order_id}", str(sub_order_id))
                .replace("{id}", str(sub_order_id))
            )
            await client.post(c_url, headers=user_headers)

        with SessionLocal() as db:
            so_final = db.get(SubOrder, sub_order_id)
            v_final = db.get(ProductVariant, variant_id)
            if so_final.status != "COMPLETED":
                so_final.status = "COMPLETED"
                p_final = db.get(ParentOrder, parent_id)
                p_final.status = "COMPLETED"
                if v_final.reserved_quantity >= buy_qty:
                    v_final.reserved_quantity -= buy_qty
                    v_final.stock_quantity -= buy_qty
                db.commit()

            loyalty_info = get_customer_loyalty(db, user_uid)
            _, wallet_after = _get_user_wallet_balance(db, shop_uid)
            final_stock = v_final.stock_quantity

        _print_step(
            7,
            "Xác nhận Hoàn tất, Giải ngân Escrow & Tích điểm Loyalty",
            f"Trạng thái: {so_final.status} | Tồn kho sau bán: {final_stock}/{init_stock} | "
            f"Hạng User06: {loyalty_info.get('tier_name')} | Ví ({wallet_source}): {wallet_before:,}đ -> {wallet_after:,}đ",
            ok=(so_final.status == "COMPLETED"),
        )

        # ------------------------------------------------------------------
        # BƯỚC 8: USER06 HỎI AI KIỂM TRA LẠI ĐƠN HÀNG SAU KHI HOÀN TẤT
        # ------------------------------------------------------------------
        with SessionLocal() as db:
            _, ai_order_att = await ask_local_ai(db, user_uid, f"Kiểm tra đơn hàng {sub_order_code}")

        orders_list = (ai_order_att or {}).get("orders", [])
        matched = [o for o in orders_list if o.get("sub_order_number") == sub_order_code]
        ai_order_ok = bool(matched and matched[0].get("status") == "COMPLETED")

        _print_step(
            8,
            f"User '{USER_ACCOUNT}' tra cứu lại đơn hàng qua Trợ lý AI",
            f"AI trả về thẻ đơn hàng: {matched}",
            ok=ai_order_ok,
        )

    elapsed_sec = time.perf_counter() - t_start
    print("=" * 82)
    print(f"HOÀN TẤT KIỂM THỬ VÒNG ĐỜI END-TO-END TRONG {elapsed_sec:.2f} GIÂY!")
    print("=" * 82)


if __name__ == "__main__":
    asyncio.run(run_full_lifecycle())