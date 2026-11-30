"""Comprehensive V2.0 Backend Test Suite:
- Phase 1: Deterministic Fleet Sim, Explainable Fleet Manager, Scenario Injection, Multi-Seed What-If
- Phase 3: Clean-Room WMS (Barcode Scan, FEFO Batches, Cycle Counts, In-Transit Transfers)
- Phase 4: Unified Approval Queue, ABC Analysis, Dead Stock Report, AI Copilot Citations
"""

from tests.test_security_and_integrity import _register_org


class TestV2FleetSimAndMultiSeed:
    def test_fleet_sim_explainable_manager_and_scenario_injection(self, client):
        t = _register_org(client, "v2_fleet@warehousetwin.ai", "V2 Fleet Corp")
        wh_id = client.post(
            "/api/v1/warehouses",
            headers=t["headers"],
            json={"code": "V2-WH1", "name": "V2 Auto Hub", "length_m": 60, "width_m": 40, "height_m": 12},
        ).json()["id"]

        # Initial state
        st = client.get(f"/api/v1/fleet-sim/{wh_id}?robot_count=6&seed=77", headers=t["headers"])
        assert st.status_code == 200
        assert st.json()["is_simulated"] is True
        assert st.json()["kpis"]["total_robots"] == 6

        # Explainable task assignment
        asgn = client.post(
            f"/api/v1/fleet-sim/{wh_id}/assign",
            headers=t["headers"],
            json={"target_x": 20.0, "target_y": 15.0, "task_label": "Pick-Order-99"},
        )
        assert asgn.status_code == 200
        assert asgn.json()["assigned"] is True
        assert asgn.json()["winner"]["robot_id"].startswith("AMR-")
        assert len(asgn.json()["rejected_candidates"]) >= 1

        # Step simulation
        stepped = client.post(f"/api/v1/fleet-sim/{wh_id}/step", headers=t["headers"], json={"ticks": 10})
        assert stepped.status_code == 200
        assert stepped.json()["tick"] == 10

        # Scenario injection + clear
        inj = client.post(f"/api/v1/fleet-sim/{wh_id}/inject", headers=t["headers"], json={"scenario_type": "robot_fault"})
        assert inj.status_code == 200
        assert inj.json()["kpis"]["faulted_robots"] >= 1

        blk = client.post(f"/api/v1/fleet-sim/{wh_id}/inject", headers=t["headers"], json={"scenario_type": "aisle_blockage"})
        assert blk.status_code == 200
        assert len(blk.json()["blocked_zones"]) >= 1

        clr = client.post(f"/api/v1/fleet-sim/{wh_id}/inject", headers=t["headers"], json={"scenario_type": "clear_all"})
        assert clr.status_code == 200
        assert clr.json()["kpis"]["faulted_robots"] == 0
        assert len(clr.json()["blocked_zones"]) == 0

        # Multi-seed What-If
        ms = client.post(
            "/api/v1/simulations/multi-seed",
            headers=t["headers"],
            json={"warehouse_id": wh_id, "robot_count": 6, "ticks": 15, "seeds": [1, 2, 3], "inject_scenario": "robot_fault"},
        )
        assert ms.status_code == 200
        assert ms.json()["is_simulated"] is True
        assert "median" in ms.json()["baseline_range"]["completed_tasks"]
        assert ms.json()["scenario_range"]["faulted_robots"]["median"] >= 1.0


