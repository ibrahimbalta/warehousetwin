"use client";
import React from "react";
import { Package } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useLocaleStore } from "@/lib/i18n";
import { formatDate, formatNumber } from "@/lib/utils";
import type { TwinRack } from "./warehouse-scene";

export function RackInspector({ rack }: { rack: TwinRack | null }) {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);

  const statusLabel = (s: string) => {
    if (!isTr) return s;
    const map: Record<string, string> = {
      normal: "normal",
      warning: "uyarı",
      critical: "kritik",
      empty: "boş",
    };
    return map[s] ?? s;
  };

  if (!rack) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm text-slate-900">
            <Package className="h-4 w-4 text-blue-600" />
            {tr("Raf Denetçisi", "Rack Inspector")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-center text-sm text-slate-500">
            {tr("Envanterini incelemek için bir rafa tıklayın", "Click a rack to inspect its inventory")}
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-blue-200">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center justify-between text-sm text-slate-900">
          <span className="flex items-center gap-2">
            <Package className="h-4 w-4 text-blue-600" />
            {tr("Raf", "Rack")} {rack.code}
          </span>
          <Badge
            variant={
              rack.status === "normal" ? "success" : rack.status === "warning" ? "warning" : rack.status === "critical" ? "destructive" : "outline"
            }
          >
            {statusLabel(rack.status)}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
            <span className="text-slate-500">{tr("Eldeki", "On Hand")}</span>
            <p className="text-lg font-bold text-slate-900">{formatNumber(rack.on_hand)}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
            <span className="text-slate-500">{tr("Kapasite", "Capacity")}</span>
            <p className="text-lg font-bold text-slate-900">{formatNumber(rack.total_capacity)}</p>
          </div>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full"
            style={{ width: `${Math.min(rack.utilization_pct, 100)}%`, backgroundColor: rack.color }}
          />
        </div>
        <p className="text-right text-xs text-slate-500">
          {isTr ? `%${rack.utilization_pct} dolu` : `${rack.utilization_pct}% utilized`}
        </p>

        <div className="max-h-64 space-y-2 overflow-y-auto">
          {rack.items.length === 0 ? (
            <p className="text-xs text-slate-500">{tr("Bu raf boş.", "This rack is empty.")}</p>
          ) : (
            rack.items.map((it, i) => (
              <div key={`${it.product_id}-${i}`} className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs">
                <div className="flex justify-between">
                  <span className="font-mono font-medium text-blue-700">{it.sku}</span>
                  <span className="text-slate-500">{it.bin_code}</span>
                </div>
                <p className="font-medium text-slate-800">{it.product_name}</p>
                <p className="text-slate-600">
                  {tr("Miktar", "Qty")} {formatNumber(it.quantity_on_hand)} · {tr("Ayrılmış", "Reserved")} {formatNumber(it.quantity_reserved)} · {tr("Kullanılabilir", "Available")}{" "}
                  {formatNumber(it.quantity_available)}
                </p>
                {it.last_movement_at && <p className="text-slate-500">{tr("Son hareket:", "Last movement:")} {formatDate(it.last_movement_at)}</p>}
              </div>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}
