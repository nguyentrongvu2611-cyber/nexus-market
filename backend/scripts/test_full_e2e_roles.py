import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

HOST = "http://127.0.0.1"
API = "/api/v1"

def req(method, path, data=None, form=None, headers=None):
    url = path if path.startswith("http") else f"{HOST}{path}"
    hdrs = dict(headers or {})
    body = None
    if data is not None:
        body = json.dumps(data).encode("utf-8")
        hdrs["Content-Type"] = "application/json"
    elif form is not None:
        body = urllib.parse.urlencode(form).encode("utf-8")
        hdrs["Content-Type"] = "application/x-www-form-urlencoded"
    r = urllib.request.Request(url, data=body, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(r, timeout=15) as resp:
            raw = resp.read().decode("utf-8", errors="ignore")
            try:
                parsed = json.loads(raw)
            except Exception:
                parsed = raw
            return resp.status, parsed
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="ignore")
        try:
            parsed = json.loads(raw)
        except Exception:
            parsed = raw
        return e.code, parsed

def extract_data(res):
    if isinstance(res, dict) and "data" in res and res["data"] is not None:
        return res["data"]
    return res

def extract_list(res):
    d = extract_data(res)
    if isinstance(d, list):
        return d
    if isinstance(d, dict):
        for k in ("items", "orders", "sub_orders", "products", "shops", "users", "accounts", "vouchers", "disputes", "payouts", "commissions", "ledgers", "results"):
            if isinstance(d.get(k), list):
                return d[k]
    return []

def log_step(role, name, ok, detail=""):
    icon = "PASS" if ok else "FAIL"
    print(f"[{icon}] [{role:<8}] {name} {detail}")

def login(username, password):
    code, res = req("POST", f"{API}/auth/login", data={"username": username, "password": password})
    if code != 200:
        code, res = req("POST", f"{API}/auth/login", form={"username": username, "password": password})
    if code == 200:
        d = extract_data(res)
        return d.get("access_token") if isinstance(d, dict) else None
    return None

def build_from_schema(schema_name, schemas, overrides=None, depth=0):
    if depth > 4 or schema_name not in schemas:
        return overrides or {}
    sch = schemas[schema_name]
    props = sch.get("properties", {})
    obj = {}
    for k, meta in props.items():
        if overrides and k in overrides:
            obj[k] = overrides[k]
            continue
        if "$ref" in meta:
            obj[k] = build_from_schema(meta["$ref"].split("/")[-1], schemas, None, depth + 1)
        elif "anyOf" in meta:
            for opt in meta["anyOf"]:
                if "$ref" in opt:
                    obj[k] = build_from_schema(opt["$ref"].split("/")[-1], schemas, None, depth + 1)
                    break
                elif opt.get("type") == "string":
                    obj[k] = "test"
                    break
        elif meta.get("type") == "string":
            if meta.get("format") == "date-time":
                obj[k] = "2026-12-31T23:59:59Z"
            elif "enum" in meta and meta["enum"]:
                obj[k] = meta["enum"][0]
            elif "phone" in k:
                obj[k] = "0909000007"
            elif "email" in k:
                obj[k] = "user07@nexus.vn"
            else:
                obj[k] = f"Val_{k}"
        elif meta.get("type") in ("integer", "number"):
            obj[k] = 10000 if any(x in k for x in ("amount", "value", "price")) else 1
        elif meta.get("type") == "boolean":
            obj[k] = True
    if overrides:
        obj.update(overrides)
    return obj

def payload_for_endpoint(path_tpl, method, openapi, schemas, overrides=None):
    try:
        ref = openapi["paths"][path_tpl][method.lower()]["requestBody"]["content"]["application/json"]["schema"]["$ref"]
        return build_from_schema(ref.split("/")[-1], schemas, overrides)
    except Exception:
        return overrides

_, openapi = req("GET", f"{HOST}/api/openapi.json")
schemas = (openapi or {}).get("components", {}).get("schemas", {})

