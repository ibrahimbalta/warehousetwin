"use client";
import React, { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Boxes, Plus, Search, Download, Printer } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";
import { formatCurrency } from "@/lib/utils";
import { LabelPrinterDialog, type PrintableLabel } from "@/components/shared/label-printer-dialog";

interface UomConv {
  unit: string;
  factor: number;
}

interface ProductItem {
  id: string;
  sku: string;
  name: string;
  barcode?: string | null;
  unit: string;
  min_stock: number;
  reorder_point: number;
  unit_cost?: number;
  selling_price?: number | null;
  supplier_name?: string | null;
  oem_codes?: string[];
  variant_info?: string | null;
  uom_conversions?: UomConv[];
}

export default function ProductsPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (t: string, e: string) => (isTr ? t : e);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [printLabels, setPrintLabels] = useState<PrintableLabel[] | null>(null);
  const [search, setSearch] = useState("");
  const [form, setForm] = useState({
    sku: "",
    name: "",
    unit: "ADET",
    min_stock: "10",
    reorder_point: "20",
    unit_cost: "25",
    selling_price: "",
    supplier_name: "",
    oem_codes: "",
    variant_info: "",
    pack_unit: "",
    pack_factor: "",
  });

  const { data: products = [], isLoading } = useQuery<ProductItem[]>({
    queryKey: ["products"],
    queryFn: () => api.get("/products"),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => {
      const oems = (p.oem_codes ?? []).join(" ").toLowerCase();
      return (
        p.sku.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.unit.toLowerCase().includes(q) ||
        oems.includes(q) ||
        (p.variant_info && p.variant_info.toLowerCase().includes(q))
      );
    });
  }, [products, search]);

  const exportCsv = () => {
    const header = "sku,name,unit,oem_codes,variant_info,min_stock,reorder_point,unit_cost\n";
    const rows = filtered
      .map(
        (p) =>
          `"${p.sku}","${p.name.replace(/"/g, '""')}","${p.unit}","${(p.oem_codes ?? []).join(";")}","${(p.variant_info ?? "").replace(/"/g, '""')}",${p.min_stock},${p.reorder_point},${p.unit_cost ?? 0}`
      )
      .join("\n");
    const blob = new Blob(["\uFEFF" + header + rows], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "baytwin-urunler.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const toLabel = (p: ProductItem): PrintableLabel => ({
    code: p.barcode || p.sku,
    title: p.name,
    subtitle: [p.variant_info, (p.oem_codes ?? []).slice(0, 2).join(" / ")].filter(Boolean).join(" · ") || p.unit,
    meta: `SKU: ${p.sku} · ${p.unit}`,
  });

  const createMutation = useMutation({
    mutationFn: () => {
      const oemList = form.oem_codes
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const uoms =
        form.pack_unit.trim() && Number(form.pack_factor) > 0
          ? [{ unit: form.pack_unit.trim().toUpperCase(), factor: Number(form.pack_factor) }]
          : [];
      return api.post("/products", {
        sku: form.sku,
        name: form.name,
        unit: form.unit,
        min_stock: Number(form.min_stock),
        reorder_point: Number(form.reorder_point),
        unit_cost: Number(form.unit_cost),
        selling_price: form.selling_price ? Number(form.selling_price) : null,
        supplier_name: form.supplier_name.trim() || null,
        oem_codes: oemList,
        variant_info: form.variant_info.trim() || null,
        uom_conversions: uoms,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["products"] });
      setOpen(false);
      setForm({
        sku: "",
        name: "",
        unit: "ADET",
        min_stock: "10",
        reorder_point: "20",
        unit_cost: "25",
        selling_price: "",
        supplier_name: "",
        oem_codes: "",
        variant_info: "",
        pack_unit: "",
        pack_factor: "",
      });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900">{tr("Ürünler", "Products")}</h1>
            <Badge variant="outline">{products.length}</Badge>
          </div>
          <p className="text-sm text-slate-500">
            {tr(
              "SKU kataloğu, OEM/muadil kodlar, varyant/ton bilgisi, çoklu birim dönüşümü ve barkod etiketleme",
              "SKU catalog, OEM/equivalent codes, variants, multi-UoM conversions, and barcode labels"
            )}
          </p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tr("SKU, ürün, OEM kod veya varyant ara...", "Search SKU, name, OEM, variant...")}
              className="pl-8"
            />
          </div>
          <Button variant="outline" onClick={() => setPrintLabels(filtered.map(toLabel))} disabled={filtered.length === 0}>
            <Printer className="mr-2 h-4 w-4" />
            {tr("Etiket Yazdır", "Print Labels")}
          </Button>
          <Button variant="outline" onClick={exportCsv} disabled={filtered.length === 0}>
            <Download className="mr-2 h-4 w-4" />
            {tr("CSV İndir", "Export CSV")}
          </Button>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button>
                <Plus className="mr-2 h-4 w-4" />
                {tr("Yeni Ürün", "New Product")}
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{tr("Ürün Oluştur", "Create Product")}</DialogTitle>
              </DialogHeader>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createMutation.mutate();
                }}
                className="mt-3 space-y-3"
              >
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    placeholder={tr("SKU (örn. FLT-001)", "SKU (e.g. FLT-001)")}
                    value={form.sku}
                    onChange={(e) => setForm({ ...form, sku: e.target.value })}
                    required
                  />
                  <Input
                    placeholder={tr("Temel Birim (ADET, M2, KG)", "Base Unit (EA, M2, KG)")}
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    required
                  />
                </div>
                <Input
                  placeholder={tr("Ürün Adı", "Product Name")}
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                />
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    placeholder={tr("OEM / Muadil Kodlar (virgülle)", "OEM / Equiv. Codes (comma-sep)")}
                    value={form.oem_codes}
                    onChange={(e) => setForm({ ...form, oem_codes: e.target.value })}
                  />
                  <Input
                    placeholder={tr("Varyant / Ton / Beden (örn. Beden:L)", "Variant / Caliber (e.g. Size:L)")}
                    value={form.variant_info}
                    onChange={(e) => setForm({ ...form, variant_info: e.target.value })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                  <Input
                    placeholder={tr("Üst Birim (örn. KOLI, PALET)", "Pack Unit (e.g. BOX, PALLET)")}
                    value={form.pack_unit}
                    onChange={(e) => setForm({ ...form, pack_unit: e.target.value })}
                    className="bg-white"
                  />
                  <Input
                    type="number"
                    step="any"
                    placeholder={tr("1 Üst Birim = ? Temel Birim", "1 Pack = ? Base Units")}
                    value={form.pack_factor}
                    onChange={(e) => setForm({ ...form, pack_factor: e.target.value })}
                    className="bg-white"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Input
                    placeholder={tr("Tedarikçi Adı (opsiyonel)", "Supplier Name (opt)")}
                    value={form.supplier_name}
                    onChange={(e) => setForm({ ...form, supplier_name: e.target.value })}
                  />
                  <Input
                    type="number"
                    step="0.01"
                    placeholder={tr("Satış Fiyatı (opsiyonel)", "Selling Price (opt)")}
                    value={form.selling_price}
                    onChange={(e) => setForm({ ...form, selling_price: e.target.value })}
                  />
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <Input
                    type="number"
                    placeholder={tr("Min. Stok", "Min Stock")}
                    value={form.min_stock}
                    onChange={(e) => setForm({ ...form, min_stock: e.target.value })}
                  />
                  <Input
                    type="number"
                    placeholder={tr("Yeniden Sipariş", "Reorder Pt")}
                    value={form.reorder_point}
                    onChange={(e) => setForm({ ...form, reorder_point: e.target.value })}
                  />
                  <Input
                    type="number"
                    step="0.01"
                    placeholder={tr("Birim Maliyet", "Unit Cost")}
                    value={form.unit_cost}
                    onChange={(e) => setForm({ ...form, unit_cost: e.target.value })}
                  />
                </div>
                <Button type="submit" className="w-full" disabled={createMutation.isPending}>
                  {createMutation.isPending ? tr("Kaydediliyor...", "Saving...") : tr("Ürünü Kaydet", "Save Product")}
                </Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      <LabelPrinterDialog
        open={printLabels !== null}
        onOpenChange={(v) => { if (!v) setPrintLabels(null); }}
        title={tr("Ürün Barkod Etiketleri", "Product Barcode Labels")}
        isTr={isTr}
        labels={printLabels ?? []}
      />

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-slate-500">{tr("Ürünler yükleniyor...", "Loading products...")}</div>
          ) : filtered.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-12 text-slate-500">
              <Boxes className="h-10 w-10 text-slate-400" />
              <p>{tr("Eşleşen ürün bulunamadı.", "No matching products found.")}</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>SKU</TableHead>
                  <TableHead>{tr("Ad & Varyant", "Name & Variant")}</TableHead>
                  <TableHead>{tr("OEM / Muadil", "OEM / Equiv.")}</TableHead>
                  <TableHead>{tr("Birim & Dönüşüm", "Unit & UoM")}</TableHead>
                  <TableHead>{tr("Min / Sipariş", "Min / Reorder")}</TableHead>
                  <TableHead>{tr("Maliyet", "Cost")}</TableHead>
                  <TableHead className="text-right">{tr("Etiket", "Label")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-blue-700">{p.sku}</TableCell>
                    <TableCell>
                      <p className="font-medium text-slate-900">{p.name}</p>
                      {p.variant_info && <p className="text-[11px] text-slate-500">{p.variant_info}</p>}
                    </TableCell>
                    <TableCell>
                      {p.oem_codes && p.oem_codes.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {p.oem_codes.slice(0, 3).map((code) => (
                            <Badge key={code} variant="outline" className="font-mono text-[10px]">
                              {code}
                            </Badge>
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className="font-medium">{p.unit}</span>
                      {p.uom_conversions && p.uom_conversions.length > 0 && (
                        <p className="text-[10px] text-emerald-700">
                          {p.uom_conversions.map((u) => `1 ${u.unit} = ${u.factor} ${p.unit}`).join(" · ")}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="text-xs">
                      {p.min_stock} / <span className="font-semibold text-amber-700">{p.reorder_point}</span>
                    </TableCell>
                    <TableCell>
                      {p.unit_cost ? formatCurrency(p.unit_cost) : "—"}
                      {p.selling_price ? (
                        <p className="text-[10px] text-emerald-700">{tr("Satış:", "Sell:")} {formatCurrency(p.selling_price)}</p>
                      ) : null}
                      {p.supplier_name ? <p className="text-[10px] text-slate-400">{p.supplier_name}</p> : null}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" variant="ghost" onClick={() => setPrintLabels([toLabel(p)])} title={tr("Barkod Etiketi Yazdır", "Print Label")}>
                        <Printer className="h-3.5 w-3.5 text-slate-600" />
                      </Button>
                    </TableCell>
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
