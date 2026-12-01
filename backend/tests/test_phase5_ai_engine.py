"""Phase 5 AI Operations Engine Tests: Grounded Tools & Provenance Verification."""


class TestPhase5AiOperationsEngine:
    def test_order_delay_risk_and_provenance(self, client, headers):
        res = client.post(
            "/api/v1/ai/chat",
            headers=headers,
            json={"message": "Which orders are at risk of delay?"},
        )
        assert res.status_code == 200
        body = res.json()
        assert any(tc["tool"] == "analyze_order_delay_risk" for tc in body["tool_calls"])
        assert body["provenance"]["classification"] == "ACTUAL"
        assert body["provenance"]["grounded_tools_count"] >= 1
        assert "orders+inventory_balances" in body["provenance"]["data_sources"]

    def test_inventory_cost_drivers_tool(self, client, headers):
        res = client.post(
            "/api/v1/ai/chat",
            headers=headers,
            json={"message": "Why did our inventory cost increase this month?"},
        )
        assert res.status_code == 200
        body = res.json()
        assert any(tc["tool"] == "analyze_inventory_cost_drivers" for tc in body["tool_calls"])
        assert "Inventory Cost Analysis" in body["content"]
        assert "inventory_balances+inventory_movements" in body["provenance"]["data_sources"]

    def test_asset_downtime_and_oee_tool(self, client, headers):
        res = client.post(
            "/api/v1/ai/chat",
            headers=headers,
            json={"message": "Which machine has the highest downtime and what is our OEE?"},
        )
        assert res.status_code == 200
        body = res.json()
        assert any(tc["tool"] == "analyze_asset_downtime_oee" for tc in body["tool_calls"])
        assert "Asset Downtime & OEE" in body["content"]
        assert "work_orders+downtime_events+digital_objects" in body["provenance"]["data_sources"]

    def test_slotting_proximity_optimization_tool(self, client, headers):
        res = client.post(
            "/api/v1/ai/chat",
            headers=headers,
            json={"message": "Which products should be moved closer to the picking area?"},
        )
        assert res.status_code == 200
        body = res.json()
        assert any(tc["tool"] == "optimize_slotting_proximity" for tc in body["tool_calls"])
        assert "inventory_movements+bins" in body["provenance"]["data_sources"]
