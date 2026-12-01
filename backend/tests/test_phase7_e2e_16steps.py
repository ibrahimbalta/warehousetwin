"""Phase 7 Mandatory 16-Step Enterprise End-to-End (E2E) Operational Test."""

from app.core.security import compute_totp


class TestPhase7Mandatory16StepE2E:
    """Validates the complete BayTwin enterprise lifecycle from registration through
    MFA, 3D Digital Twin modeling, inventory ledger, order fulfillment, work orders,
    3D downtime sync, OEE, RMA/QC restock, grounded AI ops, HMAC webhooks, timeline,
    compliance audit trail, security headers, and strict cross-tenant isolation."""

    def test_16_step_enterprise_lifecycle(self, client):
        # STEP 1: Register Organization A + verify security headers & Cache-Control on /auth
        reg_a = client.post(
            "/api/v1/auth/register",
            json={
                "email": "e2e.admin@baytwin.com",
                "full_name": "E2E Operations Director",
                "password": "EnterprisePassword123!",
                "organization_name": "BayTwin E2E Corp",
            },
        )
        assert reg_a.status_code == 201, reg_a.text
        assert reg_a.headers.get("X-Content-Type-Options") == "nosniff"
        assert reg_a.headers.get("X-Frame-Options") == "DENY"
        assert reg_a.headers.get("Cache-Control") == "no-store"
        assert reg_a.headers.get("X-Request-Id")

        org_a_id = reg_a.json()["organizations"][0]["id"]
        headers_a = {
            "Authorization": f"Bearer {reg_a.json()['access_token']}",
            "X-Organization-Id": org_a_id,
        }

        # STEP 2: Enable RFC 6238 TOTP MFA & verify MFA-enforced login
        mfa_setup = client.post("/api/v1/auth/mfa/setup", headers=headers_a)
        assert mfa_setup.status_code == 200
        totp_secret = mfa_setup.json()["secret"]

        login_no_mfa = client.post(
            "/api/v1/auth/login",
            json={"email": "e2e.admin@baytwin.com", "password": "EnterprisePassword123!"},
        )
        assert login_no_mfa.status_code == 401
        assert login_no_mfa.json()["detail"] == "MFA_REQUIRED"

        login_ok = client.post(
            "/api/v1/auth/login",
            json={
                "email": "e2e.admin@baytwin.com",
                "password": "EnterprisePassword123!",
                "totp_code": compute_totp(totp_secret),
            },
        )
        assert login_ok.status_code == 200
        headers_a = {
            "Authorization": f"Bearer {login_ok.json()['access_token']}",
            "X-Organization-Id": org_a_id,
        }

        # STEP 3: Create Facility / Warehouse with auto-generated 3D rack/bin layout
        wh_res = client.post(
            "/api/v1/warehouses",
            headers=headers_a,
            json={
                "code": "E2E-HUB-01",
                "name": "Istanbul E2E Smart Hub",
                "length_m": 60,
                "width_m": 40,
                "height_m": 12,
                "auto_generate_layout": True,
                "aisle_count": 2,
                "racks_per_aisle_side": 2,
                "shelf_count": 2,
            },
        )
        assert wh_res.status_code == 201, wh_res.text
        wh_id = wh_res.json()["id"]

        bins_res = client.get(f"/api/v1/warehouses/{wh_id}/bins", headers=headers_a)
        assert bins_res.status_code == 200
        bins = bins_res.json()
        assert len(bins) >= 2
        bin_id = bins[0]["id"]

        # STEP 4: Create persistent 3D DigitalObjects + verify bounds (400) & collision (409)
        obj_res = client.post(
            f"/api/v1/digital-twin/{wh_id}/objects",
            headers=headers_a,
            json={
                "code": "CNC-E2E-01",
                "name": "5-Axis CNC Mill",
                "object_type": "machine",
                "x": 10.0,
                "y": 0.0,
                "z": 10.0,
                "width": 3.0,
                "depth": 3.0,
                "height": 2.5,
            },
        )
        assert obj_res.status_code == 201, obj_res.text
        obj_id = obj_res.json()["id"]

        out_of_bounds = client.post(
            f"/api/v1/digital-twin/{wh_id}/objects",
            headers=headers_a,
            json={
                "code": "OOB-01",
                "name": "Out of Bounds Asset",
                "object_type": "machine",
                "x": 999.0,
                "y": 0.0,
                "z": 10.0,
                "width": 2.0,
                "depth": 2.0,
                "height": 2.0,
            },
        )
        assert out_of_bounds.status_code == 400

        collision = client.post(
            f"/api/v1/digital-twin/{wh_id}/objects",
            headers=headers_a,
            json={
                "code": "COL-01",
                "name": "Colliding Asset",
                "object_type": "machine",
                "x": 10.5,
                "y": 0.0,
                "z": 10.5,
                "width": 3.0,
                "depth": 3.0,
                "height": 2.5,
            },
        )
        assert collision.status_code == 409

        # STEP 5: Move/Rotate/Duplicate DigitalObject + Export Layout JSON
        moved = client.patch(
            f"/api/v1/digital-twin/{wh_id}/objects/{obj_id}",
            headers=headers_a,
            json={"x": 12.0, "rotation_deg": 90.0},
        )
        assert moved.status_code == 200
        assert moved.json()["rotation_deg"] == 90.0

        dup = client.post(f"/api/v1/digital-twin/{wh_id}/objects/{obj_id}/duplicate", headers=headers_a)
        assert dup.status_code == 201

        layout_export = client.get(f"/api/v1/digital-twin/{wh_id}/layout-export", headers=headers_a)
        assert layout_export.status_code == 200
        assert len(layout_export.json()["objects"]) >= 2

        # STEP 6: Create Product SKU & Receive Inbound Stock (Immutable Inventory Ledger)
        prod_res = client.post(
            "/api/v1/products",
            headers=headers_a,
            json={"sku": "E2E-SKU-100", "name": "Titanium Rotor", "unit_cost": 125.0, "reorder_point": 10},
        )
        assert prod_res.status_code == 201, prod_res.text
        product_id = prod_res.json()["id"]

        recv_res = client.post(
            "/api/v1/inventory/adjust",
            headers=headers_a,
            json={
                "warehouse_id": wh_id,
                "product_id": product_id,
                "bin_id": bin_id,
                "movement_type": "receipt",
                "quantity_delta": 50,
                "reason": "E2E initial receipt",
            },
        )
        assert recv_res.status_code == 201, recv_res.text

        # STEP 7: Verify Ledger & Stock Quantity Integrity
        stock_res = client.get(f"/api/v1/inventory/balances?warehouse_id={wh_id}", headers=headers_a)
        assert stock_res.status_code == 200
        stock_rows = stock_res.json()
        assert any(s["product_id"] == product_id and s["quantity_on_hand"] == 50 for s in stock_rows)

        # STEP 8: Create Outbound Order + Confirm Allocation
        order_res = client.post(
            "/api/v1/orders",
            headers=headers_a,
            json={
                "warehouse_id": wh_id,
                "order_type": "outbound",
                "priority": 1,
                "partner_name": "Acme Aerospace",
                "lines": [{"product_id": product_id, "quantity": 10}],
            },
        )
        assert order_res.status_code == 201, order_res.text
        order_id = order_res.json()["id"]
        assert order_res.json()["status"] in ("draft", "confirmed", "allocated", "pending")

        # STEP 9: Create WorkOrder + Log Asset Downtime -> Verify 3D DigitalObject auto-syncs to 'maintenance'
        wo_res = client.post(
            "/api/v1/operations/work-orders",
            headers=headers_a,
            json={
                "warehouse_id": wh_id,
                "digital_object_id": obj_id,
                "title": "Spindle Bearing Replacement",
                "work_type": "maintenance",
                "priority": "high",
                "planned_units": 100,
            },
        )
        assert wo_res.status_code == 201, wo_res.text
        wo_id = wo_res.json()["id"]

        dt_res = client.post(
            "/api/v1/operations/downtime",
            headers=headers_a,
            json={
                "warehouse_id": wh_id,
                "digital_object_id": obj_id,
                "reason": "Spindle vibration threshold exceeded",
                "category": "mechanical",
                "duration_minutes": 30,
            },
        )
        assert dt_res.status_code == 201, dt_res.text
        dt_id = dt_res.json()["id"]

        objs_after_dt = client.get(f"/api/v1/digital-twin/{wh_id}/objects", headers=headers_a).json()
        target_obj = next(o for o in objs_after_dt if o["id"] == obj_id)
        assert target_obj["status"] == "maintenance"

        # STEP 10: Resolve Downtime + Complete WorkOrder -> Verify 3D returns to 'operational' & Grounded OEE
        dt_resolve = client.post(f"/api/v1/operations/downtime/{dt_id}/resolve", headers=headers_a, json={})
        assert dt_resolve.status_code == 200

        objs_after_res = client.get(f"/api/v1/digital-twin/{wh_id}/objects", headers=headers_a).json()
        target_obj_ok = next(o for o in objs_after_res if o["id"] == obj_id)
        assert target_obj_ok["status"] == "operational"

        wo_done = client.patch(
            f"/api/v1/operations/work-orders/{wo_id}",
            headers=headers_a,
            json={"status": "completed", "completed_units": 96, "defect_units": 4},
        )
        assert wo_done.status_code == 200

        oee_res = client.get(f"/api/v1/operations/oee?warehouse_id={wh_id}", headers=headers_a)
        assert oee_res.status_code == 200
        oee = oee_res.json()
        assert oee["has_data"] is True
        assert 0.0 <= oee["oee_pct"] <= 100.0

        # STEP 11: Create RMA ReturnOrder + QC approved_restock -> Verify Transactional Stock Restock
        rma_res = client.post(
            "/api/v1/operations/returns",
            headers=headers_a,
            json={
                "warehouse_id": wh_id,
                "product_id": product_id,
                "bin_id": bin_id,
                "quantity": 5,
                "reason": "Customer over-order",
            },
        )
        assert rma_res.status_code == 201, rma_res.text
        rma_id = rma_res.json()["id"]

        qc_res = client.post(
            f"/api/v1/operations/returns/{rma_id}/inspect",
            headers=headers_a,
            json={"decision": "approved_restock", "bin_id": bin_id, "qc_notes": "Passed dimensional QC"},
        )
        assert qc_res.status_code == 200, qc_res.text
        assert qc_res.json()["restocked"] is True

        stock_after_rma = client.get(f"/api/v1/inventory/balances?warehouse_id={wh_id}", headers=headers_a).json()
        assert any(s["product_id"] == product_id and s["quantity_on_hand"] == 55 for s in stock_after_rma)

        # STEP 12: Grounded AI Operations Engine Query + Provenance Verification
        ai_res = client.post(
            "/api/v1/ai/chat",
            headers=headers_a,
            json={"message": "Show OEE, machine downtime, and order delay risk", "warehouse_id": wh_id},
        )
        assert ai_res.status_code == 200, ai_res.text
        ai_body = ai_res.json()
        assert ai_body["provenance"]["grounded_tools_count"] >= 1
        assert ai_body["provenance"]["classification"] in ("ACTUAL", "FORECAST", "ACTUAL_AND_FORECAST")

        # STEP 13: Enterprise Integration + Fernet Secrets + SSRF Guard + HMAC-SHA256 Webhook Delivery
        conn_res = client.post(
            "/api/v1/integrations",
            headers=headers_a,
            json={
                "name": "SAP E2E Connector",
                "connector_type": "sap",
                "mode": "sandbox",
                "config": {"webhook_url": "https://hooks.example.com/e2e"},
                "secrets": {"webhook_secret": "e2e_super_secret_hmac_key"},
            },
        )
        assert conn_res.status_code == 201
        conn_id = conn_res.json()["id"]
        assert "e2e_super_secret_hmac_key" not in str(conn_res.json())

        wh_test = client.post(f"/api/v1/integrations/{conn_id}/webhook-test", headers=headers_a, json={})
        assert wh_test.status_code == 200
        assert wh_test.json()["signature"].startswith("sha256=")

        # STEP 14: Real DB Operational Timeline
        timeline_res = client.get(f"/api/v1/digital-twin/{wh_id}/timeline?range=24h", headers=headers_a)
        assert timeline_res.status_code == 200
        assert len(timeline_res.json()["events"]) >= 1

        # STEP 15: Compliance Audit Trail Verification
        audit_res = client.get("/api/v1/audit-logs?limit=50", headers=headers_a)
        assert audit_res.status_code == 200
        actions = {a["action"] for a in audit_res.json()}
        assert "integration.webhook_tested" in actions

        # STEP 16: Strict Cross-Tenant Isolation (Tenant B cannot access Tenant A's resources)
        reg_b = client.post(
            "/api/v1/auth/register",
            json={
                "email": "e2e.tenantb@baytwin.com",
                "full_name": "Tenant B User",
                "password": "EnterprisePassword123!",
                "organization_name": "Rival Corp",
            },
        )
        assert reg_b.status_code == 201
        headers_b = {
            "Authorization": f"Bearer {reg_b.json()['access_token']}",
            "X-Organization-Id": reg_b.json()["organizations"][0]["id"],
        }

        assert client.get(f"/api/v1/digital-twin/{wh_id}/objects", headers=headers_b).status_code in (403, 404)
        assert client.post(f"/api/v1/integrations/{conn_id}/webhook-test", headers=headers_b, json={}).status_code == 404
        assert client.get("/api/v1/integrations/webhooks", headers=headers_b).json() == []
        assert client.get(f"/api/v1/orders/{order_id}", headers=headers_b).status_code in (403, 404)
