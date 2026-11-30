# ERP Integrations

All connectors implement `BaseERPConnector` (`backend/app/modules/integrations/connectors/base.py`):
`authenticate()`, `test_connection()`, `fetch_products()`, `fetch_warehouses()`, `fetch_locations()`, `fetch_inventory()`, `fetch_orders()`, `fetch_stock_movements()`, `sync()`, `health_check()`, `disconnect()`.

## Supported Connectors (`connectors/adapters.py`)

| Type | Variants | Auth | Protocols |
| --- | --- | --- | --- |
| `sap` | `s4hana_cloud`, `s4hana_onprem`, `sap_ewm` | OAuth 2.0 | OData v2/v4, REST (never direct DB) |
| `odoo` | `odoo_19_plus`, `odoo_enterprise` | API Key (Bearer) | Odoo External JSON-2 API (no deprecated XML-RPC/JSON-RPC) |
| `dynamics` | `business_central`, `d365_scm` | Entra ID OAuth 2.0 | REST API |
| `oracle` | `fusion_scm` | OAuth 2.0 | REST API |
| `generic` | `custom` | Bearer / API Key / Headers | REST, Webhook |
| `csv` | `tabular` | User RBAC | CSV / Excel Upload |

## Sync Engine (`sync_engine.py`)

- **Sandbox Mode**: Connections with `mode="sandbox"` execute against clearly labeled simulated payloads (`simulated: true`) so teams can validate mappings without live ERP credentials.
- **Idempotency & Deduplication**: Sync jobs accept `idempotency_key`; record updates track `ExternalRecordLink` and payload hashes.
- **Conflict Detection**: Field-level discrepancies create `SyncConflict` entries resolvable via `keep_local` or `accept_remote`.
- **Ledger Integrity**: Inventory deltas from ERP sync are written through `apply_stock_movement()` into the immutable ledger.
- **Encrypted Credentials**: Connector secrets are encrypted at rest with Fernet (`ENCRYPTION_KEY`) and masked in API responses.
