"use client";
import React, { useCallback, useEffect, useState } from "react";
import { WifiOff, RefreshCw, AlertTriangle, CheckCircle2, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";
import {
  loadOfflineQueueAsync,
  subscribeOfflineQueue,
  syncOfflineQueue,
  type OfflineScanItem,
  type SyncState,
} from "@/lib/offline-scan-queue";

export function NetworkStatusBar() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const [syncState, setSyncState] = useState<SyncState>("online");
  const [pendingItems, setPendingItems] = useState<OfflineScanItem[]>([]);
  const [updateAvailable, setUpdateAvailable] = useState(false);

  const refreshQueue = useCallback(async () => {
    const items = await loadOfflineQueueAsync();
    setPendingItems(items);
  }, []);

  const runSync = useCallback(async () => {
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setSyncState("offline");
      return;
    }
    const current = await loadOfflineQueueAsync();
    if (current.length === 0) {
      setSyncState("online");
      return;
    }
    setSyncState("syncing");
    const res = await syncOfflineQueue((payload) => api.post("/inventory/adjust", payload));
    setPendingItems(res.remaining);
    setSyncState(res.state);
    if (res.synced > 0 && res.failed === 0) {
      toast.success(
        isTr
          ? `${res.synced} çevrimdışı işlem başarıyla senkronize edildi.`
          : `${res.synced} offline transaction(s) synced.`
      );
      setTimeout(() => setSyncState("online"), 3000);
    } else if (res.failed > 0) {
      toast.error(
        isTr
          ? `${res.failed} işlem senkronize edilemedi. Çakışma/doğrulama detaylarını kontrol edin.`
          : `${res.failed} transaction(s) failed sync. Check conflict/validation details.`
      );
    }
  }, [isTr]);

  useEffect(() => {
    void refreshQueue();
    const unsub = subscribeOfflineQueue(() => {
      void refreshQueue();
    });

    if (typeof window !== "undefined") {
      setSyncState(navigator.onLine ? "online" : "offline");
      const onOnline = () => {
        setSyncState("online");
        void runSync();
      };
      const onOffline = () => {
        setSyncState("offline");
        toast.warning(
          isTr
            ? "Çevrimdışı mod: Sayım ve mal kabul taslakları IndexedDB kuyruğuna kaydedilecek."
            : "Offline mode: Counting and receiving drafts will be queued in IndexedDB."
        );
      };
      window.addEventListener("online", onOnline);
      window.addEventListener("offline", onOffline);

      // Listen for Service Worker updates
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.getRegistration().then((reg) => {
          if (!reg) return;
          if (reg.waiting) setUpdateAvailable(true);
          reg.addEventListener("updatefound", () => {
            const installing = reg.installing;
            if (!installing) return;
            installing.addEventListener("statechange", () => {
              if (installing.state === "installed" && navigator.serviceWorker.controller) {
                setUpdateAvailable(true);
              }
            });
          });
        }).catch(() => {});
      }

      return () => {
        unsub();
        window.removeEventListener("online", onOnline);
        window.removeEventListener("offline", onOffline);
      };
    }
    return unsub;
  }, [refreshQueue, runSync, isTr]);

  const showBar =
    updateAvailable ||
    syncState === "offline" ||
    syncState === "syncing" ||
    syncState === "sync_failed" ||
    syncState === "sync_completed" ||
    pendingItems.length > 0;

  if (!showBar) return null;

  return (
    <div className="space-y-1">
      {updateAvailable && (
        <div className="flex items-center justify-between gap-2 bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white">
          <span className="flex items-center gap-1.5">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            {isTr ? "BayTwin yeni sürümü hazır!" : "A new version of BayTwin is ready!"}
          </span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-md bg-white/20 px-2.5 py-0.5 text-[11px] font-bold hover:bg-white/30"
          >
            {isTr ? "Güncelle" : "Update"}
          </button>
        </div>
      )}

      {syncState === "offline" && (
        <div className="flex items-center justify-between gap-2 bg-amber-500 px-3 py-1.5 text-xs font-bold text-slate-950">
          <span className="flex items-center gap-1.5">
            <WifiOff className="h-3.5 w-3.5 shrink-0" />
            {isTr
              ? `Çevrimdışı Mod${pendingItems.length > 0 ? ` · ${pendingItems.length} bekleyen işlem` : ""}`
              : `Offline Mode${pendingItems.length > 0 ? ` · ${pendingItems.length} queued` : ""}`}
          </span>
        </div>
      )}

      {syncState === "syncing" && (
        <div className="flex items-center gap-2 bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white">
          <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          {isTr ? "Çevrimdışı işlemler senkronize ediliyor..." : "Syncing offline transactions..."}
        </div>
      )}

      {syncState === "sync_failed" && pendingItems.length > 0 && (
        <div className="flex items-center justify-between gap-2 bg-red-600 px-3 py-1.5 text-xs font-semibold text-white">
          <span className="flex items-center gap-1.5">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            {isTr
              ? `${pendingItems.length} işlem senkronize edilemedi`
              : `${pendingItems.length} transaction(s) failed sync`}
          </span>
          <button
            type="button"
            onClick={() => void runSync()}
            className="rounded-md bg-white/20 px-2.5 py-0.5 text-[11px] font-bold hover:bg-white/30"
          >
            {isTr ? "Tekrar Dene" : "Retry"}
          </button>
        </div>
      )}

      {syncState === "sync_completed" && (
        <div className="flex items-center gap-2 bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {isTr ? "Senkronizasyon tamamlandı" : "Sync completed"}
        </div>
      )}

      {syncState === "online" && pendingItems.length > 0 && (
        <div className="flex items-center justify-between gap-2 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-800 border-b border-blue-200">
          <span>
            {isTr
              ? `${pendingItems.length} çevrimdışı işlem gönderilmeyi bekliyor`
              : `${pendingItems.length} offline transaction(s) ready to sync`}
          </span>
          <button
            type="button"
            onClick={() => void runSync()}
            className="rounded-md bg-blue-600 px-2.5 py-0.5 text-[11px] font-bold text-white hover:bg-blue-700"
          >
            {isTr ? "Şimdi Gönder" : "Sync Now"}
          </button>
        </div>
      )}
    </div>
  );
}
