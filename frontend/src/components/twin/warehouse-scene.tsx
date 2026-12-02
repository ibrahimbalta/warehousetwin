"use client";
import React, { useRef, useMemo, useEffect } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls, PerspectiveCamera, Line, Text } from "@react-three/drei";
import * as THREE from "three";
import { JOURNEY_STAGES, stageWorldPos, type JourneyStage } from "./journey-stages";

export type CameraPreset = "iso" | "top" | "front" | "side";
export type ViewScope = "exterior" | "interior";
export type QualityTier = "low" | "medium" | "high";
export type SceneLayerMode = "capacity" | "heatmap" | "traffic" | "expiry";

export const EXPIRY_COLORS: Record<string, string> = {
  expired: "#ef4444",
  exp_0_30d: "#f97316",
  exp_31_90d: "#eab308",
  exp_90_plus: "#22c55e",
  blocked: "#a855f7",
  no_expiry: "#94a3b8",
  empty: "#64748b",
};

export interface SimFleetRobot {
  id: string;
  name: string;
  x: number;
  y: number;
  battery_pct: number;
  state: string;
  path?: number[][];
}

export interface TwinItem {
  product_id: string;
  sku: string;
  product_name: string;
  unit: string;
  batch_number?: string | null;
  expires_on?: string | null;
  days_to_expiry?: number | null;
  expiry_status?: string;
  quality_status?: "released" | "blocked";
  quantity_on_hand: number;
  quantity_reserved: number;
  quantity_available: number;
  last_movement_at?: string | null;
  bin_code?: string;
}

export interface TwinRack {
  id: string;
  code: string;
  aisle_id?: string | null;
  aisle_code?: string | null;
  x: number;
  y: number;
  length_m: number;
  depth_m: number;
  height_m: number;
  bin_count: number;
  total_capacity: number;
  on_hand: number;
  reserved: number;
  utilization_pct: number;
  status: string;
  expiry_status?: string;
  alarm_type?: "expired" | "blocked" | "exp_soon" | "overcapacity" | "low_stock" | null;
  color: string;
  highlighted: boolean;
  items: TwinItem[];
}

export interface TwinZone {
  id: string;
  code: string;
  name: string;
  zone_type: string;
  x: number;
  y: number;
  length_m: number;
  width_m: number;
  utilization_pct: number;
  on_hand?: number;
  capacity?: number;
  released_count?: number;
  blocked_count?: number;
  items?: TwinItem[];
}

export interface TwinAisle {
  id: string;
  zone_id: string;
  code: string;
  x: number;
  y_start: number;
  y_end: number;
  width_m: number;
}

export interface ExpirySummary {
  expired: number;
  exp_0_30d: number;
  exp_31_90d: number;
  exp_90_plus: number;
  blocked: number;
  no_expiry: number;
  total_lots: number;
}

export interface DigitalObjectItem {
  id: string;
  organization_id: string;
  warehouse_id: string;
  code: string;
  name: string;
  object_type: string;
  sector_id: string;
  x: number;
  y: number;
  z: number;
  rotation_deg: number;
  length_m: number;
  width_m: number;
  height_m: number;
  status: string;
  data_source: string;
  config: Record<string, unknown>;
  updated_at?: string | null;
}

export interface TwinAlert {
  rack_id: string;
  rack_code: string;
  alarm_type: "expired" | "blocked" | "exp_soon" | "overcapacity" | "low_stock";
  x: number;
  y: number;
  height_m: number;
  utilization_pct: number;
}

export interface TwinData {
  warehouse: {
    id: string;
    code: string;
    name: string;
    length_m: number;
    width_m: number;
    height_m: number;
    utilization_pct: number;
  };
  zones: TwinZone[];
  aisles?: TwinAisle[];
  racks: TwinRack[];
  bins: { id: string; code: string; highlighted: boolean; on_hand: number }[];
  forklifts: { id: string; name: string; x: number; y: number; status: string }[];
  digital_objects?: DigitalObjectItem[];
  expiry_summary?: ExpirySummary;
  alerts?: TwinAlert[];
  matched_bin_ids: string[];
}

const ALARM_COLORS: Record<string, string> = {
  expired: "#ef4444",
  blocked: "#a855f7",
  exp_soon: "#f97316",
  overcapacity: "#f97316",
  low_stock: "#eab308",
};

/** 3D Pulsing Alarm Beacons for racks with expired SKT, QC block, low stock, or >=90% overcapacity */
function PulsingAlarmBeacons({
  racks,
  onSelectRack,
}: {
  racks: TwinRack[];
  onSelectRack: (r: TwinRack) => void;
}) {
  const alarmed = useMemo(() => racks.filter((r) => Boolean(r.alarm_type)), [racks]);
  const groupRef = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (!groupRef.current) return;
    const pulse = 0.5 + 0.5 * Math.sin(clock.getElapsedTime() * 5.0);
    groupRef.current.children.forEach((child) => {
      const shell = child.getObjectByName("alarm-shell") as THREE.Mesh | undefined;
      if (shell && shell.material instanceof THREE.MeshStandardMaterial) {
        shell.material.opacity = 0.14 + pulse * 0.34;
        shell.material.emissiveIntensity = 0.4 + pulse * 1.4;
      }
      const orb = child.getObjectByName("alarm-orb") as THREE.Mesh | undefined;
      if (orb) {
        const s = 0.85 + pulse * 0.45;
        orb.scale.set(s, s, s);
      }
    });
  });

  if (alarmed.length === 0) return null;

  return (
    <group ref={groupRef}>
      {alarmed.map((r) => {
        const col = ALARM_COLORS[r.alarm_type || "expired"] || "#ef4444";
        const cx = r.x + r.length_m / 2;
        const cz = r.y + r.depth_m / 2;
        return (
          <group
            key={r.id}
            onClick={(e) => {
              e.stopPropagation();
              onSelectRack(r);
            }}
          >
            <mesh name="alarm-shell" position={[cx, r.height_m / 2, cz]}>
              <boxGeometry args={[r.length_m + 0.16, r.height_m + 0.12, r.depth_m + 0.16]} />
              <meshStandardMaterial
                color={col}
                emissive={col}
                emissiveIntensity={1.0}
                transparent
                opacity={0.3}
                depthWrite={false}
              />
            </mesh>
            <mesh name="alarm-orb" position={[cx, r.height_m + 0.85, cz]}>
              <sphereGeometry args={[0.38, 12, 12]} />
              <meshStandardMaterial color={col} emissive={col} emissiveIntensity={1.6} />
            </mesh>
          </group>
        );
      })}
    </group>
  );
}

/** Suspended Industrial Aisle Overhead Signboards (like real Amazon/DHL/3PL corridors) */
function AisleOverheadSigns({ aisles }: { aisles?: TwinAisle[] }) {
  if (!aisles || aisles.length === 0) return null;
  return (
    <group>
      {aisles.map((a) => {
        const signZ = Math.min(a.y_start, a.y_end) - 0.6;
        return (
          <group key={a.id} position={[a.x, 4.9, signZ]}>
            <mesh castShadow>
              <boxGeometry args={[2.1, 0.72, 0.14]} />
              <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.4} />
            </mesh>
            <mesh position={[0, 0.38, 0]}>
              <boxGeometry args={[2.16, 0.08, 0.16]} />
              <meshStandardMaterial color="#f59e0b" roughness={0.4} />
            </mesh>
            <Text
              position={[0, 0, 0.09]}
              fontSize={0.36}
              color="#ffffff"
              anchorX="center"
              anchorY="middle"
              fontWeight="bold"
            >
              {a.code}
            </Text>
          </group>
        );
      })}
    </group>
  );
}

