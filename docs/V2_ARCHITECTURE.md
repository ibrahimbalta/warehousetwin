# WAREHOUSE TWIN AI V2.0 — Strategic Reference Implementation

Built by combining WareTwin (MIT) architectural patterns for real-time 3D fleet simulation and clean-room enterprise WMS workflows inspired by Inventoros (zero AGPL-3.0 code copied).

## Implemented V2.0 Modules

### 1. Deterministic Fleet Simulation & Explainable Fleet Manager (`backend/app/modules/fleet_sim/`)
- `GET /api/v1/fleet-sim/{warehouse_id}` — Initial deterministic fleet state (explicitly tagged `is_simulated=True`).
- `POST /api/v1/fleet-sim/{warehouse_id}/step` — Advance 100ms logical ticks with 8-direction A* pathfinding, battery/charger FSM, and congestion heatmap accumulation.
- `POST /api/v1/fleet-sim/{warehouse_id}/assign` — Explainable Fleet Manager returning winning robot score + rejected candidate reasons.
- `POST /api/v1/fleet-sim/{warehouse_id}/inject` — Reversible scenario injection (`robot_fault`, `aisle_blockage`, `demand_burst`, `clear_all`).
- `POST /api/v1/simulations/multi-seed` — Multi-seed What-If comparison returning min/median/max KPI ranges across 2–5 seeds.

### 2. WebSocket `FULL/DELTA` & 3D Quality Tiers / Heatmaps
- `app/ws/manager.py` emits `FULL` initial snapshot frames and sequenced `DELTA` event frames.
- `warehouse-scene.tsx` supports GPU **Quality Tiers** (`low/medium/high`), **3D Layer Modes** (`capacity`, `heatmap`, `traffic`), and live AMR fleet rendering with A* paths.

### 3. Clean-Room Enterprise WMS (`backend/app/modules/wms_v2/`)
- **Barcode/QR Scanner:** `GET /api/v1/wms/scan/{code}` (resolves barcode, SKU, bin, or serial).
- **FEFO Batches:** `GET /api/v1/wms/batches-fefo` (ordered by earliest expiry first).
- **Cycle Counts:** `GET/POST /api/v1/wms/cycle-counts` & `POST /cycle-counts/{id}/complete` (posts variance adjustments through the immutable inventory ledger).
- **In-Transit Transfers:** `GET/POST /api/v1/wms/in-transit-transfers` & `POST /{id}/receive` (`in_transit → received`).
- **Unified Approval Queue:** `GET/POST /api/v1/wms/approvals` & `POST /{id}/decide` (approving a `purchase_order` request automatically creates an `inbound` order).
- **ABC Analysis & Dead Stock:** `GET /api/v1/wms/reports/abc-analysis` & `GET /api/v1/wms/reports/dead-stock`.
- **AI Copilot Citations:** `/api/v1/ai/chat` returns clickable entity citations rendered in `/ai-assistant`.