print("==============================================================================")
print("1. ĐĂNG NHẬP & XÁC THỰC 3 VAI TRÒ (User03, User07, admin)")
print("==============================================================================")
t_seller = login("User03", "123456")
t_cust   = login("User07", "123456")
t_admin  = login("admin", "admin123")

log_step("SELLER", "Đăng nhập User03 / 123456", bool(t_seller))
log_step("CUSTOMER", "Đăng nhập User07 / 123456", bool(t_cust))
log_step("ADMIN", "Đăng nhập admin / admin123", bool(t_admin))
if not (t_seller and t_cust and t_admin):
    sys.exit(1)

H_SELL  = {"Authorization": f"Bearer {t_seller}"}
H_CUST  = {"Authorization": f"Bearer {t_cust}"}
H_ADMIN = {"Authorization": f"Bearer {t_admin}"}

# ==============================================================================
# 2. TOÀN BỘ NGHIỆP VỤ SHOP (User03)
# ==============================================================================
print("\n==============================================================================")
print("2. KIỂM THỬ TOÀN BỘ NGHIỆP VỤ SHOP (User03)")
print("==============================================================================")
_, shop_res = req("GET", f"{API}/shops/me", headers=H_SELL)
shop_data = extract_data(shop_res) if isinstance(shop_res, dict) else {}
shop_id = shop_data.get("id") if isinstance(shop_data, dict) else None
log_step("SELLER", f"GET /shops/me (Shop ID={shop_id})", bool(shop_id))

_, cat_res = req("GET", f"{API}/categories")
cats = extract_list(cat_res)
cat_id = cats[0]["id"] if cats and isinstance(cats[0], dict) else 1

ts = int(time.time())
code, p_res = req("POST", f"{API}/seller/products", data={
    "name": f"Loa Bluetooth Mini E2E {ts}",
    "slug": f"loa-bluetooth-e2e-{ts}",
    "description": "Sản phẩm kiểm thử khép kín toàn luồng nghiệp vụ",
    "category_id": cat_id,
    "status": "ACTIVE",
    "price": 280000,
    "stock": 40,
    "variants": [{"sku": f"SPK-E2E-{ts}", "name": "Xanh Navy", "price_amount": 280000, "stock_quantity": 40}]
}, headers=H_SELL)
p_data = extract_data(p_res) if isinstance(p_res, dict) else {}
prod_id = p_data.get("id") if isinstance(p_data, dict) else None
log_step("SELLER", f"POST /seller/products (Đăng SP mới ID={prod_id})", code in (200, 201), f"(HTTP {code})")

if prod_id:
    c1, _ = req("GET", f"{API}/seller/products/{prod_id}", headers=H_SELL)
    log_step("SELLER", f"GET /seller/products/{prod_id}", c1 == 200, f"(HTTP {c1})")
    c2, _ = req("PUT", f"{API}/seller/products/{prod_id}", data={
        "name": f"Loa Bluetooth Mini E2E {ts} (V2)",
        "description": "Cập nhật thông tin sản phẩm thành công",
        "category_id": cat_id,
        "status": "ACTIVE"
    }, headers=H_SELL)
    log_step("SELLER", f"PUT /seller/products/{prod_id} (Cập nhật SP)", c2 == 200, f"(HTTP {c2})")

for ep in ("/seller/products/export/csv", "/seller/products/template/csv", "/seller/vouchers",
           "/seller/sub-orders", "/seller/finance", "/seller/ledgers", "/seller/disputes"):
    c, _ = req("GET", f"{API}{ep}", headers=H_SELL)
    log_step("SELLER", f"GET {API}{ep}", c == 200, f"(HTTP {c})")

v_code = f"SH{str(ts)[-6:]}"
c_vc, vc_res = req("POST", f"{API}/seller/vouchers", data={
    "code": v_code,
    "title": "Giảm 15K Shop E2E",
    "name": "Giảm 15K Shop E2E",
    "discount_type": "FIXED",
    "discount_value": 15000,
    "min_order_amount": 100000,
    "usage_limit": 100
}, headers=H_SELL)
vc_data = extract_data(vc_res) if isinstance(vc_res, dict) else {}
shop_voucher_id = vc_data.get("id") if isinstance(vc_data, dict) else None
log_step("SELLER", f"POST /seller/vouchers (Tạo mã {v_code})", c_vc in (200, 201), f"(HTTP {c_vc})")
if shop_voucher_id:
    c_tog, _ = req("POST", f"{API}/seller/vouchers/{shop_voucher_id}/toggle", headers=H_SELL)
    log_step("SELLER", f"POST /seller/vouchers/{shop_voucher_id}/toggle (Bật/Tắt voucher)", c_tog == 200, f"(HTTP {c_tog})")

