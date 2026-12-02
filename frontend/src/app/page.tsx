"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Box,
  Check,
  FileText,
  Loader2,
  MessageCircle,
  Package,
  Play,
  Plug,
  ScanBarcode,
  ShieldCheck,
  Sparkles,
  CalendarClock,
  ArrowDownToLine,
  ArrowUpFromLine,
  AlertTriangle,
} from "lucide-react";
import { BayTwinLogo } from "@/components/brand/baytwin-logo";
import { api } from "@/lib/api";
import { useAuthStore, type User, type Organization } from "@/lib/auth-store";
import { useLocaleStore } from "@/lib/i18n";

interface AuthResponse {
  access_token: string;
  refresh_token: string;
  user: User;
  organizations: Organization[];
  active_organization_id: string | null;
}

interface PreviewRack {
  code: string;
  zone: string;
  sku: string;
  name: string;
  qty: number;
  capacity: number;
  status: "ok" | "low" | "expiry";
  badge: string;
}

const PREVIEW_RACKS_TR: PreviewRack[] = [
  { code: "A-01", zone: "Oto Yedek Parça", sku: "OTO-BALATA-01", name: "Bosch Ön Fren Balatası", qty: 145, capacity: 200, status: "ok", badge: "Normal" },
  { code: "A-02", zone: "Oto Yedek Parça", sku: "OTO-FILTRE-02", name: "Mann Yağ Filtresi W712", qty: 8, capacity: 120, status: "low", badge: "Kritik Stok" },
  { code: "A-03", zone: "Hırdavat & KOBİ", sku: "KOBI-BANT-45", name: "Akrilik Koli Bandı 45mm", qty: 320, capacity: 400, status: "ok", badge: "Normal" },
  { code: "B-01", zone: "Soğuk Zincir (+4°C)", sku: "GIDA-SUT-1L", name: "Pastörize Günlük Süt 1L", qty: 180, capacity: 240, status: "expiry", badge: "SKT: 9 gün" },
  { code: "B-02", zone: "Soğuk Zincir (+4°C)", sku: "GIDA-KASAR-1K", name: "Taze Kaşar Peyniri 1kg", qty: 95, capacity: 150, status: "ok", badge: "Normal" },
  { code: "B-03", zone: "E-Ticaret & Tekstil", sku: "ET-TSHIRT-L", name: "Pamuklu Oversize Tişört (L)", qty: 210, capacity: 250, status: "ok", badge: "Hızlı Satan" },
  { code: "C-01", zone: "E-Ticaret & Tekstil", sku: "ET-KARGO-3040", name: "Kargo Poşeti 30x40 (100lü)", qty: 12, capacity: 200, status: "low", badge: "Kritik Stok" },
  { code: "C-02", zone: "Toptan Dağıtım", sku: "KOBI-STREC-300", name: "Palet Streç Film 300m", qty: 84, capacity: 160, status: "ok", badge: "Normal" },
];

