"""Evolution Module 4 Tests: Guided Put-Away Recommendation + Transactional Ledger Put-Away."""


class TestEvolutionModule4GuidedPutAway:
    def test_recommend_putaway_and_execute_receipt(self, client, headers):
        wh = client.post(
            "/api/v1/warehouses",
            headers=headers,
            json={
                "code": "EV4-PUT",
                "name": "Evolution Module 4 Put-Away Hub",
                "length_m": 50,
                "width_m": 30,
                "height_m": 10,
                "auto_generate_layout": True,
                "aisle_count": 2,
                "racks_per_aisle_side": 2,
                "shelf_count": 3,
            },
        ).json()
        wh_id = wh["id"]

        prod = client.post(
            "/api/v1/products",
            headers=headers,
            json={"sku": "PUT-SKU-01", "name": "Guided Putaway Servo", "unit_cost": 95.0},
        ).json()

        rec_res = client.get(
            f"/api/v1/inventory/recommend-putaway?warehouse_id={wh_id}&quantity=25",
            headers=headers,
        )
        assert rec_res.status_code == 200, rec_res.text
        rec = rec_res.json()["recommended"]
        assert rec is not None
        assert rec["free_capacity"] >= 25.0

        # Post stock into the recommended bin
        post_res = client.post(
            "/api/v1/inventory/adjust",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod["id"],
                "bin_id": rec["bin_id"],
                "movement_type": "receipt",
                "quantity_delta": 25,
                "reason": "Guided put-away test",
            },
        )
        assert post_res.status_code == 201, post_res.text

        # Verify ledger balance in that exact recommended bin
        balances = client.get(f"/api/v1/inventory/balances?warehouse_id={wh_id}", headers=headers).json()
        assert any(b["bin_id"] == rec["bin_id"] and b["quantity_on_hand"] == 25.0 for b in balances)
