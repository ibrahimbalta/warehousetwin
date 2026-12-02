"""Tests for Turkey Sector Roadmap: Daily Owner Brief, FEFO Lock, Wave Picking, e-Waybill, 3PL Billing & Share Link."""

from datetime import date, timedelta


class TestTurkeySectorRoadmap:
    def test_daily_brief_fefo_lock_wave_ewaybill_and_3pl_share(self, client, headers):
        wh = client.post(
            "/api/v1/warehouses",
            headers=headers,
            json={
                "code": "TR-HUB-01",
                "name": "Istanbul 3PL & Cold Hub",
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
        bin_a, bin_b = bins[0]["id"], bins[1]["id"]

        prod = client.post(
            "/api/v1/products",
            headers=headers,
            json={"sku": "COLD-MILK-1L", "name": "Pastörize Süt 1L", "min_stock": 100, "unit_cost": 25.0},
        ).json()

        # 1. Receive two batches: LOT-EARLY (exp +10d) and LOT-LATE (exp +60d)
        early_exp = (date.today() + timedelta(days=10)).isoformat()
        late_exp = (date.today() + timedelta(days=60)).isoformat()
        client.post(
            "/api/v1/inventory/adjust",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod["id"],
                "bin_id": bin_a,
                "movement_type": "receipt",
                "quantity_delta": 30,
                "batch_number": "LOT-EARLY",
                "expires_on": early_exp,
            },
        )
        client.post(
            "/api/v1/inventory/adjust",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod["id"],
                "bin_id": bin_b,
                "movement_type": "receipt",
                "quantity_delta": 40,
                "batch_number": "LOT-LATE",
                "expires_on": late_exp,
            },
        )

        # 2. FEFO Dispatch Lock: attempting to issue LOT-LATE must fail with 409!
        blocked = client.post(
            "/api/v1/inventory/adjust",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod["id"],
                "bin_id": bin_b,
                "movement_type": "issue",
                "quantity_delta": 5,
                "batch_number": "LOT-LATE",
            },
        )
        assert blocked.status_code == 409
        assert "FEFO Kilidi" in blocked.text

        # Issuing LOT-LATE with override_fefo=True succeeds
        overridden = client.post(
            "/api/v1/inventory/adjust",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod["id"],
                "bin_id": bin_b,
                "movement_type": "issue",
                "quantity_delta": 5,
                "batch_number": "LOT-LATE",
                "override_fefo": True,
            },
        )
        assert overridden.status_code == 201, overridden.text

        # 3. Daily Owner Brief (WhatsApp/Email ready)
        brief = client.get(f"/api/v1/digital-twin/{wh_id}/daily-brief", headers=headers)
        assert brief.status_code == 200, brief.text
        bdata = brief.json()
        assert "Istanbul 3PL & Cold Hub" in bdata["brief_tr"]
        assert bdata["whatsapp_url_tr"].startswith("https://wa.me/?text=")

        # 4. e-İrsaliye Fast Receiving
        ewb = client.post(
            "/api/v1/wms/e-waybill-receive",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "waybill_no": "GIB2026000099",
                "supplier_name": "Marmara Süt A.Ş.",
                "lines": [{"sku": "COLD-MILK-1L", "quantity": 25, "batch_number": "LOT-EWB-1"}],
                "auto_receive": True,
            },
        )
        assert ewb.status_code == 201, ewb.text
        assert ewb.json()["received_count"] == 1

        # 5. Wave Picking from open outbound order
        client.post(
            "/api/v1/orders",
            headers=headers,
            json={
                "order_number": "TR-SO-1001",
                "order_type": "outbound",
                "warehouse_id": wh_id,
                "partner_name": "Trendyol Müşteri",
                "lines": [{"product_id": prod["id"], "quantity": 10}],
            },
        )
        wave = client.post("/api/v1/wms/wave-pick", headers=headers, json={"warehouse_id": wh_id})
        assert wave.status_code == 200, wave.text
        wdata = wave.json()
        assert wdata["total_units"] == 10.0
        assert wdata["stops"][0]["batch_number"] == "LOT-EARLY"  # FEFO picked earliest batch first!

        # 6. 3PL Pallet-Day Storage Billing
        bill = client.get(
            f"/api/v1/digital-twin/{wh_id}/storage-billing?days=30&daily_pallet_rate=100",
            headers=headers,
        )
        assert bill.status_code == 200, bill.text
        assert bill.json()["occupied_pallets"] >= 2
        assert bill.json()["total_billable_amount"] >= 6000.0

        # 7. Read-Only Customer Share Link (Public HMAC Verification)
        share = client.post(f"/api/v1/digital-twin/{wh_id}/share-link?expires_in_hours=24", headers=headers)
        assert share.status_code == 200, share.text
        token = share.json()["token"]
        pub = client.get(f"/api/v1/digital-twin/shared/{token}")
        assert pub.status_code == 200, pub.text
        assert pub.json()["read_only"] is True
        assert pub.json()["warehouse"]["id"] == wh_id
