# Sector Template System

**Backend:** `backend/app/modules/sectors/templates.py` & `router.py` (`GET /api/v1/sectors`, `GET /api/v1/sectors/{sector_id}`)
**Frontend:** `frontend/src/lib/sector-templates.ts`

## Supported Enterprise Sectors (8)

| ID | Sector | Accent | Floors | Primary Workflows (7 Stages) |
| --- | --- | --- | --- | --- |
| `warehousing` | Logistics & Warehousing | `#38bdf8` | Ground Floor, Mezzanine | Receiving → QC Check → Storage → Picking → Consolidation → Packing → Outbound |
| `manufacturing` | Manufacturing & Factory | `#f97316` | Shop Floor, Upper Gantry | Raw Intake → Kitting → Machining → Assembly → QA Test → Packaging → Dispatch |
| `ecommerce` | E-commerce Fulfillment | `#a855f7` | Pick Module L1, L2 | Inbound → Putaway → Wave Pick → Sortation → Packing → Carrier Handoff → Returns |
| `retail` | Retail & Supermarket | `#22c55e` | Sales Floor, Backroom | Delivery → Backroom QC → Shelf Stock → Customer Pick → Checkout → Replenish → Audit |
| `automotive` | Automotive & Service Centers | `#ef4444` | Service Bays, Parts Mezzanine | Check-In → Diagnostics → Parts Pick → Bay Service → QA Test → Detailing → Handover |
| `cold_storage` | Cold Storage & Pharma | `#06b6d4` | Chilled (+4°C), Deep Freeze (-20°C) | Temp Dock → Quarantine QC → Cold Storage → FEFO Pick → Insulated Pack → Cold Staging → Reefer Ship |
| `wholesale` | Wholesale & Distribution | `#eab308` | Bulk Floor, Cross-Dock Wing | Bulk Receive → Pallet QC → Bulk Storage → Case Pick → Palletize → Staging → Dispatch |
| `construction` | Construction & Facilities | `#f59e0b` | Main Yard, Equipment Shed | Site Delivery → Spec Check → Yard Storage → Crew Issue → Staging → Transport → Return |

## Adding a New Sector
Add one entry to `SECTOR_TEMPLATES` in `backend/app/modules/sectors/templates.py` and `frontend/src/lib/sector-templates.ts`. No changes to the 3D WebGL engine, camera rig, or WMS backend are required.
