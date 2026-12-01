"use client";

import React, { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Building2, Layers, CheckCircle2, ArrowRight, Loader2, AlertTriangle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { api, ApiError } from "@/lib/api";
import { SECTOR_LIST, type SectorId } from "@/lib/sector-templates";
import { useLocaleStore } from "@/lib/i18n";

interface OnboardingWizardProps {
  onComplete: (warehouseId: string, sectorId: SectorId) => void;
}

const SECTOR_TR: Record<SectorId, { name: string; description: string }> = {
  warehousing: {
    name: "Lojistik & Depolama",
    description: "Yüksek raf sistemleri, paletler, forkliftler, AMR robotlar, mal kabul ve sevkiyat rampaları.",
  },
  manufacturing: {
    name: "Üretim & Fabrika",
    description: "Üretim hatları, CNC istasyonları, yarı mamul tamponları, arıza ve OEE takibi.",
  },
  ecommerce: {
    name: "E-Ticaret Fulfillment",
    description: "Hızlı sipariş toplama, ayırma konveyörleri, paketleme tezgahları ve iade yönetimi.",
  },
  retail: {
    name: "Perakende & Süpermarket",
    description: "Satış reyonları, teşhir gondolları, arka depo stoğu ve otomatik ikmal.",
  },
  automotive: {
    name: "Otomotiv & Servis Merkezleri",
    description: "Servis peronları, hidrolik liftler, arıza tespit üniteleri ve yedek parça yönetimi.",
  },
  cold_storage: {
    name: "Soğuk Hava & İlaç Depolama",
    description: "Sıcaklık kontrollü odalar (-25°C ile +8°C), nem telemetrisi ve FEFO parti takibi.",
  },
  wholesale: {
    name: "Toptan & Dağıtım",
    description: "Toplu palet depolama, çapraz sevkiyat (cross-docking) ve bölgesel dağıtım merkezi.",
  },
  construction: {
    name: "İnşaat & Tesis Yönetimi",
    description: "Malzeme sahaları, ağır ekipman parkları, takım odaları ve güvenlik çevreleri.",
  },
};

export function OnboardingWizard({ onComplete }: OnboardingWizardProps) {
  const qc = useQueryClient();
  const locale = useLocaleStore((s) => s.locale);
  const isTr = locale === "tr";

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [sectorId, setSectorId] = useState<SectorId>("warehousing");
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    name: "Istanbul Central Hub",
    code: "WH-IST-01",
    country: "TR",
    length_m: "60",
    width_m: "40",
    height_m: "12",
    aisle_count: "3",
    racks_per_aisle_side: "4",
    shelf_count: "4",
  });

  const createFacility = useMutation({
    mutationFn: () =>
      api.post<{ id: string }>("/warehouses", {
        name: form.name.trim(),
        code: form.code.trim().toUpperCase(),
        country: form.country.trim().toUpperCase() || "TR",
        length_m: Number(form.length_m) || 60,
        width_m: Number(form.width_m) || 40,
        height_m: Number(form.height_m) || 12,
        auto_generate_layout: true,
        aisle_count: Number(form.aisle_count) || 3,
        racks_per_aisle_side: Number(form.racks_per_aisle_side) || 4,
        shelf_count: Number(form.shelf_count) || 4,
      }),
    onSuccess: (created) => {
      setError("");
      qc.invalidateQueries({ queryKey: ["warehouses"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      onComplete(created.id, sectorId);
    },
    onError: (e) => {
      setError(e instanceof ApiError ? e.message : isTr ? "Tesis oluşturulamadı" : "Failed to create facility");
    },
  });

  return (
    <div className="flex h-full w-full items-start justify-center overflow-y-auto bg-[#f8fafc] px-4 py-6 sm:p-8">
      <Card className="my-auto w-full max-w-2xl border-zinc-200 bg-white shadow-lg">
        <CardHeader className="border-b border-zinc-100 pb-4">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-2.5 py-0.5 text-[11px] font-semibold text-blue-700">
              <Building2 className="h-3.5 w-3.5" />
              {isTr ? `Adım ${step} / 3 · İlk Tesis Kurulumu` : `Step ${step} of 3 · Facility Setup`}
            </span>
            <div className="flex gap-1.5">
              {[1, 2, 3].map((n) => (
                <span
                  key={n}
                  className={`h-1.5 w-8 rounded-full ${n <= step ? "bg-zinc-950" : "bg-zinc-200"}`}
                />
              ))}
            </div>
          </div>
          <CardTitle className="mt-3 text-xl text-zinc-950">
            {step === 1 && (isTr ? "Sektör Şablonunuzu Seçin" : "Select Your Industry Template")}
            {step === 2 && (isTr ? "İlk Tesisinizin Ölçülerini Girin" : "Configure Your First Facility")}
            {step === 3 && (isTr ? "3D Raf & Lokasyon Düzenini Oluşturun" : "Generate Persistent Spatial Layout")}
          </CardTitle>
          <CardDescription>
            {isTr
              ? "BayTwin boş bir dekoratif sahne göstermez. Gerçek veritabanı varlıklarıyla ilk dijital ikizinizi 1 dakikada oluşturun."
              : "BayTwin never renders an empty decorative scene. Create your first persisted facility, zones, racks, and bins in under a minute."}
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-6">
          {error && (
            <div className="mb-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="space-y-5">
              <div className="grid gap-2.5 sm:grid-cols-2">
                {SECTOR_LIST.map((s) => {
                  const label = isTr ? SECTOR_TR[s.id]?.name ?? s.name : s.name;
                  const desc = isTr ? SECTOR_TR[s.id]?.description ?? s.description : s.description;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSectorId(s.id)}
                      className={`rounded-lg border p-3.5 text-left transition ${
                        sectorId === s.id
                          ? "border-zinc-950 bg-zinc-950 text-white"
                          : "border-zinc-200 bg-zinc-50 text-zinc-900 hover:border-zinc-400"
                      }`}
                    >
                      <p className="text-sm font-semibold">{label}</p>
                      <p className={`mt-1 text-xs ${sectorId === s.id ? "text-zinc-300" : "text-zinc-500"}`}>
                        {desc}
                      </p>
                    </button>
                  );
                })}
              </div>
              <div className="flex justify-end">
                <Button onClick={() => setStep(2)}>
                  {isTr ? "Devam Et" : "Continue"}
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <p className="mb-2 text-xs font-semibold text-zinc-700">
                  {isTr ? "1 Tıkla Depo Ölçeği Seçin (isteğe bağlı özelleştirebilirsiniz)" : "1-Click Warehouse Size Preset (customizable below)"}
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {[
                    { id: "small", tr: "Küçük Depo", en: "Small Shop", area: "~100 m²", length_m: "12", width_m: "8", height_m: "4", aisle_count: "1", racks_per_aisle_side: "3", shelf_count: "3" },
                    { id: "medium", tr: "Orta KOBİ", en: "Medium SMB", area: "~500 m²", length_m: "25", width_m: "20", height_m: "6", aisle_count: "3", racks_per_aisle_side: "4", shelf_count: "4" },
                    { id: "large", tr: "Büyük Merkez", en: "Large Hub", area: "~2.400 m²", length_m: "60", width_m: "40", height_m: "12", aisle_count: "5", racks_per_aisle_side: "6", shelf_count: "5" },
                    { id: "mega", tr: "Mega 3PL", en: "Mega 3PL", area: "~10.000 m²", length_m: "120", width_m: "80", height_m: "14", aisle_count: "8", racks_per_aisle_side: "8", shelf_count: "6" },
                  ].map((p) => {
                    const active = form.length_m === p.length_m && form.width_m === p.width_m;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() =>
                          setForm({
                            ...form,
                            length_m: p.length_m,
                            width_m: p.width_m,
                            height_m: p.height_m,
                            aisle_count: p.aisle_count,
                            racks_per_aisle_side: p.racks_per_aisle_side,
                            shelf_count: p.shelf_count,
                          })
                        }
                        className={`rounded-lg border p-2.5 text-left transition ${
                          active ? "border-zinc-950 bg-zinc-950 text-white" : "border-zinc-200 bg-zinc-50 text-zinc-900 hover:border-zinc-400"
                        }`}
                      >
                        <p className="text-xs font-bold">{isTr ? p.tr : p.en}</p>
                        <p className={`text-[10px] ${active ? "text-zinc-300" : "text-zinc-500"}`}>{p.area}</p>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="text-xs font-medium text-zinc-600">{isTr ? "Tesis Adı" : "Facility Name"}</label>
                  <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-600">{isTr ? "Tesis Kodu" : "Facility Code"}</label>
                  <Input value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} required />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="text-xs font-medium text-zinc-600">{isTr ? "Uzunluk (m)" : "Length (m)"}</label>
                  <Input type="number" min={5} max={500} value={form.length_m} onChange={(e) => setForm({ ...form, length_m: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-600">{isTr ? "Genişlik (m)" : "Width (m)"}</label>
                  <Input type="number" min={5} max={500} value={form.width_m} onChange={(e) => setForm({ ...form, width_m: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-600">{isTr ? "Yükseklik (m)" : "Height (m)"}</label>
                  <Input type="number" min={2.5} max={50} step="0.5" value={form.height_m} onChange={(e) => setForm({ ...form, height_m: e.target.value })} />
                </div>
              </div>
              <div className="flex justify-between pt-2">
                <Button variant="outline" onClick={() => setStep(1)}>{isTr ? "Geri" : "Back"}</Button>
                <Button onClick={() => setStep(3)}>
                  {isTr ? "Yerleşim Ayarlarına Geç" : "Configure Layout"}
                  <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-3">
                <div>
                  <label className="text-xs font-medium text-zinc-600">{isTr ? "Koridor Sayısı" : "Aisles"}</label>
                  <Input type="number" min={1} max={12} value={form.aisle_count} onChange={(e) => setForm({ ...form, aisle_count: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-600">{isTr ? "Koridor Başına Raf" : "Racks / Side"}</label>
                  <Input type="number" min={1} max={12} value={form.racks_per_aisle_side} onChange={(e) => setForm({ ...form, racks_per_aisle_side: e.target.value })} />
                </div>
                <div>
                  <label className="text-xs font-medium text-zinc-600">{isTr ? "Raf Katı" : "Shelf Levels"}</label>
                  <Input type="number" min={1} max={8} value={form.shelf_count} onChange={(e) => setForm({ ...form, shelf_count: e.target.value })} />
                </div>
              </div>

              <div className="rounded-lg border border-zinc-200 bg-zinc-50 p-4 text-xs text-zinc-600">
                <p className="flex items-center gap-2 font-semibold text-zinc-900">
                  <Layers className="h-4 w-4 text-blue-600" />
                  {isTr ? "Oluşturulacak Kalıcı Veritabanı Varlıkları:" : "Persisted Entities to Generate:"}
                </p>
                <p className="mt-1">
                  {isTr ? (
                    <>
                      1 Tesis ({form.length_m}m × {form.width_m}m × {form.height_m}m) ·{" "}
                      {Number(form.aisle_count) * Number(form.racks_per_aisle_side) * 2} Raf ·{" "}
                      {Number(form.aisle_count) * Number(form.racks_per_aisle_side) * 2 * Number(form.shelf_count) * 2} Adreslenebilir Raf Gözü
                    </>
                  ) : (
                    <>
                      1 Facility ({form.length_m}m × {form.width_m}m × {form.height_m}m) ·{" "}
                      {Number(form.aisle_count) * Number(form.racks_per_aisle_side) * 2} Racks ·{" "}
                      {Number(form.aisle_count) * Number(form.racks_per_aisle_side) * 2 * Number(form.shelf_count) * 2} Addressable Bins
                    </>
                  )}
                </p>
              </div>

              <div className="flex justify-between pt-2">
                <Button variant="outline" onClick={() => setStep(2)}>{isTr ? "Geri" : "Back"}</Button>
                <Button onClick={() => createFacility.mutate()} disabled={createFacility.isPending}>
                  {createFacility.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-2 h-4 w-4" />}
                  {createFacility.isPending
                    ? isTr ? "Tesis Oluşturuluyor..." : "Creating Facility..."
                    : isTr ? "Tesisi Oluştur ve 3D İkizi Aç" : "Create Facility & Open 3D Twin"}
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
