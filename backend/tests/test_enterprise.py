"""Comprehensive backend test suite — covers auth, tenant isolation, inventory ledger,
CSV import, ERP sync, AI tools, OR-Tools routing, IoT ingestion, and billing."""



# ========= HEALTH =========
def test_health(client):
    r = client.get("/health")
    assert r.status_code == 200
    assert r.json()["status"] == "ok"


# ========= AUTH =========
class TestAuth:
    def test_register_duplicate(self, client, auth_tokens):
        r = client.post("/api/v1/auth/register", json={
            "email": "test@warehousetwin.ai",
            "full_name": "Dup User",
            "password": "Password123!",
            "organization_name": "Dup Org",
        })
        assert r.status_code == 409

    def test_login_success(self, client, auth_tokens):
        r = client.post("/api/v1/auth/login", json={
            "email": "test@warehousetwin.ai",
            "password": "StrongPass123!",
        })
        assert r.status_code == 200
        assert "access_token" in r.json()

    def test_login_wrong_password(self, client, auth_tokens):
        r = client.post("/api/v1/auth/login", json={
            "email": "test@warehousetwin.ai",
            "password": "WrongPassword",
        })
        assert r.status_code == 401

    def test_refresh_token(self, client, auth_tokens):
        r = client.post("/api/v1/auth/refresh", json={
            "refresh_token": auth_tokens["refresh"],
        })
        assert r.status_code == 200
        assert "access_token" in r.json()

    def test_me_endpoint(self, client, headers):
        r = client.get("/api/v1/auth/me", headers=headers)
        assert r.status_code == 200
        data = r.json()
        assert data["role"] == "org_owner"
        assert "warehouse:write" in data["permissions"]

    def test_cross_tenant_blocked(self, client, headers):
        r = client.get("/api/v1/auth/me", headers={
            **headers,
            "X-Organization-Id": "nonexistent-org-id",
        })
        assert r.status_code == 403


# ========= TENANT & TEAM =========
class TestTenants:
    def test_get_current_org(self, client, headers):
        r = client.get("/api/v1/organizations/current", headers=headers)
        assert r.status_code == 200
        assert r.json()["name"] == "Test Manufacturing GmbH"

    def test_update_org(self, client, headers):
        r = client.patch("/api/v1/organizations/current", headers=headers, json={
            "default_locale": "de",
        })
        assert r.status_code == 200
        assert r.json()["default_locale"] == "de"

    def test_list_roles(self, client, headers):
        r = client.get("/api/v1/roles", headers=headers)
        assert r.status_code == 200
        roles = [item["role"] for item in r.json()]
        assert "org_owner" in roles
        assert "warehouse_operator" in roles

    def test_add_member(self, client, headers):
        r = client.post("/api/v1/team/members", headers=headers, json={
            "email": "operator@warehousetwin.ai",
            "full_name": "Floor Operator",
            "role": "warehouse_operator",
        })
        assert r.status_code == 201

    def test_list_members(self, client, headers):
        r = client.get("/api/v1/team/members", headers=headers)
        assert r.status_code == 200
        assert len(r.json()) >= 2