const SECTORS = [
  {
    tag: "A · OTO YEDEK PARÇA & HIRDAVAT",
    title: "Usta Değişse Bile Parça 5 Saniyede Bulunur",
    pain: "Binlerce küçük parça, OEM/muadil kod karmaşası ve 'rafta var gözüküyor ama bulunamıyor' krizi.",
    bullets: [
      "OEM veya parça koduyla ara → 3D haritada raf anında yansın",
      "Kritik parça bitmeden otomatik satın alma uyarısı al",
      "Personelin cep telefonuyla barkod okutup anında çıkış yap",
    ],
  },
  {
    tag: "B · GIDA, İLAÇ & SOĞUK ZİNCİR",
    title: "SKT Kaçırmaya ve Çöpe Giden Paletlere Son",
    pain: "Tarihi geçen tek bir palet ürün, yazılımın 2 yıllık maliyetini 1 günde zarar yazdırır.",
    bullets: [
      "3D haritada SKT'si yaklaşan raflar kırmızı ve turuncu yanar",
      "Otomatik FEFO kilidi: eski parti dururken yenisini çıkartmaz",
      "Parti / lot izlenebilirliği ve soğuk oda takibi",
    ],
  },
  {
    tag: "C · E-TİCARET & TEKSTİL",
    title: "Stoksuz Satış ve Geç Kargo Cezasını Bitirin",
    pain: "Trendyol ve Hepsiburada yoğunluğunda yanlış ürün toplama ve yüksek iade karmaşası.",
    bullets: [
      "Trendyol, Shopify ve WooCommerce ile canlı stok eşitleme",
      "Toplu Dalga Toplama ile en kısa koridor yürüyüş rotası",
      "Tek ekranda iade (RMA) ve beden/varyant yönetimi",
    ],
  },
  {
    tag: "D · GENEL KOBİ & ESNAF",
    title: "Excel'den 10 Dakikada Bulut Stoka Geçin",
    pain: "Karmaşık ERP'lere servet ödemek istemeyen, ilk gün kullanabileceği sadelik arayan işletmeler.",
    bullets: [
      "Sadece 5 net ekran: Ürünler, Giriş, Çıkış, Geçmiş, 3D Harita",
      "Tek ekranda barkod/raf etiketi bas ve stok sayımı yap",
      "Her sabah patronun cebine WhatsApp günlük depo özeti",
    ],
  },
];

const PRICING_TR = [
  {
    name: "Başlangıç",
    sub: "Esnaf & Küçük Depo",
    monthly: 1990,
    annual: 1590,
    limits: "1 depo · 3 kullanıcı · Sınırsız ürün",
    features: [
      "Sade Stok Giriş / Çıkış / Hareket Geçmişi",
      "Mevcut cep telefonunuzla barkod okutma & etiket basma",
      "Gerçekçi 3D Depo Haritası & boş/dolu raf görünümü",
      "Kritik stok uyarıları + 1 saatlik ücretsiz kurulum desteği",
    ],
    highlighted: false,
  },
  {
    name: "Büyüme",
    sub: "Toptancı, Gıda & E-Ticaret",
    monthly: 3990,
    annual: 3190,
    limits: "3 depo · 10 kullanıcı · ERP & Pazaryeri dahil",
    features: [
      "Gıda & İlaç için 3D SKT Haritası ve FEFO Sevkiyat Kilidi",
      "Oto Yedek Parça OEM arama & E-Ticaret Dalga Toplama",
      "Logo, Mikro, Odoo, Trendyol & Shopify otomatik eşitleme",
      "Sabah WhatsApp Patron Özeti + PDF / Excel Depo Analiz Raporu",
    ],
    highlighted: true,
  },
  {
    name: "Kurumsal & 3PL",
    sub: "Çoklu Depo & Lojistik",
    monthly: 7990,
    annual: 6390,
    limits: "Sınırsız depo · Sınırsız kullanıcı · Özel SLA",
    features: [
      "3PL Müşteri Bazlı Palet/Gün Depolama Hakediş Raporu",
      "Müşteriye 72 saatlik salt okunur canlı depo izleme linki",
      "GİB e-İrsaliye hızlı mal kabul & özel ERP bağlantısı",
      "7/24 öncelikli destek ve yerinde ekip eğitimi",
    ],
    highlighted: false,
  },
];

