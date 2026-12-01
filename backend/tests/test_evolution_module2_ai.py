"""Evolution Module 2 Tests: Grounded Overstock & Warehouse Bottleneck AI Tools (TR & EN)."""


class TestEvolutionModule2AI:
    def test_overstock_and_bottleneck_tools_tr_and_en(self, client, headers):
        wh = client.post(
            "/api/v1/warehouses",
            headers=headers,
            json={
                "code": "EV2-WH",
                "name": "Evolution Module 2 Hub",
                "length_m": 50,
                "width_m": 30,
                "height_m": 10,
                "auto_generate_layout": True,
                "aisle_count": 1,
                "racks_per_aisle_side": 1,
                "shelf_count": 2,
            },
        ).json()
        wh_id = wh["id"]
        bin_id = client.get(f"/api/v1/warehouses/{wh_id}/bins", headers=headers).json()[0]["id"]

        # Create product with max_stock=50, then receive 120 units -> 70 units overstock
        prod = client.post(
            "/api/v1/products",
            headers=headers,
            json={"sku": "OVR-SKU-99", "name": "Bulk Bearing Pack", "unit_cost": 20.0, "max_stock": 50},
        ).json()
        client.post(
            "/api/v1/inventory/adjust",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "product_id": prod["id"],
                "bin_id": bin_id,
                "movement_type": "receipt",
                "quantity_delta": 120,
                "reason": "Overstock test receipt",
            },
        )

        # Create open outbound order + unresolved downtime -> triggers bottleneck tool
        client.post(
            "/api/v1/orders",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "order_type": "outbound",
                "priority": 1,
                "partner_name": "Bottleneck Buyer",
                "lines": [{"product_id": prod["id"], "quantity": 10}],
            },
        )
        client.post(
            "/api/v1/operations/downtime",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "category": "mechanical",
                "reason": "Conveyor jam",
                "duration_minutes": 45,
            },
        )

        # 1. Turkish query for Overstock + Bottlenecks
        tr_res = client.post(
            "/api/v1/ai/chat",
            headers=headers,
            json={"message": "Aşırı stok ve depo darboğazı nedir?", "warehouse_id": wh_id, "locale": "tr"},
        )
        assert tr_res.status_code == 200, tr_res.text
        tr_body = tr_res.json()
        tool_names = {tc["tool"] for tc in tr_body["tool_calls"]}
        assert "get_overstock_products" in tool_names
        assert "analyze_warehouse_bottlenecks" in tool_names
        assert "OVR-SKU-99" in tr_body["content"]
        assert "Aşırı Stoklu Ürünler" in tr_body["content"]
        assert "Tespit Edilen Depo Darboğazları" in tr_body["content"]

        # 2. English query for Overstock + Bottlenecks
        en_res = client.post(
            "/api/v1/ai/chat",
            headers=headers,
            json={"message": "Show overstock and warehouse bottlenecks", "warehouse_id": wh_id, "locale": "en"},
        )
        assert en_res.status_code == 200, en_res.text
        en_body = en_res.json()
        assert "Overstock Products" in en_body["content"]
        assert "Warehouse Bottlenecks Detected" in en_body["content"]
        assert en_body["provenance"]["grounded_tools_count"] >= 2
