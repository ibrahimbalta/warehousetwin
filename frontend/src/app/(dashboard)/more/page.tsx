"use client";
import React from "react";
import Link from "next/link";
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ArrowRightLeft,
  ShoppingCart,
  PackageCheck,
  FileText,
  Bell,
  Settings,
  Boxes,
  Plug,
  Bot,
  LogOut,
  ChevronRight,
  User,
  Users,
  ClipboardList,
  Warehouse,
  ShieldCheck,
} from "lucide-react";
import { useAuthStore, canViewFinancials } from "@/lib/auth-store";
import { useLocaleStore } from "@/lib/i18n";
import { PwaDownloadBanner } from "@/components/pwa/pwa-install";

export default function MorePage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const { user, organizations, activeOrgId, logout } = useAuthStore();
  const activeOrg = organizations.find((o) => o.id === activeOrgId) || organizations[0];
  const isManager = canViewFinancials(activeOrg?.role);

  const sections = [
    {
      title: isTr ? "Depo Operasyonları" : "Warehouse Operations",
      items: [
        { href: "/warehouses", icon: Warehouse, label: isTr ? "Depolarım (Yeni Depo Ekle)" : "Warehouses (Add New)", color: "bg-blue-100 text-blue-700" },
        { href: "/inbound", icon: ArrowDownToLine, label: isTr ? "Mal Kabul (Stok Giriş)" : "Receiving (Stock In)", color: "bg-emerald-100 text-emerald-700" },
        { href: "/outbound", icon: ArrowUpFromLine, label: isTr ? "Sevkiyat (Stok Çıkış)" : "Shipping (Stock Out)", color: "bg-rose-100 text-rose-700" },
        { href: "/pick-pack", icon: PackageCheck, label: isTr ? "Sipariş Toplama & Paketleme" : "Picking & Packing", color: "bg-blue-100 text-blue-700" },
        { href: "/wms-operations", icon: ClipboardList, label: isTr ? "WMS Operasyon Merkezi" : "WMS Operations Hub", color: "bg-indigo-100 text-indigo-700" },
        { href: "/orders", icon: ShoppingCart, label: isTr ? "Siparişler" : "Orders", color: "bg-violet-100 text-violet-700" },
      ],
    },
    {
      title: isTr ? "Stok & Raporlar" : "Inventory & Reports",
      items: [
        { href: "/reports", icon: ArrowRightLeft, label: isTr ? "Stok Hareketleri & Geçmiş" : "Stock Movements & History", color: "bg-sky-100 text-sky-700" },
        { href: "/products", icon: Boxes, label: isTr ? "Ürün Kataloğu & Etiketler" : "Products & Labels", color: "bg-amber-100 text-amber-700" },
        { href: "/analytics", icon: FileText, label: isTr ? "Yönetici Analitiği" : "Executive Analytics", color: "bg-teal-100 text-teal-700" },
        { href: "/ai-assistant", icon: Bot, label: isTr ? "AI Depo Asistanı" : "AI Warehouse Assistant", color: "bg-purple-100 text-purple-700" },
      ],
    },
    {
      title: isTr ? "Sistem & Hesap" : "System & Account",
      items: [
        ...(user?.is_platform_admin
          ? [{ href: "/admin", icon: ShieldCheck, label: isTr ? "SaaS Platform Yönetimi (Super Admin)" : "SaaS Platform Admin", color: "bg-indigo-600 text-white" }]
          : []),
        ...(isManager
          ? [{ href: "/team", icon: Users, label: isTr ? "Ekip & Depocu Yetkileri" : "Team & Staff Roles", color: "bg-indigo-100 text-indigo-700" }]
          : []),
        { href: "/notifications", icon: Bell, label: isTr ? "Bildirimler & Alarmlar" : "Notifications & Alerts", color: "bg-orange-100 text-orange-700" },
        { href: "/integrations", icon: Plug, label: isTr ? "ERP & Pazaryeri Entegrasyonu" : "ERP & Marketplace Sync", color: "bg-cyan-100 text-cyan-700" },
        { href: "/settings", icon: Settings, label: isTr ? "Ayarlar & Sektör Paketleri" : "Settings & Industry Packs", color: "bg-slate-200 text-slate-700" },
      ],
    },
  ];

  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-4">
      {/* User Profile Card */}
      <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-indigo-600 text-base font-extrabold text-white shadow-sm">
            {user?.full_name?.charAt(0).toUpperCase() || <User className="h-5 w-5" />}
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-base font-extrabold text-slate-900">
              {user?.full_name || "BayTwin"}
            </h1>
            <p className="truncate text-xs text-slate-500">{user?.email}</p>
            {activeOrg && (
              <span className="mt-1 inline-block rounded-md bg-blue-50 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                {activeOrg.name}
              </span>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={logout}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700 transition active:scale-95 hover:bg-red-100"
        >
          <LogOut className="h-3.5 w-3.5" />
          {isTr ? "Çıkış" : "Logout"}
        </button>
      </div>

      {/* PWA & APK Install Card */}
      <PwaDownloadBanner />

      {/* Grouped Native Android-Style Menu Sections */}
      {sections.map((section) => (
        <div key={section.title} className="space-y-2">
          <h2 className="px-1 text-xs font-bold uppercase tracking-wider text-slate-500">
            {section.title}
          </h2>
          <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            {section.items.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="flex items-center justify-between gap-3 px-4 py-3.5 transition active:bg-slate-50 hover:bg-slate-50"
              >
                <div className="flex min-w-0 items-center gap-3">
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${item.color}`}>
                    <item.icon className="h-4.5 w-4.5" />
                  </span>
                  <span className="truncate text-sm font-semibold text-slate-900">{item.label}</span>
                </div>
                <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
              </Link>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
