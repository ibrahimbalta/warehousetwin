export interface JourneyStage {
  id: string;
  index: number;
  name: string;
  shortName: string;
  description: string;
  color: string;
  wmsHref: string;
  wmsLabel: string;
  /** Normalized position [nx, nz] in 0..1 across warehouse length & width */
  normPos: [number, number];
}

export const JOURNEY_STAGES: JourneyStage[] = [
  {
    id: "receiving",
    index: 0,
    name: "Receiving Dock",
    shortName: "Receiving",
    description: "Inbound trucks unload pallets; barcodes are scanned and verified against purchase orders.",
    color: "#22d3ee",
    wmsHref: "/inbound",
    wmsLabel: "Open Inbound Operations",
    normPos: [0.12, 0.14],
  },
  {
    id: "quality_control",
    index: 1,
    name: "Quality Control",
    shortName: "QC Check",
    description: "Incoming lots undergo inspection, batch/expiry tagging (FEFO), and compliance verification.",
    color: "#38bdf8",
    wmsHref: "/inventory",
    wmsLabel: "Open Inventory & Batches",
    normPos: [0.28, 0.16],
  },
  {
    id: "storage",
    index: 2,
    name: "High-Bay Storage",
    shortName: "Storage",
    description: "Putaway assigns pallets to optimal rack bins tracked in the immutable inventory ledger.",
    color: "#3b82f6",
    wmsHref: "/locations",
    wmsLabel: "Open Storage Locations",
    normPos: [0.48, 0.48],
  },
  {
    id: "picking",
    index: 3,
    name: "Order Picking",
    shortName: "Picking",
    description: "Operators and AMRs follow OR-Tools optimized aisle routes to pick allocated order lines.",
    color: "#22c55e",
    wmsHref: "/pick-pack",
    wmsLabel: "Open Pick & Pack",
    normPos: [0.64, 0.56],
  },
  {
    id: "consolidation",
    index: 4,
    name: "Consolidation Conveyor",
    shortName: "Consolidation",
    description: "Multi-line customer orders converge via conveyor buffers before final packing.",
    color: "#eab308",
    wmsHref: "/orders",
    wmsLabel: "Open Orders",
    normPos: [0.76, 0.72],
  },
  {
    id: "packing",
    index: 5,
    name: "Packing Stations",
    shortName: "Packing",
    description: "Items are boxed, weighed, labeled with carrier barcodes, and verified for shipment.",
    color: "#f97316",
    wmsHref: "/pick-pack",
    wmsLabel: "Open Packing Queue",
    normPos: [0.84, 0.82],
  },
  {
    id: "outbound",
    index: 6,
    name: "Outbound Dispatch",
    shortName: "Outbound",
    description: "Packed parcels stage at shipping docks for carrier handoff and live tracking.",
    color: "#a855f7",
    wmsHref: "/outbound",
    wmsLabel: "Open Outbound Operations",
    normPos: [0.9, 0.22],
  },
];

export function stageWorldPos(
  stage: JourneyStage,
  lengthM: number,
  widthM: number
): [number, number, number] {
  return [
    Number((stage.normPos[0] * lengthM).toFixed(2)),
    1.1,
    Number((stage.normPos[1] * widthM).toFixed(2)),
  ];
}
