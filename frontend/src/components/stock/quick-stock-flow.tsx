"use client";

import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  CheckCircle2,
  Minus,
  Package,
  Plus,
  Search,
  Trash2,
  AlertTriangle,
  Printer,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, ApiError } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";
import { useActivePacks } from "@/lib/use-active-packs";
import { formatNumber } from "@/lib/utils";

interface WarehouseItem {
  id: string;
  code: string;
  name: string;
}
interface BinItem {
  id: string;
  code: string;
}
interface ProductItem {
  id: string;
  sku: string;
  name: string;
  barcode?: string | null;
  unit?: string | null;
  min_stock?: number;
  units_per_pack?: number | null;
  pack_unit_name?: string | null;
}
interface BalanceItem {
  product_id: string;
  warehouse_id: string;
  bin_id: string;
  quantity_on_hand: number;
}

interface CartRow {
  product: ProductItem;
  qty: number;
  packMultiplier: number;
  batchNumber: string;
  expiresOn: string;
}

export function QuickStockFlow({ mode }: { mode: "in" | "out" }) {
  const qc = useQueryClient();
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);
  const isIn = mode === "in";
  const { hasFefoExpiry, hasAutomotiveOem, hasEcommerceWave } = useActivePacks();

  const [selectedWhId, setSelectedWhId] = useState("");
  const [selectedBinId, setSelectedBinId] = useState("");
  const [search, setSearch] = useState("");
  const [note, setNote] = useState("");
  const [cart, setCart] = useState<CartRow[]>([]);
  const [lastReceipt, setLastReceipt] = useState<{
    docNo: string;
    warehouseName: string;
    binCode: string;
    note: string;
    createdAt: string;
    rows: CartRow[];
  } | null>(null);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const { data: warehouses = [] } = useQuery<WarehouseItem[]>({
    queryKey: ["warehouses"],
    queryFn: () => api.get("/warehouses"),
  });
  const whId = selectedWhId || warehouses[0]?.id || "";

  const { data: bins = [] } = useQuery<BinItem[]>({
    queryKey: ["warehouse-bins", whId],
    queryFn: () => api.get(`/warehouses/${whId}/bins`),
    enabled: !!whId,
  });
  const binId = selectedBinId || bins[0]?.id || "";

  const { data: products = [] } = useQuery<ProductItem[]>({
    queryKey: ["products"],
    queryFn: () => api.get("/products"),
  });

  const { data: balances = [] } = useQuery<BalanceItem[]>({
    queryKey: ["inventory-balances"],
    queryFn: () => api.get("/inventory/balances"),
  });

  const stockByProduct = useMemo(() => {
    const map: Record<string, number> = {};
    for (const b of balances) {
      if (!whId || b.warehouse_id === whId) {
        map[b.product_id] = (map[b.product_id] || 0) + Number(b.quantity_on_hand || 0);
      }
    }
    return map;
  }, [balances, whId]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products.slice(0, 40);
    return products
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.sku.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q))
      )
      .slice(0, 40);
  }, [products, search]);

  const addToCart = (prod: ProductItem) => {
    setSuccessMsg("");
    setErrorMsg("");
    setCart((prev) => {
      const idx = prev.findIndex((r) => r.product.id === prod.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [...prev, { product: prod, qty: 1, packMultiplier: 1, batchNumber: "", expiresOn: "" }];
    });
  };

  const updateQty = (pid: string, qty: number) => {
    setCart((prev) =>
      prev.map((r) => (r.product.id === pid ? { ...r, qty: Math.max(1, qty) } : r))
    );
  };

  const updatePackMultiplier = (pid: string, packMultiplier: number) => {
    setCart((prev) =>
      prev.map((r) => (r.product.id === pid ? { ...r, packMultiplier: Math.max(1, packMultiplier) } : r))
    );
  };

  const removeFromCart = (pid: string) => {
    setCart((prev) => prev.filter((r) => r.product.id !== pid));
  };

  const totalUnits = cart.reduce((s, r) => s + r.qty * r.packMultiplier, 0);

  const commitAll = useMutation({
    mutationFn: async () => {
      if (!whId || !binId) throw new Error(tr("Lütfen depo ve raf seçin.", "Please select a warehouse and bin."));
      if (cart.length === 0) throw new Error(tr("Lütfen en az bir ürün ekleyin.", "Please add at least one product."));
      for (const row of cart) {
        const effectiveUnits = row.qty * row.packMultiplier;
        // For stock out, prefer a bin that actually holds this product if user didn't pick a specific bin
        let useBin = binId;
        if (!isIn) {
          const holding = balances.find(
            (b) => b.warehouse_id === whId && b.product_id === row.product.id && b.quantity_on_hand >= effectiveUnits
          );
          if (holding) useBin = holding.bin_id;
        }
        const packSuffix =
          row.packMultiplier > 1
            ? ` (${row.qty} × ${row.packMultiplier} = ${effectiveUnits} ${row.product.unit || "ADET"})`
            : "";
        await api.post("/inventory/adjust", {
          warehouse_id: whId,
          product_id: row.product.id,
          bin_id: useBin,
          movement_type: isIn ? "receipt" : "issue",
          quantity_delta: effectiveUnits,
          batch_number: row.batchNumber.trim() || undefined,
          expires_on: row.expiresOn || undefined,
          reason: (note.trim() || (isIn ? "Hızlı Stok Girişi" : "Hızlı Stok Çıkışı")) + packSuffix,
        });
      }
    },
    onSuccess: () => {
      const count = cart.length;
      const units = totalUnits;
      const whName = warehouses.find((w) => w.id === whId)?.name || whId;
      const bCode = bins.find((b) => b.id === binId)?.code || binId;
      setLastReceipt({
        docNo: `${isIn ? "MK" : "SV"}-${Date.now().toString().slice(-6)}`,
        warehouseName: whName,
        binCode: bCode,
        note: note.trim(),
        createdAt: new Date().toLocaleString(),
        rows: [...cart],
      });
      setCart([]);
      setNote("");
      setErrorMsg("");
      setSuccessMsg(
        isIn
          ? tr(`✓ ${count} ürün (+${formatNumber(units)} adet) stoğa ve 3D rafa işlendi.`, `✓ ${count} items (+${formatNumber(units)} units) received into stock.`)
          : tr(`✓ ${count} ürün (-${formatNumber(units)} adet) stoktan düşüldü.`, `✓ ${count} items (-${formatNumber(units)} units) issued from stock.`)
      );
      qc.invalidateQueries({ queryKey: ["inventory-balances"] });
      qc.invalidateQueries({ queryKey: ["inventory-movements"] });
      qc.invalidateQueries({ queryKey: ["digital-twin"] });
      qc.invalidateQueries({ queryKey: ["executive-report"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
    },
    onError: (e: unknown) => {
      setSuccessMsg("");
      setErrorMsg(e instanceof ApiError ? e.message : e instanceof Error ? e.message : tr("İşlem başarısız.", "Operation failed."));
    },
  });

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            {isIn ? (
              <ArrowDownToLine className="h-6 w-6 text-emerald-600" />
            ) : (
              <ArrowUpFromLine className="h-6 w-6 text-blue-600" />
            )}
            {isIn ? tr("Stok Giriş", "Stock In") : tr("Stok Çıkış", "Stock Out")}
          </h1>
          <p className="text-sm text-slate-500">
            {isIn
              ? tr("Ürünleri seçin, adedi yazın ve tek tıkla deponuza ekleyin.", "Pick items, enter quantities, and add to stock in one click.")
              : tr("Sevk edilen veya satılan ürünleri seçin, tek tıkla stoktan düşün.", "Pick dispatched or sold items and deduct from stock in one click.")}
          </p>
        </div>

        {/* Warehouse & Bin Quick Pickers */}
        <div className="flex flex-wrap items-center gap-2">
          <Select value={whId} onValueChange={(v) => { setSelectedWhId(v); setSelectedBinId(""); }}>
            <SelectTrigger className="h-9 w-48 bg-white text-xs font-medium">
              <SelectValue placeholder={tr("Depo seçin", "Select warehouse")} />
            </SelectTrigger>
            <SelectContent>
              {warehouses.map((w) => (
                <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={binId} onValueChange={setSelectedBinId}>
            <SelectTrigger className="h-9 w-44 bg-white font-mono text-xs">
              <SelectValue placeholder={tr("Raf seçin", "Select bin")} />
            </SelectTrigger>
            <SelectContent>
              {bins.slice(0, 60).map((b) => (
                <SelectItem key={b.id} value={b.id}>{b.code}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Active Industry Pack Live Rule Banner */}
      {(hasFefoExpiry || hasAutomotiveOem || hasEcommerceWave) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-blue-200 bg-blue-50/70 px-3.5 py-2 text-xs text-blue-900">
          <div className="flex flex-wrap items-center gap-2 font-medium">
            {hasFefoExpiry && (
              <Badge variant="success" className="text-[10px]">
                {tr("SKT & FEFO Kilidi Devrede", "Expiry & FEFO Lock Active")}
              </Badge>
            )}
            {hasAutomotiveOem && (
              <Badge variant="outline" className="border-blue-300 bg-white text-[10px] text-blue-800">
                {tr("Otomotiv OEM / Muadil Modu", "Automotive OEM Mode")}
              </Badge>
            )}
            {hasEcommerceWave && (
              <Badge variant="outline" className="border-purple-300 bg-white text-[10px] text-purple-800">
                {tr("E-Ticaret & RMA Modu", "E-Commerce & RMA Mode")}
              </Badge>
            )}
          </div>
          {hasEcommerceWave && isIn && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 bg-white text-[11px]"
              onClick={() => setNote(tr("Müşteri İadesi (RMA)", "Customer Return (RMA)"))}
            >
              {tr("↩️ İade (RMA) Olarak İşaretle", "↩️ Mark as Return (RMA)")}
            </Button>
          )}
        </div>
      )}

      {successMsg && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
            <span>{successMsg}</span>
          </div>
          {lastReceipt && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 border-emerald-300 bg-white text-xs font-bold text-emerald-800 hover:bg-emerald-100"
              onClick={() => {
                const win = window.open("", "_blank", "width=760,height=680");
                if (!win) return;
                const title = isIn ? tr("MAL KABUL FİŞİ", "GOODS RECEIPT SLIP") : tr("SEVKİYAT / TESLİM İRSALİYESİ", "DISPATCH / DELIVERY NOTE");
                const rowsHtml = lastReceipt.rows
                  .map((r, i) => {
                    const eff = r.qty * r.packMultiplier;
                    const packTxt = r.packMultiplier > 1 ? `${r.qty} × ${r.packMultiplier}` : `${r.qty}`;
                    return `<tr>
                      <td style="padding:8px;border:1px solid #cbd5e1">${i + 1}</td>
                      <td style="padding:8px;border:1px solid #cbd5e1;font-family:monospace;font-weight:700">${r.product.sku}</td>
                      <td style="padding:8px;border:1px solid #cbd5e1">${r.product.name}</td>
                      <td style="padding:8px;border:1px solid #cbd5e1;font-family:monospace">${r.batchNumber || "—"}${r.expiresOn ? " / " + r.expiresOn : ""}</td>
                      <td style="padding:8px;border:1px solid #cbd5e1;text-align:right">${packTxt}</td>
                      <td style="padding:8px;border:1px solid #cbd5e1;text-align:right;font-weight:700">${eff} ${r.product.unit || "ADET"}</td>
                    </tr>`;
                  })
                  .join("");
                const grandTotal = lastReceipt.rows.reduce((s, r) => s + r.qty * r.packMultiplier, 0);
                win.document.write(`<html><head><title>${title} — ${lastReceipt.docNo}</title></head>
                  <body style="font-family:Inter,Arial,sans-serif;padding:28px;color:#0f172a">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #0f172a;padding-bottom:12px;margin-bottom:16px">
                      <div>
                        <div style="font-size:12px;font-weight:800;letter-spacing:1.5px;color:#2563eb">BAYTWIN WMS</div>
                        <h1 style="margin:4px 0 0;font-size:20px">${title}</h1>
                      </div>
                      <div style="text-align:right;font-size:12px">
                        <div><b>${tr("Belge No:", "Doc No:")}</b> ${lastReceipt.docNo}</div>
                        <div><b>${tr("Tarih:", "Date:")}</b> ${lastReceipt.createdAt}</div>
                        <div><b>${tr("Depo / Raf:", "Warehouse / Bin:")}</b> ${lastReceipt.warehouseName} / ${lastReceipt.binCode}</div>
                      </div>
                    </div>
                    ${lastReceipt.note ? `<p style="font-size:12px;background:#f8fafc;padding:8px 12px;border-radius:6px;border:1px solid #e2e8f0"><b>${tr("Not:", "Note:")}</b> ${lastReceipt.note}</p>` : ""}
                    <table style="width:100%;border-collapse:collapse;font-size:12px;margin-top:12px">
                      <thead>
                        <tr style="background:#f1f5f9">
                          <th style="padding:8px;border:1px solid #cbd5e1;text-align:left">#</th>
                          <th style="padding:8px;border:1px solid #cbd5e1;text-align:left">SKU</th>
                          <th style="padding:8px;border:1px solid #cbd5e1;text-align:left">${tr("Ürün Adı", "Product")}</th>
                          <th style="padding:8px;border:1px solid #cbd5e1;text-align:left">${tr("Parti / SKT", "Batch / Expiry")}</th>
                          <th style="padding:8px;border:1px solid #cbd5e1;text-align:right">${tr("Paket", "Pack")}</th>
                          <th style="padding:8px;border:1px solid #cbd5e1;text-align:right">${tr("Toplam Adet", "Total Units")}</th>
                        </tr>
                      </thead>
                      <tbody>${rowsHtml}</tbody>
                      <tfoot>
                        <tr style="background:#f8fafc;font-weight:800">
                          <td colspan="5" style="padding:8px;border:1px solid #cbd5e1;text-align:right">${tr("GENEL TOPLAM", "GRAND TOTAL")}</td>
                          <td style="padding:8px;border:1px solid #cbd5e1;text-align:right">${grandTotal}</td>
                        </tr>
                      </tfoot>
                    </table>
                    <div style="display:flex;justify-content:space-between;margin-top:48px;font-size:12px">
                      <div style="width:42%;border-top:1px solid #64748b;padding-top:8px;text-align:center">${tr("Teslim Eden (Ad Soyad / İmza)", "Delivered By (Name / Signature)")}</div>
                      <div style="width:42%;border-top:1px solid #64748b;padding-top:8px;text-align:center">${tr("Teslim Alan (Ad Soyad / İmza)", "Received By (Name / Signature)")}</div>
                    </div>
                    <script>window.onload=function(){window.print();}</script>
                  </body></html>`);
                win.document.close();
              }}
            >
              <Printer className="h-3.5 w-3.5" />
              {tr("İrsaliye / Fiş Yazdır", "Print Receipt Slip")}
            </Button>
          )}
        </div>
      )}
      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
          <AlertTriangle className="h-5 w-5 shrink-0 text-red-600" />
          {errorMsg}
        </div>
      )}

      {/* 2-Column BoxHero Layout: Left = Product Picker, Right = Live Cart */}
      <div className="grid gap-5 lg:grid-cols-12">
        {/* LEFT: Instant Search + Product List */}
        <Card className="lg:col-span-7">
          <CardHeader className="pb-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && filteredProducts.length === 1) {
                    e.preventDefault();
                    addToCart(filteredProducts[0]);
                    setSearch("");
                  }
                }}
                placeholder={tr("Ürün adı, SKU veya barkod okutun...", "Search product name, SKU, or scan barcode...")}
                className="h-10 pl-9 text-sm"
              />
            </div>
          </CardHeader>
          <CardContent className="max-h-[560px] space-y-2 overflow-y-auto pt-0">
            {filteredProducts.length === 0 ? (
              <p className="py-10 text-center text-sm text-slate-400">
                {tr("Eşleşen ürün bulunamadı.", "No matching products found.")}
              </p>
            ) : (
              filteredProducts.map((p) => {
                const curStock = stockByProduct[p.id] || 0;
                const isLow = (p.min_stock ?? 0) > 0 && curStock < (p.min_stock ?? 0);
                const inCart = cart.find((c) => c.product.id === p.id);
                return (
                  <div
                    key={p.id}
                    onClick={() => addToCart(p)}
                    className={`flex cursor-pointer items-center justify-between rounded-xl border p-3 transition ${
                      inCart
                        ? "border-blue-400 bg-blue-50/50"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600">
                        <Package className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{p.name}</p>
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="font-mono">{p.sku}</span>
                          {isLow && <Badge variant="destructive" className="text-[10px]">{tr("Kritik", "Low")}</Badge>}
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <div className="text-right">
                        <p className="text-sm font-bold text-slate-900">{formatNumber(curStock)}</p>
                        <p className="text-[10px] text-slate-400">{p.unit || "ADET"}</p>
                      </div>
                      <Button type="button" size="sm" variant={inCart ? "default" : "outline"} className="h-8 px-2.5 text-xs">
                        <Plus className="mr-1 h-3.5 w-3.5" />
                        {inCart ? `${inCart.qty}` : tr("Ekle", "Add")}
                      </Button>
                    </div>
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>

        {/* RIGHT: BoxHero Transaction Cart */}
        <Card className="flex flex-col lg:col-span-5">
          <CardHeader className="border-b border-slate-100 pb-3">
            <CardTitle className="flex items-center justify-between text-base">
              <span>{isIn ? tr("Giriş Listesi", "Stock In List") : tr("Çıkış Listesi", "Stock Out List")}</span>
              <Badge variant={isIn ? "success" : "default"}>
                {cart.length} {tr("kalem", "items")} · {isIn ? "+" : "-"}{formatNumber(totalUnits)}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col justify-between gap-4 pt-4">
            {cart.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center py-12 text-center text-slate-400">
                <Package className="mb-2 h-10 w-10 opacity-40" />
                <p className="text-sm font-medium text-slate-500">
                  {tr("Soldaki listeden ürün seçin", "Click items on the left to add")}
                </p>
                <p className="mt-1 text-xs">
                  {tr("Birden fazla ürünü tek seferde kaydedebilirsiniz.", "You can submit multiple products at once.")}
                </p>
              </div>
            ) : (
              <div className="max-h-[360px] space-y-2.5 overflow-y-auto pr-1">
                {cart.map((row) => (
                  <div key={row.product.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">{row.product.name}</p>
                        <p className="font-mono text-[11px] text-slate-500">{row.product.sku}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeFromCart(row.product.id)}
                        className="text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          className="h-8 w-8 bg-white"
                          onClick={() => updateQty(row.product.id, row.qty - 1)}
                        >
                          <Minus className="h-3.5 w-3.5" />
                        </Button>
                        <Input
                          type="number"
                          min={1}
                          value={row.qty}
                          onChange={(e) => updateQty(row.product.id, Number(e.target.value) || 1)}
                          className="h-8 w-16 bg-white text-center font-bold"
                        />
                        <Button
                          type="button"
                          size="icon"
                          variant="outline"
                          className="h-8 w-8 bg-white"
                          onClick={() => updateQty(row.product.id, row.qty + 1)}
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </Button>
                        <select
                          aria-label={tr("Birim", "Unit")}
                          value={row.packMultiplier}
                          onChange={(e) => updatePackMultiplier(row.product.id, Number(e.target.value) || 1)}
                          className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800 outline-none focus:border-blue-500"
                        >
                          <option value={1}>{row.product.unit || tr("Adet", "Unit")} (×1)</option>
                          {row.product.units_per_pack && row.product.units_per_pack > 1 && ![6, 12, 24, 48].includes(row.product.units_per_pack) && (
                            <option value={row.product.units_per_pack}>
                              {row.product.pack_unit_name || tr("Koli", "Box")} (×{row.product.units_per_pack})
                            </option>
                          )}
                          <option value={6}>{tr("Paket", "Pack")} (×6)</option>
                          <option value={12}>{tr("Koli", "Box")} (×12)</option>
                          <option value={24}>{tr("Koli", "Box")} (×24)</option>
                          <option value={48}>{tr("Palet", "Pallet")} (×48)</option>
                        </select>
                        {row.packMultiplier > 1 && (
                          <span className="rounded-md bg-blue-50 px-1.5 py-0.5 text-[11px] font-bold text-blue-700">
                            = {formatNumber(row.qty * row.packMultiplier)} {row.product.unit || tr("adet", "pcs")}
                          </span>
                        )}
                      </div>
                      {isIn && (
                        <div className="flex items-center gap-1.5">
                          {hasFefoExpiry && (
                            <Input
                              value={row.batchNumber}
                              onChange={(e) =>
                                setCart((prev) =>
                                  prev.map((r) => (r.product.id === row.product.id ? { ...r, batchNumber: e.target.value } : r))
                                )
                              }
                              placeholder={tr("Parti No", "Batch No")}
                              className="h-8 w-24 bg-white font-mono text-xs"
                            />
                          )}
                          <Input
                            type="date"
                            value={row.expiresOn}
                            onChange={(e) =>
                              setCart((prev) =>
                                prev.map((r) => (r.product.id === row.product.id ? { ...r, expiresOn: e.target.value } : r))
                              )
                            }
                            title={tr("SKT Tarihi", "Expiry Date")}
                            className={`h-8 w-36 bg-white text-xs ${hasFefoExpiry ? "border-emerald-400 ring-1 ring-emerald-200" : ""}`}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-3 border-t border-slate-100 pt-3">
              <Input
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={
                  isIn
                    ? tr("Not / Tedarikçi / İrsaliye No (opsiyonel)", "Note / Supplier / Waybill No (optional)")
                    : tr("Not / Müşteri / Sipariş No (opsiyonel)", "Note / Customer / Order No (optional)")
                }
                className="h-9 text-xs"
              />
              <Button
                type="button"
                disabled={cart.length === 0 || commitAll.isPending}
                onClick={() => commitAll.mutate()}
                className={`h-11 w-full text-sm font-bold text-white ${
                  isIn ? "bg-emerald-600 hover:bg-emerald-700" : "bg-blue-600 hover:bg-blue-700"
                }`}
              >
                {commitAll.isPending
                  ? tr("Kaydediliyor...", "Saving...")
                  : isIn
                    ? tr(`✓ Stok Girişini Tamamla (+${formatNumber(totalUnits)} Adet)`, `✓ Confirm Stock In (+${formatNumber(totalUnits)})`)
                    : tr(`✓ Stok Çıkışını Tamamla (-${formatNumber(totalUnits)} Adet)`, `✓ Confirm Stock Out (-${formatNumber(totalUnits)})`)}
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
