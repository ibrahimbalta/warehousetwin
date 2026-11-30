"use client";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Route, PackageCheck } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/utils";
import type { OrderItem } from "@/components/orders/orders-view";

interface PickList {
  id: string;
  order_ids: string[];
  status: string;
  stops: unknown[];
  total_distance_m: number;
  naive_distance_m: number | null;
  algorithm: string;
  created_at: string;
}

interface RouteResult {
  total_distance_m: number;
  naive_distance_m?: number;
  algorithm: string;
  stops?: { bin_code?: string; bin_id: string }[];
}

export default function PickPackPage() {
  const qc = useQueryClient();
  const [whId, setWhId] = useState("");
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [error, setError] = useState("");

  const { data: warehouses = [] } = useQuery<{ id: string; name: string }[]>({ queryKey: ["warehouses"], queryFn: () => api.get("/warehouses") });
  const { data: orders = [] } = useQuery<OrderItem[]>({ queryKey: ["orders", "outbound"], queryFn: () => api.get("/orders", { order_type: "outbound" }) });
  const { data: pickLists = [] } = useQuery<PickList[]>({ queryKey: ["pick-lists"], queryFn: () => api.get("/pick-lists") });

  const wh = whId || warehouses[0]?.id || "";
  const queue = orders.filter((o) => ["allocated", "open", "new", "pending"].includes(o.status));

  const pack = useMutation({
    mutationFn: (id: string) => api.post(`/orders/${id}/pick-pack`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["orders"] }); qc.invalidateQueries({ queryKey: ["pick-lists"] }); },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Pick & Pack failed"),
  });
  const optimize = useMutation({
    mutationFn: () => api.post<RouteResult>("/routing/optimize", { warehouse_id: wh }),
    onSuccess: (r) => { setRoute(r); qc.invalidateQueries({ queryKey: ["pick-lists"] }); },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Optimization failed"),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Picking &amp; Packing</h1>
        <p className="text-sm text-slate-400">Pick queue and OR-Tools aisle-aware route optimization</p>
      </div>
      {error && <div className="rounded-lg bg-red-600/10 p-3 text-sm text-red-400">{error}</div>}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><PackageCheck className="h-4 w-4 text-blue-400" />Pick Queue</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {queue.length === 0 ? <p className="text-sm text-slate-500">No orders waiting to be picked.</p> : queue.map((o) => (
              <div key={o.id} className="flex items-center justify-between rounded-lg bg-slate-800/40 p-3">
                <div>
                  <p className="font-mono text-sm text-cyan-400">{o.order_number}</p>
                  <p className="text-xs text-slate-400">{o.lines.map((l) => `${l.sku} × ${l.quantity}`).join(", ")}</p>
                </div>
                <div className="flex items-center gap-2">
                  <Badge>{o.status}</Badge>
                  <Button size="sm" disabled={pack.isPending} onClick={() => pack.mutate(o.id)}>Pick &amp; Pack</Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2"><Route className="h-4 w-4 text-cyan-400" />Route Optimization</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Select value={wh} onValueChange={setWhId}>
              <SelectTrigger><SelectValue placeholder="Warehouse" /></SelectTrigger>
              <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
            </Select>
            <Button disabled={!wh || optimize.isPending} onClick={() => optimize.mutate()}>
              {optimize.isPending ? "Optimizing..." : "Optimize Picking Route"}
            </Button>
            {route && (
              <div className="rounded-lg bg-slate-900 p-3 text-sm">
                <p className="text-white">Optimized distance: <b>{route.total_distance_m} m</b></p>
                {route.naive_distance_m !== undefined && <p className="text-slate-400">Naive distance: {route.naive_distance_m} m</p>}
                <p className="text-xs text-slate-500">Algorithm: {route.algorithm}</p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle>Pick Lists</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {pickLists.length === 0 ? <p className="text-sm text-slate-500">No pick lists generated yet.</p> : pickLists.map((p) => (
            <div key={p.id} className="flex items-center justify-between rounded-lg bg-slate-800/40 p-3 text-sm">
              <span className="text-slate-300">{p.order_ids.length} order(s) · {p.stops.length} stops</span>
              <span className="text-slate-400">{p.total_distance_m} m ({p.algorithm})</span>
              <span className="text-xs text-slate-500">{formatDate(p.created_at)}</span>
              <Badge variant="outline">{p.status}</Badge>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
