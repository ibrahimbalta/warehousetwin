"use client";
import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Bell,
  Globe,
  Search,
  Menu,
  X,
  Box,
  Package,
  ArrowDownToLine,
  ArrowUpFromLine,
  FileText,
  ScanBarcode,
  Plug,
  Settings,
  LogOut,
  LayoutDashboard,
} from "lucide-react";
import { useAuthStore } from "@/lib/auth-store";
import { useLocaleStore, useT, LOCALE_LABELS, type Locale } from "@/lib/i18n";
import { useConnectionStore } from "@/lib/use-websocket";
import { useActivePacks } from "@/lib/use-active-packs";
import { PwaDownloadBanner } from "@/components/pwa/pwa-install";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BayTwinLogo } from "@/components/brand/baytwin-logo";

export function Topbar() {
  const { organizations, activeOrgId, isAuthenticated, user, logout } = useAuthStore();
  const { locale, setLocale } = useLocaleStore();
  const isTr = locale === "tr";
  const pathname = usePathname();
  const wsStatus = useConnectionStore((s) => s.status);
  const t = useT();
  const activeOrg = organizations.find((o) => o.id === activeOrgId);
  const { activePacks } = useActivePacks();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const wsBadge: Record<string, { label: string; dot: string; cls: string }> = {
    connected: { label: isTr ? "Bağlı" : "Connected", dot: "bg-emerald-500", cls: "border-emerald-200 bg-emerald-50 text-emerald-700" },
    synchronizing: { label: isTr ? "Eşitleniyor" : "Syncing", dot: "bg-blue-500 animate-pulse", cls: "border-blue-200 bg-blue-50 text-blue-700" },
    delayed: { label: isTr ? "Gecikmeli" : "Delayed", dot: "bg-amber-500", cls: "border-amber-200 bg-amber-50 text-amber-700" },
    error: { label: isTr ? "Hata" : "Error", dot: "bg-red-500", cls: "border-red-200 bg-red-50 text-red-700" },
    disconnected: { label: isTr ? "Çevrimdışı" : "Offline", dot: "bg-zinc-400", cls: "border-zinc-200 bg-zinc-50 text-zinc-600" },
  };
  const connUi = wsBadge[wsStatus] ?? wsBadge.disconnected;

  const { data: unread = [] } = useQuery<{ id: string }[]>({
    queryKey: ["notifications", "unread"],
    queryFn: () => api.get("/notifications", { unread_only: "true" }),
    enabled: isAuthenticated && !!activeOrgId,
    refetchInterval: 30_000,
  });

  const mobileMenuItems = [
    { href: "/digital-twin", icon: Box, label: isTr ? "Depo Haritası (3D)" : "3D Warehouse Map" },
    { href: "/inventory", icon: Package, label: isTr ? "Ürünler & Stok" : "Items & Stock" },
    { href: "/inbound", icon: ArrowDownToLine, label: isTr ? "Stok Giriş" : "Stock In" },
    { href: "/outbound", icon: ArrowUpFromLine, label: isTr ? "Stok Çıkış" : "Stock Out" },
    { href: "/reports", icon: FileText, label: isTr ? "Geçmiş & Rapor" : "History & Reports" },
    { href: "/scanner", icon: ScanBarcode, label: isTr ? "Barkod Terminali" : "Barcode Scanner" },
    { href: "/dashboard", icon: LayoutDashboard, label: isTr ? "Yönetim Özeti" : "Dashboard" },
    { href: "/integrations", icon: Plug, label: isTr ? "ERP & Pazaryeri" : "ERP & Channels" },
    { href: "/settings", icon: Settings, label: isTr ? "Ayarlar & Sektör" : "Settings & Packs" },
  ];

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-2 border-b border-zinc-200 bg-white/95 px-3 backdrop-blur-sm lg:h-16 lg:px-6">
        <div className="flex min-w-0 items-center gap-2">
          {/* Mobile Drawer Trigger */}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setDrawerOpen(true)}
            className="h-9 w-9 shrink-0 text-zinc-700 hover:bg-zinc-100 lg:hidden"
            aria-label="Open menu"
          >
            <Menu className="h-5 w-5" />
          </Button>

          {/* Compact Mobile Logo */}
          <Link href="/digital-twin" className="shrink-0 lg:hidden">
            <BayTwinLogo theme="light" size="sm" showWordmark={false} />
          </Link>

          {activeOrg && (
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <span className="max-w-[140px] truncate text-xs font-semibold text-zinc-900 sm:max-w-none sm:text-sm">
                {activeOrg.is_demo && activeOrg.name === "Global Logistics Demo Workspace"
                  ? t("topbar.demoWorkspace")
                  : activeOrg.name}
              </span>
              {activeOrg.is_demo && (
                <span className="hidden rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700 sm:inline-block">
                  DEMO
                </span>
              )}
              <span className={`hidden items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold md:inline-flex ${connUi.cls}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${connUi.dot}`} />
                {connUi.label}
              </span>
              {activePacks.slice(0, 2).map((pk) => (
                <Link
                  key={pk.id}
                  href="/settings"
                  className="hidden items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 transition hover:bg-blue-100 xl:inline-flex"
                  title={isTr ? "Aktif sektör paketi — değiştirmek için tıklayın" : "Active industry pack — click to manage"}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                  {isTr ? pk.name_tr : pk.name_en}
                </Link>
              ))}
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          <div className="relative hidden md:block">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
            <Input placeholder={t("topbar.search")} className="w-56 pl-9 lg:w-64" />
          </div>
          <div className="flex h-8 items-center rounded-lg border border-zinc-200 bg-white px-1.5 sm:h-9 sm:px-2">
            <Globe className="hidden h-3.5 w-3.5 text-zinc-500 sm:inline" />
            <select
              aria-label="Language"
              value={locale}
              onChange={(e) => setLocale(e.target.value as Locale)}
              className="h-full cursor-pointer bg-transparent pl-1 pr-0.5 text-xs font-semibold text-zinc-700 outline-none"
            >
              {(Object.keys(LOCALE_LABELS) as Locale[]).map((code) => (
                <option key={code} value={code}>
                  {LOCALE_LABELS[code]}
                </option>
              ))}
            </select>
          </div>
          <Link href="/notifications">
            <Button variant="ghost" size="icon" className="relative h-8 w-8 text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950 sm:h-9 sm:w-9" aria-label="Notifications">
              <Bell className="h-4 w-4" />
              {unread.length > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-blue-600 px-1 text-[10px] font-bold text-white">
                  {unread.length > 9 ? "9+" : unread.length}
                </span>
              )}
            </Button>
          </Link>
        </div>
      </header>

      {/* NATIVE-STYLE MOBILE SLIDE-OVER DRAWER */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-zinc-950/45 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="relative z-10 flex h-full w-72 max-w-[82vw] flex-col bg-white shadow-2xl">
            <div className="flex h-14 items-center justify-between border-b border-zinc-200 px-4">
              <BayTwinLogo theme="light" size="sm" />
              <Button variant="ghost" size="icon" onClick={() => setDrawerOpen(false)} className="h-8 w-8">
                <X className="h-5 w-5" />
              </Button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto p-3">
              {mobileMenuItems.map((item) => {
                const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    className={cn(
                      "flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
                      active ? "bg-zinc-950 text-white" : "text-zinc-700 hover:bg-zinc-100"
                    )}
                  >
                    <item.icon className={cn("h-4 w-4", active ? "text-white" : "text-zinc-400")} />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
            <div className="border-t border-zinc-200 p-3 space-y-3">
              <PwaDownloadBanner compact />
              {user && (
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-semibold text-zinc-900">{user.full_name}</p>
                    <p className="truncate text-[11px] text-zinc-500">{user.email}</p>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setDrawerOpen(false);
                      logout();
                    }}
                    className="h-8 gap-1 text-xs"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    {isTr ? "Çıkış" : "Logout"}
                  </Button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
