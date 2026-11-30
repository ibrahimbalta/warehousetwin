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
import { useT } from "@/lib/i18n";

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
  ["total_capacity_units", "sim.m.cap", "capacity_delta_units"],
  ["storage_utilization_pct", "sim.m.util", "utilization_delta_pct"],
  ["estimated_picking_distance_m", "sim.m.dist", "picking_distance_delta_m"],
  ["estimated_handling_time_min", "sim.m.time", "handling_time_delta_min"],
  ["congestion_risk_score", "sim.m.cong", "congestion_delta"],
];

function ScenarioCard({ s }: { s: Scenario }) {
  const t = useT();
  const timeDeltaMin = s.deltas.handling_time_delta_min ?? 0;
  // Assume ~220 operational shifts/waves per month at $24/hr blended labor rate
  const monthlyHoursSaved = Math.round((-timeDeltaMin * 220) / 60 * 10) / 10;
  const monthlyCostImpactUsd = Math.round(monthlyHoursSaved * 24);
  const isPositiveSavings = monthlyHoursSaved >= 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between text-base">
          {s.name}
          <Badge variant="warning">{t("sim.badge")}</Badge>
        </CardTitle>
        {s.created_at && <p className="text-xs text-slate-500">{formatDate(s.created_at)}</p>}
      </CardHeader>
      <CardContent className="space-y-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-slate-400">
              <th>{t("sim.col.metric")}</th>
              <th>{t("sim.col.baseline")}</th>
              <th>{t("sim.col.simulated")}</th>
              <th>Δ</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([k, labelKey, d]) => {
              const delta = d ? s.deltas[d] : undefined;
              return (
                <tr key={k} className="border-t border-slate-800">
                  <td className="py-2 text-slate-300">{t(labelKey)}</td>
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

        {/* Estimated Time & Cost ROI Impact */}
        <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-800 bg-slate-900/70 p-3 text-xs">
          <div>
            <span className="text-slate-400">Est. Time Impact / mo</span>
            <p className={`mt-0.5 font-mono text-sm font-bold ${isPositiveSavings ? "text-emerald-400" : "text-amber-400"}`}>
              {isPositiveSavings ? `+${monthlyHoursSaved} hrs saved` : `${Math.abs(monthlyHoursSaved)} hrs added`}
            </p>
          </div>
          <div>
            <span className="text-slate-400">Est. Labor Cost Impact / mo</span>
            <p className={`mt-0.5 font-mono text-sm font-bold ${isPositiveSavings ? "text-emerald-400" : "text-amber-400"}`}>
              {isPositiveSavings ? `$${monthlyCostImpactUsd.toLocaleString()} saved` : `+$${Math.abs(monthlyCostImpactUsd).toLocaleString()} cost`}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export default function SimulationPage() {
  const qc = useQueryClient();
  const t = useT();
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
        <h1 className="text-2xl font-bold text-white">{t("sim.title")}</h1>
        <p className="text-sm text-slate-400">{t("sim.subtitle")}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <FlaskConical className="h-4 w-4 text-purple-400" />
            {t("sim.newScenario")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form className="grid gap-3 md:grid-cols-3" onSubmit={(e) => { e.preventDefault(); run.mutate(); }}>
            <Select value={form.warehouse_id || warehouses[0]?.id || ""} onValueChange={(v) => setForm({ ...form, warehouse_id: v })}>
              <SelectTrigger><SelectValue placeholder={t("sim.warehouse")} /></SelectTrigger>
              <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
            </Select>
            <Input placeholder={t("sim.scenarioName")} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} />
            <Select value={form.storage_strategy} onValueChange={(v) => setForm({ ...form, storage_strategy: v })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="current">{t("sim.strategy.current")}</SelectItem>
                <SelectItem value="abc_velocity">{t("sim.strategy.abc")}</SelectItem>
                <SelectItem value="zone_balanced">{t("sim.strategy.balanced")}</SelectItem>
              </SelectContent>
            </Select>
            <div>
              <label className="text-xs text-slate-400">{t("sim.addedRacks")}</label>
              <Input type="number" min="0" max="50" value={form.added_racks} onChange={(e) => setForm({ ...form, added_racks: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-400">{t("sim.aisleWidth")}</label>
              <Input type="number" step="0.1" min="1.8" max="8" value={form.aisle_width_m} onChange={(e) => setForm({ ...form, aisle_width_m: e.target.value })} />
            </div>
            <div>
              <label className="text-xs text-slate-400">{t("sim.orderMult")}</label>
              <Input type="number" step="0.1" min="0.2" max="5" value={form.order_volume_multiplier} onChange={(e) => setForm({ ...form, order_volume_multiplier: e.target.value })} />
            </div>
            <Button type="submit" disabled={run.isPending || warehouses.length === 0}>
              {run.isPending ? t("sim.running") : t("sim.run")}
            </Button>
          </form>
          {error && <p className="mt-3 text-sm text-red-400">{error}</p>}
        </CardContent>
      </Card>

      <div className="grid gap-4 xl:grid-cols-2">
        {scenarios.length === 0 ? <p className="text-sm text-slate-500">{t("sim.empty")}</p> : scenarios.map((s) => <ScenarioCard key={s.id} s={s} />)}
      </div>
    </div>
  );
}
