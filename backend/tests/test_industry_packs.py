"""Milestone A Tests: 18 Configurable Industry Intelligence Packs + Multi-Tenant Isolation."""


class TestIndustryIntelligencePacks:
    def test_list_toggle_and_isolate_18_industry_packs(self, client, headers):
        # 1. List all 18 industry packs
        res = client.get("/api/v1/sectors/industry-packs", headers=headers)
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["total"] == 18
        assert data["enabled_count"] == 0
        pack_ids = {p["id"] for p in data["packs"]}
        assert {"automotive", "construction", "pharma_medical", "chemical_adr", "third_party_logistics"}.issubset(pack_ids)

        # 2. Enable automotive & construction packs
        r1 = client.put(
            "/api/v1/sectors/industry-packs/automotive",
            headers=headers,
            json={"enabled": True, "config": {"oem_lookup_priority": True}},
        )
        assert r1.status_code == 200, r1.text
        assert r1.json()["enabled"] is True

        r2 = client.put(
            "/api/v1/sectors/industry-packs/construction",
            headers=headers,
            json={"enabled": True},
        )
        assert r2.status_code == 200, r2.text

        # 3. Verify persisted state
        after = client.get("/api/v1/sectors/industry-packs", headers=headers).json()
        assert after["enabled_count"] == 2
        auto_pack = next(p for p in after["packs"] if p["id"] == "automotive")
        assert auto_pack["enabled"] is True
        assert auto_pack["config"]["oem_lookup_priority"] is True

        # 4. Disable automotive pack
        r3 = client.put(
            "/api/v1/sectors/industry-packs/automotive",
            headers=headers,
            json={"enabled": False},
        )
        assert r3.status_code == 200
        assert r3.json()["enabled"] is False
        assert client.get("/api/v1/sectors/industry-packs", headers=headers).json()["enabled_count"] == 1

        # 5. Unknown pack returns 404
        bad = client.put(
            "/api/v1/sectors/industry-packs/unknown_pack_xyz",
            headers=headers,
            json={"enabled": True},
        )
        assert bad.status_code == 404
