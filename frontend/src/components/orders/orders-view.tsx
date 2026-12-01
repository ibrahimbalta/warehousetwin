"use client";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, ShoppingCart } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api, ApiError } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";
import { formatDate } from "@/lib/utils";

export interface OrderLine {
  id: string;
  product_id: string;
  sku: string;
  product_name: string;
  quantity: number;
  quantity_allocated: number;
  quantity_picked: number;
  quantity_received: number;
}

export interface OrderItem {
  id: string;
  order_number: string;
  order_type: string;
  status: string;
  warehouse_id: string;
  warehouse_name?: string;
  partner_name?: string;
  priority: number;
  created_at: string;
  lines: OrderLine[];
}

interface WarehouseItem { id: string; name: string }
interface ProductItem { id: string; sku: string; name: string }
interface BinItem { id: string; code: string }

const DONE = ["allocated", "packed", "shipped", "received", "cancelled"];

export function statusVariant(s: string): "success" | "warning" | "default" | "destructive" | "secondary" {
  if (["shipped", "received"].includes(s)) return "success";
  if (["packed", "allocated"].includes(s)) return "default";
  if (s === "cancelled") return "destructive";
  return "warning";
}

function orderTypeLabel(t: string, isTr: boolean): string {
  if (!isTr) return t === "outbound" ? "Outbound" : t === "inbound" ? "Inbound" : t;
  const map: Record<string, string> = {
    outbound: "Sevkiyat",
    inbound: "Mal Kabul",
  };
  return map[t] ?? t;
}

function orderStatusLabel(s: string, isTr: boolean): string {
  if (!isTr) return s;
  const map: Record<string, string> = {
    draft: "Taslak",
    new: "Yeni",
    open: "Açık",
    pending: "Beklemede",
    confirmed: "Onaylandı",
    allocated: "Tahsis Edildi",
    picking: "Toplanıyor",
    picked: "Toplandı",
    packed: "Paketlendi",
    shipped: "Sevk Edildi",
    received: "Teslim Alındı",
    cancelled: "İptal Edildi",
  };
  return map[s] ?? s;
}

