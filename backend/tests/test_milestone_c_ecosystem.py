"""Milestone C (Phase 7) Tests:
- Türkiye & Global Connectors (Logo, Mikro, Shopify, WooCommerce, Trendyol)
- GS1-128 Supply Chain Barcode Parser
- Self-Service Scoped API Key Management (SHA-256 hashed, create & revoke)
"""


class TestMilestoneCEcosystem:
    def test_connectors_catalog_gs1_and_api_keys(self, client, headers):
        # 1. Verify all 11 connectors in catalog
        cat = client.get("/api/v1/integrations/catalog", headers=headers)
        assert cat.status_code == 200, cat.text
        types = {c["type"] for c in cat.json()}
        assert {"sap", "odoo", "dynamics", "oracle", "logo", "mikro", "shopify", "woocommerce", "trendyol", "generic", "csv"}.issubset(types)

        # 2. Create a Logo ERP sandbox connector
        conn = client.post(
            "/api/v1/integrations",
            headers=headers,
            json={
                "name": "Logo Tiger 3 Merkez",
                "connector_type": "logo",
                "variant": "tiger_3",
                "mode": "sandbox",
                "access_mode": "read_only",
            },
        )
        assert conn.status_code == 201, conn.text
        assert conn.json()["connector_type"] == "logo"

        # 3. Parse GS1-128 barcode (parenthesized & bracketless)
        gs1 = client.get(
            "/api/v1/integrations/gs1/parse?barcode=(01)08690001234567(17)271231(10)LOT99(21)SN7788(30)24",
            headers=headers,
        )
        assert gs1.status_code == 200, gs1.text
        parsed = gs1.json()
        assert parsed["gtin"] == "08690001234567"
        assert parsed["expires_on"] == "2027-12-31"
        assert parsed["batch_number"] == "LOT99"
        assert parsed["serial_number"] == "SN7788"
        assert parsed["quantity"] == 24

        # 4. Self-Service API Key create, list (no plaintext leaked!), and revoke
        k_res = client.post(
            "/api/v1/integrations/api-keys",
            headers=headers,
            json={"name": "Trendyol Sync Worker", "scopes": ["inventory:read", "orders:write"]},
        )
        assert k_res.status_code == 201, k_res.text
        created = k_res.json()
        assert created["plaintext_key"].startswith("bt_live_")

        listed = client.get("/api/v1/integrations/api-keys", headers=headers).json()
        hit = next(k for k in listed if k["id"] == created["id"])
        assert "plaintext_key" not in hit
        assert hit["is_active"] is True

        rev = client.delete(f"/api/v1/integrations/api-keys/{created['id']}", headers=headers)
        assert rev.status_code == 200
        assert rev.json()["revoked"] is True

        listed_after = client.get("/api/v1/integrations/api-keys", headers=headers).json()
        hit_after = next(k for k in listed_after if k["id"] == created["id"])
        assert hit_after["is_active"] is False
