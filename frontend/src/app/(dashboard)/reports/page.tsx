"use client";
import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, FileSpreadsheet, Layers, Archive, History, Search, ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { downloadExport } from "@/lib/download";
import { useLocaleStore } from "@/lib/i18n";
import { useAuthStore, canViewFinancials } from "@/lib/auth-store";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils";

interface MovementItem {
  id: string;
  sku: string;
  product_name?: string;
  warehouse_code?: string;
  bin_code: string;
  movement_type: string;
  quantity_delta: number;
  balance_after: number;
  reason?: string | null;
  created_at: string;
}
interface AbcReport { total_inventory_value_usd: number; items: { sku: string; name: string; units: number; value_usd: number; cumulative_pct: number; abc_class: string }[] }
interface DeadStockReport { lookback_days: number; dead_stock_count: number; total_tied_capital_usd: number; items: { sku: string; product_name: string; warehouse_code: string; on_hand: number; tied_capital_usd: number }[] }

export default function ReportsPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);
  const { organizations, activeOrgId } = useAuthStore();
  const activeOrg = organizations.find((o) => o.id === activeOrgId) || organizations[0];
  const showFinancials = canViewFinancials(activeOrg?.role);
  const [tab, setTab] = useState<"history" | "reports">("history");
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | "in" | "out">("all");

  const { data: movements = [] } = useQuery<MovementItem[]>({
    queryKey: ["inventory-movements-history"],
    queryFn: () => api.get("/inventory/movements?limit=150"),
  });
  const { data: abc } = useQuery<AbcReport>({ queryKey: ["abc-report"], queryFn: () => api.get("/wms/reports/abc-analysis") });
  const { data: dead } = useQuery<DeadStockReport>({ queryKey: ["dead-stock"], queryFn: () => api.get("/wms/reports/dead-stock") });

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movements.filter((m) => {
      if (typeFilter === "in" && m.quantity_delta <= 0) return false;
      if (typeFilter === "out" && m.quantity_delta >= 0) return false;
      if (!q) return true;
      return (
        m.sku.toLowerCase().includes(q) ||
        (m.product_name && m.product_name.toLowerCase().includes(q)) ||
        m.bin_code.toLowerCase().includes(q) ||
        (m.reason && m.reason.toLowerCase().includes(q))
      );
    });
  }, [movements, search, typeFilter]);

  const totalIn = movements.filter((m) => m.quantity_delta > 0).reduce((s, m) => s + m.quantity_delta, 0);
  const totalOut = movements.filter((m) => m.quantity_delta < 0).reduce((s, m) => s + Math.abs(m.quantity_delta), 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{tr("Geçmiş & Raporlar", "History & Reports")}</h1>
          <p className="text-sm text-slate-500">
            {tr("Tüm stok giriş-çıkış hareketleri, ölü stok analizi ve Excel / PDF çıktıları", "All stock movements, dead stock analysis, and Excel / PDF exports")}
          </p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" onClick={() => downloadExport("csv")}>
            <FileSpreadsheet className="mr-1.5 h-4 w-4 text-emerald-600" />
            {tr("Excel / CSV İndir", "Export CSV")}
          </Button>
          <Button size="sm" onClick={() => downloadExport("pdf")}>
            <FileText className="mr-1.5 h-4 w-4" />
            {tr("PDF Rapor İndir", "Download PDF")}
          </Button>
        </div>
      </div>

      {/* 4 BoxHero Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {showFinancials && (
          <Card>
            <CardContent className="pt-4">
              <p className="text-xs text-slate-500">{tr("Toplam Stok Değeri", "Total Stock Value")}</p>
              <p className="mt-1 text-xl font-bold text-slate-900">{formatCurrency(abc?.total_inventory_value_usd ?? 0)}</p>
            </CardContent>
          </Card>
        )}
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-emerald-700">{tr("Son Hareketler: Giriş", "Recent In")}</p>
            <p className="mt-1 text-xl font-bold text-emerald-700">+{formatNumber(totalIn)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-blue-700">{tr("Son Hareketler: Çıkış", "Recent Out")}</p>
            <p className="mt-1 text-xl font-bold text-blue-700">-{formatNumber(totalOut)}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <p className="text-xs text-amber-700">{tr("Hareketsiz (Ölü) Stok", "Dead Stock")}</p>
            <p className="mt-1 text-xl font-bold text-amber-800">{dead?.dead_stock_count ?? 0} {tr("ürün", "items")}</p>
          </CardContent>
        </Card>
      </div>

      {/* Clean 2-Tab Switcher */}
      <div className="flex gap-2 border-b border-slate-200 pb-3">
        <Button size="sm" variant={tab === "history" ? "default" : "outline"} onClick={() => setTab("history")}>
          <History className="mr-1.5 h-4 w-4" />
          {tr("Hareket Geçmişi", "Movement History")} ({movements.length})
        </Button>
        <Button size="sm" variant={tab === "reports" ? "default" : "outline"} onClick={() => setTab("reports")}>
          <Layers className="mr-1.5 h-4 w-4" />
          {tr("ABC & Ölü Stok Analizi", "ABC & Dead Stock Analysis")}
        </Button>
      </div>

      {tab === "history" ? (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="relative w-full sm:w-72">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={tr("Ürün, SKU, raf veya not ara...", "Search item, SKU, bin, or note...")}
                  className="h-9 pl-9 text-xs"
                />
              </div>
              <div className="flex gap-1.5">
                <Button size="sm" variant={typeFilter === "all" ? "default" : "outline"} className="h-8 text-xs" onClick={() => setTypeFilter("all")}>
                  {tr("Hepsi", "All")}
                </Button>
                <Button size="sm" variant={typeFilter === "in" ? "default" : "outline"} className="h-8 text-xs" onClick={() => setTypeFilter("in")}>
                  <ArrowDownToLine className="mr-1 h-3.5 w-3.5 text-emerald-600" />{tr("Giriş", "In")}
                </Button>
                <Button size="sm" variant={typeFilter === "out" ? "default" : "outline"} className="h-8 text-xs" onClick={() => setTypeFilter("out")}>
                  <ArrowUpFromLine className="mr-1 h-3.5 w-3.5 text-blue-600" />{tr("Çıkış", "Out")}
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {filteredMovements.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-400">{tr("Henüz stok hareketi yok.", "No stock movements recorded yet.")}</p>
            ) : (
              <>
                {/* Native Mobile Movement Cards */}
                <div className="divide-y divide-slate-100 md:hidden">
                  {filteredMovements.map((m) => {
                    const isPositive = m.quantity_delta > 0;
                    return (
                      <div key={m.id} className="flex items-start justify-between gap-3 p-3.5">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <Badge variant={isPositive ? "success" : "default"} className="text-[10px]">
                              {isPositive ? tr("Giriş", "In") : tr("Çıkış", "Out")}
                            </Badge>
                            <span className="font-mono text-xs font-bold text-slate-900">{m.sku}</span>
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">{m.bin_code}</span>
                          </div>
                          {m.reason && <p className="mt-1 truncate text-xs text-slate-600">{m.reason}</p>}
                          <p className="mt-0.5 text-[10px] text-slate-400">{formatDate(m.created_at)}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className={`text-sm font-extrabold ${isPositive ? "text-emerald-700" : "text-blue-700"}`}>
                            {isPositive ? "+" : ""}{formatNumber(m.quantity_delta)}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {tr("Kalan", "Bal")}: {formatNumber(m.balance_after)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>{tr("Tarih", "Date")}</TableHead>
                        <TableHead>{tr("İşlem", "Type")}</TableHead>
                        <TableHead>SKU</TableHead>
                        <TableHead>{tr("Raf", "Bin")}</TableHead>
                        <TableHead>{tr("Miktar", "Qty")}</TableHead>
                        <TableHead>{tr("Kalan", "Balance")}</TableHead>
                        <TableHead>{tr("Not / Açıklama", "Note")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredMovements.map((m) => {
                        const isPositive = m.quantity_delta > 0;
                        return (
                          <TableRow key={m.id}>
                            <TableCell className="text-xs text-slate-500">{formatDate(m.created_at)}</TableCell>
                            <TableCell>
                              <Badge variant={isPositive ? "success" : "default"} className="text-[10px]">
                                {isPositive ? tr("Giriş", "In") : tr("Çıkış", "Out")}
                              </Badge>
                            </TableCell>
                            <TableCell className="font-mono text-xs font-semibold text-slate-900">{m.sku}</TableCell>
                            <TableCell className="font-mono text-xs text-slate-600">{m.bin_code}</TableCell>
                            <TableCell className={`font-bold ${isPositive ? "text-emerald-700" : "text-blue-700"}`}>
                              {isPositive ? "+" : ""}{formatNumber(m.quantity_delta)}
                            </TableCell>
                            <TableCell className="font-mono text-xs">{formatNumber(m.balance_after)}</TableCell>
                            <TableCell className="max-w-[220px] truncate text-xs text-slate-500">{m.reason || "—"}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </>
            )}
          </CardContent>
        </Card>
      ) : (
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
                    {dead.items.slice(0, 10).map((it, i) => (
                      <TableRow key={`${it.sku}-${i}`}>
                        <TableCell className="font-mono font-medium text-amber-700">{it.sku}</TableCell>
                        <TableCell>{it.warehouse_code}</TableCell>
                        <TableCell>{formatNumber(it.on_hand)}</TableCell>
                        <TableCell>{formatCurrency(it.tied_capital_usd)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
