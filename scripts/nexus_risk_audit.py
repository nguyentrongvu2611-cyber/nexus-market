import json
import os
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

BASE_URL = os.getenv("NEXUS_API_URL", "http://127.0.0.1:8001/api/v1")
ADMIN_EMAIL = os.getenv("ADMIN_EMAIL", "admin")
ADMIN_PASS = os.getenv("ADMIN_PASS", "admin123")
USER_EMAIL = os.getenv("USER_EMAIL", "user04")
USER_PASS = os.getenv("USER_PASS", "123456")


def req(method, path, body=None, token=None):
    url = f"{BASE_URL}{path}"
    data = json.dumps(body).encode("utf-8") if body is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    r = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(r, timeout=10) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        raw = e.read().decode("utf-8", errors="ignore")
        try:
            return e.code, json.loads(raw)
        except Exception:
            return e.code, {"raw": raw}


def login(email, password):
    st, data = req("POST", "/auth/login", {"username": email, "password": password})
    if st != 200:
        raise RuntimeError(f"Đăng nhập thất bại ({email}): HTTP {st} - {data}")
    payload = data.get("data", data)
    return payload.get("access_token") or payload.get("token")


def main():
    print(f"=== NEXUS MARKET - RISK & SECURITY AUDIT ({BASE_URL}) ===")
    admin_token = login(ADMIN_EMAIL, ADMIN_PASS)
    user_token = login(USER_EMAIL, USER_PASS)

    results = []

    # Case 1: Concurrency rút tiền ví (gửi 5 request song song với số tiền > 50% số dư)
    st_w, w_data = req("GET", "/orders/my-wallet", token=user_token)
    avail = (w_data.get("data") or {}).get("available_balance", 0)
    if st_w == 200 and avail >= 20000:
        withdraw_amt = max(10000, int(avail * 0.6))
        def do_withdraw(_):
            return req(
                "POST",
                "/orders/my-wallet/withdraw",
                {"amount": withdraw_amt, "bank_label": "Vietcombank - TEST"},
                token=user_token,
            )[0]
        with ThreadPoolExecutor(max_workers=5) as ex:
            codes = list(ex.map(do_withdraw, range(5)))
        ok_cnt = codes.count(200)
        passed = ok_cnt <= 1
        results.append(("1. Concurrency Wallet Withdraw (5 threads)", "PASS" if passed else "FAIL", f"HTTP codes={codes}"))
    else:
        results.append(("1. Concurrency Wallet Withdraw (5 threads)", "SKIP", f"Số dư không đủ để test ({avail})"))

    # Case 2: Bảo vệ tài khoản Admin gốc #1
    st2, _ = req(
        "POST",
        "/admin/accounts/1/roles",
        {"role_code": "ADMIN", "action": "revoke", "admin_password": ADMIN_PASS},
        token=admin_token,
    )
    results.append(("2. Root Admin #1 Protection", "PASS" if st2 == 403 else "FAIL", f"HTTP {st2} (kỳ vọng 403)"))

    # Case 3: Chặn tỷ lệ hoa hồng ngoài biên 0-100%
    st3a, _ = req("POST", "/admin/shops/1/commission-rate", {"commission_rate_percent": -5}, token=admin_token)
    st3b, _ = req("POST", "/admin/shops/1/commission-rate", {"commission_rate_percent": 150}, token=admin_token)
    results.append(("3. Commission Rate Bounds (0-100%)", "PASS" if (st3a == 400 and st3b == 400) else "FAIL", f"HTTP {st3a}, {st3b} (kỳ vọng 400)"))

    # Case 4: Chặn Voucher giảm > 100%
    st4, _ = req(
        "POST",
        "/admin/vouchers",
        {
            "scope": "PLATFORM",
            "code": "TEST_OVER_100",
            "discount_type": "PERCENT",
            "discount_value": 150,
            "min_order_amount": 0,
        },
        token=admin_token,
    )
    results.append(("4. Voucher Discount <= 100%", "PASS" if st4 in (400, 422) else "FAIL", f"HTTP {st4} (kỳ vọng 400/422)"))

    # Case 5: Chặn User thường gọi API Admin
    st5, _ = req("GET", "/admin/accounts", token=user_token)
    results.append(("5. RBAC - Block Non-Admin Access", "PASS" if st5 in (401, 403) else "FAIL", f"HTTP {st5} (kỳ vọng 401/403)"))

    print("\n{:<45} | {:<6} | {}".format("TEST CASE", "STATUS", "DETAIL"))
    print("-" * 85)
    for name, status, detail in results:
        print(f"{name:<45} | {status:<6} | {detail}")


if __name__ == "__main__":
    main()
