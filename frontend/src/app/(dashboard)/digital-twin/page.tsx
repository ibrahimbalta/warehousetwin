"use client";
import React, { useState, useEffect, Suspense, useCallback } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Search, Route, Map as MapIcon, Box, ShieldAlert, Wrench, Bot, Play, Pause,
  SkipBack, SkipForward, RotateCcw, Compass, Eye, Building2, Send, X, ArrowUpRight, Cpu,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { api, ApiError } from "@/lib/api";
import { formatNumber } from "@/lib/utils";
import {
  WarehouseScene,
  type TwinRack,
  type TwinData,
  type CameraPreset,
  type ViewScope,
  type QualityTier,
  type SceneLayerMode,
  type SimFleetRobot,
} from "@/components/twin/warehouse-scene";
import { JOURNEY_STAGES, stageWorldPos, type JourneyStage } from "@/components/twin/journey-stages";
import { FallbackMap2D } from "@/components/twin/fallback-map-2d";
import { RackInspector } from "@/components/twin/rack-inspector";

interface WarehouseItem { id: string; code: string; name: string }
interface OrderItem { id: string; order_number: string; order_type: string; status: string; partner_name?: string; lines: { sku: string; quantity: number }[] }
interface DashKpis { kpis: { total_products: number; total_orders: number } }
interface RouteResponse { total_distance_m: number; naive_distance_m: number; distance_saved_pct: number; path: [number, number, number][]; stops: { bin_code: string }[] }
interface SafetyPlan { disclaimer: string; exits: { id: string }[]; blocked_aisles: { aisle_code: string }[]; evacuation_routes: { path: [number, number, number][] }[] }
interface DraftItem { id: string; name: string; status: string; validation_report?: { valid: boolean } }

type RightPanel = "none" | "rack" | "stage" | "ai" | "draft";

