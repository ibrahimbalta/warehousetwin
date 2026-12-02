"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Box,
  Brain,
  Calculator,
  Check,
  ChevronDown,
  Cpu,
  FlaskConical,
  Globe,
  Layers,
  Loader2,
  Play,
  ScanLine,
  ShieldCheck,
  Sparkles,
  Upload,
} from "lucide-react";
import { BayTwinLogo } from "@/components/brand/baytwin-logo";
import { api } from "@/lib/api";
import { useAuthStore, type User, type Organization } from "@/lib/auth-store";
import { useLocaleStore, type Locale } from "@/lib/i18n";
import { LANDING_COPY } from "@/lib/landing-i18n";

interface AuthResponse {
  access_token: string;
  refresh_token: string;
  user: User;
  organizations: Organization[];
  active_organization_id: string | null;
}

interface PreviewBay {
  code: string;
  zone: string;
  sku: string;
  item: string;
  occupancy: number;
  units: number;
  temp: string;
  abc: "A" | "B" | "C";
}

const PREVIEW_BAYS: PreviewBay[] = [
  { code: "A-01", zone: "Golden Zone", sku: "BT-4091", item: "Servo Actuator 24V", occupancy: 84, units: 420, temp: "19.4°C", abc: "A" },
  { code: "A-02", zone: "Golden Zone", sku: "BT-4118", item: "Optical Lidar Unit", occupancy: 96, units: 192, temp: "19.6°C", abc: "A" },
  { code: "A-03", zone: "Golden Zone", sku: "BT-4205", item: "Industrial PLC Module", occupancy: 61, units: 305, temp: "19.2°C", abc: "A" },
  { code: "A-04", zone: "Fast-Pick", sku: "BT-4330", item: "Thermal Printhead", occupancy: 45, units: 180, temp: "19.3°C", abc: "B" },
  { code: "B-01", zone: "Cold Chain", sku: "CC-1022", item: "Biologics Kit (FEFO)", occupancy: 78, units: 640, temp: "3.8°C", abc: "A" },
  { code: "B-02", zone: "Cold Chain", sku: "CC-1088", item: "Diagnostic Reagents", occupancy: 92, units: 460, temp: "4.1°C", abc: "B" },
  { code: "B-03", zone: "Bulk Rack", sku: "BK-8810", item: "Aluminum Extrusions", occupancy: 72, units: 1240, temp: "18.8°C", abc: "B" },
  { code: "B-04", zone: "Bulk Rack", sku: "BK-8845", item: "Palletized Packaging", occupancy: 34, units: 510, temp: "18.9°C", abc: "C" },
  { code: "C-01", zone: "Staging", sku: "ST-2019", item: "Outbound Wave #48", occupancy: 88, units: 264, temp: "20.1°C", abc: "A" },
  { code: "C-02", zone: "Staging", sku: "ST-2041", item: "Express Freight EU", occupancy: 54, units: 162, temp: "20.0°C", abc: "B" },
  { code: "C-03", zone: "Dock West", sku: "DK-0901", item: "Inbound PO-8821", occupancy: 67, units: 335, temp: "19.7°C", abc: "B" },
  { code: "C-04", zone: "Dock West", sku: "DK-0904", item: "Cross-Dock Transfer", occupancy: 22, units: 116, temp: "19.5°C", abc: "C" },
];

const LOCALES: { code: Locale; label: string }[] = [
  { code: "en", label: "EN" },
  { code: "tr", label: "TR" },
  { code: "de", label: "DE" },
  { code: "es", label: "ES" },
  { code: "fr", label: "FR" },
];

const PRICING_TIERS_TR = [
  {
    name: "Başlangıç (Esnaf & KOBİ)",
    monthly: 1990,
    annual: 1590,
    limits: "1 depo · 3 kullanıcı · Sınırsız ürün · İlk 1 ay ücretsiz",
    features: [
      "BoxHero sadeliğinde Stok Giriş / Çıkış / Geçmiş",
      "Mevcut cep telefonunuzla barkod okutma & etiket basma",
      "Temiz 3D Depo Haritası & boş/dolu raf takibi",
      "Kritik stok uyarıları & 1 saatte ücretsiz kurulum desteği",
    ],
    highlighted: false,
  },
  {
    name: "Büyüme (Toptancı & E-Ticaret)",
    monthly: 3990,
    annual: 3190,
    limits: "3 depo · 10 kullanıcı · ERP & Pazaryeri dahil",
    features: [
      "Gıda & İlaç için SKT Renk Haritası & FEFO Sevkiyat Kilidi",
      "Oto Yedek Parça OEM/Muadil arama & E-Ticaret Dalga Toplama",
      "Logo, Mikro, Odoo, Trendyol & Shopify otomatik eşitleme",
      "Sabah WhatsApp Patron Özeti + PDF / Excel Depo Analiz Raporu",
    ],
    highlighted: true,
  },
  {
    name: "Kurumsal & 3PL",
    monthly: 7990,
    annual: 6390,
    limits: "Sınırsız depo · Sınırsız kullanıcı · Özel SLA",
    features: [
      "3PL Müşteri Bazlı Palet/Gün Hakediş Raporu",
      "Müşteriye 72 saatlik salt okunur 3D depo izleme linki",
      "GİB e-İrsaliye hızlı mal kabul & özel ERP entegrasyonu",
      "7/24 öncelikli canlı destek ve yerinde ekip eğitimi",
    ],
    highlighted: false,
  },
];

