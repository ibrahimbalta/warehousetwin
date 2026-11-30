"""Tests for Module 2 (Advanced AI Warehouse Intelligence) and Module 3 (Next-Gen Digital Twin)."""

import time

from tests.test_security_and_integrity import _register_org


class TestAdvancedAIIntelligence:
    def test_ai_intelligence_full_suite(self, client):
        t = _register_org(client, "ai_intel@warehousetwin.ai", "AI Intel Corp")
        wh_id = client.post(
            "/api/v1/warehouses",
            headers=t["headers"],
            json={"code": "AI-WH1", "name": "AI Hub", "length_m": 60, "width_m": 40, "height_m": 12},
        ).json()["id"]
        bin_id = client.get(f"/api/v1/warehouses/{wh_id}/bins", headers=t["headers"]).json()[0]["id"]
        prod_id = client.post(
            "/api/v1/products",
            headers=t["headers"],
            json={"sku": "AI-SKU-100", "name": "AI Servo", "unit": "EA", "min_stock": 30, "unit_cost": 120.0},
        ).json()["id"]

        # Seed stock and record outbound consumption + large manual adjustment
        client.post(
            "/api/v1/inventory/adjust",
            headers=t["headers"],
            json={"warehouse_id": wh_id, "product_id": prod_id, "bin_id": bin_id, "movement_type": "receipt", "quantity_delta": 100},
        )
        client.post(
            "/api/v1/inventory/adjust",
            headers=t["headers"],
            json={"warehouse_id": wh_id, "product_id": prod_id, "bin_id": bin_id, "movement_type": "issue", "quantity_delta": 80},
        )

        ov = client.get("/api/v1/ai-intelligence/overview", headers=t["headers"])
        assert ov.status_code == 200, ov.text
        data = ov.json()
        assert data["executive_summary"]["critical_stock_skus"] >= 1
        assert data["executive_summary"]["purchase_recommendations"] >= 1
        assert data["purchase_recommendations"]["requires_human_approval"] is True
        assert data["demand_forecast"]["status"] == "insufficient_data"
        assert len(data["cost_optimization"]["assumptions"]) >= 3
        assert data["efficiency"]["total_bins"] > 0

        # Individual endpoints
        assert client.get("/api/v1/ai-intelligence/stock-forecast", headers=t["headers"]).status_code == 200
        assert client.get("/api/v1/ai-intelligence/demand-forecast", headers=t["headers"]).status_code == 200
        assert client.get("/api/v1/ai-intelligence/anomalies", headers=t["headers"]).status_code == 200
        assert client.get("/api/v1/ai-intelligence/purchase-recommendations", headers=t["headers"]).status_code == 200
        assert client.get("/api/v1/ai-intelligence/efficiency", headers=t["headers"]).status_code == 200
        assert client.get("/api/v1/ai-intelligence/cost-optimization", headers=t["headers"]).status_code == 200


class TestNextGenDigitalTwin:
    def test_multi_warehouse_safety_agents_and_layout_draft_workflow(self, client):
        t = _register_org(client, "twin_v2@warehousetwin.ai", "Twin V2 Logistics")
        wh_id = client.post(
            "/api/v1/warehouses",
            headers=t["headers"],
            json={"code": "TW-WH1", "name": "Twin Hub", "length_m": 50, "width_m": 35, "height_m": 10},
        ).json()["id"]

        # Multi-warehouse summary
        mw = client.get("/api/v1/digital-twin/multi-warehouse/summary", headers=t["headers"])
        assert mw.status_code == 200
        assert mw.json()["warehouse_count"] == 1

        # Safety evacuation plan
        evac = client.get(f"/api/v1/digital-twin/{wh_id}/safety-evacuation", headers=t["headers"])
        assert evac.status_code == 200
        assert evac.json()["is_simulated"] is True
        assert len(evac.json()["exits"]) == 4
        assert len(evac.json()["evacuation_routes"]) > 0

        # Simulated forklift/personnel agents
        ag = client.get(f"/api/v1/digital-twin/{wh_id}/simulated-agents", headers=t["headers"])
        assert ag.status_code == 200
        assert ag.json()["is_simulated"] is True
        assert "SIMULATED" in ag.json()["label"]

        # Layout draft create -> validate -> approve
        scene = client.get(f"/api/v1/digital-twin/{wh_id}", headers=t["headers"]).json()
        first_rack = scene["racks"][0]

        # Invalid out-of-bounds draft cannot be approved
        bad = client.post(
            f"/api/v1/digital-twin/{wh_id}/layout-drafts",
            headers=t["headers"],
            json={"name": "Invalid Move", "changes": {"moved_racks": [{"id": first_rack["id"], "x": 999, "y": 999}]}},
        )
        assert bad.status_code == 201
        assert bad.json()["validation_report"]["valid"] is False
        assert client.post(f"/api/v1/digital-twin/layout-drafts/{bad.json()['id']}/approve", headers=t["headers"]).status_code == 400

        # Valid draft creates and approves cleanly
        good = client.post(
            f"/api/v1/digital-twin/{wh_id}/layout-drafts",
            headers=t["headers"],
            json={"name": "Rebalance Rack 1", "changes": {"moved_racks": [{"id": first_rack["id"], "x": 12.5, "y": 8.5}]}},
        )
        assert good.status_code == 201
        assert good.json()["validation_report"]["valid"] is True

        app_r = client.post(f"/api/v1/digital-twin/layout-drafts/{good.json()['id']}/approve", headers=t["headers"])
        assert app_r.status_code == 200
        assert app_r.json()["status"] == "approved"
        assert app_r.json()["applied_rack_moves"] == 1

        # Verify live scene updated only after approval
        updated_scene = client.get(f"/api/v1/digital-twin/{wh_id}", headers=t["headers"]).json()
        updated_rack = [r for r in updated_scene["racks"] if r["id"] == first_rack["id"]][0]
        assert updated_rack["x"] == 12.5
        assert updated_rack["y"] == 8.5

    def test_large_scale_50k_location_aggregation_benchmark(self):
        """Measure pure in-memory aggregation throughput for 50,000 bin locations (LOD/instancing readiness)."""
        t0 = time.perf_counter()
        bins = [
            {"id": f"B-{i}", "rack_idx": i // 20, "on_hand": float(i % 100), "cap": 100.0}
            for i in range(50_000)
        ]
        rack_totals: dict[int, list[float]] = {}
        for b in bins:
            agg = rack_totals.setdefault(b["rack_idx"], [0.0, 0.0])
            agg[0] += b["on_hand"]
            agg[1] += b["cap"]
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        assert len(rack_totals) == 2500
        assert elapsed_ms < 2000.0  # Must aggregate 50k locations well under 2s
