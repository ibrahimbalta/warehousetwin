# BayTwin — Enterprise Quality Assurance Strategy (`QA_STRATEGY.md`)

**Date:** 2026-12-02  
**Current Verified Test Suite:** 115 backend pytest tests (`ruff` 0 errors) · 11 frontend Vitest tests (`tsc --noEmit` 0 errors) · 30/30 Next.js static pages · PostgreSQL 16 GitHub Actions CI.

---

## 1. Non-Negotiable Quality Gates

Every pull request and release milestone MUST pass:
1. **Static Analysis & Types:** `ruff check app tests scripts` (0 errors) + `pnpm typecheck` (`tsc --noEmit`, 0 errors).
2. **Backend Unit & Integration Suite:** `pytest tests/ -q` (100% pass, including tenant isolation, ledger integrity, SSRF, AI grounded tools, simulation, Floorplan→3D, commercial OEM/UoM/replenishment, blind cycle counting).
3. **Frontend Component & Logic Tests:** `pnpm test` (`vitest run`, 100% pass) + production static export (`pnpm build`, 0 errors).
4. **Database Integrity:** Single linear Alembic head verification + PostgreSQL 16 migration test in CI.
5. **Zero Fake Data Gate:** Demo workspace data is strictly isolated from production tenants; AI tools never fabricate inventory counts or savings.

---

## 2. Test Coverage Matrix by Critical Risk Area

| Risk Area | Current Automated Coverage | Phase 10 Expansion |
|---|---|---|
| **Inventory Accuracy & Ledger** | `test_inventory.py`, `test_phase7_e2e_16steps.py`, `test_commercial_suite.py` | Multi-threaded concurrent reservation & transfer race-condition stress test on PostgreSQL 16 |
| **Multi-Tenant Isolation & RBAC** | `test_security.py`, `test_phase6_integrations.py` | Cross-tenant negative tests for every new Industry Pack & 3PL client endpoint |
| **3D Digital Twin Sync** | `test_floorplan_to_3d.py`, `test_enterprise_os_phase2_3.py` | Visual regression + WebGL frame-time benchmark for 10k–50k bin scenes |
| **AI Authorization & Truthfulness** | `test_evolution_module2_ai.py`, `test_slotting_pro.py` | Prompt-injection & cross-tenant tool-call boundary tests |
| **Barcode & Offline Sync** | `test_evolution_module4_putaway.py` | Idempotent offline queue replay & duplicate-scan deduplication tests |
| **Backup & Disaster Recovery** | `backend/scripts/backup_restore_drill.py` (250/250 rows SHA-256 verified) | Automated scheduled restore verification in staging |

---

## 3. Release Verification Checklist

Before every production deployment:
- Run full backend & frontend test suites locally and verify CI green on `main`.
- Verify `/health` and `/ready` DB latency probe on Render API (`https://baytwin-api.onrender.com`).
- Deploy frontend static bundle to Firebase Hosting (`warehouse-a92fa`) and smoke-test live login, 3D Digital Twin, and stock mutation persistence.
