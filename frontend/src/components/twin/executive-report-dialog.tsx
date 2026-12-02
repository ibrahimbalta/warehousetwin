"use client";
import React, { useState } from "react";
import { Printer, Download, AlertTriangle, ArrowDownToLine, ArrowUpFromLine, Clock, CheckCircle2, FileText, MessageCircle, Copy, Mail, Check, Share2, Calculator } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils";

export interface ExecutiveReportData {
  generated_at: string;
  warehouse: {
    id: string;
    code: string;
    name: string;
    total_racks: number;
    total_bins: number;
    total_capacity: number;
    total_on_hand: number;
    utilization_pct: number;
    total_stock_value: number;
  };
  summary: {
    inbound_7d_qty: number;
    outbound_7d_qty: number;
    inbound_30d_qty: number;
    outbound_30d_qty: number;
    low_stock_count: number;
    slow_moving_count: number;
    expiry_risk_count: number;
  };
  recent_inbound: { id: string; sku: string; product_name: string; quantity: number; bin_code: string; rack_id?: string | null; reason?: string | null; created_at: string }[];
  recent_outbound: { id: string; sku: string; product_name: string; quantity: number; bin_code: string; rack_id?: string | null; reason?: string | null; created_at: string }[];
  low_stock_items: { product_id: string; sku: string; product_name: string; available: number; min_stock: number; suggested_order: number; bin_code: string; rack_id?: string | null; rack_code?: string | null }[];
  slow_moving_items: { product_id: string; sku: string; product_name: string; quantity_on_hand: number; stock_value: number; days_idle: number; bin_code: string; rack_id?: string | null; rack_code?: string | null }[];
  expiry_risk_items: { product_id: string; sku: string; product_name: string; batch_number: string; expires_on: string; days_left: number; quantity_on_hand: number; bin_code: string; rack_id?: string | null; rack_code?: string | null }[];
  recommendations: { severity: string; title_tr: string; title_en: string; action_tr: string; action_en: string }[];
}

