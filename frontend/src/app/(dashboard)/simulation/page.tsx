"use client";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { FlaskConical } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/utils";

type Metrics = Record<string, number>;
interface Scenario {
  id: string;
  name: string;
  baseline_metrics: Metrics;
  simulated_metrics: Metrics;
  deltas: Metrics;
  created_at?: string;
  label?: string;
}

const ROWS: [string, string, string?][] = [
  ["total_capacity_units", "Total capacity (units)", "capacity_delta_units"],
  ["storage_utilization_pct", "Storage utilization (%)", "utilization_delta_pct"],
  ["estimated_picking_distance_m", "Picking distance (m)", "picking_distance_delta_m"],
  ["estimated_handling_time_min", "Handling time (min)", "handling_time_delta_min"],
  ["congestion_risk_score", "Congestion risk", "congestion_delta"],
];

function ScenarioCard({ s }: { s: Scenario }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between text-base">
          {s.name}
          <Badge variant="warning">SIMULATED — NOT LIVE DATA</Badge>
        </CardTitle>
        {s.created_at && <p className="text-xs text-slate-500">{formatDate(s.created_at)}</p>}
      </CardHeader>
      <CardContent>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-slate-400"><th>Metric</th><th>Baseline</th><th>Simulated</th><th>Δ</th></tr></thead>
          <tbody>
            {ROWS.map(([k, label, d]) => {
              const delta = d ? s.deltas[d] : undefined;
              return (
                <tr key={k} className="border-t border-slate-800">
                  <td className="py-2 text-slate-300">{label}</td>
                  <td>{s.baseline_metrics[k]}</td>
                  <td>{s.simulated_metrics[k]}</td>
                  <td className={delta === undefined ? "" : delta > 0 ? "text-amber-400" : "text-emerald-400"}>
                    {delta !== undefined ? (delta > 0 ? `+${delta}` : delta) : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </CardContent>
    </Card>
  );
}

export default function SimulationPage() {
  const qc = useQueryClient();
  const [error, setError] = useState("");
  const [form, setForm] = useState({ warehouse_id: "", name: "", added_racks: "0", aisle_width_m: "", order_volume_multiplier: "1", storage_strategy: "current" });

  const { data: warehouses = [] } = useQuery<{ id: string; name: string }[]>({ queryKey: ["warehouses"], queryFn: () => api.get("/warehouses") });
  const { data: scenarios = [] } = useQuery<Scenario[]>({ queryKey: ["simulations"], queryFn: () => api.get("/simulations") });

  const run = useMutation({
    mutationFn: () =>
      api.post("/simulations", {
        warehouse_id: form.warehouse_id || warehouses[0]?.id,
        name: form.name,
        added_racks: Number(form.added_racks),
        aisle_width_m: form.aisle_width_m ? Number(form.aisle_width_m) : null,
        order_volume_multiplier: Number(form.order_volume_multiplier),
        storage_strategy: form.storage_strategy,
      }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["simulations"] }); setError(""); },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Simulation failed"),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Simulation Engine</h1>
        <p className="text-sm text-slate-400">What-if scenarios compared against live baseline metrics. Results never alter operational data.</p>
      </div>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><FlaskConical className="h-4 w-4 text-purple-400" />New Scenario</CardTitle></CardHeader>
        <CardContent>
          <form className="grid gap-3 md:grid-cols-3" onSubmit={(e) => { e.preventDefault(); run.mutate(); }}>
            <Select value={form.warehouse_id || warehouses[0]?.id || ""} onValueChange={(v) => setForm({ ...form, warehouse_id: v })}>
              <SelectTrigger><SelectValue placeholder="Warehouse" /></SelectTrigger>
              <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
            </Select>
            <Input placeholder="Scenario name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} />
            <Select value={form.storage_strategy} onValueChange={(v) => setForm({ ...form, storage_strategy: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="current">Current strategy</SelectItem>
                <SelectItem value="abc_velocity">ABC velocity</SelectItem>
                <SelectItem value="zone_balanced">Zone balanced</SelectItem>
              </SelectContent>
            </Select>
            <div><label className="text-xs text-slate-400">Added racks (0–50)</label><Input type="number" min="0" max="50" value={form.added_racks} onChange={(e) => setForm({ ...form, added_racks: e.target.value })} /></div>
            <div><label className="text-xs text-slate-400">Aisle width m (1.8–8, optional)</label><Input type="number" step="0.1" min="1.8" max="8" value={form.aisle_width_m} onChange={(e) => setForm({ ...form, aisle_width_m: e.target.value })} /></div>
            <div><label className="text-xs text-slate-400">Order volume × (0.2–5)</label><Input type="number" step="0.1" min="0.2" max="5" value={form.order_volume_multiplier} onChange={(e) => setForm({ ...form, order_volume_multiplier: e.target.value })} /></div>
            <Button type="submit" disabled={run.isPending || warehouses.length === 0}>{run.isPending ? "Running..." : "Run Simulation"}</Button>
          </form>
          {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        {scenarios.length === 0 ? <p className="text-sm text-slate-500">No scenarios yet.</p> : scenarios.map((s) => <ScenarioCard key={s.id} s={s} />)}
      </div>
    </div>
  );
}
