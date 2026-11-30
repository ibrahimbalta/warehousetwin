"use client";
import React from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Package, Boxes, ShoppingCart, AlertTriangle, Gauge, DollarSign, RefreshCw, Snail, CheckCircle2, Lock,
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, LineChart, Line, Legend,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { cn, formatNumber } from "@/lib/utils";

interface DashboardData {
  kpis: Record<string, number>;
  daily_movements: { date: string; inbound: number; outbound: number }[];
  warehouse_utilization: { code: string; name: string; on_hand: number; capacity: number; utilization_pct: number }[];
  generated_at: string;
}

const KPI_CONFIG = [
  { key: "total_inventory_units", label: "Inventory Units", icon: Boxes, color: "text-emerald-400" },
  { key: "available_units", label: "Available Units", icon: CheckCircle2, color: "text-cyan-400" },
  { key: "reserved_units", label: "Reserved Units", icon: Lock, color: "text-purple-400" },
  { key: "inventory_value_usd", label: "Inventory Value", icon: DollarSign, color: "text-lime-400", fmt: "usd" },
  { key: "total_products", label: "Products", icon: Package, color: "text-blue-400" },
  { key: "warehouse_utilization_pct", label: "Utilization", icon: Gauge, color: "text-amber-400", fmt: "pct" },
  { key: "total_orders", label: "Orders (30d)", icon: ShoppingCart, color: "text-indigo-400" },
  { key: "low_stock_alerts", label: "Low Stock Alerts", icon: AlertTriangle, color: "text-red-400" },
  { key: "slow_moving_skus", label: "Slow-moving SKUs", icon: Snail, color: "text-orange-400" },
  { key: "inventory_turnover", label: "Turnover", icon: RefreshCw, color: "text-sky-400", fmt: "x" },
  { key: "inbound_completion_pct", label: "Inbound Completion", icon: CheckCircle2, color: "text-teal-400", fmt: "pct" },
  { key: "outbound_completion_pct", label: "Outbound Completion", icon: CheckCircle2, color: "text-rose-400", fmt: "pct" },
] as const;

function fmt(value: number, f?: string) {
  if (f === "pct") return `${value.toFixed(1)}%`;
  if (f === "usd") return `$${formatNumber(Math.round(value))}`;
  if (f === "x") return `${value.toFixed(2)}x`;
  return formatNumber(value);
}

export default function DashboardPage() {
  const { data, isLoading } = useQuery<DashboardData>({
    queryKey: ["dashboard"],
    queryFn: () => api.get("/analytics/dashboard"),
  });

  if (isLoading || !data) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-white">Dashboard</h1>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {Array.from({ length: 12 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="h-20 animate-pulse bg-slate-800/50 p-4" />
            </Card>
          ))}
        </div>
      </div>
    );
  }

  const kpis = data.kpis || {};

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Dashboard</h1>
        <p className="text-sm text-slate-400">Live warehouse intelligence · computed from the inventory ledger</p>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
        {KPI_CONFIG.map((k) => (
          <Card key={k.key}>
            <CardContent className="flex items-center gap-3 p-4">
              <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-800", k.color)}>
                <k.icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xl font-bold text-white">{fmt(kpis[k.key] ?? 0, "fmt" in k ? k.fmt : undefined)}</p>
                <p className="truncate text-xs text-slate-400">{k.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Gauge className="h-4 w-4 text-blue-400" />
              Warehouse Utilization
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.warehouse_utilization.length > 0 ? (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={data.warehouse_utilization}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="code" tick={{ fill: "#94a3b8", fontSize: 12 }} />
                  <YAxis tick={{ fill: "#94a3b8", fontSize: 12 }} domain={[0, 100]} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "#0d1225", border: "1px solid #1e293b", borderRadius: 8, color: "#e2e8f0" }}
                    formatter={(val) => [`${Number(val).toFixed(1)}%`, "Utilization"]}
                  />
                  <Bar dataKey="utilization_pct" radius={[4, 4, 0, 0]}>
                    {data.warehouse_utilization.map((e, i) => (
                      <Cell key={i} fill={e.utilization_pct >= 85 ? "#ef4444" : e.utilization_pct >= 65 ? "#eab308" : "#22c55e"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="py-10 text-center text-sm text-slate-500">No warehouses configured yet</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Daily Inventory Movements (30d)</CardTitle>
          </CardHeader>
          <CardContent>
            {data.daily_movements.length > 0 ? (
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={data.daily_movements}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                  <XAxis dataKey="date" tick={{ fill: "#94a3b8", fontSize: 11 }} />
                  <YAxis tick={{ fill: "#94a3b8", fontSize: 12 }} />
                  <Tooltip contentStyle={{ backgroundColor: "#0d1225", border: "1px solid #1e293b", borderRadius: 8, color: "#e2e8f0" }} />
                  <Legend />
                  <Line type="monotone" dataKey="inbound" stroke="#22c55e" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="outbound" stroke="#ef4444" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <p className="py-10 text-center text-sm text-slate-500">No movements in the selected period</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
