"use client";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Warehouse as WarehouseIcon, Plus, Trash2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";

interface WarehouseItem {
  id: string;
  code: string;
  name: string;
  length_m: number;
  width_m: number;
  height_m: number;
  country?: string;
  city?: string;
  is_active?: boolean;
}

export default function WarehousesPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (t: string, e: string) => (isTr ? t : e);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    code: "",
    name: "",
    length_m: "60",
    width_m: "40",
    height_m: "12",
    aisle_count: "4",
    racks_per_aisle_side: "4",
    shelf_count: "4",
  });

  const { data: warehouses = [], isLoading } = useQuery<WarehouseItem[]>({
    queryKey: ["warehouses"],
    queryFn: () => api.get("/warehouses"),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      api.post("/warehouses", {
        code: form.code,
        name: form.name,
        length_m: Number(form.length_m),
        width_m: Number(form.width_m),
        height_m: Number(form.height_m),
        auto_generate_layout: true,
        aisle_count: Number(form.aisle_count),
        racks_per_aisle_side: Number(form.racks_per_aisle_side),
        shelf_count: Number(form.shelf_count),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["warehouses"] });
      setOpen(false);
      setForm({ code: "", name: "", length_m: "60", width_m: "40", height_m: "12", aisle_count: "4", racks_per_aisle_side: "4", shelf_count: "4" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: ({ id, code }: { id: string; code: string }) =>
      api.del(`/warehouses/${id}?confirm_code=${encodeURIComponent(code)}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["warehouses"] }),
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{tr("Depolar", "Warehouses")}</h1>
          <p className="text-sm text-slate-500">
            {tr("Fiziksel depo tesislerini ve 3D yerleşim planlarını yönetin", "Manage physical warehouse facilities and 3D layouts")}
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              {tr("Yeni Depo", "New Warehouse")}
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{tr("Depo Oluştur", "Create Warehouse")}</DialogTitle>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                createMutation.mutate();
              }}
              className="mt-4 space-y-4"
            >
              <div>
                <p className="mb-1.5 text-xs font-medium text-slate-600">
                  {tr("Hızlı Ölçek Şablonu (Küçük Depo → Mega 3PL)", "Quick Size Preset (Small Shop → Mega 3PL)")}
                </p>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {[
                    { id: "s", label: tr("Küçük (~100m²)", "Small (~100m²)"), l: "12", w: "8", h: "4", a: "1", r: "3", sh: "3" },
                    { id: "m", label: tr("Orta (~500m²)", "SMB (~500m²)"), l: "25", w: "20", h: "6", a: "3", r: "4", sh: "4" },
                    { id: "l", label: tr("Büyük (~2.400m²)", "Large (~2.4k m²)"), l: "60", w: "40", h: "12", a: "5", r: "6", sh: "5" },
                    { id: "xl", label: tr("Mega (~10k m²)", "Mega (~10k m²)"), l: "120", w: "80", h: "14", a: "8", r: "8", sh: "6" },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() =>
                        setForm({
                          ...form,
                          length_m: p.l,
                          width_m: p.w,
                          height_m: p.h,
                          aisle_count: p.a,
                          racks_per_aisle_side: p.r,
                          shelf_count: p.sh,
                        })
                      }
                      className={`rounded-md border px-2 py-1.5 text-[11px] font-semibold transition ${
                        form.length_m === p.l && form.width_m === p.w
                          ? "border-zinc-950 bg-zinc-950 text-white"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-400"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-500">{tr("Kod", "Code")}</label>
                  <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="WH-IST-01" required />
                </div>
                <div>
                  <label className="text-xs text-slate-500">{tr("Ad", "Name")}</label>
                  <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder={tr("İstanbul Merkezi", "Istanbul Hub")} required />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-slate-500">{tr("Uzunluk (m)", "Length (m)")}</label>
                  <Input type="number" value={form.length_m} onChange={(e) => setForm({ ...form, length_m: e.target.value })} required />
                </div>
                <div>
                  <label className="text-xs text-slate-500">{tr("Genişlik (m)", "Width (m)")}</label>
                  <Input type="number" value={form.width_m} onChange={(e) => setForm({ ...form, width_m: e.target.value })} required />
                </div>
                <div>
                  <label className="text-xs text-slate-500">{tr("Yükseklik (m)", "Height (m)")}</label>
                  <Input type="number" value={form.height_m} onChange={(e) => setForm({ ...form, height_m: e.target.value })} required />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-slate-500">{tr("Koridorlar", "Aisles")}</label>
                  <Input type="number" value={form.aisle_count} onChange={(e) => setForm({ ...form, aisle_count: e.target.value })} required />
                </div>
                <div>
                  <label className="text-xs text-slate-500">{tr("Raf / Taraf", "Racks / Side")}</label>
                  <Input type="number" value={form.racks_per_aisle_side} onChange={(e) => setForm({ ...form, racks_per_aisle_side: e.target.value })} required />
                </div>
                <div>
                  <label className="text-xs text-slate-500">{tr("Katlar", "Shelves")}</label>
                  <Input type="number" value={form.shelf_count} onChange={(e) => setForm({ ...form, shelf_count: e.target.value })} required />
                </div>
              </div>
              <Button type="submit" className="w-full" disabled={createMutation.isPending}>
                {createMutation.isPending
                  ? tr("Oluşturuluyor...", "Creating...")
                  : tr("Oluştur ve Yerleşim Üret", "Create & Generate Layout")}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-slate-500">{tr("Depolar yükleniyor...", "Loading warehouses...")}</div>
          ) : warehouses.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-12 text-slate-500">
              <WarehouseIcon className="h-10 w-10 text-slate-400" />
              <p>
                {tr(
                  "Henüz depo yok. 3D Dijital İkizinizi oluşturmak için bir depo ekleyin.",
                  "No warehouses yet. Create one to generate your 3D Digital Twin."
                )}
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tr("Kod", "Code")}</TableHead>
                  <TableHead>{tr("Ad", "Name")}</TableHead>
                  <TableHead>{tr("Boyutlar (U×G×Y)", "Dimensions (L×W×H)")}</TableHead>
                  <TableHead>{tr("Durum", "Status")}</TableHead>
                  <TableHead className="text-right">{tr("İşlemler", "Actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {warehouses.map((w) => (
                  <TableRow key={w.id}>
                    <TableCell className="font-mono text-blue-700">{w.code}</TableCell>
                    <TableCell className="font-medium text-slate-900">{w.name}</TableCell>
                    <TableCell>{w.length_m}m × {w.width_m}m × {w.height_m}m</TableCell>
                    <TableCell><Badge variant="success">{tr("Aktif", "Active")}</Badge></TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => deleteMutation.mutate({ id: w.id, code: w.code })}
                        title={tr("Depoyu sil", "Delete warehouse")}
                      >
                        <Trash2 className="h-4 w-4 text-red-500" />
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
