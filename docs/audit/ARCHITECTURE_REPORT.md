# BAYTWIN — ARCHITECTURE REPORT (PHASE 1)

**Status:** Read-Only Architectural Baseline Audit  
**Repository:** `https://github.com/ibrahimbalta/warehousetwin`

---

## 1. Current System Topology

```
[Browser / Mobile RF Terminal]
        │ HTTPS (Static Next.js 14 Export on Firebase Hosting: warehouse-a92fa.web.app)
        ▼
[FastAPI Modular Monolith — Render: baytwin-api.onrender.com]
   ├── REST API (/api/v1/* — 113 endpoints across 18 modules)
   ├── WebSocket (/ws/live — JWT + Org Membership validated)
   ├── Rate Limiter + Security Headers Middleware (in-memory sliding window)
   └── SQLAlchemy 2.x ORM (43 tables)
        │
        ▼
[Managed PostgreSQL — Render: baytwin-db]  (SQLite WAL for local dev)
```

## 2. Backend Module Inventory (18 Modules)
`ai_assistant`, `ai_intelligence`, `analytics`, `auth`, `billing`, `demo`, `digital_twin`, `fleet_sim`, `integrations`, `inventory`, `iot`, `notifications`, `orders`, `sectors`, `simulation`, `tenants`, `warehouses`, `wms_v2`.

## 3. Database Schema & Persistence Audit (43 Tables)
- **Core Tenancy & Auth (6):** `organizations`, `users`, `memberships`, `refresh_tokens`, `audit_logs`, `notifications`.
- **Spatial & Warehouse (7):** `warehouses`, `zones`, `aisles`, `racks`, `shelves`, `bins`, `layout_drafts`.
- **Inventory & WMS V2.0 (11):** `product_categories`, `products`, `batches`, `serial_numbers`, `inventory_balances`, `inventory_movements`, `import_jobs`, `cycle_count_sessions`, `cycle_count_lines`, `in_transit_transfers`, `approval_requests`.
- **Orders & Fulfillment (5):** `orders`, `order_lines`, `pick_lists`, `shipments`, `receipts`.
- **Integrations & IoT (9):** `integration_connections`, `sync_jobs`, `external_record_links`, `sync_conflicts`, `webhook_events`, `devices`, `telemetry_readings`, `alert_rules`, `alert_events`.
- **AI, Simulation & Billing (5):** `ai_conversations`, `ai_messages`, `simulation_scenarios`, `subscriptions`, `billing_invoices`.

## 4. Architectural Findings & Gaps

| Area | Classification | Evidence / Gap |
|---|---|---|
| **Modular Monolith Separation** | `COMPLETE` | Clean domain isolation in `backend/app/modules/*`; shared tenant context in `app/core/deps.py`. |
| **Schema Migrations (Alembic)** | `PARTIAL` | Only 1 initial revision (`4114bef1d1aa_initial_enterprise_schema.py`) exists. V2.0 tables rely on `Base.metadata.create_all(bind=engine)` in `main.py` lifespan. Production deployments need strict Alembic revision chains + rollback scripts. |
| **Rate Limiting & WebSocket Scaling** | `PARTIAL` | `_rate_buckets` in `main.py` and `ws_manager` in `app/ws/manager.py` are process-local in-memory structures. With `WORKERS > 1` or horizontal autoscaling, Redis-backed rate limiting and Redis Pub/Sub for WebSocket fan-out are required. |
| **Background Task Execution** | `PARTIAL` | `celery` and `redis` are in `requirements.txt` and `infra/docker-compose.yml`, but live Render deployment runs without a dedicated Celery worker (syncs/imports run synchronously in request handlers). |
| **Universal Spatial Object Model** | `MISSING` | Spatial entities are hardcoded to warehouse hierarchy (`Zone → Aisle → Rack → Shelf → Bin`). No generic `DigitalObject` or `FacilityAsset` table exists for non-warehouse industries (machines, service lifts, retail shelves, cold rooms). |
| **Static Export vs SSR** | `COMPLETE` | All 26 frontend pages compile to static HTML/JS (`NEXT_STATIC_EXPORT=1`) for Firebase Hosting while supporting Docker standalone (`NEXT_STANDALONE=1`). |
