"use client";
import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Brain, AlertTriangle, ShoppingBag, Gauge, DollarSign, TrendingUp, ShieldAlert, CheckCircle2, Sparkles, ArrowRight, RefreshCw } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, ApiError } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils";

interface OverviewData {
  analyzed_at: string;
  data_window: { start: string; end: string; days: number };
  executive_summary: {
    critical_stock_skus: number;
    anomalies_detected: number;
    purchase_recommendations: number;
    warehouse_utilization_pct: number;
    monthly_operating_cost_usd: number;
    demand_forecast_status: string;
  };
  stock_forecast: {
    items: {
      sku: string;
      product_name: string;
      available_stock: number;
      daily_consumption_rate: number;
      weekly_forecast: number;
      monthly_forecast: number;
      estimated_days_to_stockout: number | null;
      estimated_stockout_date: string | null;
      confidence_level: string;
      risk_level: string;
      explanation: string;
    }[];
  };
  demand_forecast: {
    status: string;
    message?: string;
    actual_outbound_orders: number;
    next_week_forecast_orders: number | null;
    next_month_forecast_orders: number | null;
    backtest?: { train_days: number; holdout_days: number; mae_orders_per_day: number; mape_pct: number } | null;
  };
  anomalies: {
    total_movements_scanned: number;
    anomalies: { id: string; type: string; severity: string; sku: string; value: number; reason: string; recorded_at: string }[];
  };
  purchase_recommendations: {
    requires_human_approval: boolean;
    recommendations: {
      sku: string;
      product_name: string;
      priority: string;
      available_stock: number;
      open_inbound_qty: number;
      safety_stock: number;
      recommended_order_qty: number;
      reason: string;
    }[];
  };
  efficiency: {
    overall_utilization_pct: number;
    total_capacity_units: number;
    used_capacity_units: number;
    free_capacity_units: number;
    empty_bins: number;
    total_bins: number;
    top_utilized_racks: { rack_code: string; utilization_pct: number; on_hand: number; capacity: number }[];
    least_utilized_racks: { rack_code: string; utilization_pct: number; on_hand: number; capacity: number }[];
    suggestions: string[];
  };
  cost_optimization: {
    metrics: Record<string, number>;
    assumptions: string[];
  };
  risk_alerts: { severity: string; title: string; detail: string }[];
  recommended_actions: { action: string; sku: string | null; detail: string; requires_approval: boolean }[];
}

interface SlottingPlanData {
  warehouse_id: string | null;
  warehouse_name: string | null;
  has_data: boolean;
  assumptions: { walking_speed_mps: number; labor_rate_usd_hr: number; relocation_minutes_per_move: number };
  summary: {
    recommended_moves: number;
    monthly_distance_saved_m: number;
    monthly_hours_saved: number;
    monthly_savings_usd: number;
    relocation_effort_min: number;
    payback_days: number | null;
  };
  co_order_affinities: { sku_a: string; name_a: string; sku_b: string; name_b: string; co_orders: number }[];
  moves: {
    product_id: string;
    sku: string;
    product_name: string;
    abc_class: string;
    quantity: number;
    from_bin_id: string;
    from_bin_code: string;
    from_distance_m: number;
    to_bin_id: string;
    to_bin_code: string;
    to_distance_m: number;
    distance_saved_m: number;
    estimated_monthly_picks: number;
    monthly_distance_saved_m: number;
    monthly_savings_usd: number;
    reason: string;
  }[];
}

