"""Realistic Concurrent Load & Performance Benchmark for WAREHOUSE TWIN AI.

Exercises real business workflows (analytics dashboard, digital twin scene,
inventory balances, OR-Tools route optimization) across 100 / 500 / 1000 requests
with HTTP keep-alive connection pooling and reports P50 / P95 / P99, throughput,
rate-limited (429), timeout, and error counts.
"""

from __future__ import annotations

import json
import statistics
import time
from concurrent.futures import ThreadPoolExecutor

import httpx

BASE_URL = "http://127.0.0.1:8000"


def run_benchmark(levels: tuple[tuple[int, int], ...] = ((100, 10), (500, 20), (1000, 30))) -> dict:
    limits = httpx.Limits(max_connections=64, max_keepalive_connections=32)
    with httpx.Client(base_url=BASE_URL, timeout=20.0, limits=limits) as client:
        client.post("/api/v1/demo/seed")
        login = client.post(
            "/api/v1/auth/login",
            json={"email": "demo@warehousetwin.ai", "password": "DemoPassword123!"},
        ).json()
        headers = {
            "Authorization": f"Bearer {login['access_token']}",
            "X-Organization-Id": login["active_organization_id"],
        }
        wh_id = client.get("/api/v1/warehouses", headers=headers).json()[0]["id"]

        endpoints = [
            ("GET", "/api/v1/analytics/dashboard", None),
            ("GET", f"/api/v1/digital-twin/{wh_id}", None),
            ("GET", "/api/v1/inventory/balances", None),
            ("POST", "/api/v1/routing/optimize", {"warehouse_id": wh_id, "persist": False}),
        ]

        report: list[dict] = []
        for total_reqs, workers in levels:
            latencies_ms: list[float] = []
            rate_limited = 0
            timeouts = 0
            errors = 0

            def _hit(i: int) -> tuple[float, int]:
                method, path, body = endpoints[i % len(endpoints)]
                t0 = time.perf_counter()
                try:
                    r = client.request(method, path, headers=headers, json=body)
                    return (time.perf_counter() - t0) * 1000.0, r.status_code
                except httpx.TimeoutException:
                    return (time.perf_counter() - t0) * 1000.0, -1
                except httpx.HTTPError:
                    return (time.perf_counter() - t0) * 1000.0, -2

            t_start = time.perf_counter()
            with ThreadPoolExecutor(max_workers=workers) as pool:
                for ms, code in pool.map(_hit, range(total_reqs)):
                    latencies_ms.append(ms)
                    if code == 429:
                        rate_limited += 1
                    elif code == -1:
                        timeouts += 1
                    elif code < 0 or code >= 400:
                        errors += 1
            elapsed = time.perf_counter() - t_start
            latencies_ms.sort()
            p50 = latencies_ms[int(len(latencies_ms) * 0.50)]
            p95 = latencies_ms[int(len(latencies_ms) * 0.95)]
            p99 = latencies_ms[min(len(latencies_ms) - 1, int(len(latencies_ms) * 0.99))]
            report.append(
                {
                    "requests": total_reqs,
                    "concurrency": workers,
                    "elapsed_s": round(elapsed, 2),
                    "throughput_rps": round(total_reqs / elapsed, 1),
                    "avg_ms": round(statistics.mean(latencies_ms), 1),
                    "p50_ms": round(p50, 1),
                    "p95_ms": round(p95, 1),
                    "p99_ms": round(p99, 1),
                    "rate_limited_429": rate_limited,
                    "timeouts": timeouts,
                    "errors": errors,
                }
            )
    return {"base_url": BASE_URL, "results": report}


if __name__ == "__main__":
    print(json.dumps(run_benchmark(), indent=2))
