"use client";
import React, { useState, Suspense } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Maximize2, Search, Layers, Eye, Route, Map as MapIcon, Box, ShieldAlert, Truck, Wrench, Building2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { api, ApiError } from "@/lib/api";
import {
  WarehouseScene,
  type TwinRack,
  type TwinData,
  type CameraPreset,
  type QualityTier,
  type SceneLayerMode,
  type SimFleetRobot,
} from "@/components/twin/warehouse-scene";
import { FallbackMap2D } from "@/components/twin/fallback-map-2d";
import { RackInspector } from "@/components/twin/rack-inspector";

interface WarehouseItem { id: string; name: string }
interface RouteResponse { total_distance_m: number; naive_distance_m: number; distance_saved_pct: number; path: [number, number, number][]; stops: { bin_code: string }[] }
interface MultiWhSummary { warehouse_count: number; network_capacity: number; network_on_hand: number; network_utilization_pct: number; warehouses: { id: string; code: string; name: string; utilization_pct: number }[] }
interface SafetyPlan { disclaimer: string; exits: { id: string; label: string; x: number; y: number }[]; blocked_aisles: { aisle_code: string; reason: string }[]; evacuation_routes: { aisle_code: string; exit_id: string; path: [number, number, number][] }[] }
interface SimAgents { label: string; agents: { id: string; kind: string; label: string; task: string; x: number; y: number }[] }
interface DraftItem { id: string; name: string; status: string; validation_report?: { valid: boolean; warnings: string[] } }

const PRESETS: { id: CameraPreset; label: string }[] = [
  { id: "iso", label: "ISO" },
  { id: "top", label: "Top" },
  { id: "front", label: "Front" },
  { id: "side", label: "Side" },
];