export interface PlacementToolSpec {
  id: string;
  kind: "rack" | "object";
  objectType?: string;
  label: string;
  length_m: number;
  depth_m: number;
  height_m: number;
  color: string;
}

/** Interactive 1m-grid-snapped 3D Floor Build Plane with glowing Ghost Preview (Sims / SimCity style!) */
function FloorBuildPlane({
  length,
  width,
  tool,
  onPlace,
}: {
  length: number;
  width: number;
  tool: PlacementToolSpec;
  onPlace: (x: number, y: number) => void;
}) {
  const [hoverPos, setHoverPos] = React.useState<[number, number] | null>(null);

  const snap = (pt: THREE.Vector3): [number, number] => {
    const sx = Math.min(Math.max(1, Math.round(pt.x - tool.length_m / 2)), Math.max(1, Math.floor(length - tool.length_m - 0.5)));
    const sz = Math.min(Math.max(1, Math.round(pt.z - tool.depth_m / 2)), Math.max(1, Math.floor(width - tool.depth_m - 0.5)));
    return [sx, sz];
  };

  return (
    <group>
      <mesh
        position={[length / 2, 0.04, width / 2]}
        rotation={[-Math.PI / 2, 0, 0]}
        onPointerMove={(e: ThreeEvent<PointerEvent>) => {
          e.stopPropagation();
          setHoverPos(snap(e.point));
        }}
        onPointerOut={() => setHoverPos(null)}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          const [sx, sz] = snap(e.point);
          onPlace(sx, sz);
        }}
      >
        <planeGeometry args={[length, width]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
      {hoverPos && (
        <group position={[hoverPos[0] + tool.length_m / 2, tool.height_m / 2, hoverPos[1] + tool.depth_m / 2]}>
          <mesh>
            <boxGeometry args={[tool.length_m, tool.height_m, tool.depth_m]} />
            <meshStandardMaterial
              color={tool.color}
              emissive={tool.color}
              emissiveIntensity={0.65}
              transparent
              opacity={0.42}
              depthWrite={false}
            />
          </mesh>
          <mesh position={[0, -tool.height_m / 2 + 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <planeGeometry args={[tool.length_m + 0.25, tool.depth_m + 0.25]} />
            <meshBasicMaterial color="#22c55e" transparent opacity={0.45} side={THREE.DoubleSide} />
          </mesh>
        </group>
      )}
    </group>
  );
}

const ZONE_COLORS: Record<string, string> = {
  storage: "#3b82f6",
  receiving: "#22d3ee",
  shipping: "#a855f7",
  safety: "#ef4444",
  picking: "#22c55e",
};

/** Architectural Exterior Environment: roads, parking lot, trucks, dock bays, streetlights, building shell & brand sign */
function WarehouseExterior({
  length,
  width,
  height,
  showShell,
  accentColor = "#38bdf8",
  lightMode = false,
}: {
  length: number;
  width: number;
  height: number;
  showShell: boolean;
  accentColor?: string;
  lightMode?: boolean;
}) {
  const cx = length / 2;
  const cz = width / 2;
  const wallColor = lightMode ? "#f8fafc" : "#1e293b";
  const roofColor = lightMode ? "#475569" : "#0f172a";
  const groundColor = lightMode ? "#e2e8f0" : "#0b1120";
  const asphaltColor = lightMode ? "#cbd5e1" : "#182234";
  const parkingColor = lightMode ? "#d1d9e6" : "#162032";
  const floorColor = lightMode ? "#f8fafc" : "#111827";
  const laneColor = lightMode ? "#ffffff" : "#475569";
  const trimColor = lightMode ? "#2563eb" : accentColor;

  const colCount = Math.max(3, Math.min(8, Math.round(length / 10)));
  const colPositions = Array.from({ length: colCount }, (_, i) => (i / (colCount - 1)) * length);

  return (
    <group>
      {/* Clean Studio Backdrop Ground */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.06, cz]} receiveShadow>
        <planeGeometry args={[length + 70, width + 70]} />
        <meshStandardMaterial color={lightMode ? "#e8edf3" : "#060a14"} roughness={0.95} />
      </mesh>

      {/* Paved Concrete Loading Apron in front of Dock Bays */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.03, -6.5]} receiveShadow>
        <planeGeometry args={[length + 6, 13]} />
        <meshStandardMaterial color={lightMode ? "#d7dfe8" : "#111827"} roughness={0.88} />
      </mesh>

      {/* Polished Industrial Epoxy Warehouse Floor Slab */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, -0.01, cz]} receiveShadow>
        <planeGeometry args={[length + 0.6, width + 0.6]} />
        <meshStandardMaterial color={lightMode ? "#f8fafc" : "#0f172a"} roughness={0.45} metalness={0.08} />
      </mesh>

      {/* Subtle Safety Perimeter Walkway Lines (Real Logistics Standard) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, 0.006, 1.1]}>
        <planeGeometry args={[Math.max(4, length - 2), 0.1]} />
        <meshStandardMaterial color="#f59e0b" roughness={0.6} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[cx, 0.006, width - 1.1]}>
        <planeGeometry args={[Math.max(4, length - 2), 0.1]} />
        <meshStandardMaterial color="#f59e0b" roughness={0.6} />
      </mesh>

      {/* 3 Realistic Loading Dock Bays (Roll-up Shutters, Dock Levelers, Wheel Guides & Signage) */}
      {[0.2, 0.5, 0.8].map((frac, idx) => {
        const tx = frac * length;
        return (
          <group key={idx} position={[tx, 0, -0.18]}>
            {/* Recessed Dock Leveler Plate */}
            <mesh position={[0, 0.015, 0.6]} rotation={[-Math.PI / 2, 0, 0]}>
              <planeGeometry args={[2.8, 1.4]} />
              <meshStandardMaterial color="#64748b" roughness={0.5} metalness={0.4} />
            </mesh>
            {/* Dock Door Frame & Sectional Shutter */}
            <mesh position={[0, 1.75, 0]} castShadow>
              <boxGeometry args={[3.2, 3.5, 0.24]} />
              <meshStandardMaterial color="#334155" roughness={0.45} metalness={0.35} />
            </mesh>
            <mesh position={[0, 1.75, -0.14]}>
              <boxGeometry args={[2.8, 3.1, 0.06]} />
              <meshStandardMaterial color={lightMode ? "#e2e8f0" : "#1e293b"} roughness={0.55} metalness={0.25} />
            </mesh>
            {/* Dock Canopy / Awning */}
            <mesh position={[0, 3.65, -0.65]} castShadow>
              <boxGeometry args={[3.6, 0.14, 1.1]} />
              <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.5} />
            </mesh>
            {/* Yellow Safety Wheel Guides on Apron */}
            {[-1.55, 1.55].map((gx, gi) => (
              <mesh key={gi} position={[gx, 0.08, -2.6]} castShadow>
                <boxGeometry args={[0.14, 0.16, 4.2]} />
                <meshStandardMaterial color="#eab308" roughness={0.45} />
              </mesh>
            ))}
            {/* Dock Gate Number Badge */}
            <Text
              position={[0, 3.95, -0.25]}
              rotation={[0, Math.PI, 0]}
              fontSize={0.55}
              color={lightMode ? "#0f172a" : "#f8fafc"}
              anchorX="center"
              anchorY="middle"
            >
              {`R${idx + 1}`}
            </Text>
          </group>
        );
      })}

      {/* Realistic Perimeter Steel I-Beam Columns (Architectural Depth) */}
      {colPositions.map((xPos, i) => (
        <React.Fragment key={`col-${i}`}>
          <mesh position={[xPos, showShell ? height / 2 : 1.9, width + 0.18]} castShadow>
            <boxGeometry args={[0.28, showShell ? height : 3.8, 0.28]} />
            <meshStandardMaterial color="#334155" roughness={0.4} metalness={0.6} />
          </mesh>
          <mesh position={[xPos, showShell ? height / 2 : 1.9, -0.18]} castShadow>
            <boxGeometry args={[0.28, showShell ? height : 3.8, 0.28]} />
            <meshStandardMaterial color="#334155" roughness={0.4} metalness={0.6} />
          </mesh>
        </React.Fragment>
      ))}

      {/* Sleek Architectural Cutaway Perimeter Walls (Interior Mode) */}
      <mesh position={[cx, 0.45, width + 0.2]}>
        <boxGeometry args={[length + 0.6, 0.9, 0.24]} />
        <meshStandardMaterial color={lightMode ? "#cbd5e1" : "#334155"} roughness={0.55} />
      </mesh>
      <mesh position={[cx, 2.2, width + 0.2]}>
        <boxGeometry args={[length + 0.4, 2.6, 0.08]} />
        <meshStandardMaterial color="#94a3b8" transparent opacity={0.14} roughness={0.2} metalness={0.3} />
      </mesh>
      <mesh position={[-0.2, 0.45, cz]}>
        <boxGeometry args={[0.24, 0.9, width + 0.6]} />
        <meshStandardMaterial color={lightMode ? "#cbd5e1" : "#334155"} roughness={0.55} />
      </mesh>
      <mesh position={[length + 0.2, 0.45, cz]}>
        <boxGeometry args={[0.24, 0.9, width + 0.6]} />
        <meshStandardMaterial color={lightMode ? "#cbd5e1" : "#334155"} roughness={0.55} />
      </mesh>

      {/* Full Architectural Building Shell & Brand Signboard (Exterior Mode) */}
      {showShell && (
        <group>
          {/* Back wall */}
          <mesh position={[cx, height / 2, width + 0.3]} castShadow receiveShadow>
            <boxGeometry args={[length + 0.6, height, 0.4]} />
            <meshStandardMaterial color={wallColor} roughness={0.7} />
          </mesh>
          {/* Front wall with glass upper band */}
          <mesh position={[cx, height * 0.72, -0.3]} castShadow>
            <boxGeometry args={[length + 0.6, height * 0.56, 0.4]} />
            <meshStandardMaterial color={wallColor} roughness={0.7} />
          </mesh>
          {/* Left & right walls */}
          <mesh position={[-0.3, height / 2, cz]} castShadow receiveShadow>
            <boxGeometry args={[0.4, height, width + 0.6]} />
            <meshStandardMaterial color={wallColor} roughness={0.7} />
          </mesh>
          <mesh position={[length + 0.3, height / 2, cz]} castShadow receiveShadow>
            <boxGeometry args={[0.4, height, width + 0.6]} />
            <meshStandardMaterial color={wallColor} roughness={0.7} />
          </mesh>
          {/* Architectural roof */}
          <mesh position={[cx, height + 0.25, cz]} castShadow receiveShadow>
            <boxGeometry args={[length + 1.2, 0.45, width + 1.2]} />
            <meshStandardMaterial color={roofColor} roughness={0.55} metalness={0.2} transparent opacity={0.95} />
          </mesh>
          {/* Subtle architectural accent trim */}
          <mesh position={[cx, height + 0.5, -0.55]}>
            <boxGeometry args={[length + 1.2, 0.22, 0.22]} />
            <meshStandardMaterial color={trimColor} emissive={trimColor} emissiveIntensity={lightMode ? 0.08 : 0.7} />
          </mesh>
          {/* Brand Signboard: BAYTWIN */}
          <group position={[cx, height + 1.8, -0.5]}>
            <mesh castShadow>
              <boxGeometry args={[Math.min(24, length * 0.5), 2.3, 0.35]} />
              <meshStandardMaterial color={lightMode ? "#0f172a" : "#070b14"} roughness={0.35} metalness={0.4} />
            </mesh>
            <Text
              position={[0, 0, -0.22]}
              rotation={[0, Math.PI, 0]}
              fontSize={1.25}
              color={lightMode ? "#ffffff" : "#38bdf8"}
              anchorX="center"
              anchorY="middle"
              letterSpacing={0.14}
            >
              BAYTWIN
            </Text>
            <Text
              position={[0, 0, 0.22]}
              fontSize={1.25}
              color={lightMode ? "#ffffff" : "#38bdf8"}
              anchorX="center"
              anchorY="middle"
              letterSpacing={0.14}
            >
              BAYTWIN
            </Text>
          </group>
        </group>
      )}
    </group>
  );
}

