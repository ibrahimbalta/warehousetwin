# BAYTWIN — SECURITY AUDIT (PHASE 1)

**Inspected Files:**
- `backend/app/core/security.py`, `config.py`, `deps.py`, `rbac.py`, `audit.py`
- `backend/app/main.py`
- `backend/app/modules/auth/router.py`
- `backend/app/modules/tenants/router.py`
- `backend/tests/test_security_and_integrity.py`
- `infra/nginx/nginx.conf`

---

## 1. Security Control Matrix

| Control Area | Status | Evidence & Findings |
|---|---|---|
| **Multi-Tenant Isolation** | `COMPLETE` | `get_tenant_context` derives `org_id` server-side from verified `Membership`; composite `uq_movement_org_idempotency` prevents cross-tenant key collision; verified by cross-tenant IDOR tests in `test_security_and_integrity.py`. |
| **RBAC & Granular Permissions** | `COMPLETE` | 8 roles and 26 granular permissions (`app/core/rbac.py`) enforced server-side via `Depends(require("..."))` across all 113 endpoints. |
| **Password & Token Security** | `COMPLETE` | `bcrypt` (12 rounds), short-lived JWT access tokens, rotating hashed refresh tokens with revocation, account lockout after 5 failed attempts (15 min). |
| **MFA / 2FA Enforcement** | `PARTIAL` | `POST /auth/mfa/setup` generates and Fernet-encrypts a TOTP secret and sets `mfa_enabled=True`. **Gap (High):** `POST /auth/login` does NOT currently verify a 6-digit TOTP code when `user.mfa_enabled` is `True`! Must be fixed in Phase 2 using `pyotp` + challenge step. |
| **WebSocket Authorization** | `COMPLETE` | `/ws/live` validates JWT signature, `type == "access"`, and active `Membership` for `org_id` before `websocket.accept()`; rejects unauthorized clients with WS close code `1008`. |
| **Audit Logging & Redaction** | `COMPLETE` | `record_audit()` persists actor, org, action, entity, IP, and redacts sensitive keys (`password`, `secret`, `token`, `api_key`). Exposed in `/settings` UI. |
| **HTTP Security Headers & Rate Limiting** | `PARTIAL` | `X-Content-Type-Options`, `X-Frame-Options`, `HSTS`, `Referrer-Policy`, `Permissions-Policy` set on all responses. **Gap (Medium):** Rate limiter is in-memory per process; needs Redis backing for multi-worker deployments. |
| **SSRF Protection on Connectors/Webhooks** | `MISSING` | Generic REST connector (`integrations/`) does not yet block private RFC1918/loopback/metadata IPs (`169.254.169.254`, `127.0.0.1`, `10.0.0.0/8`) on outbound live HTTP requests. Must be hardened in Phase 2/6. |
| **Token Storage (XSS Surface)** | `PARTIAL` | Frontend stores JWT in `localStorage` (`wt_access_token`). For strict enterprise security (SOC 2 / KVKK), migrate refresh token to `HttpOnly; Secure; SameSite=Lax` cookies in Phase 7. |
| **File Upload Validation** | `COMPLETE` | CSV/Excel bulk import enforces 10 MB size cap and strict `.csv`/`.xlsx` extension validation. |
| **Enterprise SSO (SAML 2.0 / OIDC)** | `MISSING` | Not yet implemented. |
| **KVKK / GDPR Data Export & Erasure** | `MISSING` | No self-service tenant data export or right-to-erasure workflow yet. |

## 2. Security Risk Summary
- **Critical:** 0
- **High:** 2 — (1) Login TOTP verification not yet enforced when `mfa_enabled=True`; (2) Outbound SSRF URL allowlist/private-IP block needed for live REST connectors.
- **Medium:** 2 — (1) In-memory rate limiter across multiple workers; (2) `localStorage` token storage vs `HttpOnly` cookie.
