"use client";
import React, { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Package, Upload, ArrowRightLeft, Search, Download, Plus, AlertTriangle, FileSpreadsheet, ShoppingBag, CheckCircle2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, ApiError } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";
import { formatDate, formatNumber } from "@/lib/utils";

interface BalanceItem {
  id: string;
  warehouse_id?: string;
  sku: string;
  product_name: string;
  warehouse_code: string;
  bin_code: string;
  min_stock?: number;
  batch_number?: string | null;
  expires_on?: string | null;
  quantity_on_hand: number;
  quantity_reserved: number;
  quantity_available: number;
}

interface MovementItem {
  id: string;
  sku: string;
  movement_type: string;
  quantity_delta: number;
  balance_after: number;
  reason?: string;
  created_at: string;
}

interface WarehouseItem { id: string; code: string; name: string }
interface ProductItem { id: string; sku: string; name: string; unit: string }
interface BinItem { id: string; code: string }
interface ReplenishmentItem {
  product_id: string;
  sku: string;
  product_name: string;
  unit: string;
  available_qty: number;
  min_stock: number;
  reorder_point: number;
  suggested_order_qty: number;
  uom_hint?: string | null;
  unit_cost: number;
  estimated_cost: number;
  urgency: "CRITICAL" | "WARNING";
}
interface ReplenishmentPlan {
  total_items: number;
  critical_count: number;
  total_estimated_cost: number;
  items: ReplenishmentItem[];
}