/** Interactive Operational Stations + Conveyor Belt + Ops Office */
function OperationalStations({
  length,
  width,
  activeStageIndex,
  onSelectStage,
  lightMode = false,
}: {
  length: number;
  width: number;
  activeStageIndex: number;
  onSelectStage: (stage: JourneyStage) => void;
  lightMode?: boolean;
}) {
  const stagePts = useMemo(
    () => JOURNEY_STAGES.map((s) => stageWorldPos(s, length, width)),
    [length, width]
  );

  // Physical elevated conveyor segment between Consolidation (4) -> Packing (5) -> Shipping (6)
  const conveyorPairs = useMemo(() => {
    const pairs: { mid: [number, number, number]; len: number; rotY: number }[] = [];
    for (const [aIdx, bIdx] of [[4, 5], [5, 6]]) {
      const a = stagePts[aIdx];
      const b = stagePts[bIdx];
      if (!a || !b) continue;
      const dx = b[0] - a[0];
      const dz = b[2] - a[2];
      const dist = Math.hypot(dx, dz);
      if (dist > 0.5) {
        pairs.push({
          mid: [(a[0] + b[0]) / 2, 0.72, (a[2] + b[2]) / 2],
          len: dist,
          rotY: -Math.atan2(dz, dx),
        });
      }
    }
    return pairs;
  }, [stagePts]);

  return (
    <group>
      {/* Safety Yellow Perimeter Walkway & Main Aisle Markings */}
      <group position={[0, 0.015, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[length / 2, 0, 1.4]}>
          <planeGeometry args={[Math.max(4, length - 2), 0.14]} />
          <meshStandardMaterial color="#eab308" roughness={0.6} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[length / 2, 0, width - 1.4]}>
          <planeGeometry args={[Math.max(4, length - 2), 0.14]} />
          <meshStandardMaterial color="#eab308" roughness={0.6} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[1.4, 0, width / 2]}>
          <planeGeometry args={[0.14, Math.max(4, width - 2)]} />
          <meshStandardMaterial color="#eab308" roughness={0.6} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[length - 1.4, 0, width / 2]}>
          <planeGeometry args={[0.14, Math.max(4, width - 2)]} />
          <meshStandardMaterial color="#eab308" roughness={0.6} />
        </mesh>
      </group>

      {/* Dashed flow guide between all 7 stages */}
      <Line points={stagePts} color="#2563eb" lineWidth={1.6} dashed dashSize={0.8} gapSize={0.5} />

      {/* Physical 3D Roller Conveyor Bed (Consolidation -> Packing -> Shipping) */}
      {conveyorPairs.map((seg, si) => (
        <group key={`conv-${si}`} position={seg.mid} rotation={[0, seg.rotY, 0]}>
          {/* Steel conveyor bed */}
          <mesh castShadow receiveShadow>
            <boxGeometry args={[seg.len, 0.12, 0.95]} />
            <meshStandardMaterial color="#475569" roughness={0.45} metalness={0.55} />
          </mesh>
          {/* Side guide rails */}
          <mesh position={[0, 0.1, 0.48]}>
            <boxGeometry args={[seg.len, 0.08, 0.06]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.4} metalness={0.3} />
          </mesh>
          <mesh position={[0, 0.1, -0.48]}>
            <boxGeometry args={[seg.len, 0.08, 0.06]} />
            <meshStandardMaterial color="#f59e0b" roughness={0.4} metalness={0.3} />
          </mesh>
          {/* Support legs */}
          {[-0.38, 0, 0.38].map((frac, li) => (
            <mesh key={li} position={[seg.len * frac, -0.36, 0]}>
              <boxGeometry args={[0.1, 0.68, 0.85]} />
              <meshStandardMaterial color="#334155" roughness={0.5} metalness={0.5} />
            </mesh>
          ))}
        </group>
      ))}

      {/* Operations Office Glass Cube */}
      <mesh position={[length * 0.92, 1.8, width * 0.9]}>
        <boxGeometry args={[4.5, 3.6, 3.8]} />
        <meshStandardMaterial color="#1e3a8a" transparent opacity={0.35} roughness={0.2} metalness={0.4} />
      </mesh>

      {JOURNEY_STAGES.map((stage, idx) => {
        const [x, , z] = stagePts[idx];
        const isActive = idx === activeStageIndex;
        const isBenchStage = idx === 1 || idx === 4 || idx === 5; // QC, Consolidation, Packing
        const isDockStage = idx === 0 || idx === 6; // Receiving, Shipping
        return (
          <group
            key={stage.id}
            position={[x, 0.06, z]}
            onClick={(e: ThreeEvent<MouseEvent>) => {
              e.stopPropagation();
              onSelectStage(stage);
            }}
          >
            {/* Floor zone ring */}
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[1.45, 1.85, 28]} />
              <meshStandardMaterial
                color={stage.color}
                emissive={stage.color}
                emissiveIntensity={isActive ? 0.9 : 0.25}
                side={THREE.DoubleSide}
              />
            </mesh>

            {/* Physical 3D Workbench for QC / Consolidation / Packing */}
            {isBenchStage && (
              <group position={[0, 0, 0]}>
                <mesh position={[0, 0.88, 0]} castShadow receiveShadow>
                  <boxGeometry args={[2.2, 0.1, 1.1]} />
                  <meshStandardMaterial color="#cbd5e1" roughness={0.45} metalness={0.3} />
                </mesh>
                {[-0.95, 0.95].map((lx, li) => (
                  <mesh key={li} position={[lx, 0.42, 0]} castShadow>
                    <boxGeometry args={[0.1, 0.84, 0.96]} />
                    <meshStandardMaterial color="#1e293b" roughness={0.5} metalness={0.5} />
                  </mesh>
                ))}
                {/* Monitor & carton on bench */}
                <mesh position={[-0.65, 1.22, -0.25]} castShadow>
                  <boxGeometry args={[0.55, 0.4, 0.08]} />
                  <meshStandardMaterial color="#0f172a" emissive="#38bdf8" emissiveIntensity={0.4} />
                </mesh>
                <mesh position={[0.45, 1.16, 0.05]} castShadow>
                  <boxGeometry args={[0.65, 0.45, 0.55]} />
                  <meshStandardMaterial color="#d4a373" roughness={0.8} />
                </mesh>
              </group>
            )}

            {/* Physical Staging Pallets & Safety Bollards for Receiving / Shipping */}
            {isDockStage && (
              <group>
                {[-0.65, 0.65].map((px, pi) => (
                  <group key={pi} position={[px, 0, 0]}>
                    <mesh position={[0, 0.08, 0]} castShadow receiveShadow>
                      <boxGeometry args={[1.05, 0.14, 1.05]} />
                      <meshStandardMaterial color="#b88b4a" roughness={0.85} />
                    </mesh>
                    <mesh position={[0, 0.48, 0]} castShadow>
                      <boxGeometry args={[0.92, 0.66, 0.92]} />
                      <meshStandardMaterial color={pi === 0 ? "#d4a373" : "#c89666"} roughness={0.8} />
                    </mesh>
                  </group>
                ))}
                {[-1.55, 1.55].map((bx, bi) => (
                  <mesh key={bi} position={[bx, 0.45, -1.1]} castShadow>
                    <cylinderGeometry args={[0.08, 0.08, 0.9, 10]} />
                    <meshStandardMaterial color="#eab308" roughness={0.4} metalness={0.3} />
                  </mesh>
                ))}
              </group>
            )}

            {/* High-contrast 3D label (dark ink in daylight mode, light in dark mode) */}
            <Text
              position={[0, 1.95, 0]}
              fontSize={0.72}
              color={lightMode ? "#0f172a" : "#f1f5f9"}
              outlineWidth={0.04}
              outlineColor={lightMode ? "#ffffff" : "#020617"}
              anchorX="center"
              anchorY="middle"
            >
              {`${idx + 1}. ${stage.shortName}`}
            </Text>
          </group>
        );
      })}
    </group>
  );
}

