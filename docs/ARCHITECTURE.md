# System Architecture

WAREHOUSE TWIN AI follows a **modular monolith** architecture with strict domain boundaries inside `backend/app/modules/` and a Next.js App Router frontend.

```mermaid
flowchart LR
    UI["Next.js 14 Frontend + 3D R3F Twin"] -->|"REST /api/v1 + WS /ws/live"| NGX["Nginx Reverse Proxy"]
    NGX --> API["FastAPI Modular Monolith"]
    API --> AUTH["Auth & RBAC / Tenants"]
    API --> WH["Warehouses & Locations"]
    API --> INV["Inventory & Immutable Ledger"]
    API --> ORD["Orders & Pick/Pack"]
    API --> TWIN["3D Digital Twin Engine"]
    API --> ERP["ERP Integration Hub"]
    API --> AI["AI Assistant + OR-Tools"]
    API --> SIM["Simulation Engine"]
    API --> IOT["IoT Gateway & Alerts"]
    API --> BILL["Billing & Quotas"]
    API --> DB[("PostgreSQL + PostGIS / SQLite")]
    API --> REDIS[("Redis + Celery")]
    API --> S3[("MinIO / S3")]
```

## Design Principles

1. **Backend-Only Business Logic**: All inventory math, stock reservations, route optimization, ERP sync reconciliation, and RBAC checks execute on the backend.
2. **Server-Side Tenant Isolation**: Every tenant-scoped request resolves `TenantContext` via authenticated user + active `Membership` lookup in `app/core/deps.py`.
3. **Immutable Movement Ledger**: `InventoryMovement` blocks ORM-level updates and deletes; every stock change records `quantity_delta`, `balance_after`, and optional `idempotency_key`.
4. **Real-Time Events**: `app/ws/manager.py` maintains tenant-isolated WebSocket connections at `/ws/live` for live inventory and IoT telemetry updates.
5. **No Silent Mock Data**: Demo data exists solely inside an explicitly flagged (`is_demo=True`) workspace seeded via `POST /api/v1/demo/seed`. ERP sandbox connections are explicitly labeled `mode="sandbox"`.
