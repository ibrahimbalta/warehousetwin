# BAYTWIN — INTEGRATION AUDIT (PHASE 1)

**Inspected Files:**
- `backend/app/modules/integrations/models.py`, `router.py`, `sync_engine.py`
- `backend/app/modules/iot/router.py`
- `frontend/src/app/(dashboard)/integrations/page.tsx`
- `frontend/src/app/(dashboard)/iot/page.tsx`

---

## 1. Honest Integration Maturity Matrix

Per Directive Section 11, every connector is strictly distinguished between `IMPLEMENTED`, `CONNECTED`, `TESTED`, and `PRODUCTION VERIFIED`:

| Connector / Protocol | Code Status | Sandbox Tested | Live External Verified | Honest Assessment |
|---|---|---|---|---|
| **SAP S/4HANA / ECC** | `PARTIAL` | Yes (labeled sandbox) | **NO (`UNVERIFIED`)** | Connector metadata, sync job tracking, conflict log, and sandbox simulation work. Live OData/RFC auth & credential input UI are not yet wired. |
| **Odoo (JSON-2 / XML-RPC)** | `PARTIAL` | Yes (labeled sandbox) | **NO (`UNVERIFIED`)** | Config model and sandbox sync verified. Live Odoo instance test and credential UI form pending Phase 6. |
| **Microsoft Dynamics 365** | `PARTIAL` | Yes (labeled sandbox) | **NO (`UNVERIFIED`)** | Sandbox connector & sync history implemented; OAuth2 Azure AD live flow pending Phase 6. |
| **Oracle SCM Cloud** | `PARTIAL` | Yes (labeled sandbox) | **NO (`UNVERIFIED`)** | Sandbox connector implemented; live REST basic/OAuth flow pending Phase 6. |
| **Generic REST API** | `PARTIAL` | Yes | **NO (`UNVERIFIED`)** | Needs SSRF protection (block private IPs), custom header/token config UI, field-mapping UI, and retry backoff. |
| **CSV / Excel Bulk Import** | `COMPLETE` | Yes (automated tests) | Yes (local/staging) | 10 MB cap, `.csv`/`.xlsx` parsing, `import_jobs` audit tracking, transactional ledger insertion. |
| **HTTP IoT Telemetry Ingest** | `COMPLETE` | Yes (automated tests) | Yes (API verified) | Device registration generates hashed API key (`iot_*`), `POST /iot/ingest` validates key, stores `telemetry_readings`, evaluates `alert_rules`, updates `telemetry_connected=True`, pushes WS event. |
| **MQTT Broker Worker** | `MISSING` | No | **NO** | Device registration generates MQTT topic name, but no live MQTT subscriber daemon is deployed in production yet. |
| **Outbound Webhooks & Retry Queue** | `PARTIAL` | No | **NO** | `webhook_events` table exists; needs UI management, HMAC-SHA256 signing, and exponential backoff delivery worker. |
| **E-Commerce & Carriers (Shopify/DHL/UPS)** | `MISSING` | No | **NO** | Not yet implemented; planned for Phase 6. |

## 2. Phase 6 Roadmap
1. Build dynamic **Live Credentials & Field Mapping Form** in `/integrations` (encrypted with Fernet at rest).
2. Add SSRF private-IP validator on all outbound HTTP requests.
3. Verify at least **2 real external integrations** (e.g., live Odoo staging + live MQTT broker) with recorded integration test evidence.
4. Implement outbound HMAC-signed Webhooks with delivery logs and retry queue.
