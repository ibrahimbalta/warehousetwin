"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Box,
  Check,
  FileText,
  Globe,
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
import { useLocaleStore, LOCALE_LABELS, type Locale } from "@/lib/i18n";
import { HOME_COPY } from "@/lib/home-i18n";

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
  { code: "A-02", zone: "Oto Yedek Parça", sku: "OTO-FILTRE-02", name: "Mann Yağ Filtresi W712", qty: 8, capacity: 120, status: "low", badge: "Kritik" },
  { code: "A-03", zone: "Hırdavat & KOBİ", sku: "KOBI-BANT-45", name: "Akrilik Koli Bandı 45mm", qty: 320, capacity: 400, status: "ok", badge: "Normal" },
  { code: "B-01", zone: "Soğuk Zincir (+4°C)", sku: "GIDA-SUT-1L", name: "Pastörize Günlük Süt 1L", qty: 180, capacity: 240, status: "expiry", badge: "SKT: 9g" },
  { code: "B-02", zone: "Soğuk Zincir (+4°C)", sku: "GIDA-KASAR-1K", name: "Taze Kaşar Peyniri 1kg", qty: 95, capacity: 150, status: "ok", badge: "Normal" },
  { code: "B-03", zone: "E-Ticaret & Tekstil", sku: "ET-TSHIRT-L", name: "Pamuklu Oversize Tişört (L)", qty: 210, capacity: 250, status: "ok", badge: "Hızlı" },
  { code: "C-01", zone: "E-Ticaret & Tekstil", sku: "ET-KARGO-3040", name: "Kargo Poşeti 30x40 (100lü)", qty: 12, capacity: 200, status: "low", badge: "Kritik" },
  { code: "C-02", zone: "Toptan Dağıtım", sku: "KOBI-STREC-300", name: "Palet Streç Film 300m", qty: 84, capacity: 160, status: "ok", badge: "Normal" },
];

const FEATURE_ICONS = [Package, Box, ScanBarcode, CalendarClock, MessageCircle, Plug];

