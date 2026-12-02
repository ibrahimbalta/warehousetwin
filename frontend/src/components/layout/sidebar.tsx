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
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/lib/auth-store";
import { useLocaleStore } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { BayTwinLogo } from "@/components/brand/baytwin-logo";

const CORE_NAV = [
  { href: "/digital-twin", icon: Box, tr: "Depo Haritası (3D)", en: "3D Warehouse Twin" },
  { href: "/inventory", icon: Package, tr: "Ürünler & Stok", en: "Items & Stock" },
  { href: "/inbound", icon: ArrowDownToLine, tr: "Stok Giriş", en: "Stock In" },
  { href: "/outbound", icon: ArrowUpFromLine, tr: "Stok Çıkış", en: "Stock Out" },
  { href: "/reports", icon: FileText, tr: "Geçmiş & Rapor", en: "History & Reports" },
];

const UTILITY_NAV = [
  { href: "/scanner", icon: ScanBarcode, tr: "Barkod Terminali", en: "Barcode Scanner" },
  { href: "/integrations", icon: Plug, tr: "ERP & Pazaryeri", en: "ERP & Channels" },
  { href: "/settings", icon: Settings, tr: "Ayarlar", en: "Settings" },
];

export function Sidebar() {
  const [collapsed, setCollapsed] = useState(false);
  const pathname = usePathname();
  const { user, logout } = useAuthStore();
  const isTr = useLocaleStore((s) => s.locale) === "tr";

  return (
    <aside
      className={cn(
        "fixed left-0 top-0 z-40 flex h-screen flex-col border-r border-zinc-200 bg-white transition-all duration-300",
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
            {isTr ? "DEPO YÖNETİMİ" : "WAREHOUSE"}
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
              {!collapsed && <span>{isTr ? item.tr : item.en}</span>}
            </Link>
          );
        })}

        <div className="my-3 border-t border-zinc-100 pt-3">
          {!collapsed && (
            <p className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              {isTr ? "ARAÇLAR" : "TOOLS"}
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
                {!collapsed && <span>{isTr ? item.tr : item.en}</span>}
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
