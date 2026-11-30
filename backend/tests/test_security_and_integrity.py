"""Enterprise Security Audit, Penetration, Multi-Tenant Isolation & Data Integrity Tests."""

from concurrent.futures import ThreadPoolExecutor

import pytest
from starlette.websockets import WebSocketDisconnect

from app.core.config import Settings


def _register_org(client, email: str, org_name: str):
    r = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "full_name": f"Owner of {org_name}",
            "password": "StrongPassword123!",
            "organization_name": org_name,
            "country": "DE",
        },
    )
    assert r.status_code == 201, r.text
    d = r.json()
    return {
        "access": d["access_token"],
        "refresh": d["refresh_token"],
        "org_id": d["active_organization_id"],
        "headers": {
            "Authorization": f"Bearer {d['access_token']}",
            "X-Organization-Id": d["active_organization_id"],
        },
    }


class TestSecurityAndPenetration:
    def test_unauthenticated_blocked(self, client):
        for path in ("/api/v1/warehouses", "/api/v1/products", "/api/v1/inventory/balances", "/api/v1/orders"):
            r = client.get(path)
            assert r.status_code == 401

    def test_jwt_tampering_and_refresh_as_access_rejected(self, client, auth_tokens):
        # Tampered signature
        bad_token = auth_tokens["access"][:-4] + "XXXX"
        r = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {bad_token}"})
        assert r.status_code == 401

        # Refresh token supplied as access token
        r2 = client.get(
            "/api/v1/auth/me",
            headers={"Authorization": f"Bearer {auth_tokens['refresh']}", "X-Organization-Id": auth_tokens["org_id"]},
        )
        assert r2.status_code == 401

    def test_cross_tenant_idor_isolation(self, client):
        tenant_a = _register_org(client, "sec_a@warehousetwin.ai", "Tenant Alpha Sec")
        tenant_b = _register_org(client, "sec_b@warehousetwin.ai", "Tenant Beta Sec")

        # Tenant A creates warehouse and product
        wh_r = client.post(
            "/api/v1/warehouses",
            headers=tenant_a["headers"],
            json={"code": "SEC-A-WH", "name": "Alpha Secret WH", "length_m": 40, "width_m": 30, "height_m": 10},
        )
        assert wh_r.status_code == 201
        wh_a_id = wh_r.json()["id"]

        prod_r = client.post(
            "/api/v1/products",
            headers=tenant_a["headers"],
            json={"sku": "SEC-SKU-A", "name": "Alpha Confidential SKU", "unit": "EA"},
        )
        assert prod_r.status_code == 201

        # Tenant B tries to read Tenant A's warehouse, digital twin, and switch header to Tenant A's org
        assert client.get(f"/api/v1/warehouses/{wh_a_id}", headers=tenant_b["headers"]).status_code == 404
        assert client.get(f"/api/v1/digital-twin/{wh_a_id}", headers=tenant_b["headers"]).status_code == 404
        assert (
            client.get(
                "/api/v1/warehouses",
                headers={"Authorization": f"Bearer {tenant_b['access']}", "X-Organization-Id": tenant_a["org_id"]},
            ).status_code
            == 403
        )

        # Tenant B's product list must never include Tenant A's SKU
        b_prods = client.get("/api/v1/products", headers=tenant_b["headers"]).json()
        assert all(p["sku"] != "SEC-SKU-A" for p in b_prods)

    def test_privilege_escalation_blocked_for_viewer(self, client, headers):
        # Invite read-only viewer
        r = client.post(
            "/api/v1/team/members",
            headers=headers,
            json={
                "email": "viewer_sec@warehousetwin.ai",
                "full_name": "Read Only Auditor",
                "password": "ViewerPassword123!",
                "role": "read_only_viewer",
            },
        )
        assert r.status_code == 201

        login = client.post(
            "/api/v1/auth/login",
            json={"email": "viewer_sec@warehousetwin.ai", "password": "ViewerPassword123!"},
        )
        assert login.status_code == 200
        viewer_headers = {
            "Authorization": f"Bearer {login.json()['access_token']}",
            "X-Organization-Id": login.json()["active_organization_id"],
        }

        # Viewer can read warehouses
        assert client.get("/api/v1/warehouses", headers=viewer_headers).status_code == 200
        # Viewer CANNOT create warehouse, product, or team member
        assert (
            client.post(
                "/api/v1/warehouses",
                headers=viewer_headers,
                json={"code": "HACK-WH", "name": "Unauthorized WH", "length_m": 20, "width_m": 20, "height_m": 8},
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/v1/products",
                headers=viewer_headers,
                json={"sku": "HACK-SKU", "name": "Unauthorized"},
            ).status_code
            == 403
        )
        assert (
            client.post(
                "/api/v1/team/members",
                headers=viewer_headers,
                json={"email": "escalated@warehousetwin.ai", "full_name": "Esc", "role": "org_owner"},
            ).status_code
            == 403
        )

    def test_file_upload_security_rejects_disallowed_extension_and_empty(self, client, headers):
        r_ext = client.post(
            "/api/v1/inventory/import",
            headers=headers,
            data={"entity": "products"},
            files={"file": ("malware.exe", b"MZ\x90\x00", "application/octet-stream")},
        )
        assert r_ext.status_code == 400

        r_empty = client.post(
            "/api/v1/inventory/import",
            headers=headers,
            data={"entity": "products"},
            files={"file": ("empty.csv", b"", "text/csv")},
        )
        assert r_empty.status_code == 400

    def test_websocket_rejects_invalid_or_cross_tenant_or_refresh_token(self, client, auth_tokens):
        # Cross-tenant org_id
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(f"/ws/live?token={auth_tokens['access']}&org_id=wrong-org-id"):
                pass

        # Refresh token on WebSocket
        with pytest.raises(WebSocketDisconnect):
            with client.websocket_connect(f"/ws/live?token={auth_tokens['refresh']}&org_id={auth_tokens['org_id']}"):
                pass

    def test_security_headers_present(self, client):
        r = client.get("/health")
        assert r.headers.get("X-Content-Type-Options") == "nosniff"
        assert r.headers.get("X-Frame-Options") == "DENY"
        assert "Strict-Transport-Security" in r.headers
        assert "Permissions-Policy" in r.headers

    def test_production_secret_validation(self):
        bad = Settings(ENVIRONMENT="production", SECRET_KEY="dev-weak", ENCRYPTION_KEY="dev-weak")
        with pytest.raises(RuntimeError):
            bad.validate_production_secrets()

        good = Settings(
            ENVIRONMENT="production",
            SECRET_KEY="a" * 40,
            ENCRYPTION_KEY="b" * 32,
        )
        good.validate_production_secrets()