const TR_FOUR_SECTORS = [
  {
    tag: "A · OTO YEDEK PARÇA & HIRDAVAT",
    title: "Usta Değişse Bile Parça 5 Saniyede Bulunur",
    pain: "Binlerce küçük parça, OEM kod karmaşası ve 'rafta var gözüküyor ama bulunamıyor' krizi.",
    bullets: ["OEM / muadil kodla ara → 3D'de raf anında yansın", "Kritik parça bitmeden tek tıkla satın alma uyarısı", "Mevcut telefonla barkod okutup anında çıkış"],
  },
  {
    tag: "B · GIDA, İLAÇ & SOĞUK ZİNCİR",
    title: "SKT Kaçırmaya ve Çöpe Giden Paletlere Son",
    pain: "Tarihi geçen tek bir palet ürün, yazılımın 2 yıllık maliyetini 1 günde zarar yazdırır.",
    bullets: ["3D haritada SKT'si yaklaşan raflar kırmızı/turuncu yanar", "Otomatik FEFO kilidi: eski parti dururken yenisini çıkartmaz", "Parti/lot izlenebilirliği ve soğuk oda alarmı"],
  },
  {
    tag: "C · E-TİCARET & TEKSTİL",
    title: "Stoksuz Satış ve Geç Kargo Cezasını Bitirin",
    pain: "Trendyol ve Hepsiburada sipariş yoğunluğunda yanlış ürün toplama ve iade karmaşası.",
    bullets: ["Trendyol, Shopify & WooCommerce anlık stok eşitleme", "Toplu Dalga Toplama (Wave Picking) ile en kısa yürüyüş rotası", "Tek ekranda iade (RMA) ve beden/varyant takibi"],
  },
  {
    tag: "D · GENEL KOBİ & ESNAF (BOXHERO TR)",
    title: "Excel'den 10 Dakikada Bulut Stoka Geçin",
    pain: "Karmaşık ERP'lere servet ödemek istemeyen, ilk gün kullanabileceği sadelik arayan işletmeler.",
    bullets: ["Sadece 6 net menü: Ürünler, Giriş, Çıkış, Geçmiş, Rapor, 3D", "Tek ekranda barkod/raf etiketi bas ve stok say", "Her sabah patronun cebine WhatsApp günlük depo özeti"],
  },
];

const PRICING_TIERS = [
  {
    name: "Starter",
    monthly: 149,
    annual: 119,
    limits: "1 facility · 10 users · 1,000 AI queries/mo",
    features: ["Interactive 3D Facility Twin", "Plan→3D Floorplan Importer", "RF Barcode Scanner & ZPL", "Cycle Counts & FEFO Batches"],
    highlighted: false,
  },
  {
    name: "Pro",
    monthly: 399,
    annual: 319,
    limits: "5 facilities · 35 users · 10,000 AI queries/mo",
    features: ["Pro Dynamic AI Slotting & Affinity", "OR-Tools Routing & What-If Sim", "SAP / Odoo / Dynamics / HMAC Hub", "Work Orders, OEE & RMA/QC"],
    highlighted: true,
  },
  {
    name: "Enterprise",
    monthly: 990,
    annual: 790,
    limits: "Unlimited facilities · Unlimited users · Dedicated SLA",
    features: ["Dedicated PostgreSQL + PITR", "SSO / TOTP 2FA Enforcement", "Custom ERP & IoT Telemetry", "24/7 Priority Solutions Architect"],
    highlighted: false,
  },
];

