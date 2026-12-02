"use client";
import React, { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Package, Plus, Minus, RefreshCw, Trash2, RotateCw, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Copy, ArrowLeftRight, ClipboardList } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, ApiError } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";
import { formatDate, formatNumber } from "@/lib/utils";
import type { TwinRack } from "./warehouse-scene";

interface ProductOpt {
  id: string;
  sku: string;
  name: string;
}

interface BinOpt {
  id: string;
  code: string;
  max_capacity_units?: number;
}

interface MovementRow {
  id: string;
  sku: string;
  bin_code: string;
  movement_type: string;
  quantity_delta: number;
  balance_after: number;
  reason?: string | null;
  created_at: string;
}

export function RackInspector({
  rack,
  warehouseId,
  onRackDeleted,
}: {
  rack: TwinRack | null;
  warehouseId?: string | null;
  onRackDeleted?: () => void;
}) {
  const qc = useQueryClient();
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);

  const [productId, setProductId] = useState("");
  const [binId, setBinId] = useState("");
  const [qty, setQty] = useState("50");
  const [transferMode, setTransferMode] = useState(false);
  const [targetBinId, setTargetBinId] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const { data: products = [] } = useQuery<ProductOpt[]>({
    queryKey: ["products"],
    queryFn: () => api.get("/products"),
    enabled: !!warehouseId && !!rack,
  });

  const { data: allBins = [] } = useQuery<BinOpt[]>({
    queryKey: ["warehouse-bins", warehouseId],
    queryFn: () => api.get(`/warehouses/${warehouseId}/bins`),
    enabled: !!warehouseId && !!rack,
  });

  const { data: whMovements = [] } = useQuery<MovementRow[]>({
    queryKey: ["rack-movements", warehouseId],
    queryFn: () => api.get(`/inventory/movements?warehouse_id=${warehouseId}&limit=40`),
    enabled: !!warehouseId && !!rack,
  });

  const rackBins = useMemo(() => {
    if (!rack) return [];
    const prefix = `${rack.code}-`;
    const matched = allBins.filter((b) => b.code.startsWith(prefix) || b.code === rack.code);
    return matched.length > 0 ? matched : allBins.slice(0, 12);
  }, [allBins, rack]);

  const rackMovements = useMemo(() => {
    if (!rack) return [];
    const binCodes = new Set(rackBins.map((b) => b.code));
    const skus = new Set(rack.items.map((it) => it.sku));
    return whMovements.filter((m) => binCodes.has(m.bin_code) || skus.has(m.sku)).slice(0, 8);
  }, [whMovements, rackBins, rack]);

  useEffect(() => {
    if (!rack) return;
    setMsg("");
    setErr("");
    if (rack.items.length > 0) {
      setProductId(rack.items[0].product_id);
    } else if (products.length > 0 && !productId) {
      setProductId(products[0].id);
    }
  }, [rack, products, productId]);

  useEffect(() => {
    if (rackBins.length > 0 && !rackBins.some((b) => b.id === binId)) {
      setBinId(rackBins[0].id);
    }
  }, [rackBins, binId]);

  const adjustStock = useMutation({
    mutationFn: (mode: "receipt" | "issue") => {
      const amount = Math.max(1, Number(qty) || 1);
      return api.post("/inventory/adjust", {
        warehouse_id: warehouseId,
        product_id: productId,
        bin_id: binId,
        movement_type: mode,
        quantity_delta: amount,
        reason: mode === "receipt" ? `3D Studio rack putaway (${rack?.code})` : `3D Studio rack pick/issue (${rack?.code})`,
      });
    },
    onSuccess: (_res, mode) => {
      setErr("");
      setMsg(
        mode === "receipt"
          ? tr(`+${qty} adet rafa eklendi (3D görünüm güncellendi).`, `+${qty} units added to rack (3D updated).`)
          : tr(`-${qty} adet raftan çıkarıldı (3D görünüm güncellendi).`, `-${qty} units removed from rack (3D updated).`)
      );
      qc.invalidateQueries({ queryKey: ["digital-twin"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["inventory-balances"] });
      qc.invalidateQueries({ queryKey: ["inventory-movements"] });
      qc.invalidateQueries({ queryKey: ["rack-movements", warehouseId] });
    },
    onError: (e: unknown) => {
      setMsg("");
      setErr(e instanceof ApiError ? e.message : tr("Stok işlemi başarısız.", "Stock adjustment failed."));
    },
  });

  const moveRack = useMutation({
    mutationFn: (body: { x?: number; y?: number; rotate_90?: boolean }) =>
      api.patch(`/digital-twin/${warehouseId}/racks/${rack?.id}`, body),
    onSuccess: () => {
      setErr("");
      qc.invalidateQueries({ queryKey: ["digital-twin"] });
    },
    onError: (e: unknown) => setErr(e instanceof ApiError ? e.message : tr("Raf taşınamadı.", "Failed to move rack.")),
  });

  const deleteRack = useMutation({
    mutationFn: () => api.del(`/digital-twin/${warehouseId}/racks/${rack?.id}`),
    onSuccess: () => {
      setErr("");
      qc.invalidateQueries({ queryKey: ["digital-twin"] });
      qc.invalidateQueries({ queryKey: ["warehouse-bins", warehouseId] });
      onRackDeleted?.();
    },
    onError: (e: unknown) => setErr(e instanceof ApiError ? e.message : tr("Raf silinemedi.", "Failed to delete rack.")),
  });

  const duplicateRack = useMutation({
    mutationFn: () =>
      api.post(`/digital-twin/${warehouseId}/racks`, {
        x: Number(( (rack?.x ?? 2) + (rack?.length_m ?? 3) + 0.35 ).toFixed(2)),
        y: rack?.y ?? 2,
        length_m: rack?.length_m ?? 3.0,
        depth_m: rack?.depth_m ?? 1.2,
        height_m: rack?.height_m ?? 4.5,
        shelf_count: 4,
      }),
    onSuccess: () => {
      setErr("");
      setMsg(tr("Raf yanına çoğaltıldı (3D güncellendi).", "Rack duplicated beside current rack."));
      qc.invalidateQueries({ queryKey: ["digital-twin"] });
      qc.invalidateQueries({ queryKey: ["warehouse-bins", warehouseId] });
    },
    onError: (e: unknown) => setErr(e instanceof ApiError ? e.message : tr("Raf çoğaltılamadı.", "Failed to duplicate rack.")),
  });

  const assignTask = useMutation({
    mutationFn: (taskType: "count" | "pick" | "putaway") => {
      const label = taskType === "count" ? tr("Raf Sayımı", "Cycle Count") : taskType === "pick" ? tr("Sipariş Toplama", "Pick Task") : tr("Raf Yerleştirme", "Putaway");
      return api.post("/wms/tasks", {
        warehouse_id: warehouseId,
        task_type: taskType,
        priority: "high",
        title: `${rack?.code} — ${label}`,
        product_id: productId || undefined,
        from_bin_id: binId || undefined,
        quantity: Math.max(1, Number(qty) || 1),
      });
    },
    onSuccess: () => {
      setErr("");
      setMsg(tr("Görev mobil barkod terminaline gönderildi!", "Task dispatched to mobile scanner queue!"));
      qc.invalidateQueries({ queryKey: ["wms-floor-tasks"] });
    },
    onError: (e: unknown) => setErr(e instanceof ApiError ? e.message : tr("Görev oluşturulamadı.", "Failed to create task.")),
  });

  const transferStock = useMutation({
    mutationFn: () =>
      api.post("/inventory/transfer", {
        product_id: productId,
        from_warehouse_id: warehouseId,
        from_bin_id: binId,
        to_warehouse_id: warehouseId,
        to_bin_id: targetBinId,
        quantity: Math.max(1, Number(qty) || 1),
        reason: `3D Map Transfer from ${rack?.code}`,
      }),
    onSuccess: () => {
      setErr("");
      setTransferMode(false);
      setMsg(tr(`${qty} adet hedef rafa taşındı.`, `Transferred ${qty} units to target bin.`));
      qc.invalidateQueries({ queryKey: ["digital-twin"] });
      qc.invalidateQueries({ queryKey: ["executive-report"] });
      qc.invalidateQueries({ queryKey: ["inventory-balances"] });
      qc.invalidateQueries({ queryKey: ["rack-movements", warehouseId] });
    },
    onError: (e: unknown) => setErr(e instanceof ApiError ? e.message : tr("Transfer başarısız.", "Transfer failed.")),
  });

  const statusLabel = (s: string) => {
    if (!isTr) return s;
    const map: Record<string, string> = {
      normal: "normal",
      warning: "uyarı",
      critical: "kritik",
      empty: "boş",
    };
    return map[s] ?? s;
  };

  if (!rack) {
    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-sm text-slate-900">
            <Package className="h-4 w-4 text-blue-600" />
            {tr("Raf Denetçisi", "Rack Inspector")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-center text-sm text-slate-500">
            {tr("Envanterini incelemek için bir rafa tıklayın", "Click a rack to inspect its inventory")}
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-blue-200">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center justify-between text-sm text-slate-900">
          <span className="flex items-center gap-2">
            <Package className="h-4 w-4 text-blue-600" />
            {tr("Raf", "Rack")} {rack.code}
          </span>
          <Badge
            variant={
              rack.status === "normal" ? "success" : rack.status === "warning" ? "warning" : rack.status === "critical" ? "destructive" : "outline"
            }
          >
            {statusLabel(rack.status)}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
            <span className="text-slate-500">{tr("Eldeki", "On Hand")}</span>
            <p className="text-lg font-bold text-slate-900">{formatNumber(rack.on_hand)}</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2">
            <span className="text-slate-500">{tr("Kapasite", "Capacity")}</span>
            <p className="text-lg font-bold text-slate-900">{formatNumber(rack.total_capacity)}</p>
          </div>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${Math.min(rack.utilization_pct, 100)}%`, backgroundColor: rack.color }}
          />
        </div>
        <p className="text-right text-xs text-slate-500">
          {isTr ? `%${rack.utilization_pct} dolu` : `${rack.utilization_pct}% utilized`}
        </p>

        {/* Game-Like 1-Click Rack Move / Rotate / Delete Controls */}
        {warehouseId && (
          <div className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                {tr("Rafı Taşı / Döndür / Sil", "Move / Rotate / Delete Rack")}
              </span>
              <span className="font-mono text-[10px] text-slate-400">
                X:{rack.x.toFixed(1)} · Y:{rack.y.toFixed(1)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <Button type="button" size="sm" variant="outline" className="h-7 px-2 bg-white" disabled={moveRack.isPending} onClick={() => moveRack.mutate({ x: Math.max(0.5, rack.x - 1) })} title="X -1m">
                <ArrowLeft className="h-3.5 w-3.5" />
              </Button>
              <Button type="button" size="sm" variant="outline" className="h-7 px-2 bg-white" disabled={moveRack.isPending} onClick={() => moveRack.mutate({ y: Math.max(0.5, rack.y - 1) })} title="Y -1m">
                <ArrowUp className="h-3.5 w-3.5" />
              </Button>
              <Button type="button" size="sm" variant="outline" className="h-7 px-2 bg-white" disabled={moveRack.isPending} onClick={() => moveRack.mutate({ y: rack.y + 1 })} title="Y +1m">
                <ArrowDown className="h-3.5 w-3.5" />
              </Button>
              <Button type="button" size="sm" variant="outline" className="h-7 px-2 bg-white" disabled={moveRack.isPending} onClick={() => moveRack.mutate({ x: rack.x + 1 })} title="X +1m">
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
              <Button type="button" size="sm" variant="outline" className="h-7 px-2 bg-white text-[11px]" disabled={moveRack.isPending} onClick={() => moveRack.mutate({ rotate_90: true })}>
                <RotateCw className="mr-1 h-3 w-3" />90°
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 border-blue-200 bg-white px-2 text-[11px] text-blue-700 hover:bg-blue-50"
                disabled={duplicateRack.isPending}
                onClick={() => duplicateRack.mutate()}
                title={tr("Aynı rafı yanına kopyala", "Duplicate rack beside this one")}
              >
                <Copy className="mr-1 h-3 w-3" />{tr("Çoğalt", "Duplicate")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="ml-auto h-7 border-red-200 bg-white px-2 text-[11px] text-red-700 hover:bg-red-50"
                disabled={deleteRack.isPending}
                onClick={() => deleteRack.mutate()}
                title={tr("Boş rafı sil", "Delete empty rack")}
              >
                <Trash2 className="mr-1 h-3 w-3" />{tr("Sil", "Delete")}
              </Button>
            </div>
          </div>
        )}

        {/* Direct 3D Rack Stock In / Stock Out */}
        {warehouseId && products.length > 0 && rackBins.length > 0 && (
          <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/50 p-2.5 text-xs">
            <p className="font-semibold text-slate-800">
              {tr("Rafa Hızlı Ürün Ekle / Çıkar", "Quick Stock In / Out")}
            </p>
            <Select value={productId} onValueChange={setProductId}>
              <SelectTrigger className="h-8 bg-white text-xs">
                <SelectValue placeholder={tr("Ürün seçin", "Select product")} />
              </SelectTrigger>
              <SelectContent>
                {products.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.sku} — {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <div className="grid grid-cols-2 gap-1.5">
              <Select value={binId} onValueChange={setBinId}>
                <SelectTrigger className="h-8 bg-white text-xs">
                  <SelectValue placeholder={tr("Raf katı", "Shelf bin")} />
                </SelectTrigger>
                <SelectContent>
                  {rackBins.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {b.code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="number"
                min={1}
                max={10000}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                placeholder={tr("Adet", "Qty")}
                className="h-8 bg-white text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <Button
                type="button"
                size="sm"
                className="h-8 bg-emerald-600 text-xs hover:bg-emerald-700"
                disabled={!productId || !binId || adjustStock.isPending}
                onClick={() => adjustStock.mutate("receipt")}
              >
                {adjustStock.isPending ? <RefreshCw className="mr-1 h-3 w-3 animate-spin" /> : <Plus className="mr-1 h-3 w-3" />}
                {tr("Rafa Ekle", "Add Stock")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 border-red-200 bg-white text-xs text-red-700 hover:bg-red-50"
                disabled={!productId || !binId || rack.on_hand <= 0 || adjustStock.isPending}
                onClick={() => adjustStock.mutate("issue")}
              >
                <Minus className="mr-1 h-3 w-3" />
                {tr("Çıkar", "Remove")}
              </Button>
            </div>

            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-7 w-full bg-white text-[11px] text-slate-700"
              disabled={rack.on_hand <= 0}
              onClick={() => setTransferMode((v) => !v)}
            >
              <ArrowLeftRight className="mr-1.5 h-3 w-3 text-blue-600" />
              {tr("Başka Rafa Taşı (Transfer)", "Move to Another Bin")}
            </Button>

            <div className="grid grid-cols-2 gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 border-indigo-200 bg-white text-[11px] text-indigo-700 hover:bg-indigo-50"
                disabled={assignTask.isPending}
                onClick={() => assignTask.mutate("count")}
              >
                <ClipboardList className="mr-1 h-3 w-3" />
                {tr("Sayım Görevi Ata", "Assign Count")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 border-indigo-200 bg-white text-[11px] text-indigo-700 hover:bg-indigo-50"
                disabled={assignTask.isPending}
                onClick={() => assignTask.mutate("pick")}
              >
                <ClipboardList className="mr-1 h-3 w-3" />
                {tr("Toplama Görevi", "Assign Pick")}
              </Button>
            </div>

            {transferMode && (
              <div className="space-y-1.5 rounded-md border border-blue-200 bg-white p-2">
                <Select value={targetBinId} onValueChange={setTargetBinId}>
                  <SelectTrigger className="h-7 text-xs">
                    <SelectValue placeholder={tr("Hedef raf gözü seçin...", "Select target bin...")} />
                  </SelectTrigger>
                  <SelectContent>
                    {allBins
                      .filter((b) => b.id !== binId)
                      .slice(0, 60)
                      .map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {b.code}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  size="sm"
                  className="h-7 w-full text-xs"
                  disabled={transferStock.isPending || !targetBinId || !productId || !binId}
                  onClick={() => transferStock.mutate()}
                >
                  {transferStock.isPending ? tr("Taşınıyor...", "Moving...") : tr("Transferi Onayla", "Confirm Transfer")}
                </Button>
              </div>
            )}

            {msg && <p className="rounded bg-emerald-100 px-2 py-1 text-[11px] text-emerald-800">{msg}</p>}
            {err && <p className="rounded bg-red-100 px-2 py-1 text-[11px] text-red-700">{err}</p>}
          </div>
        )}

        <div className="max-h-52 space-y-2 overflow-y-auto">
          {rack.items.length === 0 ? (
            <p className="text-xs text-slate-500">{tr("Bu raf boş.", "This rack is empty.")}</p>
          ) : (
            rack.items.map((it, i) => (
              <div key={`${it.product_id}-${i}`} className="rounded-lg border border-slate-200 bg-slate-50 p-2 text-xs">
                <div className="flex justify-between">
                  <span className="font-mono font-medium text-blue-700">{it.sku}</span>
                  <span className="text-slate-500">{it.bin_code}</span>
                </div>
                <p className="font-medium text-slate-800">{it.product_name}</p>
                <p className="text-slate-600">
                  {tr("Miktar", "Qty")} {formatNumber(it.quantity_on_hand)} · {tr("Ayrılmış", "Reserved")} {formatNumber(it.quantity_reserved)} · {tr("Kullanılabilir", "Available")}{" "}
                  {formatNumber(it.quantity_available)}
                </p>
                {it.last_movement_at && <p className="text-slate-500">{tr("Son hareket:", "Last movement:")} {formatDate(it.last_movement_at)}</p>}
              </div>
            ))
          )}
        </div>

        {/* Live Recent Inventory Movements Ledger (Phase 3 Critical Sync Requirement) */}
        <div className="space-y-1.5 border-t border-slate-200 pt-2.5 text-xs">
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {tr("Son Stok Hareketleri", "Recent Inventory Movements")} ({rackMovements.length})
          </p>
          {rackMovements.length === 0 ? (
            <p className="text-[11px] text-slate-400">
              {tr("Bu raf için kayıtlı hareket yok.", "No recorded movements for this rack yet.")}
            </p>
          ) : (
            <div className="max-h-36 space-y-1.5 overflow-y-auto">
              {rackMovements.map((m) => (
                <div key={m.id} className="rounded border border-slate-200 bg-white px-2 py-1.5 text-[11px]">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono font-semibold text-blue-700">{m.sku}</span>
                    <span className={m.quantity_delta >= 0 ? "font-bold text-emerald-600" : "font-bold text-red-600"}>
                      {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-slate-500">
                    <span className="truncate font-mono">{m.bin_code}</span>
                    <span>{formatDate(m.created_at)}</span>
                  </div>
                  {m.reason && <p className="truncate text-[10px] text-slate-400">{m.reason}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
