"use client";
import React from "react";
import { Package } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatNumber } from "@/lib/utils";
import type { TwinRack } from "./warehouse-scene";

export function RackInspector({ rack }: { rack: TwinRack | null }) {
  if (!rack) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm">
            <Package className="h-4 w-4 text-blue-400" />
            Rack Inspector
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-center text-sm text-slate-500">Click a rack to inspect its inventory</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-blue-500/30">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center justify-between text-sm">
          <span className="flex items-center gap-2">
            <Package className="h-4 w-4 text-blue-400" />
            Rack {rack.code}
          </span>
          <Badge
            variant={
              rack.status === "normal" ? "success" : rack.status === "warning" ? "warning" : rack.status === "critical" ? "destructive" : "outline"
            }
          >
            {rack.status}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-slate-800/50 p-2">
            <span className="text-slate-400">On Hand</span>
            <p className="text-lg font-bold text-white">{formatNumber(rack.on_hand)}</p>
          </div>
          <div className="rounded-lg bg-slate-800/50 p-2">
            <span className="text-slate-400">Capacity</span>
            <p className="text-lg font-bold text-white">{formatNumber(rack.total_capacity)}</p>
          </div>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full rounded-full"
            style={{ width: `${Math.min(rack.utilization_pct, 100)}%`, backgroundColor: rack.color }}
          />
        </div>
        <p className="text-right text-xs text-slate-400">{rack.utilization_pct}% utilized</p>

        <div className="max-h-64 space-y-2 overflow-y-auto">
          {rack.items.length === 0 ? (
            <p className="text-xs text-slate-500">This rack is empty.</p>
          ) : (
            rack.items.map((it, i) => (
              <div key={`${it.product_id}-${i}`} className="rounded-lg bg-slate-800/40 p-2 text-xs">
                <div className="flex justify-between">
                  <span className="font-mono text-cyan-400">{it.sku}</span>
                  <span className="text-slate-400">{it.bin_code}</span>
                </div>
                <p className="text-slate-200">{it.product_name}</p>
                <p className="text-slate-400">
                  Qty {formatNumber(it.quantity_on_hand)} · Reserved {formatNumber(it.quantity_reserved)} · Available{" "}
                  {formatNumber(it.quantity_available)}
                </p>
                {it.last_movement_at && <p className="text-slate-500">Last movement: {formatDate(it.last_movement_at)}</p>}
              </div>
            ))
          )}
        </div>
      </CardContent>
    </Card>
  );
}
