"""Commercial Warehouse Suite Tests: OEM/Variant/UoM Product Metadata + Auto-Replenishment PO."""


class TestCommercialWarehouseSuite:
    def test_oem_codes_variants_uom_and_replenishment_po(self, client, headers):
        wh = client.post(
            "/api/v1/warehouses",
            headers=headers,
            json={
                "code": "COMM-WH-01",
                "name": "Commercial Multi-Sector Hub",
                "length_m": 25,
                "width_m": 20,
                "height_m": 6,
                "auto_generate_layout": True,
                "aisle_count": 2,
                "racks_per_aisle_side": 2,
                "shelf_count": 3,
            },
        ).json()
        wh_id = wh["id"]

        # 1. Create product with OEM equivalent codes, variant/caliber info, and UoM conversions
        create_res = client.post(
            "/api/v1/products",
            headers=headers,
            json={
                "sku": "FLT-VAG-01",
                "name": "Oil Filter 1.4 TSI",
                "unit": "ADET",
                "min_stock": 20,
                "reorder_point": 30,
                "max_stock": 100,
                "unit_cost": 12.5,
                "oem_codes": ["04E115561H", "W712/95", "OC977/1"],
                "variant_info": "Tip: Spin-On, Contali",
                "uom_conversions": [
                    {"unit": "KOLI", "factor": 12},
                    {"unit": "PALET", "factor": 480},
                ],
            },
        )
        assert create_res.status_code == 201, create_res.text
        prod_id = create_res.json()["id"]

        # 2. Search by OEM equivalent code (spare parts real-world lookup!)
        search_res = client.get("/api/v1/products?q=04E115561H", headers=headers)
        assert search_res.status_code == 200
        prods = search_res.json()
        assert len(prods) == 1
        assert prods[0]["sku"] == "FLT-VAG-01"
        assert "04E115561H" in prods[0]["oem_codes"]
        assert prods[0]["variant_info"] == "Tip: Spin-On, Contali"
        assert prods[0]["uom_conversions"][0]["unit"] == "KOLI"

        # 3. Replenishment plan should flag FLT-VAG-01 as CRITICAL with UoM hint (100 / 12 = 9 KOLI)
        plan_res = client.get("/api/v1/inventory/replenishment-plan", headers=headers)
        assert plan_res.status_code == 200, plan_res.text
        plan = plan_res.json()
        hit = next((i for i in plan["items"] if i["product_id"] == prod_id), None)
        assert hit is not None
        assert hit["urgency"] == "CRITICAL"
        assert hit["suggested_order_qty"] == 100.0
        assert hit["uom_hint"] == "9 KOLI"

        # 4. Convert recommendation into a real Inbound Purchase Order
        po_res = client.post(
            "/api/v1/inventory/replenishment-plan/create-po",
            headers=headers,
            json={
                "warehouse_id": wh_id,
                "supplier_name": "Mann-Filter Turkiye",
                "lines": [{"product_id": prod_id, "quantity": hit["suggested_order_qty"]}],
            },
        )
        assert po_res.status_code == 201, po_res.text
        po = po_res.json()
        assert po["order_number"].startswith("PO-AUTO-")
        assert po["line_count"] == 1
        assert po["status"] == "draft"
