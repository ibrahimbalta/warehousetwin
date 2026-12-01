"use client";
import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Package, Boxes, ShoppingCart, AlertTriangle, Gauge, DollarSign, RefreshCw, Snail, CheckCircle2, Lock,
  Box, ArrowRightLeft, ScanBarcode, Warehouse, Plus,
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, LineChart, Line, Legend,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { useT, useLocaleStore } from "@/lib/i18n";
import { cn, formatNumber } from "@/lib/utils";

interface DashboardData {
  kpis: Record<string, number>;
  daily_movements: { date: string; inbound: number; outbound: number }[];
  warehouse_utilization: { code: string; name: string; on_hand: number; capacity: number; utilization_pct: number }[];
  generated_at: string;
}

const KPI_CONFIG = [
  { key: "total_inventory_units", labelKey: "kpi.inventoryUnits", icon: Boxes, color: "bg-emerald-50 text-emerald-600" },
  { key: "available_units", labelKey: "kpi.availableUnits", icon: CheckCircle2, color: "bg-cyan-50 text-cyan-600" },
  { key: "reserved_units", labelKey: "kpi.reservedUnits", icon: Lock, color: "bg-purple-50 text-purple-600" },
  { key: "inventory_value_usd", labelKey: "kpi.inventoryValue", icon: DollarSign, color: "bg-lime-50 text-lime-700", fmt: "usd" },
  { key: "total_products", labelKey: "kpi.products", icon: Package, color: "bg-blue-50 text-blue-600" },
  { key: "warehouse_utilization_pct", labelKey: "kpi.utilization", icon: Gauge, color: "bg-amber-50 text-amber-600", fmt: "pct" },
  { key: "total_orders", labelKey: "kpi.orders30d", icon: ShoppingCart, color: "bg-indigo-50 text-indigo-600" },
  { key: "low_stock_alerts", labelKey: "kpi.lowStock", icon: AlertTriangle, color: "bg-red-50 text-red-600" },
  { key: "slow_moving_skus", labelKey: "kpi.slowMoving", icon: Snail, color: "bg-orange-50 text-orange-600" },
  { key: "inventory_turnover", labelKey: "kpi.turnover", icon: RefreshCw, color: "bg-sky-50 text-sky-600", fmt: "x" },
  { key: "inbound_completion_pct", labelKey: "kpi.inboundComp", icon: CheckCircle2, color: "bg-teal-50 text-teal-600", fmt: "pct" },
  { key: "outbound_completion_pct", labelKey: "kpi.outboundComp", icon: CheckCircle2, color: "bg-rose-50 text-rose-600", fmt: "pct" },
] as const;

function fmt(value: number, f?: string) {
  if (f === "pct") return `${value.toFixed(1)}%`;
  if (f === "usd") return `$${formatNumber(Math.round(value))}`;
  if (f === "x") return `${value.toFixed(2)}x`;
  return formatNumber(value);
}

export default function DashboardPage() {
  const t = useT();
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const { data, isLoading } = useQuery<DashboardData>({
    queryKey: ["dashboard"],
    queryFn: () => api.get("/analytics/dashboard"),
  });

  if (isLoading || !data) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-bold text-slate-900">{t("dash.title")}</h1>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 12 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="h-20 animate-pulse bg-slate-100 p-4" />
            </Card>
          ))}
        </div>
      </div>
    );
  }

  const kpis = data.kpis || {};
  const quickActions = [
    { href: "/digital-twin", label: isTr ? "3D Dijital İkiz" : "3D Digital Twin", icon: Box, cls: "bg-zinc-950 text-white hover:bg-zinc-800" },
    { href: "/inventory", label: isTr ? "Hızlı Stok Giriş / Çıkış" : "Quick Stock In / Out", icon: ArrowRightLeft, cls: "border border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100" },
    { href: "/scanner", label: isTr ? "Barkod / QR Tara" : "Scan Barcode / QR", icon: ScanBarcode, cls: "border border-blue-200 bg-blue-50 text-blue-800 hover:bg-blue-100" },
    { href: "/products", label: isTr ? "Ürün Ekle / CSV" : "Add Product / CSV", icon: Plus, cls: "border border-slate-200 bg-white text-slate-800 hover:bg-slate-50" },
    { href: "/warehouses", label: isTr ? "Yeni Depo Kur" : "Setup Warehouse", icon: Warehouse, cls: "border border-slate-200 bg-white text-slate-800 hover:bg-slate-50" },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t("dash.title")}</h1>
          <p className="text-sm text-slate-500">{t("dash.subtitle")}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {quickActions.map((qa) => (
            <Link
              key={qa.href}
              href={qa.href}
              className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition shadow-sm", qa.cls)}
            >
              <qa.icon className="h-3.5 w-3.5" />
              {qa.label}
            </Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {KPI_CONFIG.map((k) => (
          <Card key={k.key}>
            <CardContent className="flex items-center gap-3 p-4">
              <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-lg", k.color)}>
                <k.icon className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <p className="text-xl font-bold text-slate-900">{fmt(kpis[k.key] ?? 0, "fmt" in k ? k.fmt : undefined)}</p>
                <p className="text-xs text-slate-500">{t(k.labelKey)}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-slate-900">
              <Gauge className="h-4 w-4 text-blue-600" />
              {t("dash.utilChart")}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.warehouse_utilization.length > 0 ? (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={data.warehouse_utilization}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="code" tick={{ fill: "#64748b", fontSize: 12 }} />
                  <YAxis tick={{ fill: "#64748b", fontSize: 12 }} domain={[0, 100]} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 8, color: "#0f172a" }}
                    formatter={(val) => [`${Number(val).toFixed(1)}%`, isTr ? "Doluluk" : "Utilization"]}
                  />
                  <Bar dataKey="utilization_pct" radius={[4, 4, 0, 0]}>
                    {data.warehouse_utilization.map((e, i) => (
                      <Cell key={i} fill={e.utilization_pct >= 85 ? "#ef4444" : e.utilization_pct >= 65 ? "#eab308" : "#22c55e"} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <p className="py-10 text-center text-sm text-slate-500">{isTr ? "Henüz yapılandırılmış depo yok" : "No warehouses configured yet"}</p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-slate-900">{t("dash.dailyChart")}</CardTitle>
          </CardHeader>
          <CardContent>
            {data.daily_movements.length > 0 ? (
              <ResponsiveContainer width="100%" height={260}>
                <LineChart data={data.daily_movements}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis dataKey="date" tick={{ fill: "#64748b", fontSize: 11 }} />
                  <YAxis tick={{ fill: "#64748b", fontSize: 12 }} />
                  <Tooltip contentStyle={{ backgroundColor: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 8, color: "#0f172a" }} />
                  <Legend />
                  <Line type="monotone" dataKey="inbound" name={isTr ? "Giriş" : "Inbound"} stroke="#22c55e" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="outbound" name={isTr ? "Çıkış" : "Outbound"} stroke="#ef4444" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <p className="py-10 text-center text-sm text-slate-500">{isTr ? "Seçili dönemde stok hareketi yok" : "No movements in the selected period"}</p>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
