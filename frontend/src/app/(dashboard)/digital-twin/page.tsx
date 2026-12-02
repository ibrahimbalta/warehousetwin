"use client";
import React, { useState, useEffect, Suspense, useCallback } from "react";
import Link from "next/link";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Search, Route, Map as MapIcon, Box, ShieldAlert, Wrench, Bot, Play, Pause,
  SkipBack, SkipForward, RotateCcw, Compass, Eye, Building2, Send, X, ArrowUpRight,
  Cpu, Layers, Sun, Moon, FlaskConical, Activity, Radio, Upload,
  PanelLeftClose, PanelLeftOpen, ChevronDown, ChevronUp, Maximize2, Minimize2, RefreshCw, Hammer, RotateCw,
  FileText, ArrowDownToLine, ArrowUpFromLine, Clock, AlertTriangle, Sliders, Package, Share2,
} from "lucide-react";
import { toast } from "sonner";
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
  type TwinZone,
  type TwinData,
  type CameraPreset,
  type ViewScope,
  type QualityTier,
  type SceneLayerMode,
  type SceneLayerToggles,
  type SimFleetRobot,
  type DigitalObjectItem,
  type PlacementToolSpec,
} from "@/components/twin/warehouse-scene";
import { JOURNEY_STAGES, stageWorldPos, type JourneyStage } from "@/components/twin/journey-stages";
import { FallbackMap2D } from "@/components/twin/fallback-map-2d";
import { RackInspector } from "@/components/twin/rack-inspector";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { ObjectModelingPanel } from "@/components/twin/object-modeling-panel";
import { FloorplanImportPanel } from "@/components/twin/floorplan-import-panel";
import { ExecutiveReportDialog, type ExecutiveReportData } from "@/components/twin/executive-report-dialog";
import { useLocaleStore } from "@/lib/i18n";
import { useActivePacks } from "@/lib/use-active-packs";

interface WarehouseItem { id: string; code: string; name: string }
interface OrderItem { id: string; order_number: string; order_type: string; status: string; lines: { sku: string; quantity: number }[] }
interface DeviceItem { id: string; device_uid: string; name: string; device_type: string; status: string; telemetry_connected: boolean; last_values?: Record<string, number> | null }
interface DashKpis { kpis: { total_products: number; total_orders: number } }
interface RouteResponse { total_distance_m: number; naive_distance_m: number; distance_saved_pct: number; path: [number, number, number][]; stops: { bin_code: string }[] }
interface SafetyPlan { disclaimer: string; exits: { id: string }[]; blocked_aisles: { aisle_code: string }[]; evacuation_routes: { path: [number, number, number][] }[] }
interface DraftItem { id: string; name: string; status: string; validation_report?: { valid: boolean } }

type StudioMode = "explore" | "operate" | "simulate";
type RightPanel = "none" | "rack" | "zone" | "stage" | "ai" | "draft" | "timeline" | "floorplan" | "movements";

