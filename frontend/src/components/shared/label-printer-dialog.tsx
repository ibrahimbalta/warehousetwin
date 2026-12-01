"use client";
import React, { useState } from "react";
import { Printer } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export interface PrintableLabel {
  code: string;
  title: string;
  subtitle?: string;
  meta?: string;
}

// Standard Code-39 encoding table (0-9, A-Z, -, ., space, $, /, +, %, *)
const CODE39: Record<string, string> = {
  "0": "nnnwwnwnn", "1": "wnnwnnnnw", "2": "nnwwnnnnw", "3": "wnwwnnnnn",
  "4": "nnnwwnnnw", "5": "wnnwwnnnn", "6": "nnwwwnnnn", "7": "nnnwnnwnw",
  "8": "wnnwnnwnn", "9": "nnwwnnwnn", "A": "wnnnnwnnw", "B": "nnwnnwnnw",
  "C": "wnwnnwnnn", "D": "nnnnwwnnw", "E": "wnnnwwnnn", "F": "nnwnwwnnn",
  "G": "nnnnnwwnw", "H": "wnnnnwwnn", "I": "nnwnnwwnn", "J": "nnnnwwwnn",
  "K": "wnnnnnnww", "L": "nnwnnnnww", "M": "wnwnnnnwn", "N": "nnnnwnnww",
  "O": "wnnnwnnwn", "P": "nnwnwnnwn", "Q": "nnnnnnwww", "R": "wnnnnnwwn",
  "S": "nnwnnnwwn", "T": "nnnnwnwwn", "U": "wwnnnnnnw", "V": "nwwnnnnnw",
  "W": "wwwnnnnnn", "X": "nwnnwnnnw", "Y": "wwnnwnnnn", "Z": "nwwnwnnnn",
  "-": "nwnnnnwnw", ".": "wwnnnnwnn", " ": "nwwnnnwnn", "$": "nwnwnwnnn",
  "/": "nwnwnnnwn", "+": "nwnnnwnwn", "%": "nnnwnwnwn", "*": "nwnnwnwnn",
};

function buildCode39Bars(raw: string): { x: number; w: number }[] {
  const clean = `*${raw.toUpperCase().replace(/[^0-9A-Z\-. $/+%]/g, "-")}*`;
  const bars: { x: number; w: number }[] = [];
  let x = 0;
  for (const ch of clean) {
    const pattern = CODE39[ch] || CODE39["-"];
    for (let i = 0; i < pattern.length; i++) {
      const w = pattern[i] === "w" ? 3 : 1;
      if (i % 2 === 0) bars.push({ x, w });
      x += w;
    }
    x += 1; // inter-character narrow gap
  }
  return bars;
}

function BarcodeSvg({ value }: { value: string }) {
  const bars = buildCode39Bars(value);
  const totalW = bars.length > 0 ? bars[bars.length - 1].x + bars[bars.length - 1].w + 4 : 100;
  return (
    <svg viewBox={`0 0 ${totalW} 40`} className="h-11 w-full" preserveAspectRatio="none">
      {bars.map((b, i) => (
        <rect key={i} x={b.x + 2} y={0} width={b.w} height={40} fill="#0f172a" />
      ))}
    </svg>
  );
}

export function LabelPrinterDialog({
  open,
  onOpenChange,
  labels,
  title,
  isTr,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  labels: PrintableLabel[];
  title: string;
  isTr: boolean;
}) {
  const [paperMode, setPaperMode] = useState<"a4" | "thermal">("a4");

  const handlePrint = () => {
    const win = window.open("", "_blank", "width=900,height=700");
    if (!win) return;
    const cardsHtml = labels
      .map((l) => {
        const bars = buildCode39Bars(l.code);
        const totalW = bars.length > 0 ? bars[bars.length - 1].x + bars[bars.length - 1].w + 4 : 100;
        const rects = bars.map((b) => `<rect x="${b.x + 2}" y="0" width="${b.w}" height="42" fill="#000"/>`).join("");
        return `
          <div class="label">
            <div class="title">${l.title}</div>
            ${l.subtitle ? `<div class="sub">${l.subtitle}</div>` : ""}
            <svg viewBox="0 0 ${totalW} 42" preserveAspectRatio="none" class="bc">${rects}</svg>
            <div class="code">${l.code}</div>
            ${l.meta ? `<div class="meta">${l.meta}</div>` : ""}
          </div>
        `;
      })
      .join("");

    win.document.write(`<!doctype html><html><head><title>${title}</title><style>
      body { font-family: Arial, sans-serif; margin: 12px; color: #0f172a; }
      .grid { display: grid; grid-template-columns: ${paperMode === "thermal" ? "1fr" : "repeat(3, 1fr)"}; gap: 10px; }
      .label { border: 1.5px solid #0f172a; border-radius: 6px; padding: 10px; page-break-inside: avoid; width: ${paperMode === "thermal" ? "72mm" : "auto"}; }
      .title { font-size: 13px; font-weight: 700; margin-bottom: 2px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .sub { font-size: 10px; color: #475569; margin-bottom: 6px; }
      .bc { width: 100%; height: 42px; display: block; }
      .code { font-family: monospace; font-size: 13px; font-weight: 700; text-align: center; letter-spacing: 1px; margin-top: 4px; }
      .meta { font-size: 9px; color: #64748b; text-align: center; margin-top: 3px; }
      @media print { body { margin: 4mm; } }
    </style></head><body><div class="grid">${cardsHtml}</div><script>window.onload=function(){window.print();}</script></body></html>`);
    win.document.close();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title} ({labels.length})</DialogTitle>
        </DialogHeader>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
          <div className="flex gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setPaperMode("a4")}
              className={`rounded-md px-3 py-1 ${paperMode === "a4" ? "bg-zinc-950 text-white" : "text-slate-600"}`}
            >
              {isTr ? "A4 Etiket Sayfası (3 Sütun)" : "A4 Label Sheet (3-Col)"}
            </button>
            <button
              type="button"
              onClick={() => setPaperMode("thermal")}
              className={`rounded-md px-3 py-1 ${paperMode === "thermal" ? "bg-zinc-950 text-white" : "text-slate-600"}`}
            >
              {isTr ? "Termal Yazıcı (80mm)" : "Thermal Printer (80mm)"}
            </button>
          </div>
          <Button onClick={handlePrint} disabled={labels.length === 0}>
            <Printer className="mr-2 h-4 w-4" />
            {isTr ? "Etiketleri Yazdır / PDF Kaydet" : "Print / Save PDF"}
          </Button>
        </div>

        <div className="grid max-h-[55vh] grid-cols-2 gap-3 overflow-y-auto py-2 sm:grid-cols-3">
          {labels.slice(0, 60).map((l, idx) => (
            <div key={`${l.code}-${idx}`} className="rounded-lg border border-slate-300 bg-white p-3 shadow-sm">
              <p className="truncate text-xs font-bold text-slate-900">{l.title}</p>
              {l.subtitle && <p className="truncate text-[10px] text-slate-500">{l.subtitle}</p>}
              <div className="my-2">
                <BarcodeSvg value={l.code} />
              </div>
              <p className="text-center font-mono text-xs font-bold tracking-wider text-slate-900">{l.code}</p>
              {l.meta && <p className="mt-0.5 truncate text-center text-[10px] text-slate-500">{l.meta}</p>}
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