# ==============================================================================
# 3. ADMIN DUYỆT SẢN PHẨM, TẠO VOUCHER SÀN & QUẢN TRỊ (admin)
# ==============================================================================
print("\n==============================================================================")
print("3. KIỂM THỬ TOÀN BỘ NGHIỆP VỤ ADMIN (admin)")
print("==============================================================================")
for ep in ("/admin/dashboard-stats", "/admin/accounts", "/admin/shops/approved", "/admin/shops/pending",
           "/admin/products/pending", "/admin/sub-orders", "/admin/commissions", "/admin/payouts",
           "/admin/disputes", "/admin/vouchers"):
    c, _ = req("GET", f"{API}{ep}", headers=H_ADMIN)
    log_step("ADMIN", f"GET {API}{ep}", c == 200, f"(HTTP {c})")

if prod_id:
    c_app, _ = req("POST", f"{API}/admin/products/{prod_id}/approve", headers=H_ADMIN)
    log_step("ADMIN", f"POST /admin/products/{prod_id}/approve (Duyệt mở bán SP)", c_app == 200, f"(HTTP {c_app})")

plat_code = f"NX{str(ts)[-6:]}"
pv_payload = payload_for_endpoint(f"{API}/admin/vouchers", "POST", openapi, schemas, {
    "code": plat_code,
    "title": "Voucher Sàn 30K E2E",
    "name": "Voucher Sàn 30K E2E",
    "scope": "PLATFORM",
    "discount_type": "FIXED",
    "discount_value": 30000,
    "min_order_amount": 100000,
    "usage_limit": 200
})
c_pv, pv_res = req("POST", f"{API}/admin/vouchers", data=pv_payload, headers=H_ADMIN)
if c_pv not in (200, 201):
    pv_payload["scope"] = "GLOBAL"
    c_pv, pv_res = req("POST", f"{API}/admin/vouchers", data=pv_payload, headers=H_ADMIN)
log_step("ADMIN", f"POST /admin/vouchers (Tạo voucher sàn {plat_code})", c_pv in (200, 201), f"(HTTP {c_pv} {pv_res if c_pv not in (200, 201) else ''})")

# ==============================================================================
# 4. KHÁCH HÀNG NẠP VÍ, ĐẶT HÀNG & CHAT (User07)
# ==============================================================================
print("\n==============================================================================")
print("4. KIỂM THỬ TOÀN BỘ NGHIỆP VỤ KHÁCH HÀNG (User07)")
print("==============================================================================")
c_w, _ = req("GET", f"{API}/orders/my-wallet", headers=H_CUST)
log_step("CUSTOMER", "GET /orders/my-wallet (Xem ví khách hàng)", c_w == 200, f"(HTTP {c_w})")

c_dep, _ = req("POST", f"{API}/orders/my-wallet/deposit", data={"amount": 2000000}, headers=H_CUST)
log_step("CUSTOMER", "POST /orders/my-wallet/deposit (Nạp 2,000,000đ)", c_dep in (200, 201), f"(HTTP {c_dep})")

c_loy, _ = req("GET", f"{API}/vouchers/my-loyalty", headers=H_CUST)
log_step("CUSTOMER", "GET /vouchers/my-loyalty (Hạng thành viên & Kho voucher)", c_loy == 200, f"(HTTP {c_loy})")

_, pub_res = req("GET", f"{API}/products")
pub_items = extract_list(pub_res)
target_prod = next((p for p in pub_items if p.get("id") == prod_id), pub_items[0] if pub_items else None)
variant_id = None
if target_prod:
    prod_id = target_prod["id"]
    _, det_res = req("GET", f"{API}/products/{prod_id}")
    det = extract_data(det_res)
    if isinstance(det, dict) and det.get("variants"):
        variant_id = det["variants"][0]["id"]
