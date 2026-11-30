"use client";
import React, { useState, Suspense } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Maximize2, Search, Layers, Eye, Route, Map as MapIcon, Box } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { WarehouseScene, type TwinRack, type TwinData, type CameraPreset } from "@/components/twin/warehouse-scene";
import { FallbackMap2D } from "@/components/twin/fallback-map-2d";
import { RackInspector } from "@/components/twin/rack-inspector";

interface WarehouseItem {
  id: string;
  name: string;
}

interface RouteResponse {
  total_distance_m: number;
  naive_distance_m: number;
  distance_saved_pct: number;
  path: [number, number, number][];
  stops: { bin_code: string }[];
}

const PRESETS: { id: CameraPreset; label: string }[] = [
  { id: "iso", label: "ISO" },
  { id: "top", label: "Top" },
  { id: "front", label: "Front" },
  { id: "side", label: "Side" },
];

export default function DigitalTwinPage() {
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string | null>(null);
  const [skuSearch, setSkuSearch] = useState("");
  const [selectedRack, setSelectedRack] = useState<TwinRack | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [viewMode, setViewMode] = useState<"3d" | "2d">("3d");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("iso");
  const [route, setRoute] = useState<RouteResponse | null>(null);

  const { data: warehouses } = useQuery<WarehouseItem[]>({
    queryKey: ["warehouses"],
    queryFn: () => api.get("/warehouses"),
  });

  const whId = selectedWarehouseId || (warehouses && warehouses.length > 0 ? warehouses[0].id : null);

  const { data: twinData, isLoading } = useQuery<TwinData>({
    queryKey: ["digital-twin", whId, skuSearch],
    queryFn: () => api.get(`/digital-twin/${whId}${skuSearch ? `?sku_query=${encodeURIComponent(skuSearch)}` : ""}`),
    enabled: !!whId,
  });

  const optimizeRoute = useMutation({
    mutationFn: () => api.post<RouteResponse>("/routing/optimize", { warehouse_id: whId, persist: false }),
    onSuccess: (res) => setRoute(res),
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Digital Twin</h1>
          <p className="text-sm text-slate-400">Interactive 3D &amp; 2D warehouse visualization</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {warehouses && warehouses.length > 0 && (
            <Select
              value={whId || ""}
              onValueChange={(v) => {
                setSelectedWarehouseId(v);
                setSelectedRack(null);
                setRoute(null);
              }}
            >
              <SelectTrigger className="w-48">
                <SelectValue placeholder="Select warehouse" />
              </SelectTrigger>
              <SelectContent>
                {warehouses.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <Input
              placeholder="Search SKU..."
              value={skuSearch}
              onChange={(e) => setSkuSearch(e.target.value)}
              className="w-40 pl-9"
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            disabled={!whId || optimizeRoute.isPending}
            onClick={() => (route ? setRoute(null) : optimizeRoute.mutate())}
          >
            <Route className="mr-1.5 h-4 w-4 text-cyan-400" />
            {route ? "Clear Route" : optimizeRoute.isPending ? "Solving..." : "Show Route"}
          </Button>
          <div className="flex rounded-lg border border-slate-700 p-0.5">
            <Button size="sm" variant={viewMode === "3d" ? "default" : "ghost"} onClick={() => setViewMode("3d")}>
              <Box className="mr-1 h-3.5 w-3.5" />
              3D
            </Button>
            <Button size="sm" variant={viewMode === "2d" ? "default" : "ghost"} onClick={() => setViewMode("2d")}>
              <MapIcon className="mr-1 h-3.5 w-3.5" />
              2D
            </Button>
          </div>
          {viewMode === "3d" && (
            <div className="flex gap-1">
              {PRESETS.map((p) => (
                <Button
                  key={p.id}
                  size="sm"
                  variant={cameraPreset === p.id ? "secondary" : "outline"}
                  onClick={() => setCameraPreset(p.id)}
                >
                  {p.label}
                </Button>
              ))}
            </div>
          )}
          <Button variant="outline" size="icon" onClick={() => setFullscreen(!fullscreen)} title="Toggle fullscreen">
            <Maximize2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {route && (
        <div className="flex flex-wrap items-center gap-4 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-xs text-cyan-200">
          <span>
            OR-Tools Picking Route: <b>{route.total_distance_m} m</b> (naive: {route.naive_distance_m} m)
          </span>
          <Badge variant="success">Saved {route.distance_saved_pct}%</Badge>
          <span>Stops: {route.stops.length}</span>
        </div>
      )}

      <div className={fullscreen ? "fixed inset-0 z-50 bg-[#0a0e1a]" : "grid gap-4 lg:grid-cols-[1fr_320px]"}>
        <Card className={fullscreen ? "h-full rounded-none" : "h-[600px]"}>
          <CardContent className="h-full p-0">
            {isLoading ? (
              <div className="flex h-full items-center justify-center">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
              </div>
            ) : twinData ? (
              viewMode === "2d" ? (
                <FallbackMap2D
                  data={twinData}
                  selectedRackId={selectedRack?.id ?? null}
                  onSelectRack={setSelectedRack}
                  routePath={route?.path}
                />
              ) : (
                <Suspense
                  fallback={
                    <div className="flex h-full items-center justify-center text-slate-400">Loading 3D scene...</div>
                  }
                >
                  <WarehouseScene
                    data={twinData}
                    selectedRackId={selectedRack?.id ?? null}
                    onSelectRack={setSelectedRack}
                    cameraPreset={cameraPreset}
                    routePath={route?.path}
                  />
                </Suspense>
              )
            ) : (
              <div className="flex h-full items-center justify-center text-slate-400">
                Select a warehouse to view its digital twin
              </div>
            )}
          </CardContent>
        </Card>

        {!fullscreen && (
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-sm">
                  <Layers className="h-4 w-4 text-blue-400" />
                  Capacity Legend
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2">
                {[
                  { color: "bg-emerald-500", label: "Normal (< 65%)" },
                  { color: "bg-yellow-500", label: "Near Capacity (65-85%)" },
                  { color: "bg-red-500", label: "Critical (> 85%)" },
                  { color: "bg-slate-600", label: "Empty" },
                  { color: "bg-blue-500", label: "Selected / Search Match" },
                ].map((item) => (
                  <div key={item.label} className="flex items-center gap-2">
                    <div className={`h-3 w-3 rounded ${item.color}`} />
                    <span className="text-xs text-slate-300">{item.label}</span>
                  </div>
                ))}
              </CardContent>
            </Card>

            <RackInspector rack={selectedRack ? twinData?.racks.find((r) => r.id === selectedRack.id) ?? selectedRack : null} />

            {twinData && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <Eye className="h-4 w-4 text-cyan-400" />
                    Scene Stats
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-2 text-xs text-slate-400">
                  <div className="flex justify-between">
                    <span>Racks</span>
                    <span className="text-white">{twinData.racks?.length || 0}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Bins</span>
                    <span className="text-white">{twinData.bins?.length || 0}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Zones</span>
                    <span className="text-white">{twinData.zones?.length || 0}</span>
                  </div>
                  {twinData.matched_bin_ids && (
                    <div className="flex justify-between">
                      <span>Search Matches</span>
                      <Badge variant="default">{twinData.matched_bin_ids.length}</Badge>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
