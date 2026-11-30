"use client";
import React from "react";
import Link from "next/link";
import { Bell, Search } from "lucide-react";
import { useAuthStore } from "@/lib/auth-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function Topbar() {
  const { organizations, activeOrgId } = useAuthStore();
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
          <Input placeholder="Search warehouses, products, SKUs..." className="w-72 pl-9" />
        </div>
        <Link href="/notifications">
          <Button variant="ghost" size="icon" className="relative">
            <Bell className="h-4 w-4 text-slate-400" />
          </Button>
        </Link>
      </div>
    </header>
  );
}
