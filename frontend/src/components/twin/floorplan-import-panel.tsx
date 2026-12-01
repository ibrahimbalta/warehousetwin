"use client";

import React, { useState, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Upload, Sparkles, CheckCircle2, Layers, X, Image as ImageIcon, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { api, ApiError } from "@/lib/api";

interface DetectedRack {
  code: string;
  x: number;
  y: number;
  length_m: number;
  depth_m: number;
  height_m: number;
  shelf_count: number;
  orientation: string;
  confidence: number;
}

interface DetectedZone {
  code: string;
  name: string;
  zone_type: string;
  x: number;
  y: number;
  length_m: number;
  width_m: number;
}

interface DetectedObject {
  code: string;
  name: string;
  object_type: string;
  x: number;
  y: number;
  length_m: number;
  width_m: number;
  height_m: number;
}

interface AnalyzeResponse {
  engine: string;
  image_width: number;
  image_height: number;
  facility_dimensions: { length_m: number; width_m: number; height_m: number };
  detected_racks: DetectedRack[];
  detected_zones: DetectedZone[];
  detected_objects: DetectedObject[];
  warnings: string[];
  summary: {
    rack_count: number;
    zone_count: number;
    object_count: number;
    coverage_pct: number;
    analysis_ms: number;
  };
}

interface ApplyResponse {
  warehouse_id: string;
  zones_created: number;
  racks_created: number;
  bins_created: number;
  objects_created: number;
  removed_empty_racks: number;
}

export function FloorplanImportPanel({
  warehouseId,
  defaultLength,
  defaultWidth,
  defaultHeight,
  isTr,
  blueprintUrl,
  onSetBlueprintUrl,
  onClose,
}: {
  warehouseId: string;
  defaultLength: number;
  defaultWidth: number;
  defaultHeight: number;
  isTr: boolean;
  blueprintUrl: string | null;
  onSetBlueprintUrl: (url: string | null) => void;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);

  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(blueprintUrl);
  const [lengthM, setLengthM] = useState(String(defaultLength || 60));
  const [widthM, setWidthM] = useState(String(defaultWidth || 40));
  const [heightM, setHeightM] = useState(String(defaultHeight || 10));
  const [shelfCount, setShelfCount] = useState("4");
  const [sensitivity, setSensitivity] = useState("0.55");
  const [replaceEmpty, setReplaceEmpty] = useState(true);
  const [showOnFloor, setShowOnFloor] = useState(true);
  const [analysis, setAnalysis] = useState<AnalyzeResponse | null>(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  const handleFileChange = (f: File | null) => {
    if (!f) return;
    setFile(f);
    setAnalysis(null);
    setErrorMsg("");
    setStatusMsg("");
    const url = URL.createObjectURL(f);
    setPreviewUrl(url);
    if (showOnFloor) onSetBlueprintUrl(url);
  };

  const analyzeMut = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error(isTr ? "Önce bir çizim veya görsel seçin." : "Please select a floorplan image first.");
      const fd = new FormData();
      fd.append("file", file);
      fd.append("length_m", lengthM || "60");
      fd.append("width_m", widthM || "40");
      fd.append("height_m", heightM || "10");
      fd.append("shelf_count", shelfCount || "4");
      fd.append("sensitivity", sensitivity || "0.55");
      return api.upload<AnalyzeResponse>(`/digital-twin/${warehouseId}/floorplan/analyze`, fd);
    },
    onSuccess: (res) => {
      setAnalysis(res);
      setErrorMsg("");
      setStatusMsg(
        isTr
          ? `${res.summary.rack_count} raf, ${res.summary.zone_count} bölge ve ${res.summary.object_count} istasyon algılandı (${res.summary.analysis_ms} ms).`
          : `Detected ${res.summary.rack_count} racks, ${res.summary.zone_count} zones, and ${res.summary.object_count} stations (${res.summary.analysis_ms} ms).`
      );
    },
    onError: (e: unknown) => {
      setErrorMsg(e instanceof ApiError ? e.message : e instanceof Error ? e.message : "Analysis failed");
    },
  });

  const applyMut = useMutation({
    mutationFn: async () => {
      if (!analysis) return;
      return api.post<ApplyResponse>(`/digital-twin/${warehouseId}/floorplan/apply`, {
        length_m: analysis.facility_dimensions.length_m,
        width_m: analysis.facility_dimensions.width_m,
        height_m: analysis.facility_dimensions.height_m,
        replace_empty_racks: replaceEmpty,
        racks: analysis.detected_racks.map((r) => ({
          code: r.code,
          x: r.x,
          y: r.y,
          length_m: r.length_m,
          depth_m: r.depth_m,
          height_m: r.height_m,
          shelf_count: r.shelf_count,
        })),
        zones: analysis.detected_zones,
        objects: analysis.detected_objects,
      });
    },
    onSuccess: (res) => {
      if (!res) return;
      if (showOnFloor && previewUrl) {
        onSetBlueprintUrl(previewUrl);
      } else {
        onSetBlueprintUrl(null);
      }
      qc.invalidateQueries({ queryKey: ["digital-twin"] });
      qc.invalidateQueries({ queryKey: ["warehouses"] });
      setStatusMsg(
        isTr
          ? `3D İkiz güncellendi! ${res.racks_created} raf, ${res.bins_created} raf gözü, ${res.zones_created} bölge oluşturuldu.`
          : `3D Twin updated! Created ${res.racks_created} racks, ${res.bins_created} bins, ${res.zones_created} zones.`
      );
      setErrorMsg("");
    },
    onError: (e: unknown) => {
      setErrorMsg(e instanceof ApiError ? e.message : "Failed to apply floorplan");
    },
  });

  const facL = analysis?.facility_dimensions.length_m || Number(lengthM) || 60;
  const facW = analysis?.facility_dimensions.width_m || Number(widthM) || 40;

  return (
    <div className="absolute right-3 top-3 z-20 flex max-h-[calc(100%-6.5rem)] w-[350px] flex-col overflow-hidden rounded-xl border border-slate-200 bg-white/95 shadow-xl backdrop-blur-md">
      <div className="flex items-center justify-between border-b border-slate-200 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <ImageIcon className="h-4 w-4 text-blue-600" />
          <span className="text-xs font-bold uppercase tracking-wider text-slate-900">
            {isTr ? "Kat Planı → 3D İkiz" : "Floorplan → 3D Twin"}
          </span>
        </div>
        <button onClick={onClose} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3.5 text-xs">
        <p className="text-[11px] leading-relaxed text-slate-600">
          {isTr
            ? "Deponuzun kat planı çizimini veya kroki görüntüsünü yükleyin. Sistem raf sıralarını ve bölümleri otomatik çıkarıp birebir 3D simülasyon oluşturur."
            : "Upload a warehouse floorplan drawing or sketch (PNG/JPG/WEBP). BayTwin detects rack rows & zones and builds a 1-to-1 3D simulation."}
        </p>

        {/* Upload Dropzone */}
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
        />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="flex w-full flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-3 py-4 text-slate-600 transition-colors hover:border-blue-500 hover:bg-blue-50/40"
        >
          <Upload className="h-5 w-5 text-blue-600" />
          <span className="font-medium text-slate-800">
            {file ? file.name : isTr ? "Depo Çizimi / Görsel Yükle (PNG, JPG)" : "Upload Floorplan Image (PNG, JPG)"}
          </span>
          <span className="text-[10px] text-slate-400">
            {isTr ? "Maks. 8 MB · CAD çıktısı, kroki veya üstten plan" : "Max 8 MB · CAD export, sketch or overhead plan"}
          </span>
        </button>

        {/* 2D Blueprint Preview + Live Detected Overlay */}
        {previewUrl && (
          <div className="relative overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={previewUrl} alt="Uploaded floorplan" className="block max-h-44 w-full object-contain" />
            {analysis && (
              <svg
                viewBox={`0 0 ${facL} ${facW}`}
                preserveAspectRatio="none"
                className="pointer-events-none absolute inset-0 h-full w-full"
              >
                {analysis.detected_zones.map((z) => (
                  <rect
                    key={z.code}
                    x={z.x}
                    y={z.y}
                    width={z.length_m}
                    height={z.width_m}
                    fill="#3b82f6"
                    fillOpacity={0.18}
                    stroke="#2563eb"
                    strokeWidth={0.35}
                  />
                ))}
                {analysis.detected_racks.map((r) => (
                  <rect
                    key={r.code}
                    x={r.x}
                    y={r.y}
                    width={r.length_m}
                    height={r.depth_m}
                    fill="#ea580c"
                    fillOpacity={0.55}
                    stroke="#9a3412"
                    strokeWidth={0.22}
                  />
                ))}
                {analysis.detected_objects.map((o) => (
                  <rect
                    key={o.code}
                    x={o.x}
                    y={o.y}
                    width={o.length_m}
                    height={o.width_m}
                    fill="#10b981"
                    fillOpacity={0.6}
                    stroke="#065f46"
                    strokeWidth={0.25}
                  />
                ))}
              </svg>
            )}
          </div>
        )}

        {/* Facility Dimensions */}
        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="mb-1 block text-[10px] font-semibold text-slate-500">{isTr ? "Uzunluk (m)" : "Length (m)"}</label>
            <Input value={lengthM} onChange={(e) => setLengthM(e.target.value)} type="number" min={10} max={500} className="h-8 text-xs" />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-semibold text-slate-500">{isTr ? "Genişlik (m)" : "Width (m)"}</label>
            <Input value={widthM} onChange={(e) => setWidthM(e.target.value)} type="number" min={10} max={500} className="h-8 text-xs" />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-semibold text-slate-500">{isTr ? "Yükseklik (m)" : "Height (m)"}</label>
            <Input value={heightM} onChange={(e) => setHeightM(e.target.value)} type="number" min={3} max={40} className="h-8 text-xs" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="mb-1 block text-[10px] font-semibold text-slate-500">{isTr ? "Raf Kat Sayısı" : "Shelf Levels"}</label>
            <Input value={shelfCount} onChange={(e) => setShelfCount(e.target.value)} type="number" min={1} max={8} className="h-8 text-xs" />
          </div>
          <div>
            <label className="mb-1 block text-[10px] font-semibold text-slate-500">
              {isTr ? `Hassasiyet (${Math.round(Number(sensitivity) * 100)}%)` : `Sensitivity (${Math.round(Number(sensitivity) * 100)}%)`}
            </label>
            <input
              type="range"
              min="0.25"
              max="0.85"
              step="0.05"
              value={sensitivity}
              onChange={(e) => setSensitivity(e.target.value)}
              className="mt-2 w-full accent-blue-600"
            />
          </div>
        </div>

        <Button
          type="button"
          className="w-full"
          disabled={!file || analyzeMut.isPending}
          onClick={() => analyzeMut.mutate()}
        >
          {analyzeMut.isPending ? (
            <RefreshCw className="mr-1.5 h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="mr-1.5 h-3.5 w-3.5" />
          )}
          {isTr ? "Çizimi Analiz Et (Raf & Bölge Çıkar)" : "Analyze Floorplan (Detect Racks & Zones)"}
        </Button>

        {/* Analysis Summary & Apply */}
        {analysis && (
          <div className="space-y-2.5 rounded-lg border border-blue-200 bg-blue-50/60 p-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge variant="default">{analysis.summary.rack_count} {isTr ? "Raf" : "Racks"}</Badge>
              <Badge variant="outline">{analysis.summary.zone_count} {isTr ? "Bölge" : "Zones"}</Badge>
              <Badge variant="outline">{analysis.summary.object_count} {isTr ? "İstasyon" : "Stations"}</Badge>
              <Badge variant="success">{analysis.summary.coverage_pct}%</Badge>
            </div>

            {analysis.warnings.length > 0 && (
              <p className="text-[11px] text-amber-700">{analysis.warnings.join(" ")}</p>
            )}

            <label className="flex items-center gap-2 text-[11px] text-slate-700">
              <input
                type="checkbox"
                checked={replaceEmpty}
                onChange={(e) => setReplaceEmpty(e.target.checked)}
                className="rounded border-slate-300"
              />
              {isTr ? "Boş eski rafları yeni planla değiştir (stoklu raflar korunur)" : "Replace empty racks with new layout (stocked racks preserved)"}
            </label>

            <label className="flex items-center gap-2 text-[11px] text-slate-700">
              <input
                type="checkbox"
                checked={showOnFloor}
                onChange={(e) => {
                  setShowOnFloor(e.target.checked);
                  onSetBlueprintUrl(e.target.checked ? previewUrl : null);
                }}
                className="rounded border-slate-300"
              />
              {isTr ? "Çizimi 3D zemin altlığı (Blueprint) olarak göster" : "Project drawing onto 3D floor as blueprint underlay"}
            </label>

            <Button
              type="button"
              variant="default"
              className="w-full bg-emerald-600 hover:bg-emerald-700"
              disabled={applyMut.isPending || (analysis.summary.rack_count === 0 && analysis.summary.zone_count === 0)}
              onClick={() => applyMut.mutate()}
            >
              {applyMut.isPending ? (
                <RefreshCw className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
              )}
              {isTr ? "3D Simülasyona Birebir Uygula" : "Apply 1-to-1 to 3D Simulation"}
            </Button>
          </div>
        )}

        {blueprintUrl && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="w-full text-[11px]"
            onClick={() => onSetBlueprintUrl(null)}
          >
            <Layers className="mr-1.5 h-3.5 w-3.5" />
            {isTr ? "3D Zemin Altlığını Gizle" : "Hide 3D Floor Blueprint"}
          </Button>
        )}

        {statusMsg && <p className="rounded-md bg-emerald-50 p-2 text-[11px] text-emerald-800">{statusMsg}</p>}
        {errorMsg && <p className="rounded-md bg-red-50 p-2 text-[11px] text-red-700">{errorMsg}</p>}
      </div>
    </div>
  );
}
