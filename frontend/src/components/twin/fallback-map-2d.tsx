"use client";
import React from "react";
import type { TwinData, TwinRack } from "./warehouse-scene";

const ZONE_FILL: Record<string, string> = {
  storage: "rgba(59,130,246,0.12)",
  receiving: "rgba(34,211,238,0.14)",
  shipping: "rgba(168,85,247,0.14)",
  safety: "rgba(239,68,68,0.14)",
  picking: "rgba(34,197,94,0.14)",
};

export function FallbackMap2D({
  data,
  selectedRackId,
  onSelectRack,
  routePath,
}: {
  data: TwinData;
  selectedRackId: string | null;
  onSelectRack: (rack: TwinRack) => void;
  routePath?: [number, number, number][];
}) {
  const { length_m, width_m } = data.warehouse;
  const pad = 2;

  return (
    <div className="flex h-full w-full items-center justify-center bg-[#070b14] p-4">
      <svg
        viewBox={`${-pad} ${-pad} ${length_m + pad * 2} ${width_m + pad * 2}`}
        className="h-full w-full max-h-[560px]"
        role="img"
        aria-label="2D Warehouse Floor Map"
      >
        <rect x={0} y={0} width={length_m} height={width_m} fill="#0f172a" stroke="#1e293b" strokeWidth={0.3} />

        {data.zones.map((z) => (
          <g key={z.id}>
            <rect
              x={z.x}
              y={z.y}
              width={z.length_m}
              height={z.width_m}
              fill={ZONE_FILL[z.zone_type] || "rgba(30,64,175,0.12)"}
              stroke="#334155"
              strokeWidth={0.15}
              strokeDasharray="0.5 0.3"
            />
            <text x={z.x + 0.5} y={z.y + 1.2} fill="#94a3b8" fontSize={0.85} pointerEvents="none">
              {z.name.length > 22 ? `${z.name.slice(0, 20)}…` : z.name}
            </text>
          </g>
        ))}

        {data.racks.map((r) => {
          const isSelected = r.id === selectedRackId;
          return (
            <g key={r.id} onClick={() => onSelectRack(r)} className="cursor-pointer">
              <rect
                x={r.x}
                y={r.y}
                width={r.length_m}
                height={r.depth_m}
                fill={isSelected ? "#3b82f6" : r.color}
                stroke={isSelected ? "#ffffff" : "#0f172a"}
                strokeWidth={isSelected ? 0.25 : 0.1}
                rx={0.15}
              />
              <title>{`${r.code}: ${r.utilization_pct}% (${r.on_hand}/${r.total_capacity})`}</title>
            </g>
          );
        })}

        {routePath && routePath.length > 1 && (
          <polyline
            fill="none"
            stroke="#22d3ee"
            strokeWidth={0.35}
            strokeDasharray="0.8 0.4"
            pointerEvents="none"
            points={routePath.map((p) => `${p[0]},${p[1]}`).join(" ")}
          />
        )}

        {(data.forklifts || []).map((f) => (
          <circle
            key={f.id}
            cx={f.x}
            cy={f.y}
            r={0.8}
            fill={f.status === "online" ? "#f59e0b" : "#64748b"}
            stroke="#fff"
            strokeWidth={0.15}
          >
            <title>{`Forklift ${f.name} (${f.status})`}</title>
          </circle>
        ))}
      </svg>
    </div>
  );
}
