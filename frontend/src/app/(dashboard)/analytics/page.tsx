"use client";
import React from "react";
import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { downloadExport } from "@/lib/download";
import { formatNumber } from "@/lib/utils";

interface Dash {
  kpis: Record<string, number>;
  daily_movements: { date: string; inbound: number; outbound: number }[];
  warehouse_utilization: { code: string; on_hand: number; capacity: number; utilization_pct: number }[];
}

const tip = { backgroundColor: "#0d1225", border: "1px solid #1e293b", borderRadius: 8, color: "#e2e8f0" };

export default function AnalyticsPage() {
  const { data, isLoading } = useQuery<Dash>({ queryKey: ["dashboard"], queryFn: () => api.get("/analytics/dashboard") });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Analytics</h1>
          <p className="text-sm text-slate-400">Inventory, throughput and capacity analytics</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => downloadExport("csv")}><Download className="mr-2 h-4 w-4" />CSV</Button>
          <Button variant="outline" onClick={() => downloadExport("pdf")}><Download className="mr-2 h-4 w-4" />PDF</Button>
        </div>
      </div>

      {isLoading || !data ? (
        <p className="text-slate-400">Loading analytics...</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[
              ["Inventory units", data.kpis.total_inventory_units],
              ["Inventory value (USD)", data.kpis.inventory_value_usd],
              ["Turnover", data.kpis.inventory_turnover],
              ["Slow-moving SKUs", data.kpis.slow_moving_skus],
            ].map(([l, v]) => (
              <Card key={String(l)}><CardContent className="p-4"><p className="text-2xl font-bold text-white">{formatNumber(Number(v ?? 0))}</p><p className="text-xs text-slate-400">{l}</p></CardContent></Card>
            ))}
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>Inbound vs Outbound (units/day)</CardTitle></CardHeader>
              <CardContent>
                {data.daily_movements.length === 0 ? <p className="py-10 text-center text-sm text-slate-500">No movement data</p> : (
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={data.daily_movements}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="date" tick={{ fill: "#94a3b8", fontSize: 11 }} />
                      <YAxis tick={{ fill: "#94a3b8", fontSize: 12 }} />
                      <Tooltip contentStyle={tip} />
                      <Legend />
                      <Bar dataKey="inbound" fill="#22c55e" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="outbound" fill="#ef4444" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                )}
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle>Capacity vs On-hand by Warehouse</CardTitle></CardHeader>
              <CardContent>
                {data.warehouse_utilization.length === 0 ? <p className="py-10 text-center text-sm text-slate-500">No warehouses</p> : (
                  <ResponsiveContainer width="100%" height={280}>
                    <BarChart data={data.warehouse_utilization}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis dataKey="code" tick={{ fill: "#94a3b8", fontSize: 12 }} />
                      <YAxis tick={{ fill: "#94a3b8", fontSize: 12 }} />
                      <Tooltip contentStyle={tip} />
                      <Legend />
                      <Bar dataKey="capacity" fill="#334155" radius={[4, 4, 0, 0]} />
                      <Bar dataKey="on_hand" fill="#3b82f6" radius={[4, 4, 0, 0]} />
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
