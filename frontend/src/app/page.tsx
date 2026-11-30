"use client";
import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Warehouse, Box, Brain, Cpu, Plug, ShieldCheck, Layers, ArrowRight,
  Play, Sparkles, CheckCircle2, Globe, BarChart3, Lock,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { SECTOR_LIST } from "@/lib/sector-templates";
import { useAuthStore, type User, type Organization } from "@/lib/auth-store";
import { api } from "@/lib/api";

interface AuthResponse {
  access_token: string;
  refresh_token: string;
  user: User;
  organizations: Organization[];
  active_organization_id: string | null;
}

const FEATURES = [
  {
    icon: Box,
    title: "Universal 3D Digital Twin Studio",
    desc: "Exterior-to-interior architectural 3D warehouse with InstancedMesh racks, 7-stage Package Journey, Follow Camera, heatmaps & 2D fallback.",
    color: "text-cyan-400",
  },
  {
    icon: Brain,
    title: "AI Warehouse Intelligence",
    desc: "Stockout forecasting, demand backtesting (MAE/MAPE), Z-score anomaly detection, cost optimization & human-approved purchase recommendations.",
    color: "text-blue-400",
  },
  {
    icon: Cpu,
    title: "Deterministic Fleet & What-If Sim",
    desc: "A* AMR fleet simulation, Explainable Fleet Manager, one-click fault injection, and multi-seed What-If scenarios that never touch live data.",
    color: "text-purple-400",
  },
  {
    icon: Layers,
    title: "Immutable Enterprise WMS",
    desc: "Append-only stock ledger, cycle counts, in-transit transfers, FEFO batches, barcode/QR scanning, OR-Tools aisle routing & unified approval queue.",
    color: "text-emerald-400",
  },
  {
    icon: Plug,
    title: "ERP Integration Hub",
    desc: "Connector pattern for SAP S/4HANA & EWM, Odoo JSON-2 API, Dynamics 365, Oracle Fusion SCM, REST webhooks & labeled sandbox validation.",
    color: "text-amber-400",
  },
  {
    icon: ShieldCheck,
    title: "Zero-Trust Multi-Tenant Security",
    desc: "Server-side tenant derivation, 8-role RBAC (26 permissions), Fernet secret encryption, encrypted backup/restore & audit trail redaction.",
    color: "text-rose-400",
  },
];

const PLANS = [
  { name: "Starter", price: "$199", desc: "1 warehouse · 10 users · 3D Twin & Core WMS" },
  { name: "Professional", price: "$599", desc: "5 warehouses · 40 users · AI Intelligence & OR-Tools", popular: true },
  { name: "Business", price: "$1,499", desc: "20 warehouses · 150 users · ERP Hub & Fleet Sim" },
  { name: "Enterprise", price: "Custom", desc: "Unlimited facilities · Dedicated SLA · Custom ERP/IoT" },
];