function ReceiveDialog({ order, onDone }: { order: OrderItem; onDone: () => void }) {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (t: string, e: string) => (isTr ? t : e);
  const [open, setOpen] = useState(false);
  const [binId, setBinId] = useState("");
  const [error, setError] = useState("");
  const { data: bins = [] } = useQuery<BinItem[]>({
    queryKey: ["bins", order.warehouse_id],
    queryFn: () => api.get(`/warehouses/${order.warehouse_id}/bins`),
    enabled: open,
  });
  const receive = useMutation({
    mutationFn: () =>
      api.post(
        `/orders/${order.id}/receive`,
        order.lines
          .filter((l) => l.quantity - l.quantity_received > 0)
          .map((l) => ({ order_line_id: l.id, bin_id: binId, quantity: l.quantity - l.quantity_received }))
      ),
    onSuccess: () => { setOpen(false); onDone(); },
    onError: (e) => setError(e instanceof ApiError ? e.message : tr("Teslim alma başarısız", "Receive failed")),
  });
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button size="sm" variant="outline">{tr("Teslim Al", "Receive")}</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>{tr("Teslim Al", "Receive")} {order.order_number}</DialogTitle></DialogHeader>
        <div className="mt-4 space-y-4">
          <p className="text-sm text-slate-500">
            {tr("Bekleyen tüm kalemler seçilen rafa teslim alınacaktır.", "All outstanding lines will be received into the chosen bin.")}
          </p>
          <Select value={binId} onValueChange={setBinId}>
            <SelectTrigger><SelectValue placeholder={tr("Mal kabul rafı seçin", "Select receiving bin")} /></SelectTrigger>
            <SelectContent>
              {bins.slice(0, 200).map((b) => <SelectItem key={b.id} value={b.id}>{b.code}</SelectItem>)}
            </SelectContent>
          </Select>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <Button className="w-full" disabled={!binId || receive.isPending} onClick={() => receive.mutate()}>
            {receive.isPending ? tr("Teslim alınıyor...", "Receiving...") : tr("Teslimatı Onayla", "Confirm Receipt")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function OrdersView({ fixedType, title, subtitle, statuses }: {
  fixedType?: "inbound" | "outbound";
  title: string;
  subtitle: string;
  statuses?: string[];
}) {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (t: string, e: string) => (isTr ? t : e);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ order_type: fixedType ?? "outbound", warehouse_id: "", partner_name: "", product_id: "", quantity: "1" });

  const { data: orders = [], isLoading } = useQuery<OrderItem[]>({
    queryKey: ["orders", fixedType ?? "all"],
    queryFn: () => api.get("/orders", fixedType ? { order_type: fixedType } : undefined),
  });
  const { data: warehouses = [] } = useQuery<WarehouseItem[]>({ queryKey: ["warehouses"], queryFn: () => api.get("/warehouses") });
  const { data: products = [] } = useQuery<ProductItem[]>({ queryKey: ["products"], queryFn: () => api.get("/products") });

  const refresh = () => qc.invalidateQueries({ queryKey: ["orders"] });
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: string }) =>
      api.post(`/orders/${id}/${action}`, action === "ship" ? { carrier: "DHL Express" } : undefined),
    onSuccess: refresh,
    onError: (e) => setError(e instanceof ApiError ? e.message : tr("İşlem başarısız", "Action failed")),
  });
  const create = useMutation({
    mutationFn: () =>
      api.post("/orders", {
        order_type: form.order_type,
        warehouse_id: form.warehouse_id,
        partner_name: form.partner_name || null,
        lines: [{ product_id: form.product_id, quantity: Number(form.quantity) }],
      }),
    onSuccess: () => { refresh(); setOpen(false); setError(""); },
    onError: (e) => setError(e instanceof ApiError ? e.message : tr("Oluşturma başarısız", "Create failed")),
  });

  const shown = statuses ? orders.filter((o) => statuses.includes(o.status)) : orders;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
          <p className="text-sm text-slate-500">{subtitle}</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" />{tr("Yeni Sipariş", "New Order")}</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>{tr("Sipariş Oluştur", "Create Order")}</DialogTitle></DialogHeader>
            <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
              {!fixedType && (
                <Select value={form.order_type} onValueChange={(v) => setForm({ ...form, order_type: v as "inbound" | "outbound" })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="outbound">{tr("Sevkiyat", "Outbound")}</SelectItem>
                    <SelectItem value="inbound">{tr("Mal Kabul", "Inbound")}</SelectItem>
                  </SelectContent>
                </Select>
              )}
              <Select value={form.warehouse_id} onValueChange={(v) => setForm({ ...form, warehouse_id: v })}>
                <SelectTrigger><SelectValue placeholder={tr("Depo", "Warehouse")} /></SelectTrigger>
                <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
              </Select>
              <Input placeholder={tr("Müşteri / Tedarikçi", "Customer / Supplier")} value={form.partner_name} onChange={(e) => setForm({ ...form, partner_name: e.target.value })} />
              <Select value={form.product_id} onValueChange={(v) => setForm({ ...form, product_id: v })}>
                <SelectTrigger><SelectValue placeholder={tr("Ürün", "Product")} /></SelectTrigger>
                <SelectContent>{products.map((p) => <SelectItem key={p.id} value={p.id}>{p.sku} — {p.name}</SelectItem>)}</SelectContent>
              </Select>
              <Input type="number" min="1" placeholder={tr("Miktar", "Quantity")} value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} />
              {error && <p className="text-sm text-red-600">{error}</p>}
              <Button type="submit" className="w-full" disabled={!form.warehouse_id || !form.product_id || create.isPending}>
                {create.isPending ? tr("Oluşturuluyor...", "Creating...") : tr("Sipariş Oluştur", "Create Order")}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {error && !open && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-slate-500">{tr("Siparişler yükleniyor...", "Loading orders...")}</div>
          ) : shown.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-12 text-slate-500">
              <ShoppingCart className="h-10 w-10 text-slate-400" />
              <p>{tr("Sipariş bulunamadı.", "No orders found.")}</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tr("Sipariş", "Order")}</TableHead>
                  <TableHead>{tr("Tür", "Type")}</TableHead>
                  <TableHead>{tr("İş Ortağı", "Partner")}</TableHead>
                  <TableHead>{tr("Kalemler", "Lines")}</TableHead>
                  <TableHead>{tr("Durum", "Status")}</TableHead>
                  <TableHead>{tr("Oluşturulma", "Created")}</TableHead>
                  <TableHead className="text-right">{tr("İşlemler", "Actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((o) => (
                  <TableRow key={o.id}>
                    <TableCell className="font-mono text-blue-700">{o.order_number}</TableCell>
                    <TableCell><Badge variant="outline">{orderTypeLabel(o.order_type, isTr)}</Badge></TableCell>
                    <TableCell>{o.partner_name || "—"}</TableCell>
                    <TableCell className="text-xs text-slate-500">
                      {o.lines.map((l) => `${l.sku} × ${l.quantity}`).join(", ")}
                    </TableCell>
                    <TableCell><Badge variant={statusVariant(o.status)}>{orderStatusLabel(o.status, isTr)}</Badge></TableCell>
                    <TableCell className="text-xs text-slate-500">{formatDate(o.created_at)}</TableCell>
                    <TableCell className="space-x-2 text-right">
                      {o.order_type === "outbound" && !DONE.includes(o.status) && (
                        <Button size="sm" variant="outline" onClick={() => act.mutate({ id: o.id, action: "allocate" })}>
                          {tr("Tahsis Et", "Allocate")}
                        </Button>
                      )}
                      {o.order_type === "outbound" && ["allocated", "open", "new", "pending"].includes(o.status) && (
                        <Button size="sm" variant="outline" onClick={() => act.mutate({ id: o.id, action: "pick-pack" })}>
                          {tr("Topla & Paketle", "Pick & Pack")}
                        </Button>
                      )}
                      {o.order_type === "outbound" && o.status === "packed" && (
                        <Button size="sm" onClick={() => act.mutate({ id: o.id, action: "ship" })}>
                          {tr("Sevk Et", "Ship")}
                        </Button>
                      )}
                      {o.order_type === "inbound" && o.status !== "received" && o.status !== "cancelled" && (
                        <ReceiveDialog order={o} onDone={refresh} />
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
  );
}
