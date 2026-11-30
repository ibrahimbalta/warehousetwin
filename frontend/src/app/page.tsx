"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import {
  ArrowRight,
  ArrowUpRight,
  Check,
  Loader2,
  Play,
  ShieldCheck,
  Box,
  Brain,
  FlaskConical,
  Calculator,
  Clock,
  DollarSign,
  TrendingDown,
  Globe,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BayTwinLogo } from "@/components/brand/baytwin-logo";
import { api } from "@/lib/api";
import { useAuthStore, type User, type Organization } from "@/lib/auth-store";
import { SECTOR_TEMPLATES } from "@/lib/sector-templates";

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
  status: "optimal" | "high" | "attention";
}

const PREVIEW_BAYS: PreviewBay[] = [
  { code: "A-01", zone: "Fast-Move", sku: "BT-4091", item: "Servo Actuator 24V", occupancy: 84, units: 420, temp: "19.4°C", status: "optimal" },
  { code: "A-02", zone: "Fast-Move", sku: "BT-4118", item: "Optical Lidar Unit", occupancy: 96, units: 192, temp: "19.6°C", status: "high" },
  { code: "A-03", zone: "Fast-Move", sku: "BT-4205", item: "Industrial PLC Module", occupancy: 61, units: 305, temp: "19.2°C", status: "optimal" },
  { code: "A-04", zone: "Fast-Move", sku: "BT-4330", item: "Thermal Printhead", occupancy: 45, units: 180, temp: "19.3°C", status: "optimal" },
  { code: "B-01", zone: "Cold Chain", sku: "CC-1022", item: "Biologics Kit (FEFO)", occupancy: 78, units: 640, temp: "3.8°C", status: "optimal" },
  { code: "B-02", zone: "Cold Chain", sku: "CC-1088", item: "Diagnostic Reagents", occupancy: 92, units: 460, temp: "7.4°C", status: "attention" },
  { code: "B-03", zone: "Bulk Rack", sku: "BK-8810", item: "Aluminum Extrusions", occupancy: 72, units: 1240, temp: "18.8°C", status: "optimal" },
  { code: "B-04", zone: "Bulk Rack", sku: "BK-8845", item: "Palletized Packaging", occupancy: 38, units: 510, temp: "18.9°C", status: "optimal" },
  { code: "C-01", zone: "Staging", sku: "ST-2019", item: "Outbound Wave #48", occupancy: 88, units: 264, temp: "20.1°C", status: "high" },
  { code: "C-02", zone: "Staging", sku: "ST-2041", item: "Express Freight EU", occupancy: 54, units: 162, temp: "20.0°C", status: "optimal" },
  { code: "C-03", zone: "Dock West", sku: "DK-0901", item: "Inbound PO-8821", occupancy: 67, units: 335, temp: "19.7°C", status: "optimal" },
  { code: "C-04", zone: "Dock West", sku: "DK-0904", item: "Cross-Dock Transfer", occupancy: 29, units: 116, temp: "19.5°C", status: "optimal" },
];

const PRICING = [
  {
    name: "Starter",
    monthly: 149,
    annual: 119,
    summaryEn: "Single facility, live 3D twin, and immutable WMS ledger.",
    summaryTr: "Tek tesis, canlı 3D ikiz ve değişmez stok defteri.",
    limits: "1 facility · 10 users · 1,000 AI queries/mo",
    features: ["Interactive 3D Facility Twin", "RF Barcode Scanner & ZPL Print", "Cycle Counts & FEFO Batches", "CSV / Excel Bulk Import"],
    highlighted: false,
  },
  {
    name: "Growth",
    monthly: 399,
    annual: 319,
    summaryEn: "Multi-site operations with OR-Tools routing and ERP sync.",
    summaryTr: "Çoklu tesis, OR-Tools rota optimizasyonu ve ERP bağlantısı.",
    limits: "5 facilities · 35 users · 5,000 AI queries/mo",
    features: ["Everything in Starter", "In-Transit Multi-Site Transfers", "OR-Tools Pick Route Optimization", "SAP, Odoo & REST Connectors"],
    highlighted: false,
  },
  {
    name: "Business",
    monthly: 899,
    annual: 719,
    summaryEn: "Full AI operations, realistic What-If simulation, and governance.",
    summaryTr: "Tam AI operasyon yönetimi, gerçekçi What-If simülasyon ve onay akışı.",
    limits: "15 facilities · 100 users · 20,000 AI queries/mo",
    features: ["Everything in Growth", "Multi-Seed What-If Simulation", "Demand Forecast & Anomaly Engine", "Unified Approval Queue & Audit Trail"],
    highlighted: true,
  },
  {
    name: "Enterprise",
    monthly: 1999,
    annual: 1599,
    summaryEn: "Dedicated cloud or VPC deployment with custom SLAs and SSO.",
    summaryTr: "Özel bulut / VPC kurulumu, kurumsal SSO ve özel SLA.",
    limits: "Unlimited facilities · Custom users · Dedicated SLA",
    features: ["Everything in Business", "SAML 2.0 / OIDC Enterprise SSO", "Dedicated PostGIS & MQTT Cluster", "24/7 Solutions Engineering"],
    highlighted: false,
  },
];

