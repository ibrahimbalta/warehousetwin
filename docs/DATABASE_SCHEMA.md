# Database Schema

All models inherit from SQLAlchemy 2 declarative `Base` (`backend/app/db/base.py`) with `UUIDMixin`, `TimestampMixin` (UTC), and `TenantMixin` (`organization_id`) where tenant-scoped. Migrations are managed by Alembic (`backend/alembic/`).

## Domain Tables

### Tenants & Auth (`modules/tenants/models.py`)
- `organizations` — Tenant root (`name`, `slug`, `country`, `default_locale`, `timezone`, `is_demo`)
- `users` — Global user identities (`email`, `password_hash`, `mfa_secret_encrypted`, `failed_login_attempts`, `locked_until`)
- `memberships` — User ↔ Organization link with `role` and optional `warehouse_scope`
- `refresh_tokens` — Hashed refresh tokens with rotation/revocation (`revoked_at`)
- `audit_logs` — Immutable security/business audit trail with secret-redacted `details`
- `notifications` — Tenant alerts (`severity`, `category`, `title`, `message`, `read_at`)

### Warehouses & Physical Hierarchy (`modules/warehouses/models.py`)
- `warehouses` — Facility dimensions (`length_m`, `width_m`, `height_m`, `code`, `timezone`)
- `zones` — Storage, receiving, shipping, picking, safety zones (`x`, `y`, `length_m`, `width_m`)
- `aisles` — Aisle coordinates and width (`x`, `y_start`, `y_end`, `width_m`)
- `racks` — 3D rack placement (`x`, `y`, `length_m`, `depth_m`, `height_m`, `side`)
- `shelves` — Vertical shelf levels per rack
- `bins` — Unique storage locations (`code`, `x`, `y`, `z`, `max_capacity_units`, `restrictions`)

### Inventory (`modules/inventory/models.py`)
- `product_categories`, `products` — SKU catalog (`sku`, `barcode`, `unit`, `min_stock`, `max_stock`, `reorder_point`, `unit_cost`)
- `batches`, `serial_numbers` — Lot/expiry and serial tracking
- `inventory_balances` — Optimistically versioned current quantities (`quantity_on_hand`, `quantity_reserved`, `quantity_available`)
- `inventory_movements` — Append-only immutable ledger (`movement_type`, `quantity_delta`, `balance_after`, `idempotency_key`)
- `import_jobs` — CSV/Excel import audit and row-level error reports

### Orders (`modules/orders/models.py`)
- `orders`, `order_lines` — Inbound, outbound, and transfer orders with line allocations
- `pick_lists` — OR-Tools optimized picking stops, path, `total_distance_m`, `naive_distance_m`
- `shipments`, `receipts` — Dispatch and receiving records

### Integrations & IoT (`modules/integrations/models.py`)
- `integration_connections` — Connector config, Fernet-encrypted secrets, `mode` (`sandbox`/`live`), `access_mode`
- `sync_jobs`, `external_record_links`, `sync_conflicts`, `webhook_events`
- `devices`, `telemetry_readings`, `alert_rules`, `alert_events`

### AI, Simulation & Billing (`modules/billing/models.py`)
- `ai_conversations`, `ai_messages`
- `simulation_scenarios` — Always flagged `is_simulated=True`
- `subscriptions`, `billing_invoices`
