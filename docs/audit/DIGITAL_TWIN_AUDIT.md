# BAYTWIN — DIGITAL TWIN AUDIT (PHASE 1)

**Inspected Files:**
- `backend/app/modules/digital_twin/router.py`
- `backend/app/modules/fleet_sim/`
- `backend/app/modules/sectors/templates.py`
- `frontend/src/app/(dashboard)/digital-twin/page.tsx`
- `frontend/src/components/twin/warehouse-scene.tsx`
- `frontend/src/components/twin/fallback-map-2d.tsx`
- `frontend/src/components/twin/rack-inspector.tsx`
- `frontend/src/lib/sector-templates.ts`

---

## 1. Audit Matrix

| Capability | Status | Evidence & Findings |
|---|---|---|
| **Real Backend Data Binding** | `COMPLETE` (Warehouses/Racks/Bins) | `GET /api/v1/digital-twin/{warehouse_id}` hydrates zones, aisles, racks, bins, live `InventoryBalance`, and IoT devices from DB. 3D scene is NOT the source of truth. |
| **3D Visualization & Daylight Studio** | `COMPLETE` | React Three Fiber + Three.js (`warehouse-scene.tsx`), `InstancedMesh` for racks, Exterior ↔ Interior smooth camera rig, light architectural studio default, 2D SVG fallback (`fallback-map-2d.tsx`). |
| **3 Operating Modes (Explore / Operate / Simulate)** | `PARTIAL` | Mode switcher exists in Studio topbar. `Explore` and `Simulate` (fleet stepping + What-If) work. `Operate` mode currently links out to WMS pages rather than executing inline authorized stock/work-order actions directly from the right inspector. |
| **Contextual Asset Inspector** | `PARTIAL` | `RackInspector` shows real bin stock, SKU breakdown, and capacity utilization. Missing: maintenance history, live sensor time-series, permissions list, and direct operational action buttons (e.g., quick putaway/cycle count/work order). |
| **Facility Modeling Engine** | `PARTIAL` | `LayoutDraft` (`POST /digital-twin/{id}/layout-drafts`, `POST /approve`) supports rack coordinate edits with server-side validation. **Missing:** Full visual CRUD for adding/rotating/duplicating/deleting buildings, floors, zones, machines, and arbitrary assets; undo/redo stack; spatial measurement ruler; layout JSON import/export. |
| **Truthful Telemetry Status** | `COMPLETE` | Displays `LIVE (N)` only when real IoT devices have `telemetry_connected == True && status == "online"`, else `NO LIVE SENSORS` or `SIMULATION`. |
| **Operational Timeline & Event Stream** | `PARTIAL` | Bottom bar supports 7-stage package journey playback (`0.5x/1x/2x`), Follow Package, and time range toggle (`24h/7d/30d`). **Gap:** `24h/7d/30d` buttons are UI state only and do not yet query historical `inventory_movements` or `audit_logs` events into a real chronological event feed. |
| **Empty Facility Guided Onboarding** | `MISSING` | If a new organization has 0 warehouses, `/digital-twin` displays `"No facility available"` instead of launching a guided Facility Creation Wizard. |
| **Large-Scale Performance (10k–100k Objects)** | `UNVERIFIED` | `InstancedMesh` and GPU quality tiers (`low/medium/high`) are implemented, but no automated benchmark has verified FPS/memory at 10k, 50k, or 100k objects. |

## 2. Critical Phase 3 Priorities
1. Introduce persistent `DigitalObject` backend model for industry-agnostic assets (machines, lifts, shelves, sensors, conveyors, racks).
2. Add inline authorized actions in Right Inspector for `Operate` mode (Quick Stock Move, Start Cycle Count, Create Work Order).
3. Connect Bottom Timeline `24h/7d/30d` to real historical `inventory_movements` + `alert_events` API.
4. Build interactive Facility Modeling Toolbar (Add/Move/Rotate/Duplicate/Delete + Undo/Redo + Spatial Measurement + JSON Import/Export).
5. Replace `"No facility available"` empty state with a guided 3-step Facility Builder.
