# Next-Generation 3D Digital Twin Documentation

**Backend:** `backend/app/modules/digital_twin/router.py`, `backend/app/modules/warehouses/models.py` (`LayoutDraft`)
**Frontend:** `frontend/src/app/(dashboard)/digital-twin/page.tsx`, `warehouse-scene.tsx`, `fallback-map-2d.tsx`, `rack-inspector.tsx`

## Capabilities

1. **Real-Time 3D & 2D Visualization** — InstancedMesh racks with capacity colors (Green/Yellow/Red/Gray/Blue), SKU search highlighting, zone overlays, `ISO/Top/Front/Side` camera presets, animated OR-Tools picking route, and 2D SVG fallback for low-GPU devices.
2. **Multi-Warehouse Network (`GET /digital-twin/multi-warehouse/summary`)** — Centralized utilization comparison and one-click warehouse switching.
3. **Draft Layout Editor (`POST /digital-twin/{id}/layout-drafts`, `POST /layout-drafts/{id}/approve`)** — Reposition racks in draft mode with bounds validation. Changes never mutate live coordinates until explicitly approved by an authorized user (`warehouse:write`) and recorded in `audit_logs`.
4. **Simulated Forklift & Personnel Agents (`GET /digital-twin/{id}/simulated-agents`)** — Explicitly labeled `SIMULATED — NO LIVE RTLS/IOT TELEMETRY` when live device telemetry is absent.
5. **Emergency & Safety Evacuation (`GET /digital-twin/{id}/safety-evacuation`)** — Visualizes emergency exits, evacuation routes, and aisles below 2.2m clearance, with mandatory safety-engineering certification disclaimer.
6. **Large-Scale Performance** — Verified 50,000-location (2,500-rack) aggregation benchmark + InstancedMesh GPU batching + 2D fallback.