export function ExecutiveReportDialog({
  open,
  onOpenChange,
  report,
  isTr,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  report: ExecutiveReportData | null | undefined;
  isTr: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const [shareMsg, setShareMsg] = useState("");
  const [billing, setBilling] = useState<{ occupied_pallets: number; total_pallet_days: number; total_billable_amount: number; currency: string } | null>(null);
  if (!report) return null;

  const generateShareLink = async () => {
    try {
      const res = await api.post<{ token: string; api_path: string; expires_at: string }>(`/digital-twin/${report.warehouse.id}/share-link?expires_in_hours=72`);
      const fullUrl = `${process.env.NEXT_PUBLIC_API_URL || window.location.origin}${res.api_path}`;
      await navigator.clipboard.writeText(fullUrl);
      setShareMsg(isTr ? "72 saatlik salt okunur müşteri linki kopyalandı!" : "72h read-only customer link copied!");
      setTimeout(() => setShareMsg(""), 4000);
    } catch {
      setShareMsg(isTr ? "Paylaşım linki oluşturulamadı." : "Could not generate share link.");
    }
  };

  const loadStorageBilling = async () => {
    try {
      const res = await api.get<{ occupied_pallets: number; total_pallet_days: number; total_billable_amount: number; currency: string }>(
        `/digital-twin/${report.warehouse.id}/storage-billing?days=30&daily_pallet_rate=120`
      );
      setBilling(res);
    } catch {
      /* noop */
    }
  };

  const buildBriefText = () =>
    isTr
      ? `📦 BayTwin Günlük Depo Özeti — ${report.warehouse.name}\n• Doluluk: %${report.warehouse.utilization_pct} (${formatNumber(report.warehouse.total_on_hand)} adet / ${report.warehouse.total_racks} raf)\n• Stok Değeri: ${formatCurrency(report.warehouse.total_stock_value)}\n• Son 7 Gün: +${formatNumber(report.summary.inbound_7d_qty)} giren / -${formatNumber(report.summary.outbound_7d_qty)} çıkan\n• Kritik Azalan: ${report.summary.low_stock_count} ürün\n• SKT Riski: ${report.summary.expiry_risk_count} parti\n• Uzun Süredir Duran (30g+): ${report.summary.slow_moving_count} ürün`
      : `📦 BayTwin Daily Warehouse Brief — ${report.warehouse.name}\n• Occupancy: ${report.warehouse.utilization_pct}% (${formatNumber(report.warehouse.total_on_hand)} units / ${report.warehouse.total_racks} racks)\n• Stock Value: ${formatCurrency(report.warehouse.total_stock_value)}\n• Last 7d: +${formatNumber(report.summary.inbound_7d_qty)} in / -${formatNumber(report.summary.outbound_7d_qty)} out\n• Low Stock: ${report.summary.low_stock_count} SKUs\n• Expiry Risk: ${report.summary.expiry_risk_count} batches\n• Slow-Moving (30d+): ${report.summary.slow_moving_count} SKUs`;

  const shareWhatsApp = () => {
    window.open(`https://wa.me/?text=${encodeURIComponent(buildBriefText())}`, "_blank", "noopener,noreferrer");
  };

  const shareEmail = () => {
    const subj = isTr ? `BayTwin Depo Özeti — ${report.warehouse.name}` : `BayTwin Warehouse Brief — ${report.warehouse.name}`;
    window.location.href = `mailto:?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(buildBriefText())}`;
  };

  const copyBrief = async () => {
    try {
      await navigator.clipboard.writeText(buildBriefText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* noop */
    }
  };

  const exportCsv = () => {
    const lines = [
      `BAYTWIN DEPO ANALIZ RAPORU,${report.warehouse.name} (${report.warehouse.code}),${report.generated_at}`,
      `Doluluk %,${report.warehouse.utilization_pct}`,
      `Toplam Stok,${report.warehouse.total_on_hand}`,
      `Toplam Stok Degeri,${report.warehouse.total_stock_value}`,
      `Son 7 Gun Giren,${report.summary.inbound_7d_qty}`,
      `Son 7 Gun Cikan,${report.summary.outbound_7d_qty}`,
      "",
      "KRITIK / AZALAN URUNLER",
      "SKU,Urun Adi,Mevcut,Min Stok,Onerilen Siparis,Raf",
      ...report.low_stock_items.map((i) => `"${i.sku}","${i.product_name}",${i.available},${i.min_stock},${i.suggested_order},"${i.bin_code}"`),
      "",
      "UZUN SUREDIR DURAN (OLU) STOK",
      "SKU,Urun Adi,Miktar,Stok Degeri,Bekleme Gunu,Raf",
      ...report.slow_moving_items.map((i) => `"${i.sku}","${i.product_name}",${i.quantity_on_hand},${i.stock_value},${i.days_idle},"${i.bin_code}"`),
      "",
      "SKT RISKI OLAN PARTILER",
      "SKU,Urun Adi,Parti,SKT,Kalan Gun,Miktar,Raf",
      ...report.expiry_risk_items.map((i) => `"${i.sku}","${i.product_name}","${i.batch_number}","${i.expires_on}",${i.days_left},${i.quantity_on_hand},"${i.bin_code}"`),
    ].join("\n");

    const blob = new Blob(["\uFEFF" + lines], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `baytwin-depo-analiz-${report.warehouse.code.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const printReport = () => {
    const win = window.open("", "_blank", "width=950,height=750");
    if (!win) return;
    const lowRows = report.low_stock_items
      .map((i) => `<tr><td>${i.sku}</td><td>${i.product_name}</td><td>${i.available}</td><td>${i.min_stock}</td><td><b>${i.suggested_order}</b></td><td>${i.bin_code}</td></tr>`)
      .join("");
    const slowRows = report.slow_moving_items
      .map((i) => `<tr><td>${i.sku}</td><td>${i.product_name}</td><td>${i.quantity_on_hand}</td><td>${i.days_idle} gün</td><td>${i.bin_code}</td></tr>`)
      .join("");
    const recList = report.recommendations
      .map((r) => `<li><b>${isTr ? r.title_tr : r.title_en}:</b> ${isTr ? r.action_tr : r.action_en}</li>`)
      .join("");

    win.document.write(`<!doctype html><html><head><title>BayTwin — ${report.warehouse.name}</title><style>
      body{font-family:Arial,sans-serif;padding:24px;color:#0f172a;font-size:12px}
      h1{margin:0 0 4px;font-size:20px} .sub{color:#64748b;margin-bottom:16px}
      .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:18px}
      .kpi{border:1px solid #cbd5e1;border-radius:8px;padding:10px} .kpi b{font-size:18px;display:block}
      h2{font-size:14px;border-bottom:1px solid #e2e8f0;padding-bottom:4px;margin-top:18px}
      table{width:100%;border-collapse:collapse;margin-top:6px} th,td{border:1px solid #e2e8f0;padding:6px;text-align:left} th{background:#f8fafc}
    </style></head><body>
      <h1>BayTwin — ${isTr ? "Yönetici Depo Analiz Raporu" : "Executive Warehouse Analysis Report"}</h1>
      <div class="sub">${report.warehouse.name} (${report.warehouse.code}) · ${new Date(report.generated_at).toLocaleString()}</div>
      <div class="kpis">
        <div class="kpi"><span>${isTr ? "Doluluk" : "Occupancy"}</span><b>%${report.warehouse.utilization_pct}</b></div>
        <div class="kpi"><span>${isTr ? "Toplam Stok" : "Total Stock"}</span><b>${formatNumber(report.warehouse.total_on_hand)}</b></div>
        <div class="kpi"><span>${isTr ? "Son 7 Gün Giren" : "7d Inbound"}</span><b>+${formatNumber(report.summary.inbound_7d_qty)}</b></div>
        <div class="kpi"><span>${isTr ? "Son 7 Gün Çıkan" : "7d Outbound"}</span><b>-${formatNumber(report.summary.outbound_7d_qty)}</b></div>
      </div>
      <h2>${isTr ? "Yönetici Aksiyon Önerileri" : "Actionable Recommendations"}</h2><ul>${recList}</ul>
      <h2>${isTr ? "Kritik / Azalan Ürünler" : "Low Stock Products"} (${report.low_stock_items.length})</h2>
      ${lowRows ? `<table><tr><th>SKU</th><th>Ürün</th><th>Mevcut</th><th>Min</th><th>Önerilen</th><th>Raf</th></tr>${lowRows}</table>` : `<p>${isTr ? "Kritik ürün yok." : "No low stock items."}</p>`}
      <h2>${isTr ? "Uzun Süredir Duran Ürünler" : "Slow-Moving / Stagnant Stock"} (${report.slow_moving_items.length})</h2>
      ${slowRows ? `<table><tr><th>SKU</th><th>Ürün</th><th>Miktar</th><th>Bekleme</th><th>Raf</th></tr>${slowRows}</table>` : `<p>${isTr ? "Hareketsiz ürün tespit edilmedi." : "No stagnant stock detected."}</p>`}
      <script>window.onload=function(){window.print();}</script>
    </body></html>`);
    win.document.close();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] max-w-4xl overflow-y-auto">
        <DialogHeader>
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="flex items-center gap-2 text-lg">
                <FileText className="h-5 w-5 text-blue-600" />
                {isTr ? "Yönetici Depo Analiz Raporu" : "Executive Warehouse Analysis Report"}
              </DialogTitle>
              <p className="mt-0.5 text-xs text-slate-500">
                {report.warehouse.name} ({report.warehouse.code}) · {formatDate(report.generated_at)}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" className="border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100" onClick={shareWhatsApp}>
                <MessageCircle className="mr-1.5 h-3.5 w-3.5" />
                {isTr ? "WhatsApp Özeti" : "WhatsApp"}
              </Button>
              <Button size="sm" variant="outline" onClick={copyBrief}>
                {copied ? <Check className="mr-1.5 h-3.5 w-3.5 text-emerald-600" /> : <Copy className="mr-1.5 h-3.5 w-3.5" />}
                {copied ? (isTr ? "Kopyalandı" : "Copied") : (isTr ? "Kopyala" : "Copy")}
              </Button>
              <Button size="sm" variant="outline" onClick={shareEmail}>
                <Mail className="mr-1.5 h-3.5 w-3.5" />
                {isTr ? "E-Posta" : "Email"}
              </Button>
              <Button size="sm" variant="outline" onClick={exportCsv}>
                <Download className="mr-1.5 h-3.5 w-3.5" />
                {isTr ? "Excel / CSV" : "Export CSV"}
              </Button>
              <Button size="sm" onClick={printReport}>
                <Printer className="mr-1.5 h-3.5 w-3.5" />
                {isTr ? "PDF / Yazdır" : "Print / PDF"}
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div className="mt-3 space-y-4 text-xs">
          {/* Top KPI Summary */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <span className="text-[11px] text-slate-500">{isTr ? "Depo Doluluğu" : "Occupancy"}</span>
              <p className="text-xl font-bold text-slate-900">%{report.warehouse.utilization_pct}</p>
              <span className="text-[10px] text-slate-400">{report.warehouse.total_racks} {isTr ? "raf" : "racks"} · {report.warehouse.total_bins} {isTr ? "göz" : "bins"}</span>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <span className="text-[11px] text-slate-500">{isTr ? "Toplam Stok & Değer" : "Total Stock & Value"}</span>
              <p className="text-xl font-bold text-slate-900">{formatNumber(report.warehouse.total_on_hand)}</p>
              <span className="text-[10px] text-emerald-700">{formatCurrency(report.warehouse.total_stock_value)}</span>
            </div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
              <span className="flex items-center gap-1 text-[11px] text-emerald-700"><ArrowDownToLine className="h-3.5 w-3.5" />{isTr ? "Giren (7g / 30g)" : "Inbound (7d / 30d)"}</span>
              <p className="text-xl font-bold text-emerald-800">+{formatNumber(report.summary.inbound_7d_qty)}</p>
              <span className="text-[10px] text-emerald-700">30g: +{formatNumber(report.summary.inbound_30d_qty)}</span>
            </div>
            <div className="rounded-xl border border-blue-200 bg-blue-50/50 p-3">
              <span className="flex items-center gap-1 text-[11px] text-blue-700"><ArrowUpFromLine className="h-3.5 w-3.5" />{isTr ? "Çıkan (7g / 30g)" : "Outbound (7d / 30d)"}</span>
              <p className="text-xl font-bold text-blue-800">-{formatNumber(report.summary.outbound_7d_qty)}</p>
              <span className="text-[10px] text-blue-700">30g: -{formatNumber(report.summary.outbound_30d_qty)}</span>
            </div>
          </div>

          {/* Actionable Recommendations */}
          <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3.5">
            <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
              {isTr ? "Otomatik Depo Analizi & Aksiyon Önerileri" : "Automated Analysis & Action Items"}
            </p>
            {report.recommendations.map((rec, i) => (
              <div key={i} className="flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50 p-2.5">
                {rec.severity === "ok" ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${rec.severity === "critical" ? "text-red-600" : "text-amber-600"}`} />
                )}
                <div>
                  <p className="font-semibold text-slate-900">{isTr ? rec.title_tr : rec.title_en}</p>
                  <p className="text-slate-600">{isTr ? rec.action_tr : rec.action_en}</p>
                </div>
              </div>
            ))}
          </div>

          {/* Two-Column Details: Low Stock & Slow Moving */}
          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-xl border border-red-200 bg-white p-3">
              <p className="mb-2 flex items-center justify-between font-bold text-red-700">
                <span>{isTr ? "Azalan / Kritik Ürünler" : "Low Stock Products"}</span>
                <Badge variant="destructive">{report.low_stock_items.length}</Badge>
              </p>
              {report.low_stock_items.length === 0 ? (
                <p className="py-3 text-slate-400">{isTr ? "Kritik stok uyarısı yok." : "No low-stock items."}</p>
              ) : (
                <div className="max-h-44 space-y-1.5 overflow-y-auto">
                  {report.low_stock_items.map((it) => (
                    <div key={it.product_id} className="flex items-center justify-between rounded border border-red-100 bg-red-50/40 px-2.5 py-1.5">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{it.sku} · {it.product_name}</p>
                        <p className="font-mono text-[10px] text-slate-500">{it.bin_code}</p>
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-red-700">{it.available} / {it.min_stock}</span>
                        <p className="text-[10px] text-slate-500">+{it.suggested_order}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl border border-amber-200 bg-white p-3">
              <p className="mb-2 flex items-center justify-between font-bold text-amber-800">
                <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5" />{isTr ? "Uzun Süredir Duranlar (30+ Gün)" : "Stagnant Stock (30+ Days)"}</span>
                <Badge variant="warning">{report.slow_moving_items.length}</Badge>
              </p>
              {report.slow_moving_items.length === 0 ? (
                <p className="py-3 text-slate-400">{isTr ? "30+ gündür hareketsiz ürün yok." : "No items idle for 30+ days."}</p>
              ) : (
                <div className="max-h-44 space-y-1.5 overflow-y-auto">
                  {report.slow_moving_items.map((it, idx) => (
                    <div key={`${it.product_id}-${idx}`} className="flex items-center justify-between rounded border border-amber-100 bg-amber-50/40 px-2.5 py-1.5">
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-slate-900">{it.sku} · {it.product_name}</p>
                        <p className="font-mono text-[10px] text-slate-500">{it.bin_code}</p>
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-amber-800">{it.days_idle} {isTr ? "gün" : "d"}</span>
                        <p className="text-[10px] text-slate-500">{it.quantity_on_hand} {isTr ? "adet" : "u"}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          {/* 3PL Storage Billing & Customer Read-Only Share Bar */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3">
            <div className="space-y-0.5">
              <p className="font-bold text-indigo-950">
                {isTr ? "3PL Palet/Gün Hakediş & Müşteri Paylaşımı" : "3PL Pallet-Day Billing & Customer Share"}
              </p>
              {billing ? (
                <p className="text-[11px] text-indigo-800">
                  {isTr
                    ? `30 gün · ${billing.occupied_pallets} dolu palet gözü (${billing.total_pallet_days} palet/gün) = `
                    : `30d · ${billing.occupied_pallets} occupied pallets (${billing.total_pallet_days} pallet-days) = `}
                  <b>{formatCurrency(billing.total_billable_amount)}</b>
                </p>
              ) : (
                <p className="text-[11px] text-indigo-700">
                  {shareMsg || (isTr ? "Müşterinize 72 saatlik salt okunur depo durumu linki veya 30 günlük palet hakedişi oluşturun." : "Create a 72h read-only customer status link or 30-day pallet billing summary.")}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" className="h-7 bg-white text-[11px]" onClick={loadStorageBilling}>
                <Calculator className="mr-1 h-3.5 w-3.5 text-indigo-600" />
                {isTr ? "30g Palet Hakedişi" : "30d Pallet Billing"}
              </Button>
              <Button size="sm" variant="outline" className="h-7 bg-white text-[11px]" onClick={generateShareLink}>
                <Share2 className="mr-1 h-3.5 w-3.5 text-indigo-600" />
                {isTr ? "Müşteri Linki Kopyala" : "Copy Read-Only Link"}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
