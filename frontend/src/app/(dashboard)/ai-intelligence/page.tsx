"use client";
import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Brain, AlertTriangle, ShoppingBag, Gauge, DollarSign, TrendingUp, ShieldAlert, CheckCircle2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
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

export default function AIIntelligencePage() {
  const [warehouseId, setWarehouseId] = useState<string>("all");
  const { data: warehouses = [] } = useQuery<{ id: string; name: string }[]>({
    queryKey: ["warehouses"],
    queryFn: () => api.get("/warehouses"),
  });

  const { data, isLoading } = useQuery<OverviewData>({
    queryKey: ["ai-intelligence", warehouseId],
    queryFn: () =>
      api.get("/ai-intelligence/overview", warehouseId !== "all" ? { warehouse_id: warehouseId } : undefined),
  });

  if (isLoading || !data) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-white">AI Warehouse Intelligence</h1>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <Card key={i}><CardContent className="h-20 animate-pulse bg-slate-800/50 p-4" /></Card>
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
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
            <Brain className="h-6 w-6 text-cyan-400" />
            AI Warehouse Intelligence
          </h1>
          <p className="text-xs text-slate-400">
            Data window: {data.data_window.start} → {data.data_window.end} ({data.data_window.days}d) · Updated{" "}
            {formatDate(data.analyzed_at)}
          </p>
        </div>
        <Select value={warehouseId} onValueChange={setWarehouseId}>
          <SelectTrigger className="w-56"><SelectValue placeholder="All warehouses" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Warehouses</SelectItem>
            {warehouses.map((w) => (
              <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Executive Summary */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "Critical Stock SKUs", val: es.critical_stock_skus, badge: "ACTUAL", color: "text-red-400" },
          { label: "Anomalies (30d)", val: es.anomalies_detected, badge: "DETECTED", color: "text-amber-400" },
          { label: "Purchase Suggestions", val: es.purchase_recommendations, badge: "RECOMMENDED", color: "text-cyan-400" },
          { label: "Utilization", val: `${es.warehouse_utilization_pct}%`, badge: "ACTUAL", color: "text-emerald-400" },
          { label: "Est. Monthly Cost", val: formatCurrency(es.monthly_operating_cost_usd), badge: "ESTIMATED", color: "text-purple-400" },
          { label: "Demand Model", val: es.demand_forecast_status, badge: "FORECAST", color: "text-blue-400" },
        ].map((c) => (
          <Card key={c.label}>
            <CardContent className="space-y-1 p-4">
              <Badge variant="outline" className="text-[10px]">{c.badge}</Badge>
              <p className={`text-xl font-bold ${c.color}`}>{c.val}</p>
              <p className="text-xs text-slate-400">{c.label}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Risk Alerts & Recommended Actions */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><ShieldAlert className="h-4 w-4 text-red-400" />Risk Alerts</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.risk_alerts.length === 0 ? (
              <p className="text-sm text-slate-500">No active operational risks detected.</p>
            ) : (
              data.risk_alerts.map((r, i) => (
                <div key={i} className="rounded-lg bg-slate-800/40 p-3 text-xs">
                  <div className="flex items-center gap-2 font-medium text-white">
                    <Badge variant={r.severity === "critical" ? "destructive" : "warning"}>{r.severity}</Badge>
                    {r.title}
                  </div>
                  <p className="mt-1 text-slate-400">{r.detail}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><CheckCircle2 className="h-4 w-4 text-cyan-400" />Recommended Actions (Approval Required)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.recommended_actions.length === 0 ? (
              <p className="text-sm text-slate-500">No pending action recommendations.</p>
            ) : (
              data.recommended_actions.map((a, i) => (
                <div key={i} className="rounded-lg bg-slate-800/40 p-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-cyan-400">{a.sku || a.action}</span>
                    <Badge variant="outline">HUMAN APPROVAL REQUIRED</Badge>
                  </div>
                  <p className="mt-1 text-slate-300">{a.detail}</p>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </div>

      {/* Detailed Tabs */}
      <Tabs defaultValue="stock">
        <TabsList className="flex-wrap">
          <TabsTrigger value="stock"><TrendingUp className="mr-1.5 h-4 w-4" />Stock Forecast</TabsTrigger>
          <TabsTrigger value="demand">Demand &amp; Backtest</TabsTrigger>
          <TabsTrigger value="anomalies"><AlertTriangle className="mr-1.5 h-4 w-4" />Anomalies</TabsTrigger>
          <TabsTrigger value="purchase"><ShoppingBag className="mr-1.5 h-4 w-4" />Purchase Suggestions</TabsTrigger>
          <TabsTrigger value="efficiency"><Gauge className="mr-1.5 h-4 w-4" />Efficiency</TabsTrigger>
          <TabsTrigger value="cost"><DollarSign className="mr-1.5 h-4 w-4" />Cost Optimization</TabsTrigger>
        </TabsList>

        <TabsContent value="stock">
          <Card>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>SKU</TableHead><TableHead>Available</TableHead><TableHead>Daily Rate</TableHead>
                    <TableHead>30d Forecast</TableHead><TableHead>Days Left</TableHead><TableHead>Confidence</TableHead><TableHead>Risk</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {data.stock_forecast.items.map((it) => (
                    <TableRow key={it.sku}>
                      <TableCell><span className="font-mono text-cyan-400">{it.sku}</span><div className="text-xs text-slate-400">{it.product_name}</div></TableCell>
                      <TableCell>{formatNumber(it.available_stock)}</TableCell>
                      <TableCell>{it.daily_consumption_rate}/day</TableCell>
                      <TableCell>{it.monthly_forecast}</TableCell>
                      <TableCell>{it.estimated_days_to_stockout !== null ? `${it.estimated_days_to_stockout}d` : "—"}</TableCell>
                      <TableCell><Badge variant="outline">{it.confidence_level}</Badge></TableCell>
                      <TableCell><Badge variant={it.risk_level === "critical" ? "destructive" : it.risk_level === "warning" ? "warning" : "success"}>{it.risk_level}</Badge></TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="demand">
          <Card>
            <CardContent className="space-y-3 p-6 text-sm">
              <div className="flex items-center gap-2">
                <Badge variant={data.demand_forecast.status === "ready" ? "success" : "warning"}>{data.demand_forecast.status}</Badge>
                <span className="text-slate-300">Actual outbound orders (60d): <b>{data.demand_forecast.actual_outbound_orders}</b></span>
              </div>
              {data.demand_forecast.message && <p className="text-amber-300">{data.demand_forecast.message}</p>}
              {data.demand_forecast.backtest && (
                <div className="grid gap-3 md:grid-cols-4">
                  <div className="rounded bg-slate-800/50 p-3">Next Week Forecast: <b>{data.demand_forecast.next_week_forecast_orders}</b></div>
                  <div className="rounded bg-slate-800/50 p-3">Next Month Forecast: <b>{data.demand_forecast.next_month_forecast_orders}</b></div>
                  <div className="rounded bg-slate-800/50 p-3">Backtest MAE: <b>{data.demand_forecast.backtest.mae_orders_per_day}</b></div>
                  <div className="rounded bg-slate-800/50 p-3">Backtest MAPE: <b>{data.demand_forecast.backtest.mape_pct}%</b></div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="anomalies">
          <Card>
            <CardContent className="space-y-2 p-4">
              <p className="text-xs text-slate-400">Movements scanned: {data.anomalies.total_movements_scanned}</p>
              {data.anomalies.anomalies.length === 0 ? (
                <p className="py-6 text-center text-sm text-slate-500">No statistical anomalies detected in the last 30 days.</p>
              ) : (
                data.anomalies.anomalies.map((a) => (
                  <div key={a.id} className="flex items-center justify-between rounded-lg bg-slate-800/40 p-3 text-xs">
                    <div><span className="font-mono text-cyan-400">{a.sku}</span> — {a.reason}</div>
                    <Badge variant={a.severity === "critical" ? "destructive" : "warning"}>{a.severity}</Badge>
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
                <p className="p-8 text-center text-sm text-slate-500">All SKUs are above safety stock targets.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow><TableHead>SKU</TableHead><TableHead>Priority</TableHead><TableHead>Available / Open Inbound</TableHead><TableHead>Recommended Qty</TableHead><TableHead>Reason</TableHead></TableRow>
                  </TableHeader>
                  <TableBody>
                    {data.purchase_recommendations.recommendations.map((r) => (
                      <TableRow key={r.sku}>
                        <TableCell className="font-mono text-cyan-400">{r.sku}</TableCell>
                        <TableCell><Badge variant={r.priority === "critical" ? "destructive" : "warning"}>{r.priority}</Badge></TableCell>
                        <TableCell>{r.available_stock} / +{r.open_inbound_qty}</TableCell>
                        <TableCell className="font-bold text-white">{r.recommended_order_qty}</TableCell>
                        <TableCell className="text-xs text-slate-300">{r.reason}</TableCell>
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
            <CardContent className="space-y-4 p-6 text-sm">
              <div className="grid gap-3 md:grid-cols-3">
                <div className="rounded bg-slate-800/50 p-3">Used / Total Capacity: <b>{formatNumber(data.efficiency.used_capacity_units)} / {formatNumber(data.efficiency.total_capacity_units)}</b></div>
                <div className="rounded bg-slate-800/50 p-3">Empty Bins: <b>{data.efficiency.empty_bins} / {data.efficiency.total_bins}</b></div>
                <div className="rounded bg-slate-800/50 p-3">Utilization: <b>{data.efficiency.overall_utilization_pct}%</b></div>
              </div>
              {data.efficiency.suggestions.map((s, i) => (
                <p key={i} className="rounded bg-blue-600/10 p-3 text-xs text-blue-300">{s}</p>
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="cost">
          <Card>
            <CardContent className="space-y-4 p-6 text-sm">
              <div className="grid gap-3 md:grid-cols-4">
                <div className="rounded bg-slate-800/50 p-3">Monthly Space: <b>{formatCurrency(data.cost_optimization.metrics.monthly_space_cost_usd)}</b></div>
                <div className="rounded bg-slate-800/50 p-3">Monthly Holding: <b>{formatCurrency(data.cost_optimization.metrics.monthly_holding_cost_usd)}</b></div>
                <div className="rounded bg-slate-800/50 p-3">Monthly Labor: <b>{formatCurrency(data.cost_optimization.metrics.monthly_labor_cost_usd)}</b></div>
                <div className="rounded bg-slate-800/50 p-3">Cost / Order: <b>{formatCurrency(data.cost_optimization.metrics.cost_per_order_usd)}</b></div>
              </div>
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                <p className="font-semibold">Model Assumptions:</p>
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