export default function DigitalTwinPage() {
  const qc = useQueryClient();
  const t = useT();
  const locale = useLocaleStore((s) => s.locale);
  const isTr = locale === "tr";
  const { hasFefoExpiry, hasAutomotiveOem, hasEcommerceWave } = useActivePacks();
  const [blueprintUrl, setBlueprintUrl] = useState<string | null>(null);
  const [selectedZone, setSelectedZone] = useState<TwinZone | null>(null);
  const [selectedAisleId, setSelectedAisleId] = useState<string | null>(null);
  const [zoneQualityFilter, setZoneQualityFilter] = useState<"all" | "released" | "blocked">("all");
  const [zoneSearch, setZoneSearch] = useState("");
  const [sectorId, setSectorId] = useState<SectorId>("warehousing");
  const [studioMode, setStudioMode] = useState<StudioMode>("explore");
  const [lightMode, setLightMode] = useState(true);
  const [selectedFloor, setSelectedFloor] = useState(0);
  const [timeRange, setTimeRange] = useState<"24h" | "7d" | "30d">("24h");
  const [leftTab, setLeftTab] = useState<"hierarchy" | "layers" | "stats">("hierarchy");
  const [leftPanelOpen, setLeftPanelOpen] = useState(false);
  const [bottomBarExpanded, setBottomBarExpanded] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [erpSyncNotice, setErpSyncNotice] = useState("");
  const [buildMode, setBuildMode] = useState(false);
  const [buildRotated, setBuildRotated] = useState(false);

  const BUILD_CATALOG: PlacementToolSpec[] = [
    { id: "rack_4", kind: "rack", label: isTr ? "📦 Palet Rafı (4 Kat)" : "📦 Pallet Rack (4L)", length_m: 3.0, depth_m: 1.2, height_m: 4.5, color: "#ea580c" },
    { id: "forklift", kind: "object", objectType: "forklift", label: isTr ? "🚜 Forklift" : "🚜 Forklift", length_m: 2.2, depth_m: 1.2, height_m: 2.1, color: "#f59e0b" },
    { id: "conveyor", kind: "object", objectType: "conveyor", label: isTr ? "⚙️ Konveyör" : "⚙️ Conveyor", length_m: 6.0, depth_m: 1.0, height_m: 1.1, color: "#0ea5e9" },
    { id: "workstation", kind: "object", objectType: "workstation", label: isTr ? "📋 Paketleme Masası" : "📋 Packing Station", length_m: 2.4, depth_m: 1.4, height_m: 1.0, color: "#10b981" },
    { id: "dock", kind: "object", objectType: "dock_door", label: isTr ? "🚪 Yükleme Kapısı" : "🚪 Loading Dock", length_m: 3.2, depth_m: 1.0, height_m: 3.6, color: "#6366f1" },
    { id: "cold", kind: "object", objectType: "sensor", label: isTr ? "❄️ Soğuk Ünite / Sensör" : "❄️ Cold Unit / Sensor", length_m: 1.2, depth_m: 1.2, height_m: 2.2, color: "#06b6d4" },
    { id: "charger", kind: "object", objectType: "charging_station", label: isTr ? "⚡ Şarj İstasyonu" : "⚡ Charger", length_m: 1.4, depth_m: 1.0, height_m: 1.8, color: "#eab308" },
    { id: "wall", kind: "object", objectType: "wall", label: isTr ? "🧱 Duvar / Bariyer" : "🧱 Wall / Barrier", length_m: 4.0, depth_m: 0.4, height_m: 2.8, color: "#64748b" },
  ];
  const [selectedBuildId, setSelectedBuildId] = useState<string>("rack_4");
  const baseTool = BUILD_CATALOG.find((b) => b.id === selectedBuildId) || BUILD_CATALOG[0];
  const activeBuildTool: PlacementToolSpec | null = buildMode
    ? {
        ...baseTool,
        length_m: buildRotated ? baseTool.depth_m : baseTool.length_m,
        depth_m: buildRotated ? baseTool.length_m : baseTool.depth_m,
      }
    : null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (buildMode) setBuildMode(false);
        else if (isFullscreen) setIsFullscreen(false);
      }
      if ((e.key === "r" || e.key === "R") && buildMode && document.activeElement?.tagName !== "INPUT") {
        setBuildRotated((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isFullscreen, buildMode]);
  const [visibleLayers, setVisibleLayers] = useState<SceneLayerToggles>({
    zones: true,
    racks: true,
    stations: true,
    equipment: true,
  });

  const [twinPersona, setTwinPersona] = useState<"owner" | "admin">("owner");
  const [reportOpen, setReportOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const [mobileAlarmsOpen, setMobileAlarmsOpen] = useState(false);
  const [mobileSheetExpanded, setMobileSheetExpanded] = useState(false);
  const [activeKpiFilter, setActiveKpiFilter] = useState<"none" | "inbound" | "outbound" | "low" | "slow" | "expiry">("none");
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string | null>(null);
  const [viewScope, setViewScope] = useState<ViewScope>("interior");
  const [viewMode, setViewMode] = useState<"3d" | "2d">("3d");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("iso");
  const [qualityTier, setQualityTier] = useState<QualityTier>("medium");
  const [layerMode, setLayerMode] = useState<SceneLayerMode>("capacity");
  const [autoOrbit, setAutoOrbit] = useState(false);

  useEffect(() => {
    if (hasFefoExpiry) {
      setLayerMode("expiry");
    }
  }, [hasFefoExpiry]);
  const [resetNonce, setResetNonce] = useState(0);

  const [searchQuery, setSearchQuery] = useState("");
  const [focusTarget, setFocusTarget] = useState<[number, number, number] | null>(null);
  const [aiHighlightIds, setAiHighlightIds] = useState<Set<string>>(new Set());

  const [rightPanel, setRightPanel] = useState<RightPanel>("none");
  const [selectedRack, setSelectedRack] = useState<TwinRack | null>(null);
  const [selectedObject, setSelectedObject] = useState<DigitalObjectItem | null>(null);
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
  const { data: warehouses = [], isLoading: warehousesLoading } = useQuery<WarehouseItem[]>({ queryKey: ["warehouses"], queryFn: () => api.get("/warehouses") });
  const { data: integrations = [] } = useQuery<{ id: string; name: string; mode: string; connector_type: string; is_enabled?: boolean }[]>({
    queryKey: ["integrations"],
    queryFn: () => api.get("/integrations"),
  });
  const liveConn = integrations.find((c) => c.mode === "live") || integrations[0] || null;
  const quickErpSync = useMutation({
    mutationFn: () => {
      if (!liveConn) throw new Error("No ERP connection");
      return api.post(`/integrations/${liveConn.id}/sync`, { sync_type: "full" });
    },
    onSuccess: () => {
      setErpSyncNotice(isTr ? `${liveConn?.name} eşitlendi · 3D güncellendi` : `${liveConn?.name} synced · 3D updated`);
      setTimeout(() => setErpSyncNotice(""), 4000);
      qc.invalidateQueries({ queryKey: ["digital-twin"] });
      qc.invalidateQueries({ queryKey: ["executive-report"] });
      qc.invalidateQueries({ queryKey: ["inventory-balances"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
  });
  const whId = selectedWarehouseId || warehouses[0]?.id || null;

  const placeBuildItem = useMutation({
    mutationFn: ({ x, y, tool }: { x: number; y: number; tool: PlacementToolSpec }) => {
      if (!whId) throw new Error("No warehouse");
      if (tool.kind === "rack") {
        return api.post(`/digital-twin/${whId}/racks`, {
          x,
          y,
          length_m: tool.length_m,
          depth_m: tool.depth_m,
          height_m: tool.height_m,
          shelf_count: 4,
        });
      }
      const code = `${(tool.objectType || "OBJ").slice(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`;
      return api.post(`/digital-twin/${whId}/objects`, {
        code,
        name: tool.label.replace(/^[^\w\u00C0-\u024F]+\s*/, ""),
        object_type: tool.objectType || "workstation",
        sector_id: sectorId,
        x,
        y,
        z: 0,
        rotation_deg: 0,
        length_m: tool.length_m,
        width_m: tool.depth_m,
        height_m: tool.height_m,
      });
    },
    onSuccess: (_res, vars) => {
      setErpSyncNotice(
        isTr
          ? `${vars.tool.label} yerleştirildi (X:${vars.x}m, Y:${vars.y}m)`
          : `${vars.tool.label} placed at (${vars.x}m, ${vars.y}m)`
      );
      setTimeout(() => setErpSyncNotice(""), 3000);
      qc.invalidateQueries({ queryKey: ["digital-twin"] });
      qc.invalidateQueries({ queryKey: ["warehouse-bins", whId] });
    },
  });

  const { data: twinData, isLoading } = useQuery<TwinData>({
    queryKey: ["digital-twin", whId, searchQuery],
    queryFn: () => api.get(`/digital-twin/${whId}${searchQuery ? `?sku_query=${encodeURIComponent(searchQuery)}` : ""}`),
    enabled: !!whId,
  });
  const { data: execReport } = useQuery<ExecutiveReportData>({
    queryKey: ["executive-report", whId],
    queryFn: () => api.get(`/digital-twin/${whId}/executive-report`),
    enabled: !!whId,
  });
  const { data: liveMovements = [] } = useQuery<
    { id: string; sku: string; bin_code: string; movement_type: string; quantity_delta: number; balance_after: number; reason?: string | null; created_at: string }[]
  >({
    queryKey: ["twin-live-movements", whId],
    queryFn: () => api.get(`/inventory/movements?warehouse_id=${whId}&limit=30`),
    enabled: !!whId,
    refetchInterval: 15000,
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
  const { data: timelineData } = useQuery<{
    count: number;
    events: { id: string; category: string; severity: string; title: string; detail: string; source: string; timestamp: string }[];
  }>({
    queryKey: ["twin-timeline", whId, timeRange],
    queryFn: () => api.get(`/digital-twin/${whId}/timeline`, { range: timeRange }),
    enabled: !!whId,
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
          content:
            locale === "tr"
              ? `${sim.label}\n• Kapasite farkı: +${sim.deltas.capacity_delta_units} birim\n• Doluluk farkı: %${sim.deltas.utilization_delta_pct}\n• Toplama mesafesi farkı: ${sim.deltas.picking_distance_delta_m} m`
              : `${sim.label}\n• Capacity delta: +${sim.deltas.capacity_delta_units} units\n• Utilization delta: ${sim.deltas.utilization_delta_pct}%\n• Picking distance delta: ${sim.deltas.picking_distance_delta_m} m`,
        };
      }
      const res = await api.post<{ content: string }>("/ai/chat", { message, warehouse_id: whId, locale });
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
    const matchedRacks = twinData.racks.filter(
      (r) =>
        r.code.toLowerCase().includes(q) ||
        r.highlighted ||
        r.items.some((it) => it.sku.toLowerCase().includes(q) || it.product_name.toLowerCase().includes(q))
    );
    const matchedRack = matchedRacks[0];
    if (matchedRack) {
      setViewScope("interior");
      setFollowPackage(false);
      setSelectedRack(matchedRack);
      setEditX(String(matchedRack.x));
      setEditY(String(matchedRack.y));
      setRightPanel("rack");
      setAiHighlightIds(new Set(matchedRacks.map((r) => r.id)));
      setFocusTarget([matchedRack.x + matchedRack.length_m / 2, matchedRack.height_m / 2, matchedRack.y + matchedRack.depth_m / 2]);
      toast.success(
        isTr
          ? `${matchedRack.code} rafına odaklandı (${matchedRacks.length} eşleşen raf)`
          : `Focused on rack ${matchedRack.code} (${matchedRacks.length} match)`
      );
    } else {
      toast.warning(
        isTr
          ? `Bu depoda "${searchQuery.trim()}" için kayıtlı raf bulunamadı.`
          : `No rack found matching "${searchQuery.trim()}" in this warehouse.`
      );
    }
  };

  // Auto-focus 3D camera when opened via Global Search (?q=SKU)
  useEffect(() => {
    if (!twinData || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const qParam = params.get("q")?.trim();
    if (!qParam) return;
    setSearchQuery(qParam);
    const q = qParam.toLowerCase();
    const matchedRacks = twinData.racks.filter(
      (r) =>
        r.code.toLowerCase().includes(q) ||
        r.items.some((it) => it.sku.toLowerCase().includes(q) || it.product_name.toLowerCase().includes(q))
    );
    if (matchedRacks[0]) {
      const r = matchedRacks[0];
      setViewScope("interior");
      setSelectedRack(r);
      setRightPanel("rack");
      setAiHighlightIds(new Set(matchedRacks.map((x) => x.id)));
      setFocusTarget([r.x + r.length_m / 2, r.height_m / 2, r.y + r.depth_m / 2]);
    }
  }, [twinData]);

  const handleSelectRack = useCallback((r: TwinRack) => {
    setSelectedRack(r);
    setEditX(String(r.x));
    setEditY(String(r.y));
    setRightPanel((prev) => (prev === "draft" ? "draft" : "rack"));
  }, []);

  const highlightRacksBySkus = useCallback(
    (skus: string[], filterKey: "inbound" | "outbound" | "low" | "slow") => {
      if (!twinData) return;
      if (activeKpiFilter === filterKey) {
        setActiveKpiFilter("none");
        setAiHighlightIds(new Set());
        setFocusTarget(null);
        return;
      }
      setActiveKpiFilter(filterKey);
      setViewScope("interior");
      setLayerMode("capacity");
      const skuSet = new Set(skus.map((s) => s.toLowerCase()));
      const matched = twinData.racks.filter((r) =>
        r.items.some((it) => skuSet.has(it.sku.toLowerCase()))
      );
      setAiHighlightIds(new Set(matched.map((r) => r.id)));
      if (matched[0]) {
        setFocusTarget([
          matched[0].x + matched[0].length_m / 2,
          matched[0].height_m / 2,
          matched[0].y + matched[0].depth_m / 2,
        ]);
      }
    },
    [twinData, activeKpiFilter]
  );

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
    ? "border-zinc-200/90 bg-white/95 text-zinc-900 shadow-lg shadow-zinc-900/5"
    : "border-slate-700/75 bg-[#0a0e1a]/88 text-slate-100 shadow-xl";
  const subBarCls = lightMode
    ? "border-zinc-200 bg-zinc-100/90 text-zinc-700"
    : "border-slate-700/70 bg-slate-900/60 text-slate-300";
  const activePillCls = lightMode ? "bg-zinc-950 text-white shadow-sm" : "bg-blue-600 text-white";
  const inactivePillCls = lightMode ? "text-zinc-600 hover:text-zinc-950" : "text-slate-400 hover:text-slate-200";
  const hoverRowCls = lightMode ? "hover:bg-zinc-100 text-zinc-800" : "hover:bg-slate-800/60 text-slate-200";
  const mutedTextCls = lightMode ? "text-zinc-500" : "text-slate-400";
  const borderSubCls = lightMode ? "border-zinc-200" : "border-slate-700/60";
  const ctrlBtnCls = lightMode
    ? "border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-100 hover:text-zinc-950"
    : "";

  return (
    <div
      className={`flex flex-col overflow-hidden ${
        isFullscreen
          ? "fixed inset-0 z-50 h-dvh w-screen rounded-none border-0"
          : "relative -mx-3 -mt-3 h-[calc(100dvh-7.1rem)] w-[calc(100%+1.5rem)] rounded-none border-b sm:mx-0 sm:mt-0 sm:w-full lg:h-[calc(100vh-5.75rem)] lg:rounded-2xl lg:border lg:shadow-xl"
      } ${lightMode ? "border-zinc-200 bg-[#f1f5f9]" : "border-slate-800 bg-[#060a14]"}`}
    >
      {/* DOCKED SINGLE-ROW TOP BAR — 2-Persona Switcher (Owner View vs Admin Studio) */}
      {twinPersona === "owner" ? (
        <div
          className={`relative z-30 flex shrink-0 flex-col border-b backdrop-blur-md ${
            lightMode ? "border-zinc-200 bg-white/95 text-zinc-900" : "border-slate-800 bg-[#0a0e1a]/95 text-slate-100"
          }`}
        >
          <div className="flex items-center justify-between gap-1 overflow-x-auto px-2 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:gap-1.5 sm:px-3 sm:py-2">
            <div className="flex min-w-0 shrink items-center gap-1 sm:gap-1.5">
              {/* Facility Selector */}
              {warehouses.length > 0 && (
                <>
                  <select
                    aria-label={t("sim.warehouse")}
                    value={whId || ""}
                    onChange={(e) => {
                      setSelectedWarehouseId(e.target.value);
                      setSelectedRack(null);
                      setRoute(null);
                      setFocusTarget(null);
                      setActiveKpiFilter("none");
                      setAiHighlightIds(new Set());
                    }}
                    className="h-7 min-w-0 max-w-[92px] truncate rounded-lg border border-zinc-200 bg-zinc-50 px-1.5 text-[11px] font-semibold text-zinc-900 outline-none focus:border-blue-500 sm:hidden"
                  >
                    {warehouses.map((w) => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                  <div className="hidden sm:block">
                    <Select value={whId || ""} onValueChange={(v) => { setSelectedWarehouseId(v); setSelectedRack(null); setRoute(null); setFocusTarget(null); setActiveKpiFilter("none"); setAiHighlightIds(new Set()); }}>
                      <SelectTrigger className={`h-8 w-44 text-xs font-semibold ${lightMode ? "border-zinc-200 bg-zinc-50 text-zinc-900" : ""}`}>
                        <SelectValue placeholder={t("sim.warehouse")} />
                      </SelectTrigger>
                      <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                </>
              )}

              {/* 2-Persona Switcher */}
              <div className={`flex shrink-0 rounded-lg border p-0.5 text-xs ${subBarCls}`}>
                <button
                  type="button"
                  onClick={() => { setTwinPersona("owner"); setBuildMode(false); }}
                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[10px] font-semibold transition sm:px-2 sm:text-[11px] ${activePillCls}`}
                >
                  <Eye className="hidden h-3.5 w-3.5 sm:inline-block" />
                  {isTr ? "Patron" : "Owner"}
                </button>
                <button
                  type="button"
                  onClick={() => setTwinPersona("admin")}
                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-1 text-[10px] font-semibold transition sm:px-2 sm:text-[11px] ${inactivePillCls}`}
                >
                  <Sliders className="hidden h-3.5 w-3.5 sm:inline-block" />
                  {isTr ? "Yönetici" : "Admin"}
                </button>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
              {/* Desktop Search Input */}
              <form onSubmit={handleSearchSubmit} className="relative hidden sm:block sm:w-52">
                <Search className={`absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${mutedTextCls}`} />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={
                    hasAutomotiveOem
                      ? isTr ? "OEM / parça ara..." : "Search OEM..."
                      : isTr ? "Ürün / SKU bul..." : "Find SKU..."
                  }
                  className={`h-8 pl-8 text-xs ${lightMode ? "border-zinc-200 bg-zinc-50 text-zinc-900" : ""}`}
                />
              </form>

              {/* Mobile Search Toggle Icon */}
              <Button
                size="sm"
                variant={mobileSearchOpen ? "default" : "outline"}
                className={`h-7 w-7 shrink-0 p-0 sm:hidden ${!mobileSearchOpen ? ctrlBtnCls : ""}`}
                onClick={() => setMobileSearchOpen((v) => !v)}
                aria-label={isTr ? "Ara" : "Search"}
              >
                <Search className="h-3.5 w-3.5" />
              </Button>

              {hasFefoExpiry && (
                <Badge variant="success" className="hidden text-[10px] md:inline-flex">
                  {isTr ? "FEFO & SKT" : "FEFO Active"}
                </Badge>
              )}
              {hasEcommerceWave && (
                <Link
                  href="/wms-operations"
                  className="hidden h-8 items-center rounded-md border border-purple-200 bg-purple-50 px-2.5 text-[11px] font-semibold text-purple-700 hover:bg-purple-100 md:inline-flex"
                >
                  {isTr ? "Dalga Toplama" : "Wave Pick"}
                </Link>
              )}

              {/* Live Warehouse Movements Drawer Button */}
              <Button
                size="sm"
                variant={rightPanel === "movements" ? "default" : "outline"}
                className={`h-7 shrink-0 gap-1 px-1.5 text-[11px] font-semibold sm:h-8 sm:px-2.5 sm:text-xs ${rightPanel !== "movements" ? ctrlBtnCls : ""}`}
                disabled={!whId}
                onClick={() => { setMobileSheetExpanded(false); setRightPanel(rightPanel === "movements" ? "none" : "movements"); }}
                title={isTr ? "Canlı Hareketler" : "Live Feed"}
              >
                <Activity className="h-3.5 w-3.5 text-emerald-600" />
                <span className="hidden sm:inline">{isTr ? "Hareketler" : "Feed"}</span>
                <span>{liveMovements.length}</span>
              </Button>

              {/* Primary CTA: Automated Executive Warehouse Analysis Report */}
              <Button
                size="sm"
                className="h-7 shrink-0 gap-1 bg-blue-600 px-2 text-[11px] font-semibold text-white hover:bg-blue-700 sm:h-8 sm:px-2.5 sm:text-xs"
                disabled={!whId}
                onClick={() => setReportOpen(true)}
              >
                <FileText className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{isTr ? "Rapor" : "Report"}</span>
              </Button>

              {/* 1-Click Live Read-Only 3D Warehouse Share Link */}
              <Button
                size="sm"
                variant="outline"
                className={`hidden h-8 gap-1 px-2 text-xs font-semibold sm:inline-flex ${ctrlBtnCls}`}
                disabled={!whId}
                onClick={async () => {
                  if (!whId) return;
                  try {
                    const res = await api.post<{ share_url?: string; token?: string }>(`/digital-twin/${whId}/share-link`, {
                      expires_hours: 72,
                    });
                    const shareLink = res.share_url
                      ? `${window.location.origin}${res.share_url.startsWith("/") ? "" : "/"}${res.share_url}`
                      : `${window.location.origin}/digital-twin/`;
                    if (typeof navigator !== "undefined" && navigator.share) {
                      await navigator.share({
                        title: `BayTwin — ${twinData?.warehouse.name || "3D Depo"}`,
                        url: shareLink,
                      }).catch(() => {});
                    } else if (typeof navigator !== "undefined" && navigator.clipboard) {
                      await navigator.clipboard.writeText(shareLink);
                    }
                    toast.success(
                      isTr
                        ? "Canlı salt-okunur 3D depo linki kopyalandı (72 saat geçerli)."
                        : "Live read-only 3D warehouse link copied (valid 72h)."
                    );
                  } catch {
                    toast.error(isTr ? "Paylaşım linki oluşturulamadı." : "Could not generate share link.");
                  }
                }}
                title={isTr ? "Müşteri / Ortak ile Canlı 3D Paylaş" : "Share Live Read-Only 3D Link"}
              >
                <Share2 className="h-3.5 w-3.5 text-indigo-600" />
                <span className="hidden lg:inline">{isTr ? "Paylaş" : "Share"}</span>
              </Button>

              {liveConn && (
                <Button
                  size="sm"
                  variant="outline"
                  className={`hidden h-8 px-2 text-xs sm:inline-flex ${ctrlBtnCls}`}
                  disabled={quickErpSync.isPending}
                  onClick={() => quickErpSync.mutate()}
                  title={isTr ? `ERP Eşitle (${liveConn.name})` : `Sync ERP (${liveConn.name})`}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${quickErpSync.isPending ? "animate-spin" : ""}`} />
                </Button>
              )}

              <Button
                size="sm"
                variant={isFullscreen ? "default" : "outline"}
                className={`hidden h-8 px-2 text-xs sm:inline-flex ${!isFullscreen ? ctrlBtnCls : ""}`}
                onClick={() => setIsFullscreen((v) => !v)}
                title={isTr ? (isFullscreen ? "Tam Ekrandan Çık (Esc)" : "Tam Ekran") : (isFullscreen ? "Exit Fullscreen" : "Fullscreen")}
              >
                {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </Button>
            </div>
          </div>

          {/* Expandable Mobile Search Bar (Only shown when Search icon tapped) */}
          {mobileSearchOpen && (
            <form onSubmit={handleSearchSubmit} className="relative border-t border-zinc-100 px-2 py-1.5 sm:hidden">
              <Search className={`absolute left-4.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${mutedTextCls}`} />
              <Input
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  hasAutomotiveOem
                    ? isTr ? "OEM / parça kodu ara..." : "Search OEM..."
                    : isTr ? "Ürün, SKU veya raf ara..." : "Find SKU or rack..."
                }
                className="h-8 border-zinc-200 bg-zinc-50 pl-8 pr-8 text-xs text-zinc-900"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-zinc-400"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </form>
          )}
        </div>
      ) : (
      <div
        className={`relative z-30 flex shrink-0 flex-nowrap items-center gap-1.5 overflow-x-auto border-b px-2 py-1.5 backdrop-blur-md [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:flex-wrap md:justify-between md:gap-2 md:px-3 md:py-2 ${
          lightMode ? "border-zinc-200 bg-white/95 text-zinc-900" : "border-slate-800 bg-[#0a0e1a]/95 text-slate-100"
        }`}
      >
        <div className="flex shrink-0 flex-nowrap items-center gap-1.5 md:flex-wrap md:gap-2">
          {/* 2-Persona Switcher */}
          <div className={`flex shrink-0 rounded-lg border p-0.5 text-xs ${subBarCls}`}>
            <button
              type="button"
              onClick={() => { setTwinPersona("owner"); setBuildMode(false); }}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition ${inactivePillCls}`}
            >
              <Eye className="hidden h-3.5 w-3.5 sm:inline-block" />
              {isTr ? "Patron" : "Owner"}
            </button>
            <button
              type="button"
              onClick={() => setTwinPersona("admin")}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-semibold transition ${activePillCls}`}
            >
              <Sliders className="hidden h-3.5 w-3.5 sm:inline-block" />
              {isTr ? "Yönetici" : "Admin"}
            </button>
          </div>

          {/* Facility Selector */}
          {warehouses.length > 0 && (
            <>
              <select
                aria-label={t("sim.warehouse")}
                value={whId || ""}
                onChange={(e) => { setSelectedWarehouseId(e.target.value); setSelectedRack(null); setRoute(null); setFocusTarget(null); }}
                className="h-8 max-w-[110px] shrink-0 truncate rounded-lg border border-zinc-200 bg-zinc-50 px-2 text-xs font-semibold text-zinc-900 outline-none md:hidden"
              >
                {warehouses.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
              </select>
              <div className="hidden md:block">
                <Select value={whId || ""} onValueChange={(v) => { setSelectedWarehouseId(v); setSelectedRack(null); setRoute(null); setFocusTarget(null); }}>
                  <SelectTrigger className={`h-8 w-44 text-xs font-semibold ${lightMode ? "border-zinc-200 bg-zinc-50 text-zinc-900" : ""}`}>
                    <SelectValue placeholder={t("sim.warehouse")} />
                  </SelectTrigger>
                  <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </>
          )}

          {/* Turkey-Focused Sector Selector (Desktop) */}
          <div className="hidden md:block">
            <Select
              value={sectorId}
              onValueChange={(v) => {
                const nextSector = v as SectorId;
                setSectorId(nextSector);
                setSelectedFloor(0);
                if (nextSector === "cold_storage") {
                  setViewScope("interior");
                  setLayerMode("expiry");
                } else {
                  setLayerMode("capacity");
                }
              }}
            >
              <SelectTrigger className={`h-8 w-44 text-xs font-medium ${lightMode ? "border-zinc-200 bg-zinc-50 text-zinc-900" : ""}`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(
                  [
                    ["warehousing", isTr ? "3PL & Genel Depo" : "3PL & Warehousing"],
                    ["cold_storage", isTr ? "Gıda, İlaç & Soğuk Zincir" : "Food, Pharma & Cold Chain"],
                    ["ecommerce", isTr ? "E-Ticaret & Tekstil" : "E-Commerce & Apparel"],
                    ["automotive", isTr ? "Otomotiv & Yedek Parça" : "Automotive & Spare Parts"],
                    ["wholesale", isTr ? "Toptan Dağıtım & FMCG" : "Wholesale & FMCG"],
                    ["construction", isTr ? "Yapı Market & Hırdavat" : "Construction & Hardware"],
                    ["manufacturing", isTr ? "Üretim & Hammadde" : "Manufacturing & Raw"],
                    ["retail", isTr ? "Perakende & Mağaza" : "Retail & Store"],
                  ] as [SectorId, string][]
                ).map(([sid, label]) => (
                  <SelectItem key={sid} value={sid}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="flex shrink-0 flex-nowrap items-center gap-1.5 md:flex-wrap">
          <form onSubmit={handleSearchSubmit} className="relative hidden w-40 lg:block">
            <Search className={`absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${mutedTextCls}`} />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isTr ? "SKU / raf bul..." : "Find SKU / rack..."}
              className={`h-8 pl-8 text-xs ${lightMode ? "border-zinc-200 bg-zinc-50 text-zinc-900" : ""}`}
            />
          </form>
          <Button
            size="sm"
            variant={buildMode ? "default" : "outline"}
            className={`h-8 shrink-0 px-2.5 text-xs font-semibold ${buildMode ? "bg-emerald-600 text-white hover:bg-emerald-700" : ctrlBtnCls}`}
            disabled={!whId}
            onClick={() => {
              const next = !buildMode;
              setBuildMode(next);
              if (next) {
                setViewScope("interior");
                setViewMode("3d");
              }
            }}
          >
            <Hammer className="mr-1 h-3.5 w-3.5" />
            {isTr ? (buildMode ? "İnşa Açık" : "Raf Ekle") : (buildMode ? "Build ON" : "Build 3D")}
          </Button>
          <Button size="sm" variant={rightPanel === "floorplan" ? "default" : "outline"} className={`h-8 shrink-0 px-2.5 text-xs ${rightPanel !== "floorplan" ? ctrlBtnCls : ""}`} disabled={!whId} onClick={() => { setViewScope("interior"); setRightPanel(rightPanel === "floorplan" ? "none" : "floorplan"); }}>
            <Upload className="mr-1 h-3.5 w-3.5 text-emerald-600" />Plan→3D
          </Button>
          <Button size="sm" variant={route ? "default" : "outline"} className={`h-8 shrink-0 px-2.5 text-xs ${!route ? ctrlBtnCls : ""}`} disabled={!whId} onClick={() => (route ? setRoute(null) : optimizeRoute.mutate())}>
            <Route className="mr-1 h-3.5 w-3.5" />{isTr ? "Rota" : "Route"}
          </Button>
          <Button size="sm" variant={rightPanel === "ai" ? "default" : "outline"} className={`h-8 shrink-0 px-2.5 text-xs ${rightPanel !== "ai" ? ctrlBtnCls : ""}`} onClick={() => setRightPanel(rightPanel === "ai" ? "none" : "ai")}>
            <Bot className="mr-1 h-3.5 w-3.5 text-blue-600" />AI
          </Button>
          <Button size="sm" className="h-8 shrink-0 bg-blue-600 px-2.5 text-xs font-semibold text-white hover:bg-blue-700" disabled={!whId} onClick={() => setReportOpen(true)}>
            <FileText className="mr-1 h-3.5 w-3.5" />{isTr ? "Rapor" : "Report"}
          </Button>
          {twinData && (
            <Button
              size="sm"
              variant={leftPanelOpen ? "secondary" : "outline"}
              className={`h-8 shrink-0 px-2.5 text-xs ${!leftPanelOpen ? ctrlBtnCls : ""}`}
              onClick={() => setLeftPanelOpen((v) => !v)}
              title={isTr ? "Raf & Bölge Listesi" : "Racks & Zones List"}
            >
              {leftPanelOpen ? <PanelLeftClose className="mr-1 h-3.5 w-3.5" /> : <PanelLeftOpen className="mr-1 h-3.5 w-3.5" />}
              {isTr ? "Liste" : "List"}
            </Button>
          )}
          <Button
            size="sm"
            variant={isFullscreen ? "default" : "outline"}
            className={`hidden h-8 px-2 text-xs md:inline-flex ${!isFullscreen ? ctrlBtnCls : ""}`}
            onClick={() => setIsFullscreen((v) => !v)}
            title={isTr ? (isFullscreen ? "Tam Ekrandan Çık (Esc)" : "Tam Ekran") : (isFullscreen ? "Exit Fullscreen (Esc)" : "Fullscreen")}
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </Button>
        </div>
      </div>
      )}

      {/* OWNER EXECUTIVE KPI STRIP (Slim 1-Row Pills on Mobile -> Full 5-Col Grid on Desktop) */}
      {twinPersona === "owner" && twinData && (
        <>
          {/* Mobile Ultra-Slim 1-Line Live Ticker (Zero Scrollbar, Saves 65px Vertical Space!) */}
          <div className="flex shrink-0 items-center justify-between gap-1 overflow-x-auto border-b border-zinc-200 bg-white/95 px-2 py-1 text-[11px] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:hidden">
            <button
              type="button"
              onClick={() => highlightRacksBySkus((execReport?.recent_inbound ?? []).map((x) => x.sku), "inbound")}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-bold ${
                activeKpiFilter === "inbound" ? "border-emerald-500 bg-emerald-100 text-emerald-900" : "border-emerald-200 bg-emerald-50 text-emerald-700"
              }`}
            >
              ↓ +{formatNumber(execReport?.summary.inbound_7d_qty ?? 0)}
            </button>
            <button
              type="button"
              onClick={() => highlightRacksBySkus((execReport?.recent_outbound ?? []).map((x) => x.sku), "outbound")}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-bold ${
                activeKpiFilter === "outbound" ? "border-blue-500 bg-blue-100 text-blue-900" : "border-blue-200 bg-blue-50 text-blue-700"
              }`}
            >
              ↑ -{formatNumber(execReport?.summary.outbound_7d_qty ?? 0)}
            </button>
            <button
              type="button"
              onClick={() => highlightRacksBySkus((execReport?.low_stock_items ?? []).map((x) => x.sku), "low")}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-bold ${
                activeKpiFilter === "low" ? "border-red-500 bg-red-100 text-red-900" : "border-red-200 bg-red-50 text-red-700"
              }`}
            >
              ⚠ {execReport?.summary.low_stock_count ?? 0} {isTr ? "Kritik" : "Low"}
            </button>
            <button
              type="button"
              onClick={() => {
                const next = activeKpiFilter === "expiry" ? "none" : "expiry";
                setActiveKpiFilter(next);
                setViewScope("interior");
                setLayerMode(next === "expiry" ? "expiry" : "capacity");
              }}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-bold ${
                activeKpiFilter === "expiry" ? "border-purple-500 bg-purple-100 text-purple-900" : "border-zinc-200 bg-zinc-50 text-zinc-700"
              }`}
            >
              %{twinData.warehouse.utilization_pct}
            </button>
          </div>

          {/* Desktop 5-Column Executive KPI Strip */}
          <div className="hidden shrink-0 gap-2 border-b border-zinc-200 bg-slate-50/95 px-3 py-2 md:grid md:grid-cols-5">
          <button
            type="button"
            onClick={() =>
              highlightRacksBySkus(
                (execReport?.recent_inbound ?? []).map((x) => x.sku),
                "inbound"
              )
            }
            className={`flex min-w-[138px] shrink-0 items-center justify-between rounded-xl border px-2.5 py-1.5 text-left transition md:min-w-0 md:px-3 md:py-2 ${
              activeKpiFilter === "inbound"
                ? "border-emerald-500 bg-emerald-50 ring-2 ring-emerald-200"
                : "border-zinc-200 bg-white hover:border-emerald-300"
            }`}
          >
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                {isTr ? "Giren (7g)" : "Inbound (7d)"}
              </p>
              <p className="mt-0.5 text-sm font-bold text-emerald-800 md:text-base">
                +{formatNumber(execReport?.summary.inbound_7d_qty ?? 0)}
              </p>
            </div>
            <ArrowDownToLine className="h-4 w-4 text-emerald-600" />
          </button>

          <button
            type="button"
            onClick={() =>
              highlightRacksBySkus(
                (execReport?.recent_outbound ?? []).map((x) => x.sku),
                "outbound"
              )
            }
            className={`flex min-w-[138px] shrink-0 items-center justify-between rounded-xl border px-2.5 py-1.5 text-left transition md:min-w-0 md:px-3 md:py-2 ${
              activeKpiFilter === "outbound"
                ? "border-blue-500 bg-blue-50 ring-2 ring-blue-200"
                : "border-zinc-200 bg-white hover:border-blue-300"
            }`}
          >
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-blue-700">
                {isTr ? "Çıkan (7g)" : "Outbound (7d)"}
              </p>
              <p className="mt-0.5 text-sm font-bold text-blue-800 md:text-base">
                -{formatNumber(execReport?.summary.outbound_7d_qty ?? 0)}
              </p>
            </div>
            <ArrowUpFromLine className="h-4 w-4 text-blue-600" />
          </button>

          <button
            type="button"
            onClick={() =>
              highlightRacksBySkus(
                (execReport?.low_stock_items ?? []).map((x) => x.sku),
                "low"
              )
            }
            className={`flex min-w-[138px] shrink-0 items-center justify-between rounded-xl border px-2.5 py-1.5 text-left transition md:min-w-0 md:px-3 md:py-2 ${
              activeKpiFilter === "low"
                ? "border-red-500 bg-red-50 ring-2 ring-red-200"
                : "border-zinc-200 bg-white hover:border-red-300"
            }`}
          >
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-red-700">
                {isTr ? "Azalan / Kritik" : "Low Stock"}
              </p>
              <p className="mt-0.5 text-sm font-bold text-red-800 md:text-base">
                {execReport?.summary.low_stock_count ?? 0} {isTr ? "ürün" : "SKUs"}
              </p>
            </div>
            <AlertTriangle className="h-4 w-4 text-red-600" />
          </button>

          <button
            type="button"
            onClick={() =>
              highlightRacksBySkus(
                (execReport?.slow_moving_items ?? []).map((x) => x.sku),
                "slow"
              )
            }
            className={`flex min-w-[148px] shrink-0 items-center justify-between rounded-xl border px-2.5 py-1.5 text-left transition md:min-w-0 md:px-3 md:py-2 ${
              activeKpiFilter === "slow"
                ? "border-amber-500 bg-amber-50 ring-2 ring-amber-200"
                : "border-zinc-200 bg-white hover:border-amber-300"
            }`}
          >
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-700">
                {isTr ? "Uzun Duran" : "Slow (30d+)"}
              </p>
              <p className="mt-0.5 text-sm font-bold text-amber-800 md:text-base">
                {execReport?.summary.slow_moving_count ?? 0} {isTr ? "ürün" : "SKUs"}
              </p>
            </div>
            <Clock className="h-4 w-4 text-amber-600" />
          </button>

          <button
            type="button"
            onClick={() => {
              const next = activeKpiFilter === "expiry" ? "none" : "expiry";
              setActiveKpiFilter(next);
              setViewScope("interior");
              setLayerMode(next === "expiry" ? "expiry" : "capacity");
            }}
            className={`flex min-w-[148px] shrink-0 items-center justify-between rounded-xl border px-2.5 py-1.5 text-left transition md:min-w-0 md:px-3 md:py-2 ${
              activeKpiFilter === "expiry"
                ? "border-purple-500 bg-purple-50 ring-2 ring-purple-200"
                : "border-zinc-200 bg-white hover:border-purple-300"
            }`}
          >
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-600">
                {isTr ? "Doluluk & SKT" : "Occupancy & SKT"}
              </p>
              <p className="mt-0.5 text-sm font-bold text-slate-900 md:text-base">
                %{twinData.warehouse.utilization_pct}{" "}
                <span className="text-xs font-semibold text-purple-700">
                  · {execReport?.summary.expiry_risk_count ?? 0} SKT
                </span>
              </p>
            </div>
            <Package className="h-4 w-4 text-purple-600" />
          </button>
        </div>
        </>
      )}

      {/* LIVE EXECUTIVE COMMAND HUD STRIP (Admin Mode Only — Hidden during Build Mode so bars never stack!) */}
      {twinPersona === "admin" && !buildMode && twinData && (() => {
        const occupiedRacks = twinData.racks.filter((r) => r.on_hand > 0);
        const emptyRacks = twinData.racks.filter((r) => r.on_hand <= 0);
        const totalOnHand = Math.round(twinData.racks.reduce((acc, r) => acc + r.on_hand, 0));
        const alertCount = twinData.alerts?.length ?? 0;
        return (
          <div
            className={`hidden shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 py-1.5 text-[11px] md:flex ${
              lightMode ? "border-zinc-200 bg-zinc-50/95 text-zinc-700" : "border-slate-800 bg-[#0b1020] text-slate-300"
            }`}
          >
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider opacity-70">{isTr ? "Doluluk:" : "Occupancy:"}</span>
                <b className="font-mono text-xs text-blue-600">{twinData.warehouse.utilization_pct}%</b>
              </span>
              <span className="opacity-30">|</span>
              <span className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider opacity-70">{isTr ? "Canlı Stok:" : "Live Stock:"}</span>
                <b className="font-mono text-xs">{formatNumber(totalOnHand)}</b>
              </span>
              <span className="opacity-30">|</span>
              <span className="flex items-center gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider opacity-70">{isTr ? "Raflar:" : "Racks:"}</span>
                <b className="font-mono text-xs text-emerald-600">{occupiedRacks.length} {isTr ? "dolu" : "used"}</b>
                <span>/</span>
                <b className="font-mono text-xs">{emptyRacks.length} {isTr ? "boş" : "free"}</b>
              </span>
              <span className="opacity-30">|</span>
              <span className={`flex items-center gap-1 font-semibold ${alertCount > 0 ? "text-red-600" : "text-emerald-600"}`}>
                <span className={`h-2 w-2 rounded-full ${alertCount > 0 ? "animate-ping bg-red-600" : "bg-emerald-500"}`} />
                {alertCount > 0 ? `${alertCount} ${isTr ? "Alarm" : "Alerts"}` : isTr ? "Sorun Yok" : "All Clear"}
              </span>
              {erpSyncNotice && (
                <Badge variant="success" className="text-[10px]">{erpSyncNotice}</Badge>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setViewScope("interior");
                  setAiHighlightIds(new Set(emptyRacks.map((r) => r.id)));
                }}
                className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${
                  lightMode ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100" : "border-emerald-700 bg-emerald-950 text-emerald-300"
                }`}
              >
                {isTr ? `Boş Rafları Göster (${emptyRacks.length})` : `Show Empty (${emptyRacks.length})`}
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewScope("interior");
                  setAiHighlightIds(new Set(occupiedRacks.map((r) => r.id)));
                }}
                className={`rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${
                  lightMode ? "border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100" : "border-blue-700 bg-blue-950 text-blue-300"
                }`}
              >
                {isTr ? `Dolu Rafları Göster (${occupiedRacks.length})` : `Show Occupied (${occupiedRacks.length})`}
              </button>
              {liveConn && (
                <button
                  type="button"
                  disabled={quickErpSync.isPending}
                  onClick={() => quickErpSync.mutate()}
                  className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-semibold transition ${
                    lightMode ? "border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-100" : "border-slate-700 bg-slate-800 text-slate-100"
                  }`}
                >
                  <RefreshCw className={`h-3 w-3 ${quickErpSync.isPending ? "animate-spin" : ""}`} />
                  {quickErpSync.isPending ? (isTr ? "Eşitleniyor..." : "Syncing...") : (isTr ? `ERP Eşitle (${liveConn.name})` : `Sync ERP (${liveConn.name})`)}
                </button>
              )}
            </div>
          </div>
        );
      })()}

      {/* GAME-LIKE 1-CLICK 3D WAREHOUSE BUILD PALETTE (Admin Mode Only) */}
      {twinPersona === "admin" && twinData && buildMode && (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-emerald-200 bg-emerald-50/95 px-3 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-bold text-emerald-900">
              {isTr ? "1) Nesne seç → 2) Zemine tıkla yerleştir:" : "1) Pick item → 2) Click floor to place:"}
            </span>
            {BUILD_CATALOG.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setSelectedBuildId(item.id)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                  selectedBuildId === item.id
                    ? "border-emerald-700 bg-emerald-600 text-white shadow-sm"
                    : "border-emerald-200 bg-white text-slate-800 hover:border-emerald-400"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              size="sm"
              variant="outline"
              className="h-7 border-emerald-300 bg-white px-2.5 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-100"
              onClick={() => setBuildRotated((v) => !v)}
            >
              <RotateCw className="mr-1 h-3.5 w-3.5" />
              {isTr ? "90° Döndür (R)" : "Rotate 90° (R)"}
            </Button>
            <Button size="sm" variant="default" className="h-7 bg-zinc-950 px-2.5 text-[11px]" onClick={() => setBuildMode(false)}>
              {isTr ? "✓ İnşayı Bitir" : "✓ Done"}
            </Button>
          </div>
        </div>
      )}

      {/* STUDIO VIEWPORT AREA (Docked Flex Layout — Zero Overlap Over 3D/2D Canvas) */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* CENTER UNOBSTRUCTED 3D / 2D CANVAS */}
        <div className="relative order-2 min-w-0 flex-1 overflow-hidden">
          {/* Live 3D Pulsing Alarm Banner (Compact 1-Pill Toggle on Mobile so 3D View Stays Unobstructed -> Full Chips on Desktop) */}
          {twinData && twinData.alerts && twinData.alerts.length > 0 && (
            <div className="pointer-events-auto absolute left-2 top-2 z-20 flex max-w-[calc(100%-1rem)] flex-col items-start gap-1 sm:left-3 sm:top-3">
              {/* Mobile Compact Trigger Pill */}
              <button
                type="button"
                onClick={() => setMobileAlarmsOpen((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-full border border-red-200 bg-white/95 px-2.5 py-1 text-[11px] font-bold text-red-700 shadow-md backdrop-blur-sm md:hidden"
              >
                <span className="h-2 w-2 animate-ping rounded-full bg-red-600" />
                {isTr ? `${twinData.alerts.length} Canlı Alarm` : `${twinData.alerts.length} Live Alerts`}
                <span className="text-[10px] opacity-70">{mobileAlarmsOpen ? "▲" : "▼"}</span>
              </button>

              {/* Alarm Chips (Always visible on md+ desktop; expandable on mobile) */}
              <div className={`${mobileAlarmsOpen ? "flex" : "hidden"} flex-wrap items-center gap-1.5 rounded-xl border border-red-200 bg-white/95 px-2.5 py-1.5 text-[11px] shadow-md backdrop-blur-sm md:flex`}>
                <span className="hidden items-center gap-1 font-bold text-red-700 md:flex">
                  <span className="h-2 w-2 animate-ping rounded-full bg-red-600" />
                  {isTr ? `Canlı 3D Alarm (${twinData.alerts.length}):` : `Live 3D Alerts (${twinData.alerts.length}):`}
                </span>
                {twinData.alerts.slice(0, 5).map((al) => {
                  const lbl =
                    al.alarm_type === "expired"
                      ? isTr ? "SKT Geçmiş" : "Expired"
                      : al.alarm_type === "blocked"
                        ? isTr ? "Bloke" : "Blocked"
                        : al.alarm_type === "exp_soon"
                          ? isTr ? "SKT 0-30g" : "Exp <30d"
                          : al.alarm_type === "overcapacity"
                            ? `${al.utilization_pct}%`
                            : isTr ? "Kritik Stok" : "Low Stock";
                  return (
                    <button
                      key={al.rack_id}
                      type="button"
                      onClick={() => {
                        const rk = twinData.racks.find((r) => r.id === al.rack_id);
                        setViewScope("interior");
                        if (al.alarm_type === "expired" || al.alarm_type === "blocked" || al.alarm_type === "exp_soon") {
                          setLayerMode("expiry");
                        }
                        if (rk) handleSelectRack(rk);
                        setFocusTarget([al.x, al.height_m / 2, al.y]);
                        setMobileAlarmsOpen(false);
                      }}
                      className="rounded border border-red-200 bg-red-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-red-800 transition hover:bg-red-100"
                    >
                      {al.rack_code} · {lbl}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          {warehousesLoading || isLoading ? (
            <div className="flex h-full items-center justify-center"><div className="h-9 w-9 animate-spin rounded-full border-2 border-blue-600 border-t-transparent" /></div>
          ) : twinData ? (
            viewMode === "2d" ? (
              <FallbackMap2D data={twinData} selectedRackId={selectedRack?.id ?? null} onSelectRack={handleSelectRack} routePath={activeRoutePath} />
            ) : (
              <Suspense fallback={<div className={`flex h-full items-center justify-center ${mutedTextCls}`}>{t("twin.loading")}</div>}>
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
                  blueprintUrl={blueprintUrl}
                  selectedZoneId={selectedZone?.id ?? null}
                  onSelectZone={(z) => {
                    setSelectedZone(z);
                    setViewScope("interior");
                    setRightPanel("zone");
                    setFocusTarget([z.x + z.length_m / 2, 1.2, z.y + z.width_m / 2]);
                  }}
                  selectedObjectId={selectedObject?.id ?? null}
                  onSelectObject={(obj) => {
                    setSelectedObject(obj);
                    setViewScope("interior");
                    setRightPanel("draft");
                    setFocusTarget([obj.x + obj.length_m / 2, obj.height_m / 2, obj.y + obj.width_m / 2]);
                  }}
                  placementTool={activeBuildTool}
                  onFloorPlace={(x, y) => {
                    if (activeBuildTool && !placeBuildItem.isPending) {
                      placeBuildItem.mutate({ x, y, tool: activeBuildTool });
                    }
                  }}
                />
              </Suspense>
            )
          ) : (
            <div className="absolute inset-0 z-40">
              <OnboardingWizard
                onComplete={(newWhId, newSectorId) => {
                  setSectorId(newSectorId);
                  setSelectedWarehouseId(newWhId);
                }}
              />
            </div>
          )}

          {/* Instant Visual Color Legend Pill (Desktop Bottom-Left — Zero Training Required) */}
          {twinData && viewMode === "3d" && (
            <div className="pointer-events-none absolute bottom-3 left-3 z-20 hidden items-center gap-2.5 rounded-full border border-zinc-200/90 bg-white/90 px-3 py-1 text-[10px] font-semibold text-zinc-700 shadow-sm backdrop-blur-md lg:flex">
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" />{isTr ? "Normal" : "Healthy"}</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-amber-500" />{isTr ? "Yoğun" : "Busy"}</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-red-500" />{isTr ? "Kritik / Dolu" : "Critical / Full"}</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-purple-500" />{isTr ? "SKT Riski" : "Expiry Risk"}</span>
            </div>
          )}

          {/* FLOATING QUICK CONTROLS (Mobile-Safe Compact Scrollable Pill — Hidden when bottom sheet open on mobile) */}
          {twinData && (
            <div className={`pointer-events-auto absolute bottom-2.5 left-1/2 z-20 flex max-w-[calc(100%-1rem)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto whitespace-nowrap rounded-full border border-zinc-200/90 bg-white/95 px-1.5 py-1 text-xs shadow-lg backdrop-blur-md [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${rightPanel !== "none" ? "hidden lg:flex" : ""}`}>
              <button
                type="button"
                onClick={() => {
                  setViewScope(viewScope === "interior" ? "exterior" : "interior");
                  setFocusTarget(null);
                }}
                className="rounded-full px-3 py-1 text-[11px] font-semibold text-zinc-700 transition hover:bg-zinc-100"
              >
                {viewScope === "interior" ? (isTr ? "🏢 Dış Görünüm" : "🏢 Exterior") : (isTr ? "👁️ İç Görünüm" : "👁️ Interior")}
              </button>
              <span className="h-3.5 w-px bg-zinc-200" />
              <button
                type="button"
                onClick={() => {
                  setViewScope("interior");
                  setLayerMode(layerMode === "expiry" ? "capacity" : "expiry");
                }}
                className={`rounded-full px-3 py-1 text-[11px] font-semibold transition ${
                  layerMode === "expiry" ? "bg-purple-600 text-white" : "text-zinc-700 hover:bg-zinc-100"
                }`}
              >
                {layerMode === "expiry" ? (isTr ? "📦 Kapasite" : "📦 Capacity") : (isTr ? "🗓️ SKT Görünümü" : "🗓️ Expiry View")}
              </button>
              <span className="h-3.5 w-px bg-zinc-200" />
              <button
                type="button"
                onClick={() => {
                  setViewScope("interior");
                  setFocusTarget(null);
                  setCameraPreset(cameraPreset === "top" ? "iso" : "top");
                }}
                className="rounded-full px-3 py-1 text-[11px] font-semibold text-zinc-700 transition hover:bg-zinc-100"
              >
                {cameraPreset === "top" ? (isTr ? "🧊 3D Açı" : "🧊 3D View") : (isTr ? "🗺️ Üstten Bakış" : "🗺️ Top View")}
              </button>
              <span className="h-3.5 w-px bg-zinc-200" />
              <button
                type="button"
                onClick={() => setViewMode(viewMode === "3d" ? "2d" : "3d")}
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  viewMode === "2d" ? "bg-blue-600 text-white" : "text-zinc-700 hover:bg-zinc-100"
                }`}
              >
                {viewMode === "3d" ? (isTr ? "📐 2D Harita" : "📐 2D Map") : "🧊 3D"}
              </button>
              <span className="h-3.5 w-px bg-zinc-200" />
              <button
                type="button"
                onClick={() => {
                  setFocusTarget(null);
                  setActiveKpiFilter("none");
                  setAiHighlightIds(new Set());
                  setLayerMode("capacity");
                  setResetNonce((n) => n + 1);
                }}
                className="inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold text-zinc-700 transition hover:bg-zinc-100"
              >
                <RotateCcw className="h-3 w-3" />
                {isTr ? "Sıfırla" : "Reset"}
              </button>
            </div>
          )}
        </div>

        {/* RIGHT PANEL: FLOORPLAN -> 3D TWIN GENERATOR (Non-Blocking Bottom Sheet on Mobile -> Docked Right on Desktop) */}
        {rightPanel === "floorplan" && whId && twinData && (
          <div className="fixed inset-x-0 bottom-16 z-40 order-3 max-h-[46dvh] overflow-y-auto rounded-t-2xl border-t border-zinc-200 bg-white shadow-2xl lg:static lg:h-full lg:max-h-none lg:shrink-0 lg:rounded-none lg:border-t-0 lg:shadow-none">
            <FloorplanImportPanel
              warehouseId={whId}
              defaultLength={twinData.warehouse.length_m}
              defaultWidth={twinData.warehouse.width_m}
              defaultHeight={twinData.warehouse.height_m}
              isTr={locale === "tr"}
              blueprintUrl={blueprintUrl}
              onSetBlueprintUrl={setBlueprintUrl}
              onClose={() => setRightPanel("none")}
            />
          </div>
        )}

        {/* LEFT SIDEBAR: DOCKED SCENE HIERARCHY, LAYERS & LIVE STATS (Admin Mode Only — Non-Blocking Sheet on Mobile) */}
        {twinPersona === "admin" && twinData && leftPanelOpen && (
          <aside className={`fixed inset-x-0 bottom-16 z-40 order-1 flex max-h-[42dvh] flex-col overflow-hidden rounded-t-2xl border-t text-xs shadow-2xl lg:static lg:h-full lg:max-h-none lg:w-64 lg:shrink-0 lg:rounded-none lg:border-r lg:border-t-0 lg:shadow-none ${lightMode ? "border-zinc-200 bg-white text-zinc-900" : "border-slate-800 bg-[#0a0e1a] text-slate-100"}`}>
            <div className={`border-b p-2.5 ${borderSubCls}`}>
              <div className="flex items-center gap-1.5">
                <form onSubmit={handleSearchSubmit} className="relative flex-1">
                  <Search className={`absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 ${mutedTextCls}`} />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder={t("twin.searchPlaceholder")}
                    className={`h-8 pl-8 text-xs ${lightMode ? "border-zinc-200 bg-zinc-50 text-zinc-900 placeholder:text-zinc-400" : ""}`}
                  />
                </form>
                <button
                  type="button"
                  onClick={() => setLeftPanelOpen(false)}
                  title={isTr ? "Paneli Gizle" : "Hide Panel"}
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border transition ${
                    lightMode ? "border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950" : "border-slate-700 bg-slate-800/70 text-slate-300 hover:text-white"
                  }`}
                >
                  <PanelLeftClose className="h-4 w-4" />
                </button>
              </div>
              <div className={`mt-2 grid grid-cols-3 gap-1 rounded-lg border p-0.5 text-[11px] font-medium ${subBarCls}`}>
                {(["hierarchy", "layers", "stats"] as const).map((tb) => (
                  <button key={tb} onClick={() => setLeftTab(tb)} className={`rounded py-1 transition ${leftTab === tb ? activePillCls : inactivePillCls}`}>
                    {t(`twin.tab.${tb}`)}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 space-y-2 overflow-y-auto p-2.5">
              {leftTab === "hierarchy" && (
                <>
                  <div className={`text-[10px] font-semibold uppercase tracking-wider ${mutedTextCls}`}>{t("twin.floors")} ({t(`twin.sector.${sectorId}`)})</div>
                  <div className="flex flex-wrap gap-1">
                    {sector.floors.map((fl, idx) => (
                      <button key={fl} onClick={() => { setSelectedFloor(idx); setViewScope("interior"); }}
                        className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition ${
                          selectedFloor === idx
                            ? activePillCls
                            : lightMode
                              ? "border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100"
                              : "bg-slate-800/70 text-slate-300"
                        }`}>
                        {fl}
                      </button>
                    ))}
                  </div>

                  {/* Quick 3D Layer & Quality Mode Chips */}
                  <div className={`pt-1 text-[10px] font-semibold uppercase tracking-wider ${mutedTextCls}`}>
                    {isTr ? "3D Görünüm & Kalite Filtresi" : "3D Layer & Quality Mode"}
                  </div>
                  <div className="grid grid-cols-2 gap-1">
                    {(
                      [
                        ["capacity", isTr ? "Kapasite" : "Capacity"],
                        ["heatmap", isTr ? "Isı Haritası" : "Heatmap"],
                        ["expiry", isTr ? "SKT / Kalite" : "Expiry / QC"],
                        ["traffic", isTr ? "Koridor Trafiği" : "Traffic"],
                      ] as const
                    ).map(([mode, lbl]) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => {
                          setViewScope("interior");
                          setLayerMode(mode);
                        }}
                        className={`rounded-md px-2 py-1 text-[10px] font-semibold transition ${
                          layerMode === mode
                            ? activePillCls
                            : lightMode
                              ? "border border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100"
                              : "bg-slate-800/70 text-slate-300"
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>

                  {/* Live SKT & Quality Color Legend when Expiry mode active */}
                  {layerMode === "expiry" && twinData.expiry_summary && (
                    <div className={`space-y-1 rounded-lg border p-2 text-[10px] ${lightMode ? "border-zinc-200 bg-zinc-50" : "border-slate-700 bg-slate-800/50"}`}>
                      <div className="flex items-center justify-between font-bold uppercase tracking-wider">
                        <span>{isTr ? "RENK REHBERİ (SKT)" : "EXPIRY LEGEND"}</span>
                        <span className="font-mono opacity-75">{twinData.expiry_summary.total_lots}</span>
                      </div>
                      {(
                        [
                          ["#ef4444", isTr ? "SKT geçmiş" : "Expired", twinData.expiry_summary.expired],
                          ["#f97316", isTr ? "0–30 gün kaldı" : "0–30 days", twinData.expiry_summary.exp_0_30d],
                          ["#eab308", isTr ? "31–90 gün kaldı" : "31–90 days", twinData.expiry_summary.exp_31_90d],
                          ["#22c55e", isTr ? "90+ gün" : "90+ days", twinData.expiry_summary.exp_90_plus],
                          ["#a855f7", isTr ? "Bloke (kalite)" : "Blocked (QC)", twinData.expiry_summary.blocked],
                          ["#94a3b8", isTr ? "SKT kaydı yok" : "No expiry", twinData.expiry_summary.no_expiry],
                        ] as const
                      ).map(([col, lbl, cnt]) => (
                        <div key={lbl} className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <span className="h-2 w-2 rounded-sm" style={{ backgroundColor: col }} />
                            <span>{lbl}</span>
                          </span>
                          <span className="font-mono font-semibold">{cnt}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* 1-Click Corridor Selector */}
                  {twinData.aisles && twinData.aisles.length > 0 && (
                    <>
                      <div className={`pt-1 text-[10px] font-semibold uppercase tracking-wider ${mutedTextCls}`}>
                        {isTr ? "Koridor Seçimi" : "Corridor Selector"} ({twinData.aisles.length})
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedAisleId(null);
                            setAiHighlightIds(new Set());
                            setFocusTarget(null);
                          }}
                          className={`rounded px-2 py-0.5 text-[10px] font-semibold transition ${
                            !selectedAisleId ? activePillCls : lightMode ? "border border-zinc-200 bg-zinc-50 text-zinc-700" : "bg-slate-800 text-slate-300"
                          }`}
                        >
                          {isTr ? "Hepsi" : "All"}
                        </button>
                        {twinData.aisles.map((a) => (
                          <button
                            key={a.id}
                            type="button"
                            onClick={() => {
                              setSelectedAisleId(a.id);
                              setViewScope("interior");
                              const aisleRacks = twinData.racks.filter((r) => r.aisle_id === a.id);
                              setAiHighlightIds(new Set(aisleRacks.map((r) => r.id)));
                              setFocusTarget([a.x, 2, (a.y_start + a.y_end) / 2]);
                            }}
                            className={`rounded px-2 py-0.5 font-mono text-[10px] font-semibold transition ${
                              selectedAisleId === a.id
                                ? "bg-blue-600 text-white"
                                : lightMode
                                  ? "border border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-blue-400"
                                  : "bg-slate-800 text-slate-300"
                            }`}
                          >
                            {a.code}
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  <div className={`pt-1 text-[10px] font-semibold uppercase tracking-wider ${mutedTextCls}`}>{t("twin.zones")} ({twinData.zones.length})</div>
                  {twinData.zones.map((z) => (
                    <button
                      key={z.id}
                      onClick={() => {
                        setSelectedZone(z);
                        setViewScope("interior");
                        setRightPanel("zone");
                        setFocusTarget([z.x + z.length_m / 2, 1, z.y + z.width_m / 2]);
                      }}
                      className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left transition ${
                        selectedZone?.id === z.id && rightPanel === "zone"
                          ? lightMode ? "bg-blue-50 font-semibold text-blue-700" : "bg-blue-600/20 text-cyan-300"
                          : hoverRowCls
                      }`}
                    >
                      <span className="truncate font-medium">{z.name}</span>
                      <span className={`font-mono text-[10px] ${mutedTextCls}`}>{z.utilization_pct}%</span>
                    </button>
                  ))}

                  <div className={`pt-1 text-[10px] font-semibold uppercase tracking-wider ${mutedTextCls}`}>{t("twin.assets")} ({twinData.racks.length})</div>
                  {twinData.racks.slice(0, 8).map((r) => (
                    <button key={r.id} onClick={() => { setViewScope("interior"); handleSelectRack(r); setFocusTarget([r.x, r.height_m / 2, r.y]); }}
                      className={`flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left transition ${
                        selectedRack?.id === r.id
                          ? lightMode ? "bg-blue-50 font-semibold text-blue-700" : "bg-blue-600/20 text-cyan-300"
                          : hoverRowCls
                      }`}>
                      <span className="font-mono">{r.code}</span>
                      <span className={`font-mono text-[10px] ${mutedTextCls}`}>{r.utilization_pct}%</span>
                    </button>
                  ))}

                  <div className={`pt-1 text-[10px] font-semibold uppercase tracking-wider ${mutedTextCls}`}>{t("twin.sensors")} ({devices.length})</div>
                  {devices.length === 0 ? (
                    <p className={`text-[11px] ${mutedTextCls}`}>{t("twin.noSensors")}</p>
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
                  <p className={`flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider ${mutedTextCls}`}>
                    <Layers className="h-3.5 w-3.5" />{t("twin.layersTitle")}
                  </p>
                  {(Object.keys(visibleLayers) as (keyof SceneLayerToggles)[]).map((k) => (
                    <label key={k} className={`flex cursor-pointer items-center justify-between rounded-md px-2.5 py-1.5 capitalize ${lightMode ? "border border-zinc-200 bg-zinc-50 text-zinc-800" : "bg-slate-800/40"}`}>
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
                  <p className={`font-semibold ${lightMode ? "text-zinc-950" : "text-white"}`}>{twinData.warehouse.name}</p>
                  <p className={`text-[10px] ${mutedTextCls}`}>{t(`twin.sector.${sectorId}`)}</p>
                  <div className="flex justify-between"><span>{t("twin.stat.products")}</span><b>{dash?.kpis.total_products ?? 0}</b></div>
                  <div className="flex justify-between"><span>{t("twin.stat.locations")}</span><b>{twinData.bins.length}</b></div>
                  <div className="flex justify-between"><span>{t("twin.stat.usedCap")}</span><b className="text-emerald-600">{formatNumber(Math.round(usedCap))}</b></div>
                  <div className="flex justify-between"><span>{t("twin.stat.freeCap")}</span><b>{formatNumber(Math.round(freeCap))}</b></div>
                  <div className="flex justify-between"><span>{t("twin.stat.orders")}</span><b className="text-blue-600">{orders.length}</b></div>
                  <div className="flex justify-between"><span>{t("twin.stat.liveSensors")}</span><b>{liveSensors.length} / {devices.length}</b></div>
                </div>
              )}
            </div>
          </aside>
        )}

        {/* RIGHT INSPECTOR & AI COPILOT DRAWER (Non-Blocking Peek Bottom Sheet on Mobile -> Desktop Docked Right) */}
        {rightPanel !== "none" && rightPanel !== "floorplan" && (
          <aside
            className={`fixed inset-x-0 bottom-16 z-40 order-3 overflow-y-auto rounded-t-2xl border-t p-3 shadow-[0_-12px_36px_rgba(15,23,42,0.18)] transition-[max-height] duration-200 lg:static lg:h-full lg:max-h-none lg:w-80 lg:shrink-0 lg:rounded-none lg:border-l lg:border-t-0 lg:shadow-none ${
              mobileSheetExpanded ? "max-h-[64dvh]" : "max-h-[38dvh]"
            } ${lightMode ? "border-zinc-200 bg-white/98 text-zinc-900" : "border-slate-800 bg-[#0a0e1a] text-slate-100"}`}
          >
            {/* Mobile Drag/Resize Handle */}
            <div className="mb-1.5 flex justify-center lg:hidden">
              <button
                type="button"
                onClick={() => setMobileSheetExpanded((v) => !v)}
                aria-label={isTr ? "Panel boyutunu değiştir" : "Toggle sheet height"}
                className="h-1.5 w-12 rounded-full bg-zinc-300 transition hover:bg-zinc-400"
              />
            </div>
            <div className={`mb-2 flex items-center justify-between gap-2 border-b pb-2 ${borderSubCls}`}>
              <span className={`truncate text-xs font-semibold uppercase tracking-wider ${lightMode ? "text-zinc-900" : "text-cyan-400"}`}>
                {rightPanel === "rack"
                  ? t("twin.inspector.rack")
                  : rightPanel === "zone"
                    ? isTr ? "Bölge & Palet Denetçisi" : "Zone & Pallet Inspector"
                    : rightPanel === "stage"
                    ? t("twin.inspector.stage")
                    : rightPanel === "ai"
                      ? t("twin.inspector.ai")
                      : rightPanel === "movements"
                        ? isTr ? "Canlı Depo Hareketleri" : "Live Warehouse Movements"
                        : rightPanel === "timeline"
                          ? locale === "tr" ? `Operasyon Olayları (${timeRange})` : `Operational Events (${timeRange})`
                          : locale === "tr" ? "Modelleme & Yerleşim Stüdyosu" : "Modeling & Layout Studio"}
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setMobileSheetExpanded((v) => !v)}
                  className="rounded-md border border-zinc-200 bg-zinc-50 px-2 py-0.5 text-[10px] font-semibold text-zinc-700 lg:hidden"
                >
                  {mobileSheetExpanded ? (isTr ? "Küçült" : "Compact") : (isTr ? "Genişlet" : "Expand")}
                </button>
                <button
                  type="button"
                  onClick={() => { setRightPanel("none"); setMobileSheetExpanded(false); }}
                  className={`rounded-md p-1 ${mutedTextCls} hover:bg-zinc-100 hover:text-zinc-900`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {rightPanel === "rack" && (
              <RackInspector
                rack={selectedRack ? twinData?.racks.find((r) => r.id === selectedRack.id) ?? selectedRack : null}
                warehouseId={whId}
                onRackDeleted={() => {
                  setSelectedRack(null);
                  setRightPanel("none");
                }}
              />
            )}

            {rightPanel === "zone" && (() => {
              const liveZone = selectedZone ? twinData?.zones.find((z) => z.id === selectedZone.id) ?? selectedZone : null;
              if (!liveZone) return null;
              const allItems = liveZone.items ?? [];
              const filtered = allItems.filter((it) => {
                if (zoneQualityFilter === "released" && it.quality_status === "blocked") return false;
                if (zoneQualityFilter === "blocked" && it.quality_status !== "blocked") return false;
                if (zoneSearch.trim()) {
                  const q = zoneSearch.trim().toLowerCase();
                  const hit =
                    it.sku.toLowerCase().includes(q) ||
                    it.product_name.toLowerCase().includes(q) ||
                    (it.batch_number && it.batch_number.toLowerCase().includes(q));
                  if (!hit) return false;
                }
                return true;
              });
              return (
                <div className="space-y-3 text-xs">
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-base font-bold text-slate-900">{liveZone.name}</h3>
                      <Badge variant="outline">{liveZone.code}</Badge>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {liveZone.zone_type} · {liveZone.utilization_pct}% {isTr ? "doluluk" : "utilized"}
                    </p>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                      <span className="text-[10px] text-slate-500">{isTr ? "Toplam Stok" : "Total Stock"}</span>
                      <p className="text-base font-bold text-slate-900">{formatNumber(liveZone.on_hand ?? 0)}</p>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
                      <span className="text-[10px] text-slate-500">{isTr ? "Kalite Durumu" : "Quality Status"}</span>
                      <div className="mt-1 flex gap-1">
                        <Badge variant="success" className="text-[10px]">{liveZone.released_count ?? 0} SRB</Badge>
                        <Badge variant="destructive" className="text-[10px]">{liveZone.blocked_count ?? 0} BLK</Badge>
                      </div>
                    </div>
                  </div>

                  <Input
                    value={zoneSearch}
                    onChange={(e) => setZoneSearch(e.target.value)}
                    placeholder={isTr ? "Bu alanda ürün, SKU veya parti ara..." : "Search SKU, product or batch..."}
                    className="h-8 text-xs"
                  />

                  <div className="flex gap-1">
                    {(
                      [
                        ["all", `${isTr ? "Hepsi" : "All"} (${allItems.length})`],
                        ["released", `${isTr ? "Serbest" : "Released"} (${liveZone.released_count ?? 0})`],
                        ["blocked", `${isTr ? "Bloke" : "Blocked"} (${liveZone.blocked_count ?? 0})`],
                      ] as const
                    ).map(([fk, fl]) => (
                      <button
                        key={fk}
                        type="button"
                        onClick={() => setZoneQualityFilter(fk)}
                        className={`rounded-md px-2 py-1 text-[10px] font-semibold transition ${
                          zoneQualityFilter === fk ? activePillCls : "border border-zinc-200 bg-zinc-50 text-zinc-600"
                        }`}
                      >
                        {fl}
                      </button>
                    ))}
                  </div>

                  <div className="max-h-72 space-y-2 overflow-y-auto">
                    {filtered.length === 0 ? (
                      <p className="py-4 text-center text-[11px] text-slate-500">
                        {isTr ? "Bu bölgede eşleşen palet/lot bulunamadı." : "No matching pallets/lots in this zone."}
                      </p>
                    ) : (
                      filtered.map((it, idx) => (
                        <div key={`${it.product_id}-${idx}`} className="rounded-lg border border-slate-200 bg-white p-2.5 shadow-sm">
                          <div className="flex items-center justify-between">
                            <span className="font-mono text-[11px] font-bold text-blue-700">{it.sku}</span>
                            <Badge variant={it.quality_status === "blocked" ? "destructive" : "success"} className="text-[9px]">
                              {it.quality_status === "blocked" ? "BLK" : "SRB"}
                            </Badge>
                          </div>
                          <p className="mt-0.5 font-semibold text-slate-900">{it.product_name}</p>
                          <div className="mt-1.5 grid grid-cols-2 gap-1 text-[10px] text-slate-600">
                            <span>{isTr ? "Miktar:" : "Qty:"} <b>{formatNumber(it.quantity_on_hand)}</b> / {formatNumber(it.quantity_available)}</span>
                            <span>{isTr ? "Raf:" : "Bin:"} <b className="font-mono">{it.bin_code || "—"}</b></span>
                            <span>{isTr ? "Parti:" : "Batch:"} <b className="font-mono">{it.batch_number || "—"}</b></span>
                            <span>SKT: <b className="font-mono">{it.expires_on || "—"}</b></span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })()}

            {rightPanel === "stage" && (
              <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <h3 className="text-base font-bold">{sector.workflows[selectedStage.index] || selectedStage.name}</h3>
                  <Badge style={{ backgroundColor: `${sector.accentColor}25`, color: sector.accentColor }}>Stage {selectedStage.index + 1}/7</Badge>
                </div>
                <p className={mutedTextCls}>{selectedStage.description}</p>
                <Link href={selectedStage.wmsHref} className="flex items-center justify-center gap-1.5 rounded-lg bg-zinc-950 px-3 py-2 font-medium text-white hover:bg-zinc-800">
                  {selectedStage.wmsLabel} <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}

            {rightPanel === "ai" && (
              <div className="space-y-3 text-xs">
                <div className="flex flex-wrap gap-1">
                  {(locale === "tr"
                    ? [
                        "Minimum stoğun altındaki ürünler hangileri?",
                        "En kısa toplama rotası nedir?",
                        "Depo doluluk oranı nedir?",
                        "Gecikme riski olan siparişler hangileri?",
                      ]
                    : sector.aiPrompts
                  ).map((q) => (
                    <button key={q} onClick={() => askAI.mutate(q)} className={`rounded border px-2 py-1 text-left text-[11px] transition ${lightMode ? "border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-zinc-400" : "border-slate-700 bg-slate-800/60 text-slate-200 hover:border-cyan-500"}`}>
                      {q}
                    </button>
                  ))}
                </div>
                <form className="flex gap-1.5" onSubmit={(e) => { e.preventDefault(); if (aiInput.trim().length >= 2) { askAI.mutate(aiInput); setAiInput(""); } }}>
                  <Input value={aiInput} onChange={(e) => setAiInput(e.target.value)} placeholder={t("twin.aiPlaceholder")} className={`h-8 text-xs ${lightMode ? "border-zinc-200 bg-zinc-50 text-zinc-900" : ""}`} />
                  <Button size="icon" className="h-8 w-8 shrink-0" type="submit" disabled={askAI.isPending}><Send className="h-3.5 w-3.5" /></Button>
                </form>
                {askAI.isPending && <p className={mutedTextCls}>{t("twin.aiRunning")}</p>}
                {aiReply && (
                  <div className={`space-y-1.5 rounded-lg p-2.5 ${lightMode ? "border border-zinc-200 bg-zinc-50 text-zinc-800" : "bg-slate-800/70 text-slate-200"}`}>
                    <Badge variant={aiReply.kind === "SIMULATED" ? "warning" : "success"} className="text-[10px]">
                      {aiReply.kind === "SIMULATED"
                        ? locale === "tr" ? "SİMÜLASYON SENARYOSU" : "SIMULATED SCENARIO"
                        : locale === "tr" ? "DOĞRULANMIŞ CANLI VERİ" : "VERIFIED LIVE DATA"}
                    </Badge>
                    <p className="whitespace-pre-wrap">
                      {aiReply.content.split(/(\*\*[^*]+\*\*|_[^_]+_)/g).map((part, idx) => {
                        if (part.startsWith("**") && part.endsWith("**")) {
                          return <strong key={idx} className="font-semibold">{part.slice(2, -2)}</strong>;
                        }
                        if (part.startsWith("_") && part.endsWith("_")) {
                          return <em key={idx} className="italic opacity-75">{part.slice(1, -1)}</em>;
                        }
                        return <React.Fragment key={idx}>{part}</React.Fragment>;
                      })}
                    </p>
                    {aiHighlightIds.size > 0 && (
                      <Badge variant="default">
                        {locale === "tr"
                          ? `3D sahnede ${aiHighlightIds.size} raf vurgulandı`
                          : `${aiHighlightIds.size} rack(s) highlighted in 3D`}
                      </Badge>
                    )}
                  </div>
                )}
              </div>
            )}

            {rightPanel === "draft" && whId && (
              <div className="space-y-4">
                <ObjectModelingPanel
                  warehouseId={whId}
                  sectorId={sectorId}
                  selectedObject={
                    selectedObject
                      ? twinData?.digital_objects?.find((o) => o.id === selectedObject.id) ?? selectedObject
                      : null
                  }
                  onSelectObject={setSelectedObject}
                  lightMode={lightMode}
                />

                <div className={`space-y-2 border-t pt-3 text-xs ${borderSubCls}`}>
                  <p className="font-semibold">Rack Layout Drafts</p>
                  <p className={mutedTextCls}>{t("twin.draftNote")}</p>
                  <Input value={draftName} onChange={(e) => setDraftName(e.target.value)} className={`h-8 text-xs ${lightMode ? "border-zinc-200 bg-zinc-50 text-zinc-900" : ""}`} />
                  {selectedRack ? (
                    <div className="grid grid-cols-2 gap-2">
                      <Input type="number" step="0.5" value={editX} onChange={(e) => setEditX(e.target.value)} placeholder="X (m)" className={`h-8 text-xs ${lightMode ? "border-zinc-200 bg-zinc-50 text-zinc-900" : ""}`} />
                      <Input type="number" step="0.5" value={editY} onChange={(e) => setEditY(e.target.value)} placeholder="Y (m)" className={`h-8 text-xs ${lightMode ? "border-zinc-200 bg-zinc-50 text-zinc-900" : ""}`} />
                    </div>
                  ) : <p className="text-amber-600">{t("twin.clickRack")}</p>}
                  <Button size="sm" className="w-full" disabled={!selectedRack || createDraft.isPending} onClick={() => createDraft.mutate()}>{t("twin.saveDraft")}</Button>
                  {editorMsg && <p className="text-blue-600">{editorMsg}</p>}
                  {drafts.slice(0, 3).map((d) => (
                    <div key={d.id} className={`flex items-center justify-between rounded p-2 ${lightMode ? "border border-zinc-200 bg-zinc-50" : "bg-slate-800/60"}`}>
                      <span className="truncate">{d.name}</span>
                      {d.status === "draft" && d.validation_report?.valid ? (
                        <Button size="sm" variant="outline" className="h-6 text-[11px]" onClick={() => approveDraft.mutate(d.id)}>{t("twin.approve")}</Button>
                      ) : <Badge variant={d.status === "approved" ? "success" : "destructive"}>{d.status}</Badge>}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {rightPanel === "movements" && (
              <div className="space-y-2 text-xs">
                <p className={`text-[11px] ${mutedTextCls}`}>
                  {isTr
                    ? "Bir harekete tıklayarak kamerayı direkt o rafa odaklayabilirsiniz."
                    : "Click any movement to fly the 3D camera directly to that rack."}
                </p>
                {liveMovements.length === 0 ? (
                  <p className={`py-6 text-center ${mutedTextCls}`}>
                    {isTr ? "Bu depoda henüz hareket kaydı yok." : "No recorded movements in this warehouse yet."}
                  </p>
                ) : (
                  liveMovements.map((mv) => {
                    const isPos = mv.quantity_delta > 0;
                    return (
                      <button
                        key={mv.id}
                        type="button"
                        onClick={() => {
                          if (!twinData) return;
                          const matchedRack = twinData.racks.find(
                            (r) => mv.bin_code.startsWith(r.code) || r.items.some((it) => it.sku === mv.sku)
                          );
                          if (matchedRack) {
                            setViewScope("interior");
                            setSelectedRack(matchedRack);
                            setAiHighlightIds(new Set([matchedRack.id]));
                            setFocusTarget([
                              matchedRack.x + matchedRack.length_m / 2,
                              matchedRack.height_m / 2,
                              matchedRack.y + matchedRack.depth_m / 2,
                            ]);
                          }
                        }}
                        className={`w-full rounded-xl border p-2.5 text-left transition ${
                          lightMode
                            ? "border-zinc-200 bg-zinc-50 hover:border-blue-400 hover:bg-blue-50/40"
                            : "border-slate-700 bg-slate-800/50 hover:border-blue-500"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-slate-900">{mv.sku}</span>
                          <Badge variant={isPos ? "success" : "default"} className="font-mono text-[10px]">
                            {isPos ? "+" : ""}{formatNumber(mv.quantity_delta)}
                          </Badge>
                        </div>
                        <div className="mt-1 flex items-center justify-between text-[11px] text-slate-500">
                          <span className="font-mono text-blue-700">{mv.bin_code}</span>
                          <span>{isTr ? "Kalan:" : "Bal:"} <b>{formatNumber(mv.balance_after)}</b></span>
                        </div>
                        {mv.reason && <p className="mt-1 truncate text-[10px] text-slate-500">{mv.reason}</p>}
                        <p className="mt-1 font-mono text-[9px] text-slate-400">
                          {new Date(mv.created_at).toLocaleString()}
                        </p>
                      </button>
                    );
                  })
                )}
              </div>
            )}

            {rightPanel === "timeline" && (
              <div className="space-y-2 text-xs">
                {!timelineData || timelineData.events.length === 0 ? (
                  <p className={mutedTextCls}>No recorded operational events in the last {timeRange}.</p>
                ) : (
                  timelineData.events.map((ev) => (
                    <div key={ev.id} className={`rounded-lg border p-2 ${lightMode ? "border-zinc-200 bg-zinc-50" : "border-slate-700 bg-slate-800/50"}`}>
                      <div className="flex items-center justify-between gap-1">
                        <span className="truncate font-semibold">{ev.title}</span>
                        <Badge variant="outline" className="text-[9px]">{ev.category}</Badge>
                      </div>
                      <p className={`mt-0.5 text-[11px] ${mutedTextCls}`}>{ev.detail}</p>
                      <p className="mt-1 font-mono text-[9px] opacity-60">
                        {new Date(ev.timestamp).toLocaleString()} · {ev.source}
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}
          </aside>
        )}
      </div>

      {/* AUTOMATED EXECUTIVE WAREHOUSE ANALYSIS REPORT MODAL (PDF / CSV) */}
      <ExecutiveReportDialog
        open={reportOpen}
        onOpenChange={setReportOpen}
        report={execReport}
        isTr={isTr}
      />
    </div>
  );
}
