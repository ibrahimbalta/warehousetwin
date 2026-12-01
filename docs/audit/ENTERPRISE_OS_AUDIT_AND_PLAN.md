# BAYTWIN – Enterprise Warehouse Operating System
## Phase 1 Technical Audit & Prioritized Implementation Plan

**Audit Date:** 2026-12-02  
**Audited Repository:** `warehousetwin` (FastAPI + SQLAlchemy + PostgreSQL/SQLite backend; Next.js 14 + React Three Fiber + Three.js + React Query frontend)  
**Product Positioning:** BayTwin — Intelligent Warehouse Operating System (*"Your Entire Warehouse. One Intelligent Platform."*)

---

## 1. Module-by-Module Classification Matrix

Every module below was inspected directly in source code (`backend/app/modules/*`, `frontend/src/app/(dashboard)/*`, `backend/tests/*`).

| # | Domain / Capability | Classification | Verified Implementation Evidence | Remaining Gaps / Notes |
|---|---|---|---|---|
| 1 | **Frontend Architecture & Routing** | **REAL** | Next.js 14 App Router, 30 static routes (`frontend/src/app/`), Simple (SMB) / Enterprise (Pro) sidebar switcher, TR/EN/DE/ES/FR landing + TR/EN dashboard. | Mobile responsiveness on dense tables can be further tightened. |
| 2 | **Backend Architecture & API Structure** | **REAL** | FastAPI modular monolith (`backend/app/modules/*`), OpenAPI `/api/v1`, `X-Request-Id`, `X-Process-Time-Ms`, `/health`, `/ready` DB probe. | — |
| 3 | **Database Schema & Multi-Tenancy** | **REAL** | `TenantMixin` (`organization_id`) across all operational tables, Alembic single linear head, row-level tenant scoping in `app/core/deps.py`, PostgreSQL 16 CI job. | — |
| 4 | **Authentication & RBAC** | **REAL** | JWT access + rotating refresh tokens, single-flight silent refresh on 401 (`frontend/src/lib/api.ts`), `Cache-Control: no-store` on `/auth/*`, granular `require("permission")` guards. | — |
| 5 | **Product Management (Phase 2.1)** | **PARTIAL → REAL (in this sprint)** | SKU, categories, descriptions, barcodes, `unit_cost`, min/max/reorder, units, batches, serials, expiry, OEM/equivalent codes, variants, multi-UoM conversions, Code-39 label printing. | **Gap closed now:** `supplier_name`, `selling_price`, and `image_url` added to API & Products UI. |
| 6 | **Warehouse & Spatial Hierarchy (Phase 2.2)** | **REAL** | Multi-warehouse, Zones (`zone_type`), Aisles, Racks, Shelves, Bins with unique `code`, `max_capacity_units`, `max_weight_kg`, 3D `(x, y, z)` coordinates, 1-click size presets (100 m² → 10,000 m²), Floorplan→3D CV generator. | — |
| 7 | **Immutable Inventory Ledger (Phase 2.3)** | **REAL** | `InventoryBalance` (optimistic locking `version`) + immutable `InventoryMovement` ledger (`apply_stock_movement`), idempotency keys, negative-stock guard, audit logs (`record_audit`), damage/RMA flows. | — |
| 8 | **Goods Receiving & Orders (Phase 2.4 & 2.5)** | **REAL** | Inbound/outbound/transfer orders (`Order`, `OrderLine`, `PickList`, `Shipment`), Guided Put-Away (`GET /inventory/recommend-putaway`), Auto-Replenishment PO (`POST /inventory/replenishment-plan/create-po`), Picking & Packing, In-Transit Transfers. | Supplier discrepancy formal tolerance report can be expanded in Phase 4. |
| 9 | **Smart Inventory Counting (Phase 2.6)** | **PARTIAL → REAL (in this sprint)** | `CycleCountSession` & `CycleCountLine` with variance detection and ledger reconciliation (`POST /wms/cycle-counts/{id}/complete`). | **Gap closed now:** Added `zone_id` (zone-based counting), `blind_mode` (hides expected qty until completion), and human-readable `sku`/`product_name`/`bin_code` in count lines. |
| 10 | **3D Digital Twin Engine (Phase 3)** | **PARTIAL → REAL (in this sprint)** | React Three Fiber interactive 3D warehouse, exterior/interior, open steel racks, pallets/cartons, capacity/heatmap/SKT-expiry/traffic modes, 1-click corridor selector, clickable Zone & Pallet Inspector, docked zero-overlap layout, direct 3D Rack Stock In/Out. | **Gap closed now:** `RackInspector` now fetches and displays live **Recent Inventory Movements** for the selected rack/SKU and invalidates all inventory/twin caches on commit. |
| 11 | **Barcode & QR Scanning** | **REAL** | `GET /wms/scan/{code}` (matches SKU, barcode, bin code, serial), `/scanner` handheld UI with Guided Put-Away, printable A4/80mm Code-39 SVG labels (`LabelPrinterDialog`). | — |
| 12 | **AI Assistant & Intelligence** | **REAL** | Live DB-grounded AI tools (low stock, overstock, bottlenecks, utilization, OR-Tools picking route, delayed orders, TR/EN responses) + Pro Dynamic AI Reslotting (`slotting_pro.py`). | — |
| 13 | **Simulation & Optimization Engines** | **REAL** | OR-Tools aisle-aware route optimization, What-If simulation (order surge, workforce pickers, forklifts, expansion %, rack layout) with before/after KPIs, fleet simulation ticks. | — |
| 14 | **Analytics, Reports & Integrations** | **REAL** | Live KPI dashboard (`/analytics/dashboard`), ABC & Dead Stock reports, CSV/Excel import/export, HMAC-SHA256 webhooks with SSRF protection, ERP connector hub (SAP/Odoo/Dynamics/Oracle/REST). | — |
| 15 | **Billing & Subscriptions** | **PARTIAL** | Tenant plan metadata, usage limits, and `/billing` management UI exist; external payment gateway checkout (Stripe/iyzico) requires merchant live API keys. | Keep merchant payment keys configurable via environment variables. |
| 16 | **Automated Tests & Security** | **REAL** | 114+ backend pytest tests (including 16-step E2E, tenant isolation, SSRF, backup/restore drill), 11 frontend Vitest tests, `ruff` 0 errors, `tsc --noEmit` 0 errors. | Expanding with `test_enterprise_os_phase2_3.py`. |

