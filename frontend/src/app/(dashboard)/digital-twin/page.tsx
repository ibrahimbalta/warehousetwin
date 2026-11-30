"use client";
import React, { useState, useEffect, Suspense, useCallback } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Search, Route, Map as MapIcon, Box, ShieldAlert, Wrench, Bot, Play, Pause,
  SkipBack, SkipForward, RotateCcw, Compass, Eye, Building2, Send, X, ArrowUpRight,
  Cpu, Layers, Sun, Moon, FlaskConical, Activity, Radio,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { api, ApiError } from "@/lib/api";
import { formatNumber } from "@/lib/utils";
import { useT } from "@/lib/i18n";
import { SECTOR_LIST, SECTOR_TEMPLATES, type SectorId } from "@/lib/sector-templates";
import {
  WarehouseScene,
  type TwinRack,
  type TwinData,
  type CameraPreset,
  type ViewScope,
  type QualityTier,
  type SceneLayerMode,
  type SceneLayerToggles,
  type SimFleetRobot,
} from "@/components/twin/warehouse-scene";
import { JOURNEY_STAGES, stageWorldPos, type JourneyStage } from "@/components/twin/journey-stages";
import { FallbackMap2D } from "@/components/twin/fallback-map-2d";
import { RackInspector } from "@/components/twin/rack-inspector";

interface WarehouseItem { id: string; code: string; name: string }
interface OrderItem { id: string; order_number: string; order_type: string; status: string; lines: { sku: string; quantity: number }[] }
interface DeviceItem { id: string; device_uid: string; name: string; device_type: string; status: string; telemetry_connected: boolean; last_values?: Record<string, number> | null }
interface DashKpis { kpis: { total_products: number; total_orders: number } }
interface RouteResponse { total_distance_m: number; naive_distance_m: number; distance_saved_pct: number; path: [number, number, number][]; stops: { bin_code: string }[] }
interface SafetyPlan { disclaimer: string; exits: { id: string }[]; blocked_aisles: { aisle_code: string }[]; evacuation_routes: { path: [number, number, number][] }[] }
interface DraftItem { id: string; name: string; status: string; validation_report?: { valid: boolean } }

type StudioMode = "explore" | "operate" | "simulate";
type RightPanel = "none" | "rack" | "stage" | "ai" | "draft";

