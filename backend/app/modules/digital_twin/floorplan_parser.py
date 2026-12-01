"""Computer Vision Floorplan-to-3D Digital Twin Parser.

Analyzes an uploaded warehouse floorplan image (PNG/JPG/WEBP) using Pillow + NumPy:
1. Detects background polarity (light drawing vs dark blueprint) automatically.
2. Segments foreground structural blocks via adaptive contrast thresholding.
3. Extracts connected components and maps pixel bounding boxes to real warehouse
   metres (x, y, length_m, depth_m).
4. Subdivides long rack rows into modular pallet rack bays and classifies larger
   regions as operational zones (receiving, storage, staging, shipping) and
   compact blocks as persistent DigitalObjects (workstations/machines).
"""

from __future__ import annotations

import io
import time
from collections import deque

import numpy as np
from PIL import Image, UnidentifiedImageError

MAX_IMAGE_BYTES = 8 * 1024 * 1024  # 8 MB
MAX_RACKS = 160
MAX_OBJECTS = 40


class FloorplanParseError(ValueError):
    pass


def _connected_components(mask: np.ndarray) -> list[tuple[int, int, int, int, int]]:
    """Return list of (min_r, max_r, min_c, max_c, area) for 4-connected True regions."""
    h, w = mask.shape
    visited = np.zeros((h, w), dtype=np.bool_)
    comps: list[tuple[int, int, int, int, int]] = []

    ys, xs = np.nonzero(mask)
    for r0, c0 in zip(ys.tolist(), xs.tolist(), strict=False):
        if visited[r0, c0]:
            continue
        visited[r0, c0] = True
        q: deque[tuple[int, int]] = deque([(r0, c0)])
        min_r = max_r = r0
        min_c = max_c = c0
        area = 0
        while q:
            r, c = q.popleft()
            area += 1
            if r < min_r:
                min_r = r
            if r > max_r:
                max_r = r
            if c < min_c:
                min_c = c
            if c > max_c:
                max_c = c
            if r > 0 and mask[r - 1, c] and not visited[r - 1, c]:
                visited[r - 1, c] = True
                q.append((r - 1, c))
            if r + 1 < h and mask[r + 1, c] and not visited[r + 1, c]:
                visited[r + 1, c] = True
                q.append((r + 1, c))
            if c > 0 and mask[r, c - 1] and not visited[r, c - 1]:
                visited[r, c - 1] = True
                q.append((r, c - 1))
            if c + 1 < w and mask[r, c + 1] and not visited[r, c + 1]:
                visited[r, c + 1] = True
                q.append((r, c + 1))
        comps.append((min_r, max_r, min_c, max_c, area))
    return comps


