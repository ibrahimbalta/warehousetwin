# WAREHOUSE TWIN AI

> **"See Your Warehouse. Predict Everything. Optimize Every Move."**

Enterprise AI-powered Warehouse Digital Twin and Intelligence Platform built as a multi-tenant modular monolith SaaS.

## Core Capabilities

- **Interactive 3D Digital Twin** (Three.js + React Three Fiber): Warehouse geometry generated from real dimensions, instanced racks with capacity color-coding (Green/Yellow/Red/Gray/Blue), SKU search highlighting, zone overlays, forklift telemetry markers, and rack inventory inspector.
- **Multi-Tenant SaaS & RBAC**: Server-side tenant context derivation (never trusts client-supplied tenant IDs), 8 roles, 26 granular permissions, JWT + refresh token rotation, account lockout, and audit trail with secret redaction.
- **Immutable Inventory Ledger**: Atomic balance updates, idempotent adjustments/receipts, negative-stock prevention, stock transfers, CSV/Excel import with row-level validation reports.
- **Orders & Fulfilment**: Inbound/outbound orders, stock allocation/reservation, pick & pack, shipping, and OR-Tools aisle-aware picking route optimization.
- **ERP Integration Hub**: Connector pattern supporting SAP (S/4HANA, Cloud, EWM), Odoo (External JSON-2 API), Microsoft Dynamics 365, Oracle Fusion SCM, Generic REST/Webhooks, and CSV batch. Sandbox mode is explicitly labeled when live credentials are not provided.
- **AI Warehouse Assistant**: Tool-grounded assistant querying verified backend services (low stock, utilization, overloaded zones, slow-moving SKUs, demand forecasting, anomaly detection, route optimization) with optional OpenAI summarization.
- **Simulation Engine**: Non-destructive what-if scenarios (rack expansion, aisle width, order volume multiplier, ABC/zone-balanced storage strategy) comparing baseline vs simulated metrics.
- **IoT & Telemetry Gateway**: Device registration with hashed API keys, HTTP/MQTT telemetry ingestion, threshold alert rules, and tenant-scoped WebSocket broadcasts.
- **Analytics, Reporting & Billing**: Real-time KPI dashboard, Recharts visualizations, CSV/PDF exports, 4 subscription tiers with usage enforcement.

## Tech Stack

| Layer | Technologies |
| --- | --- |
| Frontend | Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, Radix UI, TanStack Query, Zustand, Recharts, Three.js / React Three Fiber |
| Backend | Python 3.12, FastAPI, SQLAlchemy 2, Alembic, Pydantic v2, Google OR-Tools, scikit-learn, ReportLab, OpenAI SDK |
| Data & Infra | PostgreSQL 16 + PostGIS (SQLite for local dev), Redis 7, Celery, MinIO, Nginx, Docker Compose, GitHub Actions |

## Local Quickstart

### 1. Backend
> **Note (Windows / local environment):** Python virtual environment is configured at `D:\WarehouseTwinAI-env\venv`.

```powershell
cd backend
D:\WarehouseTwinAI-env\venv\Scripts\python.exe -m alembic upgrade head
D:\WarehouseTwinAI-env\venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8000
```

API docs: http://localhost:8000/docs

### 2. Seed Explicitly Labeled Demo Workspace (Optional)

```powershell
Invoke-RestMethod -Method Post http://localhost:8000/api/v1/demo/seed
```

Demo credentials:
- **Email:** `demo@warehousetwin.ai`
- **Password:** `DemoPassword123!`

### 3. Frontend

```powershell
cd frontend
pnpm install
pnpm dev
```

Open http://localhost:3000 and sign in (or register a new organization).

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [API Documentation](docs/API_DOCUMENTATION.md)
- [ERP Integrations](docs/INTEGRATIONS.md)
- [Security](docs/SECURITY.md)
- [Security Audit & Pentest Report](docs/SECURITY_AUDIT_REPORT.md)
- [Production Readiness, Load & DR Report](docs/PRODUCTION_READINESS_REPORT.md)
- [Advanced AI Intelligence](docs/AI_INTELLIGENCE.md)
- [Next-Gen 3D Digital Twin](docs/DIGITAL_TWIN.md)
- [V2.0 Strategic Reference Architecture](docs/V2_ARCHITECTURE.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Testing](docs/TESTING.md)