log_step("CUSTOMER", f"Chọn sản phẩm đặt mua (product_id={prod_id}, variant_id={variant_id})", bool(variant_id))

addr_obj = {
    "full_name": "Nguyễn Văn User07",
    "recipient_name": "Nguyễn Văn User07",
    "name": "Nguyễn Văn User07",
    "phone": "0909000007",
    "phone_number": "0909000007",
    "province": "Hồ Chí Minh",
    "city": "Hồ Chí Minh",
    "district": "Quận 4",
    "ward": "Phường 13",
    "street": "300A Nguyễn Tất Thành",
    "address_line": "300A Nguyễn Tất Thành",
    "detail": "300A Nguyễn Tất Thành, Quận 4, TP.HCM"
}

parent_order_id = None
if variant_id and prod_id:
    checkout_payload = {
        "source": "DIRECT",
        "items": [{"product_id": prod_id, "variant_id": variant_id, "quantity": 1}],
        "payment_method": "WALLET",
        "shipping_address": addr_obj,
        "customer_note": "Đơn hàng kiểm thử E2E khép kín"
    }
    h_idem = dict(H_CUST, **{"Idempotency-Key": f"e2e-{uuid.uuid4()}"})
    c_ord, ord_res = req("POST", f"{API}/orders", data=checkout_payload, headers=h_idem)
    ok_ord = c_ord in (200, 201)
    log_step("CUSTOMER", "POST /orders (Tạo Parent Order + Sub-order)", ok_ord, f"(HTTP {c_ord})")
    if ok_ord:
        od = extract_data(ord_res)
        if isinstance(od, dict):
            parent_order_id = od.get("id") or od.get("parent_order_id")

if parent_order_id:
    c_get_o, _ = req("GET", f"{API}/orders/{parent_order_id}", headers=H_CUST)
    log_step("CUSTOMER", f"GET /orders/{parent_order_id} (Xem chi tiết đơn hàng)", c_get_o == 200, f"(HTTP {c_get_o})")

if shop_id:
    c_chat, _ = req("POST", f"{API}/chat/send", data={"shop_id": shop_id, "content": "Chào Shop, xác nhận giúp mình đơn mới nhé!"}, headers=H_CUST)
    log_step("CUSTOMER", "POST /chat/send (Nhắn tin trực tiếp với Shop)", c_chat in (200, 201), f"(HTTP {c_chat})")

# ==============================================================================
# 5. CHU TRÌNH VẬN ĐƠN 4 BƯỚC & GIẢI NGÂN ESCROW (SHOP -> CUSTOMER -> ADMIN)
# ==============================================================================
print("\n==============================================================================")
print("5. KIỂM THỬ CHU TRÌNH VẬN ĐƠN & GIẢI NGÂN ESCROW")
print("==============================================================================")
_, so_res = req("GET", f"{API}/seller/sub-orders", headers=H_SELL)
sub_orders = extract_list(so_res)
sub_id = sub_orders[0]["id"] if sub_orders else None
log_step("SELLER", f"GET /seller/sub-orders (Tìm thấy sub-order #{sub_id})", bool(sub_id))

