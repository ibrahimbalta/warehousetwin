"""Evolution Module 3 Tests: Workforce Allocation, Forklift Movement & Warehouse Expansion Simulation."""


class TestEvolutionModule3Simulation:
    def test_workforce_forklift_and_expansion_simulation_kpis(self, client, headers):
        wh = client.post(
            "/api/v1/warehouses",
            headers=headers,
            json={
                "code": "EV3-SIM",
                "name": "Evolution Module 3 Sim Hub",
                "length_m": 60,
                "width_m": 40,
                "height_m": 10,
                "auto_generate_layout": True,
                "aisle_count": 2,
                "racks_per_aisle_side": 2,
                "shelf_count": 3,
            },
        ).json()
        wh_id = wh["id"]

        res = client.post(
            "/api/v1/simulations",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "name": "Peak Season 2x + 8 Pickers + 25% Expansion",
                "added_racks": 4,
                "order_volume_multiplier": 2.0,
                "storage_strategy": "abc_velocity",
                "picker_count": 8,
                "forklift_count": 4,
                "expansion_pct": 25.0,
            },
        )
        assert res.status_code == 201, res.text
        body = res.json()
        assert body["is_simulated"] is True
        assert body["simulated_metrics"]["total_capacity_units"] > body["baseline_metrics"]["total_capacity_units"]
        assert body["simulated_metrics"]["throughput_orders_per_hr"] > body["baseline_metrics"]["throughput_orders_per_hr"]
        assert body["deltas"]["throughput_delta_orders_hr"] > 0
        assert body["deltas"]["labor_cost_delta_usd"] > 0
        assert "labor_utilization_pct" in body["simulated_metrics"]
