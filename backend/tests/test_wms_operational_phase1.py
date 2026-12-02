"""Phase 1 Operational WMS E2E Tests: Barcode Product -> Putaway w/ Serial -> Locate -> Task -> Issue -> Real KPIs."""


class TestOperationalWMSPhase1:
    def test_full_barcode_putaway_locate_task_issue_and_real_kpis(self, client, headers):
        # 1. Create a real warehouse
        wh = client.post(
            "/api/v1/warehouses",
            headers=headers,
            json={
                "code": "WMS-OP-01",
                "name": "Operasyonel Ana Depo",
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
        bins = client.get(f"/api/v1/warehouses/{wh_id}/bins", headers=headers).json()
        bin_a, bin_b = bins[0], bins[1]

        # 2. Register a real product with barcode & serial tracking
        prod = client.post(
            "/api/v1/products",
            headers=headers,
            json={
                "sku": "BOSCH-F01",
                "name": "Bosch Ön Fren Balatası",
                "barcode": "8690001234567",
                "unit_cost": 500.0,
                "min_stock": 5,
                "track_serials": True,
            },
        ).json()

        # 3. Putaway onto bin_a with serial number SN-001
        r_in = client.post(
            "/api/v1/inventory/adjust",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod["id"],
                "bin_id": bin_a["id"],
                "movement_type": "receipt",
                "quantity_delta": 10,
                "serial_number": "SN-BOSCH-001",
                "reason": "İlk mal kabul",
            },
        )
        assert r_in.status_code == 201, r_in.text

        # Duplicate serial in another bin must be blocked (409)
        dup_sn = client.post(
            "/api/v1/inventory/adjust",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod["id"],
                "bin_id": bin_b["id"],
                "movement_type": "receipt",
                "quantity_delta": 1,
                "serial_number": "SN-BOSCH-001",
            },
        )
        assert dup_sn.status_code == 409

        # 4. Find product & exact rack bin by barcode scan
        scan = client.get("/api/v1/wms/scan/8690001234567", headers=headers)
        assert scan.status_code == 200, scan.text
        sdata = scan.json()
        assert sdata["match_type"] == "product"
        assert sdata["total_on_hand"] == 10.0
        assert sdata["locations"][0]["bin_code"] == bin_a["code"]

        # 5. Create a WarehouseTask (3D -> Mobile Sync) and complete it
        t_create = client.post(
            "/api/v1/wms/tasks",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "task_type": "pick",
                "title": f"{bin_a['code']} rafından 4 adet topla",
                "priority": "high",
                "product_id": prod["id"],
                "from_bin_id": bin_a["id"],
                "quantity": 4,
            },
        )
        assert t_create.status_code == 201, t_create.text
        task_id = t_create.json()["id"]

        tasks = client.get(f"/api/v1/wms/tasks?warehouse_id={wh_id}&status=open", headers=headers).json()
        assert any(t["id"] == task_id and t["from_bin_code"] == bin_a["code"] for t in tasks)

        done = client.patch(f"/api/v1/wms/tasks/{task_id}/complete", headers=headers)
        assert done.status_code == 200
        assert done.json()["status"] == "completed"

        # 6. Issue 4 units -> remaining 6, then issuing 99 must fail with 409 (negative stock blocked)
        r_out = client.post(
            "/api/v1/inventory/adjust",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod["id"],
                "bin_id": bin_a["id"],
                "movement_type": "issue",
                "quantity_delta": 4,
                "serial_number": "SN-BOSCH-001",
                "reason": "Sipariş sevkiyatı",
            },
        )
        assert r_out.status_code == 201
        assert r_out.json()["balance_after"] == 6.0

        neg = client.post(
            "/api/v1/inventory/adjust",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod["id"],
                "bin_id": bin_a["id"],
                "movement_type": "issue",
                "quantity_delta": 99,
            },
        )
        assert neg.status_code == 409

        # 7. Real Analytics Dashboard KPIs (no fake 99.4% accuracy, real staff performance!)
        dash = client.get(f"/api/v1/analytics/dashboard?warehouse_id={wh_id}", headers=headers).json()
        assert dash["kpis"]["stock_accuracy_pct"] is None  # No cycle count yet -> truthful None!
        assert len(dash["staff_performance"]) >= 1
        assert dash["staff_performance"][0]["movement_count"] >= 2
