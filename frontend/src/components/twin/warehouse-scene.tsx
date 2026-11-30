"use client";
import React, { useRef, useMemo, useEffect } from "react";
import { Canvas, useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls, PerspectiveCamera, Line } from "@react-three/drei";
import * as THREE from "three";

export type CameraPreset = "iso" | "top" | "front" | "side";
export type QualityTier = "low" | "medium" | "high";
export type SceneLayerMode = "capacity" | "heatmap" | "traffic";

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
  quantity_on_hand: number;
  quantity_reserved: number;
  quantity_available: number;
  last_movement_at?: string | null;
  bin_code?: string;
}

export interface TwinRack {
  id: string;
  code: string;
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
  racks: TwinRack[];
  bins: { id: string; code: string; highlighted: boolean; on_hand: number }[];
  forklifts: { id: string; name: string; x: number; y: number; status: string }[];
  matched_bin_ids: string[];
}

const ZONE_COLORS: Record<string, string> = {
  storage: "#3b82f6",
  receiving: "#22d3ee",
  shipping: "#a855f7",
  safety: "#ef4444",
  picking: "#22c55e",
};

function Floor({ length, width }: { length: number; width: number }) {
  return (
    <mesh rotation={[-Math.PI / 2, 0, 0]} position={[length / 2, -0.01, width / 2]} receiveShadow>
      <planeGeometry args={[length + 4, width + 4]} />
      <meshStandardMaterial color="#111827" />
    </mesh>
  );
}

