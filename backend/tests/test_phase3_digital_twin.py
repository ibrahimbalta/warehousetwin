"""Phase 3 Universal Digital Twin Modeling Engine & Operational Timeline Tests."""


class TestDigitalObjectModelingEngine:
    def test_full_digital_object_lifecycle_and_validation(self, client, headers):
        # Create a dedicated facility for clean spatial testing
        wh_res = client.post(
            "/api/v1/warehouses",
            headers=headers,
            json={
                "code": "PH3-FAC",
                "name": "Phase 3 Modeling Facility",
                "length_m": 40,
                "width_m": 30,
                "height_m": 10,
                "auto_generate_layout": False,
            },
        )
        assert wh_res.status_code == 201
        wh_id = wh_res.json()["id"]

        # 1. Create a persisted digital object (CNC machine)
        c1 = client.post(
            f"/api/v1/digital-twin/{wh_id}/objects",
            headers=headers,
            json={
                "code": "CNC-101",
                "name": "5-Axis CNC Mill",
                "object_type": "machine",
                "sector_id": "manufacturing",
                "x": 5.0,
                "y": 5.0,
                "length_m": 4.0,
                "width_m": 3.0,
                "height_m": 2.5,
                "rotation_deg": 0.0,
            },
        )
        assert c1.status_code == 201
        obj = c1.json()
        assert obj["code"] == "CNC-101"
        assert obj["status"] == "operational"

        # 2. Out-of-bounds placement rejected (400)
        oob = client.post(
            f"/api/v1/digital-twin/{wh_id}/objects",
            headers=headers,
            json={
                "code": "OOB-01",
                "name": "Out of Bounds Machine",
                "object_type": "machine",
                "x": 38.0,
                "y": 5.0,
                "length_m": 5.0,
                "width_m": 2.0,
            },
        )
        assert oob.status_code == 400

        # 3. Overlapping AABB spatial collision rejected (409)
        col = client.post(
            f"/api/v1/digital-twin/{wh_id}/objects",
            headers=headers,
            json={
                "code": "COL-01",
                "name": "Colliding Asset",
                "object_type": "workstation",
                "x": 6.0,
                "y": 6.0,
                "length_m": 3.0,
                "width_m": 2.0,
            },
        )
        assert col.status_code == 409

        # 4. Move, rotate, and change operational status (Operate mode)
        upd = client.patch(
            f"/api/v1/digital-twin/{wh_id}/objects/{obj['id']}",
            headers=headers,
            json={"x": 10.0, "rotation_deg": 90.0, "status": "maintenance"},
        )
        assert upd.status_code == 200
        assert upd.json()["x"] == 10.0
        assert upd.json()["rotation_deg"] == 90.0
        assert upd.json()["status"] == "maintenance"

        # 5. Duplicate into adjacent free space
        dup = client.post(f"/api/v1/digital-twin/{wh_id}/objects/{obj['id']}/duplicate", headers=headers)
        assert dup.status_code == 201
        clone_id = dup.json()["id"]
        assert clone_id != obj["id"]

        # 6. Verify objects appear in main Digital Twin scene payload
        scene = client.get(f"/api/v1/digital-twin/{wh_id}", headers=headers)
        assert scene.status_code == 200
        assert len(scene.json()["digital_objects"]) == 2

        # 7. Layout Export & Import
        exp = client.get(f"/api/v1/digital-twin/{wh_id}/layout-export", headers=headers)
        assert exp.status_code == 200
        assert exp.json()["schema_version"] == "baytwin.layout.v1"
        assert len(exp.json()["objects"]) == 2

        imp = client.post(
            f"/api/v1/digital-twin/{wh_id}/layout-import",
            headers=headers,
            json={
                "objects": [
                    {
                        "code": "BAY-901",
                        "name": "Service Bay 1",
                        "object_type": "service_bay",
                        "sector_id": "automotive",
                        "x": 22.0,
                        "y": 15.0,
                        "length_m": 5.0,
                        "width_m": 3.5,
                    }
                ]
            },
        )
        assert imp.status_code == 200
        assert imp.json()["created"] == 1

        # 8. Real Operational Timeline grounded in DB events
        tl = client.get(f"/api/v1/digital-twin/{wh_id}/timeline?range=24h", headers=headers)
        assert tl.status_code == 200
        assert tl.json()["count"] >= 1
        assert any(e["title"] == "digital_object.created" for e in tl.json()["events"])

        # 9. Delete cloned object
        dl = client.delete(f"/api/v1/digital-twin/{wh_id}/objects/{clone_id}", headers=headers)
        assert dl.status_code == 200
        assert dl.json()["deleted"] is True
