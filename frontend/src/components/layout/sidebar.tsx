"use client";
import React, { useState, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Box, Warehouse, Package, MapPin, ShoppingCart,
  ArrowDownToLine, ArrowUpFromLine, PackageCheck, Bot, Brain, FlaskConical,
  BarChart3, Plug, Cpu, FileText, Users, CreditCard, Bell, Settings,
  ChevronLeft, ChevronRight, Boxes, LogOut, ScanBarcode, ClipboardCheck, Wrench,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/lib/auth-store";
import { useT, useLocaleStore } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { BayTwinLogo } from "@/components/brand/baytwin-logo";

const NAV_ITEMS = [
  { key: "nav.inventory", href: "/inventory", icon: Package, essential: true, simpleTr: "Ürünler & Stok", simpleEn: "Items & Stock" },
  { key: "nav.inbound", href: "/inbound", icon: ArrowDownToLine, essential: true, simpleTr: "Stok Giriş", simpleEn: "Stock In" },
  { key: "nav.outbound", href: "/outbound", icon: ArrowUpFromLine, essential: true, simpleTr: "Stok Çıkış", simpleEn: "Stock Out" },
  { key: "nav.reports", href: "/reports", icon: FileText, essential: true, simpleTr: "Geçmiş & Rapor", simpleEn: "History & Report" },
  { key: "nav.digitalTwin", href: "/digital-twin", icon: Box, essential: true, simpleTr: "Depo Haritası (3D)", simpleEn: "3D Warehouse Map" },
  { key: "nav.settings", href: "/settings", icon: Settings, essential: true, simpleTr: "Ayarlar", simpleEn: "Settings" },
  { key: "nav.overview", href: "/dashboard", icon: LayoutDashboard, essential: false },
  { key: "nav.scanner", href: "/scanner", icon: ScanBarcode, essential: false },
  { key: "nav.orders", href: "/orders", icon: ShoppingCart, essential: false },
  { key: "nav.integrations", href: "/integrations", icon: Plug, essential: false },
  { key: "nav.products", href: "/products", icon: Boxes, essential: false },
  { key: "nav.warehouses", href: "/warehouses", icon: Warehouse, essential: false },
  { key: "nav.wmsOps", href: "/wms-operations", icon: ClipboardCheck, essential: false },
  { key: "nav.workOrders", href: "/work-orders", icon: Wrench, essential: false },
  { key: "nav.locations", href: "/locations", icon: MapPin, essential: false },
  { key: "nav.pickPack", href: "/pick-pack", icon: PackageCheck, essential: false },
  { key: "nav.aiAssistant", href: "/ai-assistant", icon: Bot, essential: false },
  { key: "nav.aiIntelligence", href: "/ai-intelligence", icon: Brain, essential: false },
  { key: "nav.simulation", href: "/simulation", icon: FlaskConical, essential: false },
  { key: "nav.analytics", href: "/analytics", icon: BarChart3, essential: false },
  { key: "nav.iot", href: "/iot", icon: Cpu, essential: false },
  { key: "nav.team", href: "/team", icon: Users, essential: false },
  { key: "nav.billing", href: "/billing", icon: CreditCard, essential: false },
  { key: "nav.notifications", href: "/notifications", icon: Bell, essential: false },
];

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const [workspaceMode, setWorkspaceMode] = useState<"simple" | "pro">("simple");
  const pathname = usePathname();
  const { user, logout } = useAuthStore();
  const t = useT();
  const isTr = useLocaleStore((s) => s.locale) === "tr";

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("baytwin_sidebar_v2");
      if (saved === "simple" || saved === "pro") setWorkspaceMode(saved);
    } catch {
      // ignore storage errors
    }
  }, []);

  const handleModeChange = (mode: "simple" | "pro") => {
    setWorkspaceMode(mode);
    try {
      window.localStorage.setItem("baytwin_sidebar_v2", mode);
    } catch {
      // ignore storage errors
    }
  };

  const visibleItems = workspaceMode === "simple" ? NAV_ITEMS.filter((i) => i.essential) : NAV_ITEMS;

  return (
    <aside
      className={cn(
        "fixed left-0 top-0 z-40 flex h-screen flex-col border-r border-zinc-200 bg-white transition-all duration-300",
        collapsed ? "w-16" : "w-64"
      )}
    >
      <div className="flex h-16 items-center justify-between border-b border-zinc-200 px-4">
        {!collapsed && (
          <Link href="/dashboard" className="flex items-center">
            <BayTwinLogo theme="light" size="sm" />
          </Link>
        )}
        <Button variant="ghost" size="icon" onClick={() => setCollapsed(!collapsed)} className="h-8 w-8 shrink-0 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900">
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </Button>
      </div>

      {!collapsed && (
        <div className="border-b border-zinc-100 px-3 py-2">
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => handleModeChange("simple")}
              className={cn(
                "rounded-md py-1 transition",
                workspaceMode === "simple" ? "bg-zinc-950 text-white shadow-sm" : "text-zinc-600 hover:text-zinc-950"
              )}
              title={isTr ? "Sade ve hızlı kullanım için 7 temel ekran" : "Clean 7-module mode"}
            >
              {isTr ? "Sade" : "Simple"}
            </button>
            <button
              type="button"
              onClick={() => handleModeChange("pro")}
              className={cn(
                "rounded-md py-1 transition",
                workspaceMode === "pro" ? "bg-zinc-950 text-white shadow-sm" : "text-zinc-600 hover:text-zinc-950"
              )}
              title={isTr ? "Tüm kurumsal WMS ve analitik modülleri" : "All enterprise WMS & analytics modules"}
            >
              {isTr ? "Tümü (Pro)" : "All (Pro)"}
            </button>
          </div>
        </div>
      )}

      <nav className="flex-1 space-y-0.5 overflow-y-auto p-2.5 scrollbar-thin">
        {visibleItems.map((item) => {
          const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-[13.5px] transition-colors",
                isActive
                  ? "bg-zinc-950 font-medium text-white shadow-sm"
                  : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
              )}
            >
              <item.icon className={cn("h-4 w-4 shrink-0", isActive ? "text-white" : "text-zinc-400")} />
              {!collapsed && (
                <span>
                  {workspaceMode === "simple" && "simpleTr" in item && item.simpleTr
                    ? isTr ? item.simpleTr : item.simpleEn
                    : t(item.key)}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {user && !collapsed && (
        <div className="border-t border-zinc-200 p-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-zinc-950 text-xs font-semibold text-white">
              {user.full_name.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 overflow-hidden">
              <p className="truncate text-xs font-semibold text-zinc-900">{user.full_name}</p>
              <p className="truncate text-[11px] text-zinc-500">{user.email}</p>
            </div>
            <Button variant="ghost" size="icon" onClick={logout} className="h-7 w-7 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900">
              <LogOut className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </aside>
  );
}
