"use client";
import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import {
  Search,
  X,
  Package,
  Warehouse,
  Box,
  ArrowDownToLine,
  ArrowUpFromLine,
  ScanBarcode,
  FileText,
  Users,
  Settings,
  ArrowRight,
} from "lucide-react";
import { api } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";

interface SearchProduct {
  id: string;
  sku: string;
  name: string;
  barcode?: string | null;
}
interface SearchWarehouse {
  id: string;
  code: string;
  name: string;
}

export function GlobalCommandSearch() {
  const router = useRouter();
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const { data: products = [] } = useQuery<SearchProduct[]>({
    queryKey: ["products"],
    queryFn: () => api.get("/products"),
    enabled: open,
  });

  const { data: warehouses = [] } = useQuery<SearchWarehouse[]>({
    queryKey: ["warehouses"],
    queryFn: () => api.get("/warehouses"),
    enabled: open,
  });

  const quickPages = useMemo(
    () => [
      { href: "/digital-twin", icon: Box, label: isTr ? "Depo Haritası (3D / 2D)" : "3D / 2D Warehouse Map", kw: "3d 2d harita depo ikiz twin" },
      { href: "/inbound", icon: ArrowDownToLine, label: isTr ? "Stok Giriş (Mal Kabul)" : "Stock In (Receiving)", kw: "giris mal kabul inbound" },
      { href: "/outbound", icon: ArrowUpFromLine, label: isTr ? "Stok Çıkış (Sevkiyat)" : "Stock Out (Dispatch)", kw: "cikis sevkiyat outbound" },
      { href: "/scanner", icon: ScanBarcode, label: isTr ? "Barkod Terminali & Sayım" : "Barcode Scanner & Count", kw: "barkod tara sayim transfer scanner" },
      { href: "/warehouses", icon: Warehouse, label: isTr ? "Depolar (Yeni Depo Ekle)" : "Warehouses (Add New)", kw: "depo ekle raf koridor warehouse" },
      { href: "/inventory", icon: Package, label: isTr ? "Stok Bakiyeleri & Excel İçe Aktar" : "Inventory & Excel Import", kw: "stok bakiye excel csv inventory" },
      { href: "/reports", icon: FileText, label: isTr ? "Hareket Geçmişi & PDF Raporlar" : "History & PDF Reports", kw: "rapor pdf gecmis abc olu stok" },
      { href: "/team", icon: Users, label: isTr ? "Ekip & Depocu Yetkileri" : "Team & Staff Roles", kw: "ekip personel depocu kullanici team" },
      { href: "/settings", icon: Settings, label: isTr ? "Ayarlar & Sektör Paketleri" : "Settings & Industry Packs", kw: "ayar sektor guvenlik 2fa settings" },
    ],
    [isTr]
  );

  const q = query.trim().toLowerCase();

  const matchedPages = useMemo(
    () => (q ? quickPages.filter((p) => p.label.toLowerCase().includes(q) || p.kw.includes(q)) : quickPages.slice(0, 5)),
    [quickPages, q]
  );

  const matchedProducts = useMemo(() => {
    if (!q) return products.slice(0, 4);
    return products
      .filter(
        (p) =>
          p.sku.toLowerCase().includes(q) ||
          p.name.toLowerCase().includes(q) ||
          (p.barcode && p.barcode.toLowerCase().includes(q))
      )
      .slice(0, 6);
  }, [products, q]);

  const matchedWarehouses = useMemo(() => {
    if (!q) return warehouses.slice(0, 3);
    return warehouses
      .filter((w) => w.name.toLowerCase().includes(q) || w.code.toLowerCase().includes(q))
      .slice(0, 4);
  }, [warehouses, q]);

  const navigate = (href: string) => {
    setOpen(false);
    setQuery("");
    router.push(href);
  };

  return (
    <>
      {/* Desktop Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="hidden h-9 w-56 items-center justify-between rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs text-zinc-500 transition hover:border-zinc-300 hover:bg-white md:flex lg:w-64"
      >
        <span className="flex items-center gap-2 truncate">
          <Search className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
          <span className="truncate">{isTr ? "Depo, ürün veya SKU ara..." : "Search warehouse, SKU..."}</span>
        </span>
        <kbd className="rounded border border-zinc-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-zinc-400">
          Ctrl K
        </kbd>
      </button>

      {/* Mobile Compact Icon Trigger */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={isTr ? "Hızlı Arama" : "Quick Search"}
        className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition hover:bg-zinc-100 md:hidden"
      >
        <Search className="h-4 w-4" />
      </button>

      {/* Command Palette Modal — Portaled to document.body so header backdrop-blur never clips it */}
      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div className="fixed inset-0 z-[9999] flex items-start justify-center bg-zinc-950/55 px-3 pt-16 backdrop-blur-xs sm:pt-24">
            <div className="fixed inset-0" onClick={() => setOpen(false)} />
            <div className="relative z-10 w-full max-w-xl overflow-hidden rounded-2xl border border-zinc-200 bg-white shadow-2xl">
              <div className="flex items-center gap-2.5 border-b border-zinc-200 px-4 py-3">
                <Search className="h-4 w-4 shrink-0 text-blue-600" />
                <input
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      if (matchedProducts[0]) navigate(`/digital-twin?q=${encodeURIComponent(matchedProducts[0].sku)}`);
                      else if (matchedWarehouses[0]) navigate("/digital-twin");
                      else if (matchedPages[0]) navigate(matchedPages[0].href);
                    }
                  }}
                  placeholder={
                    isTr
                      ? "Ürün adı, SKU, barkod, depo veya sayfa ara..."
                      : "Search product, SKU, barcode, warehouse, or page..."
                  }
                  className="flex-1 bg-transparent text-sm text-zinc-900 placeholder:text-zinc-400 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="max-h-[65dvh] space-y-3 overflow-y-auto p-3">
                {matchedProducts.length > 0 && (
                  <div>
                    <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      {isTr ? "Ürünler & SKU (3D Rafta Bul)" : "Products & SKUs (Find in 3D)"}
                    </p>
                    <div className="space-y-0.5">
                      {matchedProducts.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => navigate(`/digital-twin?q=${encodeURIComponent(p.sku)}`)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition hover:bg-blue-50"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <Package className="h-4 w-4 shrink-0 text-blue-600" />
                            <span className="font-mono font-bold text-blue-700">{p.sku}</span>
                            <span className="truncate font-medium text-zinc-800">{p.name}</span>
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {matchedWarehouses.length > 0 && (
                  <div>
                    <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      {isTr ? "Depolar" : "Warehouses"}
                    </p>
                    <div className="space-y-0.5">
                      {matchedWarehouses.map((w) => (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => navigate("/digital-twin")}
                          className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition hover:bg-indigo-50"
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <Warehouse className="h-4 w-4 shrink-0 text-indigo-600" />
                            <span className="truncate font-semibold text-zinc-900">{w.name}</span>
                            <span className="font-mono text-[10px] text-zinc-400">{w.code}</span>
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {matchedPages.length > 0 && (
                  <div>
                    <p className="px-2 pb-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                      {isTr ? "Hızlı Geçiş" : "Quick Navigation"}
                    </p>
                    <div className="space-y-0.5">
                      {matchedPages.map((pg) => (
                        <button
                          key={pg.href}
                          type="button"
                          onClick={() => navigate(pg.href)}
                          className="flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition hover:bg-zinc-100"
                        >
                          <span className="flex items-center gap-2 font-semibold text-zinc-800">
                            <pg.icon className="h-4 w-4 text-zinc-500" />
                            {pg.label}
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 text-zinc-400" />
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {matchedProducts.length === 0 && matchedWarehouses.length === 0 && matchedPages.length === 0 && (
                  <p className="py-6 text-center text-xs text-zinc-400">
                    {isTr ? "Eşleşen sonuç bulunamadı." : "No matching results found."}
                  </p>
                )}
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
