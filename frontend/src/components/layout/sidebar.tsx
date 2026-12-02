"use client";
import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Box,
  Package,
  ArrowDownToLine,
  ArrowUpFromLine,
  FileText,
  ScanBarcode,
  Plug,
  Settings,
  ChevronLeft,
  ChevronRight,
  LogOut,
  LayoutDashboard,
  LayoutGrid,
  Warehouse,
  Boxes,
  Users,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/lib/auth-store";
import { useT } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { BayTwinLogo } from "@/components/brand/baytwin-logo";

const CORE_NAV = [
  { href: "/dashboard", icon: LayoutDashboard, key: "nav.overview" },
  { href: "/digital-twin", icon: Box, key: "nav.digitalTwin" },
  { href: "/warehouses", icon: Warehouse, key: "nav.warehousesAdd" },
  { href: "/inventory", icon: Package, key: "nav.stockBalances" },
  { href: "/inbound", icon: ArrowDownToLine, key: "nav.inbound" },
  { href: "/outbound", icon: ArrowUpFromLine, key: "nav.outbound" },
  { href: "/reports", icon: FileText, key: "nav.historyReports" },
];

const UTILITY_NAV = [
  { href: "/scanner", icon: ScanBarcode, key: "nav.scanner" },
  { href: "/products", icon: Boxes, key: "nav.productsLabels" },
  { href: "/team", icon: Users, key: "nav.teamRoles" },
  { href: "/integrations", icon: Plug, key: "nav.erpChannels" },
  { href: "/settings", icon: Settings, key: "nav.settings" },
];

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();
  const { user, logout } = useAuthStore();
  const t = useT();

  return (
    <aside
      className={cn(
        "fixed left-0 top-0 z-40 hidden h-screen flex-col border-r border-zinc-200 bg-white transition-all duration-300 lg:flex",
        collapsed ? "w-16" : "w-60"
      )}
    >
      <div className="flex h-16 items-center justify-between border-b border-zinc-200 px-4">
        {!collapsed && (
          <Link href="/digital-twin" className="flex items-center">
            <BayTwinLogo theme="light" size="sm" />
          </Link>
        )}
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setCollapsed(!collapsed)}
          className="h-8 w-8 shrink-0 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </Button>
      </div>

      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {!collapsed && (
          <p className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
            {t("nav.section.warehouse")}
          </p>
        )}
        {CORE_NAV.map((item) => {
          const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
          return (
            <Link
              key={item.href}
              href={item.href}
              className={cn(
                "flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] transition-colors",
                isActive
                  ? "bg-zinc-950 font-semibold text-white shadow-sm"
                  : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
              )}
            >
              <item.icon className={cn("h-4 w-4 shrink-0", isActive ? "text-white" : "text-zinc-400")} />
              {!collapsed && <span>{t(item.key)}</span>}
            </Link>
          );
        })}

        <div className="my-3 border-t border-zinc-100 pt-3">
          {!collapsed && (
            <p className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              {t("nav.section.tools")}
            </p>
          )}
          {UTILITY_NAV.map((item) => {
            const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-xl px-3 py-2 text-[13px] transition-colors",
                  isActive
                    ? "bg-zinc-950 font-semibold text-white shadow-sm"
                    : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950"
                )}
              >
                <item.icon className={cn("h-4 w-4 shrink-0", isActive ? "text-white" : "text-zinc-400")} />
                {!collapsed && <span>{t(item.key)}</span>}
              </Link>
            );
          })}
        </div>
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
            <Button
              variant="ghost"
              size="icon"
              onClick={logout}
              className="h-7 w-7 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900"
            >
              <LogOut className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </aside>
  );
}

/** Native Mobile App Bottom Navigation Bar (Visible on < lg screens) */
export function MobileBottomNav() {
  const pathname = usePathname();
  const t = useT();

  const tabs = [
    { href: "/dashboard", icon: LayoutDashboard, label: t("mobile.home"), center: false },
    { href: "/inventory", icon: Package, label: t("mobile.stock"), center: false },
    { href: "/scanner", icon: ScanBarcode, label: t("mobile.scan"), center: true },
    { href: "/digital-twin", icon: Box, label: t("mobile.warehouse"), center: false },
    { href: "/more", icon: LayoutGrid, label: t("mobile.more"), center: false },
  ];

  return (
    <nav
      aria-label="Mobile Navigation"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-zinc-200/90 bg-white/95 px-2 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_20px_rgba(0,0,0,0.06)] backdrop-blur-md lg:hidden"
    >
      <div className="mx-auto grid max-w-md grid-cols-5 items-end py-1.5">
        {tabs.map((tab) => {
          const active = pathname === tab.href || pathname.startsWith(`${tab.href}/`);
          if (tab.center) {
            return (
              <Link key={tab.href} href={tab.href} className="flex flex-col items-center justify-center -mt-5">
                <span
                  className={cn(
                    "flex h-12 w-12 items-center justify-center rounded-2xl shadow-lg transition active:scale-95",
                    active ? "bg-blue-600 text-white shadow-blue-600/35" : "bg-zinc-950 text-white shadow-zinc-950/25"
                  )}
                >
                  <tab.icon className="h-5 w-5" />
                </span>
                <span className={cn("mt-1 text-[10px] font-bold", active ? "text-blue-600" : "text-zinc-700")}>
                  {tab.label}
                </span>
              </Link>
            );
          }
          return (
            <Link
              key={tab.href}
              href={tab.href}
              className={cn(
                "flex flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[10px] font-semibold transition active:scale-95",
                active ? "text-blue-600" : "text-zinc-500"
              )}
            >
              <tab.icon className={cn("h-5 w-5", active ? "text-blue-600" : "text-zinc-400")} />
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