export default function LandingPage() {
  const router = useRouter();
  const { user, hydrate, setAuth } = useAuthStore();
  const { locale, setLocale } = useLocaleStore();
  const isTr = locale === "tr";

  const [selectedRack, setSelectedRack] = useState<PreviewRack>(PREVIEW_RACKS_TR[0]);
  const [annualBilling, setAnnualBilling] = useState(true);
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState("");

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  const handleLaunchDemo = async () => {
    setDemoError("");
    setDemoLoading(true);
    try {
      const res = await api.post<AuthResponse>("/auth/login", {
        email: "demo@warehousetwin.ai",
        password: "DemoPassword123!",
      });
      setAuth(res);
      router.push("/digital-twin");
    } catch {
      setDemoError(isTr ? "Demo sunucusu uyanıyor, birkaç saniye sonra tekrar deneyin." : "Demo server is waking up, please retry in a few seconds.");
      setDemoLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-zinc-900 antialiased selection:bg-blue-600 selection:text-white">
      {/* CLEAN STICKY NAVBAR */}
      <header className="sticky top-0 z-50 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2">
            <BayTwinLogo theme="light" size="sm" />
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-medium text-zinc-600 md:flex">
            <a href="#how" className="transition hover:text-zinc-950">{isTr ? "Nasıl Çalışır?" : "How It Works"}</a>
            <a href="#sectors" className="transition hover:text-zinc-950">{isTr ? "Sektörler" : "Sectors"}</a>
            <a href="#features" className="transition hover:text-zinc-950">{isTr ? "Özellikler" : "Features"}</a>
            <a href="#pricing" className="transition hover:text-zinc-950">{isTr ? "Fiyatlandırma" : "Pricing"}</a>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setLocale(isTr ? "en" : "tr")}
              className="rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-semibold text-zinc-600 hover:bg-zinc-50"
            >
              {isTr ? "TR" : "EN"}
            </button>
            {user ? (
              <Link
                href="/digital-twin"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800"
              >
                {isTr ? "Panele Git" : "Open App"}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden h-9 items-center rounded-xl px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 sm:inline-flex"
                >
                  {isTr ? "Giriş Yap" : "Sign In"}
                </Link>
                <Link
                  href="/register"
                  className="inline-flex h-9 items-center rounded-xl bg-zinc-950 px-4 text-xs font-semibold text-white transition hover:bg-zinc-800"
                >
                  {isTr ? "Ücretsiz Başla" : "Start Free"}
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* HERO SECTION — CRYSTAL CLEAR, ZERO JARGON */}
      <section className="relative overflow-hidden border-b border-zinc-100 bg-gradient-to-b from-slate-50/90 to-white">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:py-24">
          {/* Left Column */}
          <div className="space-y-6 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50/80 px-3 py-1 text-xs font-semibold text-blue-700">
              <Sparkles className="h-3.5 w-3.5" />
              {isTr ? "Türkiye'nin En Sade 3D Depo & Stok Yazılımı" : "The Simplest Visual 3D Warehouse & Stock SaaS"}
            </div>

            <h1 className="text-4xl font-extrabold leading-[1.1] tracking-tight text-zinc-950 sm:text-5xl">
              {isTr ? (
                <>
                  Deponuzda ne var, hangi rafta —{" "}
                  <span className="text-blue-600">10 saniyede görün.</span>
                </>
              ) : (
                <>
                  Know what&apos;s in stock and which rack —{" "}
                  <span className="text-blue-600">in 10 seconds.</span>
                </>
              )}
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-zinc-600">
              {isTr
                ? "Excel karmaşasına, kaybolan ürünlere ve tarihi geçen paletlere son. Mevcut cep telefonunuzla barkod okutun, tek tıkla stok giriş-çıkış yapın, tüm deponuzu canlı 3D haritada izleyin."
                : "Leave spreadsheets behind. Scan barcodes with any smartphone, log Stock In & Out in seconds, and monitor your entire facility on a live 3D warehouse map."}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleLaunchDemo}
                disabled={demoLoading}
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-blue-600 px-6 text-sm font-bold text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-700 disabled:opacity-70"
              >
                {demoLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4 fill-current" />}
                {isTr ? "Canlı 3D Demoyu İncele" : "Launch Live 3D Demo"}
              </button>
              <Link
                href="/register"
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-zinc-300 bg-white px-6 text-sm font-semibold text-zinc-900 transition hover:bg-zinc-50"
              >
                {isTr ? "14 Gün Ücretsiz Başla" : "Start 14-Day Free Trial"}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            {demoError && <p className="text-xs font-medium text-amber-700">{demoError}</p>}

            {/* 3 Real Business Proof Metrics */}
            <div className="grid grid-cols-3 gap-4 border-t border-zinc-200 pt-6">
              <div>
                <p className="text-2xl font-extrabold text-zinc-950">10 dk</p>
                <p className="mt-0.5 text-xs text-zinc-500">{isTr ? "Excel ile ilk depo kurulumu" : "First warehouse setup"}</p>
              </div>
              <div>
                <p className="text-2xl font-extrabold text-emerald-600">0 ₺</p>
                <p className="mt-0.5 text-xs text-zinc-500">{isTr ? "Ekstra el terminali masrafı" : "Extra scanner hardware"}</p>
              </div>
              <div>
                <p className="text-2xl font-extrabold text-blue-600">%100</p>
                <p className="mt-0.5 text-xs text-zinc-500">{isTr ? "Canlı 3D raf & SKT takibi" : "Live 3D rack & expiry"}</p>
              </div>
            </div>
          </div>

          {/* Right Column — Interactive Real Turkish Warehouse Preview */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl shadow-zinc-900/10">
              <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
                <div>
                  <p className="text-xs font-bold text-zinc-900">
                    {isTr ? "İstanbul Ana Depo · Canlı Raf Haritası" : "Central Hub · Live Rack Map"}
                  </p>
                  <p className="text-[11px] text-zinc-500">
                    {isTr ? "İncelemek için herhangi bir rafa tıklayın" : "Click any rack bay to inspect stock"}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  {isTr ? "Canlı Senkron" : "Live Sync"}
                </span>
              </div>

              {/* Mini Summary Row */}
              <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-2.5">
                  <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                    <ArrowDownToLine className="h-3 w-3" /> {isTr ? "Bugün Giren" : "Today In"}
                  </span>
                  <p className="mt-0.5 text-base font-bold text-emerald-900">+340</p>
                </div>
                <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-2.5">
                  <span className="flex items-center gap-1 text-[10px] font-semibold text-blue-700">
                    <ArrowUpFromLine className="h-3 w-3" /> {isTr ? "Bugün Çıkan" : "Today Out"}
                  </span>
                  <p className="mt-0.5 text-base font-bold text-blue-900">-215</p>
                </div>
                <div className="rounded-xl border border-red-100 bg-red-50/60 p-2.5">
                  <span className="flex items-center gap-1 text-[10px] font-semibold text-red-700">
                    <AlertTriangle className="h-3 w-3" /> {isTr ? "Uyarı" : "Alerts"}
                  </span>
                  <p className="mt-0.5 text-base font-bold text-red-900">2 Kritik · 1 SKT</p>
                </div>
              </div>

              {/* Interactive 8-Rack Visual Grid */}
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {PREVIEW_RACKS_TR.map((r) => {
                  const pct = Math.round((r.qty / r.capacity) * 100);
                  const active = selectedRack.code === r.code;
                  const barColor = r.status === "low" ? "bg-red-500" : r.status === "expiry" ? "bg-amber-500" : "bg-emerald-500";
                  return (
                    <button
                      key={r.code}
                      type="button"
                      onClick={() => setSelectedRack(r)}
                      className={`rounded-xl border p-2.5 text-left transition ${
                        active
                          ? "border-blue-600 bg-blue-50/70 ring-2 ring-blue-100"
                          : "border-zinc-200 bg-zinc-50/60 hover:border-zinc-300"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-xs font-bold text-zinc-900">{r.code}</span>
                        <span className="font-mono text-[10px] text-zinc-500">%{pct}</span>
                      </div>
                      <p className="mt-1 truncate text-[10px] text-zinc-600">{r.name}</p>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
                        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Selected Rack Live Card */}
              <div className="mt-3 rounded-xl border border-zinc-200 bg-zinc-950 p-3.5 text-white">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                      {selectedRack.code} · {selectedRack.zone}
                    </p>
                    <p className="mt-0.5 text-sm font-bold">{selectedRack.name}</p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
                      selectedRack.status === "low"
                        ? "bg-red-500/20 text-red-300"
                        : selectedRack.status === "expiry"
                          ? "bg-amber-500/20 text-amber-300"
                          : "bg-emerald-500/20 text-emerald-300"
                    }`}
                  >
                    {selectedRack.badge}
                  </span>
                </div>
                <div className="mt-2.5 flex items-center justify-between border-t border-zinc-800 pt-2.5 text-xs">
                  <span className="font-mono text-zinc-400">{selectedRack.sku}</span>
                  <span>
                    <b className="text-base text-white">{selectedRack.qty}</b>{" "}
                    <span className="text-zinc-400">/ {selectedRack.capacity} adet</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ECOSYSTEM COMPATIBILITY STRIP */}
      <section className="border-b border-zinc-100 bg-white py-8">
        <div className="mx-auto max-w-6xl px-4 text-center sm:px-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            {isTr ? "Mevcut muhasebe ve pazaryeri sistemlerinizle uyumlu çalışır" : "Works seamlessly with your existing ERP & channels"}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-sm font-bold text-zinc-500">
            {["Logo", "Mikro", "Odoo", "Trendyol", "Shopify", "WooCommerce", "Excel / CSV", "GİB e-İrsaliye"].map((b) => (
              <span key={b} className="transition hover:text-zinc-900">{b}</span>
            ))}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS — 3 SIMPLE STEPS */}
      <section id="how" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-600">{isTr ? "NASIL ÇALIŞIR?" : "HOW IT WORKS"}</p>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-zinc-950">
            {isTr ? "Karmaşık kurulum yok. 3 adımda bugün başlayın." : "Zero IT setup. Go live in 3 simple steps."}
          </h2>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {[
            {
              step: "01",
              title: isTr ? "Deponu Seç veya Çiz (2 dk)" : "Pick or Build Your Layout (2m)",
              desc: isTr
                ? "Sektörünü ve depo ölçünü gir; 3D rafların otomatik oluşsun. İstersen tek tıkla raf çoğalt veya sil."
                : "Enter dimensions and sector; your 3D racks appear instantly. Duplicate or arrange racks in clicks.",
            },
            {
              step: "02",
              title: isTr ? "Ürünlerini Yükle (3 dk)" : "Import Products (3m)",
              desc: isTr
                ? "Excel listenle toplu yükle ya da Logo, Mikro, Odoo ve Trendyol hesabını bağla; barkod etiketlerini bas."
                : "Upload your Excel sheet or connect Odoo/Shopify/Logo, then print barcode labels in one click.",
            },
            {
              step: "03",
              title: isTr ? "Telefonla Yönet & 3D İzle" : "Scan & Track Live in 3D",
              desc: isTr
                ? "Depocu telefonla giriş-çıkış yaptıkça 3D raflar canlı güncellensin; her sabah WhatsApp özeti cebine gelsin."
                : "Every phone scan updates your 3D racks in real time and sends a daily owner brief to your phone.",
            },
          ].map((item) => (
            <div key={item.step} className="rounded-2xl border border-zinc-200 bg-slate-50/60 p-6">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-950 font-mono text-xs font-bold text-white">
                {item.step}
              </span>
              <h3 className="mt-4 text-lg font-bold text-zinc-950">{item.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">{item.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 4 TURKEY SECTORS (A + B + C + D) */}
      <section id="sectors" className="border-y border-zinc-100 bg-slate-50/70 py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-600">
              {isTr ? "TÜRKİYE'DE 4 ANA SEKTÖR İÇİN ÖZEL HAZIRLANDI" : "BUILT FOR 4 CORE INDUSTRIES"}
            </p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-zinc-950">
              {isTr
                ? "İster 100 m² Esnaf Deposu, İster 10.000 m² Soğuk Hava veya E-Ticaret Merkezi"
                : "From 100 m² Stockrooms to High-Velocity Fulfillment & Cold Chain"}
            </h2>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-2">
            {SECTORS.map((sec) => (
              <div key={sec.tag} className="flex flex-col justify-between rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
                <div>
                  <span className="inline-block rounded-full bg-blue-50 px-2.5 py-0.5 font-mono text-[10px] font-bold tracking-wider text-blue-700">
                    {sec.tag}
                  </span>
                  <h3 className="mt-3 text-lg font-bold text-zinc-950">{sec.title}</h3>
                  <p className="mt-1.5 text-xs text-zinc-500">{sec.pain}</p>
                  <ul className="mt-4 space-y-2 text-sm text-zinc-700">
                    {sec.bullets.map((b) => (
                      <li key={b} className="flex items-start gap-2">
                        <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        <span>{b}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="mt-5 border-t border-zinc-100 pt-3">
                  <Link href="/register" className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-700">
                    {isTr ? "Bu sektörle ücretsiz başla" : "Start free with this sector"}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6 CORE FEATURES — CLEAR VALUE, ZERO BLOAT */}
      <section id="features" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-600">{isTr ? "ÖZELLİKLER" : "FEATURES"}</p>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-zinc-950">
            {isTr ? "Bir depo için gerçekten gerekli olan her şey" : "Everything a real warehouse actually needs"}
          </h2>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { icon: Package, title: isTr ? "Sade Stok Giriş & Çıkış" : "Simple Stock In & Out", desc: isTr ? "Sepet mantığıyla saniyeler içinde toplu stok girişi, çıkışı ve raf transferi yapın." : "Log multi-item receipts, issues, and bin transfers in seconds." },
            { icon: Box, title: isTr ? "Gerçekçi 3D Depo Haritası" : "Realistic 3D Warehouse Map", desc: isTr ? "İç ve dış görünüm, dolu/boş raflar, canlı hareket akışı ve tek tık raf çoğaltma." : "Interior & exterior views, live occupancy, and 1-click rack duplication." },
            { icon: ScanBarcode, title: isTr ? "Cep Telefonuyla Barkod" : "Smartphone Barcode Scanner", desc: isTr ? "İnternet kesilse bile çalışan mobil barkod okuyucu ve A4 / 80mm etiket basımı." : "Offline-capable mobile barcode scanning plus A4 & thermal label printing." },
            { icon: CalendarClock, title: isTr ? "SKT Haritası & FEFO Kilidi" : "Expiry Map & FEFO Lock", desc: isTr ? "SKT'si yaklaşan partiler 3D'de parlar; eski parti dururken yenisinin çıkışını engeller." : "Highlight expiring lots in 3D and prevent newer batches from shipping first." },
            { icon: MessageCircle, title: isTr ? "WhatsApp Özeti & PDF Rapor" : "WhatsApp Brief & PDF Report", desc: isTr ? "Tek tıkla patrona WhatsApp günlük özet, PDF analiz raporu ve Excel çıktısı alın." : "Share daily executive summaries via WhatsApp, PDF, or Excel in one click." },
            { icon: Plug, title: isTr ? "ERP & Pazaryeri Bağlantısı" : "ERP & Marketplace Sync", desc: isTr ? "Logo, Mikro, Odoo, Trendyol ve Shopify stoklarınızı 3D raflarınızla canlı eşitleyin." : "Sync inventory automatically with Odoo, Logo, Mikro, Trendyol, and Shopify." },
          ].map((f) => (
            <div key={f.title} className="rounded-2xl border border-zinc-200 bg-white p-6 transition hover:border-blue-200">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                <f.icon className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-bold text-zinc-950">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">{f.desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* TRANSPARENT TL PRICING */}
      <section id="pricing" className="border-t border-zinc-100 bg-slate-50/70 py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-blue-600">{isTr ? "ŞEFFAF FİYATLANDIRMA" : "TRANSPARENT PRICING"}</p>
              <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-zinc-950">
                {isTr ? "Gizli ücret yok. 14 gün ücretsiz deneyin." : "No hidden fees. Try free for 14 days."}
              </h2>
              <p className="mt-1.5 text-sm text-zinc-600">
                {isTr ? "Kredi kartı gerekmez. İlk kurulumu 1 saatte ekibimizle birlikte ücretsiz yapıyoruz." : "No credit card required. Free 1-hour guided setup included."}
              </p>
            </div>

            <div className="inline-flex rounded-xl border border-zinc-200 bg-white p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setAnnualBilling(false)}
                className={`rounded-lg px-3.5 py-1.5 transition ${!annualBilling ? "bg-zinc-950 text-white" : "text-zinc-600"}`}
              >
                {isTr ? "Aylık" : "Monthly"}
              </button>
              <button
                type="button"
                onClick={() => setAnnualBilling(true)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition ${annualBilling ? "bg-zinc-950 text-white" : "text-zinc-600"}`}
              >
                {isTr ? "Yıllık" : "Annual"}
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">-20%</span>
              </button>
            </div>
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-3">
            {PRICING_TR.map((tier) => (
              <div
                key={tier.name}
                className={`flex flex-col justify-between rounded-2xl border p-7 ${
                  tier.highlighted
                    ? "border-blue-600 bg-zinc-950 text-white shadow-xl shadow-blue-600/15"
                    : "border-zinc-200 bg-white text-zinc-950"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-lg font-bold">{tier.name}</h3>
                      <p className={`text-xs ${tier.highlighted ? "text-zinc-400" : "text-zinc-500"}`}>{tier.sub}</p>
                    </div>
                    {tier.highlighted && (
                      <span className="rounded-full bg-blue-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                        {isTr ? "En Popüler" : "Most Popular"}
                      </span>
                    )}
                  </div>

                  <p className="mt-5 font-mono text-4xl font-extrabold">
                    {(annualBilling ? tier.annual : tier.monthly).toLocaleString("tr-TR")} ₺
                    <span className={`text-sm font-normal ${tier.highlighted ? "text-zinc-400" : "text-zinc-500"}`}>
                      /ay
                    </span>
                  </p>
                  <p className={`mt-1.5 text-xs ${tier.highlighted ? "text-zinc-400" : "text-zinc-500"}`}>{tier.limits}</p>

                  <ul className="mt-6 space-y-2.5 text-sm">
                    {tier.features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check className={`mt-0.5 h-4 w-4 shrink-0 ${tier.highlighted ? "text-blue-400" : "text-emerald-600"}`} />
                        <span className={tier.highlighted ? "text-zinc-200" : "text-zinc-700"}>{f}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <Link
                  href="/register"
                  className={`mt-8 inline-flex h-11 w-full items-center justify-center rounded-xl text-sm font-bold transition ${
                    tier.highlighted
                      ? "bg-blue-600 text-white hover:bg-blue-500"
                      : "bg-zinc-950 text-white hover:bg-zinc-800"
                  }`}
                >
                  {isTr ? "14 Gün Ücretsiz Başla" : "Start 14-Day Free Trial"}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FINAL CTA BANNER */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="flex flex-col items-center justify-between gap-6 rounded-3xl bg-zinc-950 px-8 py-12 text-center text-white sm:flex-row sm:text-left">
          <div>
            <h2 className="text-2xl font-extrabold sm:text-3xl">
              {isTr ? "Deponuzu bugün kontrol altına alın." : "Take control of your warehouse today."}
            </h2>
            <p className="mt-2 text-sm text-zinc-400">
              {isTr
                ? "10 dakikada kendi deponuzu kurun veya hemen canlı 3D demoyu inceleyin."
                : "Set up your warehouse in 10 minutes or explore the live 3D demo right now."}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={handleLaunchDemo}
              disabled={demoLoading}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-bold text-white hover:bg-blue-500"
            >
              <Play className="h-4 w-4 fill-current" />
              {isTr ? "Canlı Demoyu Aç" : "Open Live Demo"}
            </button>
            <Link
              href="/register"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-white px-5 text-sm font-bold text-zinc-950 hover:bg-zinc-100"
            >
              {isTr ? "Ücretsiz Başla" : "Start Free"}
            </Link>
          </div>
        </div>
      </section>

      {/* CLEAN FOOTER */}
      <footer className="border-t border-zinc-200 bg-white py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
          <div className="flex items-center gap-3">
            <BayTwinLogo theme="light" size="sm" />
            <span className="text-xs text-zinc-500">
              {isTr ? "Sade, Hızlı ve 3D Görsel Depo Yönetimi" : "Simple, Fast 3D Warehouse Management"}
            </span>
          </div>
          <div className="flex items-center gap-4 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> {isTr ? "KVKK & Güvenli Bulut" : "Secure Cloud"}</span>
            <span className="inline-flex items-center gap-1"><FileText className="h-3.5 w-3.5" /> © {new Date().getFullYear()} BayTwin</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
