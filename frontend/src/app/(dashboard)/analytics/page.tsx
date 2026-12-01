"use client";
import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { downloadExport } from "@/lib/download";
import { useLocaleStore } from "@/lib/i18n";
import { formatNumber } from "@/lib/utils";

interface Dash {
  kpis: Record<string, number>;
  daily_movements: { date: string; inbound: number; outbound: number }[];
  warehouse_utilization: { code: string; on_hand: number; capacity: number; utilization_pct: number }[];
}

const tip = { backgroundColor: "#ffffff", border: "1px solid #cbd5e1", borderRadius: 8, color: "#0f172a" };

export default function AnalyticsPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);
  const { data, isLoading } = useQuery<Dash>({ queryKey: ["dashboard"], queryFn: () => api.get("/analytics/dashboard") });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{tr("Analitik", "Analytics")}</h1>
          <p className="text-sm text-slate-500">{tr("Envanter, işlem hacmi ve kapasite analitiği", "Inventory, throughput and capacity analytics")}</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => downloadExport("csv")}><Download className="mr-2 h-4 w-4" />CSV</Button>
          <Button variant="outline" onClick={() => downloadExport("pdf")}><Download className="mr-2 h-4 w-4" />PDF</Button>
        </div>
      </div>

      {isLoading || !data ? (
        <p className="text-slate-500">{tr("Analitik veriler yükleniyor...", "Loading analytics...")}</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[
              [tr("Envanter adedi", "Inventory units"), data.kpis.total_inventory_units],
              [tr("Envanter değeri (USD)", "Inventory value (USD)"), data.kpis.inventory_value_usd],
              [tr("Stok devir hızı", "Turnover"), data.kpis.inventory_turnover],
              [tr("Yavaş hareket eden SKU'lar", "Slow-moving SKUs"), data.kpis.slow_moving_skus],
            ].map(([l, v]) => (
              <Card key={String(l)}>
                <CardContent className="p-4">
                  <p className="text-2xl font-bold text-slate-900">{formatNumber(Number(v ?? 0))}</p>
                  <p className="text-xs text-slate-500">{l}</p>
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>{tr("Giriş vs Çıkış (adet/gün)", "Inbound vs Outbound (units/day)")}</CardTitle></CardHeader>
              <CardContent>
                {data.daily_movements.length === 0 ? <p className="py-10 text-center text-sm text-slate-500">{tr("Hareket verisi yok", "No movement data")}</p> : (
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={data.daily_movements}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="date" tick={{ fill: "#64748b", fontSize: 11 }} />
                      <YAxis tick={{ fill: "#64748b", fontSize: 12 }} />
                      <Tooltip contentStyle={tip} />
                      <Legend />
                      <Bar dataKey="inbound" name={tr("Giriş", "Inbound")} fill="#22c55e" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="outbound" name={tr("Çıkış", "Outbound")} fill="#ef4444" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>{tr("Depoya Göre Kapasite ve Eldeki Stok", "Capacity vs On-hand by Warehouse")}</CardTitle></CardHeader>
              <CardContent>
                {data.warehouse_utilization.length === 0 ? <p className="py-10 text-center text-sm text-slate-500">{tr("Depo yok", "No warehouses")}</p> : (
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={data.warehouse_utilization}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                      <XAxis dataKey="code" tick={{ fill: "#64748b", fontSize: 12 }} />
                      <YAxis tick={{ fill: "#64748b", fontSize: 12 }} />
                      <Tooltip contentStyle={tip} />
                      <Legend />
                      <Bar dataKey="capacity" name={tr("Kapasite", "Capacity")} fill="#94a3b8" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="on_hand" name={tr("Eldeki Stok", "On-hand")} fill="#3b82f6" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