/** Animated Package Journey Parcel moving smoothly between 7 operational stages */
function PackageJourneyParcel({
  length,
  width,
  stageIndex,
  playing,
  speed,
  onAdvanceStage,
  parcelPosRef,
}: {
  length: number;
  width: number;
  stageIndex: number;
  playing: boolean;
  speed: number;
  onAdvanceStage: (nextIndex: number) => void;
  parcelPosRef: React.MutableRefObject<THREE.Vector3>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const progressRef = useRef(0);

  const stagePts = useMemo(
    () => JOURNEY_STAGES.map((s) => new THREE.Vector3(...stageWorldPos(s, length, width))),
    [length, width]
  );

  useEffect(() => {
    progressRef.current = 0;
  }, [stageIndex]);

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    const current = stagePts[stageIndex] || stagePts[0];
    const nextIdx = (stageIndex + 1) % stagePts.length;
    const next = stagePts[nextIdx];

    if (playing) {
      progressRef.current += delta * 0.28 * speed;
      if (progressRef.current >= 1) {
        progressRef.current = 0;
        onAdvanceStage(nextIdx);
      }
      groupRef.current.position.lerpVectors(current, next, progressRef.current);
    } else {
      groupRef.current.position.lerp(current, Math.min(1, delta * 6));
    }
    groupRef.current.rotation.y += delta * 0.8;
    parcelPosRef.current.copy(groupRef.current.position);
  });

  const start = stagePts[stageIndex] || stagePts[0];

  return (
    <group ref={groupRef} position={[start.x, start.y, start.z]}>
      <mesh castShadow>
        <boxGeometry args={[1.15, 0.95, 1.15]} />
        <meshStandardMaterial color="#f59e0b" emissive="#f59e0b" emissiveIntensity={0.45} roughness={0.35} />
      </mesh>
      {/* Glowing locator halo */}
      <mesh position={[0, -0.55, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.85, 1.15, 20]} />
        <meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={1.2} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function BlueprintFloorOverlay({ url, length, width }: { url: string; length: number; width: number }) {
  const [texture, setTexture] = React.useState<THREE.Texture | null>(null);

  useEffect(() => {
    let active = true;
    const loader = new THREE.TextureLoader();
    loader.load(
      url,
      (tex) => {
        if (!active) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        setTexture(tex);
      },
      undefined,
      () => {
        if (active) setTexture(null);
      }
    );
    return () => {
      active = false;
      setTexture((prev) => {
        prev?.dispose();
        return null;
      });
    };
  }, [url]);

  if (!texture) return null;
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[length / 2, 0.03, width / 2]} receiveShadow>
      <planeGeometry args={[length, width]} />
      <meshStandardMaterial map={texture} transparent opacity={0.68} roughness={0.9} depthWrite={false} />
    </mesh>
  );
}

