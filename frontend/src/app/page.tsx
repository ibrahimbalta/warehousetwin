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
  ScanBarcode,
  ShieldCheck,
  Layers,
  GitBranch,
  Cpu,
  Terminal,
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
    summary: "Single facility, full immutable WMS ledger, and 3D digital twin.",
    limits: "1 facility · 10 users · 1,000 AI queries/mo",
    features: ["Interactive 3D Facility Studio", "RF Barcode Scanner & ZPL Print", "Cycle Counts & FEFO Batches", "CSV / Excel Bulk Import"],
    highlighted: false,
  },
  {
    name: "Growth",
    monthly: 399,
    annual: 319,
    summary: "Multi-site operations with OR-Tools routing and ERP connectors.",
    limits: "5 facilities · 35 users · 5,000 AI queries/mo",
    features: ["Everything in Starter", "In-Transit Multi-Site Transfers", "OR-Tools Pick Route Optimization", "SAP, Odoo & REST Connectors"],
    highlighted: false,
  },
  {
    name: "Business",
    monthly: 899,
    annual: 719,
    summary: "Predictive AI, deterministic fleet simulation, and governance.",
    limits: "15 facilities · 100 users · 20,000 AI queries/mo",
    features: ["Everything in Growth", "Multi-Seed What-If Simulation", "Demand Forecast & Anomaly Engine", "Unified Approval Queue & Audit Trail"],
    highlighted: true,
  },
  {
    name: "Enterprise",
    monthly: 1999,
    annual: 1599,
    summary: "Dedicated cloud or VPC deployment with custom SLAs and SSO.",
    limits: "Unlimited facilities · Custom users · Dedicated SLA",
    features: ["Everything in Business", "SAML 2.0 / OIDC Enterprise SSO", "Dedicated PostGIS & MQTT Cluster", "24/7 Solutions Engineering"],
    highlighted: false,
  },
];

