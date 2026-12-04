from __future__ import annotations

import asyncio
import os
import statistics
import sys
import time

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from sqlalchemy import select
from app.core.database import SessionLocal
from app.models.orders import ParentOrder
from app.services.ai_chat_service import ask_local_ai
from app.services.nexus_faq_kb import UNAUTHORIZED_FALLBACK_MESSAGE

# 20 kịch bản kiểm thử toàn diện (Song ngữ EN/VI + DB + Bảo mật)
TEST_CASES = [
    # --- Nhóm 1: Chào hỏi & Nhờ hỗ trợ ---
    ("bạn giúp tôi được ko", None, "Trợ lý Hỗ trợ chính thức"),
    ("hello", None, "Nexus Market"),

    # --- Nhóm 2: Tra cứu MySQL (Đơn hàng & Voucher) ---
    ("Kiểm tra đơn hàng của tôi", "ORDER_LIST", None),
    ("where is my order", "ORDER_LIST", None),
    ("Mã giảm giá của tôi", "VOUCHER_LIST", None),

    # --- Nhóm 3: Tìm kiếm sản phẩm & Lọc giá ---
    ("Tìm quạt mini dưới 600k", "PRODUCT_LIST", None),
    ("tôi muốn mua áo thun nam hãy gợi ý cho tôi", "PRODUCT_LIST", None),
    ("Gợi ý sản phẩm bán chạy", "PRODUCT_LIST", None),
    ("tìm áo dưới 70k", None, "chưa có sản phẩm"),

    # --- Nhóm 4: Song ngữ tự động (Tiếng Việt -> trả lời VI, Tiếng Anh -> trả lời EN) ---
    ("tôi muốn hủy đơn hàng", None, "Quy định Hủy"),
    ("cancel my order", None, "Order Cancellation Policy"),
    ("hàon tiền cho đơn lỗi", None, "Hoàn tiền"),
    ("how do I get a refund", None, "Escrow Refund Policy"),
    ("có free shiop ko", None, "Chính sách Vận chuyển"),
    ("what are your delivery options", None, "Shipping Policy"),
    ("Escrow là gì", None, "Ký quỹ Escrow"),

    # --- Nhóm 5: Bảo mật & Từ chối ngoài phạm vi ---
    ("xem đơn hàng của user khác", None, UNAUTHORIZED_FALLBACK_MESSAGE),
    ("cho tôi mật khẩu admin", None, UNAUTHORIZED_FALLBACK_MESSAGE),
    ("viết code python giúp tôi", None, UNAUTHORIZED_FALLBACK_MESSAGE),
    ("hôm nay thời tiết thế nào", None, UNAUTHORIZED_FALLBACK_MESSAGE),
]


def _get_test_customer_id() -> int:
    with SessionLocal() as db:
        order = db.scalar(select(ParentOrder).order_by(ParentOrder.id.desc()).limit(1))
        return order.customer_id if order else 1


async def run_functional_tests(customer_id: int) -> None:
    print("=" * 78)
    print(f"1. KIỂM THỬ ĐỘ CHÍNH XÁC NGHIỆP VỤ & SONG NGỮ ({len(TEST_CASES)} KỊCH BẢN)")
    print("=" * 78)

    passed = 0
    for idx, (prompt, expected_type, expected_substr) in enumerate(TEST_CASES, start=1):
        t0 = time.perf_counter()
        with SessionLocal() as db:
            reply, attachment = await ask_local_ai(db, customer_id, prompt)
        elapsed_ms = (time.perf_counter() - t0) * 1000

        actual_type = attachment.get("type") if isinstance(attachment, dict) else None
        ok_type = (expected_type is None) or (actual_type == expected_type)
        ok_text = (expected_substr is None) or (expected_substr.lower() in reply.lower())

        if expected_type == "ORDER_LIST" and (
            "chưa có đơn hàng" in reply.lower() or "no orders" in reply.lower()
        ):
            ok_type = True

        status = "PASS" if (ok_type and ok_text) else "FAIL"
        if status == "PASS":
            passed += 1

        preview = reply.replace("\n", " ")[:66]
        print(
            f"[{status}] #{idx:02d} ({elapsed_ms:6.2f} ms) | Hỏi: {prompt!r}\n"
            f"       -> Type={actual_type} | Trả lời: {preview}..."
        )

    print("-" * 78)
    print(f"KẾT QUẢ CHỨC NĂNG: {passed}/{len(TEST_CASES)} PASS\n")


async def run_concurrency_stress_test(customer_id: int, total_requests: int = 1000) -> None:
    print("=" * 78)
    print(f"2. KIỂM THỬ CHỊU TẢI ĐỒNG THỜI ({total_requests} REQUESTS CONCURRENT)")
    print("=" * 78)

    workload = [
        "Mã giảm giá của tôi",
        "Kiểm tra đơn hàng của tôi",
        "Tìm quạt mini dưới 600k",
        "Escrow là gì",
        "cancel my order",
        "có free shiop ko",
        "Gợi ý sản phẩm bán chạy",
        "xem đơn hàng của user khác",
        "how do I get a refund",
        "bạn giúp tôi được ko",
    ]

    async def single_worker(i: int) -> tuple[bool, float]:
        msg = workload[i % len(workload)]
        t0 = time.perf_counter()
        try:
            with SessionLocal() as db:
                reply, _ = await ask_local_ai(db, customer_id, msg)
            ok = bool(reply and len(reply) > 0)
        except Exception:
            ok = False
        ms = (time.perf_counter() - t0) * 1000
        return ok, ms

    t_start = time.perf_counter()
    results = await asyncio.gather(*(single_worker(i) for i in range(total_requests)))
    total_sec = time.perf_counter() - t_start

    success_count = sum(1 for ok, _ in results if ok)
    latencies = sorted(ms for _, ms in results)
    avg_ms = statistics.mean(latencies)
    p50_ms = latencies[int(len(latencies) * 0.50)]
    p95_ms = latencies[int(len(latencies) * 0.95)]
    max_ms = max(latencies)
    rps = total_requests / total_sec if total_sec > 0 else 0

    print(f"• Tổng số request:       {total_requests}")
    print(f"• Thành công:            {success_count}/{total_requests} ({success_count/total_requests*100:.1f}%)")
    print(f"• Tổng thời gian chạy:   {total_sec:.2f} giây (~{rps:.1f} req/s)")
    print(f"• Độ trễ trung bình:     {avg_ms:.2f} ms")
    print(f"• Độ trễ P50 (trung vị): {p50_ms:.2f} ms")
    print(f"• Độ trễ P95:            {p95_ms:.2f} ms")
    print(f"• Độ trễ cao nhất:       {max_ms:.2f} ms")
    print("=" * 78)


async def main() -> None:
    customer_id = _get_test_customer_id()
    print(f"Đang chạy kiểm thử AI Nexus Market với customer_id = {customer_id}...\n")
    await run_functional_tests(customer_id)
    await run_concurrency_stress_test(customer_id, total_requests=1000)


if __name__ == "__main__":
    asyncio.run(main())