function ZoneOverlays({
  zones,
  selectedZoneId,
  onSelectZone,
}: {
  zones: TwinZone[];
  selectedZoneId?: string | null;
  onSelectZone?: (zone: TwinZone) => void;
}) {
  return (
    <>
      {zones.map((zone) => {
        const isSel = selectedZoneId === zone.id;
        return (
          <mesh
            key={zone.id}
            position={[zone.x + zone.length_m / 2, 0.025, zone.y + zone.width_m / 2]}
            rotation={[-Math.PI / 2, 0, 0]}
            onClick={(e: ThreeEvent<MouseEvent>) => {
              if (!onSelectZone) return;
              e.stopPropagation();
              onSelectZone(zone);
            }}
          >
            <planeGeometry args={[zone.length_m, zone.width_m]} />
            <meshStandardMaterial
              color={ZONE_COLORS[zone.zone_type] || "#1e40af"}
              transparent
              opacity={isSel ? 0.34 : 0.14}
            />
          </mesh>
        );
      })}
    </>
  );
}

function InstancedRacks({
  racks,
  selectedId,
  highlightedRackIds,
  onSelectRack,
  layerMode = "capacity",
}: {
  racks: TwinRack[];
  selectedId: string | null;
  highlightedRackIds?: Set<string>;
  onSelectRack: (rack: TwinRack) => void;
  layerMode?: SceneLayerMode;
}) {
  const LEVELS = 4;
  const BAYS_PER_LEVEL = 2;
  const SLOTS_PER_RACK = LEVELS * BAYS_PER_LEVEL;

  const uprightsRef = useRef<THREE.InstancedMesh>(null);
  const beamsRef = useRef<THREE.InstancedMesh>(null);
  const decksRef = useRef<THREE.InstancedMesh>(null);
  const palletsRef = useRef<THREE.InstancedMesh>(null);
  const boxesRef = useRef<THREE.InstancedMesh>(null);
  const hitRef = useRef<THREE.InstancedMesh>(null);

  const tempObj = useMemo(() => new THREE.Object3D(), []);
  const tempColor = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    const uprights = uprightsRef.current;
    const beams = beamsRef.current;
    const decks = decksRef.current;
    const pallets = palletsRef.current;
    const boxes = boxesRef.current;
    const hits = hitRef.current;
    if (!uprights || !beams || !decks || !pallets || !boxes || !hits) return;

    const postThick = 0.13;
    const beamH = 0.13;
    const beamD = 0.11;
    const deckH = 0.05;
    const palletH = 0.13;

    racks.forEach((rack, ri) => {
      const rx = rack.x;
      const rz = rack.y;
      const len = Math.max(0.8, rack.length_m);
      const dep = Math.max(0.6, rack.depth_m);
      const hgt = Math.max(1.8, rack.height_m);
      const isSelected = rack.id === selectedId || Boolean(highlightedRackIds?.has(rack.id));

      // Invisible full-rack hitbox for reliable 1-click selection
      tempObj.position.set(rx + len / 2, hgt / 2, rz + dep / 2);
      tempObj.scale.set(len, hgt, dep);
      tempObj.updateMatrix();
      hits.setMatrixAt(ri, tempObj.matrix);

      // 1. 4 Vertical Steel Uprights (industrial blue steel)
      const uprightColor = isSelected ? "#2563eb" : "#1e3a8a";
      tempColor.set(uprightColor);
      const corners: [number, number][] = [
        [rx + postThick / 2, rz + postThick / 2],
        [rx + len - postThick / 2, rz + postThick / 2],
        [rx + postThick / 2, rz + dep - postThick / 2],
        [rx + len - postThick / 2, rz + dep - postThick / 2],
      ];
      corners.forEach(([cx, cz], ci) => {
        const idx = ri * 4 + ci;
        tempObj.position.set(cx, hgt / 2, cz);
        tempObj.scale.set(postThick, hgt, postThick);
        tempObj.updateMatrix();
        uprights.setMatrixAt(idx, tempObj.matrix);
        uprights.setColorAt(idx, tempColor);
      });

      // Determine beam & cargo accent colors based on layer mode
      let beamHex = isSelected ? "#3b82f6" : "#ea580c"; // classic industrial safety orange
      if (!isSelected && layerMode === "heatmap") {
        beamHex =
          rack.utilization_pct >= 75
            ? "#f43f5e"
            : rack.utilization_pct >= 40
            ? "#fb923c"
            : rack.utilization_pct > 0
            ? "#eab308"
            : "#64748b";
      } else if (!isSelected && layerMode === "traffic") {
        beamHex = rack.items.length >= 3 ? "#a855f7" : rack.items.length >= 1 ? "#06b6d4" : "#64748b";
      } else if (!isSelected && layerMode === "expiry") {
        beamHex = EXPIRY_COLORS[rack.expiry_status || "empty"] || "#64748b";
      } else if (!isSelected && rack.utilization_pct >= 85) {
        beamHex = "#ef4444";
      }

      // 2. Horizontal Load Beams (4 levels × front & back) + Galvanized Steel Shelf Decks
      const levelSpacing = (hgt - 0.45) / LEVELS;
      for (let lv = 0; lv < LEVELS; lv++) {
        const by = 0.18 + lv * levelSpacing;
        const frontIdx = ri * (LEVELS * 2) + lv * 2;
        const backIdx = frontIdx + 1;

        tempColor.set(beamHex);
        tempObj.position.set(rx + len / 2, by, rz + beamD / 2);
        tempObj.scale.set(len, beamH, beamD);
        tempObj.updateMatrix();
        beams.setMatrixAt(frontIdx, tempObj.matrix);
        beams.setColorAt(frontIdx, tempColor);

        tempObj.position.set(rx + len / 2, by, rz + dep - beamD / 2);
        tempObj.scale.set(len, beamH, beamD);
        tempObj.updateMatrix();
        beams.setMatrixAt(backIdx, tempObj.matrix);
        beams.setColorAt(backIdx, tempColor);

        // Solid galvanized steel shelf deck sitting cleanly inside the beams
        const deckIdx = ri * LEVELS + lv;
        tempObj.position.set(rx + len / 2, by + beamH / 2 - deckH / 2, rz + dep / 2);
        tempObj.scale.set(Math.max(0.4, len - postThick), deckH, Math.max(0.4, dep - beamD));
        tempObj.updateMatrix();
        decks.setMatrixAt(deckIdx, tempObj.matrix);
        tempColor.set(isSelected ? "#93c5fd" : "#cbd5e1");
        decks.setColorAt(deckIdx, tempColor);
      }

      // 3 & 4. Wooden Pallets & Cardboard Cartons proportional to actual utilization_pct
      const pct = Math.max(0, Math.min(100, rack.utilization_pct || 0));
      let filledSlots = Math.round((pct / 100) * SLOTS_PER_RACK);
      if (filledSlots === 0 && (pct > 0 || rack.items.length > 0)) {
        filledSlots = 1;
      }

      const bayW = (len - postThick * 2 - 0.14) / BAYS_PER_LEVEL;
      const palletW = Math.max(0.35, bayW - 0.08);
      const palletD = Math.max(0.45, dep - 0.12);
      const maxBoxH = Math.max(0.35, levelSpacing - beamH - palletH - 0.14);

      for (let slot = 0; slot < SLOTS_PER_RACK; slot++) {
        const idx = ri * SLOTS_PER_RACK + slot;
        if (slot < filledSlots) {
          const lv = Math.floor(slot / BAYS_PER_LEVEL);
          const bay = slot % BAYS_PER_LEVEL;
          const by = 0.18 + lv * levelSpacing;
          const px = rx + postThick + 0.07 + bay * bayW + bayW / 2;
          const pz = rz + dep / 2;

          // Wooden pallet
          tempObj.position.set(px, by + beamH / 2 + palletH / 2, pz);
          tempObj.scale.set(palletW, palletH, palletD);
          tempObj.updateMatrix();
          pallets.setMatrixAt(idx, tempObj.matrix);
          tempColor.set("#b88b4a");
          pallets.setColorAt(idx, tempColor);

          // Cardboard carton / cargo on top of pallet (subtle height variation per slot)
          const hFactor = 0.68 + ((ri * 7 + slot * 3) % 4) * 0.08;
          const boxH = Math.min(maxBoxH, maxBoxH * hFactor);
          const boxW = palletW * 0.9;
          const boxD = palletD * 0.88;
          tempObj.position.set(px, by + beamH / 2 + palletH + boxH / 2, pz);
          tempObj.scale.set(boxW, boxH, boxD);
          tempObj.updateMatrix();
          boxes.setMatrixAt(idx, tempObj.matrix);

          if (isSelected) {
            tempColor.set("#60a5fa");
          } else if (layerMode === "heatmap") {
            tempColor.set(pct >= 75 ? "#f43f5e" : pct >= 40 ? "#fb923c" : "#facc15");
          } else if (layerMode === "traffic") {
            tempColor.set(rack.items.length >= 3 ? "#c084fc" : "#22d3ee");
          } else if (layerMode === "expiry") {
            tempColor.set(EXPIRY_COLORS[rack.expiry_status || "no_expiry"] || "#94a3b8");
          } else {
            // Realistic kraft cardboard palette with slight natural box-to-box tone variation
            const tones = ["#d4a373", "#c89666", "#ddb892", "#b08968"];
            tempColor.set(tones[(ri + slot) % tones.length]);
          }
          boxes.setColorAt(idx, tempColor);
        } else {
          // Hide empty slots (open empty shelf!)
          tempObj.position.set(0, -100, 0);
          tempObj.scale.set(0.0001, 0.0001, 0.0001);
          tempObj.updateMatrix();
          pallets.setMatrixAt(idx, tempObj.matrix);
          boxes.setMatrixAt(idx, tempObj.matrix);
        }
      }
    });

    for (const m of [uprights, beams, decks, pallets, boxes, hits]) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }, [racks, selectedId, highlightedRackIds, layerMode, tempObj, tempColor, LEVELS, BAYS_PER_LEVEL, SLOTS_PER_RACK]);

  if (racks.length === 0) return null;

  return (
    <group>
      {/* 1. Steel Vertical Uprights */}
      <instancedMesh key={`up-${racks.length}`} ref={uprightsRef} args={[undefined, undefined, racks.length * 4]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.35} metalness={0.55} />
      </instancedMesh>

      {/* 2. Horizontal Load Beams */}
      <instancedMesh key={`bm-${racks.length}`} ref={beamsRef} args={[undefined, undefined, racks.length * LEVELS * 2]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.4} metalness={0.4} />
      </instancedMesh>

      {/* 2b. Galvanized Steel Shelf Decks */}
      <instancedMesh key={`dk-${racks.length}`} ref={decksRef} args={[undefined, undefined, racks.length * LEVELS]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.5} metalness={0.45} />
      </instancedMesh>

      {/* 3. Wooden Pallets */}
      <instancedMesh key={`pl-${racks.length}`} ref={palletsRef} args={[undefined, undefined, racks.length * SLOTS_PER_RACK]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.85} metalness={0.05} />
      </instancedMesh>

      {/* 4. Cardboard Cartons / Inventory */}
      <instancedMesh key={`bx-${racks.length}`} ref={boxesRef} args={[undefined, undefined, racks.length * SLOTS_PER_RACK]} castShadow receiveShadow>
        <boxGeometry args={[1, 1, 1]} />
        <meshStandardMaterial roughness={0.78} metalness={0.05} />
      </instancedMesh>

      {/* 5. Invisible Click Hitbox per Rack */}
      <instancedMesh
        key={`hit-${racks.length}`}
        ref={hitRef}
        args={[undefined, undefined, racks.length]}
        onClick={(e: ThreeEvent<MouseEvent>) => {
          e.stopPropagation();
          if (e.instanceId !== undefined && racks[e.instanceId]) onSelectRack(racks[e.instanceId]);
        }}
      >
        <boxGeometry args={[1, 1, 1]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </instancedMesh>
    </group>
  );
}

