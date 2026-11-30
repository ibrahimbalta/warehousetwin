# Universal Digital Twin Architecture

WAREHOUSE TWIN AI Studio separates the **shared 3D Digital Twin Core Engine** from **sector-specific domain templates**, enabling a single codebase to power 8 physical-operations industries without duplicating Three.js / R3F or backend logic.

```mermaid
flowchart TB
    STUDIO["Universal Digital Twin Studio (Next.js 14 + R3F)"] --> CORE["Shared 3D Engine (InstancedMesh, Camera Rig, Layers, Journey)"]
    STUDIO --> TPL["Sector Template Registry (8 Independent Templates)"]
    STUDIO -->|"Authorized REST /api/v1 + WS /ws/live"| API["FastAPI Modular Monolith"]
    API --> SECT["/api/v1/sectors Registry"]
    API --> TWIN["/api/v1/digital-twin + LayoutDrafts + Safety"]
    API --> WMS["Inventory Ledger + Orders + WMS V2.0"]
    API --> SIM["Fleet Sim + Multi-Seed What-If"]
    API --> AI["AI Assistant + AI Intelligence"]
    API --> IOT["IoT Telemetry & Alerting"]
```

## Core Guarantees
1. **Zero Direct DB Access from 3D:** All 3D scene data flows exclusively through RBAC-protected, tenant-isolated REST & WebSocket endpoints.
2. **Truthful Telemetry Status:** `LIVE` badge renders strictly when real connected IoT devices (`telemetry_connected=true && status="online"`) exist; otherwise `NO LIVE SENSORS` or `SIMULATION` is shown.
3. **Non-Destructive Simulation:** `SIMULATE` mode and AI What-If scenarios never mutate live operational balances or rack coordinates unless a `LayoutDraft` is explicitly validated and approved.
4. **Performance Architecture:** `InstancedMesh` GPU batching, GPU Quality Tiers (`low/medium/high` controlling DPR and shadow maps), 2D SVG fallback, and verified 50,000-location aggregation.