class TestV2CleanRoomWMSAndApprovals:
    def test_barcode_scan_cycle_count_in_transit_approvals_abc_and_dead_stock(self, client):
        t = _register_org(client, "v2_wms@warehousetwin.ai", "V2 WMS Global")
        wh1 = client.post(
            "/api/v1/warehouses",
            headers=t["headers"],
            json={"code": "WMS-W1", "name": "Origin Hub", "length_m": 40, "width_m": 30, "height_m": 10},
        ).json()["id"]
        wh2 = client.post(
            "/api/v1/warehouses",
            headers=t["headers"],
            json={"code": "WMS-W2", "name": "Dest Hub", "length_m": 40, "width_m": 30, "height_m": 10},
        ).json()["id"]

        bin1 = client.get(f"/api/v1/warehouses/{wh1}/bins", headers=t["headers"]).json()[0]["id"]
        bin2 = client.get(f"/api/v1/warehouses/{wh2}/bins", headers=t["headers"]).json()[0]["id"]

        prod = client.post(
            "/api/v1/products",
            headers=t["headers"],
            json={"sku": "V2-BAR-01", "name": "Barcode Valve", "barcode": "8690001234567", "unit": "EA", "unit_cost": 80.0},
        ).json()
        prod_id = prod["id"]

        # Seed 50 units in WH1
        client.post(
            "/api/v1/inventory/adjust",
            headers=t["headers"],
            json={"warehouse_id": wh1, "product_id": prod_id, "bin_id": bin1, "movement_type": "receipt", "quantity_delta": 50},
        )

        # Barcode scan
        scan = client.get("/api/v1/wms/scan/8690001234567", headers=t["headers"])
        assert scan.status_code == 200
        assert scan.json()["match_type"] == "product"
        assert scan.json()["total_on_hand"] == 50.0

        # Cycle count (expected 50 -> counted 48 -> posts -2 adjustment)
        cc = client.post("/api/v1/wms/cycle-counts", headers=t["headers"], json={"warehouse_id": wh1, "name": "Q4 Audit"})
        assert cc.status_code == 201
        cc_id = cc.json()["id"]
        cc_list = client.get("/api/v1/wms/cycle-counts", headers=t["headers"]).json()
        line_id = cc_list[0]["lines"][0]["id"]
        comp = client.post(
            f"/api/v1/wms/cycle-counts/{cc_id}/complete",
            headers=t["headers"],
            json={"lines": [{"line_id": line_id, "counted_qty": 48.0}]},
        )
        assert comp.status_code == 200
        assert comp.json()["adjustments_posted"] == 1

        # In-transit transfer (10 units WH1 -> WH2)
        tr = client.post(
            "/api/v1/wms/in-transit-transfers",
            headers=t["headers"],
            json={
                "product_id": prod_id,
                "from_warehouse_id": wh1,
                "from_bin_id": bin1,
                "to_warehouse_id": wh2,
                "to_bin_id": bin2,
                "quantity": 10.0,
            },
        )
        assert tr.status_code == 201
        assert tr.json()["status"] == "in_transit"
        tr_id = tr.json()["id"]

        rec = client.post(f"/api/v1/wms/in-transit-transfers/{tr_id}/receive", headers=t["headers"])
        assert rec.status_code == 200
        assert rec.json()["status"] == "received"

        # Unified Approval Queue -> approving purchase_order creates an inbound Order
        ap = client.post(
            "/api/v1/wms/approvals",
            headers=t["headers"],
            json={
                "request_type": "purchase_order",
                "title": "Approve AI PO for V2-BAR-01",
                "payload": {"warehouse_id": wh1, "product_id": prod_id, "quantity": 100},
            },
        )
        assert ap.status_code == 201
        dec = client.post(
            f"/api/v1/wms/approvals/{ap.json()['id']}/decide",
            headers=t["headers"],
            json={"decision": "approved", "note": "Approved by ops director"},
        )
        assert dec.status_code == 200
        assert dec.json()["created_order_id"] is not None

        # ABC Analysis & Dead Stock reports
        abc = client.get("/api/v1/wms/reports/abc-analysis", headers=t["headers"])
        assert abc.status_code == 200
        assert abc.json()["items"][0]["abc_class"] == "A"

        dead = client.get("/api/v1/wms/reports/dead-stock?days=30", headers=t["headers"])
        assert dead.status_code == 200

        # FEFO batches
        assert client.get("/api/v1/wms/batches-fefo", headers=t["headers"]).status_code == 200

        # AI Assistant returns citations field
        chat = client.post("/api/v1/ai/chat", headers=t["headers"], json={"message": "Which products are below minimum stock?"})
        assert chat.status_code == 200
        assert "citations" in chat.json()