export default function LandingPage() {
  const router = useRouter();
  const { user, hydrate, setAuth } = useAuthStore();
  const { locale, setLocale } = useLocaleStore();
  const copy = HOME_COPY[locale] ?? HOME_COPY.tr;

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
      setDemoError(copy.hero.demoWaking);
      setDemoLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-zinc-900 antialiased selection:bg-blue-600 selection:text-white">
      {/* CLEAN STICKY NAVBAR WITH ALL 6 GLOBAL LANGUAGES */}
      <header className="sticky top-0 z-50 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2">
            <BayTwinLogo theme="light" size="sm" />
          </Link>

          <nav className="hidden items-center gap-7 text-sm font-medium text-zinc-600 md:flex">
            <a href="#how" className="transition hover:text-zinc-950">{copy.nav.how}</a>
            <a href="#sectors" className="transition hover:text-zinc-950">{copy.nav.sectors}</a>
            <a href="#features" className="transition hover:text-zinc-950">{copy.nav.features}</a>
            <a href="#pricing" className="transition hover:text-zinc-950">{copy.nav.pricing}</a>
          </nav>

          <div className="flex items-center gap-2">
            <div className="relative flex items-center rounded-lg border border-zinc-200 bg-white px-2">
              <Globe className="h-3.5 w-3.5 text-zinc-500" />
              <select
                aria-label="Language"
                value={locale}
                onChange={(e) => setLocale(e.target.value as Locale)}
                className="h-8 cursor-pointer bg-transparent pl-1 pr-1 text-xs font-semibold text-zinc-700 outline-none"
              >
                {(Object.keys(LOCALE_LABELS) as Locale[]).map((code) => (
                  <option key={code} value={code}>
                    {LOCALE_LABELS[code]}
                  </option>
                ))}
              </select>
            </div>
            {user ? (
              <Link
                href="/digital-twin"
                className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-zinc-950 px-4 text-xs font-semibold text-white hover:bg-zinc-800"
              >
                {copy.nav.openApp}
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="hidden h-9 items-center rounded-xl px-3 text-xs font-semibold text-zinc-700 hover:bg-zinc-100 sm:inline-flex"
                >
                  {copy.nav.signIn}
                </Link>
                <Link
                  href="/register"
                  className="inline-flex h-9 items-center rounded-xl bg-zinc-950 px-4 text-xs font-semibold text-white transition hover:bg-zinc-800"
                >
                  {copy.nav.startFree}
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* HERO SECTION */}
      <section className="relative overflow-hidden border-b border-zinc-100 bg-gradient-to-b from-slate-50/90 to-white">
        <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-16 sm:px-6 lg:grid-cols-12 lg:py-24">
          <div className="space-y-6 lg:col-span-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50/80 px-3 py-1 text-xs font-semibold text-blue-700">
              <Sparkles className="h-3.5 w-3.5" />
              {copy.hero.badge}
            </div>

            <h1 className="text-4xl font-extrabold leading-[1.1] tracking-tight text-zinc-950 sm:text-5xl">
              {copy.hero.titleLead}{" "}
              <span className="text-blue-600">{copy.hero.titleAccent}</span>
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-zinc-600">{copy.hero.subtitle}</p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <button
                type="button"
                onClick={handleLaunchDemo}
                disabled={demoLoading}
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-blue-600 px-6 text-sm font-bold text-white shadow-lg shadow-blue-600/20 transition hover:bg-blue-700 disabled:opacity-70"
              >
                {demoLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4 fill-current" />}
                {copy.hero.demoCta}
              </button>
              <Link
                href="/register"
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-zinc-300 bg-white px-6 text-sm font-semibold text-zinc-900 transition hover:bg-zinc-50"
              >
                {copy.hero.trialCta}
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>

            {demoError && <p className="text-xs font-medium text-amber-700">{demoError}</p>}

            <div className="grid grid-cols-3 gap-4 border-t border-zinc-200 pt-6">
              <div>
                <p className="text-2xl font-extrabold text-zinc-950">{copy.hero.m1Val}</p>
                <p className="mt-0.5 text-xs text-zinc-500">{copy.hero.m1Label}</p>
              </div>
              <div>
                <p className="text-2xl font-extrabold text-emerald-600">{copy.hero.m2Val}</p>
                <p className="mt-0.5 text-xs text-zinc-500">{copy.hero.m2Label}</p>
              </div>
              <div>
                <p className="text-2xl font-extrabold text-blue-600">{copy.hero.m3Val}</p>
                <p className="mt-0.5 text-xs text-zinc-500">{copy.hero.m3Label}</p>
              </div>
            </div>
          </div>

          {/* Right Column — Interactive Rack Preview */}
          <div className="lg:col-span-6">
            <div className="rounded-2xl border border-zinc-200 bg-white p-5 shadow-2xl shadow-zinc-900/10">
              <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
                <div>
                  <p className="text-xs font-bold text-zinc-900">{copy.preview.hubTitle}</p>
                  <p className="text-[11px] text-zinc-500">{copy.preview.hubHint}</p>
                </div>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700">
                  <span className="h-2 w-2 rounded-full bg-emerald-500" />
                  {copy.preview.liveSync}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2 text-xs">
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-2.5">
                  <span className="flex items-center gap-1 text-[10px] font-semibold text-emerald-700">
                    <ArrowDownToLine className="h-3 w-3" /> {copy.preview.todayIn}
                  </span>
                  <p className="mt-0.5 text-base font-bold text-emerald-900">+340</p>
                </div>
                <div className="rounded-xl border border-blue-100 bg-blue-50/60 p-2.5">
                  <span className="flex items-center gap-1 text-[10px] font-semibold text-blue-700">
                    <ArrowUpFromLine className="h-3 w-3" /> {copy.preview.todayOut}
                  </span>
                  <p className="mt-0.5 text-base font-bold text-blue-900">-215</p>
                </div>
                <div className="rounded-xl border border-red-100 bg-red-50/60 p-2.5">
                  <span className="flex items-center gap-1 text-[10px] font-semibold text-red-700">
                    <AlertTriangle className="h-3 w-3" /> {copy.preview.alerts}
                  </span>
                  <p className="mt-0.5 text-base font-bold text-red-900">{copy.preview.alertSummary}</p>
                </div>
              </div>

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
                        <span className="font-mono text-[10px] text-zinc-500">{pct}%</span>
                      </div>
                      <p className="mt-1 truncate text-[10px] text-zinc-600">{r.name}</p>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200">
                        <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                      </div>
                    </button>
                  );
                })}
              </div>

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
                    <span className="text-zinc-400">/ {selectedRack.capacity} {copy.preview.unitsLabel}</span>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ECOSYSTEM STRIP */}
      <section className="border-b border-zinc-100 bg-white py-8">
        <div className="mx-auto max-w-6xl px-4 text-center sm:px-6">
          <p className="text-xs font-semibold uppercase tracking-wider text-zinc-400">{copy.ecosystem}</p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 text-sm font-bold text-zinc-500">
            {["Logo", "Mikro", "Odoo", "Trendyol", "Shopify", "WooCommerce", "Excel / CSV", "GİB e-İrsaliye"].map((b) => (
              <span key={b} className="transition hover:text-zinc-900">{b}</span>
            ))}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-600">{copy.how.eyebrow}</p>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-zinc-950">{copy.how.title}</h2>
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-3">
          {copy.how.steps.map(([step, title, desc]) => (
            <div key={step} className="rounded-2xl border border-zinc-200 bg-slate-50/60 p-6">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-zinc-950 font-mono text-xs font-bold text-white">
                {step}
              </span>
              <h3 className="mt-4 text-lg font-bold text-zinc-950">{title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">{desc}</p>
            </div>
          ))}
        </div>
      </section>

      {/* 4 SECTORS */}
      <section id="sectors" className="border-y border-zinc-100 bg-slate-50/70 py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-600">{copy.sectors.eyebrow}</p>
            <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-zinc-950">{copy.sectors.title}</h2>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-2">
            {copy.sectors.items.map((sec) => (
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
                    {copy.sectors.cta}
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6 CORE FEATURES */}
      <section id="features" className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <div className="max-w-2xl">
          <p className="text-xs font-bold uppercase tracking-wider text-blue-600">{copy.features.eyebrow}</p>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-zinc-950">{copy.features.title}</h2>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {copy.features.items.map(([title, desc], idx) => {
            const Icon = FEATURE_ICONS[idx % FEATURE_ICONS.length];
            return (
              <div key={title} className="rounded-2xl border border-zinc-200 bg-white p-6 transition hover:border-blue-200">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-bold text-zinc-950">{title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-zinc-600">{desc}</p>
              </div>
            );
          })}
        </div>
      </section>

      {/* TRANSPARENT PRICING */}
      <section id="pricing" className="border-t border-zinc-100 bg-slate-50/70 py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-blue-600">{copy.pricing.eyebrow}</p>
              <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-zinc-950">{copy.pricing.title}</h2>
              <p className="mt-1.5 text-sm text-zinc-600">{copy.pricing.subtitle}</p>
            </div>

            <div className="inline-flex rounded-xl border border-zinc-200 bg-white p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setAnnualBilling(false)}
                className={`rounded-lg px-3.5 py-1.5 transition ${!annualBilling ? "bg-zinc-950 text-white" : "text-zinc-600"}`}
              >
                {copy.pricing.monthly}
              </button>
              <button
                type="button"
                onClick={() => setAnnualBilling(true)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 transition ${annualBilling ? "bg-zinc-950 text-white" : "text-zinc-600"}`}
              >
                {copy.pricing.annual}
                <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">-20%</span>
              </button>
            </div>
          </div>

          <div className="mt-10 grid gap-6 lg:grid-cols-3">
            {copy.pricing.tiers.map((tier) => (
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
                        {copy.pricing.popular}
                      </span>
                    )}
                  </div>

                  <p className="mt-5 font-mono text-4xl font-extrabold">
                    {copy.pricing.currencySymbol === "₺"
                      ? `${(annualBilling ? tier.annual : tier.monthly).toLocaleString("tr-TR")} ₺`
                      : `${copy.pricing.currencySymbol}${annualBilling ? tier.annual : tier.monthly}`}
                    <span className={`text-sm font-normal ${tier.highlighted ? "text-zinc-400" : "text-zinc-500"}`}>
                      {copy.pricing.perMonth}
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
                  {copy.pricing.cta}
                </Link>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FINAL CTA */}
      <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
        <div className="flex flex-col items-center justify-between gap-6 rounded-3xl bg-zinc-950 px-8 py-12 text-center text-white sm:flex-row sm:text-left">
          <div>
            <h2 className="text-2xl font-extrabold sm:text-3xl">{copy.finalCta.title}</h2>
            <p className="mt-2 text-sm text-zinc-400">{copy.finalCta.subtitle}</p>
          </div>
          <div className="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={handleLaunchDemo}
              disabled={demoLoading}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-bold text-white hover:bg-blue-500"
            >
              <Play className="h-4 w-4 fill-current" />
              {copy.finalCta.demo}
            </button>
            <Link
              href="/register"
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-white px-5 text-sm font-bold text-zinc-950 hover:bg-zinc-100"
            >
              {copy.finalCta.start}
            </Link>
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="border-t border-zinc-200 bg-white py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
          <div className="flex items-center gap-3">
            <BayTwinLogo theme="light" size="sm" />
            <span className="text-xs text-zinc-500">{copy.footer.tagline}</span>
          </div>
          <div className="flex items-center gap-4 text-xs text-zinc-500">
            <span className="inline-flex items-center gap-1"><ShieldCheck className="h-3.5 w-3.5 text-emerald-600" /> {copy.footer.security}</span>
            <span className="inline-flex items-center gap-1"><FileText className="h-3.5 w-3.5" /> © {new Date().getFullYear()} BayTwin</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
