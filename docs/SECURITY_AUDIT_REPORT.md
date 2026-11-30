# Security Audit & Penetration Test Report

**Scope:** `WAREHOUSE TWIN AI` Backend API, WebSocket, Multi-Tenant Isolation, File Upload, Secrets, Nginx.
**Test Suite:** `backend/tests/test_security_and_integrity.py` (10 security & data-integrity tests).

## Findings & Remediations

| ID | Severity | Area | Finding | Status | Fix |
| --- | --- | --- | --- | --- | --- |
| SEC-01 | **HIGH** | Inventory Idempotency | `InventoryMovement.idempotency_key` had a global `UNIQUE` constraint and lookup without `organization_id`, risking cross-tenant collision/leakage. | **FIXED** | Scoped lookup to `organization_id == org_id` and replaced unique constraint with composite `uq_movement_org_idempotency(organization_id, idempotency_key)`. |
| SEC-02 | **HIGH** | Demo Seeding | `POST /api/v1/demo/seed` was reachable regardless of `ENVIRONMENT`. | **FIXED** | Blocked with `403 Forbidden` when `ENVIRONMENT=production`. |
| SEC-03 | **HIGH** | Secret Management | Default dev `SECRET_KEY` / `ENCRYPTION_KEY` were not rejected at startup in production. | **FIXED** | Added `Settings.validate_production_secrets()` executed during FastAPI lifespan startup. |
| SEC-04 | **MEDIUM** | Concurrency / Integrity | Concurrent stock issues triggered SQLAlchemy optimistic lock `StaleDataError` as HTTP 500 instead of clean conflict. | **FIXED** | Handled `StaleDataError` with rollback + `409 Conflict`; verified zero negative balances and `SUM(quantity_delta) == quantity_on_hand`. |
| SEC-05 | **MEDIUM** | File Upload | `/api/v1/inventory/import` read unbounded file sizes with no extension allowlist. | **FIXED** | Enforced 10 MB upload cap, non-empty check, and `.csv`/`.xlsx` allowlist. |
| SEC-06 | **MEDIUM** | WebSocket Auth | `/ws/live` did not verify JWT `type == "access"`, allowing refresh tokens. | **FIXED** | Enforced `claims.get("type") == "access"` + active DB membership check (closes with code `1008`). |
| SEC-07 | **MEDIUM** | HTTP & Nginx Hardening | Missing HSTS/Permissions-Policy headers, Nginx `server_tokens off`, and auth/API rate-limit zones. | **FIXED** | Added security headers in FastAPI + Nginx, rate-limit zones (`auth_limit`, `api_limit`), and production TLS block template. |

## Penetration Scenarios Verified (All Passing)
- Unauthenticated access to protected routes → `401 Unauthorized`
- Tampered JWT signature & refresh-as-access token → `401 Unauthorized`
- Cross-tenant warehouse/twin/product IDOR & `X-Organization-Id` spoofing → `403`/`404`
- Privilege escalation (`read_only_viewer` attempting write/admin mutations) → `403 Forbidden`
- Disallowed file extension (`.exe`) and empty upload → `400 Bad Request`
- Cross-tenant & refresh-token WebSocket connection attempts → `WebSocketDisconnect (1008)`
