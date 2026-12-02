"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ClipboardCheck,
  CalendarClock,
  Truck,
  ShieldCheck,
  Plus,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  PackageCheck,
  Route,
  FileSpreadsheet,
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

type TabKey = "cycle-counts" | "fefo" | "transfers" | "approvals" | "wave" | "ewaybill";

interface WarehouseOpt { id: string; name: string; code: string }
interface ProductOpt { id: string; sku: string; name: string }
interface BinOpt { id: string; code: string; warehouse_id: string }

interface CycleCountLine {
  id: string;
  product_id: string;
  bin_id: string;
  expected_qty: number;
  counted_qty: number | null;
  variance: number | null;
}

interface CycleCountSession {
  id: string;
  warehouse_id: string;
  name: string;
  status: string;
  line_count: number;
  lines: CycleCountLine[];
  created_at: string;
  completed_at?: string | null;
}

interface FefoBatch {
  id: string;
  batch_number: string;
  sku: string;
  product_name: string;
  expires_on: string | null;
  manufactured_on: string | null;
}

interface TransferItem {
  id: string;
  transfer_number: string;
  product_id: string;
  from_warehouse_id: string;
  to_warehouse_id: string;
  quantity: number;
  status: string;
  dispatched_at: string;
  received_at?: string | null;
}

interface ApprovalItem {
  id: string;
  request_type: string;
  title: string;
  status: string;
  payload: Record<string, unknown>;
  decision_note?: string | null;
  created_at: string;
  decided_at?: string | null;
}

