import os
import statistics
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor

BASE_URL = os.getenv("NEXUS_API_URL", "http://127.0.0.1:8001/api/v1")
CONCURRENCY = int(os.getenv("CONCURRENCY", "40"))
TOTAL_REQUESTS = int(os.getenv("TOTAL_REQUESTS", "200"))
ENDPOINTS = [
    "/products?limit=20",
    "/products?limit=10&page=2",
]


def hit(idx):
    path = ENDPOINTS[idx % len(ENDPOINTS)]
    url = f"{BASE_URL}{path}"
    t0 = time.perf_counter()
    try:
        with urllib.request.urlopen(url, timeout=10) as resp:
            resp.read()
            return resp.status, (time.perf_counter() - t0) * 1000
    except urllib.error.HTTPError as e:
        return e.code, (time.perf_counter() - t0) * 1000
    except Exception:
        return 0, (time.perf_counter() - t0) * 1000


def main():
    print(f"=== NEXUS MARKET - CONCURRENT LOAD SIMULATION ===")
    print(f"Target: {BASE_URL} | Concurrency: {CONCURRENCY} | Total Requests: {TOTAL_REQUESTS}")

    t_start = time.perf_counter()
    with ThreadPoolExecutor(max_workers=CONCURRENCY) as ex:
        res = list(ex.map(hit, range(TOTAL_REQUESTS)))
    elapsed = time.perf_counter() - t_start

    latencies = sorted(r[1] for r in res)
    ok = sum(1 for r in res if 200 <= r[0] < 300)
    err = TOTAL_REQUESTS - ok
    p95 = latencies[int(len(latencies) * 0.95) - 1]

    print("\n--- KET QUA DO HIEU NANG ---")
    print(f"Tong thoi gian : {elapsed:.2f} s")
    print(f"Thong luong    : {TOTAL_REQUESTS / elapsed:.2f} req/s")
    print(f"Thanh cong     : {ok}/{TOTAL_REQUESTS} ({ok * 100 / TOTAL_REQUESTS:.1f}%)")
    print(f"Loi            : {err}")
    print(f"Latency Avg    : {statistics.mean(latencies):.2f} ms")
    print(f"Latency P95    : {p95:.2f} ms")
    print(f"Latency Max    : {max(latencies):.2f} ms")


if __name__ == "__main__":
    main()
