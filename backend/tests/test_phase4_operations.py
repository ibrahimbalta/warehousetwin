"""Phase 4 Multi-Industry Operations Tests: Work Orders, Downtime -> 3D Sync, OEE, and Returns (RMA/QC)."""


class TestPhase4IndustryOperations:
    def test_work_order_downtime_3d_sync_and_oee(self, client, headers):
        wh_res = client.post(
            "/api/v1/warehouses",
            headers=headers,
            json={
                "code": "PH4-MFG",
                "name": "Phase 4 Smart Factory",
                "length_m": 50,
                "width_m": 40,
                "height_m": 12,
                "auto_generate_layout": True,
                "aisle_count": 1,
                "racks_per_aisle_side": 1,
                "shelf_count": 1,
            },
        )
        assert wh_res.status_code == 201
        wh_id = wh_res.json()["id"]

        # Create a 3D machine DigitalObject
        obj_res = client.post(
            f"/api/v1/digital-twin/{wh_id}/objects",
            headers=headers,
            json={
                "code": "PRESS-01",
                "name": "Hydraulic Press 400T",
                "object_type": "machine",
                "sector_id": "manufacturing",
                "x": 12.0,
                "y": 12.0,
                "length_m": 4.0,
                "width_m": 3.0,
            },
        )
        assert obj_res.status_code == 201
        obj_id = obj_res.json()["id"]

        # Create & complete a Work Order (planned=100, completed=90, defects=9 -> Perf 90%, Qual 90%)
        wo = client.post(
            "/api/v1/operations/work-orders",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "digital_object_id": obj_id,
                "order_type": "production",
                "title": "Chassis Stamping Lot #7",
                "planned_units": 100,
            },
        )
        assert wo.status_code == 201
        wo_id = wo.json()["id"]

        upd = client.patch(
            f"/api/v1/operations/work-orders/{wo_id}",
            headers=headers,
            json={"status": "completed", "completed_units": 90, "defect_units": 9},
        )
        assert upd.status_code == 200
        assert upd.json()["status"] == "completed"

        # Log 48 min downtime on PRESS-01 -> auto-syncs 3D DigitalObject status to "maintenance"
        dt = client.post(
            "/api/v1/operations/downtime",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "digital_object_id": obj_id,
                "category": "mechanical",
                "reason": "Hydraulic seal leak",
                "duration_minutes": 48,
            },
        )
        assert dt.status_code == 201
        assert dt.json()["digital_object_status"] == "maintenance"
        dt_id = dt.json()["id"]

        # Grounded OEE check: Avail = (480-48)/480 = 90%, Perf = 90%, Qual = 90% -> OEE = 72.9%
        oee = client.get(f"/api/v1/operations/oee?warehouse_id={wh_id}", headers=headers)
        assert oee.status_code == 200
        data = oee.json()
        assert data["has_data"] is True
        assert data["availability_pct"] == 90.0
        assert data["performance_pct"] == 90.0
        assert data["quality_pct"] == 90.0
        assert data["oee_pct"] == 72.9

        # Resolve downtime -> restores 3D DigitalObject status to "operational"
        res = client.post(f"/api/v1/operations/downtime/{dt_id}/resolve", headers=headers)
        assert res.status_code == 200
        assert res.json()["digital_object_status"] == "operational"

    def test_rma_qc_restock_and_scrap(self, client, headers):
        whs = client.get("/api/v1/warehouses", headers=headers).json()
        wh_id = whs[0]["id"]
        bins = client.get(f"/api/v1/warehouses/{wh_id}/bins", headers=headers).json()
        bin_id = bins[0]["id"]

        prod = client.post(
            "/api/v1/products",
            headers=headers,
            json={"sku": "RMA-SKU-01", "name": "Returnable Sensor", "unit_cost": 45.0},
        )
        assert prod.status_code == 201
        prod_id = prod.json()["id"]

        # Create RMA for 6 units and approve restock -> stock ledger increases by +6
        r1 = client.post(
            "/api/v1/operations/returns",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod_id,
                "bin_id": bin_id,
                "quantity": 6,
                "reason": "Unopened customer return",
            },
        )
        assert r1.status_code == 201
        ins1 = client.post(
            f"/api/v1/operations/returns/{r1.json()['id']}/inspect",
            headers=headers,
            json={"decision": "approved_restock", "bin_id": bin_id},
        )
        assert ins1.status_code == 200
        assert ins1.json()["restocked"] is True

        # Verify ledger balance via barcode scan endpoint
        scan = client.get("/api/v1/wms/scan/RMA-SKU-01", headers=headers)
        assert scan.status_code == 200
        assert scan.json()["total_on_hand"] == 6.0

        # Create second RMA for 3 units and scrap -> stock stays at 6.0
        r2 = client.post(
            "/api/v1/operations/returns",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod_id,
                "quantity": 3,
                "reason": "Water damage",
            },
        )
        assert r2.status_code == 201
        ins2 = client.post(
            f"/api/v1/operations/returns/{r2.json()['id']}/inspect",
            headers=headers,
            json={"decision": "scrapped"},
        )
        assert ins2.status_code == 200
        assert ins2.json()["restocked"] is False

        scan2 = client.get("/api/v1/wms/scan/RMA-SKU-01", headers=headers)
        assert scan2.json()["total_on_hand"] == 6.0
