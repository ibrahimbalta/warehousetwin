"use client";
import React, { useCallback, useEffect } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { Sidebar, MobileBottomNav } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { NetworkStatusBar } from "@/components/pwa/network-status-bar";
import { AppErrorBoundary } from "@/components/ui/error-boundary";
import { useAuthStore } from "@/lib/auth-store";
import { useWebSocket } from "@/lib/use-websocket";

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { isAuthenticated, isLoading } = useAuthStore();

  const onWsEvent = useCallback(
    (event: string) => {
      if (event.startsWith("inventory.")) {
        qc.invalidateQueries({ queryKey: ["dashboard"] });
        qc.invalidateQueries({ queryKey: ["inventory-balances"] });
        qc.invalidateQueries({ queryKey: ["inventory-movements"] });
        qc.invalidateQueries({ queryKey: ["digital-twin"] });
        qc.invalidateQueries({ queryKey: ["notifications"] });
      } else if (event.startsWith("iot.")) {
        qc.invalidateQueries({ queryKey: ["devices"] });
        qc.invalidateQueries({ queryKey: ["alerts"] });
        qc.invalidateQueries({ queryKey: ["notifications"] });
      }
    },
    [qc]
  );

  useWebSocket(isAuthenticated ? onWsEvent : undefined);

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push("/login");
    }
  }, [isLoading, isAuthenticated, router]);

  if (isLoading) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#f8fafc]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-zinc-900 border-t-transparent" />
      </div>
    );
  }

  if (!isAuthenticated) return null;

  return (
    <div className="baytwin-light-shell min-h-screen overflow-x-hidden bg-[#f8fafc] text-zinc-900">
      <Sidebar />
      <div className="min-w-0 lg:pl-60">
        <Topbar />
        <NetworkStatusBar />
        <main className="p-3 pb-24 sm:p-5 lg:pb-6">
          <AppErrorBoundary>{children}</AppErrorBoundary>
        </main>
      </div>
      <MobileBottomNav />
    </div>
  );
}
