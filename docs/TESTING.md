# Testing Strategy

## Backend Tests (Pytest)

Suite: `backend/tests/test_enterprise.py` (67 integration tests with isolated test database in `backend/tests/conftest.py`).

Covers:
- Health & OpenAPI
- Auth (register, duplicate 409, login, wrong password, refresh rotation, `/me`, cross-tenant 403)
- Tenants, roles & team management
- Warehouses, auto-layout generation, bins, safe delete confirmation
- Inventory ledger, idempotency, negative-stock prevention, transfers, CSV import & duplicate detection
- Orders lifecycle (create → allocate → pick-pack → ship, inbound)
- 3D Digital Twin scene, capacity color coding, SKU search highlighting
- ERP connectors (catalog, SAP sandbox create/test/sync, idempotent sync)
- OR-Tools picking route optimization
- AI assistant tool dispatch & conversation history
- Simulation engine baseline vs simulated deltas
- Analytics dashboard, CSV & PDF exports
- IoT device registration, alert rules, telemetry ingestion & alert triggering
- Billing plans, subscription usage & plan changes
- Notifications, audit logs & demo workspace seeder

Run backend tests & linter:
```powershell
cd backend
D:\WarehouseTwinAI-env\venv\Scripts\python.exe -m ruff check app tests
D:\WarehouseTwinAI-env\venv\Scripts\python.exe -m pytest tests/test_enterprise.py -v --tb=short
```

## Frontend Tests & Checks

```powershell
cd frontend
pnpm lint
pnpm typecheck
pnpm test
pnpm build
```
