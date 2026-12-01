"""Enterprise OS Phase 2 & Phase 3 Tests:
- Product supplier_name, selling_price, image_url persistence
- Zone-based & Blind Cycle Counting with expected_qty masking and reconciliation
- 3D Digital Twin SKU search -> real location highlight + live movements sync
"""


class TestEnterpriseOsPhase2And3:
    def test_product_commercial_fields_blind_cycle_count_and_twin_sync(self, client, headers):
        wh = client.post(
            "/api/v1/warehouses",
            headers=headers,
            json={
                "code": "EOS-WH-01",
                "name": "Enterprise OS Hub",
                "length_m": 40,
                "width_m": 30,
                "height_m": 10,
                "auto_generate_layout": True,
                "aisle_count": 2,
                "racks_per_aisle_side": 2,
                "shelf_count": 3,
            },
        ).json()
        wh_id = wh["id"]

        # 1. Product with supplier_name, selling_price, image_url
        p_res = client.post(
            "/api/v1/products",
            headers=headers,
            json={
                "sku": "EOS-SKU-99",
                "name": "Industrial Hydraulic Valve",
                "unit": "ADET",
                "unit_cost": 120.0,
                "selling_price": 195.0,
                "supplier_name": "Bosch Rexroth TR",
                "image_url": "https://cdn.example.com/valve.png",
                "min_stock": 10,
                "reorder_point": 20,
            },
        )
        assert p_res.status_code == 201, p_res.text
        prod_id = p_res.json()["id"]

        prods = client.get("/api/v1/products?q=EOS-SKU-99", headers=headers).json()
        assert len(prods) == 1
        assert prods[0]["selling_price"] == 195.0
        assert prods[0]["supplier_name"] == "Bosch Rexroth TR"
        assert prods[0]["image_url"] == "https://cdn.example.com/valve.png"

        # 2. Receive stock into a real bin
        bins = client.get(f"/api/v1/warehouses/{wh_id}/bins", headers=headers).json()
        target_bin = bins[0]
        adj = client.post(
            "/api/v1/inventory/adjust",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod_id,
                "bin_id": target_bin["id"],
                "movement_type": "receipt",
                "quantity_delta": 50,
                "reason": "Initial PO receipt",
            },
        )
        assert adj.status_code == 201, adj.text

        # 3. Blind Cycle Count: masks expected_qty while open, reconciles variance on completion
        cc = client.post(
            "/api/v1/wms/cycle-counts",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "name": "Q4 Blind Audit",
                "blind_mode": True,
                "limit_bins": 10,
            },
        )
        assert cc.status_code == 201, cc.text
        cc_id = cc.json()["id"]

        sessions = client.get("/api/v1/wms/cycle-counts", headers=headers).json()
        sess = next(s for s in sessions if s["id"] == cc_id)
        assert sess["blind_mode"] is True
        assert sess["lines"][0]["expected_qty"] is None  # Blind count hides expected!
        assert sess["lines"][0]["sku"] == "EOS-SKU-99"
        assert sess["lines"][0]["bin_code"] == target_bin["code"]

        comp = client.post(
            f"/api/v1/wms/cycle-counts/{cc_id}/complete",
            headers=headers,
            json={"lines": [{"line_id": sess["lines"][0]["id"], "counted_qty": 47}]},
        )
        assert comp.status_code == 200, comp.text
        assert comp.json()["adjustments_posted"] == 1

        # 4. Digital Twin SKU search reflects exact reconciled quantity (47) & movements exist
        twin = client.get(f"/api/v1/digital-twin/{wh_id}?sku_query=EOS-SKU-99", headers=headers).json()
        matched_racks = [r for r in twin["racks"] if any(i["sku"] == "EOS-SKU-99" for i in r["items"])]
        assert len(matched_racks) == 1
        assert matched_racks[0]["items"][0]["quantity_on_hand"] == 47.0

        movs = client.get(f"/api/v1/inventory/movements?warehouse_id={wh_id}&product_id={prod_id}", headers=headers).json()
        assert len(movs) >= 2  # initial +50 and cycle count -3