function PickingRouteOverlay({ path }: { path: [number, number, number][] }) {
  const markerRef = useRef<THREE.Mesh>(null);
  const points = useMemo<[number, number, number][]>(
    () => path.map((p) => [p[0], Math.max(0.35, p[2] || 0.35), p[1]]),
    [path]
  );

  useFrame(({ clock }) => {
    if (!markerRef.current || points.length < 2) return;
    const t = (clock.getElapsedTime() * 0.12) % 1;
    const segFloat = t * (points.length - 1);
    const idx = Math.floor(segFloat);
    const frac = segFloat - idx;
    const a = points[idx];
    const b = points[Math.min(idx + 1, points.length - 1)];
    markerRef.current.position.set(
      a[0] + (b[0] - a[0]) * frac,
      a[1] + 0.35,
      a[2] + (b[2] - a[2]) * frac
    );
  });

  if (points.length < 2) return null;

  return (
    <>
      <Line points={points} color="#22d3ee" lineWidth={3} />
      <mesh ref={markerRef} position={[points[0][0], 0.7, points[0][2]]}>
        <sphereGeometry args={[0.55, 16, 16]} />
        <meshStandardMaterial color="#22d3ee" emissive="#22d3ee" emissiveIntensity={0.8} />
      </mesh>
    </>
  );
}

function Forklifts({ items }: { items: TwinData["forklifts"] }) {
  return (
    <>
      {items.map((f) => (
        <mesh key={f.id} position={[f.x, 0.6, f.y]} castShadow>
          <boxGeometry args={[1.2, 1.2, 2]} />
          <meshStandardMaterial color={f.status === "online" ? "#f59e0b" : "#64748b"} />
        </mesh>
      ))}
    </>
  );
}

function FleetRobots3D({ robots }: { robots: SimFleetRobot[] }) {
  return (
    <>
      {robots.map((r) => {
        const col =
          r.state === "faulted"
            ? "#ef4444"
            : r.state === "charging"
            ? "#f59e0b"
            : r.state === "picking"
            ? "#22d3ee"
            : "#22c55e";
        const pts = r.path && r.path.length > 1 ? r.path.map((p) => [p[0], 0.3, p[1]] as [number, number, number]) : null;
        return (
          <group key={r.id}>
            <mesh position={[r.x, 0.45, r.y]}>
              <cylinderGeometry args={[0.65, 0.75, 0.9, 12]} />
              <meshStandardMaterial color={col} emissive={col} emissiveIntensity={0.35} />
            </mesh>
            {pts && <Line points={pts} color={col} lineWidth={2} />}
          </group>
        );
      })}
    </>
  );
}

