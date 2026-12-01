"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Wrench,
  Activity,
  RotateCcw,
  Plus,
  Play,
  CheckCircle2,
  AlertTriangle,
  Gauge,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api, ApiError } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";
import { formatDate } from "@/lib/utils";

type TabKey = "work-orders" | "downtime" | "returns";

interface WarehouseOpt { id: string; name: string }
interface ProductOpt { id: string; sku: string; name: string }
interface BinOpt { id: string; code: string; warehouse_id: string }
interface DigitalObjOpt { id: string; code: string; name: string; object_type: string; status: string }

interface WorkOrderItem {
  id: string;
  warehouse_id: string;
  digital_object_id?: string | null;
  order_number: string;
  order_type: string;
  title: string;
  status: string;
  priority: string;
  planned_units: number;
  completed_units: number;
  defect_units: number;
  assigned_to?: string | null;
  created_at?: string | null;
}

interface DowntimeItem {
  id: string;
  warehouse_id: string;
  digital_object_id?: string | null;
  category: string;
  reason: string;
  duration_minutes: number;
  is_resolved: boolean;
  created_at?: string | null;
}

interface OeeSummary {
  has_data: boolean;
  availability_pct: number;
  performance_pct: number;
  quality_pct: number;
  oee_pct: number;
  total_downtime_minutes: number;
  work_order_count: number;
}

interface ReturnItem {
  id: string;
  rma_number: string;
  warehouse_id: string;
  product_id: string;
  bin_id?: string | null;
  quantity: number;
  reason: string;
  qc_status: string;
  created_at?: string | null;
}

