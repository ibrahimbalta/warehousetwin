# BayTwin — Enterprise Security & Privacy Plan (`SECURITY_PLAN.md`)

**Date:** 2026-12-02  
**Compliance Alignment:** Designed to align with **KVKK**, **GDPR**, **ISO 27001**, and **SOC 2** controls (note: formal certifications require independent third-party audit and are not claimed prior to verification).

---

## 1. Implemented Security Controls (Verified in Code)

- **Tenant Isolation:** Every operational table enforces `organization_id` (`TenantMixin`) and every endpoint filters by `ctx.org_id` + `ensure_warehouse_access()` warehouse-scope checks.
- **Authentication & Session Hygiene:**
  - `bcrypt` password hashing (12 rounds).
  - Short-lived JWT access tokens + rotating refresh tokens (`jti` revocation).
  - `Cache-Control: no-store` on `/auth/*` endpoints.
  - RFC 6238 TOTP 2FA/MFA (`generate_totp_secret`, `compute_totp`) compatible with Google/Microsoft Authenticator.
- **Role-Based Access Control (RBAC):** Granular permission checks (`require("inventory:write")`, `require("warehouse:write")`, `require("orders:write")`, etc.) on every route.
- **Encryption at Rest & in Transit:**
  - TLS/HTTPS enforced on Firebase Hosting & Render Cloud.
  - Integration credentials and webhook secrets encrypted at rest using Fernet (AES-128-CBC + HMAC-SHA256) in `app/core/security.py`.
- **Network & Webhook Hardening:**
  - Outbound webhooks signed with `HMAC-SHA256`.
  - Strict SSRF guard blocking private/loopback/link-local IP ranges (`127.0.0.0/8`, `10.0.0.0/8`, `169.254.169.254`, etc.) on webhook creation, update, and test endpoints.
- **Auditability & Recovery:**
  - Immutable `AuditLog` + immutable `InventoryMovement` ledger.
  - Verified encrypted backup/restore drill (`backend/scripts/backup_restore_drill.py` with SHA-256 checksums).

---

## 2. Planned Phase 8 Security Enhancements

1. **Scoped API Key Management:** SHA-256 hashed API keys with per-key permission scopes, IP allowlists, and rotation/revocation UI.
2. **Enterprise SSO Readiness:** OIDC / SAML 2.0 identity provider configuration per tenant (Azure AD / Okta / Google Workspace).
3. **KVKK & GDPR Data Governance:**
   - Configurable data retention policies per tenant.
   - User consent logging and personal data export/anonymization workflows.
   - Regional database residency deployment option (EU / TR / US clusters).
4. **Security Monitoring:** Structured security event logging (`X-Request-Id`, failed login rate limiting, permission-denied alerts).
