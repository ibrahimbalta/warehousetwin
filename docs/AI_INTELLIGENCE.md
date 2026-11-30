# Advanced AI Warehouse Intelligence Documentation

**Backend:** `backend/app/modules/ai_intelligence/` (`engine.py`, `router.py`)
**Frontend:** `frontend/src/app/(dashboard)/ai-intelligence/page.tsx`

## Capabilities & Endpoints (`/api/v1/ai-intelligence`)

1. **`GET /overview`** — Executive Summary, Risk Alerts, Recommended Actions, and consolidated intelligence payload with explicit `analyzed_at` timestamp and `data_window`.
2. **`GET /stock-forecast`** — Per-SKU daily/weekly/monthly consumption velocity, estimated days to stockout, 95% confidence interval, and `insufficient_data` guard when no outbound history exists.
3. **`GET /demand-forecast`** — Outbound order demand projection with 75/25 holdout **backtesting** (MAE & MAPE). Returns `status: "insufficient_data"` when fewer than 4 distinct outbound order days exist.
4. **`GET /anomalies`** — Statistical Z-score (`> 2.5σ`) abnormal stock movement detection and large manual adjustment flagging.
5. **`GET /purchase-recommendations`** — Safety stock + lead-time + open inbound order reconciliation. Always returns `requires_human_approval: true`; never auto-creates purchase orders.
6. **`GET /efficiency`** — Rack/bin utilization, empty bin count, top/least utilized racks, and measurable slotting recommendations.
7. **`GET /cost-optimization`** — Monthly space, holding, and labor cost estimates per m², rack, order, and unit with explicit `assumptions` transparency.
