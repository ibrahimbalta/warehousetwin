"""Phase 6 Enterprise Integrations Tests: Live Credentials, Field Mapping, SSRF PATCH Guard & HMAC Webhooks."""


def _register_org(client, email: str, org_name: str) -> dict[str, str]:
    reg = client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "full_name": "Integration Tester",
            "password": "StrongPassword123!",
            "organization_name": org_name,
        },
    )
    assert reg.status_code == 201
    data = reg.json()
    token = data["access_token"]
    org_id = data["organizations"][0]["id"]
    return {"Authorization": f"Bearer {token}", "X-Organization-Id": org_id}


class TestPhase6Integrations:
    def test_live_credentials_fernet_masking_and_field_mapping(self, client):
        headers = _register_org(client, "p6.live@baytwin.com", "Phase 6 Live Org")
        raw_api_key = "bt_live_super_secret_token_987654"
        raw_wh_secret = "whsec_hmac_signing_key_123456"

        res = client.post(
            "/api/v1/integrations",
            headers=headers,
            json={
                "name": "SAP S/4HANA Production",
                "connector_type": "sap",
                "variant": "s4hana_cloud",
                "mode": "live",
                "access_mode": "read_only",
                "config": {
                    "base_url": "https://erp.example.com/odata/v4",
                    "webhook_url": "https://hooks.example.com/baytwin",
                    "field_mapping": {
                        "sku_field": "MATNR",
                        "qty_field": "LABST",
                        "location_field": "LGPLA",
                    },
                },
                "secrets": {
                    "api_key": raw_api_key,
                    "webhook_secret": raw_wh_secret,
                },
            },
        )
        assert res.status_code == 201, res.text
        body = res.json()
        assert body["mode"] == "live"
        assert body["config"]["field_mapping"]["sku_field"] == "MATNR"
        assert "api_key" in body["secrets_masked"]
        assert "webhook_secret" in body["secrets_masked"]
        # Raw secrets must never leak back in API responses
        assert raw_api_key not in str(body)
        assert raw_wh_secret not in str(body)

    def test_ssrf_blocked_on_create_patch_and_webhook_test(self, client):
        headers = _register_org(client, "p6.ssrf@baytwin.com", "Phase 6 SSRF Org")

        # 1. Blocked on POST create (webhook_url loopback)
        bad_create = client.post(
            "/api/v1/integrations",
            headers=headers,
            json={
                "name": "Bad Webhook",
                "connector_type": "generic",
                "mode": "sandbox",
                "config": {"webhook_url": "http://127.0.0.1:9000/hook"},
            },
        )
        assert bad_create.status_code == 400

        # 2. Valid create, then blocked on PATCH (AWS metadata IP)
        good_create = client.post(
            "/api/v1/integrations",
            headers=headers,
            json={
                "name": "Safe Connector",
                "connector_type": "generic",
                "mode": "sandbox",
                "config": {"base_url": "https://api.example.com/v1"},
            },
        )
        assert good_create.status_code == 201
        conn_id = good_create.json()["id"]

        bad_patch = client.patch(
            f"/api/v1/integrations/{conn_id}",
            headers=headers,
            json={"config": {"base_url": "http://169.254.169.254/latest/meta-data"}},
        )
        assert bad_patch.status_code == 400

        # 3. Blocked on webhook-test with internal target
        bad_wh = client.post(
            f"/api/v1/integrations/{conn_id}/webhook-test",
            headers=headers,
            json={"webhook_url": "http://127.0.0.1:8080/internal"},
        )
        assert bad_wh.status_code == 400

    def test_hmac_webhook_test_delivery_log_and_tenant_isolation(self, client):
        headers_a = _register_org(client, "p6.wh.a@baytwin.com", "Phase 6 Webhook Org A")
        headers_b = _register_org(client, "p6.wh.b@baytwin.com", "Phase 6 Webhook Org B")

        created = client.post(
            "/api/v1/integrations",
            headers=headers_a,
            json={
                "name": "Odoo Sandbox Webhook",
                "connector_type": "odoo",
                "mode": "sandbox",
                "config": {"webhook_url": "https://hooks.example.com/odoo"},
                "secrets": {"webhook_secret": "whsec_real_signing_key_abc"},
            },
        )
        assert created.status_code == 201
        conn_id = created.json()["id"]

        # Trigger outbound HMAC-SHA256 webhook test (sandbox_simulated, no external network call)
        test_res = client.post(
            f"/api/v1/integrations/{conn_id}/webhook-test",
            headers=headers_a,
            json={"event_type": "inventory.stock.updated", "sample_payload": {"sku": "SKU-001", "qty": 42}},
        )
        assert test_res.status_code == 200, test_res.text
        wh = test_res.json()
        assert wh["delivery_status"] == "sandbox_simulated"
        assert wh["secret_source"] == "stored_fernet_secret"
        assert wh["signature"].startswith("sha256=")
        assert len(wh["signature"]) == len("sha256=") + 64
        assert wh["processed"] is True

        # Verify persisted in delivery logs for Org A
        logs_a = client.get("/api/v1/integrations/webhooks", headers=headers_a)
        assert logs_a.status_code == 200
        rows_a = logs_a.json()
        assert len(rows_a) == 1
        assert rows_a[0]["event_id"] == wh["event_id"]
        assert rows_a[0]["direction"] == "outbound"
        assert rows_a[0]["delivery_status"] == "sandbox_simulated"

        # Tenant isolation: Org B sees 0 webhook logs and cannot trigger webhook-test on Org A's connection
        logs_b = client.get("/api/v1/integrations/webhooks", headers=headers_b)
        assert logs_b.status_code == 200
        assert logs_b.json() == []

        cross_res = client.post(
            f"/api/v1/integrations/{conn_id}/webhook-test",
            headers=headers_b,
            json={},
        )
        assert cross_res.status_code == 404
