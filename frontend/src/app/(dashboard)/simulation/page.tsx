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
import { useLocaleStore, useT } from "@/lib/i18n";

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

function ScenarioCard({ s }: { s: Scenario }) {
  const t = useT();
  const isTr = useLocaleStore((st) => st.locale) === "tr";
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);

  const rows: { key: string; label: string; deltaKey: string; higherIsBetter?: boolean }[] = [
    { key: "total_capacity_units", label: t("sim.m.cap"), deltaKey: "capacity_delta_units", higherIsBetter: true },
    { key: "storage_utilization_pct", label: t("sim.m.util"), deltaKey: "utilization_delta_pct" },
    { key: "estimated_picking_distance_m", label: t("sim.m.dist"), deltaKey: "picking_distance_delta_m" },
    { key: "estimated_handling_time_min", label: t("sim.m.time"), deltaKey: "handling_time_delta_min" },
    { key: "congestion_risk_score", label: t("sim.m.cong"), deltaKey: "congestion_delta" },
    { key: "throughput_orders_per_hr", label: tr("Saatlik Verim (sipariş/saat)", "Throughput (orders/hr)"), deltaKey: "throughput_delta_orders_hr", higherIsBetter: true },
    { key: "labor_utilization_pct", label: tr("İşgücü Kullanımı (%)", "Labor Utilization (%)"), deltaKey: "labor_utilization_delta_pct" },
    { key: "monthly_labor_cost_usd", label: tr("Aylık İşçilik Maliyeti ($)", "Monthly Labor Cost ($)"), deltaKey: "labor_cost_delta_usd" },
  ];

  const timeDeltaMin = s.deltas.handling_time_delta_min ?? 0;
  const monthlyHoursSaved = Math.round(((-timeDeltaMin * 220) / 60) * 10) / 10;
  const monthlyCostImpactUsd = Math.round(monthlyHoursSaved * 24);
  const isPositiveSavings = monthlyHoursSaved >= 0;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center justify-between text-base text-slate-900">
          <span>{s.name}</span>
          <Badge variant="warning">{t("sim.badge")}</Badge>
        </CardTitle>
        {s.created_at && <p className="text-xs text-slate-500">{formatDate(s.created_at)}</p>}
      </CardHeader>
      <CardContent className="space-y-4">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase text-slate-500">
              <th className="pb-2">{t("sim.col.metric")}</th>
              <th className="pb-2">{t("sim.col.baseline")}</th>
              <th className="pb-2">{t("sim.col.simulated")}</th>
              <th className="pb-2">Δ</th>
            </tr>
          </thead>
          <tbody>
            {rows
              .filter((r) => s.baseline_metrics[r.key] !== undefined)
              .map((r) => {
                const delta = s.deltas[r.deltaKey];
                const isGood =
                  delta === undefined || delta === 0
                    ? null
                    : r.higherIsBetter
                      ? delta > 0
                      : delta < 0;
                return (
                  <tr key={r.key} className="border-t border-slate-200 text-slate-700">
                    <td className="py-2 font-medium text-slate-800">{r.label}</td>
                    <td className="font-mono text-xs">{s.baseline_metrics[r.key]}</td>
                    <td className="font-mono text-xs font-semibold text-slate-900">{s.simulated_metrics[r.key]}</td>
                    <td
                      className={`font-mono text-xs font-semibold ${
                        isGood === null ? "text-slate-500" : isGood ? "text-emerald-600" : "text-amber-600"
                      }`}
                    >
                      {delta !== undefined ? (delta > 0 ? `+${delta}` : delta) : "—"}
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>

        {/* Estimated Time & Cost ROI Impact */}
        <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
          <div>
            <span className="text-slate-500">{tr("Tahmini Aylık Zaman Etkisi", "Est. Time Impact / mo")}</span>
            <p className={`mt-0.5 font-mono text-sm font-bold ${isPositiveSavings ? "text-emerald-700" : "text-amber-700"}`}>
              {isPositiveSavings
                ? tr(`+${monthlyHoursSaved} saat tasarruf`, `+${monthlyHoursSaved} hrs saved`)
                : tr(`${Math.abs(monthlyHoursSaved)} saat ek yük`, `${Math.abs(monthlyHoursSaved)} hrs added`)}
            </p>
          </div>
          <div>
            <span className="text-slate-500">{tr("Tahmini Aylık Maliyet Etkisi", "Est. Labor Cost Impact / mo")}</span>
            <p className={`mt-0.5 font-mono text-sm font-bold ${isPositiveSavings ? "text-emerald-700" : "text-amber-700"}`}>
              {isPositiveSavings
                ? tr(`$${monthlyCostImpactUsd.toLocaleString()} tasarruf`, `$${monthlyCostImpactUsd.toLocaleString()} saved`)
                : tr(`+$${Math.abs(monthlyCostImpactUsd).toLocaleString()} maliyet`, `+$${Math.abs(monthlyCostImpactUsd).toLocaleString()} cost`)}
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
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);

  const [error, setError] = useState("");
  const [form, setForm] = useState({
    warehouse_id: "",
    name: "",
    added_racks: "0",
    aisle_width_m: "",
    order_volume_multiplier: "1",
    storage_strategy: "current",
    picker_count: "4",
    forklift_count: "2",
    expansion_pct: "0",
  });

  const { data: warehouses = [] } = useQuery<{ id: string; name: string }[]>({
    queryKey: ["warehouses"],
    queryFn: () => api.get("/warehouses"),
  });
  const { data: scenarios = [] } = useQuery<Scenario[]>({
    queryKey: ["simulations"],
    queryFn: () => api.get("/simulations"),
  });

  const run = useMutation({
    mutationFn: () =>
      api.post("/simulations", {
        warehouse_id: form.warehouse_id || warehouses[0]?.id,
        name: form.name,
        added_racks: Number(form.added_racks),
        aisle_width_m: form.aisle_width_m ? Number(form.aisle_width_m) : null,
        order_volume_multiplier: Number(form.order_volume_multiplier),
        storage_strategy: form.storage_strategy,
        picker_count: Number(form.picker_count) || 4,
        forklift_count: Number(form.forklift_count) || 2,
        expansion_pct: Number(form.expansion_pct) || 0,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["simulations"] });
      setError("");
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : tr("Simülasyon başarısız", "Simulation failed")),
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">{t("sim.title")}</h1>
        <p className="text-sm text-slate-500">{t("sim.subtitle")}</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base text-slate-900">
            <FlaskConical className="h-4 w-4 text-blue-600" />
            {t("sim.newScenario")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="grid gap-3 md:grid-cols-3"
            onSubmit={(e) => {
              e.preventDefault();
              run.mutate();
            }}
          >
            <Select value={form.warehouse_id || warehouses[0]?.id || ""} onValueChange={(v) => setForm({ ...form, warehouse_id: v })}>
              <SelectTrigger>
                <SelectValue placeholder={t("sim.warehouse")} />
              </SelectTrigger>
              <SelectContent>
                {warehouses.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Input
              placeholder={t("sim.scenarioName")}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
              minLength={2}
            />
            <Select value={form.storage_strategy} onValueChange={(v) => setForm({ ...form, storage_strategy: v })}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="current">{t("sim.strategy.current")}</SelectItem>
                <SelectItem value="abc_velocity">{t("sim.strategy.abc")}</SelectItem>
                <SelectItem value="zone_balanced">{t("sim.strategy.balanced")}</SelectItem>
              </SelectContent>
            </Select>

            <div>
              <label className="text-xs font-medium text-slate-600">{t("sim.addedRacks")}</label>
              <Input type="number" min="0" max="50" value={form.added_racks} onChange={(e) => setForm({ ...form, added_racks: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">{t("sim.aisleWidth")}</label>
              <Input type="number" step="0.1" min="1.8" max="8" value={form.aisle_width_m} onChange={(e) => setForm({ ...form, aisle_width_m: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">{t("sim.orderMult")}</label>
              <Input type="number" step="0.1" min="0.2" max="5" value={form.order_volume_multiplier} onChange={(e) => setForm({ ...form, order_volume_multiplier: e.target.value })} />
            </div>

            <div>
              <label className="text-xs font-medium text-slate-600">{tr("Toplayıcı Personel (İşgücü)", "Workforce (Pickers)")}</label>
              <Input type="number" min="1" max="100" value={form.picker_count} onChange={(e) => setForm({ ...form, picker_count: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">{tr("Forklift / Araç Sayısı", "Forklift Count")}</label>
              <Input type="number" min="0" max="50" value={form.forklift_count} onChange={(e) => setForm({ ...form, forklift_count: e.target.value })} />
            </div>
            <div>
              <label className="text-xs font-medium text-slate-600">{tr("Depo Alan Genişletme (%)", "Warehouse Expansion (%)")}</label>
              <Input type="number" min="0" max="200" step="5" value={form.expansion_pct} onChange={(e) => setForm({ ...form, expansion_pct: e.target.value })} />
            </div>

            <div className="md:col-span-3">
              {error && <p className="mb-2 text-xs text-red-600">{error}</p>}
              <Button type="submit" disabled={run.isPending}>
                {t("sim.run")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {scenarios.map((s) => (
          <ScenarioCard key={s.id} s={s} />
        ))}
      </div>
    </div>
  );
}