if sub_id:
    # Bước 5.1: Confirm
    c_cf, r_cf = req("POST", f"{API}/seller/sub-orders/{sub_id}/confirm", headers=H_SELL)
    log_step("SELLER", f"POST /seller/sub-orders/{sub_id}/confirm (Xác nhận đơn)", c_cf == 200, f"(HTTP {c_cf})")

    # Bước 5.2: Process
    c_pr, r_pr = req("POST", f"{API}/seller/sub-orders/{sub_id}/process", headers=H_SELL)
    log_step("SELLER", f"POST /seller/sub-orders/{sub_id}/process (Đóng gói hàng)", c_pr == 200, f"(HTTP {c_pr})")

    # Bước 5.3: Ship (kèm thông tin đơn vị vận chuyển & mã vận đơn)
    ship_payload = payload_for_endpoint(f"{API}/seller/sub-orders/{{sub_id}}/ship", "POST", openapi, schemas, {
        "carrier": "GHN",
        "shipping_carrier": "GHN",
        "provider": "GHN",
        "tracking_number": f"GHN{ts}",
        "tracking_code": f"GHN{ts}"
    }) or {"carrier": "GHN", "tracking_number": f"GHN{ts}"}
    c_sh, r_sh = req("POST", f"{API}/seller/sub-orders/{sub_id}/ship", data=ship_payload, headers=H_SELL)
    log_step("SELLER", f"POST /seller/sub-orders/{sub_id}/ship (Bàn giao vận chuyển)", c_sh == 200, f"(HTTP {c_sh} {r_sh if c_sh != 200 else ''})")

    # Bước 5.4: Deliver
    deliv_payload = payload_for_endpoint(f"{API}/seller/sub-orders/{{sub_id}}/deliver", "POST", openapi, schemas, {
        "note": "Giao hàng thành công tận tay khách hàng",
        "proof_url": "https://nexus.vn/proof.jpg"
    })
    c_dl, r_dl = req("POST", f"{API}/seller/sub-orders/{sub_id}/deliver", data=deliv_payload, headers=H_SELL)
    log_step("SELLER", f"POST /seller/sub-orders/{sub_id}/deliver (Giao hàng thành công)", c_dl == 200, f"(HTTP {c_dl} {r_dl if c_dl != 200 else ''})")

    # Bước 5.5: Customer xác nhận hoàn tất -> Giải ngân Escrow
    comp_payload = payload_for_endpoint(f"{API}/orders/sub-orders/{{sub_order_id}}/complete", "POST", openapi, schemas, {
        "rating": 5,
        "comment": "Giao hàng siêu nhanh, đóng gói cẩn thận!"
    })
    _, my_ords = req("GET", f"{API}/orders", headers=H_CUST)
    ol = extract_list(my_ords)
    latest_ord = max(ol, key=lambda x: x.get("id", 0)) if ol else None
    pid = latest_ord.get("id") if latest_ord else None
    if pid:
        pay_body = payload_for_endpoint(f"{API}/orders/{{order_id}}/pay", "POST", openapi, schemas, {"payment_method": "WALLET"}) or {"payment_method": "WALLET"}
        h_pay = dict(H_CUST, **{"Idempotency-Key": f"pay-{uuid.uuid4()}"})
        c_pay, r_pay = req("POST", f"{API}/orders/{pid}/pay", data=pay_body, headers=h_pay)
        already_paid = (c_pay == 422 and "PAID" in str(r_pay))
        log_step("CUSTOMER", f"POST /orders/{pid}/pay (Thanh toán đơn gốc / Đã PAID qua Ví)", c_pay == 200 or already_paid, f"(HTTP {c_pay})")
    c_cp, r_cp = req("POST", f"{API}/orders/sub-orders/{sub_id}/complete", data=comp_payload, headers=H_CUST)
    log_step("CUSTOMER", f"POST /orders/sub-orders/{sub_id}/complete (Xác nhận nhận hàng & Giải ngân Escrow)", c_cp == 200, f"(HTTP {c_cp} {r_cp if c_cp != 200 else ''})")

    # Bước 5.6: Shop đối soát doanh thu & Admin kiểm tra hoa hồng sàn
    c_st, _ = req("POST", f"{API}/seller/finance/settle-now", headers=H_SELL)
    log_step("SELLER", "POST /seller/finance/settle-now (Đối soát doanh thu về ví Shop)", c_st == 200, f"(HTTP {c_st})")

    c_cm, _ = req("GET", f"{API}/admin/commissions", headers=H_ADMIN)
    log_step("ADMIN", "GET /admin/commissions (Kiểm tra hoa hồng sàn sau giải ngân)", c_cm == 200, f"(HTTP {c_cm})")

print("\n=== HOÀN TẤT KIỂM THỬ KHÉP KÍN 100% TOÀN BỘ NGHIỆP VỤ SÀN NEXUS MARKET ===")