export default function DigitalTwinPage() {
  const qc = useQueryClient();
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string | null>(null);
  const [viewScope, setViewScope] = useState<ViewScope>("exterior");
  const [viewMode, setViewMode] = useState<"3d" | "2d">("3d");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("iso");
  const [qualityTier, setQualityTier] = useState<QualityTier>("medium");
  const [layerMode, setLayerMode] = useState<SceneLayerMode>("capacity");
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [resetNonce, setResetNonce] = useState(0);

  // Search & 3D Focus / Highlighting
  const [searchQuery, setSearchQuery] = useState("");
  const [focusTarget, setFocusTarget] = useState<[number, number, number] | null>(null);
  const [aiHighlightIds, setAiHighlightIds] = useState<Set<string>>(new Set());

  // Selection & Right Drawer
  const [rightPanel, setRightPanel] = useState<RightPanel>("none");
  const [selectedRack, setSelectedRack] = useState<TwinRack | null>(null);
  const [selectedStage, setSelectedStage] = useState<JourneyStage>(JOURNEY_STAGES[0]);

  // Package Journey
  const [selectedOrderId, setSelectedOrderId] = useState<string>("demo-journey");
  const [journeyStageIdx, setJourneyStageIdx] = useState(0);
  const [journeyPlaying, setJourneyPlaying] = useState(false);
  const [journeySpeed, setJourneySpeed] = useState(1);
  const [followPackage, setFollowPackage] = useState(false);

  // Operational overlays
  const [route, setRoute] = useState<RouteResponse | null>(null);
  const [showSafety, setShowSafety] = useState(false);
  const [fleetRobots, setFleetRobots] = useState<SimFleetRobot[]>([]);
  const [fleetTick, setFleetTick] = useState(0);

  // AI Digital Twin Assistant state
  const [aiInput, setAiInput] = useState("");
  const [aiReply, setAiReply] = useState<{ content: string; timestamp?: string } | null>(null);

  // Layout Draft Editor state
  const [draftName, setDraftName] = useState("Rack Reposition Draft");
  const [editX, setEditX] = useState("");
  const [editY, setEditY] = useState("");
  const [editorMsg, setEditorMsg] = useState("");

  // Live backend queries
  const { data: warehouses = [] } = useQuery<WarehouseItem[]>({ queryKey: ["warehouses"], queryFn: () => api.get("/warehouses") });
  const whId = selectedWarehouseId || warehouses[0]?.id || null;

  const { data: twinData, isLoading } = useQuery<TwinData>({
    queryKey: ["digital-twin", whId, searchQuery],
    queryFn: () => api.get(`/digital-twin/${whId}${searchQuery ? `?sku_query=${encodeURIComponent(searchQuery)}` : ""}`),
    enabled: !!whId,
  });
  const { data: orders = [] } = useQuery<OrderItem[]>({ queryKey: ["orders"], queryFn: () => api.get("/orders") });
  const { data: dash } = useQuery<DashKpis>({ queryKey: ["dashboard"], queryFn: () => api.get("/analytics/dashboard") });
  const { data: safety } = useQuery<SafetyPlan>({
    queryKey: ["twin-safety", whId],
    queryFn: () => api.get(`/digital-twin/${whId}/safety-evacuation`),
    enabled: !!whId && showSafety,
  });
  const { data: drafts = [] } = useQuery<DraftItem[]>({
    queryKey: ["twin-drafts", whId],
    queryFn: () => api.get(`/digital-twin/${whId}/layout-drafts`),
    enabled: !!whId && rightPanel === "draft",
  });

  // Mutations
  const optimizeRoute = useMutation({
    mutationFn: () => api.post<RouteResponse>("/routing/optimize", { warehouse_id: whId, persist: false }),
    onSuccess: (res) => { setViewScope("interior"); setRoute(res); },
  });

  const stepFleet = useMutation({
    mutationFn: () => api.post<{ tick: number; robots: SimFleetRobot[] }>(`/fleet-sim/${whId}/step`, { ticks: 5 }),
    onSuccess: (res) => { setViewScope("interior"); setFleetRobots(res.robots); setFleetTick(res.tick); },
  });

  const askAI = useMutation({
    mutationFn: (message: string) => api.post<{ content: string; data_timestamp?: string }>("/ai/chat", { message, warehouse_id: whId }),
    onSuccess: (res, message) => {
      setAiReply({ content: res.content, timestamp: res.data_timestamp });
      // Highlight matching racks in 3D when user asks about fullest / critical / congested racks
      if (twinData && /dolu|full|critical|kritik|yoğun|overloaded/i.test(message)) {
        const topRacks = [...twinData.racks]
          .filter((r) => r.on_hand > 0)
          .sort((a, b) => b.utilization_pct - a.utilization_pct)
          .slice(0, 4);
        setAiHighlightIds(new Set(topRacks.map((r) => r.id)));
        if (topRacks[0]) {
          setViewScope("interior");
          setFocusTarget([topRacks[0].x, topRacks[0].height_m / 2, topRacks[0].y]);
        }
      }
    },
  });

  const createDraft = useMutation({
    mutationFn: () =>
      api.post(`/digital-twin/${whId}/layout-drafts`, {
        name: draftName,
        changes: { moved_racks: selectedRack ? [{ id: selectedRack.id, code: selectedRack.code, x: Number(editX), y: Number(editY) }] : [] },
      }),
    onSuccess: () => { setEditorMsg("Draft validated. Approve below to apply."); qc.invalidateQueries({ queryKey: ["twin-drafts", whId] }); },
    onError: (e) => setEditorMsg(e instanceof ApiError ? e.message : "Draft failed"),
  });

  const approveDraft = useMutation({
    mutationFn: (id: string) => api.post(`/digital-twin/layout-drafts/${id}/approve`),
    onSuccess: () => {
      setEditorMsg("Draft approved & applied to live layout.");
      qc.invalidateQueries({ queryKey: ["twin-drafts", whId] });
      qc.invalidateQueries({ queryKey: ["digital-twin", whId] });
    },
  });

  // Search focus handler: zoom smoothly to matching rack or SKU
  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!twinData || !searchQuery.trim()) return;
    const q = searchQuery.trim().toLowerCase();
    const matchedRack = twinData.racks.find(
      (r) =>
        r.code.toLowerCase().includes(q) ||
        r.highlighted ||
        r.items.some((it) => it.sku.toLowerCase().includes(q) || it.product_name.toLowerCase().includes(q))
    );
    if (matchedRack) {
      setViewScope("interior");
      setFollowPackage(false);
      setSelectedRack(matchedRack);
      setEditX(String(matchedRack.x));
      setEditY(String(matchedRack.y));
      setRightPanel("rack");
      setFocusTarget([matchedRack.x + matchedRack.length_m / 2, matchedRack.height_m / 2, matchedRack.y + matchedRack.depth_m / 2]);
    }
  };

  const handleSelectRack = useCallback((r: TwinRack) => {
    setSelectedRack(r);
    setEditX(String(r.x));
    setEditY(String(r.y));
    setRightPanel((prev) => (prev === "draft" ? "draft" : "rack"));
  }, []);

  const handleSelectStage = useCallback((stage: JourneyStage) => {
    setSelectedStage(stage);
    setJourneyStageIdx(stage.index);
    setRightPanel("stage");
    if (twinData) {
      setViewScope("interior");
      setFocusTarget(stageWorldPos(stage, twinData.warehouse.length_m, twinData.warehouse.width_m));
    }
  }, [twinData]);

  // Keyboard shortcuts: E=Exterior, I=Interior, F=Follow, R=Reset, O=AutoOrbit, Space=Play/Pause, Left/Right=Stage
  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      const tag = (ev.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      const k = ev.key.toLowerCase();
      if (k === "e") { setViewScope("exterior"); setFollowPackage(false); setFocusTarget(null); }
      else if (k === "i") { setViewScope("interior"); setFocusTarget(null); }
      else if (k === "f") { setViewScope("interior"); setFollowPackage((v) => !v); }
      else if (k === "o") { setAutoOrbit((v) => !v); }
      else if (k === "r") { setFocusTarget(null); setFollowPackage(false); setAiHighlightIds(new Set()); setResetNonce((n) => n + 1); }
      else if (ev.code === "Space") { ev.preventDefault(); setViewScope("interior"); setJourneyPlaying((p) => !p); }
      else if (ev.key === "ArrowRight") { setViewScope("interior"); setJourneyStageIdx((i) => (i + 1) % JOURNEY_STAGES.length); }
      else if (ev.key === "ArrowLeft") { setViewScope("interior"); setJourneyStageIdx((i) => (i - 1 + JOURNEY_STAGES.length) % JOURNEY_STAGES.length); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Real live statistics derived from backend responses
  const totalCap = twinData?.racks.reduce((s, r) => s + r.total_capacity, 0) ?? 0;
  const usedCap = twinData?.racks.reduce((s, r) => s + r.on_hand, 0) ?? 0;
  const freeCap = Math.max(0, totalCap - usedCap);
  const pendingInbound = orders.filter((o) => o.order_type === "inbound" && o.status !== "received" && o.status !== "cancelled").length;
  const activeOutbound = orders.filter((o) => o.order_type === "outbound" && o.status !== "shipped" && o.status !== "cancelled").length;
  const activeOrder = orders.find((o) => o.id === selectedOrderId);
  const activeRoutePath = showSafety && safety?.evacuation_routes?.[0]?.path ? safety.evacuation_routes[0].path : route?.path;

  return (
    <div className="relative h-[calc(100vh-6rem)] w-full overflow-hidden rounded-2xl border border-slate-800 bg-[#060a14] shadow-2xl">
      {/* FULL-SCREEN 3D / 2D CANVAS */}
      <div className="absolute inset-0">
        {isLoading ? (
          <div className="flex h-full items-center justify-center"><div className="h-9 w-9 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" /></div>
        ) : twinData ? (
          viewMode === "2d" ? (
            <FallbackMap2D data={twinData} selectedRackId={selectedRack?.id ?? null} onSelectRack={handleSelectRack} routePath={activeRoutePath} />
          ) : (
            <Suspense fallback={<div className="flex h-full items-center justify-center text-slate-400">Loading 3D Warehouse...</div>}>
              <WarehouseScene
                data={twinData}
                selectedRackId={selectedRack?.id ?? null}
                highlightedRackIds={aiHighlightIds}
                onSelectRack={handleSelectRack}
                onSelectStage={handleSelectStage}
                viewScope={viewScope}
                cameraPreset={cameraPreset}
                autoOrbit={autoOrbit}
                focusTarget={focusTarget}
                resetNonce={resetNonce}
                routePath={activeRoutePath}
                qualityTier={qualityTier}
                layerMode={layerMode}
                fleetRobots={fleetRobots}
                journeyStageIndex={journeyStageIdx}
                journeyPlaying={journeyPlaying}
                journeySpeed={journeySpeed}
                followPackage={followPackage}
                onAdvanceStage={setJourneyStageIdx}
              />
            </Suspense>
          )
        ) : (
          <div className="flex h-full items-center justify-center text-slate-400">No warehouse available</div>
        )}
      </div>

      {/* TOP FLOATING NAVIGATION & SEARCH BAR */}
      <div className="pointer-events-none absolute inset-x-4 top-4 z-20 flex flex-wrap items-center justify-between gap-2">
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl border border-slate-700/70 bg-[#0a0e1a]/85 px-3 py-2 backdrop-blur-md">
          <div className="flex items-center gap-1.5 pr-2">
            <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
            <span className="text-xs font-bold tracking-wider text-cyan-300">LIVE TWIN</span>
          </div>
          {warehouses.length > 0 && (
            <Select value={whId || ""} onValueChange={(v) => { setSelectedWarehouseId(v); setSelectedRack(null); setRoute(null); setFocusTarget(null); }}>
              <SelectTrigger className="h-8 w-44 text-xs"><SelectValue placeholder="Warehouse" /></SelectTrigger>
              <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
            </Select>
          )}
          <div className="flex rounded-lg border border-slate-700 p-0.5">
            <Button size="sm" variant={viewScope === "exterior" ? "default" : "ghost"} className="h-7 px-2.5 text-xs" onClick={() => { setViewScope("exterior"); setFollowPackage(false); setFocusTarget(null); }}>
              <Building2 className="mr-1 h-3.5 w-3.5" />Exterior
            </Button>
            <Button size="sm" variant={viewScope === "interior" ? "default" : "ghost"} className="h-7 px-2.5 text-xs" onClick={() => { setViewScope("interior"); setFocusTarget(null); }}>
              <Eye className="mr-1 h-3.5 w-3.5" />Interior
            </Button>
          </div>
          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search SKU, Rack, Order..."
              className="h-8 w-48 pl-8 text-xs"
            />
          </form>
        </div>

        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-700/70 bg-[#0a0e1a]/85 px-2.5 py-2 backdrop-blur-md">
          <Button size="sm" variant={rightPanel === "ai" ? "default" : "outline"} className="h-7 px-2.5 text-xs" onClick={() => setRightPanel(rightPanel === "ai" ? "none" : "ai")}>
            <Bot className="mr-1 h-3.5 w-3.5 text-cyan-400" />AI Copilot
          </Button>
          <Button size="sm" variant={route ? "default" : "outline"} className="h-7 px-2.5 text-xs" disabled={!whId} onClick={() => (route ? setRoute(null) : optimizeRoute.mutate())}>
            <Route className="mr-1 h-3.5 w-3.5" />Route
          </Button>
          <Button size="sm" variant={fleetRobots.length > 0 ? "default" : "outline"} className="h-7 px-2.5 text-xs" disabled={!whId} onClick={() => stepFleet.mutate()}>
            <Cpu className="mr-1 h-3.5 w-3.5" />Fleet {fleetTick > 0 ? `T${fleetTick}` : ""}
          </Button>
          <Button size="sm" variant={showSafety ? "destructive" : "outline"} className="h-7 px-2.5 text-xs" onClick={() => { setViewScope("interior"); setShowSafety(!showSafety); }}>
            <ShieldAlert className="mr-1 h-3.5 w-3.5" />Safety
          </Button>
          <Button size="sm" variant={rightPanel === "draft" ? "default" : "outline"} className="h-7 px-2.5 text-xs" onClick={() => { setViewScope("interior"); setRightPanel(rightPanel === "draft" ? "none" : "draft"); }}>
            <Wrench className="mr-1 h-3.5 w-3.5" />Draft
          </Button>
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setViewMode(viewMode === "3d" ? "2d" : "3d")}>
            {viewMode === "3d" ? <><MapIcon className="mr-1 h-3.5 w-3.5" />2D</> : <><Box className="mr-1 h-3.5 w-3.5" />3D</>}
          </Button>
        </div>
      </div>

      {/* LEFT NARROW LIVE TELEMETRY / STATS PANEL (REAL BACKEND DATA ONLY) */}
      {twinData && (
        <aside className="absolute left-4 top-20 z-20 hidden w-56 space-y-2 rounded-xl border border-slate-700/70 bg-[#0a0e1a]/82 p-3 text-xs backdrop-blur-md lg:block">
          <div className="border-b border-slate-800 pb-2">
            <p className="font-mono text-[10px] text-cyan-400">{twinData.warehouse.code}</p>
            <p className="truncate font-semibold text-white">{twinData.warehouse.name}</p>
            <p className="text-[10px] text-slate-400">
              {twinData.warehouse.length_m}m × {twinData.warehouse.width_m}m × {twinData.warehouse.height_m}m
            </p>
          </div>
          <div className="space-y-1.5 text-slate-300">
            <div className="flex justify-between"><span className="text-slate-400">Total Products</span><span className="font-semibold text-white">{dash?.kpis.total_products ?? 0}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Locations (Bins)</span><span className="font-semibold text-white">{twinData.bins.length}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Used Capacity</span><span className="font-semibold text-emerald-400">{formatNumber(Math.round(usedCap))}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Free Capacity</span><span className="font-semibold text-slate-200">{formatNumber(Math.round(freeCap))}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Active Orders</span><span className="font-semibold text-cyan-400">{orders.length}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Pending Inbound</span><span className="font-semibold text-amber-400">{pendingInbound}</span></div>
            <div className="flex justify-between"><span className="text-slate-400">Active Outbound</span><span className="font-semibold text-purple-400">{activeOutbound}</span></div>
          </div>
          {viewScope === "exterior" && (
            <Button size="sm" className="mt-1 w-full text-xs" onClick={() => setViewScope("interior")}>
              Enter Warehouse (I)
            </Button>
          )}
        </aside>
      )}

      {/* RIGHT FLOATING CONTEXT DRAWER (Rack / Operational Area / AI Copilot / Layout Draft) */}
      {rightPanel !== "none" && (
        <aside className="absolute right-4 top-20 z-20 max-h-[calc(100%-12rem)] w-80 overflow-y-auto rounded-xl border border-slate-700/80 bg-[#0a0e1a]/90 p-3 backdrop-blur-md">
          <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
              {rightPanel === "rack" ? "Rack Details" : rightPanel === "stage" ? "Operational Area" : rightPanel === "ai" ? "AI Twin Copilot" : "Layout Draft Editor"}
            </span>
            <button onClick={() => setRightPanel("none")} className="text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>
          </div>

          {rightPanel === "rack" && (
            <RackInspector rack={selectedRack ? twinData?.racks.find((r) => r.id === selectedRack.id) ?? selectedRack : null} />
          )}

          {rightPanel === "stage" && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-white">{selectedStage.name}</h3>
                <Badge style={{ backgroundColor: `${selectedStage.color}25`, color: selectedStage.color }}>
                  Stage {selectedStage.index + 1}/7
                </Badge>
              </div>
              <p className="text-slate-300">{selectedStage.description}</p>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-slate-800/60 p-2"><span className="text-slate-400">Utilization</span><p className="text-sm font-bold text-white">{twinData?.warehouse.utilization_pct ?? 0}%</p></div>
                <div className="rounded bg-slate-800/60 p-2"><span className="text-slate-400">Active Orders</span><p className="text-sm font-bold text-cyan-400">{orders.length}</p></div>
              </div>
              <Link href={selectedStage.wmsHref} className="flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 font-medium text-white hover:bg-blue-700">
                {selectedStage.wmsLabel} <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          {rightPanel === "ai" && (
            <div className="space-y-3 text-xs">
              <p className="text-slate-400">Ask about live stock, bottlenecks, or highlight critical racks directly in 3D.</p>
              <div className="flex flex-wrap gap-1">
                {["En dolu rafları göster", "Which products are below minimum stock?", "What is the shortest picking route?"].map((q) => (
                  <button key={q} onClick={() => askAI.mutate(q)} className="rounded border border-slate-700 bg-slate-800/60 px-2 py-1 text-left text-[11px] text-slate-200 hover:border-cyan-500">
                    {q}
                  </button>
                ))}
              </div>
              <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (aiInput.trim().length >= 2) { askAI.mutate(aiInput); setAiInput(""); } }}>
                <Input value={aiInput} onChange={(e) => setAiInput(e.target.value)} placeholder="Ask AI Twin..." className="h-8 text-xs" />
                <Button size="icon" className="h-8 w-8 shrink-0" type="submit" disabled={askAI.isPending}><Send className="h-3.5 w-3.5" /></Button>
              </form>
              {askAI.isPending && <p className="text-slate-400">Analyzing live warehouse state...</p>}
              {aiReply && (
                <div className="rounded-lg bg-slate-800/70 p-2.5 text-slate-200">
                  <p className="whitespace-pre-wrap">{aiReply.content}</p>
                  {aiHighlightIds.size > 0 && <Badge variant="default" className="mt-2">{aiHighlightIds.size} rack(s) highlighted in 3D</Badge>}
                </div>
              )}
            </div>
          )}

          {rightPanel === "draft" && (
            <div className="space-y-2 text-xs">
              <p className="text-slate-400">Select a rack, set draft coordinates, validate &amp; approve before live apply.</p>
              <Input value={draftName} onChange={(e) => setDraftName(e.target.value)} className="h-8 text-xs" />
              {selectedRack ? (
                <div className="grid grid-cols-2 gap-2">
                  <Input type="number" step="0.5" value={editX} onChange={(e) => setEditX(e.target.value)} placeholder="X (m)" className="h-8 text-xs" />
                  <Input type="number" step="0.5" value={editY} onChange={(e) => setEditY(e.target.value)} placeholder="Y (m)" className="h-8 text-xs" />
                </div>
              ) : <p className="text-amber-300">Click any rack in Interior mode.</p>}
              <Button size="sm" className="w-full" disabled={!selectedRack || createDraft.isPending} onClick={() => createDraft.mutate()}>Save &amp; Validate Draft</Button>
              {editorMsg && <p className="text-cyan-300">{editorMsg}</p>}
              {drafts.slice(0, 3).map((d) => (
                <div key={d.id} className="flex items-center justify-between rounded bg-slate-800/60 p-2">
                  <span className="truncate">{d.name}</span>
                  {d.status === "draft" && d.validation_report?.valid ? (
                    <Button size="sm" variant="outline" className="h-6 text-[11px]" onClick={() => approveDraft.mutate(d.id)}>Approve</Button>
                  ) : <Badge variant={d.status === "approved" ? "success" : "destructive"}>{d.status}</Badge>}
                </div>
              ))}
            </div>
          )}
        </aside>
      )}

      {/* BOTTOM FLOATING PACKAGE JOURNEY TIMELINE & CAMERA CONTROLS */}
      <div className="absolute inset-x-4 bottom-4 z-20 space-y-2 rounded-xl border border-slate-700/80 bg-[#0a0e1a]/88 p-3 backdrop-blur-md">
        {/* 7-Stage Package Journey Timeline */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-amber-400">Package Journey</span>
            <Select value={selectedOrderId} onValueChange={setSelectedOrderId}>
              <SelectTrigger className="h-7 w-44 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="demo-journey">Simulated Parcel #001</SelectItem>
                {orders.map((o) => <SelectItem key={o.id} value={o.id}>{o.order_number} ({o.status})</SelectItem>)}
              </SelectContent>
            </Select>
            {activeOrder && <Badge variant="outline" className="text-[10px]">{activeOrder.lines.map((l) => `${l.sku}×${l.quantity}`).join(", ")}</Badge>}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            {JOURNEY_STAGES.map((st, idx) => (
              <button
                key={st.id}
                onClick={() => handleSelectStage(st)}
                className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                  idx === journeyStageIdx ? "bg-blue-600 text-white" : "bg-slate-800/70 text-slate-400 hover:text-white"
                }`}
              >
                {idx + 1}. {st.shortName}
              </button>
            ))}
          </div>
        </div>

        {/* Playback, Camera, Speed & Quality Controls */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2">
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => { setViewScope("interior"); setJourneyStageIdx((i) => (i - 1 + 7) % 7); }} title="Previous Stage (←)">
              <SkipBack className="h-3.5 w-3.5" />
            </Button>
            <Button size="sm" variant={journeyPlaying ? "default" : "outline"} className="h-7 px-2.5 text-xs" onClick={() => { setViewScope("interior"); setJourneyPlaying(!journeyPlaying); }} title="Play / Pause (Space)">
              {journeyPlaying ? <><Pause className="mr-1 h-3.5 w-3.5" />Pause</> : <><Play className="mr-1 h-3.5 w-3.5" />Play</>}
            </Button>
            <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => { setViewScope("interior"); setJourneyStageIdx((i) => (i + 1) % 7); }} title="Next Stage (→)">
              <SkipForward className="h-3.5 w-3.5" />
            </Button>
            <Button size="sm" variant={followPackage ? "default" : "outline"} className="h-7 px-2.5 text-xs" onClick={() => { setViewScope("interior"); setFollowPackage(!followPackage); }} title="Follow Package (F)">
              Follow Package
            </Button>
            <div className="flex rounded border border-slate-700 p-0.5 text-[11px]">
              {[0.5, 1, 2].map((sp) => (
                <button key={sp} onClick={() => setJourneySpeed(sp)} className={`rounded px-1.5 py-0.5 ${journeySpeed === sp ? "bg-blue-600 text-white" : "text-slate-400"}`}>
                  {sp}x
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant={autoOrbit ? "default" : "outline"} className="h-7 px-2 text-xs" onClick={() => setAutoOrbit(!autoOrbit)} title="Auto Orbit (O)">
              <Compass className="mr-1 h-3.5 w-3.5" />Orbit
            </Button>
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => { setFocusTarget(null); setFollowPackage(false); setAiHighlightIds(new Set()); setResetNonce((n) => n + 1); }} title="Reset Camera (R)">
              <RotateCcw className="mr-1 h-3.5 w-3.5" />Reset
            </Button>
            {viewMode === "3d" && viewScope === "interior" && (
              <>
                {(["iso", "top", "front", "side"] as CameraPreset[]).map((p) => (
                  <Button key={p} size="sm" variant={cameraPreset === p ? "secondary" : "outline"} className="h-7 px-2 text-[11px] uppercase" onClick={() => { setFocusTarget(null); setCameraPreset(p); }}>
                    {p}
                  </Button>
                ))}
                <Select value={layerMode} onValueChange={(v) => setLayerMode(v as SceneLayerMode)}>
                  <SelectTrigger className="h-7 w-24 text-[11px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="capacity">Capacity</SelectItem>
                    <SelectItem value="heatmap">Heatmap</SelectItem>
                    <SelectItem value="traffic">Traffic</SelectItem>
                  </SelectContent>
                </Select>
              </>
            )}
            <Select value={qualityTier} onValueChange={(v) => setQualityTier(v as QualityTier)}>
              <SelectTrigger className="h-7 w-24 text-[11px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="low">Low GPU</SelectItem>
                <SelectItem value="medium">Med GPU</SelectItem>
                <SelectItem value="high">High GPU</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
    </div>
  );
}