export default function WmsOperationsPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const t = (trText: string, enText: string) => (isTr ? trText : enText);
  const qc = useQueryClient();
  const [tab, setTab] = useState<TabKey>("cycle-counts");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  // Wave Picking state
  const [waveWhId, setWaveWhId] = useState("");
  const [waveResult, setWaveResult] = useState<{
    wave_number: string;
    orders_included: string[];
    total_units: number;
    stops: { sequence: number; bin_code: string; sku: string; product_name: string; pick_qty: number; batch_number?: string | null; expires_on?: string | null; orders: string[] }[];
  } | null>(null);

  // e-Waybill (e-İrsaliye) Fast Receive state
  const [ewbWhId, setEwbWhId] = useState("");
  const [ewbNo, setEwbNo] = useState("IRS2026000001");
  const [ewbSupplier, setEwbSupplier] = useState("");
  const [ewbLinesText, setEwbLinesText] = useState("BOTTLE500, 20");
  const [ewbResult, setEwbResult] = useState<{
    waybill_no: string;
    received_count: number;
    unmatched_skus: string[];
    putaway_plan: { sku: string; product_name: string; quantity: number; suggested_bin_code: string }[];
  } | null>(null);

  const runWavePick = useMutation({
    mutationFn: (whId: string) => api.post<NonNullable<typeof waveResult>>("/wms/wave-pick", { warehouse_id: whId }),
    onSuccess: (res) => {
      setWaveResult(res);
      setError("");
      setNotice(t(`${res.wave_number} dalgası oluşturuldu (${res.stops.length} durak)`, `Wave ${res.wave_number} generated (${res.stops.length} stops)`));
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Wave pick failed"),
  });

  const runEWaybill = useMutation({
    mutationFn: () => {
      const parsedLines = ewbLinesText
        .split("\n")
        .map((r) => r.trim())
        .filter(Boolean)
        .map((r) => {
          const [sku, qtyStr, batch] = r.split(/[,;\t]+/).map((s) => s.trim());
          return { sku, quantity: Number(qtyStr) || 1, batch_number: batch || undefined };
        });
      return api.post<NonNullable<typeof ewbResult>>("/wms/e-waybill-receive", {
        warehouse_id: ewbWhId || warehouses[0]?.id || "",
        waybill_no: ewbNo,
        supplier_name: ewbSupplier || undefined,
        lines: parsedLines,
        auto_receive: true,
      });
    },
    onSuccess: (res) => {
      setEwbResult(res);
      setError("");
      setNotice(t(`e-İrsaliye ${res.waybill_no} kabul edildi (${res.received_count} satır rafa işlendi)`, `e-Waybill ${res.waybill_no} received (${res.received_count} lines)`));
      qc.invalidateQueries({ queryKey: ["digital-twin"] });
      qc.invalidateQueries({ queryKey: ["inventory-balances"] });
    },
    onError: (e) => setError(e instanceof ApiError ? e.message : "e-Waybill receive failed"),
  });

  const ccStatusLabel = (s: string) => {
    if (!isTr) return s;
    return s === "completed" ? "Tamamlandı" : s === "open" ? "Açık" : s;
  };
  const trStatusLabel = (s: string) => {
    if (!isTr) return s;
    const map: Record<string, string> = {
      in_transit: "Yolda",
      received: "Teslim Alındı",
      cancelled: "İptal Edildi",
    };
    return map[s] ?? s;
  };
  const apStatusLabel = (s: string) => {
    if (!isTr) return s;
    const map: Record<string, string> = {
      pending: "Beklemede",
      approved: "Onaylandı",
      rejected: "Reddedildi",
    };
    return map[s] ?? s;
  };
  const apTypeLabel = (rt: string) => {
    if (!isTr) return rt;
    const map: Record<string, string> = {
      purchase_order: "Satın Alma Siparişi",
      stock_adjustment: "Stok Düzeltmesi",
      layout_draft: "3D Yerleşim Taslağı",
    };
    return map[rt] ?? rt;
  };

  // Dialog states
  const [ccOpen, setCcOpen] = useState(false);
  const [ccForm, setCcForm] = useState({ warehouse_id: "", name: "Weekly Aisle A Count", limit_bins: "15" });
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [countedMap, setCountedMap] = useState<Record<string, string>>({});

  const [trOpen, setTrOpen] = useState(false);
  const [trForm, setTrForm] = useState({
    product_id: "",
    from_warehouse_id: "",
    from_bin_id: "",
    to_warehouse_id: "",
    to_bin_id: "",
    quantity: "5",
    notes: "",
  });

  const [apOpen, setApOpen] = useState(false);
  const [apForm, setApForm] = useState({
    request_type: "purchase_order",
    title: "Replenish Fast-Moving SKU",
    warehouse_id: "",
    product_id: "",
    quantity: "50",
    supplier_name: "Global Supply Partner",
  });

  // Shared lookup data
  const { data: warehouses = [] } = useQuery<WarehouseOpt[]>({ queryKey: ["warehouses"], queryFn: () => api.get("/warehouses") });
  const { data: products = [] } = useQuery<ProductOpt[]>({ queryKey: ["products"], queryFn: () => api.get("/products") });
  const { data: allBins = [] } = useQuery<BinOpt[]>({ queryKey: ["bins", "all"], queryFn: () => api.get("/locations/bins") });

  // WMS V2 Queries
  const { data: sessions = [] } = useQuery<CycleCountSession[]>({
    queryKey: ["wms-cycle-counts"],
    queryFn: () => api.get("/wms/cycle-counts"),
  });
  const { data: batches = [] } = useQuery<FefoBatch[]>({
    queryKey: ["wms-fefo"],
    queryFn: () => api.get("/wms/batches-fefo"),
  });
  const { data: transfers = [] } = useQuery<TransferItem[]>({
    queryKey: ["wms-transfers"],
    queryFn: () => api.get("/wms/in-transit-transfers"),
  });
  const { data: approvals = [] } = useQuery<ApprovalItem[]>({
    queryKey: ["wms-approvals"],
    queryFn: () => api.get("/wms/approvals"),
  });

  const whName = (id: string) => warehouses.find((w) => w.id === id)?.name ?? id.slice(0, 8);
  const prodLabel = (id: string) => {
    const p = products.find((x) => x.id === id);
    return p ? `${p.sku} — ${p.name}` : id.slice(0, 8);
  };
  const binCode = (id: string) => allBins.find((b) => b.id === id)?.code ?? id.slice(0, 8);

  const fail = (e: unknown) => {
    setNotice("");
    setError(e instanceof ApiError ? e.message : t("İşlem başarısız", "Operation failed"));
  };

  // Mutations
  const createCc = useMutation({
    mutationFn: () =>
      api.post("/wms/cycle-counts", {
        warehouse_id: ccForm.warehouse_id || warehouses[0]?.id,
        name: ccForm.name,
        limit_bins: Number(ccForm.limit_bins) || 15,
      }),
    onSuccess: () => {
      setError("");
      setNotice(t("Periyodik sayım oturumu oluşturuldu.", "Cycle count session created."));
      setCcOpen(false);
      qc.invalidateQueries({ queryKey: ["wms-cycle-counts"] });
    },
    onError: fail,
  });

  const completeCc = useMutation({
    mutationFn: (session: CycleCountSession) => {
      const lines = session.lines.map((ln) => ({
        line_id: ln.id,
        counted_qty: countedMap[ln.id] !== undefined ? Number(countedMap[ln.id]) : ln.expected_qty,
      }));
      return api.post<{ adjustments_posted: number }>(`/wms/cycle-counts/${session.id}/complete`, { lines });
    },
    onSuccess: (r) => {
      setError("");
      setNotice(
        isTr
          ? `Periyodik sayım tamamlandı. ${r.adjustments_posted} fark düzeltmesi deftere işlendi.`
          : `Cycle count completed. ${r.adjustments_posted} variance adjustment(s) posted to ledger.`
      );
      setActiveSessionId(null);
      qc.invalidateQueries({ queryKey: ["wms-cycle-counts"] });
      qc.invalidateQueries({ queryKey: ["inventory"] });
    },
    onError: fail,
  });

  const createTr = useMutation({
    mutationFn: () =>
      api.post("/wms/in-transit-transfers", {
        product_id: trForm.product_id,
        from_warehouse_id: trForm.from_warehouse_id,
        from_bin_id: trForm.from_bin_id,
        to_warehouse_id: trForm.to_warehouse_id,
        to_bin_id: trForm.to_bin_id,
        quantity: Number(trForm.quantity),
        notes: trForm.notes || null,
      }),
    onSuccess: () => {
      setError("");
      setNotice(t("Yoldaki transfer sevk edildi.", "In-transit transfer dispatched."));
      setTrOpen(false);
      qc.invalidateQueries({ queryKey: ["wms-transfers"] });
      qc.invalidateQueries({ queryKey: ["inventory"] });
    },
    onError: fail,
  });

  const receiveTr = useMutation({
    mutationFn: (id: string) => api.post(`/wms/in-transit-transfers/${id}/receive`),
    onSuccess: () => {
      setError("");
      setNotice(t("Transfer hedef rafa teslim alındı.", "Transfer received into destination bin."));
      qc.invalidateQueries({ queryKey: ["wms-transfers"] });
      qc.invalidateQueries({ queryKey: ["inventory"] });
    },
    onError: fail,
  });

  const createAp = useMutation({
    mutationFn: () =>
      api.post("/wms/approvals", {
        request_type: apForm.request_type,
        title: apForm.title,
        payload:
          apForm.request_type === "purchase_order"
            ? {
                warehouse_id: apForm.warehouse_id || warehouses[0]?.id,
                product_id: apForm.product_id || products[0]?.id,
                quantity: Number(apForm.quantity) || 10,
                supplier_name: apForm.supplier_name,
              }
            : {},
      }),
    onSuccess: () => {
      setError("");
      setNotice(t("Onay talebi gönderildi.", "Approval request submitted."));
      setApOpen(false);
      qc.invalidateQueries({ queryKey: ["wms-approvals"] });
    },
    onError: fail,
  });

  const decideAp = useMutation({
    mutationFn: ({ id, decision }: { id: string; decision: "approved" | "rejected" }) =>
      api.post<{ status: string; created_order_id?: string | null }>(`/wms/approvals/${id}/decide`, {
        decision,
        note: `Decided via Operations Hub (${decision})`,
      }),
    onSuccess: (r) => {
      setError("");
      setNotice(
        r.created_order_id
          ? t("Talep onaylandı — Mal Kabul Satın Alma Siparişi otomatik oluşturuldu.", "Request approved — Inbound Purchase Order auto-created.")
          : isTr
            ? `Onay talebi "${apStatusLabel(r.status)}" olarak işaretlendi.`
            : `Approval request marked as ${r.status}.`
      );
      qc.invalidateQueries({ queryKey: ["wms-approvals"] });
      qc.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: fail,
  });

  const fromBins = allBins.filter((b) => b.warehouse_id === trForm.from_warehouse_id);
  const toBins = allBins.filter((b) => b.warehouse_id === trForm.to_warehouse_id);
  const pendingApprovals = approvals.filter((a) => a.status === "pending").length;
  const openCounts = sessions.filter((s) => s.status === "open").length;
  const activeTransfers = transfers.filter((tr) => tr.status === "in_transit").length;

  const getExpiryBadge = (iso: string | null) => {
    if (!iso) return <Badge variant="outline">{t("SKT Yok", "No Expiry")}</Badge>;
    const diffDays = Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000);
    if (diffDays < 0) {
      return (
        <Badge variant="destructive">
          {isTr ? `Süresi Doldu (${Math.abs(diffDays)} gün önce)` : `Expired (${Math.abs(diffDays)}d ago)`}
        </Badge>
      );
    }
    if (diffDays <= 30) {
      return <Badge variant="warning">{isTr ? `${diffDays} gün kaldı` : `Expires in ${diffDays}d`}</Badge>;
    }
    return <Badge variant="success">{isTr ? `${diffDays} gün kaldı` : `${diffDays}d remaining`}</Badge>;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t("WMS Operasyon Merkezi", "WMS Operations Hub")}</h1>
          <p className="text-sm text-slate-500">
            {t(
              "Periyodik sayım, FEFO son kullanma tarihi kontrolü, depolar arası yoldaki transferler ve yönetişim onay kuyruğu.",
              "Cycle counting, FEFO expiry control, inter-warehouse in-transit transfers, and governance approval queue."
            )}
          </p>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="cursor-pointer transition hover:border-blue-500/50" onClick={() => setTab("cycle-counts")}>
          <CardContent className="flex items-center justify-between pt-5">
            <div>
              <p className="text-xs text-slate-500">{t("Açık Periyodik Sayımlar", "Open Cycle Counts")}</p>
              <p className="text-2xl font-bold text-slate-900">{openCounts}</p>
            </div>
            <ClipboardCheck className="h-8 w-8 text-blue-600/80" />
          </CardContent>
        </Card>
        <Card className="cursor-pointer transition hover:border-cyan-500/50" onClick={() => setTab("fefo")}>
          <CardContent className="flex items-center justify-between pt-5">
            <div>
              <p className="text-xs text-slate-500">{t("İzlenen FEFO Partileri", "Tracked FEFO Batches")}</p>
              <p className="text-2xl font-bold text-slate-900">{batches.length}</p>
            </div>
            <CalendarClock className="h-8 w-8 text-cyan-600/80" />
          </CardContent>
        </Card>
        <Card className="cursor-pointer transition hover:border-amber-500/50" onClick={() => setTab("transfers")}>
          <CardContent className="flex items-center justify-between pt-5">
            <div>
              <p className="text-xs text-slate-500">{t("Yoldaki Sevkiyatlar", "In-Transit Shipments")}</p>
              <p className="text-2xl font-bold text-slate-900">{activeTransfers}</p>
            </div>
            <Truck className="h-8 w-8 text-amber-600/80" />
          </CardContent>
        </Card>
        <Card className="cursor-pointer transition hover:border-emerald-500/50" onClick={() => setTab("approvals")}>
          <CardContent className="flex items-center justify-between pt-5">
            <div>
              <p className="text-xs text-slate-500">{t("Bekleyen Onaylar", "Pending Approvals")}</p>
              <p className="text-2xl font-bold text-slate-900">{pendingApprovals}</p>
            </div>
            <ShieldCheck className="h-8 w-8 text-emerald-600/80" />
          </CardContent>
        </Card>
      </div>

      {/* Tab Switcher */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
        {(
          [
            ["cycle-counts", t("Periyodik Sayımlar", "Cycle Counts"), ClipboardCheck],
            ["fefo", t("FEFO ve SKT Partileri", "FEFO & Expiry Batches"), CalendarClock],
            ["wave", t("Dalga Toplama (E-Ticaret)", "Wave Picking"), Route],
            ["ewaybill", t("e-İrsaliye Hızlı Kabul", "e-Waybill Receive"), FileSpreadsheet],
            ["transfers", t("Yoldaki Transferler", "In-Transit Transfers"), Truck],
            ["approvals", t("Onay Kuyruğu", "Approval Queue"), ShieldCheck],
          ] as const
        ).map(([key, label, Icon]) => (
          <Button key={key} variant={tab === key ? "default" : "outline"} size="sm" onClick={() => setTab(key)}>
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

      {/* TAB 1: CYCLE COUNTS */}
      {tab === "cycle-counts" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Dialog open={ccOpen} onOpenChange={setCcOpen}>
              <DialogTrigger asChild>
                <Button><Plus className="mr-2 h-4 w-4" />{t("Yeni Sayım Oturumu", "New Cycle Count Session")}</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>{t("Periyodik Sayım Oturumu Oluştur", "Create Cycle Count Session")}</DialogTitle></DialogHeader>
                <form
                  className="mt-4 space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    createCc.mutate();
                  }}
                >
                  <Input
                    placeholder={t("Oturum adı", "Session name")}
                    value={ccForm.name}
                    onChange={(e) => setCcForm({ ...ccForm, name: e.target.value })}
                    required
                  />
                  <Select
                    value={ccForm.warehouse_id || warehouses[0]?.id || ""}
                    onValueChange={(v) => setCcForm({ ...ccForm, warehouse_id: v })}
                  >
                    <SelectTrigger><SelectValue placeholder={t("Depo", "Warehouse")} /></SelectTrigger>
                    <SelectContent>
                      {warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                  <Input
                    type="number"
                    min="1"
                    max="200"
                    placeholder={t("Örneklenecek maks. raf", "Max bins to sample")}
                    value={ccForm.limit_bins}
                    onChange={(e) => setCcForm({ ...ccForm, limit_bins: e.target.value })}
                  />
                  <Button type="submit" className="w-full" disabled={createCc.isPending}>
                    {t("Oturumu Oluştur", "Create Session")}
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          </div>

          {sessions.length === 0 ? (
            <Card>
              <CardContent className="py-10 text-center text-sm text-slate-500">
                {t(
                  "Henüz periyodik sayım oturumu yok. Operasyonları durdurmadan raf stoklarını denetlemek için bir oturum başlatın.",
                  "No cycle count sessions yet. Start one to audit bin stock without halting operations."
                )}
              </CardContent>
            </Card>
          ) : (
            sessions.map((s) => {
              const isExpanded = activeSessionId === s.id;
              return (
                <Card key={s.id}>
                  <CardHeader className="flex flex-row items-center justify-between">
                    <div>
                      <CardTitle className="text-base text-slate-900">{s.name}</CardTitle>
                      <p className="text-xs text-slate-500">
                        {whName(s.warehouse_id)} · {s.line_count} {t("raf satırı", "bin lines")} · {t("Oluşturuldu:", "Created")} {formatDate(s.created_at)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={s.status === "completed" ? "success" : "warning"}>{ccStatusLabel(s.status)}</Badge>
                      <Button size="sm" variant="outline" onClick={() => setActiveSessionId(isExpanded ? null : s.id)}>
                        {isExpanded
                          ? t("Satırları Gizle", "Hide Lines")
                          : s.status === "open"
                            ? t("Say ve Mutabakat Yap", "Count & Reconcile")
                            : t("Sonuçları Görüntüle", "View Results")}
                      </Button>
                    </div>
                  </CardHeader>
                  {isExpanded && (
                    <CardContent className="space-y-4">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>{t("Ürün", "Product")}</TableHead>
                            <TableHead>{t("Raf", "Bin")}</TableHead>
                            <TableHead>{t("Beklenen", "Expected")}</TableHead>
                            <TableHead>{t("Sayılan", "Counted")}</TableHead>
                            <TableHead>{t("Fark", "Variance")}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {s.lines.map((ln) => {
                            const val = countedMap[ln.id] ?? String(ln.counted_qty ?? ln.expected_qty);
                            const variance = s.status === "completed" ? ln.variance : Number(val) - ln.expected_qty;
                            return (
                              <TableRow key={ln.id}>
                                <TableCell className="text-slate-900">{prodLabel(ln.product_id)}</TableCell>
                                <TableCell className="font-mono text-blue-700">{binCode(ln.bin_id)}</TableCell>
                                <TableCell>{ln.expected_qty}</TableCell>
                                <TableCell>
                                  {s.status === "open" ? (
                                    <Input
                                      type="number"
                                      min="0"
                                      step="any"
                                      className="h-8 w-24"
                                      value={val}
                                      onChange={(e) => setCountedMap({ ...countedMap, [ln.id]: e.target.value })}
                                    />
                                  ) : (
                                    ln.counted_qty
                                  )}
                                </TableCell>
                                <TableCell className={variance && variance !== 0 ? "font-semibold text-amber-600" : "text-slate-500"}>
                                  {variance !== null && variance !== undefined ? (variance > 0 ? `+${variance}` : variance) : "0"}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                      {s.status === "open" && (
                        <div className="flex justify-end">
                          <Button onClick={() => completeCc.mutate(s)} disabled={completeCc.isPending}>
                            <PackageCheck className="mr-2 h-4 w-4" />
                            {completeCc.isPending
                              ? t("Mutabakat yapılıyor...", "Reconciling...")
                              : t("Tamamla ve Farkları İşle", "Complete & Post Variances")}
                          </Button>
                        </div>
                      )}
                    </CardContent>
                  )}
                </Card>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: FEFO BATCHES */}
      {tab === "fefo" && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {t("İlk Süresi Dolacak İlk Çıkar (FEFO) Parti Kuyruğu", "First-Expired, First-Out (FEFO) Batch Queue")}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            {batches.length === 0 ? (
              <p className="p-8 text-center text-sm text-slate-500">
                {t(
                  "Henüz lot/parti kaydı bulunamadı. Partiler en erken son kullanma tarihine göre otomatik sıralanır.",
                  "No lot/batch records found yet. Batches are automatically ranked here by earliest expiry date."
                )}
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{t("Parti No", "Batch #")}</TableHead>
                    <TableHead>SKU</TableHead>
                    <TableHead>{t("Ürün", "Product")}</TableHead>
                    <TableHead>{t("Üretim Tarihi", "Manufactured")}</TableHead>
                    <TableHead>{t("Son Kullanma Tarihi", "Expires On")}</TableHead>
                    <TableHead>{t("FEFO Önceliği", "FEFO Priority")}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {batches.map((b) => (
                    <TableRow key={b.id}>
                      <TableCell className="font-mono text-blue-700">{b.batch_number}</TableCell>
                      <TableCell className="font-mono text-slate-600">{b.sku}</TableCell>
                      <TableCell className="font-medium text-slate-900">{b.product_name}</TableCell>
                      <TableCell className="text-xs text-slate-500">{b.manufactured_on ?? "—"}</TableCell>
                      <TableCell className="font-mono text-xs text-slate-700">{b.expires_on ?? "—"}</TableCell>
                      <TableCell>{getExpiryBadge(b.expires_on)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 3: IN-TRANSIT TRANSFERS */}
      {tab === "transfers" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Dialog open={trOpen} onOpenChange={setTrOpen}>
              <DialogTrigger asChild>
                <Button><Plus className="mr-2 h-4 w-4" />{t("Transfer Sevk Et", "Dispatch Transfer")}</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>{t("Depolar Arası Transfer Sevk Et", "Dispatch Inter-Warehouse Transfer")}</DialogTitle></DialogHeader>
                <form
                  className="mt-4 space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    createTr.mutate();
                  }}
                >
                  <Select value={trForm.product_id} onValueChange={(v) => setTrForm({ ...trForm, product_id: v })}>
                    <SelectTrigger><SelectValue placeholder={t("Ürün Seçin", "Select Product")} /></SelectTrigger>
                    <SelectContent>{products.map((p) => <SelectItem key={p.id} value={p.id}>{p.sku} — {p.name}</SelectItem>)}</SelectContent>
                  </Select>
                  <div className="grid grid-cols-2 gap-2">
                    <Select value={trForm.from_warehouse_id} onValueChange={(v) => setTrForm({ ...trForm, from_warehouse_id: v, from_bin_id: "" })}>
                      <SelectTrigger><SelectValue placeholder={t("Çıkış Deposu", "From Warehouse")} /></SelectTrigger>
                      <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
                    </Select>
                    <Select value={trForm.from_bin_id} onValueChange={(v) => setTrForm({ ...trForm, from_bin_id: v })}>
                      <SelectTrigger><SelectValue placeholder={t("Çıkış Rafı", "From Bin")} /></SelectTrigger>
                      <SelectContent>{fromBins.map((b) => <SelectItem key={b.id} value={b.id}>{b.code}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <Select value={trForm.to_warehouse_id} onValueChange={(v) => setTrForm({ ...trForm, to_warehouse_id: v, to_bin_id: "" })}>
                      <SelectTrigger><SelectValue placeholder={t("Hedef Depo", "To Warehouse")} /></SelectTrigger>
                      <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
                    </Select>
                    <Select value={trForm.to_bin_id} onValueChange={(v) => setTrForm({ ...trForm, to_bin_id: v })}>
                      <SelectTrigger><SelectValue placeholder={t("Hedef Raf", "To Bin")} /></SelectTrigger>
                      <SelectContent>{toBins.map((b) => <SelectItem key={b.id} value={b.id}>{b.code}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  <Input
                    type="number"
                    min="1"
                    placeholder={t("Miktar", "Quantity")}
                    value={trForm.quantity}
                    onChange={(e) => setTrForm({ ...trForm, quantity: e.target.value })}
                    required
                  />
                  <Input
                    placeholder={t("Transfer notları (isteğe bağlı)", "Transfer notes (optional)")}
                    value={trForm.notes}
                    onChange={(e) => setTrForm({ ...trForm, notes: e.target.value })}
                  />
                  <Button type="submit" className="w-full" disabled={createTr.isPending}>
                    {t("Yoldaki Transferi Sevk Et", "Dispatch In-Transit")}
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          </div>

          <Card>
            <CardContent className="p-0">
              {transfers.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500">
                  {t("Henüz depolar arası transfer yok.", "No inter-warehouse transfers yet.")}
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("Transfer No", "Transfer #")}</TableHead>
                      <TableHead>{t("Ürün", "Product")}</TableHead>
                      <TableHead>{t("Güzergâh", "Route")}</TableHead>
                      <TableHead>{t("Adet", "Qty")}</TableHead>
                      <TableHead>{t("Durum", "Status")}</TableHead>
                      <TableHead>{t("Sevk Tarihi", "Dispatched")}</TableHead>
                      <TableHead className="text-right">{t("İşlem", "Action")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {transfers.map((tr) => (
                      <TableRow key={tr.id}>
                        <TableCell className="font-mono text-blue-700">{tr.transfer_number}</TableCell>
                        <TableCell className="text-slate-900">{prodLabel(tr.product_id)}</TableCell>
                        <TableCell className="text-xs text-slate-600">
                          {whName(tr.from_warehouse_id)} → {whName(tr.to_warehouse_id)}
                        </TableCell>
                        <TableCell className="font-semibold text-slate-900">{tr.quantity}</TableCell>
                        <TableCell>
                          <Badge variant={tr.status === "received" ? "success" : "warning"}>{trStatusLabel(tr.status)}</Badge>
                        </TableCell>
                        <TableCell className="text-xs text-slate-500">{formatDate(tr.dispatched_at)}</TableCell>
                        <TableCell className="text-right">
                          {tr.status === "in_transit" ? (
                            <Button size="sm" onClick={() => receiveTr.mutate(tr.id)} disabled={receiveTr.isPending}>
                              {t("Teslimatı Onayla", "Confirm Receipt")}
                            </Button>
                          ) : (
                            <span className="text-xs text-slate-500">{t("Tamamlandı", "Completed")}</span>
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

      {/* TAB 4: UNIFIED APPROVAL QUEUE */}
      {tab === "approvals" && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <Dialog open={apOpen} onOpenChange={setApOpen}>
              <DialogTrigger asChild>
                <Button><Plus className="mr-2 h-4 w-4" />{t("Onay Talebi Gönder", "Submit Approval Request")}</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader><DialogTitle>{t("Yeni Yönetişim Onay Talebi", "New Governance Approval Request")}</DialogTitle></DialogHeader>
                <form
                  className="mt-4 space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    createAp.mutate();
                  }}
                >
                  <Select value={apForm.request_type} onValueChange={(v) => setApForm({ ...apForm, request_type: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="purchase_order">
                        {t("Satın Alma Siparişi (Onayda otomatik SAS oluşturur)", "Purchase Order (Auto-creates PO on approval)")}
                      </SelectItem>
                      <SelectItem value="stock_adjustment">{t("Stok Düzeltmesi", "Stock Adjustment")}</SelectItem>
                      <SelectItem value="layout_draft">{t("3D Yerleşim Taslağı Yayınlama", "3D Layout Draft Promotion")}</SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    placeholder={t("Talep başlığı", "Request title")}
                    value={apForm.title}
                    onChange={(e) => setApForm({ ...apForm, title: e.target.value })}
                    required
                  />
                  {apForm.request_type === "purchase_order" && (
                    <>
                      <Select
                        value={apForm.warehouse_id || warehouses[0]?.id || ""}
                        onValueChange={(v) => setApForm({ ...apForm, warehouse_id: v })}
                      >
                        <SelectTrigger><SelectValue placeholder={t("Hedef Depo", "Destination Warehouse")} /></SelectTrigger>
                        <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
                      </Select>
                      <Select
                        value={apForm.product_id || products[0]?.id || ""}
                        onValueChange={(v) => setApForm({ ...apForm, product_id: v })}
                      >
                        <SelectTrigger><SelectValue placeholder={t("Ürün", "Product")} /></SelectTrigger>
                        <SelectContent>{products.map((p) => <SelectItem key={p.id} value={p.id}>{p.sku} — {p.name}</SelectItem>)}</SelectContent>
                      </Select>
                      <div className="grid grid-cols-2 gap-2">
                        <Input
                          type="number"
                          min="1"
                          placeholder={t("Sipariş Miktarı", "Order Qty")}
                          value={apForm.quantity}
                          onChange={(e) => setApForm({ ...apForm, quantity: e.target.value })}
                        />
                        <Input
                          placeholder={t("Tedarikçi Adı", "Supplier Name")}
                          value={apForm.supplier_name}
                          onChange={(e) => setApForm({ ...apForm, supplier_name: e.target.value })}
                        />
                      </div>
                    </>
                  )}
                  <Button type="submit" className="w-full" disabled={createAp.isPending}>
                    {t("Onaya Gönder", "Submit for Approval")}
                  </Button>
                </form>
              </DialogContent>
            </Dialog>
          </div>

          <Card>
            <CardContent className="p-0">
              {approvals.length === 0 ? (
                <p className="p-8 text-center text-sm text-slate-500">
                  {t("Kuyrukta onay talebi bulunmuyor.", "No approval requests in the queue.")}
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{t("Tür", "Type")}</TableHead>
                      <TableHead>{t("Başlık", "Title")}</TableHead>
                      <TableHead>{t("Durum", "Status")}</TableHead>
                      <TableHead>{t("Talep Tarihi", "Requested")}</TableHead>
                      <TableHead className="text-right">{t("Karar", "Decision")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {approvals.map((a) => (
                      <TableRow key={a.id}>
                        <TableCell><Badge variant="outline">{apTypeLabel(a.request_type)}</Badge></TableCell>
                        <TableCell>
                          <p className="font-medium text-slate-900">{a.title}</p>
                          {a.decision_note && <p className="text-xs text-slate-500">{a.decision_note}</p>}
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              a.status === "approved"
                                ? "success"
                                : a.status === "rejected"
                                  ? "destructive"
                                  : "warning"
                            }
                          >
                            {apStatusLabel(a.status)}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-xs text-slate-500">{formatDate(a.created_at)}</TableCell>
                        <TableCell className="text-right">
                          {a.status === "pending" ? (
                            <div className="flex justify-end gap-2">
                              <Button
                                size="sm"
                                onClick={() => decideAp.mutate({ id: a.id, decision: "approved" })}
                                disabled={decideAp.isPending}
                              >
                                <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                                {t("Onayla", "Approve")}
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => decideAp.mutate({ id: a.id, decision: "rejected" })}
                                disabled={decideAp.isPending}
                              >
                                <XCircle className="mr-1 h-3.5 w-3.5 text-red-500" />
                                {t("Reddet", "Reject")}
                              </Button>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-500">
                              {a.decided_at ? formatDate(a.decided_at) : t("Karar Verildi", "Decided")}
                            </span>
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

      {/* TAB 5: E-COMMERCE WAVE PICKING */}
      {tab === "wave" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Route className="h-4 w-4 text-blue-600" />
              {t("Toplu Dalga Toplama (Wave Picking — Koridor & FEFO Sıralı)", "Batch Wave Picking (Corridor & FEFO Sorted)")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-full sm:w-64">
                <label className="mb-1 block text-xs font-medium text-slate-600">{t("Depo Seç", "Select Warehouse")}</label>
                <Select value={waveWhId || warehouses[0]?.id || ""} onValueChange={setWaveWhId}>
                  <SelectTrigger><SelectValue placeholder={t("Depo seçin", "Choose warehouse")} /></SelectTrigger>
                  <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <Button
                disabled={runWavePick.isPending || (!waveWhId && !warehouses[0]?.id)}
                onClick={() => runWavePick.mutate(waveWhId || warehouses[0]?.id || "")}
              >
                <Route className="mr-2 h-4 w-4" />
                {runWavePick.isPending ? t("Hesaplanıyor...", "Generating...") : t("Açık Siparişlerden Dalga Oluştur", "Generate Wave from Open Orders")}
              </Button>
            </div>
            {waveResult && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <Badge>{waveResult.wave_number}</Badge>
                  <Badge variant="outline">{waveResult.orders_included.length} {t("sipariş", "orders")}</Badge>
                  <Badge variant="success">{waveResult.total_units} {t("toplam adet", "total units")}</Badge>
                </div>
                {waveResult.stops.length === 0 ? (
                  <p className="text-sm text-slate-500">{t("Bu depoda toplanacak açık çıkış siparişi bulunamadı.", "No open outbound orders to pick in this warehouse.")}</p>
                ) : (
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>#</TableHead>
                        <TableHead>{t("Raf / Göz", "Bin")}</TableHead>
                        <TableHead>SKU</TableHead>
                        <TableHead>{t("Ürün", "Product")}</TableHead>
                        <TableHead>{t("Toplanacak", "Pick Qty")}</TableHead>
                        <TableHead>{t("Parti / SKT", "Batch / Expiry")}</TableHead>
                        <TableHead>{t("Siparişler", "Orders")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {waveResult.stops.map((st) => (
                        <TableRow key={`${st.sequence}-${st.bin_code}`}>
                          <TableCell className="font-bold">{st.sequence}</TableCell>
                          <TableCell className="font-mono font-semibold text-blue-700">{st.bin_code}</TableCell>
                          <TableCell className="font-mono">{st.sku}</TableCell>
                          <TableCell>{st.product_name}</TableCell>
                          <TableCell className="font-bold">{st.pick_qty}</TableCell>
                          <TableCell className="text-xs">{st.batch_number || "—"} {st.expires_on ? `(${st.expires_on})` : ""}</TableCell>
                          <TableCell className="text-xs">{st.orders.join(", ")}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* TAB 6: GİB e-İRSALİYE FAST RECEIVING */}
      {tab === "ewaybill" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <FileSpreadsheet className="h-4 w-4 text-emerald-600" />
              {t("GİB e-İrsaliye Hızlı Mal Kabul & Otomatik Raf Önerisi", "e-Waybill Fast Receiving & Auto Putaway")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">{t("Hedef Depo", "Target Warehouse")}</label>
                <Select value={ewbWhId || warehouses[0]?.id || ""} onValueChange={setEwbWhId}>
                  <SelectTrigger><SelectValue placeholder={t("Depo seçin", "Select warehouse")} /></SelectTrigger>
                  <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">{t("e-İrsaliye No", "Waybill No")}</label>
                <Input value={ewbNo} onChange={(e) => setEwbNo(e.target.value)} />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">{t("Tedarikçi (Opsiyonel)", "Supplier (Optional)")}</label>
                <Input value={ewbSupplier} onChange={(e) => setEwbSupplier(e.target.value)} placeholder="Anadolu Tedarik A.Ş." />
              </div>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                {t("İrsaliye Satırları (Her satır: SKU, Miktar, Opsiyonel Parti)", "Waybill Lines (Each line: SKU, Qty, Optional Batch)")}
              </label>
              <textarea
                rows={4}
                value={ewbLinesText}
                onChange={(e) => setEwbLinesText(e.target.value)}
                className="w-full rounded-lg border border-slate-200 p-2.5 font-mono text-xs"
              />
            </div>
            <Button
              disabled={runEWaybill.isPending || (!ewbWhId && !warehouses[0]?.id)}
              onClick={() => {
                if (!ewbWhId && warehouses[0]?.id) setEwbWhId(warehouses[0].id);
                runEWaybill.mutate();
              }}
            >
              <PackageCheck className="mr-2 h-4 w-4" />
              {runEWaybill.isPending ? t("Kabul Ediliyor...", "Receiving...") : t("Mal Kabulü Yap ve Raflara Yerleştir", "Receive & Auto-Putaway")}
            </Button>
            {ewbResult && (
              <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/70 p-3 text-xs">
                <p className="font-semibold text-emerald-900">
                  {t(`İrsaliye ${ewbResult.waybill_no}: ${ewbResult.received_count} satır stoğa ve 3D raflara işlendi.`, `Waybill ${ewbResult.waybill_no}: ${ewbResult.received_count} lines received.`)}
                </p>
                {ewbResult.unmatched_skus.length > 0 && (
                  <p className="text-amber-700">{t("Eşleşmeyen SKU:", "Unmatched SKUs:")} {ewbResult.unmatched_skus.join(", ")}</p>
                )}
                {ewbResult.putaway_plan.map((p, i) => (
                  <div key={i} className="flex items-center justify-between rounded bg-white px-2.5 py-1.5">
                    <span><b className="font-mono">{p.sku}</b> — {p.product_name} (+{p.quantity})</span>
                    <Badge variant="outline" className="font-mono">→ {p.suggested_bin_code}</Badge>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