# ========= WAREHOUSES =========
class TestWarehouses:
    wh_id = None

    def test_create_warehouse(self, client, headers):
        r = client.post("/api/v1/warehouses", headers=headers, json={
            "code": "TEST-WH1",
            "name": "Test Warehouse Alpha",
            "length_m": 50,
            "width_m": 35,
            "height_m": 10,
            "auto_generate_layout": True,
            "aisle_count": 2,
            "racks_per_aisle_side": 2,
            "shelf_count": 3,
            "aisle_width_m": 3.0,
        })
        assert r.status_code == 201, r.text
        data = r.json()
        TestWarehouses.wh_id = data["id"]
        assert data["layout"]["aisles"] == 2
        assert data["layout"]["racks"] > 0
        assert data["layout"]["bins"] > 0

    def test_list_warehouses(self, client, headers):
        r = client.get("/api/v1/warehouses", headers=headers)
        assert r.status_code == 200
        whs = r.json()
        assert any(w["code"] == "TEST-WH1" for w in whs)

    def test_get_warehouse_detail(self, client, headers):
        r = client.get(f"/api/v1/warehouses/{TestWarehouses.wh_id}", headers=headers)
        assert r.status_code == 200
        data = r.json()
        assert len(data["zones"]) >= 3  # storage + receiving + shipping + safety
        assert len(data["racks"]) > 0

    def test_list_bins(self, client, headers):
        r = client.get(f"/api/v1/warehouses/{TestWarehouses.wh_id}/bins", headers=headers)
        assert r.status_code == 200
        assert len(r.json()) > 0

    def test_delete_warehouse_wrong_code(self, client, headers):
        r = client.delete(f"/api/v1/warehouses/{TestWarehouses.wh_id}?confirm_code=WRONG", headers=headers)
        assert r.status_code == 400


# ========= PRODUCTS & INVENTORY =========
class TestInventory:
    prod_id = None
    bin_id = None

    def test_create_category(self, client, headers):
        r = client.post("/api/v1/categories", headers=headers, json={"name": "Electronics"})
        assert r.status_code == 201

    def test_create_product(self, client, headers):
        r = client.post("/api/v1/products", headers=headers, json={
            "sku": "TST-PRD-001",
            "name": "Test Widget Module",
            "unit": "EA",
            "min_stock": 10,
            "reorder_point": 15,
            "unit_cost": 42.50,
        })
        assert r.status_code == 201
        TestInventory.prod_id = r.json()["id"]

    def test_duplicate_sku_rejected(self, client, headers):
        r = client.post("/api/v1/products", headers=headers, json={
            "sku": "TST-PRD-001",
            "name": "Duplicate",
        })
        assert r.status_code == 409

    def test_stock_receipt(self, client, headers):
        bins_r = client.get(f"/api/v1/warehouses/{TestWarehouses.wh_id}/bins", headers=headers)
        bins = bins_r.json()
        TestInventory.bin_id = bins[0]["id"]

        r = client.post("/api/v1/inventory/adjust", headers=headers, json={
            "warehouse_id": TestWarehouses.wh_id,
            "product_id": TestInventory.prod_id,
            "bin_id": TestInventory.bin_id,
            "movement_type": "receipt",
            "quantity_delta": 50.0,
            "reason": "Test receipt",
            "idempotency_key": "test-receipt-001",
        })
        assert r.status_code == 201
        assert r.json()["balance_after"] == 50.0

    def test_idempotent_receipt(self, client, headers):
        r = client.post("/api/v1/inventory/adjust", headers=headers, json={
            "warehouse_id": TestWarehouses.wh_id,
            "product_id": TestInventory.prod_id,
            "bin_id": TestInventory.bin_id,
            "movement_type": "receipt",
            "quantity_delta": 50.0,
            "idempotency_key": "test-receipt-001",
        })
        assert r.status_code == 201
        assert r.json()["balance_after"] == 50.0  # unchanged (idempotent)

    def test_stock_issue(self, client, headers):
        r = client.post("/api/v1/inventory/adjust", headers=headers, json={
            "warehouse_id": TestWarehouses.wh_id,
            "product_id": TestInventory.prod_id,
            "bin_id": TestInventory.bin_id,
            "movement_type": "issue",
            "quantity_delta": 10.0,
            "reason": "Test issue",
        })
        assert r.status_code == 201
        assert r.json()["balance_after"] == 40.0

    def test_negative_stock_prevented(self, client, headers):
        r = client.post("/api/v1/inventory/adjust", headers=headers, json={
            "warehouse_id": TestWarehouses.wh_id,
            "product_id": TestInventory.prod_id,
            "bin_id": TestInventory.bin_id,
            "movement_type": "issue",
            "quantity_delta": 999.0,
        })
        assert r.status_code == 409

    def test_list_balances(self, client, headers):
        r = client.get("/api/v1/inventory/balances", headers=headers)
        assert r.status_code == 200
        bals = r.json()
        assert any(b["sku"] == "TST-PRD-001" for b in bals)

    def test_list_movements_immutable(self, client, headers):
        r = client.get("/api/v1/inventory/movements", headers=headers)
        assert r.status_code == 200
        mvs = r.json()
        assert len(mvs) >= 2

    def test_csv_import_products(self, client, headers):
        csv_content = "sku,name,unit,min_stock\nCSV-001,CSV Widget,EA,5\nCSV-002,CSV Gadget,BOX,10\n"
        r = client.post(
            "/api/v1/inventory/import",
            headers=headers,
            data={"entity": "products"},
            files={"file": ("products.csv", csv_content, "text/csv")},
        )
        assert r.status_code == 200
        data = r.json()
        assert data["success_count"] == 2
        assert data["failed_count"] == 0

    def test_csv_import_duplicate_detection(self, client, headers):
        csv_content = "sku,name,unit\nCSV-001,CSV Widget Dup,EA\n"
        r = client.post(
            "/api/v1/inventory/import",
            headers=headers,
            data={"entity": "products"},
            files={"file": ("dup.csv", csv_content, "text/csv")},
        )
        assert r.status_code == 200
        assert r.json()["duplicate_count"] == 1

    def test_stock_transfer(self, client, headers):
        # Create second product in another bin for transfer
        bins_r = client.get(f"/api/v1/warehouses/{TestWarehouses.wh_id}/bins", headers=headers)
        second_bin = bins_r.json()[1]["id"]

        r = client.post("/api/v1/inventory/transfer", headers=headers, json={
            "product_id": TestInventory.prod_id,
            "from_warehouse_id": TestWarehouses.wh_id,
            "from_bin_id": TestInventory.bin_id,
            "to_warehouse_id": TestWarehouses.wh_id,
            "to_bin_id": second_bin,
            "quantity": 5.0,
            "reason": "Test transfer",
        })
        assert r.status_code == 201
        assert r.json()["from_balance"] == 35.0
        assert r.json()["to_balance"] == 5.0


