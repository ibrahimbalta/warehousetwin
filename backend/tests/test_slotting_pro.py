"""Automated Tests for BayTwin Pro — Dynamic AI Reslotting & Co-Order Affinity Engine."""


class TestSlottingProEngine:
    def test_slotting_plan_and_human_approved_execution(self, client, headers):
        # Create a 60x40 warehouse with auto-generated racks/bins
        wh_res = client.post(
            "/api/v1/warehouses",
            headers=headers,
            json={
                "code": "PRO-SLOT-01",
                "name": "Pro Slotting Hub",
                "length_m": 60,
                "width_m": 40,
                "height_m": 10,
                "auto_generate_layout": True,
                "aisle_count": 3,
                "racks_per_aisle_side": 4,
                "shelf_count": 3,
            },
        )
        assert wh_res.status_code == 201, wh_res.text
        wh_id = wh_res.json()["id"]

        bins = client.get(f"/api/v1/warehouses/{wh_id}/bins", headers=headers).json()
        assert len(bins) >= 4
        # Sort bins by distance from origin (0, 0)
        bins_sorted = sorted(bins, key=lambda b: abs(b["x"]) + abs(b["y"]) + b["z"] * 0.8)
        far_bin = bins_sorted[-1]
        near_bin = bins_sorted[0]

        # Create two SKUs and co-order them
        p1 = client.post(
            "/api/v1/products",
            headers=headers,
            json={"sku": "PRO-FAST-01", "name": "High-Velocity Motor", "unit_cost": 80.0},
        ).json()
        p2 = client.post(
            "/api/v1/products",
            headers=headers,
            json={"sku": "PRO-FAST-02", "name": "Matching Controller", "unit_cost": 45.0},
        ).json()

        # Put stock in the FARTHEST bin so the Pro engine recommends moving it to the golden zone
        recv = client.post(
            "/api/v1/inventory/adjust",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": p1["id"],
                "bin_id": far_bin["id"],
                "movement_type": "receipt",
                "quantity_delta": 40,
                "reason": "Seed far bin for slotting test",
            },
        )
        assert recv.status_code == 201, recv.text

        # Create a multi-line order to establish real Co-Order Affinity
        ord_res = client.post(
            "/api/v1/orders",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "order_type": "outbound",
                "priority": 1,
                "partner_name": "Pro Test Customer",
                "lines": [
                    {"product_id": p1["id"], "quantity": 5},
                    {"product_id": p2["id"], "quantity": 5},
                ],
            },
        )
        assert ord_res.status_code == 201, ord_res.text

        # 1. Fetch Dynamic Slotting Plan
        plan_res = client.get(f"/api/v1/ai-intelligence/slotting-plan?warehouse_id={wh_id}", headers=headers)
        assert plan_res.status_code == 200, plan_res.text
        plan = plan_res.json()
        assert plan["has_data"] is True
        assert len(plan["co_order_affinities"]) == 1
        assert plan["co_order_affinities"][0]["co_orders"] == 1
        assert len(plan["moves"]) >= 1

        move = plan["moves"][0]
        assert move["from_bin_id"] == far_bin["id"]
        assert move["to_bin_id"] == near_bin["id"]
        assert move["distance_saved_m"] >= 4.0
        assert plan["summary"]["monthly_distance_saved_m"] > 0

        # 2. Execute 1-click Human-Approved Relocation
        exec_res = client.post(
            "/api/v1/ai-intelligence/slotting-plan/execute",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": move["product_id"],
                "from_bin_id": move["from_bin_id"],
                "to_bin_id": move["to_bin_id"],
                "quantity": move["quantity"],
            },
        )
        assert exec_res.status_code == 201, exec_res.text
        assert exec_res.json()["executed"] is True

        # Verify stock actually moved in the immutable ledger from far_bin to near_bin
        balances = client.get(f"/api/v1/inventory/balances?warehouse_id={wh_id}", headers=headers).json()
        near_bal = next((b for b in balances if b["bin_id"] == near_bin["id"] and b["product_id"] == p1["id"]), None)
        assert near_bal is not None
        assert near_bal["quantity_on_hand"] == 40.0