---

## 2. Security, Performance & Database Findings

- **Security:** Multi-tenant isolation enforced on every query via `organization_id`; SSRF guard active on webhook endpoints; `Cache-Control: no-store` on auth; no hardcoded secrets.
- **Performance:** Scale benchmarked up to 100k ledger rows (`docs/audit/PERFORMANCE_BENCHMARK_REPORT.md`); 3D scene uses lightweight geometry & configurable GPU tiers (`low` / `medium` / `high`).
- **Database Design:** Immutable ledger (`InventoryMovement`) paired with version-locked `InventoryBalance` prevents race-condition drift; `Product.storage_requirements` JSON cleanly stores extensible commercial metadata (`oem_codes`, `variant_info`, `uom_conversions`, `supplier_name`, `selling_price`, `image_url`) without breaking existing migrations.

---

## 3. Prioritized Implementation Plan

1. **Priority 1 (This Sprint — Phase 2 Core WMS Gaps):**
   - Extend Product API & UI with `supplier_name`, `selling_price`, and `image_url`.
   - Upgrade Cycle Counting (`wms_v2/router.py`) with `zone_id` filtering, `blind_mode` support, and human-readable `sku`, `product_name`, `bin_code` fields.
2. **Priority 2 (This Sprint — Phase 3 3D Twin Critical Requirement):**
   - Connect `RackInspector` to live `GET /inventory/movements` so every clicked/searched rack & SKU displays real-time **Recent Inventory Movements** alongside quantity, reserved, and available counts.
   - Ensure all 3D stock mutations atomically invalidate `digital-twin`, `inventory-balances`, `inventory-movements`, and `dashboard` caches.
3. **Priority 3 (Verification & Release):**
   - Add automated pytest coverage (`backend/tests/test_enterprise_os_phase2_3.py`), run full `pytest`, `ruff`, `tsc`, `vitest`, Next.js static export, deploy to Firebase Hosting, and push to `main`.
