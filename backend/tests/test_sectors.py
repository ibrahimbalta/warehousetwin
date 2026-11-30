"""Tests for Universal Sector Template Registry API."""


def test_list_and_get_sector_templates(client, headers):
    r = client.get("/api/v1/sectors", headers=headers)
    assert r.status_code == 200
    sectors = r.json()
    assert len(sectors) == 8
    ids = {s["id"] for s in sectors}
    assert {"warehousing", "manufacturing", "ecommerce", "retail", "automotive", "cold_storage", "wholesale", "construction"} == ids

    cold = client.get("/api/v1/sectors/cold_storage", headers=headers)
    assert cold.status_code == 200
    assert len(cold.json()["workflows"]) == 7
    assert "temperature" in cold.json()["sensor_definitions"]

    missing = client.get("/api/v1/sectors/nonexistent", headers=headers)
    assert missing.status_code == 404