export default function AIIntelligencePage() {
  const qc = useQueryClient();
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);
  const [warehouseId, setWarehouseId] = useState<string>("all");
  const [slotNotice, setSlotNotice] = useState<string>("");
  const { data: warehouses = [] } = useQuery<{ id: string; name: string }[]>({
    queryKey: ["warehouses"],
    queryFn: () => api.get("/warehouses"),
  });

  const { data, isLoading } = useQuery<OverviewData>({
    queryKey: ["ai-intelligence", warehouseId],
    queryFn: () =>
      api.get("/ai-intelligence/overview", warehouseId !== "all" ? { warehouse_id: warehouseId } : undefined),
  });

  const { data: slottingPlan } = useQuery<SlottingPlanData>({
    queryKey: ["ai-slotting-plan", warehouseId],
    queryFn: () =>
      api.get("/ai-intelligence/slotting-plan", warehouseId !== "all" ? { warehouse_id: warehouseId } : undefined),
  });

  const executeSlotting = useMutation({
    mutationFn: (m: SlottingPlanData["moves"][number]) =>
      api.post<{ from_bin_code: string; to_bin_code: string; quantity: number }>("/ai-intelligence/slotting-plan/execute", {
        warehouse_id: slottingPlan?.warehouse_id,
        product_id: m.product_id,
        from_bin_id: m.from_bin_id,
        to_bin_id: m.to_bin_id,
        quantity: m.quantity,
      }),
    onSuccess: (res) => {
      setSlotNotice(
        isTr
          ? `${res.quantity} adet ürün ${res.from_bin_code} → ${res.to_bin_code} rafına taşındı (3D İkiz ve stok defteri güncellendi).`
          : `Relocated ${res.quantity} units ${res.from_bin_code} → ${res.to_bin_code} (3D Twin & ledger updated).`
      );
      qc.invalidateQueries({ queryKey: ["ai-slotting-plan"] });
      qc.invalidateQueries({ queryKey: ["ai-intelligence"] });
      qc.invalidateQueries({ queryKey: ["digital-twin"] });
      qc.invalidateQueries({ queryKey: ["inventory"] });
    },
    onError: (e: unknown) => {
      setSlotNotice(e instanceof ApiError ? e.message : tr("Taşıma başarısız.", "Relocation failed."));
    },
  });

  const levelLabel = (v: string) => {
    if (!isTr) return v;
    const map: Record<string, string> = {
      critical: "kritik",
      warning: "uyarı",
      low: "düşük",
      medium: "orta",
      high: "yüksek",
      normal: "normal",
      healthy: "sağlıklı",
      ready: "hazır",
      insufficient_data: "yetersiz veri",
    };
    return map[v.toLowerCase()] ?? v;
  };

  if (isLoading || !data) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-slate-900">{tr("Yapay Zeka Depo Zekası", "AI Warehouse Intelligence")}</h1>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i}><CardContent className="h-20 animate-pulse bg-slate-100 p-4" /></Card>
          ))}
        </div>
      </div>
    );
  }

  const es = data.executive_summary;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <Brain className="h-6 w-6 text-blue-600" />
            {tr("Yapay Zeka Depo Zekası", "AI Warehouse Intelligence")}
          </h1>
          <p className="text-xs text-slate-500">
            {tr("Veri aralığı:", "Data window:")} {data.data_window.start} → {data.data_window.end} ({data.data_window.days}{tr("g", "d")}) · {tr("Güncellendi:", "Updated")}{" "}
            {formatDate(data.analyzed_at)}
          </p>
        </div>
        <Select value={warehouseId} onValueChange={setWarehouseId}>
          <SelectTrigger className="w-56"><SelectValue placeholder={tr("Tüm depolar", "All warehouses")} /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{tr("Tüm Depolar", "All Warehouses")}</SelectItem>
            {warehouses.map((w) => (
              <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Executive Summary */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
        {[
          { label: tr("Kritik Stok SKU'ları", "Critical Stock SKUs"), val: es.critical_stock_skus, badge: tr("GERÇEK", "ACTUAL"), color: "text-red-600" },
          { label: tr("Anomaliler (30g)", "Anomalies (30d)"), val: es.anomalies_detected, badge: tr("TESPİT", "DETECTED"), color: "text-amber-600" },
          { label: tr("Satın Alma Önerileri", "Purchase Suggestions"), val: es.purchase_recommendations, badge: tr("ÖNERİLEN", "RECOMMENDED"), color: "text-cyan-700" },
          { label: tr("Doluluk", "Utilization"), val: `${es.warehouse_utilization_pct}%`, badge: tr("GERÇEK", "ACTUAL"), color: "text-emerald-600" },
          { label: tr("Tahm. Aylık Maliyet", "Est. Monthly Cost"), val: formatCurrency(es.monthly_operating_cost_usd), badge: tr("TAHMİNİ", "ESTIMATED"), color: "text-purple-600" },
          { label: tr("Talep Modeli", "Demand Model"), val: levelLabel(es.demand_forecast_status), badge: tr("TAHMİN", "FORECAST"), color: "text-blue-600" },
        ].map((c) => (
          <Card key={c.label}>
            <CardContent className="space-y-1 p-4">
              <Badge variant="outline" className="text-[10px]">{c.badge}</Badge>
              <p className={`text-xl font-bold ${c.color}`}>{c.val}</p>
              <p className="text-xs text-slate-500">{c.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Risk Alerts & Recommended Actions */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <ShieldAlert className="h-4 w-4 text-red-600" />
              {tr("Risk Uyarıları", "Risk Alerts")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.risk_alerts.length === 0 ? (
              <p className="text-sm text-slate-500">{tr("Aktif operasyonel risk tespit edilmedi.", "No active operational risks detected.")}</p>
            ) : (
              data.risk_alerts.map((r, i) => (
                <div key={i} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="flex items-center gap-2 font-medium text-slate-900">
                    <Badge variant={r.severity === "critical" ? "destructive" : "warning"}>{levelLabel(r.severity)}</Badge>
                    {r.title}
                  </div>
                  <p className="mt-1 text-slate-600">{r.detail}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <CheckCircle2 className="h-4 w-4 text-blue-600" />
              {tr("Önerilen Aksiyonlar (Onay Gerekli)", "Recommended Actions (Approval Required)")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.recommended_actions.length === 0 ? (
              <p className="text-sm text-slate-500">{tr("Bekleyen aksiyon önerisi yok.", "No pending action recommendations.")}</p>
            ) : (
              data.recommended_actions.map((a, i) => (
                <div key={i} className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-medium text-blue-700">{a.sku || a.action}</span>
                    <Badge variant="outline">{tr("İNSAN ONAYI GEREKLİ", "HUMAN APPROVAL REQUIRED")}</Badge>
                  </div>
                  <p className="mt-1 text-slate-600">{a.detail}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Detailed Tabs */}
      <Tabs defaultValue="slotting">
        <TabsList className="flex-wrap">
          <TabsTrigger value="slotting"><Sparkles className="mr-1.5 h-4 w-4 text-blue-600" />{tr("Pro: Dinamik Slotting", "Pro: Dynamic Slotting")}</TabsTrigger>
          <TabsTrigger value="stock"><TrendingUp className="mr-1.5 h-4 w-4" />{tr("Stok Tahmini", "Stock Forecast")}</TabsTrigger>
          <TabsTrigger value="demand">{tr("Talep ve Geriye Dönük Test", "Demand & Backtest")}</TabsTrigger>
          <TabsTrigger value="anomalies"><AlertTriangle className="mr-1.5 h-4 w-4" />{tr("Anomaliler", "Anomalies")}</TabsTrigger>
          <TabsTrigger value="purchase"><ShoppingBag className="mr-1.5 h-4 w-4" />{tr("Satın Alma Önerileri", "Purchase Suggestions")}</TabsTrigger>
          <TabsTrigger value="efficiency"><Gauge className="mr-1.5 h-4 w-4" />{tr("Verimlilik", "Efficiency")}</TabsTrigger>
          <TabsTrigger value="cost"><DollarSign className="mr-1.5 h-4 w-4" />{tr("Maliyet Optimizasyonu", "Cost Optimization")}</TabsTrigger>
        </TabsList>

        <TabsContent value="slotting">
          <div className="space-y-4">
            {slotNotice && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-800">
                {slotNotice}
              </div>
            )}
            <div className="grid gap-3 md:grid-cols-4">
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-slate-500">{tr("Önerilen Raf Taşıması", "Recommended Moves")}</p>
                  <p className="mt-1 text-2xl font-bold text-slate-900">{slottingPlan?.summary.recommended_moves ?? 0}</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-slate-500">{tr("Aylık Mesafe Tasarrufu", "Monthly Distance Saved")}</p>
                  <p className="mt-1 text-2xl font-bold text-blue-600">{formatNumber(slottingPlan?.summary.monthly_distance_saved_m ?? 0)} m</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-slate-500">{tr("Aylık İşgücü Tasarrufu", "Monthly Labor Saved")}</p>
                  <p className="mt-1 text-2xl font-bold text-emerald-600">{slottingPlan?.summary.monthly_hours_saved ?? 0} {tr("saat", "hrs")}</p>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <p className="text-xs text-slate-500">{tr("Tahmini Aylık Kazanç", "Est. Monthly Savings")}</p>
                  <p className="mt-1 text-2xl font-bold text-emerald-700">{formatCurrency(slottingPlan?.summary.monthly_savings_usd ?? 0)}</p>
                  {slottingPlan?.summary.payback_days != null && (
                    <p className="text-[11px] text-slate-500">
                      {tr(`Geri ödeme: ~${slottingPlan.summary.payback_days} gün`, `Payback: ~${slottingPlan.summary.payback_days} days`)}
                    </p>
                  )}
                </CardContent>
              </Card>
            </div>

            {slottingPlan && slottingPlan.co_order_affinities.length > 0 && (
              <Card>
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm text-slate-900">
                    {tr("Birlikte Sipariş Edilen Ürünler (Sepet Birlikteliği)", "Co-Ordered SKU Affinities (Market-Basket)")}
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-wrap gap-2">
                  {slottingPlan.co_order_affinities.map((p, idx) => (
                    <div key={idx} className="rounded-lg border border-blue-200 bg-blue-50/70 px-3 py-1.5 text-xs text-slate-800">
                      <span className="font-mono font-semibold text-blue-700">{p.sku_a}</span> +{" "}
                      <span className="font-mono font-semibold text-blue-700">{p.sku_b}</span>{" "}
                      <Badge variant="outline" className="ml-1">{p.co_orders} {tr("ortak sipariş", "co-orders")}</Badge>
                    </div>
                  ))}
                </CardContent>
              </Card>
            )}

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="flex items-center justify-between text-sm text-slate-900">
                  <span>{tr("Risksiz Yeniden Yerleştirme Planı (İnsan Onaylı)", "Risk-Free Reslotting Plan (Human-in-the-Loop)")}</span>
                  {slottingPlan?.warehouse_name && <Badge variant="outline">{slottingPlan.warehouse_name}</Badge>}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>SKU</TableHead>
                      <TableHead>ABC</TableHead>
                      <TableHead>{tr("Mevcut → Hedef Raf", "From → To Bin")}</TableHead>
                      <TableHead>{tr("Adet", "Qty")}</TableHead>
                      <TableHead>{tr("Mesafe Kazancı", "Distance Saved")}</TableHead>
                      <TableHead>{tr("Aylık ROI", "Monthly ROI")}</TableHead>
                      <TableHead className="text-right">{tr("İşlem", "Action")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {!slottingPlan || slottingPlan.moves.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={7} className="py-6 text-center text-xs text-slate-500">
                          {tr(
                            "Şu anda yüksek kazançlı raf taşıma fırsatı bulunmuyor (tüm aktif ürünler sevkiyata yakın konumda).",
                            "No high-impact reslotting moves pending (all active stock is already near staging)."
                          )}
                        </TableCell>
                      </TableRow>
                    ) : (
                      slottingPlan.moves.map((m) => (
                        <TableRow key={`${m.product_id}-${m.from_bin_id}`}>
                          <TableCell>
                            <div className="font-mono text-xs font-semibold text-blue-700">{m.sku}</div>
                            <div className="text-[11px] text-slate-500">{m.product_name}</div>
                          </TableCell>
                          <TableCell>
                            <Badge variant={m.abc_class === "A" ? "success" : "outline"}>{m.abc_class}</Badge>
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            <span>{m.from_bin_code}</span>
                            <ArrowRight className="mx-1 inline h-3 w-3 text-slate-400" />
                            <span className="font-semibold text-emerald-700">{m.to_bin_code}</span>
                          </TableCell>
                          <TableCell className="text-xs">{formatNumber(m.quantity)}</TableCell>
                          <TableCell className="text-xs font-medium text-blue-700">-{m.distance_saved_m} m / {tr("toplama", "pick")}</TableCell>
                          <TableCell className="text-xs font-semibold text-emerald-700">{formatCurrency(m.monthly_savings_usd)}/mo</TableCell>
                          <TableCell className="text-right">
                            <Button
                              size="sm"
                              className="h-7 bg-emerald-600 text-xs hover:bg-emerald-700"
                              disabled={executeSlotting.isPending}
                              onClick={() => executeSlotting.mutate(m)}
                            >
                              {executeSlotting.isPending ? <RefreshCw className="mr-1 h-3 w-3 animate-spin" /> : <CheckCircle2 className="mr-1 h-3 w-3" />}
                              {tr("Onayla & 3D'de Taşı", "Approve & Move")}
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="stock">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>SKU</TableHead>
                    <TableHead>{tr("Kullanılabilir", "Available")}</TableHead>
                    <TableHead>{tr("Günlük Hız", "Daily Rate")}</TableHead>
                    <TableHead>{tr("30g Tahmin", "30d Forecast")}</TableHead>
                    <TableHead>{tr("Kalan Gün", "Days Left")}</TableHead>
                    <TableHead>{tr("Güven", "Confidence")}</TableHead>
                    <TableHead>{tr("Risk", "Risk")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.stock_forecast.items.map((it) => (
                    <TableRow key={it.sku}>
                      <TableCell>
                        <span className="font-mono font-medium text-blue-700">{it.sku}</span>
                        <div className="text-xs text-slate-500">{it.product_name}</div>
                      </TableCell>
                      <TableCell>{formatNumber(it.available_stock)}</TableCell>
                      <TableCell>{it.daily_consumption_rate}/{tr("gün", "day")}</TableCell>
                      <TableCell>{it.monthly_forecast}</TableCell>
                      <TableCell>{it.estimated_days_to_stockout !== null ? `${it.estimated_days_to_stockout}${tr("g", "d")}` : "—"}</TableCell>
                      <TableCell><Badge variant="outline">{levelLabel(it.confidence_level)}</Badge></TableCell>
                      <TableCell><Badge variant={it.risk_level === "critical" ? "destructive" : it.risk_level === "warning" ? "warning" : "success"}>{levelLabel(it.risk_level)}</Badge></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="demand">
          <Card>
            <CardContent className="space-y-3 p-6 text-sm text-slate-700">
              <div className="flex items-center gap-2">
                <Badge variant={data.demand_forecast.status === "ready" ? "success" : "warning"}>{levelLabel(data.demand_forecast.status)}</Badge>
                <span className="text-slate-600">{tr("Gerçekleşen giden siparişler (60g):", "Actual outbound orders (60d):")} <b className="text-slate-900">{data.demand_forecast.actual_outbound_orders}</b></span>
              </div>
              {data.demand_forecast.message && <p className="text-amber-700">{data.demand_forecast.message}</p>}
              {data.demand_forecast.backtest && (
                <div className="grid gap-3 md:grid-cols-4">
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">{tr("Gelecek Hafta Tahmini:", "Next Week Forecast:")} <b className="text-slate-900">{data.demand_forecast.next_week_forecast_orders}</b></div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">{tr("Gelecek Ay Tahmini:", "Next Month Forecast:")} <b className="text-slate-900">{data.demand_forecast.next_month_forecast_orders}</b></div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">{tr("Geriye Dönük MAE:", "Backtest MAE:")} <b className="text-slate-900">{data.demand_forecast.backtest.mae_orders_per_day}</b></div>
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">{tr("Geriye Dönük MAPE:", "Backtest MAPE:")} <b className="text-slate-900">{data.demand_forecast.backtest.mape_pct}%</b></div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="anomalies">
          <Card>
            <CardContent className="space-y-2 p-4">
              <p className="text-xs text-slate-500">{tr("Taranan hareket:", "Movements scanned:")} {data.anomalies.total_movements_scanned}</p>
              {data.anomalies.anomalies.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">{tr("Son 30 günde istatistiksel anomali tespit edilmedi.", "No statistical anomalies detected in the last 30 days.")}</p>
              ) : (
                data.anomalies.anomalies.map((a) => (
                  <div key={a.id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
                    <div><span className="font-mono font-medium text-blue-700">{a.sku}</span> — {a.reason}</div>
                    <Badge variant={a.severity === "critical" ? "destructive" : "warning"}>{levelLabel(a.severity)}</Badge>
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="purchase">
          <Card>
            <CardContent className="p-0">
              {data.purchase_recommendations.recommendations.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500">{tr("Tüm SKU'lar emniyet stoğu hedeflerinin üzerinde.", "All SKUs are above safety stock targets.")}</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>SKU</TableHead>
                      <TableHead>{tr("Öncelik", "Priority")}</TableHead>
                      <TableHead>{tr("Mevcut / Açık Giriş", "Available / Open Inbound")}</TableHead>
                      <TableHead>{tr("Önerilen Miktar", "Recommended Qty")}</TableHead>
                      <TableHead>{tr("Gerekçe", "Reason")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.purchase_recommendations.recommendations.map((r) => (
                      <TableRow key={r.sku}>
                        <TableCell className="font-mono font-medium text-blue-700">{r.sku}</TableCell>
                        <TableCell><Badge variant={r.priority === "critical" ? "destructive" : "warning"}>{levelLabel(r.priority)}</Badge></TableCell>
                        <TableCell>{r.available_stock} / +{r.open_inbound_qty}</TableCell>
                        <TableCell className="font-bold text-slate-900">{r.recommended_order_qty}</TableCell>
                        <TableCell className="text-xs text-slate-600">{r.reason}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="efficiency">
          <Card>
            <CardContent className="space-y-4 p-6 text-sm text-slate-700">
              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">{tr("Kullanılan / Toplam Kapasite:", "Used / Total Capacity:")} <b className="text-slate-900">{formatNumber(data.efficiency.used_capacity_units)} / {formatNumber(data.efficiency.total_capacity_units)}</b></div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">{tr("Boş Gözler:", "Empty Bins:")} <b className="text-slate-900">{data.efficiency.empty_bins} / {data.efficiency.total_bins}</b></div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">{tr("Doluluk:", "Utilization:")} <b className="text-slate-900">{data.efficiency.overall_utilization_pct}%</b></div>
              </div>
              {data.efficiency.suggestions.map((s, i) => (
                <p key={i} className="rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800">{s}</p>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="cost">
          <Card>
            <CardContent className="space-y-4 p-6 text-sm text-slate-700">
              <div className="grid gap-3 md:grid-cols-4">
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">{tr("Aylık Alan:", "Monthly Space:")} <b className="text-slate-900">{formatCurrency(data.cost_optimization.metrics.monthly_space_cost_usd)}</b></div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">{tr("Aylık Bulundurma:", "Monthly Holding:")} <b className="text-slate-900">{formatCurrency(data.cost_optimization.metrics.monthly_holding_cost_usd)}</b></div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">{tr("Aylık İşçilik:", "Monthly Labor:")} <b className="text-slate-900">{formatCurrency(data.cost_optimization.metrics.monthly_labor_cost_usd)}</b></div>
                <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">{tr("Sipariş Başına Maliyet:", "Cost / Order:")} <b className="text-slate-900">{formatCurrency(data.cost_optimization.metrics.cost_per_order_usd)}</b></div>
              </div>
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                <p className="font-semibold">{tr("Model Varsayımları:", "Model Assumptions:")}</p>
                <ul className="mt-1 list-disc pl-4">
                  {data.cost_optimization.assumptions.map((a, i) => <li key={i}>{a}</li>)}
                </ul>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
