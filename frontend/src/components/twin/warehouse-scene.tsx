"use client";
import React, { useRef, useMemo } from "react";
import { Canvas, type ThreeEvent } from "@react-three/fiber";
import { OrbitControls, PerspectiveCamera } from "@react-three/drei";
import * as THREE from "three";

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
  warehouse: { id: string; code: string; name: string; length_m: number; width_m: number; height_m: number; utilization_pct: number };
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
}: {
  racks: TwinRack[];
  selectedId: string | null;
  onSelectRack: (rack: TwinRack) => void;
}) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const tempObj = useMemo(() => new THREE.Object3D(), []);
  const tempColor = useMemo(() => new THREE.Color(), []);

  React.useEffect(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    racks.forEach((rack, i) => {
      tempObj.position.set(rack.x + rack.length_m / 2, rack.height_m / 2, rack.y + rack.depth_m / 2);
      tempObj.scale.set(rack.length_m, rack.height_m, rack.depth_m);
      tempObj.updateMatrix();
      mesh.setMatrixAt(i, tempObj.matrix);
      tempColor.set(rack.id === selectedId ? "#3b82f6" : rack.color);
      mesh.setColorAt(i, tempColor);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  }, [racks, selectedId, tempObj, tempColor]);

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

export function WarehouseScene({
  data,
  selectedRackId,
  onSelectRack,
}: {
  data: TwinData;
  selectedRackId: string | null;
  onSelectRack: (rack: TwinRack) => void;
}) {
  const wh = data.warehouse;
  const center: [number, number, number] = [wh.length_m / 2, 0, wh.width_m / 2];

  return (
    <Canvas shadows style={{ background: "#070b14" }}>
      <PerspectiveCamera makeDefault position={[wh.length_m * 0.9, wh.height_m * 2.5, wh.width_m * 1.4]} fov={50} />
      <OrbitControls target={center} maxPolarAngle={Math.PI / 2.1} minDistance={5} maxDistance={250} enableDamping dampingFactor={0.05} />
      <ambientLight intensity={0.5} />
      <directionalLight position={[wh.length_m, wh.height_m * 3, wh.width_m]} intensity={0.9} castShadow />
      <pointLight position={[wh.length_m / 2, wh.height_m * 2, wh.width_m / 2]} intensity={0.3} color="#3b82f6" />
      <Floor length={wh.length_m} width={wh.width_m} />
      <ZoneOverlays zones={data.zones} />
      <InstancedRacks racks={data.racks} selectedId={selectedRackId} onSelectRack={onSelectRack} />
      <Forklifts items={data.forklifts || []} />
      <gridHelper
        args={[Math.max(wh.length_m, wh.width_m) + 10, 20, "#1e293b", "#0f172a"]}
        position={[wh.length_m / 2, 0, wh.width_m / 2]}
      />
    </Canvas>
  );
}
