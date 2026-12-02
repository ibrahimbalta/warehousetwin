"""Tests for Executive Warehouse Analysis Report API."""

from datetime import date, timedelta


class TestExecutiveWarehouseReport:
    def test_executive_report_metrics_and_recommendations(self, client, headers):
        wh = client.post(
            "/api/v1/warehouses",
            headers=headers,
            json={
                "code": "EXEC-WH-01",
                "name": "Executive Report Hub",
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
        bin_id = bins[0]["id"]

        # Create a product with min_stock_level=50 and unit_cost=100
        prod = client.post(
            "/api/v1/products",
            headers=headers,
            json={
                "sku": "EXEC-SKU-01",
                "name": "Critical Valve",
                "min_stock": 50,
                "unit_cost": 100.0,
            },
        ).json()

        # Receipt 40 units (with near expiry in 10 days), then issue 15 -> 25 on hand (<50 min_stock!)
        near_exp = (date.today() + timedelta(days=10)).isoformat()
        client.post(
            "/api/v1/inventory/adjust",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod["id"],
                "bin_id": bin_id,
                "movement_type": "receipt",
                "quantity_delta": 40,
                "batch_number": "LOT-EXEC-01",
                "expires_on": near_exp,
            },
        )
        client.post(
            "/api/v1/inventory/adjust",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod["id"],
                "bin_id": bin_id,
                "movement_type": "issue",
                "quantity_delta": 15,
                "batch_number": "LOT-EXEC-01",
            },
        )

        res = client.get(f"/api/v1/digital-twin/{wh_id}/executive-report", headers=headers)
        assert res.status_code == 200, res.text
        data = res.json()

        assert data["warehouse"]["id"] == wh_id
        assert data["warehouse"]["total_stock_value"] == 2500.0
        assert data["summary"]["inbound_7d_qty"] == 40.0
        assert data["summary"]["outbound_7d_qty"] == 15.0
        assert data["summary"]["low_stock_count"] == 1
        assert data["summary"]["expiry_risk_count"] == 1
        assert len(data["recent_inbound"]) >= 1
        assert len(data["recent_outbound"]) >= 1
        assert data["low_stock_items"][0]["sku"] == "EXEC-SKU-01"
        assert data["expiry_risk_items"][0]["sku"] == "EXEC-SKU-01"
        assert len(data["recommendations"]) >= 2
