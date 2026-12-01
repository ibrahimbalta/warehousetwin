# BAYTWIN — OPERATIONAL WORKFLOW AUDIT (PHASE 1)

**Inspected Modules & Screens:**
- `inventory/`, `orders/`, `wms_v2/`, `warehouses/`, `iot/`, `billing/`
- `/dashboard`, `/warehouses`, `/locations`, `/products`, `/inventory`, `/orders`, `/inbound`, `/outbound`, `/pick-pack`, `/scanner`, `/wms-operations`, `/reports`, `/simulation`, `/settings`, `/team`, `/billing`, `/notifications`

---

## 1. End-to-End Business Workflow Classification

| Workflow | Status | Backend Persistence & Validation | Frontend UI | Gaps |
|---|---|---|---|---|
| **1. Receiving → Putaway → Ledger Update** | `COMPLETE` | Transactional `apply_stock_movement`, append-only `inventory_movements`, optimistic lock (409), audit log, WS event. | `/inbound`, `/inventory`, `/scanner` | Missing dedicated QC Inspection hold/release step between Receiving and Putaway. |
| **2. Order → Allocation → Pick/Pack → Shipping** | `COMPLETE` | `orders`, `order_lines`, `pick_lists`, `shipments`, OR-Tools route optimization (`/routing/optimize`). | `/orders`, `/outbound`, `/pick-pack` | Missing printable Packing Slip PDF and carrier label integration. |
| **3. Handheld Barcode Scan & Label Print** | `COMPLETE` | `GET /wms/scan/{code}` (product/bin/serial) + `POST /inventory/movements`. | `/scanner` (mobile/RF ready + SVG barcode + Zebra ZPL II) | No native camera QR/barcode decoder yet (works with USB/BT scanner guns + manual input). |
| **4. Cycle Counting & Variance Reconciliation** | `COMPLETE` | `POST /wms/cycle-counts`, `POST /complete` auto-posts ledger adjustments + audit log. | `/wms-operations` (Cycle Counts tab) | Complete for warehouse bins. |
| **5. FEFO Batch & Expiry Management** | `PARTIAL` | `GET /wms/batches-fefo` sorts batches by earliest expiry. | `/wms-operations` (FEFO tab) | Missing UI modal to create/receive new lot/batch numbers directly from `/inbound` or `/wms-operations`. |
| **6. Inter-Warehouse In-Transit Transfers** | `COMPLETE` | `POST /wms/in-transit-transfers` (`transfer_out`) → `POST /receive` (`transfer_in`). | `/wms-operations` (Transfers tab) | Complete. |
| **7. Unified Approval Queue** | `COMPLETE` | `POST /wms/approvals`, `POST /decide` (auto-creates Inbound PO on `purchase_order` approval + audit). | `/wms-operations` (Approvals tab) | Complete. |
| **8. Returns (RMA) Workflow** | `MISSING` | No dedicated RMA/Return inspection & restock/scrap flow yet. | None | Planned for Phase 4. |
| **9. Manufacturing (Work Orders, Downtime, OEE)** | `MISSING` | Sector metadata only; no persistent `machines`, `work_orders`, or `downtime_events` tables. | Sector preview only | Planned for Phase 4. |
| **10. Automotive Service (Bays, Lifts, Vehicles)** | `MISSING` | Sector metadata only; no persistent service job cards or vehicle records. | Sector preview only | Planned for Phase 4. |
| **11. Billing & Subscriptions** | `PARTIAL` | `subscriptions`, `billing_invoices`, plan limit enforcement (`enforce_user_limit`, `consume_ai_quota`). | `/billing` | Internal ledger only; Stripe Checkout / Webhook not connected to live Stripe account. |
| **12. Guided First-Run Onboarding** | `MISSING` | New org starts empty. | None | Planned for Phase 2 (4-step setup wizard). |