# ========= ORDERS =========
class TestOrders:
    order_id = None

    def test_create_outbound_order(self, client, headers):
        r = client.post("/api/v1/orders", headers=headers, json={
            "order_type": "outbound",
            "warehouse_id": TestWarehouses.wh_id,
            "partner_name": "Acme Corp",
            "lines": [{"product_id": TestInventory.prod_id, "quantity": 3.0}],
        })
        assert r.status_code == 201
        TestOrders.order_id = r.json()["id"]

    def test_allocate_order(self, client, headers):
        r = client.post(f"/api/v1/orders/{TestOrders.order_id}/allocate", headers=headers)
        assert r.status_code == 200
        assert r.json()["status"] == "allocated"

    def test_pick_pack_order(self, client, headers):
        r = client.post(f"/api/v1/orders/{TestOrders.order_id}/pick-pack", headers=headers)
        assert r.status_code == 200
        assert r.json()["status"] == "packed"

    def test_ship_order(self, client, headers):
        r = client.post(f"/api/v1/orders/{TestOrders.order_id}/ship", headers=headers, json={
            "carrier": "DHL Express",
        })
        assert r.status_code == 200
        assert r.json()["status"] == "shipped"

    def test_list_orders(self, client, headers):
        r = client.get("/api/v1/orders", headers=headers)
        assert r.status_code == 200
        assert len(r.json()) >= 1

    def test_create_inbound_order(self, client, headers):
        r = client.post("/api/v1/orders", headers=headers, json={
            "order_type": "inbound",
            "warehouse_id": TestWarehouses.wh_id,
            "partner_name": "Supplier Inc",
            "lines": [{"product_id": TestInventory.prod_id, "quantity": 20.0}],
        })
        assert r.status_code == 201


