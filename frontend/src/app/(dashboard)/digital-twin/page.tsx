"use client";
import React, { useState, Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { Maximize2, Search, Layers, Eye } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { WarehouseScene, type TwinRack, type TwinData } from "@/components/twin/warehouse-scene";
import { RackInspector } from "@/components/twin/rack-inspector";

interface WarehouseItem {
  id: string;
  name: string;
}

export default function DigitalTwinPage() {
  const [selectedWarehouseId, setSelectedWarehouseId] = useState<string | null>(null);
  const [skuSearch, setSkuSearch] = useState("");
  const [selectedRack, setSelectedRack] = useState<TwinRack | null>(null);
  const [fullscreen, setFullscreen] = useState(false);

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

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Digital Twin</h1>
          <p className="text-sm text-slate-400">Interactive 3D warehouse visualization</p>
        </div>
        <div className="flex items-center gap-3">
          {warehouses && warehouses.length > 0 && (
            <Select value={whId || ""} onValueChange={setSelectedWarehouseId}>
              <SelectTrigger className="w-56">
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
              className="w-48 pl-9"
            />
          </div>
          <Button variant="outline" size="icon" onClick={() => setFullscreen(!fullscreen)}>
            <Maximize2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      <div className={fullscreen ? "fixed inset-0 z-50 bg-[#0a0e1a]" : "grid gap-4 lg:grid-cols-[1fr_320px]"}>
        <Card className={fullscreen ? "h-full rounded-none" : "h-[600px]"}>
          <CardContent className="h-full p-0">
            {isLoading ? (
              <div className="flex h-full items-center justify-center">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-500 border-t-transparent" />
              </div>
            ) : twinData ? (
              <Suspense
                fallback={
                  <div className="flex h-full items-center justify-center text-slate-400">Loading 3D scene...</div>
                }
              >
                <WarehouseScene data={twinData} selectedRackId={selectedRack?.id ?? null} onSelectRack={setSelectedRack} />
              </Suspense>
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