export default function InventoryPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (t: string, e: string) => (isTr ? t : e);
  const qc = useQueryClient();

  const [file, setFile] = useState<File | null>(null);
  const [importResult, setImportResult] = useState<{ success_count: number; failed_count: number; duplicate_count: number } | null>(null);
  const [search, setSearch] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);

  // Quick Stock In/Out Modal state
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickError, setQuickError] = useState("");
  const [quickForm, setQuickForm] = useState({
    movement_type: "receipt" as "receipt" | "issue" | "adjustment",
    warehouse_id: "",
    bin_id: "",
    product_id: "",
    quantity: "10",
    batch_number: "",
    expires_on: "",
    reason: "",
  });

  const movementTypeLabel = (t: string) => {
    if (!isTr) return t;
    const map: Record<string, string> = {
      receipt: "Mal Kabul",
      receive: "Mal Kabul",
      issue: "Çıkış",
      adjustment: "Düzeltme",
      transfer: "Transfer",
      return: "İade",
      pick: "Toplama",
      putaway: "Yerleştirme",
    };
    return map[t] ?? t;
  };

  const { data: balances = [], isLoading: balLoading } = useQuery<BalanceItem[]>({
    queryKey: ["inventory-balances"],
    queryFn: () => api.get("/inventory/balances"),
  });

  const { data: movements = [], isLoading: movLoading } = useQuery<MovementItem[]>({
    queryKey: ["inventory-movements"],
    queryFn: () => api.get("/inventory/movements"),
  });

  const { data: warehouses = [] } = useQuery<WarehouseItem[]>({
    queryKey: ["warehouses"],
    queryFn: () => api.get("/warehouses"),
  });

  const { data: products = [] } = useQuery<ProductItem[]>({
    queryKey: ["products"],
    queryFn: () => api.get("/products"),
  });

  const { data: replenishmentPlan, isLoading: repLoading } = useQuery<ReplenishmentPlan>({
    queryKey: ["replenishment-plan"],
    queryFn: () => api.get("/inventory/replenishment-plan"),
  });

  const [poCreatedMsg, setPoCreatedMsg] = useState("");
  const createPoMutation = useMutation({
    mutationFn: () => {
      const targetWh = activeWhId || warehouses[0]?.id;
      if (!targetWh || !replenishmentPlan || replenishmentPlan.items.length === 0) {
        throw new Error(tr("Sipariş oluşturulacak kritik ürün veya depo bulunamadı.", "No critical items or warehouse found."));
      }
      return api.post<{ order_number: string; line_count: number }>("/inventory/replenishment-plan/create-po", {
        warehouse_id: targetWh,
        supplier_name: isTr ? "Otomatik İkmal Tedarikçisi" : "Auto Replenishment Supplier",
        lines: replenishmentPlan.items.slice(0, 50).map((it) => ({
          product_id: it.product_id,
          quantity: it.suggested_order_qty,
        })),
      });
    },
    onSuccess: (res) => {
      setPoCreatedMsg(
        isTr
          ? `Tedarik siparişi oluşturuldu: ${res.order_number} (${res.line_count} kalem). Siparişler ekranından takip edebilirsiniz.`
          : `Purchase order created: ${res.order_number} (${res.line_count} lines). Track it under Orders.`
      );
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
  });

  const activeWhId = quickForm.warehouse_id || warehouses[0]?.id || "";
  const { data: bins = [] } = useQuery<BinItem[]>({
    queryKey: ["warehouse-bins", activeWhId],
    queryFn: () => api.get(`/warehouses/${activeWhId}/bins`),
    enabled: !!activeWhId && quickOpen,
  });

  const filteredBalances = useMemo(() => {
    const q = search.trim().toLowerCase();
    return balances.filter((b) => {
      if (lowStockOnly && b.min_stock !== undefined && b.quantity_available >= b.min_stock) return false;
      if (!q) return true;
      return (
        b.sku.toLowerCase().includes(q) ||
        b.product_name.toLowerCase().includes(q) ||
        b.warehouse_code.toLowerCase().includes(q) ||
        b.bin_code.toLowerCase().includes(q) ||
        (b.batch_number && b.batch_number.toLowerCase().includes(q))
      );
    });
  }, [balances, search, lowStockOnly]);

  const quickAdjustMutation = useMutation({
    mutationFn: () => {
      const qty = Number(quickForm.quantity);
      if (!activeWhId || !quickForm.product_id || !quickForm.bin_id || !qty) {
        throw new Error(tr("Lütfen depo, raf, ürün ve miktar seçin.", "Please select warehouse, bin, product, and quantity."));
      }
      return api.post("/inventory/adjust", {
        warehouse_id: activeWhId,
        product_id: quickForm.product_id,
        bin_id: quickForm.bin_id,
        movement_type: quickForm.movement_type,
        quantity_delta: quickForm.movement_type === "issue" ? -Math.abs(qty) : qty,
        batch_number: quickForm.batch_number.trim() || null,
        expires_on: quickForm.expires_on.trim() || null,
        reason: quickForm.reason.trim() || (isTr ? "Hızlı stok işlemi" : "Quick stock action"),
      });
    },
    onSuccess: () => {
      setQuickError("");
      setQuickOpen(false);
      setQuickForm((prev) => ({ ...prev, quantity: "10", batch_number: "", expires_on: "", reason: "" }));
      qc.invalidateQueries({ queryKey: ["inventory-balances"] });
      qc.invalidateQueries({ queryKey: ["inventory-movements"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["digital-twin"] });
    },
    onError: (e: unknown) => {
      setQuickError(e instanceof ApiError ? e.message : e instanceof Error ? e.message : tr("İşlem başarısız", "Action failed"));
    },
  });

  const importMutation = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error(tr("Dosya seçilmedi", "No file selected"));
      const fd = new FormData();
      fd.append("entity", "products");
      fd.append("file", file);
      return api.upload<{ success_count: number; failed_count: number; duplicate_count: number }>("/inventory/import", fd);
    },
    onSuccess: (res) => {
      setImportResult(res);
      qc.invalidateQueries({ queryKey: ["inventory-balances"] });
      qc.invalidateQueries({ queryKey: ["products"] });
    },
  });

  const exportBalancesCsv = () => {
    const header = "sku,product_name,warehouse,bin,batch,expires_on,on_hand,reserved,available\n";
    const rows = filteredBalances
      .map(
        (b) =>
          `"${b.sku}","${b.product_name.replace(/"/g, '""')}","${b.warehouse_code}","${b.bin_code}","${b.batch_number ?? ""}","${b.expires_on ?? ""}",${b.quantity_on_hand},${b.quantity_reserved},${b.quantity_available}`
      )
      .join("\n");
    const blob = new Blob(["\uFEFF" + header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "baytwin-envanter.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadImportTemplate = () => {
    const sample =
      "sku,name,unit,min_stock,reorder_point,unit_cost\n" +
      "SKU-1001,Koli Bantı 45mm,ADET,50,100,18.50\n" +
      "SKU-1002,Streç Film 300m,RULO,20,40,145.00\n" +
      "SKU-1003,Euro Palet 80x120,ADET,15,30,320.00\n";
    const blob = new Blob(["\uFEFF" + sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "baytwin-urun-sablonu.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{tr("Envanter", "Inventory")}</h1>
          <p className="text-sm text-slate-500">
            {tr(
              "Gerçek zamanlı bakiyeler, hızlı stok giriş/çıkış, hareket defteri ve Excel/CSV aktarımı",
              "Real-time balances, quick stock in/out, movement ledger, and Excel/CSV import/export"
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" onClick={exportBalancesCsv} disabled={filteredBalances.length === 0}>
            <Download className="mr-2 h-4 w-4" />
            {tr("CSV / Excel İndir", "Export CSV")}
          </Button>
          <Dialog open={quickOpen} onOpenChange={setQuickOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                {tr("Hızlı Stok Giriş / Çıkış", "Quick Stock In / Out")}
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{tr("Hızlı Stok Giriş / Çıkış", "Quick Stock In / Out")}</DialogTitle>
              </DialogHeader>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  quickAdjustMutation.mutate();
                }}
                className="mt-3 space-y-3"
              >
                {quickError && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs text-red-700">{quickError}</div>
                )}
                <div className="grid grid-cols-3 gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-1">
                  {(
                    [
                      ["receipt", tr("+ Stok Giriş", "+ Stock In")],
                      ["issue", tr("- Stok Çıkış", "- Stock Out")],
                      ["adjustment", tr("± Düzeltme", "± Adjust")],
                    ] as const
                  ).map(([mt, lbl]) => (
                    <button
                      key={mt}
                      type="button"
                      onClick={() => setQuickForm({ ...quickForm, movement_type: mt })}
                      className={`rounded-md py-1.5 text-xs font-semibold transition ${
                        quickForm.movement_type === mt ? "bg-zinc-950 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      {lbl}
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-slate-600">{tr("Depo", "Warehouse")}</label>
                    <Select value={activeWhId} onValueChange={(v) => setQuickForm({ ...quickForm, warehouse_id: v, bin_id: "" })}>
                      <SelectTrigger><SelectValue placeholder={tr("Depo seçin", "Select warehouse")} /></SelectTrigger>
                      <SelectContent>
                        {warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.code} — {w.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-600">{tr("Raf / Lokasyon", "Bin / Location")}</label>
                    <Select value={quickForm.bin_id} onValueChange={(v) => setQuickForm({ ...quickForm, bin_id: v })}>
                      <SelectTrigger><SelectValue placeholder={tr("Raf seçin", "Select bin")} /></SelectTrigger>
                      <SelectContent>
                        {bins.slice(0, 120).map((b) => <SelectItem key={b.id} value={b.id}>{b.code}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-600">{tr("Ürün", "Product")}</label>
                  <Select value={quickForm.product_id} onValueChange={(v) => setQuickForm({ ...quickForm, product_id: v })}>
                    <SelectTrigger><SelectValue placeholder={tr("Ürün seçin", "Select product")} /></SelectTrigger>
                    <SelectContent>
                      {products.map((p) => <SelectItem key={p.id} value={p.id}>{p.sku} — {p.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="text-xs font-medium text-slate-600">{tr("Miktar", "Quantity")}</label>
                    <Input type="number" step="any" value={quickForm.quantity} onChange={(e) => setQuickForm({ ...quickForm, quantity: e.target.value })} required />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-600">{tr("Parti No (opsiyonel)", "Batch (opt)")}</label>
                    <Input value={quickForm.batch_number} onChange={(e) => setQuickForm({ ...quickForm, batch_number: e.target.value })} placeholder="LOT-01" />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-slate-600">{tr("SKT (opsiyonel)", "Expiry (opt)")}</label>
                    <Input type="date" value={quickForm.expires_on} onChange={(e) => setQuickForm({ ...quickForm, expires_on: e.target.value })} />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-medium text-slate-600">{tr("Açıklama / Neden (Hızlı Seçim)", "Reason / Quick Tag")}</label>
                  <div className="mb-1.5 mt-1 flex flex-wrap gap-1">
                    {[
                      { tr: "Kırık / Hasarlı (Fire)", en: "Damaged / Scrap", type: "issue" as const },
                      { tr: "Müşteri İadesi (Satılabilir)", en: "Customer Return (RMA)", type: "receipt" as const },
                      { tr: "SKT Geçti / İmha", en: "Expired / Disposal", type: "issue" as const },
                      { tr: "Tedarikçi Mal Kabulü", en: "Supplier Receipt", type: "receipt" as const },
                    ].map((tag) => (
                      <button
                        key={tag.en}
                        type="button"
                        onClick={() => setQuickForm({ ...quickForm, movement_type: tag.type, reason: isTr ? tag.tr : tag.en })}
                        className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[10px] font-medium text-slate-700 hover:border-blue-400 hover:bg-blue-50"
                      >
                        {isTr ? tag.tr : tag.en}
                      </button>
                    ))}
                  </div>
                  <Input value={quickForm.reason} onChange={(e) => setQuickForm({ ...quickForm, reason: e.target.value })} placeholder={tr("örn. Tedarikçi teslimatı veya satış çıkışı", "e.g. Supplier delivery or customer dispatch")} />
                </div>

                <Button type="submit" className="w-full" disabled={quickAdjustMutation.isPending}>
                  {quickAdjustMutation.isPending ? tr("Kaydediliyor...", "Saving...") : tr("Stok İşlemini Kaydet (3D İkiz Güncellenir)", "Save Stock Action (Updates 3D Twin)")}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <Tabs defaultValue="balances">
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <TabsList className="w-full justify-start overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:w-auto">
            <TabsTrigger value="balances" className="shrink-0">
              <Package className="mr-1.5 h-4 w-4" />
              {tr("Bakiyeler", "Balances")} ({filteredBalances.length})
            </TabsTrigger>
            <TabsTrigger value="movements" className="shrink-0">
              <ArrowRightLeft className="mr-1.5 h-4 w-4" />
              {tr("Hareketler", "Ledger")}
            </TabsTrigger>
            <TabsTrigger value="import" className="shrink-0">
              <Upload className="mr-1.5 h-4 w-4" />
              {tr("Excel İçe Aktar", "Excel Import")}
            </TabsTrigger>
            <TabsTrigger value="replenishment" className="shrink-0">
              <ShoppingBag className="mr-1.5 h-4 w-4" />
              {tr("İkmal", "Replenish")}
              {replenishmentPlan && replenishmentPlan.total_items > 0 && (
                <Badge variant="destructive" className="ml-1.5 text-[10px]">
                  {replenishmentPlan.total_items}
                </Badge>
              )}
            </TabsTrigger>
          </TabsList>

          <div className="flex w-full items-center gap-2 sm:w-auto">
            <div className="relative flex-1 sm:w-56 sm:flex-none">
              <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr("SKU, ürün, raf veya parti ara...", "Search SKU, product, bin...")}
                className="h-9 pl-8 text-xs"
              />
            </div>
            <Button
              size="sm"
              variant={lowStockOnly ? "destructive" : "outline"}
              onClick={() => setLowStockOnly((v) => !v)}
              className="h-9 shrink-0 text-xs"
            >
              <AlertTriangle className="mr-1 h-3.5 w-3.5" />
              {tr("Kritik", "Low")}
            </Button>
          </div>
        </div>

        <TabsContent value="balances">
          <Card>
            <CardContent className="p-0">
              {balLoading ? (
                <div className="p-8 text-center text-slate-500">{tr("Bakiyeler yükleniyor...", "Loading balances...")}</div>
              ) : filteredBalances.length === 0 ? (
                <div className="p-12 text-center text-slate-500">
                  {tr("Eşleşen envanter bakiyesi bulunamadı.", "No matching inventory balances found.")}
                </div>
              ) : (
                <>
                  {/* Native Mobile App Card List */}
                  <div className="divide-y divide-slate-100 md:hidden">
                    {filteredBalances.map((b) => {
                      const isLow = b.min_stock !== undefined && b.quantity_available < b.min_stock;
                      return (
                        <div key={b.id} className="flex items-start justify-between gap-3 p-3.5">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="font-mono text-xs font-bold text-blue-700">{b.sku}</span>
                              <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
                                {b.bin_code}
                              </span>
                            </div>
                            <p className="mt-0.5 truncate text-sm font-semibold text-slate-900">{b.product_name}</p>
                            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-500">
                              <span>{b.warehouse_code}</span>
                              {b.batch_number && <span className="font-mono">Lot: {b.batch_number}</span>}
                              {b.expires_on && <span className="font-mono">SKT: {b.expires_on}</span>}
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <Badge variant={b.quantity_available <= 0 || isLow ? "destructive" : "success"} className="text-xs font-bold">
                              {formatNumber(b.quantity_available)}
                            </Badge>
                            <p className="mt-1 text-[10px] text-slate-400">
                              {tr("Mevcut", "On Hand")}: {formatNumber(b.quantity_on_hand)}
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
                          <TableHead>SKU</TableHead>
                          <TableHead>{tr("Ürün", "Product")}</TableHead>
                          <TableHead>{tr("Depo", "Warehouse")}</TableHead>
                          <TableHead>{tr("Raf", "Bin")}</TableHead>
                          <TableHead>{tr("Parti / SKT", "Batch / Expiry")}</TableHead>
                          <TableHead>{tr("Mevcut", "On Hand")}</TableHead>
                          <TableHead>{tr("Rezerve", "Reserved")}</TableHead>
                          <TableHead>{tr("Kullanılabilir", "Available")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {filteredBalances.map((b) => {
                          const isLow = b.min_stock !== undefined && b.quantity_available < b.min_stock;
                          return (
                            <TableRow key={b.id}>
                              <TableCell className="font-mono text-blue-700">{b.sku}</TableCell>
                              <TableCell className="font-medium text-slate-900">{b.product_name}</TableCell>
                              <TableCell>{b.warehouse_code}</TableCell>
                              <TableCell className="font-mono">{b.bin_code}</TableCell>
                              <TableCell className="font-mono text-xs text-slate-500">
                                {b.batch_number || "—"} {b.expires_on ? `· ${b.expires_on}` : ""}
                              </TableCell>
                              <TableCell>{formatNumber(b.quantity_on_hand)}</TableCell>
                              <TableCell>{formatNumber(b.quantity_reserved)}</TableCell>
                              <TableCell>
                                <Badge variant={b.quantity_available <= 0 || isLow ? "destructive" : "success"}>
                                  {formatNumber(b.quantity_available)}
                                </Badge>
                              </TableCell>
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
        </TabsContent>

        <TabsContent value="movements">
          <Card>
            <CardContent className="p-0">
              {movLoading ? (
                <div className="p-8 text-center text-slate-500">{tr("Hareket defteri yükleniyor...", "Loading ledger...")}</div>
              ) : movements.length === 0 ? (
                <div className="p-12 text-center text-slate-500">
                  {tr("Henüz envanter hareketi yok.", "No inventory movements yet.")}
                </div>
              ) : (
                <>
                  {/* Native Mobile Movement Cards */}
                  <div className="divide-y divide-slate-100 md:hidden">
                    {movements.map((m) => (
                      <div key={m.id} className="flex items-start justify-between gap-3 p-3.5">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <Badge variant={m.movement_type === "receipt" || m.movement_type === "receive" ? "success" : m.movement_type === "issue" ? "destructive" : "default"} className="text-[10px]">
                              {movementTypeLabel(m.movement_type)}
                            </Badge>
                            <span className="font-mono text-xs font-bold text-blue-700">{m.sku}</span>
                          </div>
                          {m.reason && <p className="mt-1 truncate text-xs text-slate-600">{m.reason}</p>}
                          <p className="mt-0.5 text-[10px] text-slate-400">{formatDate(m.created_at)}</p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className={`text-sm font-extrabold ${m.quantity_delta >= 0 ? "text-emerald-600" : "text-red-600"}`}>
                            {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                          </p>
                          <p className="text-[10px] text-slate-400">
                            {tr("Kalan", "Bal")}: {formatNumber(m.balance_after)}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden md:block">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>{tr("Tür", "Type")}</TableHead>
                          <TableHead>SKU</TableHead>
                          <TableHead>{tr("Değişim", "Delta")}</TableHead>
                          <TableHead>{tr("Sonraki Bakiye", "Balance After")}</TableHead>
                          <TableHead>{tr("Neden", "Reason")}</TableHead>
                          <TableHead>{tr("Zaman Damgası", "Timestamp")}</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {movements.map((m) => (
                          <TableRow key={m.id}>
                            <TableCell>
                              <Badge variant={m.movement_type === "receipt" || m.movement_type === "receive" ? "success" : m.movement_type === "issue" ? "destructive" : "default"}>
                                {movementTypeLabel(m.movement_type)}
                              </Badge>
                            </TableCell>
                            <TableCell className="font-mono text-blue-700">{m.sku}</TableCell>
                            <TableCell className={m.quantity_delta >= 0 ? "font-medium text-emerald-600" : "font-medium text-red-600"}>
                              {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                            </TableCell>
                            <TableCell>{formatNumber(m.balance_after)}</TableCell>
                            <TableCell className="text-slate-500">{m.reason || "—"}</TableCell>
                            <TableCell className="text-xs text-slate-500">{formatDate(m.created_at)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="import">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2">
              <CardTitle>{tr("Ürün İçe Aktar (CSV / XLSX)", "Import Products (CSV / XLSX)")}</CardTitle>
              <Button variant="outline" size="sm" onClick={downloadImportTemplate}>
                <FileSpreadsheet className="mr-2 h-4 w-4 text-emerald-600" />
                {tr("Örnek CSV Şablonu İndir", "Download Sample CSV Template")}
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-slate-500">
                {tr(
                  "ERP sisteminiz yoksa bile Excel listenizi örnek şablona yapıştırıp tek tıkla yüzlerce ürünü sisteme aktarabilirsiniz.",
                  "Even without an ERP, paste your Excel list into the sample template to bulk-import hundreds of products in one click."
                )}
              </p>
              <Input type="file" accept=".csv,.xlsx" onChange={(e) => setFile(e.target.files?.[0] || null)} />
              <Button onClick={() => importMutation.mutate()} disabled={!file || importMutation.isPending}>
                {importMutation.isPending ? tr("İçe aktarılıyor...", "Importing...") : tr("İçe Aktarmayı Başlat", "Run Import")}
              </Button>
              {importResult && (
                <div className="flex gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
                  <span className="font-medium text-emerald-700">
                    {tr("Başarılı", "Success")}: {importResult.success_count}
                  </span>
                  <span className="font-medium text-amber-700">
                    {tr("Yinelenen", "Duplicates")}: {importResult.duplicate_count}
                  </span>
                  <span className="font-medium text-red-700">
                    {tr("Başarısız", "Failed")}: {importResult.failed_count}
                  </span>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="replenishment">
          <Card>
            <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-3">
              <div>
                <CardTitle>{tr("Otomatik İkmal & Satın Alma Önerisi", "Auto-Replenishment & Purchase Order Plan")}</CardTitle>
                <p className="mt-1 text-xs text-slate-500">
                  {tr(
                    "Minimum stok veya yeniden sipariş eşiğinin altına düşen tüm ürünler canlı bakiyelerden otomatik hesaplanır.",
                    "Automatically calculated from live balances vs. min stock & reorder points across all active products."
                  )}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {replenishmentPlan && replenishmentPlan.total_items > 0 && (
                  <Button onClick={() => createPoMutation.mutate()} disabled={createPoMutation.isPending}>
                    <ShoppingBag className="mr-2 h-4 w-4" />
                    {createPoMutation.isPending
                      ? tr("Sipariş Oluşturuluyor...", "Creating PO...")
                      : tr(`Tek Tıkla Tedarik Siparişi Oluştur (${replenishmentPlan.total_items})`, `Create Purchase Order (${replenishmentPlan.total_items})`)}
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {poCreatedMsg && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  {poCreatedMsg}
                </div>
              )}
              {repLoading ? (
                <div className="p-8 text-center text-slate-500">{tr("İkmal planı hesaplanıyor...", "Calculating replenishment plan...")}</div>
              ) : !replenishmentPlan || replenishmentPlan.items.length === 0 ? (
                <div className="p-10 text-center text-sm text-emerald-700">
                  {tr("Harika! Şu an kritik veya yeniden sipariş seviyesinin altında ürün bulunmuyor.", "All active products are above reorder thresholds.")}
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{tr("Aciliyet", "Urgency")}</TableHead>
                      <TableHead>SKU</TableHead>
                      <TableHead>{tr("Ürün", "Product")}</TableHead>
                      <TableHead>{tr("Mevcut / Eşik", "Avail / Threshold")}</TableHead>
                      <TableHead>{tr("Önerilen Sipariş", "Suggested Order")}</TableHead>
                      <TableHead>{tr("Tahmini Tutar", "Est. Cost")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {replenishmentPlan.items.map((it) => (
                      <TableRow key={it.product_id}>
                        <TableCell>
                          <Badge variant={it.urgency === "CRITICAL" ? "destructive" : "warning"}>
                            {it.urgency === "CRITICAL" ? tr("KRİTİK", "CRITICAL") : tr("UYARI", "WARNING")}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-blue-700">{it.sku}</TableCell>
                        <TableCell className="font-medium text-slate-900">{it.product_name}</TableCell>
                        <TableCell className="text-xs">
                          <b>{formatNumber(it.available_qty)}</b> / {formatNumber(Math.max(it.reorder_point, it.min_stock))} {it.unit}
                        </TableCell>
                        <TableCell>
                          <span className="font-bold text-slate-900">
                            {formatNumber(it.suggested_order_qty)} {it.unit}
                          </span>
                          {it.uom_hint && (
                            <span className="ml-1.5 rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                              ≈ {it.uom_hint}
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-xs">${formatNumber(Math.round(it.estimated_cost))}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