export default function LandingPage() {
  const router = useRouter();
  const { user, hydrate, setAuth } = useAuthStore();
  const { locale, setLocale } = useLocaleStore();
  const copy = LANDING_COPY[locale] ?? LANDING_COPY.en;

  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState("");
  const [consoleMode, setConsoleMode] = useState<"twin" | "plan" | "ai">("twin");
  const [layerMode, setLayerMode] = useState<"cap" | "heat" | "slot">("cap");
  const [selectedBay, setSelectedBay] = useState<PreviewBay>(PREVIEW_BAYS[0]);
  const [dailyOrders, setDailyOrders] = useState(120);
  const [staffCount, setStaffCount] = useState(14);
  const [annualBilling, setAnnualBilling] = useState(true);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const handleLaunchDemo = async () => {
    setDemoLoading(true);
    setDemoError("");
    try {
      const seeded = await api.post<{ email: string; password: string }>("/demo/seed");
      const auth = await api.post<AuthResponse>("/auth/login", {
        email: seeded.email,
        password: seeded.password,
      });
      setAuth(auth);
      router.push("/digital-twin");
    } catch {
      setDemoError("Demo backend is waking up — please click once more in 3 seconds.");
    } finally {
      setDemoLoading(false);
    }
  };

  // Transparent ROI calculations
  const annualHoursSaved = Math.round(staffCount * 260 * 6.5 * 0.18);
  const annualSavingsUsd = Math.round(annualHoursSaved * 28);
  const annualKmSaved = Math.round((dailyOrders * 68 * 0.18 * 260) / 1000);
  const paybackMonths = Math.max(1, Math.round((319 * 12) / Math.max(1, annualSavingsUsd / 12) * 10) / 10);

  const bayColor = (b: PreviewBay) => {
    if (layerMode === "heat") {
      return b.occupancy >= 85
        ? "border-rose-500/70 bg-rose-500/20 text-rose-100"
        : b.occupancy >= 60
          ? "border-amber-400/70 bg-amber-500/20 text-amber-100"
          : "border-emerald-400/60 bg-emerald-500/15 text-emerald-100";
    }
    if (layerMode === "slot") {
      return b.abc === "A"
        ? "border-blue-400/80 bg-blue-500/25 text-blue-100"
        : b.abc === "B"
          ? "border-cyan-400/60 bg-cyan-500/15 text-cyan-100"
          : "border-slate-600 bg-slate-800/70 text-slate-300";
    }
    return b.occupancy >= 85
      ? "border-amber-400/70 bg-amber-500/20 text-amber-100"
      : "border-slate-700 bg-slate-800/80 text-slate-200 hover:border-blue-400";
  };

  return (
    <div className="min-h-screen bg-[#fcfcfd] text-zinc-950 antialiased selection:bg-blue-600 selection:text-white">
      {/* ARCHITECTURAL TOP NAVBAR */}
      <header className="sticky top-0 z-50 border-b border-zinc-200/80 bg-white/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link href="/" className="flex items-center">
            <BayTwinLogo theme="light" size="md" />
          </Link>

          <nav className="hidden items-center gap-7 text-[13px] font-medium text-zinc-600 md:flex">
            <a href="#plan3d" className="transition hover:text-zinc-950">{copy.nav.plan3d}</a>
            <a href="#platform" className="transition hover:text-zinc-950">{copy.nav.platform}</a>
            <a href="#compare" className="transition hover:text-zinc-950">{copy.nav.comparison}</a>
            <a href="#roi" className="transition hover:text-zinc-950">{copy.nav.roi}</a>
            <a href="#pricing" className="transition hover:text-zinc-950">{copy.nav.pricing}</a>
          </nav>

          <div className="flex items-center gap-2.5">
            {/* 5-Language Dropdown matching Dashboard Topbar */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setLangMenuOpen((v) => !v)}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-800 shadow-sm transition hover:border-zinc-300 hover:bg-zinc-50"
                aria-label="Select language"
              >
                <Globe className="h-3.5 w-3.5 text-zinc-500" />
                <span>{locale.toUpperCase()}</span>
                <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
              </button>
              {langMenuOpen && (
                <div className="absolute right-0 mt-1.5 w-28 overflow-hidden rounded-xl border border-zinc-200 bg-white p-1 shadow-xl">
                  {LOCALES.map((item) => (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => {
                        setLocale(item.code);
                        setLangMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                        locale === item.code
                          ? "bg-zinc-100 font-semibold text-zinc-950"
                          : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-950"
                      }`}
                    >
                      <span>{item.label}</span>
                      {locale === item.code && <Check className="h-3.5 w-3.5 text-blue-600" />}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {user ? (
              <Link
                href="/digital-twin"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white transition hover:bg-zinc-800"
              >
                {copy.nav.openWorkspace}
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden h-9 items-center rounded-lg px-3 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-100 sm:inline-flex"
                >
                  {copy.nav.signIn}
                </Link>
                <Link
                  href="/register"
                  className="inline-flex h-9 items-center rounded-lg bg-zinc-950 px-4 text-xs font-semibold text-white shadow-sm transition hover:bg-zinc-800"
                >
                  {copy.nav.startTrial}
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* SPLIT-SCREEN ARCHITECTURAL HERO */}
      <section
        className="relative overflow-hidden border-b border-zinc-200/80"
        style={{
          backgroundImage:
            "radial-gradient(circle at 80% 20%, rgba(37,99,235,0.08), transparent 45%), linear-gradient(to right, rgba(15,23,42,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(15,23,42,0.03) 1px, transparent 1px)",
          backgroundSize: "100% 100%, 40px 40px, 40px 40px",
        }}
      >
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-14 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:px-8 lg:py-20">
          {/* LEFT: EDITORIAL COPY & BENCHMARK PROOF */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="lg:col-span-6"
          >
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50/80 px-3 py-1 text-[11px] font-semibold tracking-wide text-blue-800">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
              {copy.hero.badge}
            </div>

            <h1 className="mt-5 text-4xl font-bold leading-[1.06] tracking-tight text-zinc-950 sm:text-5xl lg:text-[54px]">
              {copy.hero.titleLine1}{" "}
              <span className="bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent">
                {copy.hero.titleLine2}
              </span>
            </h1>

            <p className="mt-5 max-w-xl text-base leading-relaxed text-zinc-600 sm:text-[17px]">
              {copy.hero.subtitle}
            </p>

            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleLaunchDemo}
                disabled={demoLoading}
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-zinc-950 px-6 text-sm font-semibold text-white shadow-lg shadow-zinc-950/15 transition hover:bg-blue-600 disabled:opacity-70"
              >
                {demoLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4 fill-current" />}
                {demoLoading ? copy.hero.launching : copy.hero.launchDemo}
              </button>
              <a
                href="#roi"
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-zinc-300 bg-white px-5 text-sm font-semibold text-zinc-800 shadow-sm transition hover:border-zinc-400 hover:bg-zinc-50"
              >
                <Calculator className="h-4 w-4 text-blue-600" />
                {copy.hero.calcRoi}
              </a>
            </div>

            {demoError && <p className="mt-3 text-xs font-medium text-amber-700">{demoError}</p>}

            {/* VERIFIED ENGINEERING PROOF STRIP */}
            <div className="mt-9 grid grid-cols-3 gap-4 border-t border-zinc-200 pt-6">
              <div>
                <p className="font-mono text-xl font-bold text-zinc-950 sm:text-2xl">{copy.hero.proof1Val}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-zinc-500">{copy.hero.proof1Label}</p>
              </div>
              <div>
                <p className="font-mono text-xl font-bold text-emerald-600 sm:text-2xl">{copy.hero.proof2Val}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-zinc-500">{copy.hero.proof2Label}</p>
              </div>
              <div>
                <p className="font-mono text-xl font-bold text-blue-600 sm:text-2xl">{copy.hero.proof3Val}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-zinc-500">{copy.hero.proof3Label}</p>
              </div>
            </div>
          </motion.div>

          {/* RIGHT: INTERACTIVE ARCHITECTURAL SPATIAL CONSOLE */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.08 }}
            className="lg:col-span-6"
          >
            <div className="overflow-hidden rounded-2xl border border-slate-800 bg-[#0b1120] text-slate-100 shadow-2xl shadow-slate-900/20">
              {/* Console Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/90 px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="flex gap-1.5">
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-500/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/80" />
                  </span>
                  <span className="ml-2 font-mono text-[10px] font-semibold tracking-wider text-slate-400">
                    {copy.hero.consoleTitle}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
                  {copy.hero.consoleLive}
                </span>
              </div>

              {/* Interactive Console Mode Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 px-4 py-2.5">
                <div className="flex gap-1 rounded-lg bg-slate-900 p-1">
                  {(
                    [
                      ["twin", copy.hero.modeTwin, Box],
                      ["plan", copy.hero.modePlan, ScanLine],
                      ["ai", copy.hero.modeAi, Brain],
                    ] as const
                  ).map(([id, label, Icon]) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setConsoleMode(id)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                        consoleMode === id
                          ? "bg-blue-600 text-white shadow"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      {label}
                    </button>
                  ))}
                </div>

                {consoleMode === "twin" && (
                  <div className="flex gap-1 text-[10px]">
                    {(
                      [
                        ["cap", copy.hero.layerCap],
                        ["heat", copy.hero.layerHeat],
                        ["slot", copy.hero.layerSlot],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setLayerMode(id)}
                        className={`rounded px-2 py-1 font-medium transition ${
                          layerMode === id ? "bg-slate-700 text-white" : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Console Body */}
              <div className="p-4">
                {consoleMode === "twin" && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-4 gap-2">
                      {PREVIEW_BAYS.map((b) => {
                        const isSel = selectedBay.code === b.code;
                        return (
                          <button
                            key={b.code}
                            type="button"
                            onClick={() => setSelectedBay(b)}
                            className={`group relative rounded-lg border p-2.5 text-left transition ${bayColor(b)} ${
                              isSel ? "ring-2 ring-blue-400 ring-offset-1 ring-offset-slate-950" : ""
                            }`}
                          >
                            <div className="flex items-center justify-between font-mono text-[10px]">
                              <span className="font-bold">{b.code}</span>
                              <span className="opacity-80">{b.occupancy}%</span>
                            </div>
                            {/* Mini steel rack shelf tiers visualization */}
                            <div className="mt-1.5 space-y-1">
                              <div className="h-1 w-full overflow-hidden rounded-full bg-slate-950/60">
                                <div
                                  className="h-full rounded-full bg-orange-400"
                                  style={{ width: `${b.occupancy}%` }}
                                />
                              </div>
                              <div className="flex justify-between font-mono text-[9px] text-slate-400">
                                <span>{b.sku}</span>
                                <span>{b.abc}</span>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* Live Inspector Bar */}
                    <div className="rounded-xl border border-slate-800 bg-slate-900/90 p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-mono text-[10px] uppercase tracking-wider text-blue-400">
                            {copy.hero.selectedBay} · {selectedBay.zone}
                          </p>
                          <p className="mt-0.5 text-sm font-bold text-white">
                            {selectedBay.code} / {selectedBay.sku} — {selectedBay.item}
                          </p>
                        </div>
                        <span className="rounded-md bg-blue-500/20 px-2 py-1 font-mono text-[11px] font-semibold text-blue-300">
                          ABC: {selectedBay.abc}
                        </span>
                      </div>
                      <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                        <div className="rounded-lg bg-slate-950/70 p-2">
                          <span className="text-[10px] text-slate-400">{copy.hero.onHand}</span>
                          <p className="font-mono font-bold text-white">{selectedBay.units} u</p>
                        </div>
                        <div className="rounded-lg bg-slate-950/70 p-2">
                          <span className="text-[10px] text-slate-400">{copy.hero.occupancy}</span>
                          <p className="font-mono font-bold text-emerald-400">{selectedBay.occupancy}%</p>
                        </div>
                        <div className="rounded-lg bg-slate-950/70 p-2">
                          <span className="text-[10px] text-slate-400">{copy.hero.temp}</span>
                          <p className="font-mono font-bold text-cyan-300">{selectedBay.temp}</p>
                        </div>
                      </div>
                      <p className="mt-2.5 text-[10px] text-slate-500">{copy.hero.clickHint}</p>
                    </div>
                  </div>
                )}

                {consoleMode === "plan" && (
                  <div className="space-y-3">
                    <div className="relative overflow-hidden rounded-xl border border-slate-800 bg-slate-950 p-4">
                      <svg viewBox="0 0 360 170" className="h-44 w-full">
                        {/* Blueprint Grid */}
                        <defs>
                          <pattern id="bpGrid" width="20" height="20" patternUnits="userSpaceOnUse">
                            <path d="M 20 0 L 0 0 0 20" fill="none" stroke="#1e293b" strokeWidth="0.8" />
                          </pattern>
                        </defs>
                        <rect width="360" height="170" fill="url(#bpGrid)" />
                        {/* Detected Storage Zone */}
                        <rect x="16" y="14" width="248" height="114" fill="#2563eb" fillOpacity="0.14" stroke="#3b82f6" strokeWidth="1.2" strokeDasharray="4 3" rx="4" />
                        {/* Detected Horizontal Rack Rows */}
                        {[24, 52, 80, 108].map((ry) => (
                          <g key={ry}>
                            <rect x="26" y={ry} width="104" height="14" fill="#ea580c" fillOpacity="0.78" stroke="#fed7aa" strokeWidth="0.7" rx="2" />
                            <rect x="148" y={ry} width="104" height="14" fill="#ea580c" fillOpacity="0.78" stroke="#fed7aa" strokeWidth="0.7" rx="2" />
                          </g>
                        ))}
                        {/* Vertical East Fast-Pick Racks */}
                        <rect x="282" y="20" width="20" height="96" fill="#ea580c" fillOpacity="0.82" stroke="#fed7aa" strokeWidth="0.7" rx="2" />
                        <rect x="316" y="20" width="20" height="96" fill="#ea580c" fillOpacity="0.82" stroke="#fed7aa" strokeWidth="0.7" rx="2" />
                        {/* Workstations */}
                        {[60, 160, 260].map((wx) => (
                          <rect key={wx} x={wx} y="140" width="28" height="18" fill="#10b981" fillOpacity="0.75" stroke="#a7f3d0" strokeWidth="0.8" rx="3" />
                        ))}
                      </svg>
                    </div>
                    <div className="flex items-center justify-between rounded-lg border border-blue-500/30 bg-blue-500/10 px-3 py-2.5 text-xs text-blue-200">
                      <span className="flex items-center gap-2 font-mono text-[11px]">
                        <Upload className="h-3.5 w-3.5 text-blue-400" />
                        {copy.hero.planStep}
                      </span>
                    </div>
                  </div>
                )}

                {consoleMode === "ai" && (
                  <div className="space-y-3 py-1">
                    <div className="ml-auto max-w-[85%] rounded-xl bg-blue-600 px-3.5 py-2.5 text-xs font-medium text-white">
                      {copy.hero.aiQuestion}
                    </div>
                    <div className="rounded-xl border border-slate-800 bg-slate-900 p-3.5 text-xs leading-relaxed text-slate-200">
                      <div className="mb-2 flex items-center gap-2">
                        <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-300">
                          SQL-GROUNDED · ACTUAL
                        </span>
                        <span className="font-mono text-[10px] text-slate-400">optimize_slotting_proximity</span>
                      </div>
                      <p>{copy.hero.aiAnswer}</p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* PLAN -> 3D SIGNATURE FEATURE BAND */}
      <section id="plan3d" className="bg-slate-950 py-20 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-blue-400">{copy.plan3d.eyebrow}</p>
            <h2 className="mt-3 text-3xl font-bold tracking-tight sm:text-4xl">{copy.plan3d.title}</h2>
            <p className="mt-3 text-base text-slate-400">{copy.plan3d.subtitle}</p>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {[
              [Upload, copy.plan3d.s1Title, copy.plan3d.s1Desc],
              [ScanLine, copy.plan3d.s2Title, copy.plan3d.s2Desc],
              [Layers, copy.plan3d.s3Title, copy.plan3d.s3Desc],
            ].map(([Icon, title, desc], idx) => {
              const Comp = Icon as React.ComponentType<{ className?: string }>;
              return (
                <div key={idx} className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
                  <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600/20 text-blue-400">
                    <Comp className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-semibold text-white">{title as string}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-400">{desc as string}</p>
                </div>
              );
            })}
          </div>

          <div className="mt-8">
            <button
              type="button"
              onClick={handleLaunchDemo}
              className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-500"
            >
              <Sparkles className="h-4 w-4" />
              {copy.plan3d.cta}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </section>

      {/* 6-ENGINE ARCHITECTURAL BENTO GRID */}
      <section id="platform" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="max-w-2xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-blue-600">{copy.bento.eyebrow}</p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-zinc-950 sm:text-4xl">{copy.bento.title}</h2>
          <p className="mt-3 text-base text-zinc-600">{copy.bento.subtitle}</p>
        </div>

        <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {copy.bento.cards.map((c, idx) => (
            <div
              key={idx}
              className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm transition hover:border-blue-300 hover:shadow-md"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-blue-600">{c.tag}</span>
                  <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-700">
                    {c.metric}
                  </span>
                </div>
                <h3 className="mt-3 text-lg font-bold text-zinc-950">{c.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600">{c.desc}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* COMPETITIVE BENCHMARK TABLE */}
      <section id="compare" className="border-y border-zinc-200 bg-zinc-50/70 py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-blue-600">{copy.compare.eyebrow}</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-zinc-950">{copy.compare.title}</h2>
            <p className="mt-2 text-base text-zinc-600">{copy.compare.subtitle}</p>
          </div>

          <div className="mt-8 overflow-x-auto rounded-2xl border border-zinc-200 bg-white shadow-sm">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 bg-zinc-50 text-xs uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-5 py-4">{copy.compare.colFeature}</th>
                  <th className="px-5 py-4">{copy.compare.colSim}</th>
                  <th className="px-5 py-4">{copy.compare.colWms}</th>
                  <th className="bg-blue-50/70 px-5 py-4 font-bold text-blue-800">{copy.compare.colBaytwin}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200">
                {copy.compare.rows.map(([feat, sim, wms, bt], idx) => (
                  <tr key={idx} className="hover:bg-zinc-50/60">
                    <td className="px-5 py-3.5 font-medium text-zinc-900">{feat}</td>
                    <td className="px-5 py-3.5 text-zinc-500">{sim}</td>
                    <td className="px-5 py-3.5 text-zinc-500">{wms}</td>
                    <td className="bg-blue-50/40 px-5 py-3.5 font-semibold text-blue-900">
                      <span className="inline-flex items-center gap-1.5">
                        <Check className="h-4 w-4 text-emerald-600" />
                        {bt}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* INTERACTIVE ROI CALCULATOR */}
      <section id="roi" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="grid gap-10 rounded-3xl border border-zinc-200 bg-white p-8 shadow-sm lg:grid-cols-12 lg:p-12">
          <div className="space-y-6 lg:col-span-6">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-widest text-blue-600">{copy.roi.eyebrow}</p>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-zinc-950">{copy.roi.title}</h2>
              <p className="mt-2 text-sm text-zinc-600">{copy.roi.subtitle}</p>
            </div>

            <div className="space-y-4">
              <div>
                <div className="flex justify-between text-xs font-semibold text-zinc-700">
                  <span>{copy.roi.ordersLabel}</span>
                  <span className="font-mono text-blue-600">{dailyOrders}</span>
                </div>
                <input
                  type="range"
                  min={20}
                  max={1000}
                  step={10}
                  value={dailyOrders}
                  onChange={(e) => setDailyOrders(Number(e.target.value))}
                  className="mt-2 w-full accent-blue-600"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold text-zinc-700">
                  <span>{copy.roi.staffLabel}</span>
                  <span className="font-mono text-blue-600">{staffCount}</span>
                </div>
                <input
                  type="range"
                  min={3}
                  max={120}
                  step={1}
                  value={staffCount}
                  onChange={(e) => setStaffCount(Number(e.target.value))}
                  className="mt-2 w-full accent-blue-600"
                />
              </div>
            </div>

            <p className="text-[11px] text-zinc-500">{copy.roi.formulaNote}</p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:col-span-6">
            <div className="flex flex-col justify-between rounded-2xl bg-zinc-950 p-6 text-white sm:col-span-2">
              <span className="text-xs font-medium text-zinc-400">{copy.roi.annualSavings}</span>
              <p className="mt-2 font-mono text-4xl font-bold text-emerald-400">
                ${annualSavingsUsd.toLocaleString()}
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-5">
              <span className="text-xs font-medium text-zinc-500">{copy.roi.distanceSaved}</span>
              <p className="mt-2 font-mono text-2xl font-bold text-zinc-950">{annualKmSaved.toLocaleString()} km</p>
            </div>
            <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-5">
              <span className="text-xs font-medium text-zinc-500">{copy.roi.payback}</span>
              <p className="mt-2 font-mono text-2xl font-bold text-blue-600">
                {paybackMonths} {copy.roi.months}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ENTERPRISE SECURITY STRIP */}
      <section className="border-y border-zinc-200 bg-zinc-950 py-16 text-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="font-mono text-xs font-semibold uppercase tracking-widest text-emerald-400">{copy.security.eyebrow}</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{copy.security.title}</h2>
            </div>
            <ShieldCheck className="h-9 w-9 text-emerald-400" />
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {copy.security.items.map(([title, desc], idx) => (
              <div key={idx} className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
                <p className="font-mono text-xs font-bold text-white">{title}</p>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* TURKEY 4-SECTOR SOLUTION SHOWCASE (A + B + C + D) */}
      <section className="mx-auto max-w-7xl px-4 pt-20 sm:px-6 lg:px-8">
        <div className="max-w-3xl">
          <p className="font-mono text-xs font-semibold uppercase tracking-widest text-emerald-600">
            {locale === "tr" ? "TÜRKİYE'DE 4 ANA SEKTÖR İÇİN HAZIR" : "READY FOR 4 HIGH-IMPACT SECTORS"}
          </p>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-zinc-950">
            {locale === "tr"
              ? "İster 100 m² Esnaf Deposu, İster 10.000 m² Soğuk Hava veya E-Ticaret Merkezi"
              : "From 100 m² SMB Stockrooms to High-Velocity Fulfillment & Cold Chain"}
          </h2>
          <p className="mt-2 text-sm text-zinc-600">
            {locale === "tr"
              ? "Karmaşık kurulum yok. Sektörünüzü seçin, Excel listenizi yükleyin; 10 dakikada kendi deponuzu 3D haritada yönetmeye başlayın."
              : "Pick your industry, upload your spreadsheet, and start managing stock in 10 minutes."}
          </p>
        </div>

        <div className="mt-8 grid gap-5 md:grid-cols-2">
          {TR_FOUR_SECTORS.map((sec) => (
            <div key={sec.tag} className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm transition hover:border-blue-300">
              <div>
                <span className="inline-block rounded-full bg-blue-50 px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-blue-700">
                  {sec.tag}
                </span>
                <h3 className="mt-3 text-lg font-bold text-zinc-950">{sec.title}</h3>
                <p className="mt-1.5 text-xs text-zinc-500">{sec.pain}</p>
                <ul className="mt-4 space-y-2 text-xs text-zinc-700">
                  {sec.bullets.map((b) => (
                    <li key={b} className="flex items-start gap-2">
                      <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="mt-5 pt-3 border-t border-zinc-100">
                <Link href="/register" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700">
                  {locale === "tr" ? "Bu sektörle ücretsiz başla" : "Start free with this template"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* PRICING */}
      <section id="pricing" className="mx-auto max-w-7xl px-4 py-20 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="font-mono text-xs font-semibold uppercase tracking-widest text-blue-600">{copy.pricing.eyebrow}</p>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-zinc-950">{copy.pricing.title}</h2>
            <p className="mt-2 text-sm text-zinc-600">{copy.pricing.subtitle}</p>
          </div>
          <div className="inline-flex rounded-xl border border-zinc-200 bg-zinc-100 p-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setAnnualBilling(false)}
              className={`rounded-lg px-3 py-1.5 transition ${!annualBilling ? "bg-white text-zinc-950 shadow-sm" : "text-zinc-600"}`}
            >
              {copy.pricing.monthly}
            </button>
            <button
              type="button"
              onClick={() => setAnnualBilling(true)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${annualBilling ? "bg-white text-zinc-950 shadow-sm" : "text-zinc-600"}`}
            >
              {copy.pricing.annual}
              <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] text-emerald-800">{copy.pricing.saveBadge}</span>
            </button>
          </div>
        </div>

        <div className="mt-10 grid gap-6 lg:grid-cols-3">
          {(locale === "tr" ? PRICING_TIERS_TR : PRICING_TIERS).map((tier) => (
            <div
              key={tier.name}
              className={`flex flex-col justify-between rounded-2xl border p-7 ${
                tier.highlighted
                  ? "border-blue-600 bg-zinc-950 text-white shadow-xl shadow-blue-600/10"
                  : "border-zinc-200 bg-white text-zinc-950"
              }`}
            >
              <div>
                <div className="flex items-center justify-between">
                  <h3 className="text-lg font-bold">{tier.name}</h3>
                  {tier.highlighted && (
                    <span className="rounded-full bg-blue-600 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                      {copy.pricing.popular}
                    </span>
                  )}
                </div>
                <p className="mt-4 font-mono text-4xl font-bold">
                  {locale === "tr"
                    ? `${(annualBilling ? tier.annual : tier.monthly).toLocaleString("tr-TR")} ₺`
                    : `$${annualBilling ? tier.annual : tier.monthly}`}
                  <span className={`text-sm font-normal ${tier.highlighted ? "text-zinc-400" : "text-zinc-500"}`}>
                    {copy.pricing.perMonth}
                  </span>
                </p>
                <p className={`mt-2 text-xs ${tier.highlighted ? "text-zinc-400" : "text-zinc-500"}`}>{tier.limits}</p>
                <ul className="mt-6 space-y-2.5 text-sm">
                  {tier.features.map((f) => (
                    <li key={f} className="flex items-center gap-2">
                      <Check className={`h-4 w-4 shrink-0 ${tier.highlighted ? "text-blue-400" : "text-blue-600"}`} />
                      <span className={tier.highlighted ? "text-zinc-200" : "text-zinc-700"}>{f}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <Link
                href="/register"
                className={`mt-8 inline-flex h-11 w-full items-center justify-center rounded-xl text-sm font-semibold transition ${
                  tier.highlighted
                    ? "bg-blue-600 text-white hover:bg-blue-500"
                    : "border border-zinc-300 bg-white text-zinc-900 hover:bg-zinc-50"
                }`}
              >
                {tier.name === "Enterprise" ? copy.pricing.enterpriseCta : copy.pricing.cta}
              </Link>
            </div>
          ))}
        </div>
      </section>

      {/* ARCHITECTURAL FOOTER */}
      <footer className="border-t border-zinc-200 bg-white py-10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <BayTwinLogo theme="light" size="sm" />
            <span className="text-xs text-zinc-500">{copy.footer.tagline}</span>
          </div>
          <div className="flex items-center gap-4 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1"><Cpu className="h-3.5 w-3.5" /> FastAPI · PostgreSQL 16 · Three.js</span>
            <span>© {new Date().getFullYear()} BayTwin. {copy.footer.rights}</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
