"""Universal Sector Template Registry for WAREHOUSE TWIN AI Studio.

Decouples sector-specific domain semantics (zones, objects, KPIs, layers, workflows,
sensors, AI tools) from the shared 3D Digital Twin core engine.
"""

from __future__ import annotations

from typing import Any

SECTOR_TEMPLATES: dict[str, dict[str, Any]] = {
    "warehousing": {
        "id": "warehousing",
        "name": "Logistics & Warehousing",
        "short_name": "Warehousing",
        "accent_color": "#38bdf8",
        "description": "High-bay pallet storage, receiving/shipping docks, forklifts, AMRs, and order fulfillment.",
        "scene_config": {"floor_color": "#111827", "accent_trim": "#38bdf8", "default_floors": ["Ground Floor", "Mezzanine"]},
        "object_definitions": ["High-Bay Rack", "Pallet", "Forklift", "AMR", "Dock Bay", "Conveyor"],
        "kpi_definitions": ["Utilization %", "Inventory Units", "Picking Distance (m)", "Inbound/Outbound Completion"],
        "layer_definitions": ["capacity", "heatmap", "traffic", "safety"],
        "workflows": ["Receiving", "QC Check", "Storage", "Picking", "Consolidation", "Packing", "Outbound"],
        "sensor_definitions": ["rfid", "scanner", "weight", "forklift"],
        "ai_tools": ["get_low_stock_products", "get_warehouse_utilization", "get_shortest_picking_route", "forecast_demand"],
    },
    "manufacturing": {
        "id": "manufacturing",
        "name": "Manufacturing & Factory",
        "short_name": "Manufacturing",
        "accent_color": "#f97316",
        "description": "Production lines, CNC/assembly stations, WIP buffers, downtime monitoring, and OEE analytics.",
        "scene_config": {"floor_color": "#131722", "accent_trim": "#f97316", "default_floors": ["Shop Floor", "Upper Gantry"]},
        "object_definitions": ["Assembly Line", "CNC Machine", "WIP Buffer", "AGV Tugger", "QC Station"],
        "kpi_definitions": ["OEE %", "Line Throughput", "Unplanned Downtime", "WIP Inventory"],
        "layer_definitions": ["capacity", "heatmap", "traffic", "safety"],
        "workflows": ["Raw Material Intake", "Kitting", "Machining", "Assembly", "QA Test", "Packaging", "Dispatch"],
        "sensor_definitions": ["temperature", "weight", "rfid", "scanner"],
        "ai_tools": ["detect_anomalies", "get_warehouse_utilization", "forecast_demand"],
    },
    "ecommerce": {
        "id": "ecommerce",
        "name": "E-commerce Fulfillment",
        "short_name": "E-commerce",
        "accent_color": "#a855f7",
        "description": "High-velocity piece picking, sortation conveyors, packing benches, carrier dispatch, and returns.",
        "scene_config": {"floor_color": "#0f1424", "accent_trim": "#a855f7", "default_floors": ["Pick Module L1", "Pick Module L2"]},
        "object_definitions": ["Pick-to-Light Shelf", "Sortation Conveyor", "Pack Station", "AMR", "Returns Desk"],
        "kpi_definitions": ["Orders/Hour", "SLA On-Time %", "Pick Accuracy %", "Return Rate %"],
        "layer_definitions": ["capacity", "heatmap", "traffic", "safety"],
        "workflows": ["Inbound", "Putaway", "Wave Picking", "Sortation", "Packing", "Carrier Handoff", "Returns"],
        "sensor_definitions": ["scanner", "rfid", "weight"],
        "ai_tools": ["get_shortest_picking_route", "get_low_stock_products", "detect_anomalies"],
    },
    "retail": {
        "id": "retail",
        "name": "Retail & Supermarket",
        "short_name": "Retail",
        "accent_color": "#22c55e",
        "description": "Sales floor aisles, display gondolas, backroom stock, replenishment, and customer traffic density.",
        "scene_config": {"floor_color": "#101b1e", "accent_trim": "#22c55e", "default_floors": ["Sales Floor", "Backroom"]},
        "object_definitions": ["Display Gondola", "Checkout Lane", "Backroom Rack", "Cold Display", "POS Terminal"],
        "kpi_definitions": ["Shelf Availability %", "Stockout Alerts", "Footfall Density", "Turnover"],
        "layer_definitions": ["capacity", "heatmap", "traffic", "safety"],
        "workflows": ["Delivery", "Backroom Check", "Shelf Stocking", "Customer Pick", "Checkout", "Replenish", "Audit"],
        "sensor_definitions": ["scanner", "temperature", "rfid"],
        "ai_tools": ["get_low_stock_products", "get_slow_moving_products", "forecast_demand"],
    },
    "automotive": {
        "id": "automotive",
        "name": "Automotive & Service Centers",
        "short_name": "Automotive",
        "accent_color": "#ef4444",
        "description": "Service bays, hydraulic lifts, diagnostic stations, spare parts warehouse, and work orders.",
        "scene_config": {"floor_color": "#18181b", "accent_trim": "#ef4444", "default_floors": ["Service Bay Floor", "Parts Mezzanine"]},
        "object_definitions": ["Hydraulic Lift", "Service Bay", "Parts Rack", "Diagnostic Rig", "Vehicle Slot"],
        "kpi_definitions": ["Bay Utilization %", "Active Work Orders", "Parts Fill Rate %", "Avg Turnaround"],
        "layer_definitions": ["capacity", "heatmap", "traffic", "safety"],
        "workflows": ["Check-In", "Diagnostics", "Parts Pick", "Bay Service", "QA Road Test", "Detailing", "Handover"],
        "sensor_definitions": ["rfid", "scanner", "weight"],
        "ai_tools": ["get_low_stock_products", "get_warehouse_utilization", "detect_anomalies"],
    },
    "cold_storage": {
        "id": "cold_storage",
        "name": "Cold Storage & Pharma",
        "short_name": "Cold Storage",
        "accent_color": "#06b6d4",
        "description": "Temperature-controlled chambers (-25°C to +8°C), humidity telemetry, FEFO expiry, and cold-chain alerts.",
        "scene_config": {"floor_color": "#082032", "accent_trim": "#06b6d4", "default_floors": ["Chilled Zone (+4°C)", "Deep Freeze (-20°C)"]},
        "object_definitions": ["Insulated Rack", "Cold Chamber", "Temp Sensor", "Humidity Probe", "Airlock Dock"],
        "kpi_definitions": ["Thermal Compliance %", "FEFO Expiry Risk", "Chamber Utilization %", "Active Temp Alerts"],
        "layer_definitions": ["capacity", "heatmap", "traffic", "safety"],
        "workflows": ["Temp Check Dock", "Quarantine QC", "Cold Storage", "FEFO Pick", "Insulated Pack", "Cold Staging", "Reefer Dispatch"],
        "sensor_definitions": ["temperature", "humidity", "rfid"],
        "ai_tools": ["detect_anomalies", "get_low_stock_products", "get_warehouse_utilization"],
    },
    "wholesale": {
        "id": "wholesale",
        "name": "Wholesale & Distribution",
        "short_name": "Wholesale",
        "accent_color": "#eab308",
        "description": "Bulk pallet cross-docking, regional hub distribution, multi-warehouse transfers, and volume pricing.",
        "scene_config": {"floor_color": "#141824", "accent_trim": "#eab308", "default_floors": ["Bulk Floor", "Cross-Dock Wing"]},
        "object_definitions": ["Bulk Pallet Rack", "Cross-Dock Lane", "Reach Truck", "Pallet Wrapper", "Loading Bay"],
        "kpi_definitions": ["Cross-Dock Ratio %", "Pallet Capacity", "In-Transit Transfers", "ABC Value Split"],
        "layer_definitions": ["capacity", "heatmap", "traffic", "safety"],
        "workflows": ["Bulk Receiving", "Pallet QC", "Bulk Storage", "Case Pick", "Palletize", "Staging", "Regional Dispatch"],
        "sensor_definitions": ["forklift", "weight", "scanner"],
        "ai_tools": ["get_warehouse_utilization", "forecast_demand", "get_shortest_picking_route"],
    },
    "construction": {
        "id": "construction",
        "name": "Construction & Facilities",
        "short_name": "Construction",
        "accent_color": "#f59e0b",
        "description": "Material yards, heavy equipment bays, tool cribs, site safety zones, and project staging.",
        "scene_config": {"floor_color": "#1c1917", "accent_trim": "#f59e0b", "default_floors": ["Main Yard", "Equipment Shed"]},
        "object_definitions": ["Cantilever Rack", "Material Bay", "Heavy Equipment", "Tool Crib", "Safety Perimeter"],
        "kpi_definitions": ["Yard Utilization %", "Equipment Readiness", "Safety Clearances", "Material Burn Rate"],
        "layer_definitions": ["capacity", "heatmap", "traffic", "safety"],
        "workflows": ["Site Delivery", "Spec Inspection", "Yard Storage", "Crew Issue", "Staging", "Site Transport", "Return"],
        "sensor_definitions": ["rfid", "weight", "temperature"],
        "ai_tools": ["get_low_stock_products", "detect_anomalies", "get_warehouse_utilization"],
    },
}


def list_sector_templates() -> list[dict[str, Any]]:
    return list(SECTOR_TEMPLATES.values())


def get_sector_template(sector_id: str) -> dict[str, Any] | None:
    return SECTOR_TEMPLATES.get(sector_id)
