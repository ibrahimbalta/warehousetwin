import { create } from "zustand";

export type Locale = "en" | "tr" | "de" | "es" | "fr";

export const LOCALE_LABELS: Record<Locale, string> = {
  en: "EN",
  tr: "TR",
  de: "DE",
  es: "ES",
  fr: "FR",
};

const DICTIONARY: Record<Locale, Record<string, string>> = {
  en: {
    "nav.overview": "Overview",
    "nav.digitalTwin": "Digital Twin",
    "nav.warehouses": "Warehouses",
    "nav.inventory": "Inventory",
    "nav.products": "Products",
    "nav.locations": "Locations",
    "nav.orders": "Orders",
    "nav.inbound": "Inbound",
    "nav.outbound": "Outbound",
    "nav.pickPack": "Pick & Pack",
    "nav.aiAssistant": "AI Assistant",
    "nav.simulation": "Simulation",
    "nav.analytics": "Analytics",
    "nav.integrations": "Integrations",
    "nav.iot": "IoT & Devices",
    "nav.reports": "Reports",
    "nav.team": "Team",
    "nav.billing": "Billing",
    "nav.notifications": "Notifications",
    "nav.settings": "Settings",
    "topbar.search": "Search warehouses, products, SKUs...",
  },
  tr: {
    "nav.overview": "Genel Bakış",
    "nav.digitalTwin": "Dijital İkiz",
    "nav.warehouses": "Depolar",
    "nav.inventory": "Envanter",
    "nav.products": "Ürünler",
    "nav.locations": "Lokasyonlar",
    "nav.orders": "Siparişler",
    "nav.inbound": "Mal Kabul",
    "nav.outbound": "Sevkiyat",
    "nav.pickPack": "Toplama & Paketleme",
    "nav.aiAssistant": "AI Asistan",
    "nav.simulation": "Simülasyon",
    "nav.analytics": "Analitik",
    "nav.integrations": "Entegrasyonlar",
    "nav.iot": "IoT & Cihazlar",
    "nav.reports": "Raporlar",
    "nav.team": "Ekip",
    "nav.billing": "Faturalama",
    "nav.notifications": "Bildirimler",
    "nav.settings": "Ayarlar",
    "topbar.search": "Depo, ürün veya SKU ara...",
  },
  de: {
    "nav.overview": "Übersicht",
    "nav.digitalTwin": "Digitaler Zwilling",
    "nav.warehouses": "Lager",
    "nav.inventory": "Bestand",
    "nav.products": "Produkte",
    "nav.locations": "Lagerplätze",
    "nav.orders": "Aufträge",
    "nav.inbound": "Wareneingang",
    "nav.outbound": "Warenausgang",
    "nav.pickPack": "Kommissionierung",
    "nav.aiAssistant": "KI-Assistent",
    "nav.simulation": "Simulation",
    "nav.analytics": "Analytik",
    "nav.integrations": "Integrationen",
    "nav.iot": "IoT & Geräte",
    "nav.reports": "Berichte",
    "nav.team": "Team",
    "nav.billing": "Abrechnung",
    "nav.notifications": "Benachrichtigungen",
    "nav.settings": "Einstellungen",
    "topbar.search": "Lager, Produkte, SKUs suchen...",
  },
  es: {
    "nav.overview": "Resumen",
    "nav.digitalTwin": "Gemelo Digital",
    "nav.warehouses": "Almacenes",
    "nav.inventory": "Inventario",
    "nav.products": "Productos",
    "nav.locations": "Ubicaciones",
    "nav.orders": "Pedidos",
    "nav.inbound": "Entradas",
    "nav.outbound": "Salidas",
    "nav.pickPack": "Picking y Packing",
    "nav.aiAssistant": "Asistente IA",
    "nav.simulation": "Simulación",
    "nav.analytics": "Analítica",
    "nav.integrations": "Integraciones",
    "nav.iot": "IoT y Dispositivos",
    "nav.reports": "Informes",
    "nav.team": "Equipo",
    "nav.billing": "Facturación",
    "nav.notifications": "Notificaciones",
    "nav.settings": "Configuración",
    "topbar.search": "Buscar almacenes, productos, SKUs...",
  },
  fr: {
    "nav.overview": "Vue d'ensemble",
    "nav.digitalTwin": "Jumeau Numérique",
    "nav.warehouses": "Entrepôts",
    "nav.inventory": "Inventaire",
    "nav.products": "Produits",
    "nav.locations": "Emplacements",
    "nav.orders": "Commandes",
    "nav.inbound": "Réception",
    "nav.outbound": "Expédition",
    "nav.pickPack": "Préparation",
    "nav.aiAssistant": "Assistant IA",
    "nav.simulation": "Simulation",
    "nav.analytics": "Analytique",
    "nav.integrations": "Intégrations",
    "nav.iot": "IoT & Appareils",
    "nav.reports": "Rapports",
    "nav.team": "Équipe",
    "nav.billing": "Facturation",
    "nav.notifications": "Notifications",
    "nav.settings": "Paramètres",
    "topbar.search": "Rechercher entrepôts, produits, SKUs...",
  },
};

interface LocaleState {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  hydrate: () => void;
}

export const useLocaleStore = create<LocaleState>((set) => ({
  locale: "en",
  setLocale: (locale) => {
    if (typeof window !== "undefined") localStorage.setItem("wt_locale", locale);
    set({ locale });
  },
  hydrate: () => {
    if (typeof window === "undefined") return;
    const saved = localStorage.getItem("wt_locale") as Locale | null;
    if (saved && saved in DICTIONARY) set({ locale: saved });
  },
}));

export function useT() {
  const locale = useLocaleStore((s) => s.locale);
  return (key: string) => DICTIONARY[locale]?.[key] ?? DICTIONARY.en[key] ?? key;
}