export default function HomePage() {
  const router = useRouter();
  const { user, hydrate, setAuth } = useAuthStore();
  const [hydrated, setHydrated] = useState(false);
  const [lang, setLang] = useState<"tr" | "en">("tr");
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState("");
  const [selectedBay, setSelectedBay] = useState<PreviewBay>(PREVIEW_BAYS[1]);
  const [studioMode, setStudioMode] = useState<"explore" | "operate" | "simulate">("explore");
  const [billingAnnual, setBillingAnnual] = useState(true);

  // Interactive ROI Calculator State
  const [operators, setOperators] = useState(25);
  const [dailyOrders, setDailyOrders] = useState(600);
  const [hourlyCost, setHourlyCost] = useState(22);

  // Conservative operational model: ~18% travel/pick time reduction + stockout/error avoidance
  const hoursSavedPerYear = Math.round(operators * 2000 * 0.14);
  const laborSavingsUsd = hoursSavedPerYear * hourlyCost;
  const errorSavingsUsd = Math.round(dailyOrders * 260 * 0.012 * 18);
  const totalAnnualSavings = laborSavingsUsd + errorSavingsUsd;
  const paybackMonths = Math.max(1, Math.round((899 * 12) / Math.max(1, totalAnnualSavings) * 12 * 10) / 10);

  useEffect(() => {
    hydrate();
    setHydrated(true);
  }, [hydrate]);

  const handleLaunchDemo = async () => {
    setDemoLoading(true);
    setDemoError("");
    try {
      const seed = await api.post<{ email: string; password: string }>("/demo/seed");
      const auth = await api.post<AuthResponse>("/auth/login", {
        email: seed.email,
        password: seed.password,
      });
      setAuth(auth);
      router.push("/digital-twin");
    } catch {
      setDemoError(
        lang === "tr"
          ? "Demo sunucusuna ulaşılamadı. Mevcut hesapla giriş yapın veya backend servisini başlatın."
          : "Demo backend is currently offline. Sign in with an existing account or start the API server."
      );
      setDemoLoading(false);
    }
  };

  const isTr = lang === "tr";

  return (
    <div className="min-h-screen bg-white text-zinc-950 selection:bg-blue-600 selection:text-white">
      {/* Top Navigation */}
      <header className="sticky top-0 z-50 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-6">
          <Link href="/" aria-label="BayTwin Home">
            <BayTwinLogo theme="light" size="md" />
          </Link>

          <nav className="hidden items-center gap-8 text-[13.5px] font-medium text-zinc-600 md:flex">
            <a href="#pillars" className="transition-colors hover:text-zinc-950">{isTr ? "3 Temel Güç" : "3 Core Pillars"}</a>
            <a href="#roi" className="transition-colors hover:text-zinc-950">{isTr ? "ROI Hesapla" : "ROI Calculator"}</a>
            <a href="#industries" className="transition-colors hover:text-zinc-950">{isTr ? "Sektörler" : "Industries"}</a>
            <a href="#pricing" className="transition-colors hover:text-zinc-950">{isTr ? "Fiyatlandırma" : "Pricing"}</a>
          </nav>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setLang(isTr ? "en" : "tr")}
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-zinc-200 bg-white px-2.5 text-xs font-semibold text-zinc-700 transition hover:bg-zinc-50"
              aria-label="Toggle language"
            >
              <Globe className="h-3.5 w-3.5 text-zinc-500" />
              {isTr ? "TR" : "EN"}
            </button>

            {hydrated && user ? (
              <>
                <Link
                  href="/dashboard"
                  className="rounded-md px-3.5 py-2 text-[13.5px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950"
                >
                  {isTr ? "Panel" : "Dashboard"}
                </Link>
                <Link
                  href="/digital-twin"
                  className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-3.5 py-2 text-[13.5px] font-medium text-white transition-colors hover:bg-zinc-800"
                >
                  {isTr ? "3D Stüdyo" : "Open Studio"}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-md px-3.5 py-2 text-[13.5px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950"
                >
                  {isTr ? "Giriş Yap" : "Sign in"}
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-4 py-2 text-[13.5px] font-medium text-white transition-colors hover:bg-zinc-800"
                >
                  {isTr ? "Ücretsiz Başla" : "Start free trial"}
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative border-b border-zinc-200 bg-[#fafafa]">
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.35]"
          style={{
            backgroundImage:
              "linear-gradient(to right, #e4e4e7 1px, transparent 1px), linear-gradient(to bottom, #e4e4e7 1px, transparent 1px)",
            backgroundSize: "64px 64px",
          }}
        />
        <div className="relative mx-auto max-w-[1200px] px-6 pb-20 pt-16 sm:pt-24">
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: "easeOut" }}
            className="max-w-3xl"
          >
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-zinc-300 bg-white px-3 py-1 text-xs font-medium text-zinc-700 shadow-sm">
              <span className="h-1.5 w-1.5 rounded-full bg-blue-600" />
              {isTr
                ? "3D Dijital İkiz · AI Operasyon Yönetimi · Gerçekçi Simülasyon"
                : "3D Digital Twin · AI Operations Management · Realistic Simulation"}
            </div>

            <h1 className="text-4xl font-semibold tracking-[-0.035em] text-zinc-950 sm:text-6xl sm:leading-[1.06]">
              {isTr
                ? "Sadece 3D görüntü değil; zaman ve maliyet kazandıran dijital ikiz."
                : "Not just a 3D model—a digital twin that saves time and capital."}
            </h1>

            <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-zinc-600 sm:text-lg">
              {isTr
                ? "BayTwin, gerçek dünyadaki tesisinizi, raflarınızı ve operasyonunuzu dijital ortamda birebir temsil eder. Tek sistemde canlı izleyin, yapay zekâ ile darboğazları önleyin ve yatırım kararlarını sahaya inmeden simüle edin."
                : "BayTwin mirrors your physical facility, racks, and workflows in real time—unifying a 3D digital twin, AI-driven operations management, and realistic What-If simulation so every decision pays back measurably."}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleLaunchDemo}
                disabled={demoLoading}
                className="inline-flex h-11 items-center gap-2 rounded-md bg-zinc-950 px-5 text-sm font-medium text-white shadow-sm transition hover:bg-zinc-800 disabled:opacity-60"
              >
                {demoLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                {demoLoading
                  ? isTr ? "Canlı demo hazırlanıyor..." : "Preparing live workspace..."
                  : isTr ? "Canlı 3D Demoyu Başlat" : "Launch interactive 3D demo"}
              </button>

              <a
                href="#roi"
                className="inline-flex h-11 items-center gap-2 rounded-md border border-zinc-300 bg-white px-5 text-sm font-medium text-zinc-900 shadow-sm transition hover:bg-zinc-50"
              >
                <Calculator className="h-4 w-4 text-zinc-500" />
                {isTr ? "Tasarruf (ROI) Hesapla" : "Calculate ROI"}
              </a>
            </div>

            {demoError && <p className="mt-3 text-xs font-medium text-red-600">{demoError}</p>}
          </motion.div>

          {/* Interactive Product Frame */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.1, ease: "easeOut" }}
            className="mt-14 overflow-hidden rounded-xl border border-zinc-300 bg-[#0b0e14] text-zinc-100 shadow-2xl shadow-zinc-950/15"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 bg-[#10141d] px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
                  <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
                </div>
                <span className="font-mono text-xs text-zinc-400">baytwin.com/studio/wh-eu-central-01</span>
              </div>

              <div className="flex items-center gap-1 rounded-md border border-zinc-800 bg-zinc-950 p-0.5 text-xs">
                {(
                  [
                    ["explore", isTr ? "3D İkiz" : "3D Twin"],
                    ["operate", isTr ? "AI Operasyon" : "AI Operate"],
                    ["simulate", isTr ? "Simülasyon" : "Simulate"],
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setStudioMode(m)}
                    className={`rounded px-2.5 py-1 font-medium transition ${
                      studioMode === m ? "bg-zinc-800 text-white" : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid lg:grid-cols-12">
              <div className="border-b border-zinc-800 p-6 lg:col-span-8 lg:border-b-0 lg:border-r">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                      {isTr ? "Etkileşimli Tesis Zemini · İncelemek için herhangi bir rafa tıklayın" : "Interactive Facility Floor · Click any bay to inspect"}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {studioMode === "explore" && (isTr ? "Birebir fiziksel temsil · Anlık raf doluluğu ve sıcaklık izleme" : "1:1 physical mirror · Live bin occupancy & sensor health")}
                      {studioMode === "operate" && (isTr ? "AI operasyon yönetimi · OR-Tools toplama rotası, FEFO ve anomali takibi" : "AI operations · OR-Tools pick routing, FEFO & anomaly detection")}
                      {studioMode === "simulate" && (isTr ? "Gerçekçi What-If simülasyonu · +%20 sipariş artışında mesafe ve maliyet testi" : "Realistic What-If simulation · Distance & cost impact at +20% peak volume")}
                    </p>
                  </div>
                  <span className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-300">
                    12 BAY · 4,824 ADET
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {PREVIEW_BAYS.map((bay) => {
                    const active = selectedBay.code === bay.code;
                    const barColor =
                      bay.status === "attention" ? "bg-amber-500" : bay.status === "high" ? "bg-blue-500" : "bg-emerald-500";
                    return (
                      <button
                        key={bay.code}
                        type="button"
                        onClick={() => setSelectedBay(bay)}
                        className={`group rounded-lg border p-3 text-left transition ${
                          active ? "border-blue-500 bg-blue-500/10" : "border-zinc-800 bg-zinc-900/70 hover:border-zinc-700 hover:bg-zinc-900"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono text-xs font-semibold text-white">{bay.code}</span>
                          <span className="font-mono text-[11px] text-zinc-400">{bay.occupancy}%</span>
                        </div>
                        <p className="mt-1 truncate text-[11px] text-zinc-400">{bay.zone}</p>
                        <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                          <div className={`h-full rounded-full ${barColor}`} style={{ width: `${bay.occupancy}%` }} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-col justify-between bg-[#0e121b] p-6 lg:col-span-4">
                <div>
                  <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                    <div>
                      <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">{isTr ? "Seçili Raf" : "Selected Bay"}</p>
                      <p className="mt-0.5 font-mono text-lg font-semibold text-white">Bay {selectedBay.code}</p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                        selectedBay.status === "attention"
                          ? "bg-amber-500/15 text-amber-300"
                          : selectedBay.status === "high"
                            ? "bg-blue-500/15 text-blue-300"
                            : "bg-emerald-500/15 text-emerald-300"
                      }`}
                    >
                      {selectedBay.status === "attention"
                        ? isTr ? "Sıcaklık Uyarısı" : "Temp Alert"
                        : selectedBay.status === "high"
                          ? isTr ? "Kapasiteye Yakın" : "Near Capacity"
                          : isTr ? "Optimal" : "Optimal"}
                    </span>
                  </div>

                  <dl className="mt-4 space-y-3 text-xs">
                    <div className="flex justify-between"><dt className="text-zinc-500">{isTr ? "Bölge" : "Zone"}</dt><dd className="font-medium text-zinc-200">{selectedBay.zone}</dd></div>
                    <div className="flex justify-between"><dt className="text-zinc-500">SKU</dt><dd className="font-mono text-blue-400">{selectedBay.sku}</dd></div>
                    <div className="flex justify-between"><dt className="text-zinc-500">{isTr ? "Ürün" : "Item"}</dt><dd className="font-medium text-zinc-200">{selectedBay.item}</dd></div>
                    <div className="flex justify-between"><dt className="text-zinc-500">{isTr ? "Canlı Stok" : "On-Hand Ledger"}</dt><dd className="font-mono font-medium text-white">{selectedBay.units}</dd></div>
                    <div className="flex justify-between"><dt className="text-zinc-500">{isTr ? "Sensör" : "Sensor"}</dt><dd className="font-mono text-zinc-200">{selectedBay.temp}</dd></div>
                  </dl>
                </div>

                <div className="mt-6 border-t border-zinc-800 pt-4">
                  <button
                    type="button"
                    onClick={handleLaunchDemo}
                    className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-blue-500"
                  >
                    {isTr ? "Tam 3D WebGL Sahnesini Aç" : "Open full 3D WebGL scene"}
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* THE 3 CORE PILLARS (3D Digital Twin, AI Operations, Realistic Simulation) */}
      <section id="pillars" className="border-b border-zinc-200 bg-white py-24">
        <div className="mx-auto max-w-[1200px] px-6">
          <div className="max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-600">
              {isTr ? "Neden BayTwin?" : "Three Core Capabilities"}
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-zinc-950 sm:text-4xl">
              {isTr
                ? "Fiziksel tesisinizi yönetilebilir, izlenebilir ve kârlı hâle getiren 3 temel güç."
                : "Three core pillars that turn physical facilities into measurable profit centers."}
            </h2>
            <p className="mt-3 text-base text-zinc-600">
              {isTr
                ? "İşletmeler yalnızca görsel bir 3D makete değil; darboğazı çözen, yürüyüş süresini kısaltan ve hatalı yatırım kararlarını engelleyen bir sisteme ödeme yapar."
                : "Enterprises don't pay for pretty 3D visuals alone—they invest in systems that cut travel time, eliminate stockouts, and validate capital decisions before execution."}
            </p>
          </div>

          <div className="mt-14 grid gap-6 lg:grid-cols-3">
            {/* PILLAR 1: 3D DIGITAL TWIN */}
            <div className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-[#fafafa] p-7">
              <div>
                <div className="flex items-center justify-between">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-950">
                    <Box className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-xs font-semibold text-zinc-400">01 / TWIN</span>
                </div>
                <h3 className="mt-6 text-xl font-semibold tracking-tight text-zinc-950">
                  {isTr ? "3D Dijital İkiz" : "3D Digital Twin"}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-zinc-600">
                  {isTr
                    ? "Gerçek dünyadaki tesisinizi, raf katlarınızı, yükleme kapılarınızı ve stok hareketlerinizi dijital ortamda birebir temsil edin. Kör noktaları sıfırlayın, her lokasyonu anlık izleyin."
                    : "Mirror your real-world facility, rack levels, loading bays, and stock movements 1:1. Eliminate blind spots with live exterior-to-interior inspection and truthful IoT status."}
                </p>
              </div>
              <ul className="mt-6 space-y-2 border-t border-zinc-200 pt-5 text-xs text-zinc-700">
                <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-blue-600" />{isTr ? "Dış mekan ↔ İç mekan akıcı 3D geçiş & 2D yedek harita" : "Exterior ↔ Interior 3D studio + 2D tablet fallback"}</li>
                <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-blue-600" />{isTr ? "Kapasite, ısı haritası ve trafik yoğunluk katmanları" : "Capacity, heatmap & congestion overlay layers"}</li>
                <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-blue-600" />{isTr ? "El terminali barkod tarama ve ZPL etiket çıktısıyla anlık senkron" : "Synced live with RF barcode scanners & ZPL labels"}</li>
              </ul>
            </div>

            {/* PILLAR 2: AI-POWERED OPERATIONS */}
            <div className="flex flex-col justify-between rounded-xl border border-zinc-950 bg-zinc-950 p-7 text-white shadow-xl">
              <div>
                <div className="flex items-center justify-between">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 text-blue-400">
                    <Brain className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-xs font-semibold text-zinc-500">02 / AI OPS</span>
                </div>
                <h3 className="mt-6 text-xl font-semibold tracking-tight text-white">
                  {isTr ? "Yapay Zekâ Destekli Operasyon Yönetimi" : "AI-Powered Operations Management"}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-zinc-400">
                  {isTr
                    ? "Stok bitmeden uyaran talep tahminleri, Z-score anomali tespiti, OR-Tools ile en kısa toplama rotaları ve yönetici onaylı satın alma önerileriyle operasyonu proaktif yönetin."
                    : "Run proactive floor operations with backtested demand forecasting, Z-score anomaly detection, OR-Tools aisle-aware pick routing, and human-approved replenishment."}
                </p>
              </div>
              <ul className="mt-6 space-y-2 border-t border-zinc-800 pt-5 text-xs text-zinc-300">
                <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-blue-400" />{isTr ? "OR-Tools ile %18–30 daha kısa toplama mesafesi" : "18–30% shorter pick routes via OR-Tools"}</li>
                <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-blue-400" />{isTr ? "FEFO SKT önceliklendirme, ABC analizi ve ölü stok raporu" : "FEFO expiry control, ABC analysis & dead-stock capital"}</li>
                <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-blue-400" />{isTr ? "Onay kuyruğu ve değişmez stok defteriyle tam denetim" : "Unified approval queue & append-only ledger"}</li>
              </ul>
            </div>

            {/* PILLAR 3: REALISTIC SIMULATION */}
            <div className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-[#fafafa] p-7">
              <div>
                <div className="flex items-center justify-between">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-950">
                    <FlaskConical className="h-5 w-5" />
                  </div>
                  <span className="font-mono text-xs font-semibold text-zinc-400">03 / SIMULATE</span>
                </div>
                <h3 className="mt-6 text-xl font-semibold tracking-tight text-zinc-950">
                  {isTr ? "Gerçekçi Simülasyon (What-If)" : "Realistic Simulation (What-If)"}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-zinc-600">
                  {isTr
                    ? "Yeni raf eklemeden, koridor daraltmadan veya sezon pikine girmeden önce senaryoyu dijital ikizde test edin. Gerçek veriyi bozmadan süre, mesafe ve maliyet etkisini önceden görün."
                    : "Test new racks, narrower aisles, or 2× peak order spikes in the digital twin before spending capital. Measure distance, handling time, and congestion with zero production risk."}
                </p>
              </div>
              <ul className="mt-6 space-y-2 border-t border-zinc-200 pt-5 text-xs text-zinc-700">
                <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-blue-600" />{isTr ? "Deterministik A* filo/robot ve çoklu-tohum (multi-seed) simülasyon" : "Deterministic A* fleet & multi-seed scenario engine"}</li>
                <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-blue-600" />{isTr ? "Mevcut durum vs. Simüle edilen süre & maliyet karşılaştırması" : "Baseline vs. Simulated time, distance & cost delta"}</li>
                <li className="flex items-center gap-2"><Check className="h-3.5 w-3.5 text-blue-600" />{isTr ? "Onaylı yerleşim taslağıyla (Layout Draft) sıfır riskli geçiş" : "Validated Layout Drafts before touching live coordinates"}</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* INTERACTIVE ROI (TIME & COST SAVINGS) CALCULATOR */}
      <section id="roi" className="border-b border-zinc-200 bg-[#fafafa] py-24">
        <div className="mx-auto max-w-[1200px] px-6">
          <div className="grid gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-600">
                {isTr ? "Ölçülebilir İş Değeri (ROI)" : "Measurable Business Impact"}
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-zinc-950">
                {isTr ? "Tesisinizde yılda ne kadar zaman ve maliyet kazanırsınız?" : "Estimate your annual time and cost savings."}
              </h2>
              <p className="mt-3 text-sm leading-relaxed text-zinc-600">
                {isTr
                  ? "Rota optimizasyonu, barkod doğrulama ve simülasyon tabanlı yerleşim planlaması ile saha operasyonundaki kayıp yürüyüş ve hata maliyetlerini anında hesaplayın."
                  : "Adjust your team size and daily order volume to estimate savings from shorter pick paths, fewer mis-picks, and proactive layout optimization."}
              </p>

              <div className="mt-8 space-y-5 rounded-xl border border-zinc-200 bg-white p-6">
                <div>
                  <div className="flex justify-between text-xs font-medium">
                    <span className="text-zinc-600">{isTr ? "Saha / Depo Operatör Sayısı" : "Floor / Warehouse Operators"}</span>
                    <span className="font-mono font-semibold text-zinc-950">{operators}</span>
                  </div>
                  <input
                    type="range"
                    min={5}
                    max={200}
                    step={5}
                    value={operators}
                    onChange={(e) => setOperators(Number(e.target.value))}
                    className="mt-2 w-full accent-zinc-950"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-medium">
                    <span className="text-zinc-600">{isTr ? "Günlük Sipariş Hacmi" : "Daily Order Volume"}</span>
                    <span className="font-mono font-semibold text-zinc-950">{dailyOrders.toLocaleString()}</span>
                  </div>
                  <input
                    type="range"
                    min={100}
                    max={5000}
                    step={100}
                    value={dailyOrders}
                    onChange={(e) => setDailyOrders(Number(e.target.value))}
                    className="mt-2 w-full accent-zinc-950"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-xs font-medium">
                    <span className="text-zinc-600">{isTr ? "Ortalama Saatlik İşgücü Maliyeti ($)" : "Avg. Hourly Labor Cost ($)"}</span>
                    <span className="font-mono font-semibold text-zinc-950">${hourlyCost}/hr</span>
                  </div>
                  <input
                    type="range"
                    min={8}
                    max={60}
                    step={2}
                    value={hourlyCost}
                    onChange={(e) => setHourlyCost(Number(e.target.value))}
                    className="mt-2 w-full accent-zinc-950"
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-zinc-300 bg-white p-8 shadow-sm lg:col-span-7">
              <div>
                <div className="flex items-center justify-between border-b border-zinc-200 pb-4">
                  <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                    {isTr ? "Tahmini Yıllık Operasyonel Kazanım" : "Estimated Annual Operational Return"}
                  </span>
                  <span className="rounded border border-zinc-200 bg-[#fafafa] px-2.5 py-0.5 font-mono text-[11px] text-zinc-600">
                    {isTr ? "MODEL TAHMİNİ" : "BENCHMARK MODEL"}
                  </span>
                </div>

                <div className="mt-6 grid gap-5 sm:grid-cols-3">
                  <div className="rounded-lg border border-zinc-200 bg-[#fafafa] p-4">
                    <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                      <Clock className="h-3.5 w-3.5 text-blue-600" />
                      {isTr ? "Zaman Kazancı" : "Time Saved"}
                    </div>
                    <div className="mt-2 font-mono text-2xl font-semibold text-zinc-950">
                      {hoursSavedPerYear.toLocaleString()}
                      <span className="ml-1 text-xs font-normal text-zinc-500">{isTr ? "saat/yıl" : "hrs/yr"}</span>
                    </div>
                  </div>

                  <div className="rounded-lg border border-zinc-200 bg-[#fafafa] p-4">
                    <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                      <DollarSign className="h-3.5 w-3.5 text-emerald-600" />
                      {isTr ? "Yıllık Tasarruf" : "Annual Savings"}
                    </div>
                    <div className="mt-2 font-mono text-2xl font-semibold text-emerald-700">
                      ${totalAnnualSavings.toLocaleString()}
                    </div>
                  </div>

                  <div className="rounded-lg border border-zinc-200 bg-[#fafafa] p-4">
                    <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                      <TrendingDown className="h-3.5 w-3.5 text-zinc-700" />
                      {isTr ? "Geri Dönüş (Payback)" : "Est. Payback"}
                    </div>
                    <div className="mt-2 font-mono text-2xl font-semibold text-zinc-950">
                      {paybackMonths}
                      <span className="ml-1 text-xs font-normal text-zinc-500">{isTr ? "ay" : "mo"}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-6 space-y-2 border-t border-zinc-200 pt-5 text-xs text-zinc-600">
                  <div className="flex justify-between">
                    <span>{isTr ? "Toplama & yürüyüş süresi optimizasyonu (~%14 işgücü kazanımı)" : "Pick & travel distance optimization (~14% labor efficiency)"}</span>
                    <span className="font-mono font-medium text-zinc-900">${laborSavingsUsd.toLocaleString()}/yr</span>
                  </div>
                  <div className="flex justify-between">
                    <span>{isTr ? "Barkod doğrulama & FEFO ile hatalı sevkiyat / fire azaltımı" : "Mis-pick, stockout & expiry loss reduction"}</span>
                    <span className="font-mono font-medium text-zinc-900">${errorSavingsUsd.toLocaleString()}/yr</span>
                  </div>
                </div>
              </div>

              <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-zinc-200 pt-5">
                <p className="text-[11px] text-zinc-500">
                  {isTr
                    ? "Hesaplama muhafazakâr endüstri ortalamalarına dayanır; gerçek sonuçlar tesis düzenine göre değişir."
                    : "Conservative model based on industry benchmarks; actual results depend on facility layout."}
                </p>
                <button
                  type="button"
                  onClick={handleLaunchDemo}
                  className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-4 py-2 text-xs font-medium text-white transition hover:bg-zinc-800"
                >
                  {isTr ? "Simülasyonu Canlı Dene" : "Test Live Simulation"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 8-Industry Architecture (Radix UI Tabs) */}
      <section id="industries" className="border-b border-zinc-200 bg-white py-24">
        <div className="mx-auto max-w-[1200px] px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-600">
              {isTr ? "8 Sektör Şablonu" : "Industries"}
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-zinc-950 sm:text-4xl">
              {isTr ? "Tek dijital ikiz çekirdeği. Sekiz farklı sektör." : "One spatial engine. Eight industry templates."}
            </h2>
            <p className="mt-3 text-base text-zinc-600">
              {isTr
                ? "Lojistikten üretime, soğuk zincirden perakendeye kadar her tesis türü için hazır bölge, KPI ve iş akışı şablonları."
                : "Switch facility blueprints without rewriting the 3D kernel—each template adapts zones, KPIs, telemetry sensors, and operational workflows."}
            </p>
          </div>

          <Tabs defaultValue={Object.values(SECTOR_TEMPLATES)[0].id} className="mt-10">
            <TabsList className="flex h-auto flex-wrap justify-start gap-1.5 bg-transparent p-0">
              {Object.values(SECTOR_TEMPLATES).map((sector) => (
                <TabsTrigger
                  key={sector.id}
                  value={sector.id}
                  className="rounded-md border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-600 data-[state=active]:border-zinc-950 data-[state=active]:bg-zinc-950 data-[state=active]:text-white"
                >
                  {sector.name}
                </TabsTrigger>
              ))}
            </TabsList>

            {Object.values(SECTOR_TEMPLATES).map((sector) => (
              <TabsContent key={sector.id} value={sector.id} className="mt-6">
                <div className="grid gap-6 rounded-xl border border-zinc-200 bg-[#fafafa] p-7 lg:grid-cols-12">
                  <div className="lg:col-span-5">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-blue-600">
                      {sector.shortName} Blueprint
                    </span>
                    <h3 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950">{sector.name}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-600">{sector.description}</p>

                    <div className="mt-6">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        {isTr ? "İzlenen KPI & Telemetri" : "Tracked KPIs & Telemetry"}
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {sector.kpiDefinitions.map((kpi) => (
                          <span
                            key={kpi}
                            className="rounded border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700"
                          >
                            {kpi}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-zinc-200 pt-6 lg:col-span-7 lg:border-l lg:border-t-0 lg:pl-7 lg:pt-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      {isTr ? "Operasyonel Akış Aşamaları" : "Operational Workflow Stages"}
                    </p>
                    <ol className="mt-4 grid gap-2.5 sm:grid-cols-2">
                      {sector.workflows.map((stage, idx) => (
                        <li
                          key={stage}
                          className="flex items-center gap-3 rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-800"
                        >
                          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-zinc-950 font-mono text-[11px] font-medium text-white">
                            {idx + 1}
                          </span>
                          {stage}
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>
              </TabsContent>
            ))}
          </Tabs>
        </div>
      </section>

      {/* Architecture & Security Spec Sheet */}
      <section id="architecture" className="border-b border-zinc-200 bg-[#fafafa] py-24">
        <div className="mx-auto grid max-w-[1200px] gap-12 px-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-600">
              {isTr ? "Güvenlik & Mimari" : "Security & Engineering"}
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-zinc-950">
              {isTr ? "Kurumsal denetim ve yüksek erişilebilirlik için tasarlandı." : "Engineered for strict enterprise compliance."}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-zinc-600">
              {isTr
                ? "Çoklu kiracı (multi-tenant) izolasyonu sunucu tarafında zorlanır, tüm stok hareketleri idempotent ve iyimser kilitlemeli (optimistic lock) deftere yazılır."
                : "Tenant context is always derived server-side, stock mutations are idempotent and optimistically locked, and every administrative action is written to an immutable audit log."}
            </p>
            <div className="mt-6 inline-flex items-center gap-2 rounded-md border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-700">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              {isTr ? "83 otomatik güvenlik, eşzamanlılık ve entegrasyon testiyle doğrulandı" : "Verified against 83 automated security, concurrency & integration tests"}
            </div>
          </div>

          <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white lg:col-span-7">
            {[
              [
                isTr ? "Kiracı İzolasyonu" : "Tenant Isolation",
                isTr ? "Sunucu taraflı organizasyon ayrımı, kiracı bazlı idempotency anahtarı, sıfır veri sızıntısı." : "Server-side org scoping, composite tenant-scoped idempotency keys, zero cross-tenant leakage.",
              ],
              [
                isTr ? "Kimlik & Yetkilendirme" : "Authentication & RBAC",
                isTr ? "Dönen JWT refresh token, TOTP 2FA/MFA, kaba kuvvet kilidi, 8 rol ve 26 yetki kapsamı." : "Rotating JWT refresh tokens, TOTP 2FA/MFA, brute-force lockout, 8 roles & 26 permissions.",
              ],
              [
                isTr ? "Veri Bütünlüğü" : "Data Integrity",
                isTr ? "Değişmez stok defteri (append-only), HTTP 409 çakışma koruması ve Fernet şifreli yedekleme." : "Append-only stock ledger with optimistic locking (HTTP 409 conflict guard) and Fernet-encrypted backups.",
              ],
              [
                isTr ? "Gerçek Zamanlı & Çok Dilli" : "Real-Time & Global",
                isTr ? "WebSocket FULL/DELTA canlı senkron, gerçek IoT telemetri doğrulaması ve 5 dil (TR/EN/DE/ES/FR)." : "Authenticated WebSocket FULL/DELTA streaming, truthful IoT telemetry, and 5-locale i18n (EN/TR/DE/ES/FR).",
              ],
            ].map(([title, desc]) => (
              <div key={title} className="grid gap-2 p-5 sm:grid-cols-3">
                <div className="text-sm font-semibold text-zinc-950">{title}</div>
                <div className="text-sm text-zinc-600 sm:col-span-2">{desc}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="border-b border-zinc-200 bg-white py-24">
        <div className="mx-auto max-w-[1200px] px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-600">
                {isTr ? "Fiyatlandırma" : "Pricing"}
              </p>
              <h2 className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-zinc-950 sm:text-4xl">
                {isTr ? "Tesis sayınıza göre ölçeklenen şeffaf planlar." : "Transparent plans that scale per facility."}
              </h2>
            </div>

            <div className="inline-flex rounded-md border border-zinc-300 bg-white p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => setBillingAnnual(false)}
                className={`rounded px-3 py-1.5 transition ${!billingAnnual ? "bg-zinc-950 text-white" : "text-zinc-600"}`}
              >
                {isTr ? "Aylık" : "Monthly"}
              </button>
              <button
                type="button"
                onClick={() => setBillingAnnual(true)}
                className={`rounded px-3 py-1.5 transition ${billingAnnual ? "bg-zinc-950 text-white" : "text-zinc-600"}`}
              >
                {isTr ? "Yıllık (%20 İndirim)" : "Annual (Save 20%)"}
              </button>
            </div>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-4">
            {PRICING.map((plan) => (
              <div
                key={plan.name}
                className={`flex flex-col justify-between rounded-xl border p-6 ${
                  plan.highlighted
                    ? "border-zinc-950 bg-zinc-950 text-white shadow-xl"
                    : "border-zinc-200 bg-[#fafafa] text-zinc-950"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-semibold">{plan.name}</h3>
                    {plan.highlighted && (
                      <span className="rounded bg-blue-600 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
                        {isTr ? "En Popüler" : "Most Popular"}
                      </span>
                    )}
                  </div>
                  <p className={`mt-2 text-xs leading-relaxed ${plan.highlighted ? "text-zinc-400" : "text-zinc-500"}`}>
                    {isTr ? plan.summaryTr : plan.summaryEn}
                  </p>
                  <div className="mt-5 flex items-baseline gap-1">
                    <span className="text-3xl font-semibold tracking-tight">
                      ${billingAnnual ? plan.annual : plan.monthly}
                    </span>
                    <span className={`text-xs ${plan.highlighted ? "text-zinc-400" : "text-zinc-500"}`}>
                      {isTr ? "/ay" : "/month"}
                    </span>
                  </div>
                  <p className={`mt-2 font-mono text-[11px] ${plan.highlighted ? "text-zinc-400" : "text-zinc-500"}`}>
                    {plan.limits}
                  </p>

                  <ul className="mt-6 space-y-2.5 text-xs">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${plan.highlighted ? "text-blue-400" : "text-zinc-900"}`} />
                        <span className={plan.highlighted ? "text-zinc-200" : "text-zinc-700"}>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href="/register"
                  className={`mt-8 block w-full rounded-md px-4 py-2.5 text-center text-xs font-medium transition ${
                    plan.highlighted
                      ? "bg-white text-zinc-950 hover:bg-zinc-200"
                      : "border border-zinc-300 bg-white text-zinc-950 hover:bg-zinc-50"
                  }`}
                >
                  {isTr ? "14 Gün Ücretsiz Dene" : "Start 14-day free trial"}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-zinc-950 py-14 text-zinc-400">
        <div className="mx-auto flex max-w-[1200px] flex-col items-start justify-between gap-8 px-6 sm:flex-row sm:items-center">
          <div>
            <BayTwinLogo theme="dark" size="sm" />
            <p className="mt-2 text-xs text-zinc-500">
              {isTr
                ? "3D Dijital İkiz · Yapay Zekâ Destekli Operasyon Yönetimi · Gerçekçi Simülasyon"
                : "3D Digital Twin · AI Operations Management · Realistic Simulation"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs">
            <Link href="/login" className="transition hover:text-white">{isTr ? "Giriş Yap" : "Sign in"}</Link>
            <Link href="/register" className="transition hover:text-white">{isTr ? "Hesap Oluştur" : "Create account"}</Link>
            <Link href="/digital-twin" className="transition hover:text-white">{isTr ? "3D Stüdyo" : "3D Studio"}</Link>
            <Link href="/scanner" className="transition hover:text-white">{isTr ? "Barkod Terminali" : "Barcode Scanner"}</Link>
            <span className="text-zinc-600">© {new Date().getFullYear()} BayTwin</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