export default function WorkOrdersPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (t: string, e: string) => (isTr ? t : e);
  const qc = useQueryClient();
  const [tab, setTab] = useState<TabKey>("work-orders");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const woTypeLabel = (t: string) => {
    if (!isTr) return t;
    const map: Record<string, string> = {
      production: "Üretim",
      maintenance: "Bakım",
      service_bay: "Servis Alanı",
    };
    return map[t] ?? t;
  };
  const priorityLabel = (p: string) => {
    if (!isTr) return p;
    const map: Record<string, string> = {
      low: "Düşük",
      medium: "Orta",
      high: "Yüksek",
      critical: "Kritik",
    };
    return map[p] ?? p;
  };
  const woStatusLabel = (s: string) => {
    if (!isTr) return s;
    const map: Record<string, string> = {
      planned: "Planlandı",
      in_progress: "Devam Ediyor",
      completed: "Tamamlandı",
      cancelled: "İptal Edildi",
    };
    return map[s] ?? s;
  };
  const dtCategoryLabel = (c: string) => {
    if (!isTr) return c;
    const map: Record<string, string> = {
      mechanical: "Mekanik",
      electrical: "Elektrik",
      material_shortage: "Malzeme Eksikliği",
      planned_maintenance: "Planlı Bakım",
    };
    return map[c] ?? c;
  };
  const qcStatusLabel = (s: string) => {
    if (!isTr) return s;
    const map: Record<string, string> = {
      pending_qc: "KK Bekliyor",
      approved_restock: "Onaylandı (Stoka Alındı)",
      scrapped: "Hurdaya Ayrıldı",
    };
    return map[s] ?? s;
  };

  const [woOpen, setWoOpen] = useState(false);
  const [woForm, setWoForm] = useState({
    warehouse_id: "",
    digital_object_id: "",
    order_type: "production",
    title: "Batch Assembly Run #104",
    priority: "medium",
    planned_units: "100",
    assigned_to: "",
  });

  const [dtOpen, setDtOpen] = useState(false);
  const [dtForm, setDtForm] = useState({
    warehouse_id: "",
    digital_object_id: "",
    category: "mechanical",
    reason: "Spindle bearing vibration threshold exceeded",
    duration_minutes: "45",
  });

  const [rmaOpen, setRmaOpen] = useState(false);
  const [rmaForm, setRmaForm] = useState({
    warehouse_id: "",
    product_id: "",
    bin_id: "",
    quantity: "4",
    reason: "Customer return — damaged outer carton",
  });

  const { data: warehouses = [] } = useQuery<WarehouseOpt[]>({ queryKey: ["warehouses"], queryFn: () => api.get("/warehouses") });
  const { data: products = [] } = useQuery<ProductOpt[]>({ queryKey: ["products"], queryFn: () => api.get("/products") });

  const activeWh = woForm.warehouse_id || rmaForm.warehouse_id || warehouses[0]?.id || "";
  const { data: bins = [] } = useQuery<BinOpt[]>({
    queryKey: ["bins", activeWh],
    queryFn: () => api.get(`/warehouses/${activeWh}/bins`),
    enabled: !!activeWh,
  });
  const { data: digitalObjs = [] } = useQuery<DigitalObjOpt[]>({
    queryKey: ["digital-objects", activeWh],
    queryFn: () => api.get(`/digital-twin/${activeWh}/objects`),
    enabled: !!activeWh,
  });

  const { data: workOrders = [] } = useQuery<WorkOrderItem[]>({
    queryKey: ["ops-work-orders"],
    queryFn: () => api.get("/operations/work-orders"),
  });
  const { data: downtime = [] } = useQuery<DowntimeItem[]>({
    queryKey: ["ops-downtime"],
    queryFn: () => api.get("/operations/downtime"),
  });
  const { data: oee } = useQuery<OeeSummary>({
    queryKey: ["ops-oee"],
    queryFn: () => api.get("/operations/oee"),
  });
  const { data: returns = [] } = useQuery<ReturnItem[]>({
    queryKey: ["ops-returns"],
    queryFn: () => api.get("/operations/returns"),
  });

  const fail = (e: unknown) => {
    setNotice("");
    setError(e instanceof ApiError ? e.message : tr("İşlem başarısız", "Operation failed"));
  };

  const createWo = useMutation({
    mutationFn: () =>
      api.post("/operations/work-orders", {
        warehouse_id: woForm.warehouse_id || warehouses[0]?.id,
        digital_object_id: woForm.digital_object_id || null,
        order_type: woForm.order_type,
        title: woForm.title,
        priority: woForm.priority,
        planned_units: Number(woForm.planned_units) || 100,
        assigned_to: woForm.assigned_to || null,
      }),
    onSuccess: () => {
      setError("");
      setNotice(tr("İş emri oluşturuldu.", "Work order created."));
      setWoOpen(false);
      qc.invalidateQueries({ queryKey: ["ops-work-orders"] });
      qc.invalidateQueries({ queryKey: ["ops-oee"] });
    },
    onError: fail,
  });

  const updateWo = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api.patch(`/operations/work-orders/${id}`, body),
    onSuccess: () => {
      setError("");
      setNotice(tr("İş emri güncellendi ve OEE yeniden hesaplandı.", "Work order updated & OEE recalculated."));
      qc.invalidateQueries({ queryKey: ["ops-work-orders"] });
      qc.invalidateQueries({ queryKey: ["ops-oee"] });
    },
    onError: fail,
  });

  const createDt = useMutation({
    mutationFn: () =>
      api.post("/operations/downtime", {
        warehouse_id: dtForm.warehouse_id || warehouses[0]?.id,
        digital_object_id: dtForm.digital_object_id || null,
        category: dtForm.category,
        reason: dtForm.reason,
        duration_minutes: Number(dtForm.duration_minutes) || 30,
      }),
    onSuccess: () => {
      setError("");
      setNotice(tr("Duruş kaydedildi (bağlı 3D varlık bakım moduna alındı).", "Downtime logged (linked 3D asset synced to maintenance)."));
      setDtOpen(false);
      qc.invalidateQueries({ queryKey: ["ops-downtime"] });
      qc.invalidateQueries({ queryKey: ["ops-oee"] });
      qc.invalidateQueries({ queryKey: ["digital-twin"] });
    },
    onError: fail,
  });

  const resolveDt = useMutation({
    mutationFn: (id: string) => api.post(`/operations/downtime/${id}/resolve`),
    onSuccess: () => {
      setError("");
      setNotice(tr("Duruş çözüldü (bağlı 3D varlık çalışır duruma döndürüldü).", "Downtime resolved (linked 3D asset restored to operational)."));
      qc.invalidateQueries({ queryKey: ["ops-downtime"] });
      qc.invalidateQueries({ queryKey: ["digital-twin"] });
    },
    onError: fail,
  });

  const createRma = useMutation({
    mutationFn: () =>
      api.post("/operations/returns", {
        warehouse_id: rmaForm.warehouse_id || warehouses[0]?.id,
        product_id: rmaForm.product_id || products[0]?.id,
        bin_id: rmaForm.bin_id || null,
        quantity: Number(rmaForm.quantity) || 1,
        reason: rmaForm.reason,
      }),
    onSuccess: () => {
      setError("");
      setNotice(tr("İade (RMA) kalite kontrol incelemesi için kaydedildi.", "Return (RMA) logged for QC inspection."));
      setRmaOpen(false);
      qc.invalidateQueries({ queryKey: ["ops-returns"] });
    },
    onError: fail,
  });

  const inspectRma = useMutation({
    mutationFn: ({ id, decision, binId }: { id: string; decision: "approved_restock" | "scrapped"; binId?: string }) =>
      api.post(`/operations/returns/${id}/inspect`, {
        decision,
        bin_id: binId || bins[0]?.id,
        qc_notes: `Inspected via Operations Hub (${decision})`,
      }),
    onSuccess: (_r, vars) => {
      setError("");
      setNotice(
        vars.decision === "approved_restock"
          ? tr("KK Onaylandı — Stok değişmez deftere işlemsel olarak geri alındı.", "QC Approved — Stock transactionally restocked to immutable ledger.")
          : tr("KK Hurdaya Ayrıldı — Canlı stok değiştirilmeden satılamaz olarak işaretlendi.", "QC Scrapped — Marked as non-sellable without altering live stock.")
      );
      qc.invalidateQueries({ queryKey: ["ops-returns"] });
      qc.invalidateQueries({ queryKey: ["inventory"] });
    },
    onError: fail,
  });

  const prodName = (id: string) => {
    const p = products.find((x) => x.id === id);
    return p ? `${p.sku} — ${p.name}` : id.slice(0, 8);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-zinc-950">{tr("İş Emirleri, OEE ve İadeler (RMA)", "Work Orders, OEE & Returns (RMA)")}</h1>
        <p className="text-sm text-zinc-500">
          {tr(
            "Çok sektörlü saha iş akışları: üretim/bakım/servis alanı işleri, 3D senkronize varlık duruşları, gerçek OEE ve KK iadeleri.",
            "Multi-industry floor workflows: production/maintenance/service bay jobs, 3D-synced asset downtime, grounded OEE, and QC returns."
          )}
        </p>
      </div>

      {/* Grounded OEE Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="flex items-center justify-between pt-5">
            <div>
              <p className="text-xs text-zinc-500">{tr("Genel OEE", "Overall OEE")}</p>
              <p className="text-2xl font-bold text-zinc-950">{oee?.has_data ? `${oee.oee_pct}%` : "—"}</p>
            </div>
            <Gauge className="h-7 w-7 text-blue-600" />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs text-zinc-500">{tr("Kullanılabilirlik · Performans · Kalite", "Availability · Performance · Quality")}</p>
            <p className="mt-1 font-mono text-sm font-semibold text-zinc-900">
              {oee?.has_data
                ? `${oee.availability_pct}% · ${oee.performance_pct}% · ${oee.quality_pct}%`
                : tr("Henüz tamamlanan iş yok", "No completed jobs yet")}
            </p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs text-zinc-500">{tr("Aktif Duruşlar", "Active Downtime")}</p>
            <p className="text-2xl font-bold text-amber-600">{downtime.filter((d) => !d.is_resolved).length}</p>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5">
            <p className="text-xs text-zinc-500">{tr("KK Bekleyen İadeler (RMA)", "Pending QC Returns (RMA)")}</p>
            <p className="text-2xl font-bold text-zinc-950">{returns.filter((r) => r.qc_status === "pending_qc").length}</p>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-zinc-200 pb-3">
        {(
          [
            ["work-orders", tr("İş Emirleri ve Servis İşleri", "Work Orders & Service Jobs"), Wrench],
            ["downtime", tr("Varlık Duruşu ve Bakım", "Asset Downtime & Maintenance"), Activity],
            ["returns", tr("İadeler (RMA) ve KK", "Returns (RMA) & QC"), RotateCcw],
          ] as const
        ).map(([k, label, Icon]) => (
          <Button key={k} size="sm" variant={tab === k ? "default" : "outline"} onClick={() => setTab(k)}>
            <Icon className="mr-2 h-4 w-4" />
            {label}
          </Button>
        ))}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {notice}
        </div>
      )}

      {/* TAB 1: WORK ORDERS */}
      {tab === "work-orders" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Dialog open={woOpen} onOpenChange={setWoOpen}>
              <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" />{tr("Yeni İş Emri", "New Work Order")}</Button></DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>{tr("İş Emri Oluştur", "Create Work Order")}</DialogTitle></DialogHeader>
                <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); createWo.mutate(); }}>
                  <Select value={woForm.warehouse_id || warehouses[0]?.id || ""} onValueChange={(v) => setWoForm({ ...woForm, warehouse_id: v })}>
                    <SelectTrigger><SelectValue placeholder={tr("Tesis", "Facility")} /></SelectTrigger>
                    <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <div className="grid grid-cols-2 gap-2">
                    <Select value={woForm.order_type} onValueChange={(v) => setWoForm({ ...woForm, order_type: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="production">{tr("Üretim Emri", "Production Order")}</SelectItem>
                        <SelectItem value="maintenance">{tr("Bakım İşi", "Maintenance Job")}</SelectItem>
                        <SelectItem value="service_bay">{tr("Otomotiv Servis Alanı", "Automotive Service Bay")}</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select value={woForm.priority} onValueChange={(v) => setWoForm({ ...woForm, priority: v })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {["low", "medium", "high", "critical"].map((p) => (
                          <SelectItem key={p} value={p}>{priorityLabel(p)}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {digitalObjs.length > 0 && (
                    <Select value={woForm.digital_object_id} onValueChange={(v) => setWoForm({ ...woForm, digital_object_id: v })}>
                      <SelectTrigger><SelectValue placeholder={tr("3D Varlığa Bağla (isteğe bağlı)", "Link to 3D Asset (optional)")} /></SelectTrigger>
                      <SelectContent>{digitalObjs.map((o) => <SelectItem key={o.id} value={o.id}>{o.code} — {o.name}</SelectItem>)}</SelectContent>
                    </Select>
                  )}
                  <Input placeholder={tr("Başlık", "Title")} value={woForm.title} onChange={(e) => setWoForm({ ...woForm, title: e.target.value })} required />
                  <div className="grid grid-cols-2 gap-2">
                    <Input type="number" min="1" placeholder={tr("Planlanan adet", "Planned units")} value={woForm.planned_units} onChange={(e) => setWoForm({ ...woForm, planned_units: e.target.value })} />
                    <Input placeholder={tr("Atanan teknisyen", "Assigned technician")} value={woForm.assigned_to} onChange={(e) => setWoForm({ ...woForm, assigned_to: e.target.value })} />
                  </div>
                  <Button type="submit" className="w-full" disabled={createWo.isPending}>
                    {tr("İş Emri Oluştur", "Create Work Order")}
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          </div>

          <Card>
            <CardContent className="p-0">
              {workOrders.length === 0 ? (
                <p className="p-8 text-center text-sm text-zinc-500">{tr("Henüz iş emri yok.", "No work orders yet.")}</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{tr("Emir No", "Order #")}</TableHead>
                      <TableHead>{tr("Tür", "Type")}</TableHead>
                      <TableHead>{tr("Başlık", "Title")}</TableHead>
                      <TableHead>{tr("Çıktı / Hatalı", "Output / Defects")}</TableHead>
                      <TableHead>{tr("Durum", "Status")}</TableHead>
                      <TableHead className="text-right">{tr("İşlemler", "Actions")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {workOrders.map((w) => (
                      <TableRow key={w.id}>
                        <TableCell className="font-mono text-blue-700">{w.order_number}</TableCell>
                        <TableCell><Badge variant="outline">{woTypeLabel(w.order_type)}</Badge></TableCell>
                        <TableCell className="font-medium">{w.title}</TableCell>
                        <TableCell className="font-mono text-xs">
                          {w.completed_units} / {w.planned_units} ({tr("hatalı", "defects")}: {w.defect_units})
                        </TableCell>
                        <TableCell>
                          <Badge variant={w.status === "completed" ? "success" : w.status === "in_progress" ? "warning" : "outline"}>
                            {woStatusLabel(w.status)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {w.status === "planned" && (
                            <Button size="sm" variant="outline" onClick={() => updateWo.mutate({ id: w.id, body: { status: "in_progress" } })}>
                              <Play className="mr-1 h-3 w-3" />{tr("Başlat", "Start")}
                            </Button>
                          )}
                          {w.status === "in_progress" && (
                            <Button
                              size="sm"
                              onClick={() =>
                                updateWo.mutate({
                                  id: w.id,
                                  body: { status: "completed", completed_units: w.planned_units, defect_units: 0 },
                                })
                              }
                            >
                              {tr("Tamamla", "Complete")}
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 2: DOWNTIME */}
      {tab === "downtime" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Dialog open={dtOpen} onOpenChange={setDtOpen}>
              <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" />{tr("Varlık Duruşu Kaydet", "Log Asset Downtime")}</Button></DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>{tr("Duruş Olayı Kaydet", "Log Downtime Event")}</DialogTitle></DialogHeader>
                <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); createDt.mutate(); }}>
                  <Select value={dtForm.warehouse_id || warehouses[0]?.id || ""} onValueChange={(v) => setDtForm({ ...dtForm, warehouse_id: v })}>
                    <SelectTrigger><SelectValue placeholder={tr("Tesis", "Facility")} /></SelectTrigger>
                    <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
                  </Select>
                  {digitalObjs.length > 0 && (
                    <Select value={dtForm.digital_object_id} onValueChange={(v) => setDtForm({ ...dtForm, digital_object_id: v })}>
                      <SelectTrigger><SelectValue placeholder={tr("3D Varlık (otomatik bakıma geçer)", "3D Asset (auto-switches to maintenance)")} /></SelectTrigger>
                      <SelectContent>{digitalObjs.map((o) => <SelectItem key={o.id} value={o.id}>{o.code} — {o.name}</SelectItem>)}</SelectContent>
                    </Select>
                  )}
                  <Select value={dtForm.category} onValueChange={(v) => setDtForm({ ...dtForm, category: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="mechanical">{tr("Mekanik", "Mechanical")}</SelectItem>
                      <SelectItem value="electrical">{tr("Elektrik", "Electrical")}</SelectItem>
                      <SelectItem value="material_shortage">{tr("Malzeme Eksikliği", "Material Shortage")}</SelectItem>
                      <SelectItem value="planned_maintenance">{tr("Planlı Bakım", "Planned Maintenance")}</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input placeholder={tr("Neden", "Reason")} value={dtForm.reason} onChange={(e) => setDtForm({ ...dtForm, reason: e.target.value })} required />
                  <Input type="number" min="1" placeholder={tr("Süre (dakika)", "Duration (minutes)")} value={dtForm.duration_minutes} onChange={(e) => setDtForm({ ...dtForm, duration_minutes: e.target.value })} required />
                  <Button type="submit" className="w-full" disabled={createDt.isPending}>
                    {tr("Duruşu Kaydet", "Log Downtime")}
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          </div>

          <Card>
            <CardContent className="p-0">
              {downtime.length === 0 ? (
                <p className="p-8 text-center text-sm text-zinc-500">{tr("Kaydedilmiş duruş olayı yok.", "No downtime events logged.")}</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{tr("Kategori", "Category")}</TableHead>
                      <TableHead>{tr("Neden", "Reason")}</TableHead>
                      <TableHead>{tr("Süre", "Duration")}</TableHead>
                      <TableHead>{tr("Durum", "Status")}</TableHead>
                      <TableHead>{tr("Kayıt Tarihi", "Logged")}</TableHead>
                      <TableHead className="text-right">{tr("İşlem", "Action")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {downtime.map((d) => (
                      <TableRow key={d.id}>
                        <TableCell><Badge variant="outline">{dtCategoryLabel(d.category)}</Badge></TableCell>
                        <TableCell>{d.reason}</TableCell>
                        <TableCell className="font-mono">{d.duration_minutes} {tr("dk", "min")}</TableCell>
                        <TableCell>
                          <Badge variant={d.is_resolved ? "success" : "destructive"}>
                            {d.is_resolved ? tr("Çözüldü", "resolved") : tr("Aktif", "active")}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-zinc-500">{d.created_at ? formatDate(d.created_at) : "—"}</TableCell>
                        <TableCell className="text-right">
                          {!d.is_resolved && (
                            <Button size="sm" onClick={() => resolveDt.mutate(d.id)}>
                              {tr("Çözümle", "Resolve")}
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* TAB 3: RETURNS (RMA) & QC */}
      {tab === "returns" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Dialog open={rmaOpen} onOpenChange={setRmaOpen}>
              <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" />{tr("İade Kaydet (RMA)", "Register Return (RMA)")}</Button></DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>{tr("Müşteri İadesi Kaydet (RMA)", "Register Customer Return (RMA)")}</DialogTitle></DialogHeader>
                <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); createRma.mutate(); }}>
                  <Select value={rmaForm.warehouse_id || warehouses[0]?.id || ""} onValueChange={(v) => setRmaForm({ ...rmaForm, warehouse_id: v })}>
                    <SelectTrigger><SelectValue placeholder={tr("Tesis", "Facility")} /></SelectTrigger>
                    <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <Select value={rmaForm.product_id || products[0]?.id || ""} onValueChange={(v) => setRmaForm({ ...rmaForm, product_id: v })}>
                    <SelectTrigger><SelectValue placeholder={tr("Ürün", "Product")} /></SelectTrigger>
                    <SelectContent>{products.map((p) => <SelectItem key={p.id} value={p.id}>{p.sku} — {p.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <Select value={rmaForm.bin_id || bins[0]?.id || ""} onValueChange={(v) => setRmaForm({ ...rmaForm, bin_id: v })}>
                    <SelectTrigger><SelectValue placeholder={tr("Stoka Geri Alma Rafı", "Restock Bin")} /></SelectTrigger>
                    <SelectContent>{bins.map((b) => <SelectItem key={b.id} value={b.id}>{b.code}</SelectItem>)}</SelectContent>
                  </Select>
                  <Input type="number" min="1" placeholder={tr("Miktar", "Quantity")} value={rmaForm.quantity} onChange={(e) => setRmaForm({ ...rmaForm, quantity: e.target.value })} required />
                  <Input placeholder={tr("İade nedeni", "Return reason")} value={rmaForm.reason} onChange={(e) => setRmaForm({ ...rmaForm, reason: e.target.value })} required />
                  <Button type="submit" className="w-full" disabled={createRma.isPending}>
                    {tr("KK İncelemesine Gönder", "Submit for QC")}
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          </div>

          <Card>
            <CardContent className="p-0">
              {returns.length === 0 ? (
                <p className="p-8 text-center text-sm text-zinc-500">{tr("Henüz kayıtlı iade yok.", "No returns registered yet.")}</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>RMA #</TableHead>
                      <TableHead>{tr("Ürün", "Product")}</TableHead>
                      <TableHead>{tr("Adet", "Qty")}</TableHead>
                      <TableHead>{tr("Neden", "Reason")}</TableHead>
                      <TableHead>{tr("KK Durumu", "QC Status")}</TableHead>
                      <TableHead className="text-right">{tr("KK Kararı", "QC Decision")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {returns.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="font-mono text-blue-700">{r.rma_number}</TableCell>
                        <TableCell>{prodName(r.product_id)}</TableCell>
                        <TableCell className="font-semibold">{r.quantity}</TableCell>
                        <TableCell className="text-xs text-zinc-600">{r.reason}</TableCell>
                        <TableCell>
                          <Badge variant={r.qc_status === "approved_restock" ? "success" : r.qc_status === "scrapped" ? "destructive" : "warning"}>
                            {qcStatusLabel(r.qc_status)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {r.qc_status === "pending_qc" && (
                            <div className="flex justify-end gap-2">
                              <Button size="sm" onClick={() => inspectRma.mutate({ id: r.id, decision: "approved_restock", binId: r.bin_id || undefined })}>
                                {tr("Onayla ve Stoka Al", "Approve & Restock")}
                              </Button>
                              <Button size="sm" variant="outline" onClick={() => inspectRma.mutate({ id: r.id, decision: "scrapped" })}>
                                {tr("Hurdaya Ayır", "Scrap")}
                              </Button>
                            </div>
                          )}
                        </TableCell>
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