/** Smooth lerped Camera Rig supporting Exterior, Interior, Presets, Focus Target, and Follow Package */
function SmoothCameraRig({
  viewScope,
  preset,
  wh,
  focusTarget,
  followPackage,
  parcelPosRef,
  resetNonce,
}: {
  viewScope: ViewScope;
  preset: CameraPreset;
  wh: { length_m: number; width_m: number; height_m: number };
  focusTarget?: [number, number, number] | null;
  followPackage: boolean;
  parcelPosRef: React.MutableRefObject<THREE.Vector3>;
  resetNonce: number;
}) {
  const { camera } = useThree();
  const desiredPos = useRef(new THREE.Vector3());
  const desiredLook = useRef(new THREE.Vector3());
  const transitioning = useRef(true);

  useEffect(() => {
    const cx = wh.length_m / 2;
    const cz = wh.width_m / 2;
    const maxDim = Math.max(wh.length_m, wh.width_m);

    if (focusTarget) {
      desiredLook.current.set(focusTarget[0], focusTarget[1], focusTarget[2]);
      desiredPos.current.set(focusTarget[0] + 10, Math.max(8, wh.height_m * 0.9), focusTarget[2] + 12);
    } else if (viewScope === "exterior") {
      desiredLook.current.set(cx, wh.height_m * 0.25, cz - 2);
      desiredPos.current.set(cx + maxDim * 0.75, wh.height_m * 2.4, -maxDim * 0.72);
    } else if (preset === "top") {
      desiredLook.current.set(cx, 0, cz);
      desiredPos.current.set(cx, maxDim * 1.15, cz + 0.01);
    } else if (preset === "front") {
      desiredLook.current.set(cx, 1, cz);
      desiredPos.current.set(cx, wh.height_m * 1.1, wh.width_m + maxDim * 0.55);
    } else if (preset === "side") {
      desiredLook.current.set(cx, 1, cz);
      desiredPos.current.set(wh.length_m + maxDim * 0.55, wh.height_m * 1.1, cz);
    } else {
      desiredLook.current.set(cx, 1, cz);
      desiredPos.current.set(wh.length_m * 0.88, wh.height_m * 2.1, wh.width_m * 1.28);
    }
    transitioning.current = true;
  }, [viewScope, preset, wh.length_m, wh.width_m, wh.height_m, focusTarget, resetNonce]);

  useFrame((_, delta) => {
    if (followPackage) {
      const p = parcelPosRef.current;
      desiredPos.current.set(p.x + 9, p.y + 8, p.z + 10);
      camera.position.lerp(desiredPos.current, Math.min(1, delta * 3.5));
      camera.lookAt(p.x, p.y, p.z);
      return;
    }
    if (transitioning.current) {
      camera.position.lerp(desiredPos.current, Math.min(1, delta * 3.2));
      camera.lookAt(desiredLook.current);
      if (camera.position.distanceTo(desiredPos.current) < 0.25) {
        transitioning.current = false;
      }
    }
  });

  return null;
}

export interface SceneLayerToggles {
  zones: boolean;
  racks: boolean;
  stations: boolean;
  equipment: boolean;
}