class TestDataIntegrityAndConcurrency:
    def test_concurrent_stock_issue_never_goes_negative_and_ledger_matches(self, client):
        tenant = _register_org(client, "stress@warehousetwin.ai", "Stress Integrity Corp")
        wh_id = client.post(
            "/api/v1/warehouses",
            headers=tenant["headers"],
            json={"code": "STRESS-WH", "name": "Stress WH", "length_m": 40, "width_m": 30, "height_m": 10},
        ).json()["id"]
        bin_id = client.get(f"/api/v1/warehouses/{wh_id}/bins", headers=tenant["headers"]).json()[0]["id"]
        prod_id = client.post(
            "/api/v1/products",
            headers=tenant["headers"],
            json={"sku": "STRESS-001", "name": "Stress Bearing", "unit": "EA"},
        ).json()["id"]

        # Seed 50 units
        r = client.post(
            "/api/v1/inventory/adjust",
            headers=tenant["headers"],
            json={
                "warehouse_id": wh_id,
                "product_id": prod_id,
                "bin_id": bin_id,
                "movement_type": "receipt",
                "quantity_delta": 50.0,
                "idempotency_key": "stress-init-50",
            },
        )
        assert r.status_code == 201

        # Fire 10 parallel issues of 10 units each (only at most 5 can succeed)
        def _issue(idx: int):
            return client.post(
                "/api/v1/inventory/adjust",
                headers=tenant["headers"],
                json={
                    "warehouse_id": wh_id,
                    "product_id": prod_id,
                    "bin_id": bin_id,
                    "movement_type": "issue",
                    "quantity_delta": 10.0,
                    "reason": f"Concurrent issue #{idx}",
                },
            ).status_code

        with ThreadPoolExecutor(max_workers=5) as pool:
            statuses = list(pool.map(_issue, range(10)))

        # Verify balance is >= 0 and matches SUM(quantity_delta) in immutable ledger
        bals = client.get("/api/v1/inventory/balances", headers=tenant["headers"]).json()
        bal = [b for b in bals if b["sku"] == "STRESS-001"][0]
        assert bal["quantity_on_hand"] >= 0

        mvs = client.get("/api/v1/inventory/movements", headers=tenant["headers"]).json()
        ledger_sum = sum(m["quantity_delta"] for m in mvs if m["sku"] == "STRESS-001")
        assert abs(ledger_sum - bal["quantity_on_hand"]) < 1e-6
        assert any(s == 409 for s in statuses)  # Negative stock attempts rejected

    def test_cross_tenant_idempotency_key_isolation(self, client):
        t1 = _register_org(client, "idem1@warehousetwin.ai", "Idem Org 1")
        t2 = _register_org(client, "idem2@warehousetwin.ai", "Idem Org 2")

        for t, code in ((t1, "IDEM-1"), (t2, "IDEM-2")):
            wh_id = client.post(
                "/api/v1/warehouses",
                headers=t["headers"],
                json={"code": code, "name": code, "length_m": 30, "width_m": 20, "height_m": 8},
            ).json()["id"]
            bin_id = client.get(f"/api/v1/warehouses/{wh_id}/bins", headers=t["headers"]).json()[0]["id"]
            prod_id = client.post(
                "/api/v1/products",
                headers=t["headers"],
                json={"sku": f"SKU-{code}", "name": code, "unit": "EA"},
            ).json()["id"]
            r = client.post(
                "/api/v1/inventory/adjust",
                headers=t["headers"],
                json={
                    "warehouse_id": wh_id,
                    "product_id": prod_id,
                    "bin_id": bin_id,
                    "movement_type": "receipt",
                    "quantity_delta": 25.0,
                    "idempotency_key": "shared-key-001",
                },
            )
            assert r.status_code == 201
            assert r.json()["balance_after"] == 25.0
