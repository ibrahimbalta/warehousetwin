"""Reproducible 10k / 50k / 100k Digital Twin Scale & API Latency Benchmark Harness.

Run from backend/:
    python scripts/benchmark_scale.py
"""

from __future__ import annotations

import gzip
import json
import math
import platform
import random
import statistics
import struct
import time
from collections import defaultdict


def percentile(values: list[float], pct: float) -> float:
    ordered = sorted(values)
    idx = min(len(ordered) - 1, max(0, int(math.ceil(pct / 100.0 * len(ordered))) - 1))
    return ordered[idx]


def benchmark_scale_tier(n_objects: int, cell_size: float = 10.0, n_queries: int = 200) -> dict:
    rng = random.Random(42 + n_objects)
    # 1. Generate synthetic DigitalObjects across a large industrial campus (500m x 500m)
    t0 = time.perf_counter()
    objects = [
        {
            "id": f"obj-{i}",
            "code": f"AST-{i:06d}",
            "type": "rack" if i % 4 else "machine",
            "x": round(rng.uniform(0, 500), 2),
            "y": round(rng.uniform(0, 500), 2),
            "w": 2.4,
            "d": 1.2,
            "h": 4.5,
            "s": "op",
        }
        for i in range(n_objects)
    ]
    gen_ms = (time.perf_counter() - t0) * 1000.0

    # 2. Build 2D spatial hash grid for O(1) AABB collision / frustum lookup
    t1 = time.perf_counter()
    grid: dict[tuple[int, int], list[int]] = defaultdict(list)
    for idx, o in enumerate(objects):
        cx = int(o["x"] // cell_size)
        cy = int(o["y"] // cell_size)
        grid[(cx, cy)].append(idx)
    index_ms = (time.perf_counter() - t1) * 1000.0

    # 3. Query AABB collision / neighborhood across 200 random placements
    query_times_ms: list[float] = []
    for _ in range(n_queries):
        qx = rng.uniform(0, 495)
        qy = rng.uniform(0, 495)
        q_start = time.perf_counter()
        cx, cy = int(qx // cell_size), int(qy // cell_size)
        hits = 0
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                for idx in grid.get((cx + dx, cy + dy), ()):
                    o = objects[idx]
                    if abs(o["x"] - qx) < 2.4 and abs(o["y"] - qy) < 1.2:
                        hits += 1
        query_times_ms.append((time.perf_counter() - q_start) * 1000.0)

    # 4. JSON serialization + gzip transfer size
    t2 = time.perf_counter()
    raw_bytes = json.dumps(objects, separators=(",", ":")).encode("utf-8")
    json_ms = (time.perf_counter() - t2) * 1000.0

    t3 = time.perf_counter()
    gz_bytes = gzip.compress(raw_bytes, compresslevel=6)
    gzip_ms = (time.perf_counter() - t3) * 1000.0

    # 5. Binary InstancedMesh transform buffer (16 float32 = 64 bytes per instance)
    t4 = time.perf_counter()
    buf = bytearray(n_objects * 64)
    pack_into = struct.Struct("<16f").pack_into
    for i, o in enumerate(objects):
        pack_into(buf, i * 64, o["w"], 0.0, 0.0, 0.0, 0.0, o["h"], 0.0, 0.0, 0.0, 0.0, o["d"], 0.0, o["x"], 0.0, o["y"], 1.0)
    instanced_ms = (time.perf_counter() - t4) * 1000.0

    return {
        "n_objects": n_objects,
        "gen_ms": round(gen_ms, 2),
        "spatial_index_ms": round(index_ms, 2),
        "aabb_query_p50_ms": round(percentile(query_times_ms, 50), 4),
        "aabb_query_p95_ms": round(percentile(query_times_ms, 95), 4),
        "aabb_query_p99_ms": round(percentile(query_times_ms, 99), 4),
        "json_serialize_ms": round(json_ms, 2),
        "json_raw_mb": round(len(raw_bytes) / (1024 * 1024), 2),
        "gzip_compress_ms": round(gzip_ms, 2),
        "gzip_transfer_mb": round(len(gz_bytes) / (1024 * 1024), 2),
        "instanced_buffer_ms": round(instanced_ms, 2),
        "instanced_gpu_mb": round(len(buf) / (1024 * 1024), 2),
    }


def main() -> None:
    results = {
        "environment": {
            "python": platform.python_version(),
            "platform": platform.platform(),
            "processor": platform.processor() or "unknown",
        },
        "tiers": [benchmark_scale_tier(n) for n in (10_000, 50_000, 100_000)],
    }
    print(json.dumps(results, indent=2))
    # Ensure p95 AABB query stays well under 5ms even at 100k objects
    for tier in results["tiers"]:
        assert tier["aabb_query_p95_ms"] < 5.0, f"Slow AABB query at {tier['n_objects']}: {tier['aabb_query_p95_ms']}ms"
    assert statistics.mean(t["aabb_query_p50_ms"] for t in results["tiers"]) < 2.0


if __name__ == "__main__":
    main()