def analyze_floorplan_image(
    image_bytes: bytes,
    *,
    length_m: float = 60.0,
    width_m: float = 40.0,
    height_m: float = 10.0,
    shelf_count: int = 4,
    sensitivity: float = 0.55,
) -> dict:
    started = time.perf_counter()
    if not image_bytes:
        raise FloorplanParseError("Empty image file")
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise FloorplanParseError("Image exceeds 8 MB limit")

    try:
        img = Image.open(io.BytesIO(image_bytes))
        img.load()
    except (UnidentifiedImageError, OSError) as exc:
        raise FloorplanParseError("Unsupported or corrupted image file. Use PNG, JPG, or WEBP.") from exc

    orig_w, orig_h = img.size
    if orig_w < 32 or orig_h < 32:
        raise FloorplanParseError("Image resolution too small (minimum 32x32 pixels).")

    # Normalize to fast analysis grid while preserving aspect ratio
    target_w = min(220, orig_w)
    target_h = max(32, int(round(orig_h * (target_w / orig_w))))
    gray = np.asarray(img.convert("L").resize((target_w, target_h), Image.Resampling.BILINEAR), dtype=np.float32)

    # Estimate background polarity from outer border pixels
    border = np.concatenate([gray[0, :], gray[-1, :], gray[:, 0], gray[:, -1]])
    bg_median = float(np.median(border))
    diff = np.abs(gray - bg_median)

    max_diff = float(np.max(diff))
    if max_diff < 12.0:
        return {
            "engine": "computer_vision_v1",
            "image_width": orig_w,
            "image_height": orig_h,
            "facility_dimensions": {"length_m": length_m, "width_m": width_m, "height_m": height_m},
            "detected_racks": [],
            "detected_zones": [],
            "detected_objects": [],
            "warnings": ["No distinct structural shapes detected (image appears nearly uniform)."],
            "summary": {
                "rack_count": 0,
                "zone_count": 0,
                "object_count": 0,
                "coverage_pct": 0.0,
                "analysis_ms": round((time.perf_counter() - started) * 1000.0, 2),
            },
        }

    # Sensitivity 0.2..0.9 -> lower threshold detects fainter lines/blocks
    sens = max(0.2, min(0.9, float(sensitivity)))
    threshold = max(18.0, max_diff * (1.0 - sens * 0.72))
    mask = diff >= threshold

    comps = _connected_components(mask)
    total_px = target_w * target_h
    min_area = max(12, int(total_px * 0.0005))

    detected_racks: list[dict] = []
    detected_zones: list[dict] = []
    detected_objects: list[dict] = []

    rack_seq = 1
    zone_seq = 1
    obj_seq = 1
    rack_height = round(min(max(2.4, height_m - 1.5), 7.5), 2)

    # Sort deterministically top-to-bottom, left-to-right
    comps.sort(key=lambda c: (c[0], c[2]))

    for min_r, max_r, min_c, max_c, area in comps:
        if area < min_area:
            continue
        bw = max_c - min_c + 1
        bh = max_r - min_r + 1
        bbox_area = bw * bh
        fill_ratio = area / max(1, bbox_area)

        # Skip outer page frame / full-canvas borders
        if bw > target_w * 0.92 and bh > target_h * 0.92:
            continue
        if bbox_area > total_px * 0.65:
            continue
        # Skip thin 1-2px noise lines
        if bw < 3 or bh < 3:
            continue

        # Convert pixel bounding box to real metres
        x_m = round((min_c / target_w) * length_m, 2)
        y_m = round((min_r / target_h) * width_m, 2)
        l_m = round((bw / target_w) * length_m, 2)
        d_m = round((bh / target_h) * width_m, 2)

        # Clamp strictly within facility bounds
        x_m = max(0.5, min(length_m - 1.2, x_m))
        y_m = max(0.5, min(width_m - 1.2, y_m))
        l_m = max(0.8, min(length_m - x_m - 0.3, l_m))
        d_m = max(0.8, min(width_m - y_m - 0.3, d_m))

        aspect = max(l_m / max(0.1, d_m), d_m / max(0.1, l_m))
        footprint = l_m * d_m
        confidence = round(min(0.98, 0.55 + 0.4 * min(1.0, fill_ratio)), 2)

        # Large hollow/broad region -> Operational Zone
        if footprint >= (length_m * width_m) * 0.08 and aspect < 2.4:
            if y_m < width_m * 0.28:
                ztype, zname = "receiving", f"Receiving Zone {zone_seq}"
            elif y_m > width_m * 0.65:
                ztype, zname = "shipping", f"Dispatch Zone {zone_seq}"
            else:
                ztype, zname = "storage", f"Storage Zone {zone_seq}"
            detected_zones.append(
                {
                    "code": f"FP-Z{zone_seq:02d}",
                    "name": zname,
                    "zone_type": ztype,
                    "x": x_m,
                    "y": y_m,
                    "length_m": l_m,
                    "width_m": d_m,
                }
            )
            zone_seq += 1
            continue

        # Compact square block -> Workstation / Equipment DigitalObject
        if aspect < 1.35 and l_m <= 3.5 and d_m <= 3.5 and len(detected_objects) < MAX_OBJECTS:
            detected_objects.append(
                {
                    "code": f"FP-EQ-{obj_seq:02d}",
                    "name": f"Station {obj_seq}",
                    "object_type": "workstation" if obj_seq % 2 else "machine",
                    "x": x_m,
                    "y": y_m,
                    "length_m": l_m,
                    "width_m": d_m,
                    "height_m": 2.2,
                }
            )
            obj_seq += 1
            continue

        # Rack row: subdivide long bars along major axis into modular pallet bays (~2.6-3.8m)
        if len(detected_racks) >= MAX_RACKS:
            continue

        if l_m >= d_m:
            # Horizontal rack row (runs along X)
            bay_len = 3.2
            n_bays = max(1, min(14, int(round(l_m / bay_len))))
            step = l_m / n_bays
            for b in range(n_bays):
                if len(detected_racks) >= MAX_RACKS:
                    break
                bx = round(x_m + b * step, 2)
                bl = round(max(0.9, step - 0.12), 2)
                bd = round(min(2.8, max(0.9, d_m)), 2)
                detected_racks.append(
                    {
                        "code": f"FP-R{rack_seq:03d}",
                        "x": bx,
                        "y": y_m,
                        "length_m": bl,
                        "depth_m": bd,
                        "height_m": rack_height,
                        "shelf_count": max(1, min(8, int(shelf_count))),
                        "orientation": "horizontal",
                        "confidence": confidence,
                    }
                )
                rack_seq += 1
        else:
            # Vertical rack row (runs along Y)
            bay_len = 3.2
            n_bays = max(1, min(14, int(round(d_m / bay_len))))
            step = d_m / n_bays
            for b in range(n_bays):
                if len(detected_racks) >= MAX_RACKS:
                    break
                by = round(y_m + b * step, 2)
                bd = round(max(0.9, step - 0.12), 2)
                bl = round(min(2.8, max(0.9, l_m)), 2)
                detected_racks.append(
                    {
                        "code": f"FP-R{rack_seq:03d}",
                        "x": x_m,
                        "y": by,
                        "length_m": bl,
                        "depth_m": bd,
                        "height_m": rack_height,
                        "shelf_count": max(1, min(8, int(shelf_count))),
                        "orientation": "vertical",
                        "confidence": confidence,
                    }
                )
                rack_seq += 1

    # Ensure at least one storage zone wraps the detected racks if none were explicitly segmented
    if not detected_zones and detected_racks:
        min_rx = min(r["x"] for r in detected_racks)
        min_ry = min(r["y"] for r in detected_racks)
        max_rx = max(r["x"] + r["length_m"] for r in detected_racks)
        max_ry = max(r["y"] + r["depth_m"] for r in detected_racks)
        detected_zones.append(
            {
                "code": "FP-Z01",
                "name": "Floorplan Storage Zone",
                "zone_type": "storage",
                "x": round(max(0.5, min_rx - 1.0), 2),
                "y": round(max(0.5, min_ry - 1.0), 2),
                "length_m": round(min(length_m - 1.0, max_rx - min_rx + 2.0), 2),
                "width_m": round(min(width_m - 1.0, max_ry - min_ry + 2.0), 2),
            }
        )

    rack_area = sum(r["length_m"] * r["depth_m"] for r in detected_racks)
    coverage_pct = round(min(100.0, (rack_area / max(1.0, length_m * width_m)) * 100.0), 1)
    analysis_ms = round((time.perf_counter() - started) * 1000.0, 2)

    return {
        "engine": "computer_vision_v1",
        "image_width": orig_w,
        "image_height": orig_h,
        "facility_dimensions": {"length_m": length_m, "width_m": width_m, "height_m": height_m},
        "detected_racks": detected_racks,
        "detected_zones": detected_zones,
        "detected_objects": detected_objects,
        "warnings": [] if detected_racks or detected_zones else ["No racks detected — try adjusting sensitivity."],
        "summary": {
            "rack_count": len(detected_racks),
            "zone_count": len(detected_zones),
            "object_count": len(detected_objects),
            "coverage_pct": coverage_pct,
            "analysis_ms": analysis_ms,
        },
    }
