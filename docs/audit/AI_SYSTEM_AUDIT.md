# BAYTWIN — AI SYSTEM AUDIT (PHASE 1)

**Inspected Files:**
- `backend/app/modules/ai_assistant/router.py`
- `backend/app/modules/ai_assistant/tools.py`
- `backend/app/modules/ai_intelligence/router.py`
- `backend/app/modules/ai_intelligence/service.py`
- `frontend/src/app/(dashboard)/ai-assistant/page.tsx`
- `frontend/src/app/(dashboard)/ai-intelligence/page.tsx`

---

## 1. Grounding & Safety Assessment

| Capability | Status | Evidence & Findings |
|---|---|---|
| **No Unrestricted SQL Execution** | `COMPLETE` | AI never executes raw SQL. All data access goes through 8 typed, tenant-scoped SQLAlchemy tool functions in `ai_assistant/tools.py`. |
| **Permission & Quota Enforcement** | `COMPLETE` | `require("ai:use")` RBAC check + `consume_ai_quota(db, ctx.org_id)` enforced server-side on every chat request. |
| **Stock & Demand Forecasting** | `COMPLETE` (Statistical) | `ai_intelligence/service.py` computes moving-average/linear demand forecasts with **75/25 chronological holdout backtest** (MAE/MAPE reported honestly; flags insufficient history when `< 14` days). |
| **Anomaly Detection** | `COMPLETE` | Z-score anomaly detection on daily `inventory_movements` (`|z| >= 2.0`) with explicit baseline mean and std deviation. |
| **Human-Approved Recommendations** | `COMPLETE` | Purchase order recommendations route to `POST /wms/approvals` and require explicit manager approval before creating an inbound PO. |
| **Intent Routing & LLM Grounding** | `PARTIAL` | `_dispatch_tools()` uses keyword matching (`low`, `utiliz`, `zone`, `slow`, `route`, `forecast`, `anomal`) and optionally calls OpenAI (`gpt-4o-mini`) if `OPENAI_API_KEY` is configured. Complex multi-clause questions outside those keywords (e.g., *"Why did our inventory cost increase this month?"*, *"Which orders are at risk of delay?"*, *"Which machine has highest downtime?"*) fall back to generic overview. |
| **Citations, Data Provenance & Uncertainty** | `PARTIAL` | `ai-assistant` renders clickable citations and separates `ACTUAL` vs `SIMULATED` badges. Missing: explicit time-window metadata, confidence/uncertainty intervals on every answer, and interactive confirmation cards before executing write actions. |
| **Cross-Industry AI Tools** | `MISSING` | No backend AI tools yet for Manufacturing (OEE/downtime), Predictive Maintenance, Energy Efficiency, or Order SLA Delay Risk. |

## 2. Critical Phase 5 Priorities
1. Add 4 new grounded backend tools: `tool_order_delay_risk`, `tool_inventory_cost_drivers`, `tool_layout_capacity_impact`, and `tool_asset_downtime_oee`.
2. Upgrade intent dispatcher to structured OpenAI tool-calling (with deterministic keyword fallback when no API key is set).
3. Attach structured provenance metadata (`data_source`, `time_window`, `confidence`, `actual_vs_forecast`) to every AI response.
4. Implement an explicit Confirmation Gate UI for any AI-proposed operational mutation.
