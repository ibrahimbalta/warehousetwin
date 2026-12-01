"use client";
import React from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, FileSpreadsheet, Layers, Archive } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { downloadExport } from "@/lib/download";
import { useLocaleStore } from "@/lib/i18n";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils";

interface Log { id: string; action: string; entity_type?: string | null; ip_address?: string | null; created_at: string }
interface AbcReport { total_inventory_value_usd: number; items: { sku: string; name: string; units: number; value_usd: number; cumulative_pct: number; abc_class: string }[] }
interface DeadStockReport { lookback_days: number; dead_stock_count: number; total_tied_capital_usd: number; items: { sku: string; product_name: string; warehouse_code: string; on_hand: number; tied_capital_usd: number }[] }

export default function ReportsPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);
  const { data: logs = [] } = useQuery<Log[]>({ queryKey: ["audit"], queryFn: () => api.get("/audit-logs") });
  const { data: abc } = useQuery<AbcReport>({ queryKey: ["abc-report"], queryFn: () => api.get("/wms/reports/abc-analysis") });
  const { data: dead } = useQuery<DeadStockReport>({ queryKey: ["dead-stock"], queryFn: () => api.get("/wms/reports/dead-stock") });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{tr("Raporlar", "Reports")}</h1>
        <p className="text-sm text-slate-500">
          {tr("Operasyonel raporlar, ABC envanter sınıflandırması, ölü stok ve denetim kaydı dışa aktarımı", "Export operational reports, ABC inventory classification, dead stock & audit trail")}
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base text-slate-900"><FileSpreadsheet className="h-4 w-4 text-emerald-600" />{tr("Envanter Raporu (CSV)", "Inventory Report (CSV)")}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-slate-500">{tr("UTC oluşturma zaman damgası ile depo, göz ve SKU bazında tüm bakiyeler.", "Every balance by warehouse, bin and SKU with UTC generation timestamp.")}</p>
            <Button onClick={() => downloadExport("csv")}>{tr("CSV İndir", "Download CSV")}</Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base text-slate-900"><FileText className="h-4 w-4 text-red-600" />{tr("Operasyon Raporu (PDF)", "Operations Report (PDF)")}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-slate-500">{tr("Son 30 günün yönetici KPI özeti.", "Executive KPI summary for the last 30 days.")}</p>
            <Button onClick={() => downloadExport("pdf")}>{tr("PDF İndir", "Download PDF")}</Button>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base text-slate-900">
              <span className="flex items-center gap-2"><Layers className="h-4 w-4 text-blue-600" />{tr("ABC Envanter Sınıflandırması", "ABC Inventory Classification")}</span>
              {abc && <Badge variant="outline">{formatCurrency(abc.total_inventory_value_usd)}</Badge>}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {!abc || abc.items.length === 0 ? <p className="p-6 text-center text-sm text-slate-500">{tr("Envanter değerleme verisi yok.", "No inventory valuation data.")}</p> : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>SKU</TableHead>
                    <TableHead>{tr("Sınıf", "Class")}</TableHead>
                    <TableHead>{tr("Değer", "Value")}</TableHead>
                    <TableHead>{tr("Küm. %", "Cum %")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {abc.items.slice(0, 10).map((it) => (
                    <TableRow key={it.sku}>
                      <TableCell className="font-mono font-medium text-blue-700">{it.sku}</TableCell>
                      <TableCell><Badge variant={it.abc_class === "A" ? "success" : it.abc_class === "B" ? "warning" : "outline"}>{it.abc_class}</Badge></TableCell>
                      <TableCell>{formatCurrency(it.value_usd)}</TableCell>
                      <TableCell>{it.cumulative_pct}%</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base text-slate-900">
              <span className="flex items-center gap-2"><Archive className="h-4 w-4 text-amber-600" />{tr("Ölü Stok", "Dead Stock")} ({dead?.lookback_days ?? 60}{tr("g", "d")})</span>
              {dead && <Badge variant="warning">{formatCurrency(dead.total_tied_capital_usd)} {tr("bağlı", "tied")}</Badge>}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {!dead || dead.items.length === 0 ? <p className="p-6 text-center text-sm text-slate-500">{tr("Ölü stok tespit edilmedi.", "No dead stock detected.")}</p> : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>SKU</TableHead>
                    <TableHead>{tr("Depo", "Warehouse")}</TableHead>
                    <TableHead>{tr("Eldeki", "On Hand")}</TableHead>
                    <TableHead>{tr("Bağlı Sermaye", "Tied Capital")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {dead.items.slice(0, 10).map((d, i) => (
                    <TableRow key={`${d.sku}-${i}`}>
                      <TableCell className="font-mono font-medium text-blue-700">{d.sku}</TableCell>
                      <TableCell>{d.warehouse_code}</TableCell>
                      <TableCell>{formatNumber(d.on_hand)}</TableCell>
                      <TableCell>{formatCurrency(d.tied_capital_usd)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base text-slate-900">{tr("Denetim Kaydı", "Audit Log")}</CardTitle></CardHeader>
        <CardContent className="p-0">
          {logs.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">{tr("Denetim kaydı yok.", "No audit entries.")}</p> : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tr("Zaman", "Time")}</TableHead>
                  <TableHead>{tr("İşlem", "Action")}</TableHead>
                  <TableHead>{tr("Varlık", "Entity")}</TableHead>
                  <TableHead>IP</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="text-xs text-slate-500">{formatDate(l.created_at)}</TableCell>
                    <TableCell className="font-mono font-medium text-blue-700">{l.action}</TableCell>
                    <TableCell>{l.entity_type ?? "—"}</TableCell>
                    <TableCell className="text-xs text-slate-500">{l.ip_address ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