function ZoneOverlays({ zones }: { zones: TwinZone[] }) {
  return (
    <>
      {zones.map((zone) => (
        <mesh
          key={zone.id}
          position={[zone.x + zone.length_m / 2, 0.02, zone.y + zone.width_m / 2]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <planeGeometry args={[zone.length_m, zone.width_m]} />
          <meshStandardMaterial color={ZONE_COLORS[zone.zone_type] || "#1e40af"} transparent opacity={0.12} />
        </mesh>
      ))}
    </>
  );
}

function InstancedRacks({
  racks,
  selectedId,
  onSelectRack,
  layerMode = "capacity",
}: {
  racks: TwinRack[];
  selectedId: string | null;
  onSelectRack: (rack: TwinRack) => void;
  layerMode?: SceneLayerMode;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const tempObj = useMemo(() => new THREE.Object3D(), []);
  const tempColor = useMemo(() => new THREE.Color(), []);

  useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    racks.forEach((rack, i) => {
      tempObj.position.set(rack.x + rack.length_m / 2, rack.height_m / 2, rack.y + rack.depth_m / 2);
      tempObj.scale.set(rack.length_m, rack.height_m, rack.depth_m);
      tempObj.updateMatrix();
      mesh.setMatrixAt(i, tempObj.matrix);
      let c = rack.color;
      if (rack.id === selectedId) {
        c = "#3b82f6";
      } else if (layerMode === "heatmap") {
        c = rack.utilization_pct >= 75 ? "#f43f5e" : rack.utilization_pct >= 40 ? "#fb923c" : rack.utilization_pct > 0 ? "#fde047" : "#1e293b";
      } else if (layerMode === "traffic") {
        c = rack.items.length >= 3 ? "#a855f7" : rack.items.length >= 1 ? "#06b6d4" : "#1e293b";
      }
      tempColor.set(c);
      mesh.setColorAt(i, tempColor);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [racks, selectedId, layerMode, tempObj, tempColor]);

  if (racks.length === 0) return null;

  return (
    <instancedMesh
      key={racks.length}
      ref={meshRef}
      args={[undefined, undefined, racks.length]}
      onClick={(e: ThreeEvent<MouseEvent>) => {
        e.stopPropagation();
        if (e.instanceId !== undefined && racks[e.instanceId]) onSelectRack(racks[e.instanceId]);
      }}
      castShadow
      receiveShadow
    >
      <boxGeometry args={[1, 1, 1]} />
      <meshStandardMaterial roughness={0.6} metalness={0.2} />
    </instancedMesh>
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

function CameraPresetRig({
  preset,
  wh,
}: {
  preset: CameraPreset;
  wh: { length_m: number; width_m: number; height_m: number };
}) {
  const { camera } = useThree();
  useEffect(() => {
    const cx = wh.length_m / 2;
    const cz = wh.width_m / 2;
    const maxDim = Math.max(wh.length_m, wh.width_m);
    if (preset === "top") {
      camera.position.set(cx, maxDim * 1.15, cz + 0.01);
    } else if (preset === "front") {
      camera.position.set(cx, wh.height_m * 1.1, wh.width_m + maxDim * 0.65);
    } else if (preset === "side") {
      camera.position.set(wh.length_m + maxDim * 0.65, wh.height_m * 1.1, cz);
    } else {
      camera.position.set(wh.length_m * 0.9, wh.height_m * 2.5, wh.width_m * 1.4);
    }
    camera.lookAt(cx, 0, cz);
  }, [preset, wh.length_m, wh.width_m, wh.height_m, camera]);
  return null;
}

function FleetRobots3D({ robots }: { robots: SimFleetRobot[] }) {
  return (
    <>
      {robots.map((r) => {
        const col =
          r.state === "faulted" ? "#ef4444" : r.state === "charging" ? "#f59e0b" : r.state === "picking" ? "#22d3ee" : "#22c55e";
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

export function WarehouseScene({
  data,
  selectedRackId,
  onSelectRack,
  cameraPreset = "iso",
  routePath,
  qualityTier = "medium",
  layerMode = "capacity",
  fleetRobots,
}: {
  data: TwinData;
  selectedRackId: string | null;
  onSelectRack: (rack: TwinRack) => void;
  cameraPreset?: CameraPreset;
  routePath?: [number, number, number][];
  qualityTier?: QualityTier;
  layerMode?: SceneLayerMode;
  fleetRobots?: SimFleetRobot[];
}) {
  const wh = data.warehouse;
  const center: [number, number, number] = [wh.length_m / 2, 0, wh.width_m / 2];
  const dpr: [number, number] = qualityTier === "low" ? [0.75, 1] : qualityTier === "high" ? [1, 2] : [1, 1.5];

  return (
    <Canvas shadows={qualityTier !== "low"} dpr={dpr} style={{ background: "#070b14" }}>
      <PerspectiveCamera makeDefault position={[wh.length_m * 0.9, wh.height_m * 2.5, wh.width_m * 1.4]} fov={50} />
      <CameraPresetRig preset={cameraPreset} wh={wh} />
      <OrbitControls target={center} maxPolarAngle={Math.PI / 2.05} minDistance={5} maxDistance={250} enableDamping dampingFactor={0.05} />
      <ambientLight intensity={0.5} />
      <directionalLight position={[wh.length_m, wh.height_m * 3, wh.width_m]} intensity={0.9} castShadow={qualityTier !== "low"} />
      <pointLight position={[wh.length_m / 2, wh.height_m * 2, wh.width_m / 2]} intensity={0.3} color="#3b82f6" />
      <Floor length={wh.length_m} width={wh.width_m} />
      <ZoneOverlays zones={data.zones} />
      <InstancedRacks racks={data.racks} selectedId={selectedRackId} onSelectRack={onSelectRack} layerMode={layerMode} />
      <Forklifts items={data.forklifts || []} />
      {fleetRobots && fleetRobots.length > 0 && <FleetRobots3D robots={fleetRobots} />}
      {routePath && routePath.length > 1 && <PickingRouteOverlay path={routePath} />}
      <gridHelper
        args={[Math.max(wh.length_m, wh.width_m) + 10, 20, "#1e293b", "#0f172a"]}
        position={[wh.length_m / 2, 0, wh.width_m / 2]}
      />
    </Canvas>
  );
}
