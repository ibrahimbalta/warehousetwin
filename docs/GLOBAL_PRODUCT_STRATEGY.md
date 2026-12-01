# BayTwin — Global Product Strategy (`GLOBAL_PRODUCT_STRATEGY.md`)

**Product:** BayTwin — AI-Powered Warehouse Operating System  
**Global Positioning:** *"The Operating System for Every Warehouse."*

---

## 1. Strategic Architecture: Universal Core + 18 Configurable Industry Packs

BayTwin solves the classic WMS dilemma (rigid SMB tools vs. 12-month enterprise ERP rollouts) through a **two-layer platform**:

1. **Universal WMS Core (Shared by All Customers):**
   - Multi-warehouse spatial hierarchy (`Zone → Aisle → Rack → Shelf → Bin`)
   - Immutable inventory ledger, receiving, putaway, picking, packing, shipping, returns, cycle counting
   - Real-time 3D Digital Twin & Floorplan→3D generator
   - Handheld barcode/QR scanning & A4/thermal label printing
   - Grounded AI Assistant & OR-Tools optimization engine
   - Simple (SMB) vs. Enterprise (Pro) workspace mode

2. **18 Configurable Industry Intelligence Packs (Activated per Tenant):**

| # | Industry Market | Key Pack Capabilities |
|---|---|---|
| 1 | **Automotive & Spare Parts** | OEM & equivalent part cross-reference search, vehicle/engine compatibility, kit/set BOM, bin/drawer picking |
| 2 | **E-Commerce & Fulfillment** | Multi-channel marketplace sync, wave/batch picking, high-velocity returns (RMA), parcel label automation |
| 3 | **Retail & Wholesale Distribution** | Color/size/style variants, carton-to-each replenishment, store allocation & reverse-order truck loading |
| 4 | **Manufacturing & Industrial** | Raw material → WIP → finished goods, BOM kitting, production line replenishment, OEE & downtime linkage |
| 5 | **Food & Beverage** | FEFO, shelf-life % rules, SKT 3D color heatmap, quality release/block (`SRB/BLK`), lot traceability |
| 6 | **Pharmaceutical & Medical** | Strict batch/serial traceability, recall impact lookup, controlled-zone locks, audit-ready electronic logs |
| 7 | **Cold Storage & Temperature-Controlled** | Multi-zone `-25°C to +8°C` IoT telemetry alerts, door-open exposure tracking, FEFO enforcement |
| 8 | **Chemical & Hazardous (ADR)** | Hazard class tagging, incompatible-material rack segregation rules, SDS/MSDS document storage |
| 9 | **Construction & Building Materials** | Multi-UoM (`m² ↔ box ↔ pallet`, `kg ↔ bar`), tile caliber/tone lot matching, indoor + outdoor yard zones, breakage scrap |
| 10 | **Agriculture & Machinery** | Seasonal surge forecasting, bulk + spare parts hybrid storage, outdoor equipment bays |
| 11 | **Electronics & Technology** | Mandatory serial/IMEI scan-in/scan-out, warranty tracking, ESD-safe zone tagging |
| 12 | **Textile & Apparel** | Size/color/season matrix SKUs, hanging garment vs. flat-pack zones, seasonal dead-stock alerts |
| 13 | **Furniture & Home Furnishing** | Oversized multi-box SKUs (1 sofa = 3 boxes), dimensional volume checks, white-glove delivery staging |
| 14 | **Third-Party Logistics (3PL)** | Multi-client inventory isolation, pallet-day & handling billing events, client read-only portal |
| 15 | **Ports, Shipping & Container Terminals** | Container/yard slot grid modeling, gate-in/gate-out dwell time tracking, customs hold (`BLK`) zones |
| 16 | **Aerospace & Aviation Parts** | Serialized component lifecycle, certificate/traceability attachment, shelf-life sealants/consumables |
| 17 | **Mining & Heavy Industry** | Heavy-weight rack restrictions (`max_weight_kg`), critical MRO spare-part min-stock protection |
| 18 | **Public Sector & Institutional** | Multi-approval requisition workflows, strict budget/audit trails, asset custody tracking |

---

## 2. SaaS Packaging & Commercial Go-To-Market

| Tier | Target Segment | Key Entitlements |
|---|---|---|
| **Starter** | Small shops, e-commerce, KOBİ (1 warehouse, ≤5 users) | Simple Mode, 3D Twin (up to 1,000 bins), Barcode Scanner & Label Printing, CSV/Excel Import/Export, Quick Stock & Replenishment |
| **Professional** | Growing distributors, spare parts, manufacturers (≤3 warehouses) | Full WMS (Orders, Pick/Pack, Cycle Counts), 1 Industry Pack, AI Assistant, Auto-Replenishment PO, REST API & Webhooks |
| **Business** | Multi-warehouse regional operators & 3PLs (≤10 warehouses) | All Industry Packs, Pro Dynamic AI Reslotting, What-If Simulation, ERP Connectors (Odoo/Logo/Mikro/Shopify), IoT Telemetry |
| **Enterprise** | Large 3PLs, FMCG, global supply chains (Unlimited) | SAP/Oracle/Dynamics Connectors, 3PL Client Billing, Enterprise SSO (SAML/OIDC), Dedicated SLA, Data Residency & Custom Workflows |

---

## 3. 10-Minute Self-Service Onboarding Funnel

1. Create Organization → 2. Choose Industry Pack & Scale Preset (100 m² → 10,000 m²) → 3. Upload Floorplan (`Plan→3D`) or Auto-Generate Racks → 4. Download Sample CSV & Import Product Catalog → 5. Print Rack/Product Barcodes → 6. Perform First Scan/Receipt → 7. Live 3D Digital Twin & AI Copilot active on Day 1.