export default function DigitalTwinPage() {
  const qc = useQueryClient();
  const t = useT();
  const [sectorId, setSectorId] = useState<SectorId>("warehousing");
  const [studioMode, setStudioMode] = useState<StudioMode>("explore");
  const [lightMode, setLightMode] = useState(false);
  const [selectedFloor, setSelectedFloor] = useState(0);
  const [timeRange, setTimeRange] = useState<"24h" | "7d" | "30d">("24h");
  const [leftTab, setLeftTab] = useState<"hierarchy" | "layers" | "stats">("hierarchy");
  const [visibleLayers, setVisibleLayers] = useState<SceneLayerToggles>({
    zones: true,
    racks: true,
    stations: true,
    equipment: true,
  });

  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string | null>(null);
  const [viewScope, setViewScope] = useState<ViewScope>("exterior");
  const [viewMode, setViewMode] = useState<"3d" | "2d">("3d");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("iso");
  const [qualityTier, setQualityTier] = useState<QualityTier>("medium");
  const [layerMode, setLayerMode] = useState<SceneLayerMode>("capacity");
  const [autoOrbit, setAutoOrbit] = useState(false);
  const [resetNonce, setResetNonce] = useState(0);

  const [searchQuery, setSearchQuery] = useState("");
  const [focusTarget, setFocusTarget] = useState<[number, number, number] | null>(null);
  const [aiHighlightIds, setAiHighlightIds] = useState<Set<string>>(new Set());

  const [rightPanel, setRightPanel] = useState<RightPanel>("none");
  const [selectedRack, setSelectedRack] = useState<TwinRack | null>(null);
  const [selectedStage, setSelectedStage] = useState<JourneyStage>(JOURNEY_STAGES[0]);

  const [selectedOrderId, setSelectedOrderId] = useState<string>("demo-journey");
  const [journeyStageIdx, setJourneyStageIdx] = useState(0);
  const [journeyPlaying, setJourneyPlaying] = useState(false);
  const [journeySpeed, setJourneySpeed] = useState(1);
  const [followPackage, setFollowPackage] = useState(false);

  const [route, setRoute] = useState<RouteResponse | null>(null);
  const [showSafety, setShowSafety] = useState(false);
  const [fleetRobots, setFleetRobots] = useState<SimFleetRobot[]>([]);
  const [fleetTick, setFleetTick] = useState(0);

  const [aiInput, setAiInput] = useState("");
  const [aiReply, setAiReply] = useState<{ kind: "ACTUAL" | "SIMULATED"; content: string } | null>(null);

  const [draftName, setDraftName] = useState("Rack Reposition Draft");
  const [editX, setEditX] = useState("");
  const [editY, setEditY] = useState("");
  const [editorMsg, setEditorMsg] = useState("");

  const sector = SECTOR_TEMPLATES[sectorId];

  // Live Authorized Backend Queries
  const { data: warehouses = [] } = useQuery<WarehouseItem[]>({ queryKey: ["warehouses"], queryFn: () => api.get("/warehouses") });
  const whId = selectedWarehouseId || warehouses[0]?.id || null;

  const { data: twinData, isLoading } = useQuery<TwinData>({
    queryKey: ["digital-twin", whId, searchQuery],
    queryFn: () => api.get(`/digital-twin/${whId}${searchQuery ? `?sku_query=${encodeURIComponent(searchQuery)}` : ""}`),
    enabled: !!whId,
  });
  const { data: orders = [] } = useQuery<OrderItem[]>({ queryKey: ["orders"], queryFn: () => api.get("/orders") });
  const { data: devices = [] } = useQuery<DeviceItem[]>({ queryKey: ["devices", whId], queryFn: () => api.get("/iot/devices"), enabled: !!whId });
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

  const liveSensors = devices.filter((d) => d.telemetry_connected && d.status === "online");

  // Mutations
  const optimizeRoute = useMutation({
    mutationFn: () => api.post<RouteResponse>("/routing/optimize", { warehouse_id: whId, persist: false }),
    onSuccess: (res) => { setViewScope("interior"); setRoute(res); },
  });

  const stepFleet = useMutation({
    mutationFn: () => api.post<{ tick: number; robots: SimFleetRobot[] }>(`/fleet-sim/${whId}/step`, { ticks: 5 }),
    onSuccess: (res) => { setStudioMode("simulate"); setViewScope("interior"); setFleetRobots(res.robots); setFleetTick(res.tick); },
  });

  const askAI = useMutation({
    mutationFn: async (message: string) => {
      // Capacity +20% what-if query -> triggers real non-destructive simulation
      if (whId && /kapasite.*20|capacity.*20|artırırsak|what if/i.test(message)) {
        const sim = await api.post<{
          label: string;
          deltas: { capacity_delta_units: number; utilization_delta_pct: number; picking_distance_delta_m: number };
        }>("/simulations", {
          warehouse_id: whId,
          name: "AI Studio +20% Capacity What-If",
          added_racks: 4,
          order_volume_multiplier: 1.0,
          storage_strategy: "abc_velocity",
          extra_capacity_per_bin: 20,
        });
        setStudioMode("simulate");
        return {
          kind: "SIMULATED" as const,
          content: `${sim.label}\n• Capacity delta: +${sim.deltas.capacity_delta_units} units\n• Utilization delta: ${sim.deltas.utilization_delta_pct}%\n• Picking distance delta: ${sim.deltas.picking_distance_delta_m} m`,
        };
      }
      const res = await api.post<{ content: string }>("/ai/chat", { message, warehouse_id: whId });
      return { kind: "ACTUAL" as const, content: res.content };
    },
    onSuccess: (res, message) => {
      setAiReply(res);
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

  const totalCap = twinData?.racks.reduce((s, r) => s + r.total_capacity, 0) ?? 0;
  const usedCap = twinData?.racks.reduce((s, r) => s + r.on_hand, 0) ?? 0;
  const freeCap = Math.max(0, totalCap - usedCap);
  const activeRoutePath = showSafety && safety?.evacuation_routes?.[0]?.path ? safety.evacuation_routes[0].path : route?.path;
  const panelCls = lightMode
    ? "border-slate-300/90 bg-white/88 text-slate-900"
    : "border-slate-700/75 bg-[#0a0e1a]/86 text-slate-100";

  return (
    <div className="relative h-[calc(100vh-6rem)] w-full overflow-hidden rounded-2xl border border-slate-800 bg-[#060a14] shadow-2xl">
      {/* CENTER FULL-SCREEN 3D / 2D CANVAS */}
      <div className="absolute inset-0">
        {isLoading ? (
          <div className="flex h-full items-center justify-center"><div className="h-9 w-9 animate-spin rounded-full border-2 border-cyan-400 border-t-transparent" /></div>
        ) : twinData ? (
          viewMode === "2d" ? (
            <FallbackMap2D data={twinData} selectedRackId={selectedRack?.id ?? null} onSelectRack={handleSelectRack} routePath={activeRoutePath} />
          ) : (
            <Suspense fallback={<div className="flex h-full items-center justify-center text-slate-400">{t("twin.loading")}</div>}>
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
                accentColor={sector.accentColor}
                lightMode={lightMode}
                visibleLayers={visibleLayers}
              />
            </Suspense>
          )
        ) : (
          <div className="flex h-full items-center justify-center text-slate-400">{t("twin.noFacility")}</div>
        )}
      </div>

      {/* TOP STUDIO NAVIGATION BAR */}
      <div className="pointer-events-none absolute inset-x-3 top-3 z-20 flex flex-wrap items-center justify-between gap-2">
        <div className={`pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl border px-3 py-1.5 backdrop-blur-md ${panelCls}`}>
          {/* Sector Selector (8 Universal Sectors) */}
          <Select value={sectorId} onValueChange={(v) => { setSectorId(v as SectorId); setSelectedFloor(0); }}>
            <SelectTrigger className="h-8 w-40 text-xs font-medium"><SelectValue /></SelectTrigger>
            <SelectContent>
              {SECTOR_LIST.map((s) => (
                <SelectItem key={s.id} value={s.id}>{t(`twin.sector.${s.id}`)}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Facility Selector */}
          {warehouses.length > 0 && (
            <Select value={whId || ""} onValueChange={(v) => { setSelectedWarehouseId(v); setSelectedRack(null); setRoute(null); setFocusTarget(null); }}>
              <SelectTrigger className="h-8 w-40 text-xs"><SelectValue placeholder={t("sim.warehouse")} /></SelectTrigger>
              <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
            </Select>
          )}

          {/* 3 Operating Modes: EXPLORE / OPERATE / SIMULATE */}
          <div className="flex rounded-lg border border-slate-700/70 p-0.5 text-xs">
            {(["explore", "operate", "simulate"] as StudioMode[]).map((m) => (
              <button
                key={m}
                onClick={() => {
                  setStudioMode(m);
                  if (m === "operate" || m === "simulate") setViewScope("interior");
                }}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wide transition-colors ${
                  studioMode === m ? "bg-blue-600 text-white" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {t(`twin.mode.${m}`)}
              </button>
            ))}
          </div>

          {/* Truthful Telemetry Status Badge (NEVER shows LIVE without real connected sensors) */}
          {studioMode === "simulate" ? (
            <Badge variant="warning" className="text-[10px]"><FlaskConical className="mr-1 h-3 w-3" />{t("twin.telemetry.sim")}</Badge>
          ) : liveSensors.length > 0 ? (
            <Badge variant="success" className="text-[10px]"><Radio className="mr-1 h-3 w-3 animate-pulse" />{t("twin.telemetry.live")} ({liveSensors.length})</Badge>
          ) : (
            <Badge variant="outline" className="text-[10px]"><Activity className="mr-1 h-3 w-3" />{t("twin.telemetry.none")}</Badge>
          )}
        </div>

        <div className={`pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border px-2.5 py-1.5 backdrop-blur-md ${panelCls}`}>
          <div className="flex rounded-lg border border-slate-700/70 p-0.5">
            <Button size="sm" variant={viewScope === "exterior" ? "default" : "ghost"} className="h-7 px-2 text-xs" onClick={() => { setViewScope("exterior"); setFollowPackage(false); setFocusTarget(null); }}>
              <Building2 className="mr-1 h-3.5 w-3.5" />{t("twin.ext")}
            </Button>
            <Button size="sm" variant={viewScope === "interior" ? "default" : "ghost"} className="h-7 px-2 text-xs" onClick={() => { setViewScope("interior"); setFocusTarget(null); }}>
              <Eye className="mr-1 h-3.5 w-3.5" />{t("twin.int")}
            </Button>
          </div>
          <Button size="sm" variant={rightPanel === "ai" ? "default" : "outline"} className="h-7 px-2 text-xs" onClick={() => setRightPanel(rightPanel === "ai" ? "none" : "ai")}>
            <Bot className="mr-1 h-3.5 w-3.5 text-cyan-400" />AI
          </Button>
          <Button size="sm" variant={route ? "default" : "outline"} className="h-7 px-2 text-xs" disabled={!whId} onClick={() => (route ? setRoute(null) : optimizeRoute.mutate())}>
            <Route className="mr-1 h-3.5 w-3.5" />{t("twin.route")}
          </Button>
          <Button size="sm" variant={fleetRobots.length > 0 ? "default" : "outline"} className="h-7 px-2 text-xs" disabled={!whId} onClick={() => stepFleet.mutate()}>
            <Cpu className="mr-1 h-3.5 w-3.5" />{t("twin.sim")} {fleetTick > 0 ? `T${fleetTick}` : ""}
          </Button>
          <Button size="sm" variant={showSafety ? "destructive" : "outline"} className="h-7 px-2 text-xs" onClick={() => { setViewScope("interior"); setShowSafety(!showSafety); }}>
            <ShieldAlert className="h-3.5 w-3.5" />
          </Button>
          <Button size="sm" variant={rightPanel === "draft" ? "default" : "outline"} className="h-7 px-2 text-xs" onClick={() => { setViewScope("interior"); setRightPanel(rightPanel === "draft" ? "none" : "draft"); }}>
            <Wrench className="h-3.5 w-3.5" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setViewMode(viewMode === "3d" ? "2d" : "3d")}>
            {viewMode === "3d" ? <MapIcon className="h-3.5 w-3.5" /> : <Box className="h-3.5 w-3.5" />}
          </Button>
          <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => setLightMode(!lightMode)} title="Toggle Light/Dark Studio Theme">
            {lightMode ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
          </Button>
        </div>
      </div>

      {/* LEFT SIDEBAR: SCENE HIERARCHY, LAYERS & LIVE STATS */}
      {twinData && (
        <aside className={`absolute left-3 top-16 z-20 hidden max-h-[calc(100%-11.5rem)] w-64 flex-col overflow-hidden rounded-xl border text-xs backdrop-blur-md lg:flex ${panelCls}`}>
          <div className="border-b border-slate-700/60 p-2">
            <form onSubmit={handleSearchSubmit} className="relative">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
              <Input value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} placeholder={t("twin.searchPlaceholder")} className="h-7 pl-8 text-xs" />
            </form>
            <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-slate-900/60 p-0.5 text-[11px]">
              {(["hierarchy", "layers", "stats"] as const).map((tb) => (
                <button key={tb} onClick={() => setLeftTab(tb)} className={`rounded py-1 ${leftTab === tb ? "bg-blue-600 text-white" : "text-slate-400"}`}>
                  {t(`twin.tab.${tb}`)}
                </button>
              ))}
            </div>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
            {leftTab === "hierarchy" && (
              <>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{t("twin.floors")} ({t(`twin.sector.${sectorId}`)})</div>
                <div className="flex flex-wrap gap-1">
                  {sector.floors.map((fl, idx) => (
                    <button key={fl} onClick={() => { setSelectedFloor(idx); setViewScope("interior"); }}
                      className={`rounded px-2 py-0.5 text-[11px] ${selectedFloor === idx ? "bg-blue-600 text-white" : "bg-slate-800/70 text-slate-300"}`}>
                      {fl}
                    </button>
                  ))}
                </div>

                <div className="pt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{t("twin.zones")} ({twinData.zones.length})</div>
                {twinData.zones.map((z) => (
                  <button key={z.id} onClick={() => { setViewScope("interior"); setFocusTarget([z.x + z.length_m / 2, 1, z.y + z.width_m / 2]); }}
                    className="flex w-full items-center justify-between rounded px-2 py-1 text-left hover:bg-slate-800/60">
                    <span className="truncate">{z.name}</span>
                    <span className="text-[10px] text-slate-400">{z.utilization_pct}%</span>
                  </button>
                ))}

                <div className="pt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{t("twin.assets")} ({twinData.racks.length})</div>
                {twinData.racks.slice(0, 8).map((r) => (
                  <button key={r.id} onClick={() => { setViewScope("interior"); handleSelectRack(r); setFocusTarget([r.x, r.height_m / 2, r.y]); }}
                    className={`flex w-full items-center justify-between rounded px-2 py-1 text-left hover:bg-slate-800/60 ${selectedRack?.id === r.id ? "bg-blue-600/20 text-cyan-300" : ""}`}>
                    <span className="font-mono">{r.code}</span>
                    <span className="text-[10px] text-slate-400">{r.utilization_pct}%</span>
                  </button>
                ))}

                <div className="pt-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{t("twin.sensors")} ({devices.length})</div>
                {devices.length === 0 ? (
                  <p className="text-[11px] text-slate-500">{t("twin.noSensors")}</p>
                ) : (
                  devices.slice(0, 5).map((d) => (
                    <div key={d.id} className="flex items-center justify-between rounded px-2 py-1">
                      <span className="truncate font-mono text-[11px]">{d.device_uid}</span>
                      <Badge variant={d.telemetry_connected ? "success" : "outline"} className="text-[9px]">{d.status}</Badge>
                    </div>
                  ))
                )}
              </>
            )}

            {leftTab === "layers" && (
              <div className="space-y-2">
                <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <Layers className="h-3.5 w-3.5" />{t("twin.layersTitle")}
                </p>
                {(Object.keys(visibleLayers) as (keyof SceneLayerToggles)[]).map((k) => (
                  <label key={k} className="flex cursor-pointer items-center justify-between rounded bg-slate-800/40 px-2.5 py-1.5 capitalize">
                    <span>{k}</span>
                    <input
                      type="checkbox"
                      checked={visibleLayers[k]}
                      onChange={(e) => setVisibleLayers((prev) => ({ ...prev, [k]: e.target.checked }))}
                    />
                  </label>
                ))}
              </div>
            )}

            {leftTab === "stats" && (
              <div className="space-y-1.5">
                <p className="font-semibold text-white">{twinData.warehouse.name}</p>
                <p className="text-[10px] text-slate-400">{t(`twin.sector.${sectorId}`)}</p>
                <div className="flex justify-between"><span>{t("twin.stat.products")}</span><b>{dash?.kpis.total_products ?? 0}</b></div>
                <div className="flex justify-between"><span>{t("twin.stat.locations")}</span><b>{twinData.bins.length}</b></div>
                <div className="flex justify-between"><span>{t("twin.stat.usedCap")}</span><b className="text-emerald-400">{formatNumber(Math.round(usedCap))}</b></div>
                <div className="flex justify-between"><span>{t("twin.stat.freeCap")}</span><b>{formatNumber(Math.round(freeCap))}</b></div>
                <div className="flex justify-between"><span>{t("twin.stat.orders")}</span><b className="text-cyan-400">{orders.length}</b></div>
                <div className="flex justify-between"><span>{t("twin.stat.liveSensors")}</span><b>{liveSensors.length} / {devices.length}</b></div>
              </div>
            )}
          </div>
        </aside>
      )}

      {/* RIGHT INSPECTOR & AI COPILOT DRAWER */}
      {rightPanel !== "none" && (
        <aside className={`absolute right-3 top-16 z-20 max-h-[calc(100%-11.5rem)] w-80 overflow-y-auto rounded-xl border p-3 backdrop-blur-md ${panelCls}`}>
          <div className="mb-2 flex items-center justify-between border-b border-slate-700/60 pb-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
              {rightPanel === "rack" ? t("twin.inspector.rack") : rightPanel === "stage" ? t("twin.inspector.stage") : rightPanel === "ai" ? t("twin.inspector.ai") : t("twin.inspector.draft")}
            </span>
            <button onClick={() => setRightPanel("none")} className="text-slate-400 hover:text-white"><X className="h-4 w-4" /></button>
          </div>

          {rightPanel === "rack" && (
            <RackInspector rack={selectedRack ? twinData?.racks.find((r) => r.id === selectedRack.id) ?? selectedRack : null} />
          )}

          {rightPanel === "stage" && (
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold">{sector.workflows[selectedStage.index] || selectedStage.name}</h3>
                <Badge style={{ backgroundColor: `${sector.accentColor}25`, color: sector.accentColor }}>Stage {selectedStage.index + 1}/7</Badge>
              </div>
              <p className="text-slate-400">{selectedStage.description}</p>
              <Link href={selectedStage.wmsHref} className="flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 font-medium text-white hover:bg-blue-700">
                {selectedStage.wmsLabel} <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          )}

          {rightPanel === "ai" && (
            <div className="space-y-3 text-xs">
              <div className="flex flex-wrap gap-1">
                {sector.aiPrompts.map((q) => (
                  <button key={q} onClick={() => askAI.mutate(q)} className="rounded border border-slate-700 bg-slate-800/60 px-2 py-1 text-left text-[11px] text-slate-200 hover:border-cyan-500">
                    {q}
                  </button>
                ))}
              </div>
              <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (aiInput.trim().length >= 2) { askAI.mutate(aiInput); setAiInput(""); } }}>
                <Input value={aiInput} onChange={(e) => setAiInput(e.target.value)} placeholder="Ask or simulate..." className="h-8 text-xs" />
                <Button size="icon" className="h-8 w-8 shrink-0" type="submit" disabled={askAI.isPending}><Send className="h-3.5 w-3.5" /></Button>
              </form>
              {askAI.isPending && <p className="text-slate-400">Running authorized backend analysis...</p>}
              {aiReply && (
                <div className="space-y-1.5 rounded-lg bg-slate-800/70 p-2.5 text-slate-200">
                  <Badge variant={aiReply.kind === "SIMULATED" ? "warning" : "success"} className="text-[10px]">
                    {aiReply.kind === "SIMULATED" ? "SIMULATED SCENARIO" : "VERIFIED LIVE DATA"}
                  </Badge>
                  <p className="whitespace-pre-wrap">{aiReply.content}</p>
                  {aiHighlightIds.size > 0 && <Badge variant="default">{aiHighlightIds.size} rack(s) highlighted in 3D</Badge>}
                </div>
              )}
            </div>
          )}

          {rightPanel === "draft" && (
            <div className="space-y-2 text-xs">
              <p className="text-slate-400">Draft changes never alter live coordinates until approved.</p>
              <Input value={draftName} onChange={(e) => setDraftName(e.target.value)} className="h-8 text-xs" />
              {selectedRack ? (
                <div className="grid grid-cols-2 gap-2">
                  <Input type="number" step="0.5" value={editX} onChange={(e) => setEditX(e.target.value)} placeholder="X (m)" className="h-8 text-xs" />
                  <Input type="number" step="0.5" value={editY} onChange={(e) => setEditY(e.target.value)} placeholder="Y (m)" className="h-8 text-xs" />
                </div>
              ) : <p className="text-amber-400">Click any rack in Interior mode.</p>}
              <Button size="sm" className="w-full" disabled={!selectedRack || createDraft.isPending} onClick={() => createDraft.mutate()}>Save &amp; Validate Draft</Button>
              {editorMsg && <p className="text-cyan-400">{editorMsg}</p>}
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

      {/* BOTTOM TIMELINE & STUDIO PLAYBACK BAR */}
      <div className={`absolute inset-x-3 bottom-3 z-20 space-y-2 rounded-xl border p-2.5 backdrop-blur-md ${panelCls}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider" style={{ color: sector.accentColor }}>{t(`twin.sector.${sectorId}`)} {t("twin.flow")}</span>
            <Select value={selectedOrderId} onValueChange={setSelectedOrderId}>
              <SelectTrigger className="h-7 w-40 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="demo-journey">{t("twin.simParcel")}</SelectItem>
                {orders.map((o) => <SelectItem key={o.id} value={o.id}>{o.order_number}</SelectItem>)}
              </SelectContent>
            </Select>
            <div className="flex rounded border border-slate-700/70 p-0.5 text-[10px]">
              {(["24h", "7d", "30d"] as const).map((tr) => (
                <button key={tr} onClick={() => setTimeRange(tr)} className={`rounded px-1.5 py-0.5 ${timeRange === tr ? "bg-blue-600 text-white" : "text-slate-400"}`}>{tr}</button>
              ))}
            </div>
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
                {idx + 1}. {sectorId === "warehousing" ? t(`twin.stage.${idx}`) : (sector.workflows[idx] || st.shortName)}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-700/60 pt-2">
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => { setViewScope("interior"); setJourneyStageIdx((i) => (i - 1 + 7) % 7); }}><SkipBack className="h-3.5 w-3.5" /></Button>
            <Button size="sm" variant={journeyPlaying ? "default" : "outline"} className="h-7 px-2.5 text-xs" onClick={() => { setViewScope("interior"); setJourneyPlaying(!journeyPlaying); }}>
              {journeyPlaying ? <><Pause className="mr-1 h-3.5 w-3.5" />{t("twin.pause")}</> : <><Play className="mr-1 h-3.5 w-3.5" />{t("twin.play")}</>}
            </Button>
            <Button size="sm" variant="outline" className="h-7 px-2" onClick={() => { setViewScope("interior"); setJourneyStageIdx((i) => (i + 1) % 7); }}><SkipForward className="h-3.5 w-3.5" /></Button>
            <Button size="sm" variant={followPackage ? "default" : "outline"} className="h-7 px-2.5 text-xs" onClick={() => { setViewScope("interior"); setFollowPackage(!followPackage); }}>{t("twin.follow")}</Button>
            <div className="flex rounded border border-slate-700/70 p-0.5 text-[11px]">
              {[0.5, 1, 2].map((sp) => (
                <button key={sp} onClick={() => setJourneySpeed(sp)} className={`rounded px-1.5 py-0.5 ${journeySpeed === sp ? "bg-blue-600 text-white" : "text-slate-400"}`}>{sp}x</button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button size="sm" variant={autoOrbit ? "default" : "outline"} className="h-7 px-2 text-xs" onClick={() => setAutoOrbit(!autoOrbit)}><Compass className="mr-1 h-3.5 w-3.5" />{t("twin.orbit")}</Button>
            <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={() => { setFocusTarget(null); setFollowPackage(false); setAiHighlightIds(new Set()); setResetNonce((n) => n + 1); }}><RotateCcw className="mr-1 h-3.5 w-3.5" />{t("twin.reset")}</Button>
            {viewMode === "3d" && viewScope === "interior" && (
              <>
                {(["iso", "top", "front", "side"] as CameraPreset[]).map((p) => (
                  <Button key={p} size="sm" variant={cameraPreset === p ? "secondary" : "outline"} className="h-7 px-2 text-[11px] uppercase" onClick={() => { setFocusTarget(null); setCameraPreset(p); }}>{t(`twin.cam.${p}`)}</Button>
                ))}
                <Select value={layerMode} onValueChange={(v) => setLayerMode(v as SceneLayerMode)}>
                  <SelectTrigger className="h-7 w-24 text-[11px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="capacity">{t("twin.layer.capacity")}</SelectItem>
                    <SelectItem value="heatmap">{t("twin.layer.heatmap")}</SelectItem>
                    <SelectItem value="traffic">{t("twin.layer.traffic")}</SelectItem>
                  </SelectContent>
                </Select>
              </>
            )}
            <Select value={qualityTier} onValueChange={(v) => setQualityTier(v as QualityTier)}>
              <SelectTrigger className="h-7 w-24 text-[11px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="low">{t("twin.gpu.low")}</SelectItem>
                <SelectItem value="medium">{t("twin.gpu.medium")}</SelectItem>
                <SelectItem value="high">{t("twin.gpu.high")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>
    </div>
  );
}
