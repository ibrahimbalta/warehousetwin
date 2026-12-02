"""Tests for Interactive 3D Warehouse Builder: Rack Create, Move, Rotate, and Safe Delete."""


class TestInteractive3DRackBuilder:
    def test_create_move_rotate_and_safe_delete_rack(self, client, headers):
        wh = client.post(
            "/api/v1/warehouses",
            headers=headers,
            json={
                "code": "BLD-WH-01",
                "name": "Interactive Builder Hub",
                "length_m": 40,
                "width_m": 30,
                "height_m": 10,
                "auto_generate_layout": True,
                "aisle_count": 1,
                "racks_per_aisle_side": 1,
                "shelf_count": 3,
            },
        ).json()
        wh_id = wh["id"]

        # 1. 1-Click Create a 4-level Steel Rack at (15, 12)
        cr = client.post(
            f"/api/v1/digital-twin/{wh_id}/racks",
            headers=headers,
            json={"x": 15.0, "y": 12.0, "length_m": 3.0, "depth_m": 1.2, "height_m": 4.5, "shelf_count": 4},
        )
        assert cr.status_code == 201, cr.text
        rack = cr.json()
        assert rack["bins_created"] == 8
        assert rack["x"] == 15.0

        # 2. Move & Rotate 90°
        mv = client.patch(
            f"/api/v1/digital-twin/{wh_id}/racks/{rack['id']}",
            headers=headers,
            json={"x": 18.0, "y": 14.0, "rotate_90": True},
        )
        assert mv.status_code == 200, mv.text
        moved = mv.json()
        assert moved["x"] == 18.0
        assert moved["y"] == 14.0
        assert moved["length_m"] == 1.2
        assert moved["depth_m"] == 3.0

        # 3. Put stock on this rack -> delete must be blocked with 409
        prod = client.post("/api/v1/products", headers=headers, json={"sku": "BLD-SKU-1", "name": "Test Box"}).json()
        bins = client.get(f"/api/v1/warehouses/{wh_id}/bins", headers=headers).json()
        rack_bin = next(b for b in bins if b["code"].startswith(rack["code"]))
        client.post(
            "/api/v1/inventory/adjust",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod["id"],
                "bin_id": rack_bin["id"],
                "movement_type": "receipt",
                "quantity_delta": 10,
            },
        )
        blocked = client.delete(f"/api/v1/digital-twin/{wh_id}/racks/{rack['id']}", headers=headers)
        assert blocked.status_code == 409

        # 4. Empty the rack -> delete succeeds cleanly
        client.post(
            "/api/v1/inventory/adjust",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod["id"],
                "bin_id": rack_bin["id"],
                "movement_type": "issue",
                "quantity_delta": 10,
            },
        )
        deleted = client.delete(f"/api/v1/digital-twin/{wh_id}/racks/{rack['id']}", headers=headers)
        assert deleted.status_code == 200
        assert deleted.json()["deleted"] is True
