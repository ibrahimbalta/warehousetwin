export type SectorId =
  | "warehousing"
  | "manufacturing"
  | "ecommerce"
  | "retail"
  | "automotive"
  | "cold_storage"
  | "wholesale"
  | "construction";

export interface SectorTemplate {
  id: SectorId;
  name: string;
  shortName: string;
  accentColor: string;
  description: string;
  floors: string[];
  objectDefinitions: string[];
  kpiDefinitions: string[];
  workflows: string[];
  sensorTypes: string[];
  aiPrompts: string[];
}

export const SECTOR_TEMPLATES: Record<SectorId, SectorTemplate> = {
  warehousing: {
    id: "warehousing",
    name: "Logistics & Warehousing",
    shortName: "Warehousing",
    accentColor: "#38bdf8",
    description: "High-bay racks, pallets, forklifts, AMRs, receiving & shipping docks.",
    floors: ["Ground Floor", "Mezzanine"],
    objectDefinitions: ["High-Bay Rack", "Pallet", "Forklift", "AMR", "Dock Bay"],
    kpiDefinitions: ["Utilization %", "Inventory Units", "Picking Distance", "Order Completion"],
    workflows: ["Receiving", "QC Check", "Storage", "Picking", "Consolidation", "Packing", "Outbound"],
    sensorTypes: ["rfid", "scanner", "weight", "forklift"],
    aiPrompts: ["En dolu rafları göster", "Which products are below minimum stock?", "What is the shortest picking route?"],
  },
  manufacturing: {
    id: "manufacturing",
    name: "Manufacturing & Factory",
    shortName: "Manufacturing",
    accentColor: "#f97316",
    description: "Production lines, CNC stations, WIP buffers, downtime & OEE tracking.",
    floors: ["Shop Floor", "Upper Gantry"],
    objectDefinitions: ["Assembly Line", "CNC Machine", "WIP Buffer", "AGV Tugger", "QC Station"],
    kpiDefinitions: ["OEE %", "Line Throughput", "Downtime", "WIP Stock"],
    workflows: ["Raw Intake", "Kitting", "Machining", "Assembly", "QA Test", "Packaging", "Dispatch"],
    sensorTypes: ["temperature", "weight", "rfid"],
    aiPrompts: ["En yoğun bölgeleri göster", "Bu alanın kapasitesini yüzde 20 artırırsak ne olur?", "Which products are slow moving?"],
  },
  ecommerce: {
    id: "ecommerce",
    name: "E-commerce Fulfillment",
    shortName: "E-commerce",
    accentColor: "#a855f7",
    description: "High-speed picking, sortation conveyors, packing benches & returns.",
    floors: ["Pick Module L1", "Pick Module L2"],
    objectDefinitions: ["Pick Shelf", "Sortation Conveyor", "Pack Bench", "AMR", "Returns Desk"],
    kpiDefinitions: ["Orders/Hr", "SLA On-Time %", "Pick Accuracy", "Returns"],
    workflows: ["Inbound", "Putaway", "Wave Pick", "Sortation", "Packing", "Carrier Handoff", "Returns"],
    sensorTypes: ["scanner", "rfid", "weight"],
    aiPrompts: ["What is the shortest picking route?", "En dolu rafları göster", "Which products are below minimum stock?"],
  },
  retail: {
    id: "retail",
    name: "Retail & Supermarket",
    shortName: "Retail",
    accentColor: "#22c55e",
    description: "Sales aisles, display gondolas, backroom stock & replenishment.",
    floors: ["Sales Floor", "Backroom"],
    objectDefinitions: ["Display Gondola", "Checkout", "Backroom Rack", "Cold Display"],
    kpiDefinitions: ["Shelf Availability", "Stockouts", "Footfall Density", "Turnover"],
    workflows: ["Delivery", "Backroom QC", "Shelf Stock", "Customer Pick", "Checkout", "Replenish", "Audit"],
    sensorTypes: ["scanner", "temperature", "rfid"],
    aiPrompts: ["Which products are below minimum stock?", "Which products are slow moving?", "En dolu rafları göster"],
  },
  automotive: {
    id: "automotive",
    name: "Automotive & Service Centers",
    shortName: "Automotive",
    accentColor: "#ef4444",
    description: "Service bays, hydraulic lifts, diagnostic rigs & spare parts.",
    floors: ["Service Bays", "Parts Mezzanine"],
    objectDefinitions: ["Hydraulic Lift", "Service Bay", "Parts Rack", "Diagnostic Rig"],
    kpiDefinitions: ["Bay Utilization", "Work Orders", "Parts Fill Rate", "Turnaround"],
    workflows: ["Check-In", "Diagnostics", "Parts Pick", "Bay Service", "QA Test", "Detailing", "Handover"],
    sensorTypes: ["rfid", "scanner", "weight"],
    aiPrompts: ["En yoğun bölgeleri göster", "Which products are below minimum stock?", "Bu alanın kapasitesini yüzde 20 artırırsak ne olur?"],
  },
  cold_storage: {
    id: "cold_storage",
    name: "Cold Storage & Pharma",
    shortName: "Cold Storage",
    accentColor: "#06b6d4",
    description: "Temperature chambers (-25°C to +8°C), humidity telemetry & FEFO.",
    floors: ["Chilled (+4°C)", "Deep Freeze (-20°C)"],
    objectDefinitions: ["Insulated Rack", "Cold Chamber", "Temp Sensor", "Humidity Probe", "Airlock Dock"],
    kpiDefinitions: ["Thermal Compliance", "FEFO Expiry Risk", "Chamber Util %", "Temp Alerts"],
    workflows: ["Temp Dock", "Quarantine QC", "Cold Storage", "FEFO Pick", "Insulated Pack", "Cold Staging", "Reefer Ship"],
    sensorTypes: ["temperature", "humidity", "rfid"],
    aiPrompts: ["En dolu rafları göster", "Which products are below minimum stock?", "Bu alanın kapasitesini yüzde 20 artırırsak ne olur?"],
  },
  wholesale: {
    id: "wholesale",
    name: "Wholesale & Distribution",
    shortName: "Wholesale",
    accentColor: "#eab308",
    description: "Bulk pallet storage, cross-docking & regional hub distribution.",
    floors: ["Bulk Floor", "Cross-Dock Wing"],
    objectDefinitions: ["Bulk Rack", "Cross-Dock Lane", "Reach Truck", "Pallet Wrapper"],
    kpiDefinitions: ["Cross-Dock %", "Pallet Capacity", "In-Transit", "ABC Split"],
    workflows: ["Bulk Receive", "Pallet QC", "Bulk Storage", "Case Pick", "Palletize", "Staging", "Dispatch"],
    sensorTypes: ["forklift", "weight", "scanner"],
    aiPrompts: ["Which warehouse has the highest utilization?", "En dolu rafları göster", "What is the shortest picking route?"],
  },
  construction: {
    id: "construction",
    name: "Construction & Facilities",
    shortName: "Construction",
    accentColor: "#f59e0b",
    description: "Material yards, heavy equipment bays, tool cribs & safety perimeters.",
    floors: ["Main Yard", "Equipment Shed"],
    objectDefinitions: ["Cantilever Rack", "Material Bay", "Heavy Equipment", "Tool Crib"],
    kpiDefinitions: ["Yard Util %", "Equipment Ready", "Safety Clearances", "Burn Rate"],
    workflows: ["Site Delivery", "Spec Check", "Yard Storage", "Crew Issue", "Staging", "Transport", "Return"],
    sensorTypes: ["rfid", "weight", "temperature"],
    aiPrompts: ["En yoğun bölgeleri göster", "Bu alanın kapasitesini yüzde 20 artırırsak ne olur?", "Which products are below minimum stock?"],
  },
};

export const SECTOR_LIST: SectorTemplate[] = Object.values(SECTOR_TEMPLATES);
