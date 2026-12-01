"use client";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Boxes, Plus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";
import { formatCurrency } from "@/lib/utils";

interface ProductItem {
  id: string;
  sku: string;
  name: string;
  unit: string;
  min_stock: number;
  reorder_point: number;
  unit_cost?: number;
}

export default function ProductsPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (t: string, e: string) => (isTr ? t : e);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ sku: "", name: "", unit: "EA", min_stock: "10", reorder_point: "20", unit_cost: "25" });

  const { data: products = [], isLoading } = useQuery<ProductItem[]>({
    queryKey: ["products"],
    queryFn: () => api.get("/products"),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.post("/products", {
        sku: form.sku,
        name: form.name,
        unit: form.unit,
        min_stock: Number(form.min_stock),
        reorder_point: Number(form.reorder_point),
        unit_cost: Number(form.unit_cost),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["products"] });
      setOpen(false);
      setForm({ sku: "", name: "", unit: "EA", min_stock: "10", reorder_point: "20", unit_cost: "25" });
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{tr("Ürünler", "Products")}</h1>
          <p className="text-sm text-slate-500">
            {tr("SKU kataloğu, yeniden sipariş eşikleri ve birim fiyatlandırma", "SKU catalog, reorder thresholds, and unit pricing")}
          </p>
        </div>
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
              className="mt-4 space-y-4"
            >
              <div className="grid grid-cols-2 gap-3">
                <Input
                  placeholder={tr("SKU (örn. SKU-1001)", "SKU (e.g. SKU-1001)")}
                  value={form.sku}
                  onChange={(e) => setForm({ ...form, sku: e.target.value })}
                  required
                />
                <Input
                  placeholder={tr("Birim (ADET, KUTU)", "Unit (EA, BOX)")}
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

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-slate-500">{tr("Ürünler yükleniyor...", "Loading products...")}</div>
          ) : products.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-12 text-slate-500">
              <Boxes className="h-10 w-10 text-slate-400" />
              <p>{tr("Katalogda henüz ürün yok.", "No products in catalog yet.")}</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>SKU</TableHead>
                  <TableHead>{tr("Ad", "Name")}</TableHead>
                  <TableHead>{tr("Birim", "Unit")}</TableHead>
                  <TableHead>{tr("Min. Stok", "Min Stock")}</TableHead>
                  <TableHead>{tr("Yeniden Sipariş Noktası", "Reorder Point")}</TableHead>
                  <TableHead>{tr("Birim Maliyet", "Unit Cost")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {products.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="font-mono text-blue-700">{p.sku}</TableCell>
                    <TableCell className="font-medium text-slate-900">{p.name}</TableCell>
                    <TableCell>{p.unit}</TableCell>
                    <TableCell>{p.min_stock}</TableCell>
                    <TableCell>{p.reorder_point}</TableCell>
                    <TableCell>{p.unit_cost ? formatCurrency(p.unit_cost) : "—"}</TableCell>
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
