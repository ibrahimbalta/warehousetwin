"""Tests for 3D Pulsing Alarm Beacons (Expired SKT / Low Stock) and 3D Rack Empty Sync."""


class Test3DAlarmsAndRackEmpty:
    def test_expired_batch_triggers_3d_alarm_and_exit_empties_rack(self, client, headers):
        wh = client.post(
            "/api/v1/warehouses",
            headers=headers,
            json={
                "code": "ALM-WH-01",
                "name": "3D Alarm & ERP Exit Hub",
                "length_m": 30,
                "width_m": 20,
                "height_m": 8,
                "auto_generate_layout": True,
                "aisle_count": 1,
                "racks_per_aisle_side": 2,
                "shelf_count": 3,
            },
        ).json()
        wh_id = wh["id"]

        prod = client.post(
            "/api/v1/products",
            headers=headers,
            json={"sku": "MILK-EXP-01", "name": "Organic Milk 1L", "unit": "ADET", "min_stock": 10},
        ).json()

        bins = client.get(f"/api/v1/warehouses/{wh_id}/bins", headers=headers).json()
        target_bin = bins[0]

        # 1. Receive an expired batch onto a 3D rack bin
        r_in = client.post(
            "/api/v1/inventory/adjust",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod["id"],
                "bin_id": target_bin["id"],
                "movement_type": "receipt",
                "quantity_delta": 25,
                "batch_number": "LOT-OLD-2020",
                "expires_on": "2020-01-01",
                "reason": "Expired stock test",
            },
        )
        assert r_in.status_code == 201, r_in.text

        # 2. Digital Twin should emit an expired 3D alarm for that rack
        twin = client.get(f"/api/v1/digital-twin/{wh_id}", headers=headers).json()
        assert len(twin["alerts"]) >= 1
        expired_alert = next((a for a in twin["alerts"] if a["alarm_type"] == "expired"), None)
        assert expired_alert is not None

        # 3. Issue all 25 units -> rack empties and alarm clears
        r_out = client.post(
            "/api/v1/inventory/adjust",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod["id"],
                "bin_id": target_bin["id"],
                "movement_type": "issue",
                "quantity_delta": 25,
                "batch_number": "LOT-OLD-2020",
                "reason": "Dispatched / removed",
            },
        )
        assert r_out.status_code == 201, r_out.text

        twin_after = client.get(f"/api/v1/digital-twin/{wh_id}", headers=headers).json()
        rack_after = next(r for r in twin_after["racks"] if r["id"] == expired_alert["rack_id"])
        assert rack_after["on_hand"] == 0.0
        assert rack_after["status"] == "empty"
        assert rack_after["alarm_type"] is None
