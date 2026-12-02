"use client";
import React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Bell, Globe, Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth-store";
import { useLocaleStore, useT, LOCALE_LABELS, type Locale } from "@/lib/i18n";
import { useConnectionStore } from "@/lib/use-websocket";
import { useActivePacks } from "@/lib/use-active-packs";
import { api } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function Topbar() {
  const { organizations, activeOrgId, isAuthenticated } = useAuthStore();
  const { locale, setLocale } = useLocaleStore();
  const wsStatus = useConnectionStore((s) => s.status);
  const t = useT();
  const activeOrg = organizations.find((o) => o.id === activeOrgId);
  const { activePacks } = useActivePacks();

  const wsBadge: Record<string, { label: string; dot: string; cls: string }> = {
    connected: { label: locale === "tr" ? "Bağlı" : "Connected", dot: "bg-emerald-500", cls: "border-emerald-200 bg-emerald-50 text-emerald-700" },
    synchronizing: { label: locale === "tr" ? "Eşitleniyor" : "Syncing", dot: "bg-blue-500 animate-pulse", cls: "border-blue-200 bg-blue-50 text-blue-700" },
    delayed: { label: locale === "tr" ? "Gecikmeli" : "Delayed", dot: "bg-amber-500", cls: "border-amber-200 bg-amber-50 text-amber-700" },
    error: { label: locale === "tr" ? "Bağlantı Hatası" : "Error", dot: "bg-red-500", cls: "border-red-200 bg-red-50 text-red-700" },
    disconnected: { label: locale === "tr" ? "Çevrimdışı" : "Offline", dot: "bg-zinc-400", cls: "border-zinc-200 bg-zinc-50 text-zinc-600" },
  };
  const connUi = wsBadge[wsStatus] ?? wsBadge.disconnected;

  const { data: unread = [] } = useQuery<{ id: string }[]>({
    queryKey: ["notifications", "unread"],
    queryFn: () => api.get("/notifications", { unread_only: "true" }),
    enabled: isAuthenticated && !!activeOrgId,
    refetchInterval: 30_000,
  });

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-zinc-200 bg-white/95 px-6 backdrop-blur-sm">
      <div className="flex items-center gap-4">
        {activeOrg && (
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-zinc-900">
              {activeOrg.is_demo && activeOrg.name === "Global Logistics Demo Workspace"
                ? t("topbar.demoWorkspace")
                : activeOrg.name}
            </span>
            {activeOrg.is_demo && (
              <span className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
                DEMO
              </span>
            )}
            <span className={`hidden items-center gap-1.5 rounded-full border px-2 py-0.5 text-[10px] font-semibold sm:inline-flex ${connUi.cls}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${connUi.dot}`} />
              {connUi.label}
            </span>
            {activePacks.slice(0, 2).map((pk) => (
              <Link
                key={pk.id}
                href="/settings"
                className="hidden items-center gap-1 rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-[10px] font-semibold text-blue-700 transition hover:bg-blue-100 lg:inline-flex"
                title={locale === "tr" ? "Aktif sektör paketi — değiştirmek için tıklayın" : "Active industry pack — click to manage"}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
                {locale === "tr" ? pk.name_tr : pk.name_en}
              </Link>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3">
        <div className="relative hidden md:block">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <Input placeholder={t("topbar.search")} className="w-64 pl-9" />
        </div>
        <Select value={locale} onValueChange={(v) => setLocale(v as Locale)}>
          <SelectTrigger className="h-9 w-24" aria-label="Language">
            <Globe className="mr-1 h-3.5 w-3.5 text-zinc-500" />
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.keys(LOCALE_LABELS) as Locale[]).map((code) => (
              <SelectItem key={code} value={code}>
                {LOCALE_LABELS[code]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Link href="/notifications">
          <Button variant="ghost" size="icon" className="relative text-zinc-600 hover:bg-zinc-100 hover:text-zinc-950" aria-label="Notifications">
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
  );
}