# ========= DIGITAL TWIN =========
class TestDigitalTwin:
    def test_get_twin_scene(self, client, headers):
        r = client.get(f"/api/v1/digital-twin/{TestWarehouses.wh_id}", headers=headers)
        assert r.status_code == 200
        data = r.json()
        assert data["warehouse"]["code"] == "TEST-WH1"
        assert len(data["racks"]) > 0
        assert len(data["bins"]) > 0
        assert len(data["zones"]) >= 3

    def test_twin_sku_search(self, client, headers):
        r = client.get(f"/api/v1/digital-twin/{TestWarehouses.wh_id}?sku_query=TST-PRD", headers=headers)
        assert r.status_code == 200
        data = r.json()
        assert len(data["matched_bin_ids"]) > 0
        highlighted = [b for b in data["bins"] if b["highlighted"]]
        assert len(highlighted) > 0
        assert highlighted[0]["color"] == "#3b82f6"

    def test_twin_capacity_colors(self, client, headers):
        r = client.get(f"/api/v1/digital-twin/{TestWarehouses.wh_id}", headers=headers)
        statuses = {b["status"] for b in r.json()["bins"]}
        assert "empty" in statuses or "normal" in statuses


# ========= ERP INTEGRATION HUB =========
class TestIntegrations:
    conn_id = None

    def test_connector_catalog(self, client, headers):
        r = client.get("/api/v1/integrations/catalog", headers=headers)
        assert r.status_code == 200
        types = [c["type"] for c in r.json()]
        assert "sap" in types
        assert "odoo" in types
        assert "dynamics" in types

    def test_create_sap_sandbox(self, client, headers):
        r = client.post("/api/v1/integrations", headers=headers, json={
            "name": "SAP Test Sandbox",
            "connector_type": "sap",
            "variant": "s4hana_cloud",
            "mode": "sandbox",
            "target_warehouse_id": TestWarehouses.wh_id,
        })
        assert r.status_code == 201
        TestIntegrations.conn_id = r.json()["id"]
        assert r.json()["mode"] == "sandbox"

    def test_test_connection(self, client, headers):
        r = client.post(f"/api/v1/integrations/{TestIntegrations.conn_id}/test", headers=headers)
        assert r.status_code == 200
        assert r.json()["ok"] is True
        assert r.json()["simulated"] is True

    def test_sync_sandbox(self, client, headers):
        r = client.post(f"/api/v1/integrations/{TestIntegrations.conn_id}/sync", headers=headers, json={
            "sync_type": "full",
            "idempotency_key": "test-sync-001",
        })
        assert r.status_code == 200
        data = r.json()
        assert data["status"] in ("completed", "completed_with_conflicts")
        assert data["records_processed"] > 0
        assert data["summary"]["simulated"] is True

    def test_idempotent_sync(self, client, headers):
        r = client.post(f"/api/v1/integrations/{TestIntegrations.conn_id}/sync", headers=headers, json={
            "sync_type": "full",
            "idempotency_key": "test-sync-001",
        })
        assert r.status_code == 200  # returns existing job

    def test_list_sync_jobs(self, client, headers):
        r = client.get(f"/api/v1/integrations/{TestIntegrations.conn_id}/jobs", headers=headers)
        assert r.status_code == 200
        assert len(r.json()) >= 1


# ========= ROUTE OPTIMIZATION =========
class TestRouting:
    def test_optimize_route(self, client, headers):
        r = client.post("/api/v1/routing/optimize", headers=headers, json={
            "warehouse_id": TestWarehouses.wh_id,
        })
        assert r.status_code == 200
        data = r.json()
        assert data["algorithm"] == "ortools-gls-aisle"
        assert data["total_distance_m"] >= 0


