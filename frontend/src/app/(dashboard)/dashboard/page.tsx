"use client";
import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import {
  Package, Boxes, ShoppingCart, AlertTriangle, Gauge, DollarSign, RefreshCw, Snail, CheckCircle2, Lock,
  Box, ArrowRightLeft, ScanBarcode, Warehouse, Plus, ArrowDownToLine, ArrowUpFromLine, FileText, ChevronRight,
} from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell, LineChart, Line, Legend,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { useAuthStore, canViewFinancials } from "@/lib/auth-store";
import { useT, useLocaleStore } from "@/lib/i18n";
import { cn, formatCurrency, formatNumber } from "@/lib/utils";
import { PwaDownloadBanner } from "@/components/pwa/pwa-install";

interface DashboardData {
  kpis: Record<string, number | null>;
  daily_movements: { date: string; inbound: number; outbound: number }[];
  warehouse_utilization: { code: string; name: string; on_hand: number; capacity: number; utilization_pct: number }[];
  staff_performance?: {
    user_id: string;
    full_name: string;
    email: string;
    movement_count: number;
    inbound_units: number;
    outbound_units: number;
    total_units: number;
  }[];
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

function fmt(value: number | null | undefined, f?: string) {
  const v = value ?? 0;
  if (f === "pct") return `${v.toFixed(1)}%`;
  if (f === "usd") return formatCurrency(Math.round(v));
  if (f === "x") return `${v.toFixed(2)}x`;
  return formatNumber(v);
}

export default function DashboardPage() {
  const t = useT();
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const { user, organizations, activeOrgId } = useAuthStore();
  const activeOrg = organizations.find((o) => o.id === activeOrgId) || organizations[0];
  const showFinancials = canViewFinancials(activeOrg?.role);
  const { data, isLoading } = useQuery<DashboardData>({
    queryKey: ["dashboard"],
    queryFn: () => api.get("/analytics/dashboard"),
  });
  const { data: recentMovements = [] } = useQuery<
    { id: string; sku: string; bin_code: string; quantity_delta: number; balance_after: number; created_at: string }[]
  >({
    queryKey: ["dashboard-recent-movements"],
    queryFn: () => api.get("/inventory/movements?limit=5"),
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

  const mobileTiles = [
    { href: "/digital-twin", icon: Box, label: isTr ? "3D Depo" : "3D Map", bg: "bg-sky-50 border-sky-200", badge: "bg-sky-500 text-white" },
    { href: "/inbound", icon: ArrowDownToLine, label: isTr ? "Stok Giriş" : "Stock In", bg: "bg-emerald-50 border-emerald-200", badge: "bg-emerald-500 text-white" },
    { href: "/outbound", icon: ArrowUpFromLine, label: isTr ? "Stok Çıkış" : "Stock Out", bg: "bg-rose-50 border-rose-200", badge: "bg-rose-500 text-white" },
    { href: "/inventory", icon: Package, label: isTr ? "Ürünler" : "Items", bg: "bg-violet-50 border-violet-200", badge: "bg-violet-500 text-white" },
    { href: "/scanner", icon: ScanBarcode, label: isTr ? "Barkod Tara" : "Scan", bg: "bg-amber-50 border-amber-200", badge: "bg-amber-500 text-white" },
    { href: "/reports", icon: FileText, label: isTr ? "Raporlar" : "Reports", bg: "bg-blue-50 border-blue-200", badge: "bg-blue-600 text-white" },
  ];

  return (
    <div className="space-y-6">
      {/* NATIVE MOBILE APP HOME SCREEN (High-Contrast Vibrant Gradient + Live Operational Data) */}
      <div className="space-y-4 md:hidden">
        <div className="flex items-center justify-between pt-0.5">
          <div>
            <p className="text-lg font-extrabold tracking-tight text-slate-900">
              {isTr ? "Merhaba," : "Hello,"}{" "}
              {user?.full_name ? user.full_name.split(" ")[0] : isTr ? "Yönetici" : "Manager"} 👋
            </p>
            <p className="text-xs font-medium text-slate-500">
              {isTr ? "Deponuzun anlık durumu ve hızlı işlemler" : "Live warehouse status & quick actions"}
            </p>
          </div>
          <Link
            href="/digital-twin"
            className="inline-flex items-center gap-1.5 rounded-full bg-blue-600 px-3 py-1.5 text-xs font-bold text-white shadow-sm"
          >
            <Box className="h-3.5 w-3.5" />
            3D
          </Link>
        </div>

        {/* Vibrant High-Contrast Live Summary Card (Explicit White Text — Immune to Light Shell Override!) */}
        <div className="rounded-3xl bg-gradient-to-br from-blue-600 via-indigo-600 to-violet-700 p-5 shadow-xl shadow-blue-600/25">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold tracking-wide text-white" style={{ color: "#ffffff" }}>
              {isTr ? "CANLI DEPO ÖZETİ" : "LIVE WAREHOUSE SUMMARY"}
            </span>
            <Link
              href="/reports"
              className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-white transition hover:bg-white/30"
              style={{ color: "#ffffff" }}
            >
              <ChevronRight className="h-4 w-4" />
            </Link>
          </div>

          <div className="mt-3 flex items-end justify-between gap-2">
            <div>
              <p className="text-xs font-medium" style={{ color: "#dbeafe" }}>
                {isTr ? "Toplam Stok" : "Total Stock"}
              </p>
              <p className="mt-0.5 font-mono text-3xl font-extrabold tracking-tight" style={{ color: "#ffffff" }}>
                {formatNumber(kpis.total_inventory_units ?? 0)}
              </p>
            </div>
            {showFinancials ? (
              <div className="text-right">
                <p className="text-xs font-medium" style={{ color: "#dbeafe" }}>
                  {isTr ? "Stok Değeri" : "Stock Value"}
                </p>
                <p className="mt-0.5 font-mono text-xl font-extrabold" style={{ color: "#86efac" }}>
                  {formatCurrency(Math.round(kpis.inventory_value_usd ?? 0))}
                </p>
              </div>
            ) : (
              <div className="text-right">
                <span className="inline-block rounded-full bg-white/20 px-2.5 py-1 text-[11px] font-bold" style={{ color: "#ffffff" }}>
                  {isTr ? "Saha Operatörü" : "Floor Operator"}
                </span>
              </div>
            )}
          </div>

          <div className="mt-4 grid grid-cols-3 gap-2">
            <div className="rounded-2xl border border-white/15 bg-white/15 p-2.5">
              <p className="text-[11px] font-semibold" style={{ color: "#e0e7ff" }}>
                {isTr ? "Doluluk" : "Occupancy"}
              </p>
              <p className="mt-1 font-mono text-base font-extrabold" style={{ color: "#ffffff" }}>
                %{Number(kpis.warehouse_utilization_pct ?? 0).toFixed(1)}
              </p>
            </div>
            <div className="rounded-2xl border border-white/15 bg-white/15 p-2.5">
              <p className="text-[11px] font-semibold" style={{ color: "#e0e7ff" }}>
                {isTr ? "Ürün Çeşidi" : "Products"}
              </p>
              <p className="mt-1 font-mono text-base font-extrabold" style={{ color: "#ffffff" }}>
                {formatNumber(kpis.total_products ?? 0)}
              </p>
            </div>
            <Link href="/inventory" className="rounded-2xl border border-white/15 bg-white/15 p-2.5">
              <p className="text-[11px] font-semibold" style={{ color: "#e0e7ff" }}>
                {isTr ? "Kritik Stok" : "Low Stock"}
              </p>
              <p
                className="mt-1 font-mono text-base font-extrabold"
                style={{ color: (kpis.low_stock_alerts ?? 0) > 0 ? "#fde047" : "#86efac" }}
              >
                {formatNumber(kpis.low_stock_alerts ?? 0)}
              </p>
            </Link>
          </div>
        </div>

        {/* Vibrant 3x2 App Action Tiles */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-900">{isTr ? "Hızlı İşlemler" : "Quick Actions"}</h2>
            <Link href="/settings" className="text-xs font-bold text-blue-600">
              {isTr ? "Ayarlar & ERP →" : "Settings & ERP →"}
            </Link>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            {mobileTiles.map((tile) => (
              <Link
                key={tile.href}
                href={tile.href}
                className={`flex flex-col items-center justify-center gap-2 rounded-2xl border p-3.5 text-center shadow-xs transition active:scale-95 ${tile.bg}`}
              >
                <span className={`flex h-11 w-11 items-center justify-center rounded-xl shadow-md ${tile.badge}`}>
                  <tile.icon className="h-5 w-5" />
                </span>
                <span className="text-xs font-bold text-slate-900">{tile.label}</span>
              </Link>
            ))}
          </div>
        </div>

        {/* First-Run 3-Step Simple Setup Guide (Shown only for brand-new empty accounts) */}
        {!isLoading && (Number(kpis.total_products ?? 0) === 0 || Number(kpis.total_inventory_units ?? 0) === 0) && (
          <div className="rounded-2xl border border-blue-200 bg-gradient-to-br from-blue-50 to-indigo-50 p-4 shadow-sm">
            <h2 className="text-sm font-extrabold text-slate-900">
              {isTr ? "3 Adımda Deponuzu Hazırlayın" : "Set Up Your Warehouse in 3 Steps"}
            </h2>
            <p className="mt-0.5 text-xs text-slate-600">
              {isTr
                ? "ERP gerekmez — 5 dakikada ilk stoğunuzu 3D haritada görebilirsiniz."
                : "No ERP required — see your live stock in 3D in 5 minutes."}
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-3">
              <Link href="/digital-twin" className="flex items-center gap-2 rounded-xl border border-blue-200 bg-white p-3 text-xs font-bold text-slate-900 shadow-xs hover:border-blue-400">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-blue-600 text-[11px] text-white">1</span>
                {isTr ? "Depo & Rafları Kur" : "Create Warehouse & Racks"}
              </Link>
              <Link href="/products" className="flex items-center gap-2 rounded-xl border border-blue-200 bg-white p-3 text-xs font-bold text-slate-900 shadow-xs hover:border-blue-400">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-[11px] text-white">2</span>
                {isTr ? "Ürün / Excel Yükle" : "Add Products / Excel"}
              </Link>
              <Link href="/inbound" className="flex items-center gap-2 rounded-xl border border-blue-200 bg-white p-3 text-xs font-bold text-slate-900 shadow-xs hover:border-blue-400">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-[11px] text-white">3</span>
                {isTr ? "İlk Stok Girişini Yap" : "Post First Stock In"}
              </Link>
            </div>
          </div>
        )}

        {/* PWA & Android APK Download Card */}
        <PwaDownloadBanner />

        {/* Key Live Attention Metrics */}
        <div className="grid grid-cols-3 gap-2">
          <Link href="/inventory" className="rounded-2xl border border-red-200 bg-red-50 p-3">
            <p className="text-[10px] font-bold uppercase text-red-700">{isTr ? "Kritik Stok" : "Low Stock"}</p>
            <p className="mt-1 font-mono text-lg font-extrabold text-red-800">{formatNumber(kpis.low_stock_alerts ?? 0)}</p>
          </Link>
          <Link href="/reports" className="rounded-2xl border border-amber-200 bg-amber-50 p-3">
            <p className="text-[10px] font-bold uppercase text-amber-800">{isTr ? "Yavaş Stok" : "Slow Stock"}</p>
            <p className="mt-1 font-mono text-lg font-extrabold text-amber-900">{formatNumber(kpis.slow_moving_skus ?? 0)}</p>
          </Link>
          <Link href="/orders" className="rounded-2xl border border-indigo-200 bg-indigo-50 p-3">
            <p className="text-[10px] font-bold uppercase text-indigo-700">{isTr ? "Sipariş (30g)" : "Orders 30d"}</p>
            <p className="mt-1 font-mono text-lg font-extrabold text-indigo-900">{formatNumber(kpis.total_orders ?? 0)}</p>
          </Link>
        </div>

        {/* Live Warehouse Occupancy Bars */}
        {data.warehouse_utilization.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
                {isTr ? "Depo Doluluk Durumu" : "Warehouse Occupancy"}
              </h3>
              <Link href="/digital-twin" className="text-xs font-bold text-blue-600">
                {isTr ? "3D Gör →" : "View 3D →"}
              </Link>
            </div>
            <div className="space-y-3">
              {data.warehouse_utilization.map((w) => (
                <div key={w.code} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span className="truncate font-bold text-slate-900">{w.name}</span>
                    <span className="font-mono font-bold text-blue-700">
                      %{w.utilization_pct} · {formatNumber(w.on_hand)}
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className={`h-full rounded-full ${
                        w.utilization_pct >= 85 ? "bg-red-500" : w.utilization_pct >= 60 ? "bg-amber-500" : "bg-blue-600"
                      }`}
                      style={{ width: `${Math.min(100, Math.max(4, w.utilization_pct))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Recent Live Stock Movements */}
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-800">
              {isTr ? "Son Stok Hareketleri" : "Recent Stock Movements"}
            </h3>
            <Link href="/reports" className="text-xs font-bold text-blue-600">
              {isTr ? "Tümü →" : "All →"}
            </Link>
          </div>
          {recentMovements.length === 0 ? (
            <p className="py-3 text-center text-xs text-slate-500">
              {isTr ? "Henüz hareket kaydı yok." : "No movements yet."}
            </p>
          ) : (
            <div className="space-y-2">
              {recentMovements.slice(0, 4).map((m) => {
                const isPos = m.quantity_delta > 0;
                return (
                  <div key={m.id} className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <p className="truncate font-mono font-bold text-slate-900">{m.sku}</p>
                      <p className="font-mono text-[10px] text-slate-500">{m.bin_code}</p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-bold ${
                        isPos ? "bg-emerald-100 text-emerald-800" : "bg-blue-100 text-blue-800"
                      }`}
                    >
                      {isPos ? "+" : ""}{formatNumber(m.quantity_delta)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* DESKTOP DASHBOARD */}
      <div className="hidden space-y-6 md:block">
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
        {KPI_CONFIG.filter((k) => showFinancials || k.key !== "inventory_value_usd").map((k) => (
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

      {/* Real DB Staff Performance & Cycle-Count Stock Accuracy */}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base text-slate-900">
              {isTr ? "Stok Doğruluk Oranı" : "Inventory Accuracy"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.kpis.stock_accuracy_pct !== null && data.kpis.stock_accuracy_pct !== undefined ? (
              <>
                <p className="text-4xl font-extrabold text-emerald-600">%{data.kpis.stock_accuracy_pct}</p>
                <p className="text-xs text-slate-500">
                  {isTr ? "Tamamlanan periyodik raf sayımlarından hesaplandı." : "Calculated from completed cycle count variances."}
                </p>
              </>
            ) : (
              <>
                <p className="text-2xl font-bold text-slate-400">—</p>
                <p className="text-xs text-slate-500">
                  {isTr ? "Henüz tamamlanmış raf sayımı yok (gerçek sayım yapılınca hesaplanır)." : "No completed cycle counts yet."}
                </p>
              </>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base text-slate-900">
              {isTr ? "Personel Performansı (Son 30 Gün · Gerçek Hareketler)" : "Staff Performance (Last 30d · Live Ledger)"}
            </CardTitle>
          </CardHeader>
          <CardContent>
            {data.staff_performance && data.staff_performance.length > 0 ? (
              <div className="space-y-2">
                {data.staff_performance.slice(0, 6).map((st) => (
                  <div key={st.user_id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{st.full_name}</p>
                      <p className="text-[11px] text-slate-500">{st.email}</p>
                    </div>
                    <div className="flex items-center gap-4 text-right font-mono">
                      <span><b>{st.movement_count}</b> {isTr ? "işlem" : "ops"}</span>
                      <span className="text-emerald-700">+{formatNumber(st.inbound_units)}</span>
                      <span className="text-blue-700">-{formatNumber(st.outbound_units)}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="py-6 text-center text-xs text-slate-400">
                {isTr ? "Son 30 günde kayıtlı personel hareketi bulunamadı." : "No recorded staff movements in the last 30 days."}
              </p>
            )}
          </CardContent>
        </Card>
      </div>
      </div>
    </div>
  );
}
