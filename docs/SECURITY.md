# Security Architecture

## Authentication & Sessions
- **Password Hashing**: `bcrypt` (12 rounds) via `app/core/security.py`.
- **Tokens**: Short-lived JWT access tokens (`HS256`) + rotating refresh tokens stored as SHA-256 hashes in `refresh_tokens` with revocation support.
- **Account Lockout**: 5 consecutive failed logins lock the account for 15 minutes (`HTTP 423`).
- **MFA**: TOTP secret generation encrypted at rest via Fernet (`POST /api/v1/auth/mfa/setup`).

## Multi-Tenant Isolation & RBAC
- **Server-Side Tenant Derivation**: Every request validates `X-Organization-Id` against the authenticated user's active `Membership` in `app/core/deps.py`. Cross-tenant requests return `403 Forbidden`.
- **Roles (8)**: `platform_super_admin`, `org_owner`, `org_admin`, `warehouse_manager`, `inventory_manager`, `warehouse_operator`, `analyst`, `read_only_viewer`.
- **Granular Permissions (26)**: Enforced via `Depends(require("<permission>"))` on every domain endpoint.
- **Warehouse Scope**: Optional per-member `warehouse_scope` restricts access to specific warehouses.

## Secrets, Audit & Transport
- **Encryption at Rest**: Integration credentials and MFA secrets use Fernet symmetric encryption derived from `ENCRYPTION_KEY`.
- **Device Keys**: IoT `device_api_key` values are returned once on registration and stored only as SHA-256 hashes.
- **Audit Logging**: `record_audit()` recursively redacts secret keys (`password`, `secret`, `token`, `api_key`, etc.) before writing to `audit_logs`.
- **HTTP Hardening**: Sliding-window per-IP rate limiting + security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`).
