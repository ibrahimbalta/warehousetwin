# BAYTWIN — PRODUCTION RELEASE, BACKUP DRILL & PILOT OPERATIONS RUNBOOK

**Version:** 1.0 (Phase 8 Release)  
**Last Updated:** 2026-12-01  
**Live Endpoints:**
- **Frontend (Firebase Hosting):** https://warehouse-a92fa.web.app
- **Backend API (Render Docker):** https://baytwin-api.onrender.com
- **Liveness Probe:** `GET /health`
- **Readiness Probe (Live DB `SELECT 1` + Latency):** `GET /ready`

---

## 1. Always-On Production Infrastructure Upgrade Checklist

The current cloud deployment is live and functional for preview/pilot demos. Before signing an enterprise SLA, complete these infrastructure plan upgrades:

| Component | Current Live State | Production Enterprise Target | Action Required |
|---|---|---|---|
| **Backend Compute** | Render Web Service (`baytwin-api`) | Render Standard / Pro (Always-On, zero cold start, >=2 replicas) | Upgrade plan in Render Dashboard |
| **PostgreSQL** | Render Managed PostgreSQL (`baytwin-db`) | Render Pro PostgreSQL with Point-in-Time Recovery (PITR) & daily snapshots | Upgrade DB tier + enable PITR |
| **Rate-Limit & WS Fanout** | In-process sliding window & single-replica WS manager | Managed Redis (`REDIS_URL`) for distributed rate-limit & multi-replica WS pub/sub | Provision Redis when scaling >1 replica |
| **Observability** | Structured JSON alerts (`5xx`, `>=1000ms`), `X-Request-Id`, `X-Process-Time-Ms`, `/ready` | Sentry DSN + OpenTelemetry OTLP exporter to Grafana/Datadog | Set `SENTRY_DSN` & `OTEL_EXPORTER_OTLP_ENDPOINT` |
| **Custom Domain & TLS** | `warehouse-a92fa.web.app` / `baytwin-api.onrender.com` | `app.baytwin.com` + `api.baytwin.com` | Register `baytwin.com` and map DNS CNAME/TXT |

---

## 2. Automated Encrypted Backup & Restore Drill SOP

Use `backend/scripts/backup_restore_drill.py` for both scheduled encrypted `pg_dump` backups and periodic restore drills.

### Production PostgreSQL Backup Command
```bash
export DATABASE_URL="postgresql://..."
export BACKUP_ENCRYPTION_KEY="<fernet-key>"
python backend/scripts/backup_restore_drill.py --mode=postgres-backup --output=/backups/baytwin_$(date +%Y%m%d).dump.enc
```

### Verified Local Encrypted Restore Drill Evidence (2026-12-01)
Executed `python scripts/backup_restore_drill.py --mode=sqlite-drill`:
- **Status:** `PASSED`
- **Rows Seeded / Restored:** `250 / 250`
- **Encryption:** Fernet (AES-128-CBC + HMAC-SHA256)
- **Integrity Verification:** SHA-256 matched (`efe9112f39f30fab...`)
- **Total Drill Duration:** `178.39 ms`

> **Honesty Note:** Full `pg_dump` / `pg_restore` against production `baytwin-db` must be executed from a host with `postgresql-client` installed and production `DATABASE_URL` credentials in a scheduled Render Cron Job or GitHub Actions secret workflow.

---

## 3. Pilot Customer Onboarding Runbook

1. **Tenant Provisioning:** Register the pilot organization admin at `/register` (or via `POST /api/v1/auth/register`).
2. **Enforce MFA:** Direct the admin to `/settings` → **Enable 2FA (TOTP)** and verify login with their authenticator app (`MFA_REQUIRED` enforced).
3. **Guided Facility Setup:** Open `/digital-twin` — the 3-step **Onboarding Wizard** creates the facility, selects the industry template, and generates the initial 3D layout.
4. **Asset Modeling:** Use the 3D **Modeling Studio** to place machines, conveyors, workstations, or racks; verify bounds/collision validation and export a baseline layout JSON backup.
5. **Operational Workflows:**
   - Warehousing / Fulfillment: Import SKUs (`/products`), scan/receive stock (`/scanner`), run cycle counts & approvals (`/wms-operations`).
   - Manufacturing / Automotive: Create work orders, log asset downtime (auto-syncs 3D status to `maintenance`), monitor grounded OEE, and process RMA/QC returns (`/work-orders`).
6. **ERP & Webhook Integration Transition:**
   - Start in `SANDBOX` mode on `/integrations`, configure field mapping (`sku_field`, `qty_field`, `location_field`), and run **Test Webhook (HMAC)**.
   - Switch to `LIVE CONFIGURED` only after entering customer-supplied endpoint URLs (SSRF-validated) and Fernet-encrypted credentials.

---

## 4. Incident Response & Rollback SOP

### Backend / Database Migration Rollback
1. Inspect `/ready` and Render service logs (`request_id` from `X-Request-Id` header).
2. If a release causes regressions, roll back the Render deployment to the previous healthy commit via Render Dashboard → **Events → Rollback**.
3. If a database migration must be reverted:
   ```bash
   cd backend
   alembic downgrade -1
   ```
   *(Alembic history is verified to have a single linear head by `test_phase8_production_readiness.py`.)*

### Frontend Hosting Rollback
1. Open Firebase Console → Hosting → `warehouse-a92fa` → **Release History** → click **Rollback** on the last known good version.
2. Or redeploy a prior git tag: `NEXT_STATIC_EXPORT=1 NEXT_PUBLIC_API_URL=https://baytwin-api.onrender.com pnpm build && firebase deploy --only hosting --project warehouse-a92fa`.

---

## 5. Final Production Readiness Sign-Off Summary

- **Automated Verification:** 107 Backend tests (`pytest`, including 16-step E2E & Phase 8 readiness) + `ruff` 0 errors + 11 Frontend tests (`vitest`) + `tsc --noEmit` 0 errors + 30/30 static pages built + PostgreSQL 16 CI job configured.
- **Security Posture:** RFC 6238 TOTP MFA login enforcement, RBAC (26 scopes), strict multi-tenant isolation, Fernet-encrypted secrets, SSRF guard (`POST`/`PATCH`/webhook), HMAC-SHA256 outbound webhooks, `Cache-Control: no-store` on `/auth/*`, `X-Request-Id`, `X-Process-Time-Ms`, and security headers.
- **Truthfulness Guarantee:** Zero fabricated operational metrics; `ACTUAL`, `FORECAST`, `SIMULATED`, `SANDBOX`, and `LIVE CONFIGURED` states are explicitly labeled across API and UI.
