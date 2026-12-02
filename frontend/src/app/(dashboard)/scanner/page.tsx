"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ScanBarcode,
  Search,
  Package,
  MapPin,
  Hash,
  ArrowDownToLine,
  ArrowUpFromLine,
  Printer,
  Copy,
  Check,
  RefreshCw,
  CheckCircle2,
  AlertTriangle,
  Wifi,
  WifiOff,
  CloudUpload,
  Trash2,
  Camera,
  X,
  ClipboardList,
  Flashlight,
  ArrowRightLeft,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, ApiError } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";
import {
  enqueueOfflineScan,
  loadOfflineQueue,
  removeOfflineScan,
  syncOfflineQueue,
  type OfflineScanItem,
} from "@/lib/offline-scan-queue";

interface ScanProductResult {
  match_type: "product";
  id: string;
  sku: string;
  name: string;
  barcode?: string | null;
  total_on_hand: number;
  locations: { bin_id: string; bin_code: string; on_hand: number }[];
}

interface ScanBinResult {
  match_type: "bin";
  id: string;
  code: string;
  warehouse_id: string;
}

interface ScanSerialResult {
  match_type: "serial";
  id: string;
  serial: string;
  product_id: string;
  status: string;
}

type ScanResult = ScanProductResult | ScanBinResult | ScanSerialResult;

interface ProductOption {
  id: string;
  sku: string;
  name: string;
  barcode?: string | null;
}

interface WarehouseOption {
  id: string;
  name: string;
  code: string;
}

interface BinOption {
  id: string;
  code: string;
  warehouse_id: string;
}

function generateBarcodeBars(text: string): number[] {
  const bars: number[] = [2, 1, 2, 1, 1, 2];
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    bars.push(((code >> 0) & 1) + 1);
    bars.push(((code >> 1) & 1) + 1);
    bars.push(((code >> 2) & 1) + 1);
    bars.push(((code >> 3) & 1) + 1);
  }
  bars.push(2, 1, 1, 2, 2);
  return bars;
}

function BarcodeSVG({ value }: { value: string }) {
  const bars = generateBarcodeBars(value || "WT-AI");
  let x = 10;
  return (
    <svg viewBox="0 0 260 64" className="h-16 w-full max-w-[260px] rounded bg-white p-1.5">
      {bars.map((w, idx) => {
        const currX = x;
        x += w * 2.2;
        if (idx % 2 === 1) return null;
        return <rect key={idx} x={currX} y={4} width={w * 2.2} height={44} fill="#0f172a" />;
      })}
      <text x="130" y="60" textAnchor="middle" fontSize="10" fontFamily="monospace" fill="#0f172a">
        {value}
      </text>
    </svg>
  );
}