export default function LandingPage() {
  const router = useRouter();
  const { isAuthenticated, setAuth } = useAuthStore();
  const [demoLoading, setDemoLoading] = useState(false);
  const [selectedSector, setSelectedSector] = useState(SECTOR_LIST[0]);

  const launchDemo = async () => {
    setDemoLoading(true);
    try {
      await api.post("/demo/seed").catch(() => null);
      const data = await api.post<AuthResponse>("/auth/login", {
        email: "demo@warehousetwin.ai",
        password: "DemoPassword123!",
      });
      setAuth(data);
      router.push("/digital-twin");
    } catch {
      router.push("/login");
    } finally {
      setDemoLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060a14] text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 border-b border-slate-800/80 bg-[#060a14]/85 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-cyan-400 shadow-lg shadow-blue-500/20">
              <Warehouse className="h-5 w-5 text-white" />
            </div>
            <div>
              <span className="bg-gradient-to-r from-blue-400 to-cyan-300 bg-clip-text text-base font-bold tracking-tight text-transparent">
                WAREHOUSE TWIN AI
              </span>
              <span className="ml-2 hidden rounded bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-blue-300 sm:inline">
                V2.0 STUDIO
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-6 text-sm text-slate-300 md:flex">
            <a href="#features" className="hover:text-white">Platform</a>
            <a href="#sectors" className="hover:text-white">8 Sectors</a>
            <a href="#architecture" className="hover:text-white">Security</a>
            <a href="#pricing" className="hover:text-white">Pricing</a>
          </nav>

          <div className="flex items-center gap-2.5">
            {isAuthenticated ? (
              <>
                <Link href="/dashboard"><Button variant="outline" size="sm">Dashboard</Button></Link>
                <Link href="/digital-twin"><Button size="sm">Open 3D Studio <ArrowRight className="ml-1.5 h-4 w-4" /></Button></Link>
              </>
            ) : (
              <>
                <Link href="/login"><Button variant="ghost" size="sm">Sign In</Button></Link>
                <Link href="/register"><Button size="sm">Start Free Trial</Button></Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-800/60">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_rgba(56,189,248,0.16),_transparent_60%)]" />
        <div className="mx-auto grid max-w-7xl gap-12 px-6 py-20 lg:grid-cols-2 lg:items-center lg:py-28">
          <div className="space-y-6">
            <Badge variant="default" className="px-3 py-1 text-xs">
              <Sparkles className="mr-1.5 h-3.5 w-3.5" />
              Universal AI-Powered 3D Digital Twin &amp; Enterprise WMS
            </Badge>
            <h1 className="text-4xl font-extrabold leading-tight tracking-tight text-white sm:text-5xl lg:text-6xl">
              See Your Warehouse.{" "}
              <span className="bg-gradient-to-r from-blue-400 via-cyan-300 to-emerald-300 bg-clip-text text-transparent">
                Predict Everything.
              </span>{" "}
              Optimize Every Move.
            </h1>
            <p className="max-w-xl text-base leading-relaxed text-slate-400 sm:text-lg">
              Walk inside your live 3D facility, trace every parcel across 7 operational stages, forecast stockouts with explainable AI, and simulate layout or fleet changes before touching production.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Button size="lg" onClick={launchDemo} disabled={demoLoading} className="shadow-lg shadow-blue-600/25">
                <Play className="mr-2 h-4 w-4" />
                {demoLoading ? "Launching Demo Studio..." : "Launch Live 3D Demo"}
              </Button>
              <Link href="/register">
                <Button size="lg" variant="outline">
                  Create Workspace <ArrowRight className="ml-2 h-4 w-4" />
                </Button>
              </Link>
            </div>
            <div className="flex flex-wrap items-center gap-5 pt-2 text-xs text-slate-400">
              <span className="flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-emerald-400" />8 Industry Templates</span>
              <span className="flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-emerald-400" />SAP &amp; Odoo Ready</span>
              <span className="flex items-center gap-1.5"><CheckCircle2 className="h-4 w-4 text-emerald-400" />5 Languages (EN/TR/DE/ES/FR)</span>
            </div>
          </div>

          {/* Interactive Studio Preview Card */}
          <div className="relative">
            <div className="rounded-2xl border border-slate-700/80 bg-[#0d1225] p-5 shadow-2xl shadow-blue-950/50">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
                  <span className="font-mono text-xs text-cyan-300">DIGITAL TWIN STUDIO · V2.0</span>
                </div>
                <div className="flex gap-1.5 text-[10px]">
                  <Badge variant="default">EXPLORE</Badge>
                  <Badge variant="success">OPERATE</Badge>
                  <Badge variant="warning">SIMULATE</Badge>
                </div>
              </div>

              {/* Stylized Isometric Warehouse Preview */}
              <div className="relative my-4 flex h-64 flex-col justify-between overflow-hidden rounded-xl border border-slate-800 bg-gradient-to-br from-[#070b14] via-[#0c162d] to-[#081224] p-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="rounded bg-slate-900/80 px-2 py-1 font-mono text-cyan-300">WH-EU-CENTRAL · 80m × 50m</span>
                  <span className="rounded bg-amber-500/15 px-2 py-1 text-[11px] text-amber-300">7-Stage Package Journey</span>
                </div>

                {/* Isometric Rack Grid Visual */}
                <div className="mx-auto grid w-full max-w-md grid-cols-6 gap-2 py-3">
                  {[
                    "bg-emerald-500/80", "bg-emerald-500/60", "bg-yellow-500/80", "bg-blue-500/90", "bg-emerald-500/70", "bg-slate-700/60",
                    "bg-emerald-500/70", "bg-red-500/85", "bg-emerald-500/60", "bg-yellow-500/75", "bg-emerald-500/80", "bg-blue-500/85",
                    "bg-slate-700/60", "bg-emerald-500/75", "bg-emerald-500/80", "bg-emerald-500/65", "bg-yellow-500/80", "bg-emerald-500/70",
                  ].map((cls, i) => (
                    <div key={i} className={`h-8 rounded-md ${cls} shadow-inner transition-transform hover:scale-105`} />
                  ))}
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-300">
                  <span>OR-Tools Route: <b className="text-cyan-300">152.3 m</b></span>
                  <span>AI Copilot: <b className="text-emerald-300">Verified Live Data</b></span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="rounded-lg bg-slate-900/70 p-2.5">
                  <p className="text-lg font-bold text-white">20+</p>
                  <p className="text-[11px] text-slate-400">Enterprise Modules</p>
                </div>
                <div className="rounded-lg bg-slate-900/70 p-2.5">
                  <p className="text-lg font-bold text-cyan-400">50,000+</p>
                  <p className="text-[11px] text-slate-400">Instanced Locations</p>
                </div>
                <div className="rounded-lg bg-slate-900/70 p-2.5">
                  <p className="text-lg font-bold text-emerald-400">100%</p>
                  <p className="text-[11px] text-slate-400">Immutable Ledger</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Capabilities */}
      <section id="features" className="mx-auto max-w-7xl px-6 py-20">
        <div className="mb-12 max-w-2xl">
          <h2 className="text-3xl font-bold text-white">Built for Real Global Operations</h2>
          <p className="mt-2 text-slate-400">
            Every KPI, 3D rack color, forecast, and picking route is driven by authorized backend services — never static mockups.
          </p>
        </div>
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <Card key={f.title} className="transition-colors hover:border-blue-500/40">
              <CardContent className="space-y-3 p-6">
                <div className={`flex h-11 w-11 items-center justify-center rounded-xl bg-slate-800/80 ${f.color}`}>
                  <f.icon className="h-5 w-5" />
                </div>
                <h3 className="text-lg font-semibold text-white">{f.title}</h3>
                <p className="text-sm leading-relaxed text-slate-400">{f.desc}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* 8 Universal Sector Templates */}
      <section id="sectors" className="border-y border-slate-800/60 bg-[#080d1a]">
        <div className="mx-auto max-w-7xl px-6 py-20">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <h2 className="text-3xl font-bold text-white">One Studio. Eight Industries.</h2>
              <p className="mt-2 text-slate-400">
                Modular sector templates decouple industry workflows, sensors, and KPIs from the shared 3D Digital Twin core.
              </p>
            </div>
            <Badge variant="outline" className="text-xs"><Globe className="mr-1.5 h-3.5 w-3.5" />Extensible Template Registry</Badge>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {SECTOR_LIST.map((s) => {
              const active = selectedSector.id === s.id;
              return (
                <button
                  key={s.id}
                  onClick={() => setSelectedSector(s)}
                  className={`rounded-xl border p-4 text-left transition-all ${
                    active ? "border-blue-500 bg-blue-600/10" : "border-slate-800 bg-[#0d1225] hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white">{s.shortName}</span>
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: s.accentColor }} />
                  </div>
                  <p className="mt-1.5 text-xs text-slate-400">{s.description}</p>
                </button>
              );
            })}
          </div>

          <div className="mt-6 rounded-xl border border-slate-800 bg-[#0d1225] p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-bold text-white">{selectedSector.name} — 7-Stage Operational Flow</p>
                <p className="text-xs text-slate-400">Floors: {selectedSector.floors.join(" · ")} | Sensors: {selectedSector.sensorTypes.join(", ")}</p>
              </div>
              <Button size="sm" variant="outline" onClick={launchDemo}>Preview in 3D Studio</Button>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {selectedSector.workflows.map((wf, idx) => (
                <span key={wf} className="rounded-lg bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-200">
                  {idx + 1}. {wf}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Enterprise Security & Architecture */}
      <section id="architecture" className="mx-auto max-w-7xl px-6 py-16">
        <div className="grid gap-6 rounded-2xl border border-slate-800 bg-[#0d1225] p-8 md:grid-cols-3">
          <div className="space-y-2">
            <Lock className="h-6 w-6 text-cyan-400" />
            <h3 className="font-semibold text-white">Audited Multi-Tenant Isolation</h3>
            <p className="text-sm text-slate-400">Every API &amp; WebSocket frame validates server-side membership, RBAC permissions, and tenant-scoped idempotency.</p>
          </div>
          <div className="space-y-2">
            <BarChart3 className="h-6 w-6 text-emerald-400" />
            <h3 className="font-semibold text-white">Verified Data Integrity</h3>
            <p className="text-sm text-slate-400">Optimistic locking, append-only movement ledger, Fernet encrypted backups, and verified restore checks.</p>
          </div>
          <div className="space-y-2">
            <Warehouse className="h-6 w-6 text-blue-400" />
            <h3 className="font-semibold text-white">Production Docker &amp; CI</h3>
            <p className="text-sm text-slate-400">PostgreSQL 16 + PostGIS, Redis 7, Celery, MinIO, Nginx TLS reverse proxy, and automated GitHub Actions CI.</p>
          </div>
        </div>
      </section>

      {/* Pricing */}
      <section id="pricing" className="mx-auto max-w-7xl px-6 py-16">
        <h2 className="text-center text-3xl font-bold text-white">Transparent Global Pricing</h2>
        <p className="mt-2 text-center text-sm text-slate-400">Start with a 14-day free trial. Upgrade or scale anytime.</p>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PLANS.map((p) => (
            <Card key={p.name} className={p.popular ? "border-blue-500 shadow-lg shadow-blue-600/10" : ""}>
              <CardContent className="flex h-full flex-col justify-between space-y-5 p-6">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="font-semibold text-white">{p.name}</h3>
                    {p.popular && <Badge variant="default">Popular</Badge>}
                  </div>
                  <p className="text-3xl font-bold text-white">{p.price}<span className="text-xs font-normal text-slate-400">{p.price !== "Custom" ? "/mo" : ""}</span></p>
                  <p className="text-xs text-slate-400">{p.desc}</p>
                </div>
                <Link href="/register">
                  <Button className="w-full" variant={p.popular ? "default" : "outline"}>Get Started</Button>
                </Link>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-slate-800/80 py-8 text-center text-xs text-slate-500">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6">
          <span>© {new Date().getFullYear()} WAREHOUSE TWIN AI — Universal Digital Twin &amp; Intelligence Platform.</span>
          <div className="flex gap-4">
            <Link href="/login" className="hover:text-slate-300">Sign In</Link>
            <Link href="/register" className="hover:text-slate-300">Sign Up</Link>
            <Link href="/digital-twin" className="hover:text-slate-300">3D Studio</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