# ========= AI ASSISTANT =========
class TestAI:
    def test_chat_low_stock(self, client, headers):
        r = client.post("/api/v1/ai/chat", headers=headers, json={
            "message": "Which products are below minimum stock?",
        })
        assert r.status_code == 200
        data = r.json()
        assert data["role"] == "assistant"
        assert len(data["tool_calls"]) > 0
        assert data["data_timestamp"] is not None

    def test_chat_utilization(self, client, headers):
        r = client.post("/api/v1/ai/chat", headers=headers, json={
            "message": "Which warehouse has the highest utilization?",
        })
        assert r.status_code == 200
        assert "utilization" in r.json()["content"].lower() or "warehouse" in r.json()["content"].lower()

    def test_chat_route(self, client, headers):
        r = client.post("/api/v1/ai/chat", headers=headers, json={
            "message": "What is the shortest picking route?",
        })
        assert r.status_code == 200

    def test_list_conversations(self, client, headers):
        r = client.get("/api/v1/ai/conversations", headers=headers)
        assert r.status_code == 200
        assert len(r.json()) >= 1


# ========= SIMULATION =========
class TestSimulation:
    def test_run_simulation(self, client, headers):
        r = client.post("/api/v1/simulations", headers=headers, json={
            "warehouse_id": TestWarehouses.wh_id,
            "name": "Test Expansion Scenario",
            "added_racks": 4,
            "aisle_width_m": 4.0,
            "order_volume_multiplier": 1.5,
            "storage_strategy": "abc_velocity",
        })
        assert r.status_code == 201
        data = r.json()
        assert data["is_simulated"] is True
        assert "SIMULATED" in data["label"]
        assert data["deltas"]["capacity_delta_units"] > 0

    def test_list_simulations(self, client, headers):
        r = client.get("/api/v1/simulations", headers=headers)
        assert r.status_code == 200
        assert len(r.json()) >= 1


# ========= ANALYTICS =========
class TestAnalytics:
    def test_dashboard(self, client, headers):
        r = client.get("/api/v1/analytics/dashboard", headers=headers)
        assert r.status_code == 200
        data = r.json()
        assert "kpis" in data
        assert data["kpis"]["total_products"] > 0
        assert data["kpis"]["total_inventory_units"] > 0
        assert "warehouse_utilization" in data

    def test_export_csv(self, client, headers):
        r = client.get("/api/v1/analytics/export/csv", headers=headers)
        assert r.status_code == 200
        assert "text/csv" in r.headers.get("content-type", "")

    def test_export_pdf(self, client, headers):
        r = client.get("/api/v1/analytics/export/pdf", headers=headers)
        assert r.status_code == 200
        assert "application/pdf" in r.headers.get("content-type", "")


# ========= IoT =========
class TestIoT:
    device_key = None
    device_id = None

    def test_register_device(self, client, headers):
        r = client.post("/api/v1/iot/devices", headers=headers, json={
            "device_uid": "TEMP-TST-01",
            "name": "Test Cold Sensor",
            "device_type": "temperature",
            "warehouse_id": TestWarehouses.wh_id,
        })
        assert r.status_code == 201
        TestIoT.device_key = r.json()["device_api_key"]
        TestIoT.device_id = r.json()["id"]

    def test_create_alert_rule(self, client, headers):
        r = client.post("/api/v1/iot/rules", headers=headers, json={
            "name": "Test High Temp Alert",
            "device_type": "temperature",
            "metric": "temperature_c",
            "operator": ">",
            "threshold": 8.0,
            "severity": "critical",
        })
        assert r.status_code == 201

    def test_ingest_telemetry_normal(self, client):
        r = client.post("/api/v1/iot/ingest", headers={
            "X-Device-Key": TestIoT.device_key,
        }, json={
            "metric": "temperature_c",
            "value": 4.5,
        })
        assert r.status_code == 201
        assert r.json()["status"] == "online"
        assert len(r.json()["alerts_triggered"]) == 0

    def test_ingest_telemetry_trigger_alert(self, client):
        r = client.post("/api/v1/iot/ingest", headers={
            "X-Device-Key": TestIoT.device_key,
        }, json={
            "metric": "temperature_c",
            "value": 12.5,
        })
        assert r.status_code == 201
        assert len(r.json()["alerts_triggered"]) >= 1

    def test_list_devices(self, client, headers):
        r = client.get("/api/v1/iot/devices", headers=headers)
        assert r.status_code == 200
        devices = r.json()
        assert any(d["device_uid"] == "TEMP-TST-01" for d in devices)
        online = [d for d in devices if d["device_uid"] == "TEMP-TST-01"][0]
        assert online["status"] == "online"
        assert online["telemetry_connected"] is True


