"""Automated Tests for Floorplan / Image -> Automatic 1-to-1 3D Digital Twin Generator."""

import io

from PIL import Image, ImageDraw


def _make_sample_floorplan_png() -> bytes:
    """Create a synthetic 400x260 warehouse floorplan with 3 rack rows and a workstation."""
    img = Image.new("RGB", (400, 260), color=(248, 250, 252))
    draw = ImageDraw.Draw(img)
    # 3 long horizontal rack rows
    draw.rectangle([40, 40, 280, 62], fill=(30, 41, 59))
    draw.rectangle([40, 100, 280, 122], fill=(30, 41, 59))
    draw.rectangle([40, 160, 280, 182], fill=(30, 41, 59))
    # 1 compact workstation block on the right
    draw.rectangle([325, 110, 345, 130], fill=(15, 23, 42))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


class TestFloorplanTo3D:
    def test_analyze_and_apply_floorplan_end_to_end(self, client, headers):
        wh_res = client.post(
            "/api/v1/warehouses",
            headers=headers,
            json={
                "code": "FP-WH-01",
                "name": "Floorplan Test Warehouse",
                "length_m": 60,
                "width_m": 40,
                "height_m": 10,
                "auto_generate_layout": False,
            },
        )
        assert wh_res.status_code == 201, wh_res.text
        wh_id = wh_res.json()["id"]

        png_bytes = _make_sample_floorplan_png()
        analyze_res = client.post(
            f"/api/v1/digital-twin/{wh_id}/floorplan/analyze",
            headers=headers,
            files={"file": ("warehouse_plan.png", png_bytes, "image/png")},
            data={"length_m": "60", "width_m": "40", "height_m": "10", "shelf_count": "4", "sensitivity": "0.55"},
        )
        assert analyze_res.status_code == 200, analyze_res.text
        body = analyze_res.json()
        assert body["engine"] == "computer_vision_v1"
        assert body["summary"]["rack_count"] >= 3
        assert body["summary"]["zone_count"] >= 1
        assert body["summary"]["object_count"] >= 1

        # Apply the analyzed layout 1-to-1 to the warehouse
        apply_res = client.post(
            f"/api/v1/digital-twin/{wh_id}/floorplan/apply",
            headers=headers,
            json={
                "length_m": 60,
                "width_m": 40,
                "height_m": 10,
                "replace_empty_racks": True,
                "racks": [
                    {
                        "code": r["code"],
                        "x": r["x"],
                        "y": r["y"],
                        "length_m": r["length_m"],
                        "depth_m": r["depth_m"],
                        "height_m": r["height_m"],
                        "shelf_count": r["shelf_count"],
                    }
                    for r in body["detected_racks"]
                ],
                "zones": body["detected_zones"],
                "objects": body["detected_objects"],
            },
        )
        assert apply_res.status_code == 201, apply_res.text
        applied = apply_res.json()
        assert applied["racks_created"] == len(body["detected_racks"])
        assert applied["bins_created"] == len(body["detected_racks"]) * 4
        assert applied["zones_created"] >= 1

        # Verify the 3D scene endpoint immediately returns the persisted floorplan racks & objects
        scene = client.get(f"/api/v1/digital-twin/{wh_id}", headers=headers)
        assert scene.status_code == 200
        scene_data = scene.json()
        assert len(scene_data["racks"]) == len(body["detected_racks"])
        assert len(scene_data["digital_objects"]) == len(body["detected_objects"])

    def test_analyze_rejects_corrupted_file(self, client, headers):
        whs = client.get("/api/v1/warehouses", headers=headers).json()
        wh_id = whs[0]["id"]
        bad = client.post(
            f"/api/v1/digital-twin/{wh_id}/floorplan/analyze",
            headers=headers,
            files={"file": ("broken.png", b"not-a-valid-image", "image/png")},
        )
        assert bad.status_code == 400