export default function DigitalTwinPage() {
  const qc = useQueryClient();
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string | null>(null);
  const [skuSearch, setSkuSearch] = useState("");
  const [selectedRack, setSelectedRack] = useState<TwinRack | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [viewMode, setViewMode] = useState<"3d" | "2d">("3d");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("iso");
  const [qualityTier, setQualityTier] = useState<QualityTier>("medium");
  const [layerMode, setLayerMode] = useState<SceneLayerMode>("capacity");
  const [fleetRobots, setFleetRobots] = useState<SimFleetRobot[]>([]);
  const [fleetTick, setFleetTick] = useState<number>(0);
  const [route, setRoute] = useState<RouteResponse | null>(null);
  const [showSafety, setShowSafety] = useState(false);
  const [showSimAgents, setShowSimAgents] = useState(false);
  const [showEditor, setShowEditor] = useState(false);
  const [draftName, setDraftName] = useState("Rack Reposition Draft");
  const [editX, setEditX] = useState("");
  const [editY, setEditY] = useState("");
  const [editorMsg, setEditorMsg] = useState("");

  const { data: warehouses } = useQuery<WarehouseItem[]>({ queryKey: ["warehouses"], queryFn: () => api.get("/warehouses") });
  const { data: network } = useQuery<MultiWhSummary>({ queryKey: ["twin-network"], queryFn: () => api.get("/digital-twin/multi-warehouse/summary") });

  const whId = selectedWarehouseId || (warehouses && warehouses.length > 0 ? warehouses[0].id : null);

  const { data: twinData, isLoading } = useQuery<TwinData>({
    queryKey: ["digital-twin", whId, skuSearch],
    queryFn: () => api.get(`/digital-twin/${whId}${skuSearch ? `?sku_query=${encodeURIComponent(skuSearch)}` : ""}`),
    enabled: !!whId,
  });

  const { data: safety } = useQuery<SafetyPlan>({
    queryKey: ["twin-safety", whId],
    queryFn: () => api.get(`/digital-twin/${whId}/safety-evacuation`),
    enabled: !!whId && showSafety,
  });

  const { data: simAgents } = useQuery<SimAgents>({
    queryKey: ["twin-agents", whId],
    queryFn: () => api.get(`/digital-twin/${whId}/simulated-agents`),
    enabled: !!whId && showSimAgents,
  });

  const { data: drafts = [] } = useQuery<DraftItem[]>({
    queryKey: ["twin-drafts", whId],
    queryFn: () => api.get(`/digital-twin/${whId}/layout-drafts`),
    enabled: !!whId && showEditor,
  });

  const optimizeRoute = useMutation({
    mutationFn: () => api.post<RouteResponse>("/routing/optimize", { warehouse_id: whId, persist: false }),
    onSuccess: (res) => setRoute(res),
  });

  const stepFleet = useMutation({
    mutationFn: () => api.post<{ tick: number; robots: SimFleetRobot[] }>(`/fleet-sim/${whId}/step`, { ticks: 5 }),
    onSuccess: (res) => {
      setFleetRobots(res.robots);
      setFleetTick(res.tick);
    },
  });

  const injectFleet = useMutation({
    mutationFn: (scenario_type: string) =>
      api.post<{ tick: number; robots: SimFleetRobot[] }>(`/fleet-sim/${whId}/inject`, { scenario_type }),
    onSuccess: (res) => {
      setFleetRobots(res.robots);
      setFleetTick(res.tick);
    },
  });

  const createDraft = useMutation({
    mutationFn: () =>
      api.post(`/digital-twin/${whId}/layout-drafts`, {
        name: draftName,
        changes: {
          moved_racks: selectedRack ? [{ id: selectedRack.id, code: selectedRack.code, x: Number(editX), y: Number(editY) }] : [],
        },
      }),
    onSuccess: () => {
      setEditorMsg("Draft saved & validated. Approve below to apply to live layout.");
      qc.invalidateQueries({ queryKey: ["twin-drafts", whId] });
    },
    onError: (e) => setEditorMsg(e instanceof ApiError ? e.message : "Failed to save draft"),
  });

  const approveDraft = useMutation({
    mutationFn: (id: string) => api.post(`/digital-twin/layout-drafts/${id}/approve`),
    onSuccess: () => {
      setEditorMsg("Draft approved and applied to live warehouse layout.");
      qc.invalidateQueries({ queryKey: ["twin-drafts", whId] });
      qc.invalidateQueries({ queryKey: ["digital-twin", whId] });
    },
    onError: (e) => setEditorMsg(e instanceof ApiError ? e.message : "Approval failed"),
  });

  const handleSelectRack = (r: TwinRack) => {
    setSelectedRack(r);
    setEditX(String(r.x));
    setEditY(String(r.y));
  };

  const activeRoutePath = showSafety && safety?.evacuation_routes?.[0]?.path ? safety.evacuation_routes[0].path : route?.path;

  return (
    <div className="space-y-4">
      {/* Multi-Warehouse Network Strip */}
      {network && network.warehouse_count > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0d1225] px-4 py-2 text-xs text-slate-300">
          <span className="flex items-center gap-2 font-medium text-white">
            <Building2 className="h-4 w-4 text-blue-400" />
            Multi-Warehouse Network: {network.warehouse_count} facilities · {network.network_on_hand} / {network.network_capacity} units ({network.network_utilization_pct}%)
          </span>
          <div className="flex flex-wrap gap-1.5">
            {network.warehouses.map((w) => (
              <button
                key={w.id}
                onClick={() => { setSelectedWarehouseId(w.id); setSelectedRack(null); setRoute(null); }}
                className={`rounded px-2 py-0.5 text-xs ${w.id === whId ? "bg-blue-600 text-white" : "bg-slate-800 text-slate-300 hover:bg-slate-700"}`}
              >
                {w.code} ({w.utilization_pct}%)
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Digital Twin</h1>
          <p className="text-sm text-slate-400">Next-Gen 3D/2D operations, layout drafts, routing &amp; safety</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {warehouses && warehouses.length > 0 && (
            <Select value={whId || ""} onValueChange={(v) => { setSelectedWarehouseId(v); setSelectedRack(null); setRoute(null); }}>
              <SelectTrigger className="w-44"><SelectValue placeholder="Warehouse" /></SelectTrigger>
              <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
            </Select>
          )}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <Input placeholder="Search SKU..." value={skuSearch} onChange={(e) => setSkuSearch(e.target.value)} className="w-36 pl-9" />
          </div>
          <Button variant={route ? "default" : "outline"} size="sm" disabled={!whId || optimizeRoute.isPending} onClick={() => (route ? setRoute(null) : optimizeRoute.mutate())}>
            <Route className="mr-1 h-3.5 w-3.5" />{route ? "Clear Route" : "Route"}
          </Button>
          <Button variant={showSimAgents ? "default" : "outline"} size="sm" onClick={() => setShowSimAgents(!showSimAgents)}>
            <Truck className="mr-1 h-3.5 w-3.5" />Agents
          </Button>
          <Button variant={showSafety ? "destructive" : "outline"} size="sm" onClick={() => setShowSafety(!showSafety)}>
            <ShieldAlert className="mr-1 h-3.5 w-3.5" />Safety
          </Button>
          <Button variant={showEditor ? "default" : "outline"} size="sm" onClick={() => setShowEditor(!showEditor)}>
            <Wrench className="mr-1 h-3.5 w-3.5" />Layout Draft
          </Button>
          <div className="flex rounded-lg border border-slate-700 p-0.5">
            <Button size="sm" variant={viewMode === "3d" ? "default" : "ghost"} onClick={() => setViewMode("3d")}><Box className="mr-1 h-3.5 w-3.5" />3D</Button>
            <Button size="sm" variant={viewMode === "2d" ? "default" : "ghost"} onClick={() => setViewMode("2d")}><MapIcon className="mr-1 h-3.5 w-3.5" />2D</Button>
          </div>
          {viewMode === "3d" && (
            <>
              <div className="flex gap-1">
                {PRESETS.map((p) => (
                  <Button key={p.id} size="sm" variant={cameraPreset === p.id ? "secondary" : "outline"} onClick={() => setCameraPreset(p.id)}>{p.label}</Button>
                ))}
              </div>
              <Select value={layerMode} onValueChange={(v) => setLayerMode(v as SceneLayerMode)}>
                <SelectTrigger className="h-8 w-28 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="capacity">Capacity</SelectItem>
                  <SelectItem value="heatmap">Heatmap</SelectItem>
                  <SelectItem value="traffic">Traffic</SelectItem>
                </SelectContent>
              </Select>
              <Select value={qualityTier} onValueChange={(v) => setQualityTier(v as QualityTier)}>
                <SelectTrigger className="h-8 w-24 text-xs"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="low">GPU Low</SelectItem>
                  <SelectItem value="medium">GPU Med</SelectItem>
                  <SelectItem value="high">GPU High</SelectItem>
                </SelectContent>
              </Select>
            </>
          )}
          <Button variant="outline" size="sm" disabled={!whId || stepFleet.isPending} onClick={() => stepFleet.mutate()}>
            Step Fleet {fleetTick > 0 ? `(T${fleetTick})` : ""}
          </Button>
          {fleetRobots.length > 0 && (
            <>
              <Button variant="outline" size="sm" onClick={() => injectFleet.mutate("robot_fault")}>Inject Fault</Button>
              <Button variant="outline" size="sm" onClick={() => injectFleet.mutate("clear_all")}>Clear Faults</Button>
            </>
          )}
          <Button variant="outline" size="icon" onClick={() => setFullscreen(!fullscreen)} title="Toggle fullscreen"><Maximize2 className="h-4 w-4" /></Button>
        </div>
      </div>

      {route && (
        <div className="flex flex-wrap items-center gap-4 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-xs text-cyan-200">
          <span>OR-Tools Picking Route: <b>{route.total_distance_m} m</b> (naive: {route.naive_distance_m} m)</span>
          <Badge variant="success">Saved {route.distance_saved_pct}%</Badge>
          <span>Stops: {route.stops.length}</span>
        </div>
      )}

      {showSafety && safety && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-2 text-xs text-red-200">
          <span><b>EMERGENCY EVACUATION SIMULATION:</b> {safety.exits.length} exits · {safety.evacuation_routes.length} routes · {safety.blocked_aisles.length} blocked aisles</span>
          <span className="text-red-300">{safety.disclaimer}</span>
        </div>
      )}

      {showSimAgents && simAgents && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-4 py-2 text-xs text-amber-200">
          <Badge variant="warning">{simAgents.label}</Badge>
          {simAgents.agents.map((a) => <span key={a.id}>{a.label}: {a.task}</span>)}
        </div>
      )}

      <div className={fullscreen ? "fixed inset-0 z-50 bg-[#0a0e1a]" : "grid gap-4 lg:grid-cols-[1fr_320px]"}>
        <Card className={fullscreen ? "h-full rounded-none" : "h-[600px]"}>
          <CardContent className="h-full p-0">
            {isLoading ? (
              <div className="flex h-full items-center justify-center"><div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" /></div>
            ) : twinData ? (
              viewMode === "2d" ? (
                <FallbackMap2D data={twinData} selectedRackId={selectedRack?.id ?? null} onSelectRack={handleSelectRack} routePath={activeRoutePath} />
              ) : (
                <Suspense fallback={<div className="flex h-full items-center justify-center text-slate-400">Loading 3D scene...</div>}>
                  <WarehouseScene
                    data={twinData}
                    selectedRackId={selectedRack?.id ?? null}
                    onSelectRack={handleSelectRack}
                    cameraPreset={cameraPreset}
                    routePath={activeRoutePath}
                    qualityTier={qualityTier}
                    layerMode={layerMode}
                    fleetRobots={fleetRobots}
                  />
                </Suspense>
              )
            ) : (
              <div className="flex h-full items-center justify-center text-slate-400">Select a warehouse</div>
            )}
          </CardContent>
        </Card>

        {!fullscreen && (
          <div className="space-y-4">
            {showEditor && (
              <Card className="border-amber-500/40">
                <CardHeader className="pb-2">
                  <CardTitle className="flex items-center justify-between text-sm">
                    <span>Layout Draft Editor</span>
                    <Badge variant="warning">DRAFT MODE</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs">
                  <p className="text-slate-400">Click any rack, adjust coordinates, save draft &amp; approve before live apply.</p>
                  <Input placeholder="Draft name" value={draftName} onChange={(e) => setDraftName(e.target.value)} />
                  {selectedRack ? (
                    <div className="grid grid-cols-2 gap-2">
                      <Input type="number" step="0.5" value={editX} onChange={(e) => setEditX(e.target.value)} placeholder="X (m)" />
                      <Input type="number" step="0.5" value={editY} onChange={(e) => setEditY(e.target.value)} placeholder="Y (m)" />
                    </div>
                  ) : (
                    <p className="text-amber-300">Select a rack on the map to reposition it.</p>
                  )}
                  <Button size="sm" className="w-full" disabled={!selectedRack || createDraft.isPending} onClick={() => createDraft.mutate()}>
                    Save &amp; Validate Draft
                  </Button>
                  {editorMsg && <p className="text-cyan-300">{editorMsg}</p>}
                  {drafts.slice(0, 3).map((d) => (
                    <div key={d.id} className="flex items-center justify-between rounded bg-slate-800/50 p-2">
                      <span className="truncate">{d.name}</span>
                      {d.status === "draft" && d.validation_report?.valid ? (
                        <Button size="sm" variant="outline" onClick={() => approveDraft.mutate(d.id)}>Approve</Button>
                      ) : (
                        <Badge variant={d.status === "approved" ? "success" : "destructive"}>{d.status}</Badge>
                      )}
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-sm"><Layers className="h-4 w-4 text-blue-400" />Capacity Legend</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                {[
                  { color: "bg-emerald-500", label: "Normal (< 65%)" },
                  { color: "bg-yellow-500", label: "Near Capacity (65-85%)" },
                  { color: "bg-red-500", label: "Critical (> 85%)" },
                  { color: "bg-slate-600", label: "Empty" },
                  { color: "bg-blue-500", label: "Selected / Search Match" },
                ].map((item) => (
                  <div key={item.label} className="flex items-center gap-2"><div className={`h-3 w-3 rounded ${item.color}`} /><span className="text-xs text-slate-300">{item.label}</span></div>
                ))}
              </CardContent>
            </Card>

            <RackInspector rack={selectedRack ? twinData?.racks.find((r) => r.id === selectedRack.id) ?? selectedRack : null} />

            {twinData && (
              <Card>
                <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-sm"><Eye className="h-4 w-4 text-cyan-400" />Scene Stats</CardTitle></CardHeader>
                <CardContent className="space-y-2 text-xs text-slate-400">
                  <div className="flex justify-between"><span>Racks</span><span className="text-white">{twinData.racks?.length || 0}</span></div>
                  <div className="flex justify-between"><span>Bins</span><span className="text-white">{twinData.bins?.length || 0}</span></div>
                  <div className="flex justify-between"><span>Zones</span><span className="text-white">{twinData.zones?.length || 0}</span></div>
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
