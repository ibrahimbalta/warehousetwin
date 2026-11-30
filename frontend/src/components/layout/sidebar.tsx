"use client";
import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard, Box, Warehouse, Package, MapPin, ShoppingCart,
  ArrowDownToLine, ArrowUpFromLine, PackageCheck, Bot, Brain, FlaskConical,
  BarChart3, Plug, Cpu, FileText, Users, CreditCard, Bell, Settings,
  ChevronLeft, ChevronRight, Boxes, LogOut, ScanBarcode, ClipboardCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/lib/auth-store";
import { useT } from "@/lib/i18n";
import { Button } from "@/components/ui/button";

const NAV_ITEMS = [
  { key: "nav.overview", href: "/dashboard", icon: LayoutDashboard },
  { key: "nav.digitalTwin", href: "/digital-twin", icon: Box },
  { key: "nav.scanner", href: "/scanner", icon: ScanBarcode },
  { key: "nav.wmsOps", href: "/wms-operations", icon: ClipboardCheck },
  { key: "nav.warehouses", href: "/warehouses", icon: Warehouse },
  { key: "nav.inventory", href: "/inventory", icon: Package },
  { key: "nav.products", href: "/products", icon: Boxes },
  { key: "nav.locations", href: "/locations", icon: MapPin },
  { key: "nav.orders", href: "/orders", icon: ShoppingCart },
  { key: "nav.inbound", href: "/inbound", icon: ArrowDownToLine },
  { key: "nav.outbound", href: "/outbound", icon: ArrowUpFromLine },
  { key: "nav.pickPack", href: "/pick-pack", icon: PackageCheck },
  { key: "nav.aiAssistant", href: "/ai-assistant", icon: Bot },
  { key: "nav.aiIntelligence", href: "/ai-intelligence", icon: Brain },
  { key: "nav.simulation", href: "/simulation", icon: FlaskConical },
  { key: "nav.analytics", href: "/analytics", icon: BarChart3 },
  { key: "nav.integrations", href: "/integrations", icon: Plug },
  { key: "nav.iot", href: "/iot", icon: Cpu },
  { key: "nav.reports", href: "/reports", icon: FileText },
  { key: "nav.team", href: "/team", icon: Users },
  { key: "nav.billing", href: "/billing", icon: CreditCard },
  { key: "nav.notifications", href: "/notifications", icon: Bell },
  { key: "nav.settings", href: "/settings", icon: Settings },
];

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();
  const { user, logout } = useAuthStore();
  const t = useT();

  return (
    <aside
      className={cn(
        "fixed left-0 top-0 z-40 flex h-screen flex-col border-r border-slate-800 bg-[#070b14] transition-all duration-300",
        collapsed ? "w-16" : "w-64"
      )}
    >
      <div className="flex h-16 items-center justify-between border-b border-slate-800 px-4">
        {!collapsed && (
          <Link href="/dashboard" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-cyan-400">
              <Warehouse className="h-4 w-4 text-white" />
            </div>
            <span className="bg-gradient-to-r from-blue-400 to-cyan-400 bg-clip-text text-sm font-bold text-transparent">
              WAREHOUSE TWIN AI
            </span>
          </Link>
        )}
        <Button variant="ghost" size="icon" onClick={() => setCollapsed(!collapsed)} className="h-8 w-8 shrink-0">
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </Button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-2 scrollbar-thin">
        {NAV_ITEMS.map((item) => {
          const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors",
                isActive
                  ? "bg-blue-600/15 font-medium text-blue-400"
                  : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200"
              )}
            >
              <item.icon className={cn("h-4 w-4 shrink-0", isActive ? "text-blue-400" : "text-slate-500")} />
              {!collapsed && <span>{t(item.key)}</span>}
            </Link>
          );
        })}
      </nav>

      {user && !collapsed && (
        <div className="border-t border-slate-800 p-3">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
              {user.full_name.charAt(0).toUpperCase()}
            </div>
            <div className="flex-1 overflow-hidden">
              <p className="truncate text-xs font-medium text-slate-200">{user.full_name}</p>
              <p className="truncate text-xs text-slate-500">{user.email}</p>
            </div>
            <Button variant="ghost" size="icon" onClick={logout} className="h-7 w-7">
              <LogOut className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </aside>
  );
}
