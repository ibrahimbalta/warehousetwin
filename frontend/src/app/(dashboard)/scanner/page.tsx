"use client";

import React, { useRef, useState } from "react";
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
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, ApiError } from "@/lib/api";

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
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);

  const [code, setCode] = useState("");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [history, setHistory] = useState<{ code: string; type: string; label: string; time: string }[]>([]);

  // Quick stock action state
  const [actionType, setActionType] = useState<"receive" | "issue" | "adjustment">("receive");
  const [qty, setQty] = useState("10");
  const [selectedWh, setSelectedWh] = useState("");
  const [selectedBin, setSelectedBin] = useState("");
  const [reason, setReason] = useState("Handheld scanner operation");
  const [copiedZpl, setCopiedZpl] = useState(false);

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
    queryFn: () => api.get("/locations/bins", activeWh ? { warehouse_id: activeWh } : undefined),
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
            ? `Bin ${data.code}`
            : `Serial ${data.serial}`;
      setHistory((prev) => [
        { code: scanCode.trim(), type: data.match_type, label, time: new Date().toLocaleTimeString() },
        ...prev.slice(0, 7),
      ]);
      if (data.match_type === "product" && data.locations.length > 0) {
        setSelectedBin(data.locations[0].bin_id);
      }
    },
    onError: (e) => {
      setResult(null);
      setError(e instanceof ApiError ? e.message : "Scan lookup failed");
    },
  });

  const moveMutation = useMutation({
    mutationFn: () => {
      if (!result || result.match_type !== "product") throw new Error("Scan a product first");
      const binId = selectedBin || result.locations[0]?.bin_id || bins[0]?.id;
      if (!activeWh || !binId) throw new Error("Select a warehouse and bin");
      const numericQty = Math.abs(Number(qty));
      const delta = actionType === "issue" ? -numericQty : numericQty;
      return api.post("/inventory/movements", {
        warehouse_id: activeWh,
        product_id: result.id,
        bin_id: binId,
        movement_type: actionType,
        quantity_delta: delta,
        reason,
        idempotency_key: `scan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      });
    },
    onSuccess: () => {
      setError("");
      setSuccessMsg(`Stock ${actionType} posted to immutable ledger.`);
      qc.invalidateQueries({ queryKey: ["inventory"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      if (result && result.match_type === "product") {
        scanMutation.mutate(result.sku);
      }
    },
    onError: (e) => {
      setSuccessMsg("");
      setError(e instanceof ApiError ? e.message : e instanceof Error ? e.message : "Stock movement failed");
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
        ? "Warehouse Shelf / Bin Label"
        : result?.match_type === "serial"
          ? `Serial Unit (${result.status})`
          : "";

  const zplString = labelCode
    ? `^XA\n^FO40,30^A0N,32,32^FDWAREHOUSE TWIN AI^FS\n^FO40,75^A0N,26,26^FD${labelTitle.slice(0, 32)}^FS\n^FO40,120^BY2,2,80^BCN,80,Y,N,N^FD${labelCode}^FS\n^XZ`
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
        <head><title>Label — ${labelCode}</title></head>
        <body style="font-family:sans-serif;padding:24px;text-align:center;">
          <div style="border:2px solid #0f172a;border-radius:8px;padding:16px;display:inline-block;min-width:300px;">
            <div style="font-size:11px;letter-spacing:1.5px;color:#475569;font-weight:700;">WAREHOUSE TWIN AI</div>
            <div style="font-size:16px;font-weight:700;margin:8px 0 4px;">${labelTitle}</div>
            <div style="font-family:monospace;font-size:22px;font-weight:700;letter-spacing:2px;margin:12px 0;padding:8px;background:#f1f5f9;">${labelCode}</div>
            <div style="font-size:11px;color:#64748b;">Printed ${new Date().toLocaleString()}</div>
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
          <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
            <ScanBarcode className="h-6 w-6 text-cyan-400" />
            Handheld Scanner &amp; Label Station
          </h1>
          <p className="text-sm text-slate-400">
            Scan any product barcode, SKU, shelf bin code, or serial number with a USB/Bluetooth scanner or manual input.
          </p>
        </div>
        <Badge variant="outline" className="border-cyan-500/40 bg-cyan-500/10 text-cyan-300">
          Mobile &amp; RF Terminal Ready
        </Badge>
      </div>

      {/* Scanner Input Bar */}
      <Card className="border-cyan-500/30 bg-slate-900/80">
        <CardContent className="pt-6">
          <form onSubmit={handleScan} className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-3.5 h-5 w-5 text-slate-400" />
              <Input
                ref={inputRef}
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="Scan barcode / enter SKU, Bin code (e.g. A-01-01) or Serial..."
                className="h-12 pl-11 font-mono text-base"
              />
            </div>
            <Button type="submit" size="lg" className="h-12 px-8" disabled={scanMutation.isPending}>
              {scanMutation.isPending ? <RefreshCw className="mr-2 h-4 w-4 animate-spin" /> : <ScanBarcode className="mr-2 h-5 w-5" />}
              Scan / Lookup
            </Button>
          </form>

          {/* Quick Sample Chips from live catalog */}
          {products.length > 0 && (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-xs text-slate-500">Quick scan SKU:</span>
              {products.slice(0, 6).map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    const target = p.barcode || p.sku;
                    setCode(target);
                    scanMutation.mutate(target);
                  }}
                  className="rounded-md border border-slate-700 bg-slate-800/70 px-2.5 py-1 font-mono text-xs text-slate-300 transition hover:border-cyan-500/60 hover:text-cyan-300"
                >
                  {p.sku}
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-500/40 bg-red-600/10 p-3 text-sm text-red-300">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {error}
        </div>
      )}
      {successMsg && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-500/40 bg-emerald-600/10 p-3 text-sm text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {successMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Scanned Result & Quick Action */}
        <div className="space-y-6 lg:col-span-2">
          {!result ? (
            <Card className="border-dashed border-slate-700">
              <CardContent className="flex flex-col items-center justify-center py-14 text-center">
                <ScanBarcode className="mb-3 h-12 w-12 text-slate-600" />
                <p className="text-base font-medium text-slate-300">Ready for next scan</p>
                <p className="mt-1 max-w-md text-xs text-slate-500">
                  Point your barcode scanner at any item or click one of the quick SKU chips above to inspect live stock and post instant movements.
                </p>
              </CardContent>
            </Card>
          ) : result.match_type === "product" ? (
            <>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between">
                  <div>
                    <Badge className="mb-2 bg-blue-600/20 text-blue-300">PRODUCT MATCH</Badge>
                    <CardTitle className="text-xl text-white">{result.name}</CardTitle>
                    <p className="font-mono text-xs text-cyan-400">
                      SKU: {result.sku} {result.barcode ? `· Barcode: ${result.barcode}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <div className="text-xs text-slate-400">Total On Hand</div>
                    <div className="text-3xl font-bold text-emerald-400">{result.total_on_hand}</div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div>
                    <p className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-400">Bin Stock Locations</p>
                    {result.locations.length === 0 ? (
                      <p className="text-sm text-slate-500">No bin balance recorded yet.</p>
                    ) : (
                      <div className="grid gap-2 sm:grid-cols-2">
                        {result.locations.map((loc) => (
                          <button
                            key={loc.bin_id}
                            type="button"
                            onClick={() => setSelectedBin(loc.bin_id)}
                            className={`flex items-center justify-between rounded-lg border p-3 text-left transition ${
                              selectedBin === loc.bin_id
                                ? "border-cyan-500 bg-cyan-500/10"
                                : "border-slate-800 bg-slate-900/60 hover:border-slate-700"
                            }`}
                          >
                            <span className="flex items-center gap-2 font-mono text-sm text-white">
                              <MapPin className="h-4 w-4 text-cyan-400" />
                              {loc.bin_code}
                            </span>
                            <Badge variant="outline">{loc.on_hand} units</Badge>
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
                  <CardTitle className="text-base">Instant Floor Operation (Ledger Movement)</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-3 gap-2">
                    <Button
                      type="button"
                      variant={actionType === "receive" ? "default" : "outline"}
                      className="h-11"
                      onClick={() => setActionType("receive")}
                    >
                      <ArrowDownToLine className="mr-2 h-4 w-4" />
                      Putaway (+)
                    </Button>
                    <Button
                      type="button"
                      variant={actionType === "issue" ? "default" : "outline"}
                      className="h-11"
                      onClick={() => setActionType("issue")}
                    >
                      <ArrowUpFromLine className="mr-2 h-4 w-4" />
                      Pick / Issue (-)
                    </Button>
                    <Button
                      type="button"
                      variant={actionType === "adjustment" ? "default" : "outline"}
                      className="h-11"
                      onClick={() => setActionType("adjustment")}
                    >
                      <Package className="mr-2 h-4 w-4" />
                      Adjust (+)
                    </Button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <div>
                      <label className="mb-1 block text-xs text-slate-400">Warehouse</label>
                      <Select value={activeWh} onValueChange={setSelectedWh}>
                        <SelectTrigger><SelectValue placeholder="Warehouse" /></SelectTrigger>
                        <SelectContent>
                          {warehouses.map((w) => (
                            <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-slate-400">Target Bin</label>
                      <Select value={selectedBin || bins[0]?.id || ""} onValueChange={setSelectedBin}>
                        <SelectTrigger><SelectValue placeholder="Select bin" /></SelectTrigger>
                        <SelectContent>
                          {bins.map((b) => (
                            <SelectItem key={b.id} value={b.id}>{b.code}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div>
                      <label className="mb-1 block text-xs text-slate-400">Quantity</label>
                      <Input type="number" min="1" step="1" value={qty} onChange={(e) => setQty(e.target.value)} />
                    </div>
                  </div>

                  <div className="flex flex-col gap-3 sm:flex-row">
                    <Input
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Operator note / reference"
                      className="flex-1"
                    />
                    <Button onClick={() => moveMutation.mutate()} disabled={moveMutation.isPending} className="sm:w-48">
                      {moveMutation.isPending ? "Posting..." : "Post Movement"}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </>
          ) : result.match_type === "bin" ? (
            <Card>
              <CardHeader>
                <Badge className="mb-2 w-fit bg-cyan-600/20 text-cyan-300">SHELF / BIN MATCH</Badge>
                <CardTitle className="flex items-center gap-2 text-2xl font-mono text-white">
                  <MapPin className="h-5 w-5 text-cyan-400" />
                  {result.code}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-slate-400">
                Bin ID: <span className="font-mono text-slate-200">{result.id}</span> · Warehouse ID:{" "}
                <span className="font-mono text-slate-200">{result.warehouse_id}</span>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <Badge className="mb-2 w-fit bg-purple-600/20 text-purple-300">SERIAL NUMBER MATCH</Badge>
                <CardTitle className="flex items-center gap-2 text-2xl font-mono text-white">
                  <Hash className="h-5 w-5 text-purple-400" />
                  {result.serial}
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-slate-400">
                Status: <Badge variant="outline">{result.status}</Badge> · Product ID:{" "}
                <span className="font-mono text-slate-200">{result.product_id}</span>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Right Column: Label Printer & Scan History */}
        <div className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Printer className="h-4 w-4 text-cyan-400" />
                Barcode Label &amp; ZPL Thermal Print
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {labelCode ? (
                <>
                  <div className="flex flex-col items-center rounded-lg border border-slate-700 bg-slate-950 p-4 text-center">
                    <span className="text-[10px] font-bold tracking-widest text-slate-400">WAREHOUSE TWIN AI</span>
                    <span className="mt-1 mb-3 text-sm font-semibold text-white">{labelTitle}</span>
                    <BarcodeSVG value={labelCode} />
                  </div>
                  <div className="flex gap-2">
                    <Button onClick={printLabel} className="flex-1">
                      <Printer className="mr-2 h-4 w-4" />
                      Print Label
                    </Button>
                    <Button variant="outline" onClick={copyZpl}>
                      {copiedZpl ? <Check className="mr-1.5 h-4 w-4 text-emerald-400" /> : <Copy className="mr-1.5 h-4 w-4" />}
                      {copiedZpl ? "ZPL Copied" : "Copy ZPL"}
                    </Button>
                  </div>
                  <pre className="overflow-x-auto rounded bg-slate-950 p-2.5 font-mono text-[10px] text-slate-400">
                    {zplString}
                  </pre>
                </>
              ) : (
                <p className="text-xs text-slate-500">
                  Scan a product, bin, or serial number to generate a printable barcode label and Zebra ZPL II thermal command.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Recent Scans</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {history.length === 0 ? (
                <p className="text-xs text-slate-500">No scans in this session yet.</p>
              ) : (
                history.map((h, i) => (
                  <button
                    key={`${h.code}-${i}`}
                    type="button"
                    onClick={() => {
                      setCode(h.code);
                      scanMutation.mutate(h.code);
                    }}
                    className="flex w-full items-center justify-between rounded-lg bg-slate-900/70 px-3 py-2 text-left text-xs transition hover:bg-slate-800"
                  >
                    <div className="truncate pr-2">
                      <p className="truncate font-medium text-slate-200">{h.label}</p>
                      <p className="font-mono text-[10px] text-slate-500">{h.time}</p>
                    </div>
                    <Badge variant="outline" className="shrink-0 text-[10px]">{h.type}</Badge>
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