export default function ScannerPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const t = (trText: string, enText: string) => (isTr ? trText : enText);
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const streamRef = useRef<MediaStream | null>(null);
  const zxingControlsRef = useRef<{ stop: () => void } | null>(null);
  const lastScanRef = useRef<{ value: string; at: number }>({ value: "", at: 0 });

  const stopCamera = useCallback(() => {
    if (zxingControlsRef.current) {
      try {
        zxingControlsRef.current.stop();
      } catch {
        // ignore
      }
      zxingControlsRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setTorchOn(false);
    setTorchSupported(false);
    setCameraActive(false);
  }, []);

  const toggleTorch = useCallback(async () => {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track) return;
    try {
      const next = !torchOn;
      await track.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] });
      setTorchOn(next);
    } catch {
      toast.error(isTr ? "Bu cihazda el feneri desteklenmiyor." : "Torch is not supported on this device.");
    }
  }, [torchOn, isTr]);

  useEffect(() => () => stopCamera(), [stopCamera]);

  interface FloorTask {
    id: string;
    task_type: string;
    priority: string;
    title: string;
    sku?: string | null;
    product_name?: string | null;
    from_bin_code?: string | null;
    to_bin_code?: string | null;
    quantity: number;
  }

  const { data: openTasks = [] } = useQuery<FloorTask[]>({
    queryKey: ["wms-floor-tasks"],
    queryFn: () => api.get("/wms/tasks?status=open"),
    refetchInterval: 15_000,
  });

  const completeTask = useMutation({
    mutationFn: (id: string) => api.patch(`/wms/tasks/${id}/complete`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["wms-floor-tasks"] });
      setSuccessMsg(t("Görev tamamlandı olarak işaretlendi.", "Task marked as completed."));
    },
  });

  const [code, setCode] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [history, setHistory] = useState<{ code: string; type: string; label: string; time: string }[]>([]);

  // Quick stock action state (4 one-handed mobile operations: receive, issue, transfer, count)
  const [actionType, setActionType] = useState<"receive" | "issue" | "transfer" | "count">("receive");
  const [qty, setQty] = useState("10");
  const [countedQty, setCountedQty] = useState("0");
  const [selectedWh, setSelectedWh] = useState("");
  const [selectedBin, setSelectedBin] = useState("");
  const [targetBin, setTargetBin] = useState("");
  const [reason, setReason] = useState("Handheld scanner operation");
  const [copiedZpl, setCopiedZpl] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueue, setOfflineQueue] = useState<OfflineScanItem[]>([]);
  const [syncingQueue, setSyncingQueue] = useState(false);

  const handleSyncQueue = useCallback(async () => {
    setSyncingQueue(true);
    try {
      const res = await syncOfflineQueue((payload) => api.post("/inventory/adjust", payload));
      setOfflineQueue(res.remaining);
      if (res.synced > 0) {
        setError("");
        setSuccessMsg(
          isTr
            ? `${res.synced} çevrimdışı tarama işlemi sunucuya güvenle senkronize edildi.`
            : `${res.synced} offline scan(s) synced safely to the ledger.`
        );
        qc.invalidateQueries({ queryKey: ["inventory-balances"] });
        qc.invalidateQueries({ queryKey: ["inventory-movements"] });
        qc.invalidateQueries({ queryKey: ["digital-twin"] });
        qc.invalidateQueries({ queryKey: ["dashboard"] });
      }
    } finally {
      setSyncingQueue(false);
    }
  }, [isTr, qc]);

  useEffect(() => {
    setOfflineQueue(loadOfflineQueue());
    if (typeof navigator !== "undefined") setIsOnline(navigator.onLine);
    const onOnline = () => {
      setIsOnline(true);
      void handleSyncQueue();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [handleSyncQueue]);

  const matchTypeLabel = (mt: string) => {
    if (!isTr) return mt;
    const map: Record<string, string> = {
      product: "Ürün",
      bin: "Raf",
      serial: "Seri No",
    };
    return map[mt] ?? mt;
  };

  const { data: products = [] } = useQuery<ProductOption[]>({
    queryKey: ["products"],
    queryFn: () => api.get("/products"),
  });
  const { data: warehouses = [] } = useQuery<WarehouseOption[]>({
    queryKey: ["warehouses"],
    queryFn: () => api.get("/warehouses"),
  });
  const activeWh = selectedWh || warehouses[0]?.id || "";
  const { data: bins = [] } = useQuery<BinOption[]>({
    queryKey: ["bins", activeWh],
    queryFn: () => api.get(`/warehouses/${activeWh}/bins`),
    enabled: Boolean(activeWh),
  });

  const scanMutation = useMutation({
    mutationFn: (scanCode: string) => api.get<ScanResult>(`/wms/scan/${encodeURIComponent(scanCode.trim())}`),
    onSuccess: (data, scanCode) => {
      setError("");
      setSuccessMsg("");
      setResult(data);
      const label =
        data.match_type === "product"
          ? `${data.sku} — ${data.name}`
          : data.match_type === "bin"
            ? `${t("Raf", "Bin")} ${data.code}`
            : `${t("Seri", "Serial")} ${data.serial}`;
      setHistory((prev) => [
        { code: scanCode.trim(), type: data.match_type, label, time: new Date().toLocaleTimeString() },
        ...prev.slice(0, 7),
      ]);
      if (data.match_type === "product" && data.locations.length > 0) {
        setSelectedBin(data.locations[0].bin_id);
        setCountedQty(String(data.locations[0].on_hand));
      }
    },
    onError: (e) => {
      setResult(null);
      setError(e instanceof ApiError ? e.message : t("Tarama sorgusu başarısız", "Scan lookup failed"));
    },
  });

  const moveMutation = useMutation({
    mutationFn: async () => {
      if (!result || result.match_type !== "product") throw new Error(t("Önce bir ürün tarayın", "Scan a product first"));
      const binId = selectedBin || result.locations[0]?.bin_id || bins[0]?.id;
      if (!activeWh || !binId) throw new Error(t("Bir depo ve raf seçin", "Select a warehouse and bin"));
      const idemKey = `scan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

      // 1) Bin-to-Bin Transfer
      if (actionType === "transfer") {
        const destBin = targetBin || bins.find((b) => b.id !== binId)?.id;
        if (!destBin || destBin === binId) {
          throw new Error(t("Kaynak raftan farklı bir hedef raf seçin", "Select a destination bin different from source bin"));
        }
        const transferQty = Math.abs(Number(qty));
        if (!transferQty || transferQty <= 0) throw new Error(t("Geçerli bir transfer miktarı girin", "Enter a valid transfer quantity"));
        await api.post("/inventory/transfer", {
          product_id: result.id,
          from_warehouse_id: activeWh,
          from_bin_id: binId,
          to_warehouse_id: activeWh,
          to_bin_id: destBin,
          quantity: transferQty,
          reason: reason || "Mobile scanner bin transfer",
          idempotency_key: idemKey,
        });
        return { queuedOffline: false, matchedExact: false, labelTr: "raf transferi", labelEn: "bin transfer" };
      }

      // 2) Cycle Count (Automatic discrepancy calculation: counted - system)
      let delta = 0;
      let backendType: "receipt" | "issue" | "adjustment" = "receipt";
      let finalReason = reason;
      if (actionType === "count") {
        const sysQty = result.locations.find((l) => l.bin_id === binId)?.on_hand ?? 0;
        const counted = Math.max(0, Number(countedQty));
        delta = counted - sysQty;
        if (delta === 0) {
          return { queuedOffline: false, matchedExact: true, labelTr: "sayım", labelEn: "cycle count" };
        }
        backendType = "adjustment";
        finalReason = isTr
          ? `Mobil raf sayımı (Sistem: ${sysQty} → Sayılan: ${counted}, Fark: ${delta > 0 ? "+" : ""}${delta})`
          : `Mobile cycle count (System: ${sysQty} → Counted: ${counted}, Diff: ${delta > 0 ? "+" : ""}${delta})`;
      } else {
        const numericQty = Math.abs(Number(qty));
        delta = actionType === "issue" ? -numericQty : numericQty;
        backendType = actionType === "receive" ? "receipt" : "issue";
      }

      const binCode = bins.find((b) => b.id === binId)?.code || result.locations.find((l) => l.bin_id === binId)?.bin_code || binId;

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        const next = enqueueOfflineScan({
          warehouse_id: activeWh,
          product_id: result.id,
          sku: result.sku,
          bin_id: binId,
          bin_code: binCode,
          movement_type: backendType,
          quantity_delta: delta,
          reason: finalReason,
          idempotency_key: idemKey,
        });
        setOfflineQueue(next);
        return { queuedOffline: true, matchedExact: false };
      }

      try {
        await api.post("/inventory/adjust", {
          warehouse_id: activeWh,
          product_id: result.id,
          bin_id: binId,
          movement_type: backendType,
          quantity_delta: delta,
          reason: finalReason,
          idempotency_key: idemKey,
        });
        return {
          queuedOffline: false,
          matchedExact: false,
          labelTr: actionType === "receive" ? "mal kabul" : actionType === "issue" ? "çıkış" : "sayım farkı",
          labelEn: actionType === "receive" ? "receiving" : actionType === "issue" ? "issue" : "cycle count",
        };
      } catch (err) {
        if (!(err instanceof ApiError)) {
          const next = enqueueOfflineScan({
            warehouse_id: activeWh,
            product_id: result.id,
            sku: result.sku,
            bin_id: binId,
            bin_code: binCode,
            movement_type: backendType,
            quantity_delta: delta,
            reason: finalReason,
            idempotency_key: idemKey,
          });
          setOfflineQueue(next);
          return { queuedOffline: true, matchedExact: false };
        }
        throw err;
      }
    },
    onSuccess: (res) => {
      setError("");
      if (res?.queuedOffline) {
        const msg = isTr
          ? "Bağlantı yok: İşlem IndexedDB çevrimdışı kuyruğuna alındı. İnternet gelince otomatik senkronize edilecek."
          : "Offline: Action saved to IndexedDB offline queue. It will auto-sync when connectivity returns.";
        setSuccessMsg(msg);
        toast.info(msg);
        return;
      }
      if (res?.matchedExact) {
        const msg = isTr
          ? "Sayım tamamlandı: Sistem stoğu ile birebir eşleşiyor (Fark: 0)."
          : "Cycle count complete: Exact match with system stock (Diff: 0).";
        setSuccessMsg(msg);
        toast.success(msg);
        return;
      }
      const msg = isTr
        ? `Stok ${res?.labelTr || "hareketi"} değişmez deftere işlendi (3D İkiz güncellendi).`
        : `Stock ${res?.labelEn || "action"} posted to immutable ledger (3D Twin updated).`;
      setSuccessMsg(msg);
      toast.success(msg);
      qc.invalidateQueries({ queryKey: ["inventory-balances"] });
      qc.invalidateQueries({ queryKey: ["inventory-movements"] });
      qc.invalidateQueries({ queryKey: ["digital-twin"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      if (result && result.match_type === "product") {
        scanMutation.mutate(result.sku);
      }
    },
    onError: (e) => {
      setSuccessMsg("");
      const msg = e instanceof ApiError ? e.message : e instanceof Error ? e.message : t("Stok hareketi başarısız", "Stock movement failed");
      setError(msg);
      toast.error(msg);
    },
  });

  const handleScan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!code.trim()) return;
    scanMutation.mutate(code);
  };

  const labelCode =
    result?.match_type === "product"
      ? result.barcode || result.sku
      : result?.match_type === "bin"
        ? result.code
        : result?.match_type === "serial"
          ? result.serial
          : "";

  const labelTitle =
    result?.match_type === "product"
      ? result.name
      : result?.match_type === "bin"
        ? t("Depo Raf / Göz Etiketi", "Warehouse Shelf / Bin Label")
        : result?.match_type === "serial"
          ? `${t("Seri Birimi", "Serial Unit")} (${result.status})`
          : "";

  const zplString = labelCode
    ? `^XA\n^FO40,30^A0N,32,32^FDBAYTWIN^FS\n^FO40,75^A0N,26,26^FD${labelTitle.slice(0, 32)}^FS\n^FO40,120^BY2,2,80^BCN,80,Y,N,N^FD${labelCode}^FS\n^XZ`
    : "";

  const copyZpl = () => {
    if (!zplString) return;
    navigator.clipboard.writeText(zplString);
    setCopiedZpl(true);
    setTimeout(() => setCopiedZpl(false), 2000);
  };

  const printLabel = () => {
    if (!labelCode) return;
    const win = window.open("", "_blank", "width=420,height=320");
    if (!win) return;
    win.document.write(`
      <html>
        <head><title>${t("Etiket", "Label")} — ${labelCode}</title></head>
        <body style="font-family:sans-serif;padding:24px;text-align:center;">
          <div style="border:2px solid #0f172a;border-radius:8px;padding:16px;display:inline-block;min-width:300px;">
            <div style="font-size:11px;letter-spacing:1.5px;color:#475569;font-weight:700;">BAYTWIN</div>
            <div style="font-size:16px;font-weight:700;margin:8px 0 4px;">${labelTitle}</div>
            <div style="font-family:monospace;font-size:22px;font-weight:700;letter-spacing:2px;margin:12px 0;padding:8px;background:#f1f5f9;">${labelCode}</div>
            <div style="font-size:11px;color:#64748b;">${t("Yazdırıldı", "Printed")} ${new Date().toLocaleString()}</div>
          </div>
          <script>window.onload=function(){window.print();}</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <ScanBarcode className="h-6 w-6 text-blue-600" />
            {t("El Terminali ve Etiket İstasyonu", "Handheld Scanner & Label Station")}
          </h1>
          <p className="text-sm text-slate-500">
            {t(
              "USB/Bluetooth okuyucu veya manuel giriş ile ürün barkodu, SKU, raf kodu veya seri numarası tarayın.",
              "Scan any product barcode, SKU, shelf bin code, or serial number with a USB/Bluetooth scanner or manual input."
            )}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant={isOnline ? "success" : "destructive"} className="flex items-center gap-1.5">
            {isOnline ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
            {isOnline ? t("Çevrimiçi · PWA Hazır", "Online · PWA Ready") : t("Çevrimdışı Mod (Kuyruk Aktif)", "Offline Mode (Queue Active)")}
          </Badge>
          {offlineQueue.length > 0 && (
            <Button size="sm" variant="outline" onClick={handleSyncQueue} disabled={!isOnline || syncingQueue}>
              <CloudUpload className="mr-1.5 h-3.5 w-3.5 text-blue-600" />
              {syncingQueue
                ? t("Senkronize Ediliyor...", "Syncing...")
                : t(`Kuyruğu Senkronize Et (${offlineQueue.length})`, `Sync Queue (${offlineQueue.length})`)}
            </Button>
          )}
        </div>
      </div>

      {/* Offline Queue Panel (only shown when queued scans exist) */}
      {offlineQueue.length > 0 && (
        <Card className="border-amber-200 bg-amber-50/60">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-sm text-amber-900">
              <span>{t(`Bekleyen Çevrimdışı Taramalar (${offlineQueue.length})`, `Pending Offline Scans (${offlineQueue.length})`)}</span>
              <Button size="sm" onClick={handleSyncQueue} disabled={!isOnline || syncingQueue} className="h-7 text-xs">
                <CloudUpload className="mr-1.5 h-3.5 w-3.5" />
                {t("Şimdi Gönder", "Sync Now")}
              </Button>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {offlineQueue.map((item) => (
              <div key={item.id} className="flex items-center justify-between rounded-lg border border-amber-200 bg-white px-3 py-2 text-xs">
                <div>
                  <span className="font-mono font-bold text-blue-700">{item.sku}</span>
                  <span className="mx-2 text-slate-400">→</span>
                  <span className="font-mono text-slate-700">{item.bin_code}</span>
                  <span className="ml-2 font-semibold">{item.quantity_delta >= 0 ? `+${item.quantity_delta}` : item.quantity_delta}</span>
                  {item.last_error && <p className="text-[10px] text-red-600">{item.last_error}</p>}
                </div>
                <Button size="sm" variant="ghost" onClick={() => setOfflineQueue(removeOfflineScan(item.id))}>
                  <Trash2 className="h-3.5 w-3.5 text-slate-500" />
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Mobile Floor Task Queue (Synchronized with 3D Digital Twin) */}
      {openTasks.length > 0 && (
        <Card className="border-indigo-200 bg-indigo-50/50">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center justify-between text-sm text-indigo-950">
              <span className="flex items-center gap-2">
                <ClipboardList className="h-4 w-4 text-indigo-600" />
                {t(`Açık Personel Görevleri (${openTasks.length})`, `Open Floor Tasks (${openTasks.length})`)}
              </span>
              <Badge variant="outline" className="bg-white text-[10px]">3D Senkron</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {openTasks.slice(0, 8).map((tk) => (
              <div key={tk.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-white p-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <Badge variant={tk.priority === "urgent" ? "destructive" : tk.priority === "high" ? "warning" : "outline"} className="text-[10px] uppercase">
                      {tk.task_type}
                    </Badge>
                    <p className="truncate text-sm font-bold text-slate-900">{tk.title}</p>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {tk.sku ? `SKU: ${tk.sku} · ` : ""}
                    {tk.from_bin_code ? `${t("Raf:", "Bin:")} ${tk.from_bin_code} · ` : ""}
                    {t("Adet:", "Qty:")} <b>{tk.quantity}</b>
                  </p>
                </div>
                <div className="flex gap-2">
                  {tk.sku && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-9 px-3 text-xs"
                      onClick={() => {
                        setCode(tk.sku || "");
                        scanMutation.mutate(tk.sku || "");
                      }}
                    >
                      <Search className="mr-1 h-3.5 w-3.5" />
                      {t("Tara", "Load")}
                    </Button>
                  )}
                  <Button
                    size="sm"
                    className="h-9 bg-emerald-600 px-3 text-xs text-white hover:bg-emerald-700"
                    disabled={completeTask.isPending}
                    onClick={() => completeTask.mutate(tk.id)}
                  >
                    <CheckCircle2 className="mr-1 h-3.5 w-3.5" />
                    {t("Tamamla", "Complete")}
                  </Button>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* Live Mobile Camera Barcode Scanner */}
      {cameraActive && (
        <Card className="overflow-hidden border-blue-300 bg-slate-950 text-white">
          <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2 text-xs">
            <span className="flex items-center gap-2 font-semibold">
              <Camera className="h-4 w-4 text-emerald-400" />
              {t("Kamerayı barkoda veya QR koda tutun...", "Point camera at barcode or QR code...")}
            </span>
            <div className="flex items-center gap-1">
              {torchSupported && (
                <Button
                  size="sm"
                  variant={torchOn ? "default" : "ghost"}
                  className={`h-7 gap-1 px-2 text-xs ${torchOn ? "bg-amber-500 text-slate-950 hover:bg-amber-400" : "text-white hover:bg-slate-800"}`}
                  onClick={() => void toggleTorch()}
                >
                  <Flashlight className="h-3.5 w-3.5" />
                  {torchOn ? t("Açık", "On") : t("Flaş", "Torch")}
                </Button>
              )}
              <Button size="sm" variant="ghost" className="h-7 text-white hover:bg-slate-800" onClick={stopCamera}>
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
          <div className="relative flex justify-center bg-black">
            <video ref={videoRef} autoPlay playsInline muted className="max-h-64 w-full object-cover" />
            <div className="pointer-events-none absolute inset-6 rounded-xl border-2 border-emerald-400/80" />
          </div>
          {cameraError && <p className="p-2 text-center text-xs text-amber-300">{cameraError}</p>}
        </Card>
      )}

      {/* Scanner Input Bar */}
      <Card className="border-blue-200 bg-blue-50/40">
        <CardContent className="space-y-3 pt-6">
          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              variant={cameraActive ? "destructive" : "default"}
              className="h-10 gap-2 text-xs font-bold"
              onClick={async () => {
                if (cameraActive) {
                  stopCamera();
                  return;
                }
                setCameraError("");
                const handleDetected = (raw: string) => {
                  const val = raw.trim();
                  if (!val) return;
                  const now = Date.now();
                  // Duplicate scan protection (2.5s cooldown for identical code)
                  if (lastScanRef.current.value === val && now - lastScanRef.current.at < 2500) {
                    return;
                  }
                  lastScanRef.current = { value: val, at: now };
                  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
                    navigator.vibrate(60);
                  }
                  toast.success(isTr ? `Barkod okundu: ${val}` : `Barcode scanned: ${val}`);
                  stopCamera();
                  setCode(val);
                  scanMutation.mutate(val);
                };
                try {
                  const stream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode: { ideal: "environment" } },
                  });
                  streamRef.current = stream;
                  const videoTrack = stream.getVideoTracks()[0];
                  const caps = videoTrack?.getCapabilities?.() as { torch?: boolean } | undefined;
                  setTorchSupported(Boolean(caps?.torch));
                  setCameraActive(true);

                  await new Promise((r) => setTimeout(r, 90));
                  if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                    await videoRef.current.play().catch(() => {});
                  }

                  const BD = (window as unknown as { BarcodeDetector?: new (opts?: { formats?: string[] }) => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
                  if (BD) {
                    const detector = new BD({ formats: ["ean_13", "ean_8", "code_128", "code_39", "qr_code", "upc_a"] });
                    const tick = async () => {
                      if (!streamRef.current || !videoRef.current) return;
                      try {
                        const codes = await detector.detect(videoRef.current);
                        if (codes.length > 0 && codes[0].rawValue) {
                          handleDetected(codes[0].rawValue);
                          return;
                        }
                      } catch {
                        /* frame not ready */
                      }
                      if (streamRef.current) requestAnimationFrame(tick);
                    };
                    requestAnimationFrame(tick);
                  } else if (videoRef.current) {
                    // Lazy-loaded @zxing/browser fallback for all browsers without native BarcodeDetector
                    const { BrowserMultiFormatReader } = await import("@zxing/browser");
                    const reader = new BrowserMultiFormatReader();
                    const controls = await reader.decodeFromStream(stream, videoRef.current, (res) => {
                      if (res) {
                        handleDetected(res.getText());
                      }
                    });
                    zxingControlsRef.current = controls;
                  }
                } catch {
                  setCameraError(t("Kamera izni alınamadı veya cihazda kamera bulunamadı.", "Camera permission denied or no camera available."));
                  toast.error(t("Kamera izni alınamadı.", "Camera permission denied."));
                  setCameraActive(true);
                }
              }}
            >
              <Camera className="h-4 w-4" />
              {cameraActive ? t("Kamerayı Kapat", "Close Camera") : t("Kamera İle Barkod Tara", "Scan with Phone Camera")}
            </Button>
          </div>
          <form onSubmit={handleScan} className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-3.5 h-5 w-5 text-slate-400" />
              <Input
                ref={inputRef}
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder={t(
                  "Barkod tarayın / SKU, Raf kodu (örn. A-01-01) veya Seri no girin...",
                  "Scan barcode / enter SKU, Bin code (e.g. A-01-01) or Serial..."
                )}
                className="h-12 bg-white pl-11 font-mono text-base"
              />
            </div>
            <Button type="submit" size="lg" className="h-12 px-8" disabled={scanMutation.isPending}>
              {scanMutation.isPending ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <ScanBarcode className="mr-2 h-5 w-5" />}
              {t("Tara / Sorgula", "Scan / Lookup")}
            </Button>
          </form>

          {/* Quick Sample Chips from live catalog */}
          {products.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500">{t("Hızlı SKU tarama:", "Quick scan SKU:")}</span>
              {products.slice(0, 6).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    const target = p.barcode || p.sku;
                    setCode(target);
                    scanMutation.mutate(target);
                  }}
                  className="rounded-md border border-slate-200 bg-white px-2.5 py-1 font-mono text-xs text-slate-700 transition hover:border-blue-400 hover:text-blue-700"
                >
                  {p.sku}
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}
      {successMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {successMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Scanned Result & Quick Action */}
        <div className="space-y-6 lg:col-span-2">
          {!result ? (
            <Card className="border-dashed border-slate-300">
              <CardContent className="flex flex-col items-center justify-center py-14 text-center">
                <ScanBarcode className="mb-3 h-12 w-12 text-slate-400" />
                <p className="text-base font-medium text-slate-700">{t("Sonraki tarama için hazır", "Ready for next scan")}</p>
                <p className="mt-1 max-w-md text-xs text-slate-500">
                  {t(
                    "Canlı stoğu incelemek ve anında hareket işlemek için barkod okuyucunuzu bir ürüne doğrultun veya yukarıdaki hızlı SKU etiketlerinden birine tıklayın.",
                    "Point your barcode scanner at any item or click one of the quick SKU chips above to inspect live stock and post instant movements."
                  )}
                </p>
              </CardContent>
            </Card>
          ) : result.match_type === "product" ? (
            <>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <Badge className="mb-2 bg-blue-100 text-blue-800">{t("ÜRÜN EŞLEŞMESİ", "PRODUCT MATCH")}</Badge>
                    <CardTitle className="text-xl text-slate-900">{result.name}</CardTitle>
                    <p className="font-mono text-xs text-blue-700">
                      SKU: {result.sku} {result.barcode ? `· ${t("Barkod", "Barcode")}: ${result.barcode}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-slate-500">{t("Toplam Mevcut", "Total On Hand")}</div>
                    <div className="text-3xl font-bold text-emerald-600">{result.total_on_hand}</div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500">
                      {t("Raf Stok Lokasyonları", "Bin Stock Locations")}
                    </p>
                    {result.locations.length === 0 ? (
                      <p className="text-sm text-slate-500">{t("Henüz raf bakiyesi kaydedilmedi.", "No bin balance recorded yet.")}</p>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {result.locations.map((loc) => (
                          <button
                            key={loc.bin_id}
                            type="button"
                            onClick={() => setSelectedBin(loc.bin_id)}
                            className={`flex items-center justify-between rounded-lg border p-3 text-left transition ${
                              selectedBin === loc.bin_id
                                ? "border-blue-500 bg-blue-50"
                                : "border-slate-200 bg-slate-50 hover:border-slate-300"
                            }`}
                          >
                            <span className="flex items-center gap-2 font-mono text-sm text-slate-900">
                              <MapPin className="h-4 w-4 text-blue-600" />
                              {loc.bin_code}
                            </span>
                            <Badge variant="outline">{loc.on_hand} {t("adet", "units")}</Badge>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Quick Operator Stock Movement */}
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    {t("Anlık Saha İşlemi (Stok Defteri Hareketi)", "Instant Floor Operation (Ledger Movement)")}
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <Button
                      type="button"
                      variant={actionType === "receive" ? "default" : "outline"}
                      className="h-11 text-xs font-bold"
                      onClick={() => setActionType("receive")}
                    >
                      <ArrowDownToLine className="mr-1.5 h-4 w-4" />
                      {t("Mal Kabul (+)", "Receive (+)")}
                    </Button>
                    <Button
                      type="button"
                      variant={actionType === "issue" ? "default" : "outline"}
                      className="h-11 text-xs font-bold"
                      onClick={() => setActionType("issue")}
                    >
                      <ArrowUpFromLine className="mr-1.5 h-4 w-4" />
                      {t("Çıkış (-)", "Issue (-)")}
                    </Button>
                    <Button
                      type="button"
                      variant={actionType === "transfer" ? "default" : "outline"}
                      className="h-11 text-xs font-bold"
                      onClick={() => setActionType("transfer")}
                    >
                      <ArrowRightLeft className="mr-1.5 h-4 w-4" />
                      {t("Raf Transferi", "Transfer")}
                    </Button>
                    <Button
                      type="button"
                      variant={actionType === "count" ? "default" : "outline"}
                      className="h-11 text-xs font-bold"
                      onClick={() => {
                        setActionType("count");
                        const activeBinId = selectedBin || result.locations[0]?.bin_id || bins[0]?.id;
                        const sys = result.locations.find((l) => l.bin_id === activeBinId)?.on_hand ?? 0;
                        setCountedQty(String(sys));
                      }}
                    >
                      <Package className="mr-1.5 h-4 w-4" />
                      {t("Raf Sayımı", "Cycle Count")}
                    </Button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs text-slate-500">{t("Depo", "Warehouse")}</label>
                      <Select value={activeWh} onValueChange={setSelectedWh}>
                        <SelectTrigger><SelectValue placeholder={t("Depo", "Warehouse")} /></SelectTrigger>
                        <SelectContent>
                          {warehouses.map((w) => (
                            <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <div className="mb-1 flex items-center justify-between">
                        <label className="block text-xs text-slate-500">
                          {actionType === "transfer" ? t("Kaynak Raf", "Source Bin") : t("Hedef Raf", "Target Bin")}
                        </label>
                        {actionType === "receive" && activeWh && (
                          <button
                            type="button"
                            className="text-[11px] font-semibold text-blue-600 hover:underline"
                            onClick={async () => {
                              try {
                                const rec = await api.get<{ recommended: { bin_id: string; bin_code: string; free_capacity: number; distance_m: number } | null }>(
                                  "/inventory/recommend-putaway",
                                  { warehouse_id: activeWh, quantity: String(Math.max(1, Number(qty) || 1)) }
                                );
                                if (rec.recommended) {
                                  setSelectedBin(rec.recommended.bin_id);
                                  setReason(
                                    t(
                                      `Yönlendirmeli yerleştirme: ${rec.recommended.bin_code} (${rec.recommended.free_capacity} boş, ${rec.recommended.distance_m}m)`,
                                      `Guided put-away: ${rec.recommended.bin_code} (${rec.recommended.free_capacity} free, ${rec.recommended.distance_m}m)`
                                    )
                                  );
                                }
                              } catch {
                                /* ignore */
                              }
                            }}
                          >
                            {t("✨ En Uygun Rafı Öner", "✨ Suggest Optimal Bin")}
                          </button>
                        )}
                      </div>
                      <Select
                        value={selectedBin || bins[0]?.id || ""}
                        onValueChange={(v) => {
                          setSelectedBin(v);
                          if (actionType === "count") {
                            const sys = result.locations.find((l) => l.bin_id === v)?.on_hand ?? 0;
                            setCountedQty(String(sys));
                          }
                        }}
                      >
                        <SelectTrigger><SelectValue placeholder={t("Raf seçin", "Select bin")} /></SelectTrigger>
                        <SelectContent>
                          {bins.map((b) => (
                            <SelectItem key={b.id} value={b.id}>{b.code}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>

                    {actionType === "transfer" ? (
                      <div>
                        <label className="mb-1 block text-xs text-slate-500">{t("Hedef Raf", "Destination Bin")}</label>
                        <Select value={targetBin || bins.find((b) => b.id !== (selectedBin || bins[0]?.id))?.id || ""} onValueChange={setTargetBin}>
                          <SelectTrigger><SelectValue placeholder={t("Hedef raf seçin", "Select destination")} /></SelectTrigger>
                          <SelectContent>
                            {bins
                              .filter((b) => b.id !== (selectedBin || bins[0]?.id))
                              .map((b) => (
                                <SelectItem key={b.id} value={b.id}>{b.code}</SelectItem>
                              ))}
                          </SelectContent>
                        </Select>
                      </div>
                    ) : actionType === "count" ? (
                      <div>
                        <label className="mb-1 block text-xs text-slate-500">{t("Sayılan Gerçek Adet", "Counted Quantity")}</label>
                        <Input type="number" min="0" step="1" value={countedQty} onChange={(e) => setCountedQty(e.target.value)} />
                      </div>
                    ) : (
                      <div>
                        <label className="mb-1 block text-xs text-slate-500">{t("Miktar", "Quantity")}</label>
                        <Input type="number" min="1" step="1" value={qty} onChange={(e) => setQty(e.target.value)} />
                      </div>
                    )}
                  </div>

                  {actionType === "transfer" && (
                    <div>
                      <label className="mb-1 block text-xs text-slate-500">{t("Transfer Miktarı", "Transfer Quantity")}</label>
                      <Input type="number" min="1" step="1" value={qty} onChange={(e) => setQty(e.target.value)} />
                    </div>
                  )}

                  {actionType === "count" && (() => {
                    const activeBinId = selectedBin || result.locations[0]?.bin_id || bins[0]?.id;
                    const sysQty = result.locations.find((l) => l.bin_id === activeBinId)?.on_hand ?? 0;
                    const counted = Math.max(0, Number(countedQty) || 0);
                    const diff = counted - sysQty;
                    return (
                      <div className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 text-xs font-semibold ${
                        diff === 0
                          ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                          : diff > 0
                            ? "border-blue-200 bg-blue-50 text-blue-800"
                            : "border-red-200 bg-red-50 text-red-800"
                      }`}>
                        <span>
                          {t("Sistemdeki Stok:", "System Stock:")} <b>{sysQty}</b> · {t("Sayılan:", "Counted:")} <b>{counted}</b>
                        </span>
                        <span className="font-mono text-sm font-extrabold">
                          {diff === 0 ? t("Fark: 0 (Eşleşti)", "Diff: 0 (Match)") : `${t("Fark:", "Diff:")} ${diff > 0 ? `+${diff}` : diff}`}
                        </span>
                      </div>
                    );
                  })()}

                  <div className="flex flex-col gap-3 sm:flex-row">
                    <Input
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder={t("Operatör notu / referans", "Operator note / reference")}
                      className="flex-1"
                    />
                    <Button onClick={() => moveMutation.mutate()} disabled={moveMutation.isPending} className="sm:w-48">
                      {moveMutation.isPending ? t("İşleniyor...", "Posting...") : t("Hareketi İşle", "Post Movement")}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </>
          ) : result.match_type === "bin" ? (
            <Card>
              <CardHeader>
                <Badge className="mb-2 w-fit bg-cyan-100 text-cyan-800">{t("RAF / GÖZ EŞLEŞMESİ", "SHELF / BIN MATCH")}</Badge>
                <CardTitle className="flex items-center gap-2 font-mono text-2xl text-slate-900">
                  <MapPin className="h-5 w-5 text-blue-600" />
                  {result.code}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-slate-500">
                {t("Raf ID:", "Bin ID:")} <span className="font-mono text-slate-800">{result.id}</span> · {t("Depo ID:", "Warehouse ID:")}{" "}
                <span className="font-mono text-slate-800">{result.warehouse_id}</span>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <Badge className="mb-2 w-fit bg-purple-100 text-purple-800">{t("SERİ NUMARASI EŞLEŞMESİ", "SERIAL NUMBER MATCH")}</Badge>
                <CardTitle className="flex items-center gap-2 font-mono text-2xl text-slate-900">
                  <Hash className="h-5 w-5 text-purple-600" />
                  {result.serial}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-slate-500">
                {t("Durum:", "Status:")} <Badge variant="outline">{result.status}</Badge> · {t("Ürün ID:", "Product ID:")}{" "}
                <span className="font-mono text-slate-800">{result.product_id}</span>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right Column: Label Printer & Scan History */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Printer className="h-4 w-4 text-blue-600" />
                {t("Barkod Etiketi ve ZPL Termal Yazdırma", "Barcode Label & ZPL Thermal Print")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {labelCode ? (
                <>
                  <div className="flex flex-col items-center rounded-lg border border-slate-200 bg-slate-50 p-4 text-center">
                    <span className="text-[10px] font-bold tracking-widest text-slate-500">BAYTWIN</span>
                    <span className="mt-1 mb-3 text-sm font-semibold text-slate-900">{labelTitle}</span>
                    <BarcodeSVG value={labelCode} />
                  </div>
                  <div className="flex gap-2">
                    <Button onClick={printLabel} className="flex-1">
                      <Printer className="mr-2 h-4 w-4" />
                      {t("Etiket Yazdır", "Print Label")}
                    </Button>
                    <Button variant="outline" onClick={copyZpl}>
                      {copiedZpl ? <Check className="mr-1.5 h-4 w-4 text-emerald-600" /> : <Copy className="mr-1.5 h-4 w-4" />}
                      {copiedZpl ? t("ZPL Kopyalandı", "ZPL Copied") : t("ZPL Kopyala", "Copy ZPL")}
                    </Button>
                  </div>
                  <pre className="overflow-x-auto rounded border border-slate-200 bg-slate-50 p-2.5 font-mono text-[10px] text-slate-700">
                    {zplString}
                  </pre>
                </>
              ) : (
                <p className="text-xs text-slate-500">
                  {t(
                    "Yazdırılabilir barkod etiketi ve Zebra ZPL II termal komutu oluşturmak için bir ürün, raf veya seri numarası tarayın.",
                    "Scan a product, bin, or serial number to generate a printable barcode label and Zebra ZPL II thermal command."
                  )}
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("Son Taramalar", "Recent Scans")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {history.length === 0 ? (
                <p className="text-xs text-slate-500">{t("Bu oturumda henüz tarama yapılmadı.", "No scans in this session yet.")}</p>
              ) : (
                history.map((h, i) => (
                  <button
                    key={`${h.code}-${i}`}
                    type="button"
                    onClick={() => {
                      setCode(h.code);
                      scanMutation.mutate(h.code);
                    }}
                    className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs transition hover:bg-slate-100"
                  >
                    <div className="truncate pr-2">
                      <p className="truncate font-medium text-slate-800">{h.label}</p>
                      <p className="font-mono text-[10px] text-slate-500">{h.time}</p>
                    </div>
                    <Badge variant="outline" className="shrink-0 text-[10px]">{matchTypeLabel(h.type)}</Badge>
                  </button>
                ))
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
