# BayTwin — Database Architecture (`DATABASE_ARCHITECTURE.md`)

**Date:** 2026-12-02  
**Engine:** PostgreSQL 16 (production) / SQLite (fast unit test suite) via SQLAlchemy 2.0 ORM + Alembic linear migration chain.

---

## 1. Core Architectural Invariants

1. **Universal Multi-Tenancy (`TenantMixin`):** Every operational table carries `organization_id` (`UUID`, indexed, `ON DELETE CASCADE`). Every repository/router query enforces `organization_id == ctx.org_id`.
2. **Immutable Ledger Pattern:** Stock is NEVER edited in place. Every mutation flows through `apply_stock_movement()`:
   - Acquires row lock + SQLAlchemy optimistic concurrency check (`InventoryBalance.version`).
   - Enforces non-negative available stock (unless explicitly permitted).
   - Appends an immutable `InventoryMovement` row with `idempotency_key` unique constraint (`organization_id`, `idempotency_key`) to prevent duplicate double-posting from retries or offline sync.
   - Writes a corresponding `AuditLog` record.
3. **External System Decoupling (`ExternalRefMixin`):** Operational entities carry `source_system`, `external_id`, `external_version`, and `last_synced_at` so ERP/e-commerce adapters (SAP, Odoo, Logo, Mikro, Shopify) stay loosely coupled from the core WMS.

---

## 2. Entity-Relationship Overview

```mermaid
erDiagram
    ORGANIZATION ||--o{ USER : has
    ORGANIZATION ||--o{ WAREHOUSE : owns
    ORGANIZATION ||--o{ PRODUCT : catalogs
    ORGANIZATION ||--o{ ORDER : manages

    WAREHOUSE ||--o{ ZONE : contains
    ZONE ||--o{ AISLE : contains
    AISLE ||--o{ RACK : contains
    RACK ||--o{ SHELF : contains
    SHELF ||--o{ BIN : contains

    PRODUCT ||--o{ BATCH : tracks
    PRODUCT ||--o{ SERIAL_NUMBER : tracks
    PRODUCT ||--o{ INVENTORY_BALANCE : stored_as
    BIN ||--o{ INVENTORY_BALANCE : holds
    BATCH ||--o{ INVENTORY_BALANCE : lot_of

    INVENTORY_BALANCE ||--o{ INVENTORY_MOVEMENT : audited_by
    ORDER ||--o{ ORDER_LINE : includes
    ORDER ||--o{ SHIPMENT : fulfills
    WAREHOUSE ||--o{ CYCLE_COUNT_SESSION : audits
    CYCLE_COUNT_SESSION ||--o{ CYCLE_COUNT_LINE : verifies
```

---

## 3. Extensible Metadata & Migration Strategy

- **Zero-Downtime Commercial Extensions:** `Product.storage_requirements` (JSON) stores industry-pack attributes (`oem_codes`, `variant_info`, `uom_conversions`, `supplier_name`, `selling_price`, `image_url`, and upcoming ADR hazard class / vehicle compatibility) without destructive migrations.
- **Planned Additive Migrations (Phases 6–9):**
  - `tenant_industry_packs`: `(organization_id, pack_key, enabled, config_json)` — per-tenant activation of the 18 industry packs.
  - `threepl_clients` & `threepl_billing_events`: client ownership & pallet-day / handling fee ledger for 3PL operators.
  - `api_keys`: hashed (`SHA-256`) scoped API keys with expiration & last-used timestamps.
  - `optimization_outcomes`: predicted vs. actual distance/time savings for autonomous AI reslotting verification.
- **Migration & Rollback Policy:** Every schema change requires a reversible Alembic migration (`upgrade()` + `downgrade()`), verified against PostgreSQL 16 in CI before production rollout, preceded by an encrypted `pg_dump` snapshot.