# ========= BILLING =========
class TestBilling:
    def test_list_plans(self, client):
        r = client.get("/api/v1/billing/plans")
        assert r.status_code == 200
        plans = r.json()
        assert len(plans) == 4
        codes = [p["code"] for p in plans]
        assert "enterprise" in codes

    def test_get_subscription(self, client, headers):
        r = client.get("/api/v1/billing/subscription", headers=headers)
        assert r.status_code == 200
        sub = r.json()
        assert sub["status"] in ("trialing", "active")
        assert sub["usage"]["warehouses"] >= 1

    def test_change_plan(self, client, headers):
        r = client.post("/api/v1/billing/subscription/change", headers=headers, json={
            "plan_code": "business",
            "billing_cycle": "annual",
        })
        assert r.status_code == 200
        assert r.json()["plan_code"] == "business"


# ========= NOTIFICATIONS =========
class TestNotifications:
    def test_list_notifications(self, client, headers):
        r = client.get("/api/v1/notifications", headers=headers)
        assert r.status_code == 200


# ========= AUDIT LOGS =========
class TestAudit:
    def test_list_audit_logs(self, client, headers):
        r = client.get("/api/v1/audit-logs", headers=headers)
        assert r.status_code == 200
        logs = r.json()
        assert len(logs) > 0
        actions = [entry["action"] for entry in logs]
        assert "auth.register" in actions


# ========= DEMO SEEDER =========
class TestDemoSeed:
    def test_seed_demo_workspace(self, client):
        r = client.post("/api/v1/demo/seed")
        assert r.status_code == 200
        data = r.json()
        assert data["seeded"] is True
        assert data["label"] == "DEMO WORKSPACE"

    def test_demo_login(self, client):
        r = client.post("/api/v1/auth/login", json={
            "email": "demo@warehousetwin.ai",
            "password": "DemoPassword123!",
        })
        assert r.status_code == 200
        orgs = r.json()["organizations"]
        demo_orgs = [o for o in orgs if o["is_demo"]]
        assert len(demo_orgs) >= 1

    def test_demo_twin_data(self, client):
        login = client.post("/api/v1/auth/login", json={
            "email": "demo@warehousetwin.ai",
            "password": "DemoPassword123!",
        })
        data = login.json()
        demo_org = [o for o in data["organizations"] if o["is_demo"]][0]
        demo_headers = {
            "Authorization": f"Bearer {data['access_token']}",
            "X-Organization-Id": demo_org["id"],
        }

        whs = client.get("/api/v1/warehouses", headers=demo_headers)
        assert whs.status_code == 200
        warehouses = whs.json()
        assert len(warehouses) >= 2

        wh_id = warehouses[0]["id"]
        twin = client.get(f"/api/v1/digital-twin/{wh_id}", headers=demo_headers)
        assert twin.status_code == 200
        twin_data = twin.json()
        assert len(twin_data["racks"]) > 0
        stocked_bins = [b for b in twin_data["bins"] if b["on_hand"] > 0]
        assert len(stocked_bins) > 0