export function WarehouseScene({
  data,
  selectedRackId,
  highlightedRackIds,
  onSelectRack,
  onSelectStage,
  viewScope = "exterior",
  cameraPreset = "iso",
  autoOrbit = false,
  focusTarget = null,
  resetNonce = 0,
  routePath,
  qualityTier = "medium",
  layerMode = "capacity",
  fleetRobots,
  journeyStageIndex = 0,
  journeyPlaying = false,
  journeySpeed = 1,
  followPackage = false,
  onAdvanceStage,
  accentColor = "#38bdf8",
  lightMode = false,
  visibleLayers = { zones: true, racks: true, stations: true, equipment: true },
  selectedObjectId = null,
  onSelectObject,
  blueprintUrl = null,
  selectedZoneId = null,
  onSelectZone,
  placementTool = null,
  onFloorPlace,
}: {
  data: TwinData;
  selectedRackId: string | null;
  highlightedRackIds?: Set<string>;
  onSelectRack: (rack: TwinRack) => void;
  onSelectStage?: (stage: JourneyStage) => void;
  viewScope?: ViewScope;
  cameraPreset?: CameraPreset;
  autoOrbit?: boolean;
  focusTarget?: [number, number, number] | null;
  resetNonce?: number;
  routePath?: [number, number, number][];
  qualityTier?: QualityTier;
  layerMode?: SceneLayerMode;
  fleetRobots?: SimFleetRobot[];
  journeyStageIndex?: number;
  journeyPlaying?: boolean;
  journeySpeed?: number;
  followPackage?: boolean;
  onAdvanceStage?: (next: number) => void;
  accentColor?: string;
  lightMode?: boolean;
  visibleLayers?: SceneLayerToggles;
  selectedObjectId?: string | null;
  onSelectObject?: (obj: DigitalObjectItem) => void;
  blueprintUrl?: string | null;
  selectedZoneId?: string | null;
  onSelectZone?: (zone: TwinZone) => void;
  placementTool?: PlacementToolSpec | null;
  onFloorPlace?: (x: number, y: number) => void;
}) {
  const wh = data.warehouse;
  const center: [number, number, number] = [wh.length_m / 2, 0, wh.width_m / 2];
  const dpr: [number, number] = qualityTier === "low" ? [0.75, 1] : qualityTier === "high" ? [1, 2] : [1, 1.5];
  const parcelPosRef = useRef(new THREE.Vector3(wh.length_m * 0.12, 1.1, wh.width_m * 0.14));

  return (
    <Canvas shadows={qualityTier !== "low"} dpr={dpr} style={{ background: lightMode ? "#f1f5f9" : "#060a14" }}>
      <PerspectiveCamera makeDefault position={[wh.length_m * 1.15, wh.height_m * 2.5, -wh.width_m * 0.75]} fov={46} />
      <SmoothCameraRig
        viewScope={viewScope}
        preset={cameraPreset}
        wh={wh}
        focusTarget={focusTarget}
        followPackage={followPackage}
        parcelPosRef={parcelPosRef}
        resetNonce={resetNonce}
      />
      <OrbitControls
        target={center}
        maxPolarAngle={Math.PI / 2.06}
        minDistance={6}
        maxDistance={260}
        enableDamping
        dampingFactor={0.06}
        autoRotate={autoOrbit}
        autoRotateSpeed={0.65}
      />
      <ambientLight intensity={lightMode ? 0.85 : 0.52} />
      <hemisphereLight args={[lightMode ? "#ffffff" : "#93c5fd", lightMode ? "#94a3b8" : "#0f172a", 0.45]} />
      <directionalLight position={[wh.length_m * 1.2, wh.height_m * 3.5, -wh.width_m * 0.5]} intensity={1.1} castShadow={qualityTier !== "low"} />
      <pointLight position={[wh.length_m / 2, wh.height_m * 1.8, wh.width_m / 2]} intensity={0.35} color={accentColor} />

      <WarehouseExterior
        length={wh.length_m}
        width={wh.width_m}
        height={wh.height_m}
        showShell={viewScope === "exterior"}
        accentColor={accentColor}
        lightMode={lightMode}
      />

      {viewScope === "interior" && (
        <>
          {blueprintUrl && <BlueprintFloorOverlay url={blueprintUrl} length={wh.length_m} width={wh.width_m} />}
          {visibleLayers.zones && (
            <ZoneOverlays zones={data.zones} selectedZoneId={selectedZoneId} onSelectZone={onSelectZone} />
          )}
          {visibleLayers.racks && (
            <>
              <InstancedRacks
                racks={data.racks}
                selectedId={selectedRackId}
                highlightedRackIds={highlightedRackIds}
                onSelectRack={onSelectRack}
                layerMode={layerMode}
              />
              <AisleOverheadSigns aisles={data.aisles} />
              <PulsingAlarmBeacons racks={data.racks} onSelectRack={onSelectRack} />
            </>
          )}
          {/* Clean DexoryView / SKUSavvy mode: no fake neon stage rings or spinning demo parcels */}
          {visibleLayers.equipment && (
            <>
              <Forklifts items={data.forklifts || []} />
              {fleetRobots && fleetRobots.length > 0 && <FleetRobots3D robots={fleetRobots} />}
              {(data.digital_objects || []).map((obj) => {
                const isSel = selectedObjectId === obj.id;
                const otype = (obj.object_type || "").toLowerCase();
                const rotRad = (obj.rotation_deg * Math.PI) / 180;
                const posX = obj.x + obj.length_m / 2;
                const posZ = obj.y + obj.width_m / 2;
                return (
                  <group
                    key={obj.id}
                    position={[posX, obj.z, posZ]}
                    rotation={[0, rotRad, 0]}
                    onClick={(e: ThreeEvent<MouseEvent>) => {
                      e.stopPropagation();
                      onSelectObject?.(obj);
                    }}
                  >
                    {otype.includes("forklift") ? (
                      <group>
                        {/* Counterbalance Forklift Body */}
                        <mesh position={[0, 0.55, 0]} castShadow>
                          <boxGeometry args={[1.6, 0.75, 1.05]} />
                          <meshStandardMaterial color={isSel ? "#2563eb" : "#f59e0b"} roughness={0.35} metalness={0.3} />
                        </mesh>
                        {/* Overhead Safety Guard */}
                        <mesh position={[-0.1, 1.45, 0]} castShadow>
                          <boxGeometry args={[1.1, 0.08, 0.95]} />
                          <meshStandardMaterial color="#1e293b" roughness={0.4} metalness={0.6} />
                        </mesh>
                        {/* Twin Steel Mast */}
                        <mesh position={[0.82, 1.15, -0.32]} castShadow>
                          <boxGeometry args={[0.1, 2.2, 0.1]} />
                          <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.3} />
                        </mesh>
                        <mesh position={[0.82, 1.15, 0.32]} castShadow>
                          <boxGeometry args={[0.1, 2.2, 0.1]} />
                          <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.3} />
                        </mesh>
                        {/* Forks */}
                        <mesh position={[1.3, 0.12, -0.25]} castShadow>
                          <boxGeometry args={[0.95, 0.06, 0.14]} />
                          <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.3} />
                        </mesh>
                        <mesh position={[1.3, 0.12, 0.25]} castShadow>
                          <boxGeometry args={[0.95, 0.06, 0.14]} />
                          <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.3} />
                        </mesh>
                      </group>
                    ) : otype.includes("conveyor") ? (
                      <group>
                        <mesh position={[0, 0.85, 0]} castShadow receiveShadow>
                          <boxGeometry args={[obj.length_m, 0.14, obj.width_m]} />
                          <meshStandardMaterial color={isSel ? "#2563eb" : "#475569"} roughness={0.4} metalness={0.6} />
                        </mesh>
                        <mesh position={[-obj.length_m * 0.42, 0.42, 0]}>
                          <boxGeometry args={[0.12, 0.84, obj.width_m * 0.88]} />
                          <meshStandardMaterial color="#334155" metalness={0.5} />
                        </mesh>
                        <mesh position={[obj.length_m * 0.42, 0.42, 0]}>
                          <boxGeometry args={[0.12, 0.84, obj.width_m * 0.88]} />
                          <meshStandardMaterial color="#334155" metalness={0.5} />
                        </mesh>
                      </group>
                    ) : otype.includes("workstation") || otype.includes("pack") ? (
                      <group>
                        {/* Industrial Packing Bench */}
                        <mesh position={[0, 0.9, 0]} castShadow receiveShadow>
                          <boxGeometry args={[obj.length_m, 0.08, obj.width_m]} />
                          <meshStandardMaterial color={isSel ? "#3b82f6" : "#e2e8f0"} roughness={0.5} />
                        </mesh>
                        {[-1, 1].map((sx) => (
                          <mesh key={sx} position={[sx * (obj.length_m / 2 - 0.12), 0.45, 0]} castShadow>
                            <boxGeometry args={[0.08, 0.9, obj.width_m * 0.85]} />
                            <meshStandardMaterial color="#334155" metalness={0.5} />
                          </mesh>
                        ))}
                        {/* Monitor */}
                        <mesh position={[-obj.length_m * 0.25, 1.25, -obj.width_m * 0.25]}>
                          <boxGeometry args={[0.5, 0.35, 0.06]} />
                          <meshStandardMaterial color="#0f172a" emissive="#38bdf8" emissiveIntensity={0.35} />
                        </mesh>
                      </group>
                    ) : (
                      /* Sleek Architectural Industrial Station Module (No Chunky Blue Minecraft Cubes!) */
                      <group>
                        <mesh position={[0, 0.05, 0]} receiveShadow>
                          <boxGeometry args={[obj.length_m, 0.1, obj.width_m]} />
                          <meshStandardMaterial color={isSel ? "#2563eb" : "#cbd5e1"} roughness={0.6} />
                        </mesh>
                        <mesh position={[0, Math.min(obj.height_m, 2.2) / 2, 0]} castShadow>
                          <boxGeometry args={[obj.length_m * 0.92, Math.min(obj.height_m, 2.2), obj.width_m * 0.92]} />
                          <meshStandardMaterial
                            color={isSel ? "#3b82f6" : "#e2e8f0"}
                            roughness={0.35}
                            metalness={0.2}
                            transparent
                            opacity={0.78}
                          />
                        </mesh>
                        <mesh position={[0, Math.min(obj.height_m, 2.2) + 0.04, 0]}>
                          <boxGeometry args={[obj.length_m * 0.94, 0.08, obj.width_m * 0.94]} />
                          <meshStandardMaterial color={isSel ? "#1d4ed8" : "#475569"} roughness={0.4} metalness={0.5} />
                        </mesh>
                      </group>
                    )}
                    <Text
                      position={[0, Math.min(obj.height_m, 2.4) + 0.45, 0]}
                      fontSize={0.45}
                      color={lightMode ? "#1e293b" : "#f8fafc"}
                      outlineWidth={0.03}
                      outlineColor={lightMode ? "#ffffff" : "#020617"}
                      anchorX="center"
                      anchorY="middle"
                    >
                      {obj.code}
                    </Text>
                  </group>
                );
              })}
            </>
          )}
          {routePath && routePath.length > 1 && <PickingRouteOverlay path={routePath} />}
          {placementTool && onFloorPlace && (
            <FloorBuildPlane length={wh.length_m} width={wh.width_m} tool={placementTool} onPlace={onFloorPlace} />
          )}
        </>
      )}

      <gridHelper
        args={[Math.max(wh.length_m, wh.width_m) + 30, 30, lightMode ? "#94a3b8" : "#1e293b", lightMode ? "#cbd5e1" : "#0f172a"]}
        position={[wh.length_m / 2, -0.05, wh.width_m / 2]}
      />
    </Canvas>
  );
}