export default function HomePage() {
  const router = useRouter();
  const { user, hydrate, setAuth } = useAuthStore();
  const [hydrated, setHydrated] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoError, setDemoError] = useState("");
  const [selectedBay, setSelectedBay] = useState<PreviewBay>(PREVIEW_BAYS[1]);
  const [studioMode, setStudioMode] = useState<"explore" | "operate" | "simulate">("explore");
  const [billingAnnual, setBillingAnnual] = useState(true);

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
      setDemoError("Demo backend is currently offline. Sign in with an existing account or start the API server.");
      setDemoLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-white text-zinc-950 selection:bg-blue-600 selection:text-white">
      {/* Top Navigation */}
      <header className="sticky top-0 z-50 border-b border-zinc-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-[1200px] items-center justify-between px-6">
          <Link href="/" aria-label="BayTwin Home">
            <BayTwinLogo theme="light" size="md" />
          </Link>

          <nav className="hidden items-center gap-8 text-[13.5px] font-medium text-zinc-600 md:flex">
            <a href="#platform" className="transition-colors hover:text-zinc-950">Platform</a>
            <a href="#industries" className="transition-colors hover:text-zinc-950">Industries</a>
            <a href="#architecture" className="transition-colors hover:text-zinc-950">Architecture</a>
            <a href="#pricing" className="transition-colors hover:text-zinc-950">Pricing</a>
          </nav>

          <div className="flex items-center gap-2.5">
            {hydrated && user ? (
              <>
                <Link
                  href="/dashboard"
                  className="rounded-md px-3.5 py-2 text-[13.5px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950"
                >
                  Dashboard
                </Link>
                <Link
                  href="/digital-twin"
                  className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-3.5 py-2 text-[13.5px] font-medium text-white transition-colors hover:bg-zinc-800"
                >
                  Open Studio
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </>
            ) : (
              <>
                <Link
                  href="/login"
                  className="rounded-md px-3.5 py-2 text-[13.5px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 hover:text-zinc-950"
                >
                  Sign in
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center gap-1.5 rounded-md bg-zinc-950 px-4 py-2 text-[13.5px] font-medium text-white transition-colors hover:bg-zinc-800"
                >
                  Start free trial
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
              BayTwin 2.0 · Universal 3D Digital Twin &amp; WMS
            </div>

            <h1 className="text-4xl font-semibold tracking-[-0.035em] text-zinc-950 sm:text-6xl sm:leading-[1.05]">
              Spatial operations for physical facilities.
            </h1>

            <p className="mt-6 max-w-2xl text-[17px] leading-relaxed text-zinc-600 sm:text-lg">
              BayTwin connects your 3D facility twin, immutable inventory ledger, RF barcode floor operations, and
              deterministic fleet simulation in one system—built for logistics, manufacturing, and cold chain teams.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleLaunchDemo}
                disabled={demoLoading}
                className="inline-flex h-11 items-center gap-2 rounded-md bg-zinc-950 px-5 text-sm font-medium text-white shadow-sm transition hover:bg-zinc-800 disabled:opacity-60"
              >
                {demoLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-3.5 w-3.5 fill-current" />}
                {demoLoading ? "Preparing live workspace..." : "Launch interactive 3D demo"}
              </button>

              <Link
                href="/register"
                className="inline-flex h-11 items-center gap-2 rounded-md border border-zinc-300 bg-white px-5 text-sm font-medium text-zinc-900 shadow-sm transition hover:bg-zinc-50"
              >
                Create free workspace
                <ArrowRight className="h-4 w-4 text-zinc-500" />
              </Link>
            </div>

            {demoError && <p className="mt-3 text-xs font-medium text-red-600">{demoError}</p>}
          </motion.div>

          {/* Interactive Product Frame (High-Contrast Dark Studio inside Light Editorial Shell) */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.1, ease: "easeOut" }}
            className="mt-14 overflow-hidden rounded-xl border border-zinc-300 bg-[#0b0e14] text-zinc-100 shadow-2xl shadow-zinc-950/15"
          >
            {/* Window Chrome */}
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
                {(["explore", "operate", "simulate"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setStudioMode(m)}
                    className={`rounded px-2.5 py-1 font-medium capitalize transition ${
                      studioMode === m ? "bg-zinc-800 text-white" : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive Bay Grid + Inspector */}
            <div className="grid lg:grid-cols-12">
              <div className="border-b border-zinc-800 p-6 lg:col-span-8 lg:border-b-0 lg:border-r">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">
                      Interactive Facility Floor · Click any bay to inspect
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-500">
                      {studioMode === "explore" && "3D spatial inspection · Real bin occupancy & rack health"}
                      {studioMode === "operate" && "Live ledger view · Inbound staging, pick waves & cold-chain thresholds"}
                      {studioMode === "simulate" && "What-If mode · Deterministic A* fleet routing (+20% peak volume)"}
                    </p>
                  </div>
                  <span className="rounded border border-zinc-700 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] text-zinc-300">
                    12 BAYS · 4,824 UNITS
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  {PREVIEW_BAYS.map((bay) => {
                    const active = selectedBay.code === bay.code;
                    const barColor =
                      bay.status === "attention"
                        ? "bg-amber-500"
                        : bay.status === "high"
                          ? "bg-blue-500"
                          : "bg-emerald-500";
                    return (
                      <button
                        key={bay.code}
                        type="button"
                        onClick={() => setSelectedBay(bay)}
                        className={`group rounded-lg border p-3 text-left transition ${
                          active
                            ? "border-blue-500 bg-blue-500/10"
                            : "border-zinc-800 bg-zinc-900/70 hover:border-zinc-700 hover:bg-zinc-900"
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

              {/* Right Inspector */}
              <div className="flex flex-col justify-between bg-[#0e121b] p-6 lg:col-span-4">
                <div>
                  <div className="flex items-center justify-between border-b border-zinc-800 pb-3">
                    <div>
                      <p className="font-mono text-[11px] uppercase tracking-wider text-zinc-500">Selected Bay</p>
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
                      {selectedBay.status === "attention" ? "Temp Alert" : selectedBay.status === "high" ? "Near Capacity" : "Optimal"}
                    </span>
                  </div>

                  <dl className="mt-4 space-y-3 text-xs">
                    <div className="flex justify-between">
                      <dt className="text-zinc-500">Zone</dt>
                      <dd className="font-medium text-zinc-200">{selectedBay.zone}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-zinc-500">Primary SKU</dt>
                      <dd className="font-mono text-blue-400">{selectedBay.sku}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-zinc-500">Item</dt>
                      <dd className="font-medium text-zinc-200">{selectedBay.item}</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-zinc-500">On-Hand Ledger</dt>
                      <dd className="font-mono font-medium text-white">{selectedBay.units} units</dd>
                    </div>
                    <div className="flex justify-between">
                      <dt className="text-zinc-500">Sensor Reading</dt>
                      <dd className="font-mono text-zinc-200">{selectedBay.temp}</dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-6 border-t border-zinc-800 pt-4">
                  <button
                    type="button"
                    onClick={handleLaunchDemo}
                    className="flex w-full items-center justify-center gap-2 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-medium text-white transition hover:bg-blue-500"
                  >
                    Open full 3D WebGL scene
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Architectural Spec Strip */}
      <section className="border-b border-zinc-200 bg-white">
        <div className="mx-auto grid max-w-[1200px] grid-cols-2 divide-x divide-y divide-zinc-200 sm:grid-cols-4 sm:divide-y-0">
          {[
            { value: "8 Sectors", label: "Pre-configured facility blueprints" },
            { value: "Append-Only", label: "Optimistically locked stock ledger" },
            { value: "OR-Tools + A*", label: "Aisle-aware pick & fleet routing" },
            { value: "ZPL II & RF", label: "Native barcode & thermal printing" },
          ].map((item) => (
            <div key={item.value} className="px-6 py-7">
              <div className="text-lg font-semibold tracking-tight text-zinc-950">{item.value}</div>
              <div className="mt-1 text-xs text-zinc-500">{item.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Core Platform Capabilities (Asymmetric Editorial Grid) */}
      <section id="platform" className="border-b border-zinc-200 bg-white py-24">
        <div className="mx-auto max-w-[1200px] px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-600">Platform</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-zinc-950 sm:text-4xl">
              Built for operators who run real floors, not spreadsheets.
            </h2>
            <p className="mt-3 text-base text-zinc-600">
              Every module shares one multi-tenant ledger—so a barcode scan on the dock updates the 3D twin, ERP sync,
              and demand forecast in real time.
            </p>
          </div>

          <div className="mt-12 grid gap-6 lg:grid-cols-12">
            {/* Large Left Card */}
            <div className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-[#fafafa] p-7 lg:col-span-7">
              <div>
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-900">
                  <Layers className="h-4 w-4" />
                </div>
                <h3 className="mt-5 text-xl font-semibold tracking-tight text-zinc-950">
                  Universal 3D Digital Twin Studio
                </h3>
                <p className="mt-2 max-w-xl text-sm leading-relaxed text-zinc-600">
                  Transition seamlessly from exterior yard and loading docks to interior racks, aisles, and heatmaps.
                  Inspect any bin, track 7-stage package journeys, or test +20% peak volume before committing physical
                  changes.
                </p>
              </div>
              <div className="mt-8 grid grid-cols-3 gap-3 border-t border-zinc-200 pt-5 text-xs">
                <div>
                  <span className="font-mono font-semibold text-zinc-950">Exterior ↔ Interior</span>
                  <p className="mt-0.5 text-zinc-500">Smooth camera choreography</p>
                </div>
                <div>
                  <span className="font-mono font-semibold text-zinc-950">Truthful Telemetry</span>
                  <p className="mt-0.5 text-zinc-500">Live badges only on real IoT</p>
                </div>
                <div>
                  <span className="font-mono font-semibold text-zinc-950">2D SVG Fallback</span>
                  <p className="mt-0.5 text-zinc-500">Works on low-power tablets</p>
                </div>
              </div>
            </div>

            {/* Right Card */}
            <div className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-7 lg:col-span-5">
              <div>
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-[#fafafa] text-zinc-900">
                  <ScanBarcode className="h-4 w-4" />
                </div>
                <h3 className="mt-5 text-xl font-semibold tracking-tight text-zinc-950">
                  Handheld RF Scanner &amp; ZPL Printing
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                  Zero-latency lookup for SKUs, bin codes, and serial numbers using USB or Bluetooth scanners. Post
                  putaway, pick, and cycle-count variances directly to the ledger and output Zebra ZPL II thermal labels.
                </p>
              </div>
              <div className="mt-6 rounded-lg border border-zinc-200 bg-zinc-950 p-3.5 font-mono text-[11px] text-zinc-300">
                <span className="text-zinc-500">^XA</span> · ^FO40,30^FDBAYTWIN^FS · ^BCN,80,Y^FD<span className="text-blue-400">BT-4091</span>^FS ·{" "}
                <span className="text-zinc-500">^XZ</span>
              </div>
            </div>

            {/* Bottom 3 Cards */}
            <div className="rounded-xl border border-zinc-200 bg-white p-7 lg:col-span-4">
              <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-[#fafafa] text-zinc-900">
                <GitBranch className="h-4 w-4" />
              </div>
              <h3 className="mt-5 text-base font-semibold text-zinc-950">Enterprise WMS V2.0</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                FEFO batch &amp; expiry prioritization, cycle-count reconciliation, inter-warehouse in-transit transfers,
                ABC classification, and dead-stock capital reports.
              </p>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-7 lg:col-span-4">
              <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-[#fafafa] text-zinc-900">
                <Cpu className="h-4 w-4" />
              </div>
              <h3 className="mt-5 text-base font-semibold text-zinc-950">AI Intelligence &amp; Governance</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                75/25 backtested demand forecasts, Z-score anomaly detection, and human-approved purchase order
                recommendations routed through a unified approval queue.
              </p>
            </div>

            <div className="rounded-xl border border-zinc-200 bg-white p-7 lg:col-span-4">
              <div className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-zinc-200 bg-[#fafafa] text-zinc-900">
                <Terminal className="h-4 w-4" />
              </div>
              <h3 className="mt-5 text-base font-semibold text-zinc-950">ERP, REST &amp; IoT Hub</h3>
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                Native connector framework for SAP S/4HANA, Odoo JSON-2, Dynamics 365, Oracle SCM, and MQTT/HTTP sensor
                ingestion with labeled sandbox testing.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 8-Industry Architecture (Radix UI Tabs) */}
      <section id="industries" className="border-b border-zinc-200 bg-[#fafafa] py-24">
        <div className="mx-auto max-w-[1200px] px-6">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-600">Industries</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-zinc-950 sm:text-4xl">
              One spatial engine. Eight industry templates.
            </h2>
            <p className="mt-3 text-base text-zinc-600">
              Switch facility blueprints without rewriting the 3D kernel—each template adapts zones, KPIs, telemetry
              sensors, and operational workflows.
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
                <div className="grid gap-6 rounded-xl border border-zinc-200 bg-white p-7 lg:grid-cols-12">
                  <div className="lg:col-span-5">
                    <span className="font-mono text-[11px] uppercase tracking-wider text-blue-600">
                      {sector.shortName} Blueprint
                    </span>
                    <h3 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-950">{sector.name}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-zinc-600">{sector.description}</p>

                    <div className="mt-6">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        Tracked KPIs &amp; Telemetry
                      </p>
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {sector.kpiDefinitions.map((kpi) => (
                          <span
                            key={kpi}
                            className="rounded border border-zinc-200 bg-[#fafafa] px-2.5 py-1 text-xs font-medium text-zinc-700"
                          >
                            {kpi}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="border-t border-zinc-200 pt-6 lg:col-span-7 lg:border-l lg:border-t-0 lg:pl-7 lg:pt-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Operational Workflow Stages
                    </p>
                    <ol className="mt-4 grid gap-2.5 sm:grid-cols-2">
                      {sector.workflows.map((stage, idx) => (
                        <li
                          key={stage}
                          className="flex items-center gap-3 rounded-lg border border-zinc-200 bg-[#fafafa] px-3.5 py-2.5 text-sm text-zinc-800"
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
      <section id="architecture" className="border-b border-zinc-200 bg-white py-24">
        <div className="mx-auto grid max-w-[1200px] gap-12 px-6 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-600">Security &amp; Engineering</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-zinc-950">
              Engineered for strict enterprise compliance.
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-zinc-600">
              Tenant context is always derived server-side, stock mutations are idempotent and optimistically locked,
              and every administrative action is written to an immutable audit log.
            </p>
            <div className="mt-6 inline-flex items-center gap-2 rounded-md border border-zinc-200 bg-[#fafafa] px-3.5 py-2 text-xs font-medium text-zinc-700">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Verified against 83 automated security, concurrency &amp; integration tests
            </div>
          </div>

          <div className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 lg:col-span-7">
            {[
              ["Tenant Isolation", "Server-side org scoping, composite tenant-scoped idempotency keys, zero cross-tenant leakage."],
              ["Authentication & RBAC", "Rotating JWT refresh tokens, TOTP 2FA/MFA, brute-force lockout, 8 roles & 26 permissions."],
              ["Data Integrity", "Append-only stock ledger with optimistic locking (HTTP 409 conflict guard) and Fernet-encrypted backups."],
              ["Real-Time Sync", "Authenticated WebSocket FULL/DELTA streaming, live notification counters, and 5-locale i18n (EN/TR/DE/ES/FR)."],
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
      <section id="pricing" className="border-b border-zinc-200 bg-[#fafafa] py-24">
        <div className="mx-auto max-w-[1200px] px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-600">Pricing</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-[-0.03em] text-zinc-950 sm:text-4xl">
                Transparent plans that scale per facility.
              </h2>
            </div>

            <div className="inline-flex rounded-md border border-zinc-300 bg-white p-1 text-xs font-medium">
              <button
                type="button"
                onClick={() => setBillingAnnual(false)}
                className={`rounded px-3 py-1.5 transition ${!billingAnnual ? "bg-zinc-950 text-white" : "text-zinc-600"}`}
              >
                Monthly
              </button>
              <button
                type="button"
                onClick={() => setBillingAnnual(true)}
                className={`rounded px-3 py-1.5 transition ${billingAnnual ? "bg-zinc-950 text-white" : "text-zinc-600"}`}
              >
                Annual (Save 20%)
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
                    : "border-zinc-200 bg-white text-zinc-950"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-semibold">{plan.name}</h3>
                    {plan.highlighted && (
                      <span className="rounded bg-blue-600 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-white">
                        Most Popular
                      </span>
                    )}
                  </div>
                  <p className={`mt-2 text-xs leading-relaxed ${plan.highlighted ? "text-zinc-400" : "text-zinc-500"}`}>
                    {plan.summary}
                  </p>
                  <div className="mt-5 flex items-baseline gap-1">
                    <span className="text-3xl font-semibold tracking-tight">
                      ${billingAnnual ? plan.annual : plan.monthly}
                    </span>
                    <span className={`text-xs ${plan.highlighted ? "text-zinc-400" : "text-zinc-500"}`}>/month</span>
                  </div>
                  <p className={`mt-2 font-mono text-[11px] ${plan.highlighted ? "text-zinc-400" : "text-zinc-500"}`}>
                    {plan.limits}
                  </p>

                  <ul className="mt-6 space-y-2.5 text-xs">
                    {plan.features.map((f) => (
                      <li key={f} className="flex items-start gap-2">
                        <Check
                          className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${
                            plan.highlighted ? "text-blue-400" : "text-zinc-900"
                          }`}
                        />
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
                  Start 14-day free trial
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
              See every bay. Predict every move. · Spatial operations platform for physical facilities.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs">
            <Link href="/login" className="transition hover:text-white">Sign in</Link>
            <Link href="/register" className="transition hover:text-white">Create account</Link>
            <Link href="/digital-twin" className="transition hover:text-white">3D Studio</Link>
            <Link href="/scanner" className="transition hover:text-white">Barcode Scanner</Link>
            <span className="text-zinc-600">© {new Date().getFullYear()} BayTwin</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
