"use client";
import React from "react";
import Link from "next/link";
import { Bell, Globe, Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth-store";
import { useLocaleStore, useT, LOCALE_LABELS, type Locale } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function Topbar() {
  const { organizations, activeOrgId } = useAuthStore();
  const { locale, setLocale } = useLocaleStore();
  const t = useT();
  const activeOrg = organizations.find((o) => o.id === activeOrgId);

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-800 bg-[#0a0e1a]/90 px-6 backdrop-blur-sm">
      <div className="flex items-center gap-4">
        {activeOrg && (
          <div className="flex items-center gap-2">
            <span className="text-sm font-medium text-slate-200">{activeOrg.name}</span>
            {activeOrg.is_demo && (
              <span className="rounded bg-amber-600/20 px-1.5 py-0.5 text-[10px] font-bold text-amber-400">
                DEMO
              </span>
            )}
          </div>
        )}
      </div>

      <div className="flex items-center gap-3">
        <div className="relative hidden md:block">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
          <Input placeholder={t("topbar.search")} className="w-64 pl-9" />
        </div>
        <Select value={locale} onValueChange={(v) => setLocale(v as Locale)}>
          <SelectTrigger className="h-9 w-24" aria-label="Language">
            <Globe className="mr-1 h-3.5 w-3.5 text-slate-400" />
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
          <Button variant="ghost" size="icon" className="relative">
            <Bell className="h-4 w-4 text-slate-400" />
          </Button>
        </Link>
      </div>
    </header>
  );
}
