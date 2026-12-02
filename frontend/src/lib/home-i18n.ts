import type { Locale } from "@/lib/i18n";

export interface HomeCopy {
  nav: { how: string; sectors: string; features: string; pricing: string; openApp: string; signIn: string; startFree: string };
  hero: {
    badge: string;
    titleLead: string;
    titleAccent: string;
    subtitle: string;
    demoCta: string;
    trialCta: string;
    demoWaking: string;
    m1Val: string;
    m1Label: string;
    m2Val: string;
    m2Label: string;
    m3Val: string;
    m3Label: string;
  };
  preview: {
    hubTitle: string;
    hubHint: string;
    liveSync: string;
    todayIn: string;
    todayOut: string;
    alerts: string;
    alertSummary: string;
    unitsLabel: string;
  };
  ecosystem: string;
  how: {
    eyebrow: string;
    title: string;
    steps: [string, string, string][];
  };
  sectors: {
    eyebrow: string;
    title: string;
    cta: string;
    items: { tag: string; title: string; pain: string; bullets: string[] }[];
  };
  features: {
    eyebrow: string;
    title: string;
    items: [string, string][];
  };
  pricing: {
    eyebrow: string;
    title: string;
    subtitle: string;
    monthly: string;
    annual: string;
    popular: string;
    perMonth: string;
    cta: string;
    currencySymbol: string;
    tiers: { name: string; sub: string; monthly: number; annual: number; limits: string; features: string[]; highlighted: boolean }[];
  };
  finalCta: { title: string; subtitle: string; demo: string; start: string };
  footer: { tagline: string; security: string };
}

export const HOME_COPY: Record<Locale, HomeCopy> = {
  tr: {
    nav: { how: "Nasıl Çalışır?", sectors: "Sektörler", features: "Özellikler", pricing: "Fiyatlandırma", openApp: "Panele Git", signIn: "Giriş Yap", startFree: "Ücretsiz Başla" },
    hero: {
      badge: "Türkiye'nin En Sade 3D Depo & Stok Yazılımı",
      titleLead: "Deponuzda ne var, hangi rafta —",
      titleAccent: "10 saniyede görün.",
      subtitle: "Excel karmaşasına, kaybolan ürünlere ve tarihi geçen paletlere son. Mevcut cep telefonunuzla barkod okutun, tek tıkla stok giriş-çıkış yapın, tüm deponuzu canlı 3D haritada izleyin.",
      demoCta: "Canlı 3D Demoyu İncele",
      trialCta: "14 Gün Ücretsiz Başla",
      demoWaking: "Demo sunucusu uyanıyor, birkaç saniye sonra tekrar deneyin.",
      m1Val: "10 dk",
      m1Label: "Excel ile ilk depo kurulumu",
      m2Val: "0 ₺",
      m2Label: "Ekstra el terminali masrafı",
      m3Val: "%100",
      m3Label: "Canlı 3D raf & SKT takibi",
    },
    preview: {
      hubTitle: "İstanbul Ana Depo · Canlı Raf Haritası",
      hubHint: "İncelemek için herhangi bir rafa tıklayın",
      liveSync: "Canlı Senkron",
      todayIn: "Bugün Giren",
      todayOut: "Bugün Çıkan",
      alerts: "Uyarı",
      alertSummary: "2 Kritik · 1 SKT",
      unitsLabel: "adet",
    },
    ecosystem: "Mevcut muhasebe ve pazaryeri sistemlerinizle uyumlu çalışır",
    how: {
      eyebrow: "NASIL ÇALIŞIR?",
      title: "Karmaşık kurulum yok. 3 adımda bugün başlayın.",
      steps: [
        ["01", "Deponu Seç veya Çiz (2 dk)", "Sektörünü ve depo ölçünü gir; 3D rafların otomatik oluşsun. İstersen tek tıkla raf çoğalt veya sil."],
        ["02", "Ürünlerini Yükle (3 dk)", "Excel listenle toplu yükle ya da Logo, Mikro, Odoo ve Trendyol hesabını bağla; barkod etiketlerini bas."],
        ["03", "Telefonla Yönet & 3D İzle", "Depocu telefonla giriş-çıkış yaptıkça 3D raflar canlı güncellensin; her sabah WhatsApp özeti cebine gelsin."],
      ],
    },
    sectors: {
      eyebrow: "4 ANA SEKTÖR İÇİN ÖZEL HAZIRLANDI",
      title: "İster 100 m² Esnaf Deposu, İster 10.000 m² Soğuk Hava veya E-Ticaret Merkezi",
      cta: "Bu sektörle ücretsiz başla",
      items: [
        {
          tag: "A · OTO YEDEK PARÇA & HIRDAVAT",
          title: "Usta Değişse Bile Parça 5 Saniyede Bulunur",
          pain: "Binlerce küçük parça, OEM/muadil kod karmaşası ve 'rafta var gözüküyor ama bulunamıyor' krizi.",
          bullets: ["OEM veya parça koduyla ara → 3D haritada raf anında yansın", "Kritik parça bitmeden otomatik satın alma uyarısı al", "Personelin cep telefonuyla barkod okutup anında çıkış yap"],
        },
        {
          tag: "B · GIDA, İLAÇ & SOĞUK ZİNCİR",
          title: "SKT Kaçırmaya ve Çöpe Giden Paletlere Son",
          pain: "Tarihi geçen tek bir palet ürün, yazılımın 2 yıllık maliyetini 1 günde zarar yazdırır.",
          bullets: ["3D haritada SKT'si yaklaşan raflar kırmızı ve turuncu yanar", "Otomatik FEFO kilidi: eski parti dururken yenisini çıkartmaz", "Parti / lot izlenebilirliği ve soğuk oda takibi"],
        },
        {
          tag: "C · E-TİCARET & TEKSTİL",
          title: "Stoksuz Satış ve Geç Kargo Cezasını Bitirin",
          pain: "Trendyol ve Hepsiburada yoğunluğunda yanlış ürün toplama ve yüksek iade karmaşası.",
          bullets: ["Trendyol, Shopify ve WooCommerce ile canlı stok eşitleme", "Toplu Dalga Toplama ile en kısa koridor yürüyüş rotası", "Tek ekranda iade (RMA) ve beden/varyant yönetimi"],
        },
        {
          tag: "D · GENEL KOBİ & ESNAF",
          title: "Excel'den 10 Dakikada Bulut Stoka Geçin",
          pain: "Karmaşık ERP'lere servet ödemek istemeyen, ilk gün kullanabileceği sadelik arayan işletmeler.",
          bullets: ["Sadece 5 net ekran: Ürünler, Giriş, Çıkış, Geçmiş, 3D Harita", "Tek ekranda barkod/raf etiketi bas ve stok sayımı yap", "Her sabah patronun cebine WhatsApp günlük depo özeti"],
        },
      ],
    },
    features: {
      eyebrow: "ÖZELLİKLER",
      title: "Bir depo için gerçekten gerekli olan her şey",
      items: [
        ["Sade Stok Giriş & Çıkış", "Sepet mantığıyla saniyeler içinde toplu stok girişi, çıkışı ve raf transferi yapın."],
        ["Gerçekçi 3D Depo Haritası", "İç ve dış görünüm, dolu/boş raflar, canlı hareket akışı ve tek tık raf çoğaltma."],
        ["Cep Telefonuyla Barkod", "Kamera ile canlı barkod/QR tarama, çevrimdışı kuyruk ve A4 / 80mm etiket basımı."],
        ["SKT Haritası & FEFO Kilidi", "SKT'si yaklaşan partiler 3D'de parlar; eski parti dururken yenisinin çıkışını engeller."],
        ["WhatsApp Özeti & PDF Rapor", "Tek tıkla patrona WhatsApp günlük özet, PDF analiz raporu ve Excel çıktısı alın."],
        ["ERP & Pazaryeri Bağlantısı", "Logo, Mikro, Odoo, Trendyol ve Shopify stoklarınızı 3D raflarınızla canlı eşitleyin."],
      ],
    },
    pricing: {
      eyebrow: "ŞEFFAF FİYATLANDIRMA",
      title: "Gizli ücret yok. 14 gün ücretsiz deneyin.",
      subtitle: "Kredi kartı gerekmez. İlk kurulumu 1 saatte ekibimizle birlikte ücretsiz yapıyoruz.",
      monthly: "Aylık",
      annual: "Yıllık",
      popular: "En Popüler",
      perMonth: "/ay",
      cta: "14 Gün Ücretsiz Başla",
      currencySymbol: "₺",
      tiers: [
        { name: "Başlangıç", sub: "Esnaf & Küçük Depo", monthly: 1990, annual: 1590, limits: "1 depo · 3 kullanıcı · Sınırsız ürün", features: ["Sade Stok Giriş / Çıkış / Hareket Geçmişi", "Cep telefonuyla kamera barkod & etiket basma", "Gerçekçi 3D Depo Haritası & boş/dolu raf", "Kritik stok uyarıları + 1 saat ücretsiz kurulum"], highlighted: false },
        { name: "Büyüme", sub: "Toptancı, Gıda & E-Ticaret", monthly: 3990, annual: 3190, limits: "3 depo · 10 kullanıcı · ERP & Pazaryeri dahil", features: ["3D SKT Haritası ve Otomatik FEFO Kilidi", "OEM Parça Arama & E-Ticaret Dalga Toplama", "Logo, Mikro, Odoo, Trendyol & Shopify eşitleme", "WhatsApp Patron Özeti + PDF / Excel Rapor"], highlighted: true },
        { name: "Kurumsal & 3PL", sub: "Çoklu Depo & Lojistik", monthly: 7990, annual: 6390, limits: "Sınırsız depo · Sınırsız kullanıcı · Özel SLA", features: ["3PL Müşteri Bazlı Palet/Gün Hakediş Raporu", "72 saatlik salt okunur canlı müşteri 3D linki", "GİB e-İrsaliye hızlı kabul & özel ERP bağlantısı", "7/24 öncelikli destek ve yerinde ekip eğitimi"], highlighted: false },
      ],
    },
    finalCta: { title: "Deponuzu bugün kontrol altına alın.", subtitle: "10 dakikada kendi deponuzu kurun veya hemen canlı 3D demoyu inceleyin.", demo: "Canlı Demoyu Aç", start: "Ücretsiz Başla" },
    footer: { tagline: "Sade, Hızlı ve 3D Görsel Depo Yönetimi", security: "KVKK & Güvenli Bulut" },
  },

  en: {
    nav: { how: "How It Works", sectors: "Sectors", features: "Features", pricing: "Pricing", openApp: "Open App", signIn: "Sign In", startFree: "Start Free" },
    hero: {
      badge: "The Simplest 3D Visual Warehouse & Stock SaaS",
      titleLead: "Know what's in stock and which rack —",
      titleAccent: "in 10 seconds.",
      subtitle: "Leave spreadsheets, missing items, and expired pallets behind. Scan barcodes with any smartphone, log Stock In & Out in one click, and monitor your entire facility on a live 3D map.",
      demoCta: "Launch Live 3D Demo",
      trialCta: "Start 14-Day Free Trial",
      demoWaking: "Demo server is waking up, please try again in a few seconds.",
      m1Val: "10 min",
      m1Label: "First warehouse setup via Excel",
      m2Val: "$0",
      m2Label: "Extra scanner hardware cost",
      m3Val: "100%",
      m3Label: "Live 3D rack & expiry tracking",
    },
    preview: {
      hubTitle: "Central Hub · Live 3D Rack Map",
      hubHint: "Click any rack bay to inspect stock",
      liveSync: "Live Sync",
      todayIn: "Today In",
      todayOut: "Today Out",
      alerts: "Alerts",
      alertSummary: "2 Low · 1 Expiry",
      unitsLabel: "units",
    },
    ecosystem: "Works seamlessly with your existing ERP, accounting & sales channels",
    how: {
      eyebrow: "HOW IT WORKS",
      title: "Zero IT complexity. Go live in 3 simple steps.",
      steps: [
        ["01", "Build Your Layout (2 min)", "Pick your sector and dimensions — your 3D racks generate instantly. Duplicate or arrange racks in one click."],
        ["02", "Import Products (3 min)", "Upload Excel/CSV or connect Odoo, Shopify, Logo, or Trendyol, then print barcode labels immediately."],
        ["03", "Scan & Track Live in 3D", "Every phone scan updates your 3D racks in real time and sends a daily owner brief to WhatsApp or email."],
      ],
    },
    sectors: {
      eyebrow: "BUILT FOR 4 HIGH-IMPACT SECTORS",
      title: "From 100 m² Stockrooms to 10,000 m² Cold Chain & E-Commerce Hubs",
      cta: "Start free with this template",
      items: [
        { tag: "A · AUTOMOTIVE & HARDWARE", title: "Find Any Spare Part in 5 Seconds", pain: "Thousands of small SKUs, OEM cross-references, and staff dependency.", bullets: ["Search OEM/part code → highlight exact rack in 3D", "Automatic low-stock alerts before critical parts run out", "Scan barcodes with any smartphone camera"] },
        { tag: "B · FOOD, PHARMA & COLD CHAIN", title: "Stop Expiry Losses & Spoiled Pallets", pain: "One expired pallet can wipe out years of software cost in a single day.", bullets: ["3D expiry color heatmap highlights at-risk batches", "Automatic FEFO lock prevents shipping newer lots first", "Full batch/lot traceability & cold-room tracking"] },
        { tag: "C · E-COMMERCE & APPAREL", title: "Eliminate Overselling & Late Shipments", pain: "Peak order volume errors, wrong picks, and chaotic returns.", bullets: ["Real-time Shopify, Trendyol & WooCommerce sync", "Batch Wave Picking with shortest corridor routing", "One-click RMA returns & variant tracking"] },
        { tag: "D · SMB & SIMPLE STOCK", title: "Move from Excel to Cloud Stock in 10 Min", pain: "Growing teams that want BoxHero simplicity without bloated ERP menus.", bullets: ["Just 5 clean screens: Items, In, Out, History, 3D Map", "Print barcode/rack labels & run cycle counts on mobile", "Daily morning WhatsApp & PDF executive summary"] },
      ],
    },
    features: {
      eyebrow: "FEATURES",
      title: "Everything a real warehouse actually needs",
      items: [
        ["Simple Stock In & Out", "Cart-based receipts, issues, and bin-to-bin transfers in seconds."],
        ["Realistic 3D Warehouse Map", "Interior & exterior views, live movement feed, and 1-click rack duplication."],
        ["Phone Camera Barcode Scanner", "Live camera scanning, offline queue, and A4 / 80mm thermal labels."],
        ["Expiry Map & FEFO Lock", "Highlight expiring lots in 3D and block newer batches from shipping first."],
        ["WhatsApp Brief & PDF Report", "Share daily owner summaries via WhatsApp, PDF, or Excel in one click."],
        ["ERP & Marketplace Sync", "Sync live stock with Odoo, Logo, Mikro, Shopify, and Trendyol."],
      ],
    },
    pricing: {
      eyebrow: "TRANSPARENT PRICING",
      title: "No hidden fees. Try free for 14 days.",
      subtitle: "No credit card required. Free 1-hour guided onboarding included.",
      monthly: "Monthly",
      annual: "Annual",
      popular: "Most Popular",
      perMonth: "/mo",
      cta: "Start 14-Day Free Trial",
      currencySymbol: "$",
      tiers: [
        { name: "Starter", sub: "Small Warehouse & SMB", monthly: 79, annual: 63, limits: "1 warehouse · 3 users · Unlimited SKUs", features: ["Simple Stock In / Out / History Ledger", "Phone camera barcode scanner & labels", "3D Warehouse Map & occupancy tracking", "Low-stock alerts + 1h guided setup"], highlighted: false },
        { name: "Growth", sub: "Wholesale, Food & E-Commerce", monthly: 149, annual: 119, limits: "3 warehouses · 10 users · ERP & Channels", features: ["3D Expiry Map & Automatic FEFO Lock", "OEM Part Search & E-Commerce Wave Picking", "Odoo, Shopify, WooCommerce & Logo sync", "WhatsApp Owner Brief + PDF / Excel Reports"], highlighted: true },
        { name: "Enterprise & 3PL", sub: "Multi-Site & Logistics", monthly: 299, annual: 239, limits: "Unlimited warehouses · Unlimited users · SLA", features: ["3PL Pallet-Day Storage Billing Reports", "72h read-only customer share links", "e-Waybill fast receiving & custom ERP", "24/7 priority support & team training"], highlighted: false },
      ],
    },
    finalCta: { title: "Take control of your warehouse today.", subtitle: "Set up your warehouse in 10 minutes or explore the live 3D demo right now.", demo: "Open Live Demo", start: "Start Free" },
    footer: { tagline: "Simple, Fast 3D Visual Warehouse Management", security: "GDPR & Secure Cloud" },
  },

  de: {
    nav: { how: "So funktioniert's", sectors: "Branchen", features: "Funktionen", pricing: "Preise", openApp: "App öffnen", signIn: "Anmelden", startFree: "Kostenlos starten" },
    hero: {
      badge: "Die einfachste 3D-Lager- & Bestandssoftware",
      titleLead: "Was liegt in welchem Regal —",
      titleAccent: "in 10 Sekunden sichtbar.",
      subtitle: "Schluss mit Excel-Chaos und abgelaufenen Paletten. Scannen Sie Barcodes per Smartphone, buchen Sie Warenein- und -ausgänge mit einem Klick und sehen Sie Ihr Lager live in 3D.",
      demoCta: "Live 3D-Demo starten",
      trialCta: "14 Tage kostenlos testen",
      demoWaking: "Demo-Server startet, bitte in wenigen Sekunden erneut versuchen.",
      m1Val: "10 Min.",
      m1Label: "Ersteinrichtung per Excel",
      m2Val: "0 €",
      m2Label: "Keine extra Scanner-Hardware",
      m3Val: "100 %",
      m3Label: "Live 3D-Regal- & MHD-Kontrolle",
    },
    preview: { hubTitle: "Zentrallager · Live 3D-Regalkarte", hubHint: "Regal anklicken für Bestandsdetails", liveSync: "Live-Sync", todayIn: "Heute Eingang", todayOut: "Heute Ausgang", alerts: "Warnungen", alertSummary: "2 Kritisch · 1 MHD", unitsLabel: "Stk." },
    ecosystem: "Kompatibel mit Ihren bestehenden ERP- und Shop-Systemen",
    how: {
      eyebrow: "SO FUNKTIONIERT'S",
      title: "Kein IT-Aufwand. In 3 Schritten startklar.",
      steps: [
        ["01", "Lager planen (2 Min.)", "Branche und Maße eingeben – Ihre 3D-Regale entstehen sofort automatisch."],
        ["02", "Artikel importieren (3 Min.)", "Excel/CSV hochladen oder Odoo, Shopify & ERP verbinden, Etiketten drucken."],
        ["03", "Scannen & in 3D verfolgen", "Jeder Scan aktualisiert die 3D-Regale in Echtzeit inkl. täglichem Management-Bericht."],
      ],
    },
    sectors: {
      eyebrow: "FÜR 4 KERNBRANCHEN ENTWICKELT",
      title: "Vom 100 m² Handwerkslager bis zum 10.000 m² Logistikzentrum",
      cta: "Mit dieser Vorlage starten",
      items: [
        { tag: "A · KFZ-TEILE & WERKZEUG", title: "Jedes Ersatzteil in 5 Sekunden finden", pain: "Tausende Kleinteile, OEM-Nummern und Personalabhängigkeit.", bullets: ["OEM-Suche markiert sofort das richtige 3D-Regal", "Automatische Mindestbestandswarnung", "Barcode-Scan per Smartphone-Kamera"] },
        { tag: "B · LEBENSMITTEL & PHARMA", title: "Keine abgelaufenen Paletten mehr", pain: "Eine abgelaufene Palette kostet mehr als zwei Jahre Software.", bullets: ["3D-MHD-Farbkarte zeigt kritische Chargen", "Automatische FEFO-Sperre beim Warenausgang", "Lückenlose Chargen- & Kühlkettenverfolgung"] },
        { tag: "C · E-COMMERCE & TEXTIL", title: "Überverkäufe & Fehlkommissionierung stoppen", pain: "Hohes Bestellvolumen, falsche Picks und Retourenchaos.", bullets: ["Live-Sync mit Shopify, WooCommerce & Marktplätzen", "Sammelkommissionierung (Wave Picking)", "Schnelle Retouren (RMA) & Varianten"] },
        { tag: "D · KMU & EINFACHER BESTAND", title: "In 10 Minuten von Excel in die Cloud", pain: "Einfach wie BoxHero ohne überladene ERP-Menüs.", bullets: ["Nur 5 klare Menüs: Artikel, Eingang, Ausgang, Verlauf, 3D", "Etikettendruck & mobile Inventur", "Täglicher WhatsApp- & PDF-Bericht"] },
      ],
    },
    features: {
      eyebrow: "FUNKTIONEN",
      title: "Alles, was ein echtes Lager wirklich braucht",
      items: [
        ["Einfacher Ein- & Ausgang", "Sammelbuchungen und Umlagerungen in Sekunden."],
        ["Realistische 3D-Lagerkarte", "Innen- & Außenansicht, Live-Bewegungen und 1-Klick-Regalkopie."],
        ["Smartphone-Barcodescanner", "Kamera-Scan, Offline-Warteschlange & Thermodruck."],
        ["MHD-Karte & FEFO-Sperre", "Kritische Chargen leuchten in 3D; älteste Ware zuerst."],
        ["WhatsApp- & PDF-Berichte", "Tägliche Übersicht für die Geschäftsführung per Klick."],
        ["ERP- & Shop-Anbindung", "Live-Abgleich mit Odoo, Shopify, WooCommerce u. v. m."],
      ],
    },
    pricing: {
      eyebrow: "TRANSPARENTE PREISE",
      title: "Keine versteckten Kosten. 14 Tage gratis testen.",
      subtitle: "Keine Kreditkarte erforderlich. 1 Stunde kostenlose Einrichtung inklusive.",
      monthly: "Monatlich",
      annual: "Jährlich",
      popular: "Beliebt",
      perMonth: "/Monat",
      cta: "14 Tage kostenlos starten",
      currencySymbol: "€",
      tiers: [
        { name: "Starter", sub: "KMU & Kleines Lager", monthly: 69, annual: 55, limits: "1 Lager · 3 Nutzer · Unbegrenzte Artikel", features: ["Einfacher Warenein- / -ausgang & Verlauf", "Smartphone-Kamerascanner & Etiketten", "3D-Lagerkarte & Auslastung", "Mindestbestandswarnungen + 1h Setup"], highlighted: false },
        { name: "Wachstum", sub: "Großhandel, Food & E-Commerce", monthly: 139, annual: 111, limits: "3 Lager · 10 Nutzer · ERP & Shops", features: ["3D-MHD-Karte & FEFO-Sperre", "OEM-Teilesuche & Wave Picking", "Odoo, Shopify & WooCommerce Sync", "WhatsApp-Bericht + PDF / Excel Export"], highlighted: true },
        { name: "Enterprise & 3PL", sub: "Multi-Standort & Logistik", monthly: 279, annual: 223, limits: "Unbegrenzte Lager & Nutzer · SLA", features: ["3PL Paletten/Tag Abrechnungsbericht", "72h Kunden-Ansichtslink (Read-Only)", "Schnelle Wareneingänge & Custom ERP", "24/7 Prioritäts-Support & Schulung"], highlighted: false },
      ],
    },
    finalCta: { title: "Übernehmen Sie heute die Kontrolle über Ihr Lager.", subtitle: "In 10 Minuten eingerichtet oder sofort in der Live 3D-Demo testen.", demo: "Live-Demo öffnen", start: "Kostenlos starten" },
    footer: { tagline: "Einfache, schnelle 3D-Lagerverwaltung", security: "DSGVO & Sichere Cloud" },
  },

  es: {
    nav: { how: "Cómo funciona", sectors: "Sectores", features: "Funciones", pricing: "Precios", openApp: "Abrir App", signIn: "Iniciar sesión", startFree: "Empezar gratis" },
    hero: {
      badge: "El software de almacén 3D y stock más simple",
      titleLead: "Sepa qué hay en stock y en qué estantería —",
      titleAccent: "en 10 segundos.",
      subtitle: "Adiós al caos de Excel y a los palets caducados. Escanee códigos con su móvil, registre entradas y salidas en un clic y visualice todo su almacén en un mapa 3D en vivo.",
      demoCta: "Ver Demo 3D en Vivo",
      trialCta: "Prueba gratis 14 días",
      demoWaking: "El servidor demo se está iniciando, reintente en unos segundos.",
      m1Val: "10 min",
      m1Label: "Configuración inicial con Excel",
      m2Val: "0 €",
      m2Label: "Sin terminales extra",
      m3Val: "100%",
      m3Label: "Control 3D de stock y caducidad",
    },
    preview: { hubTitle: "Almacén Central · Mapa 3D en Vivo", hubHint: "Haga clic en cualquier estantería", liveSync: "En vivo", todayIn: "Entradas hoy", todayOut: "Salidas hoy", alerts: "Alertas", alertSummary: "2 Bajo · 1 Caducidad", unitsLabel: "uds." },
    ecosystem: "Compatible con su ERP y canales de venta actuales",
    how: {
      eyebrow: "CÓMO FUNCIONA",
      title: "Sin instalaciones complejas. Empiece en 3 pasos.",
      steps: [
        ["01", "Cree su diseño (2 min)", "Elija sector y medidas; sus estanterías 3D se generan al instante."],
        ["02", "Importe productos (3 min)", "Suba su Excel o conecte Odoo y Shopify e imprima etiquetas de código de barras."],
        ["03", "Escanee y supervise en 3D", "Cada escaneo móvil actualiza el mapa 3D al instante y genera reportes diarios."],
      ],
    },
    sectors: {
      eyebrow: "DISEÑADO PARA 4 SECTORES CLAVE",
      title: "Desde almacenes de 100 m² hasta centros logísticos de 10.000 m²",
      cta: "Empezar gratis con este sector",
      items: [
        { tag: "A · REPUESTOS Y FERRETERÍA", title: "Encuentre cualquier pieza en 5 segundos", pain: "Miles de referencias pequeñas y códigos OEM.", bullets: ["Busque por código OEM y resalte el estante en 3D", "Alertas automáticas de stock mínimo", "Escaneo con la cámara del móvil"] },
        { tag: "B · ALIMENTACIÓN Y FARMA", title: "Adiós a las pérdidas por caducidad", pain: "Un solo palet caducado cuesta más que años de software.", bullets: ["Mapa 3D de caducidad con colores de alerta", "Bloqueo FEFO automático en salidas", "Trazabilidad completa por lote"] },
        { tag: "C · E-COMMERCE Y TEXTIL", title: "Evite roturas de stock y retrasos", pain: "Errores de picking y devoluciones en picos de venta.", bullets: ["Sincronización en vivo con Shopify y WooCommerce", "Picking por oleadas (Wave Picking)", "Gestión rápida de devoluciones (RMA)"] },
        { tag: "D · PYMES Y COMERCIO", title: "Pase de Excel a la nube en 10 minutos", pain: "Simplicidad total sin menús ERP complicados.", bullets: ["Solo 5 pantallas claras: Stock, Entrada, Salida, Historial, 3D", "Impresión de etiquetas e inventario móvil", "Resumen diario por WhatsApp y PDF"] },
      ],
    },
    features: {
      eyebrow: "FUNCIONES",
      title: "Todo lo que un almacén real necesita",
      items: [
        ["Entradas y Salidas Simples", "Registre múltiples productos y transferencias en segundos."],
        ["Mapa de Almacén 3D Realista", "Vista interior/exterior, movimientos en vivo y duplicado en 1 clic."],
        ["Escáner con Cámara Móvil", "Escaneo en vivo, cola offline e impresión de etiquetas."],
        ["Mapa de Caducidad y FEFO", "Resalte lotes próximos a vencer y priorice salidas."],
        ["Resumen WhatsApp y PDF", "Comparta reportes ejecutivos diarios en un clic."],
        ["Conexión ERP y Tiendas", "Sincronice con Odoo, Shopify, WooCommerce y Excel."],
      ],
    },
    pricing: {
      eyebrow: "PRECIOS TRANSPARENTES",
      title: "Sin costes ocultos. Pruebe 14 días gratis.",
      subtitle: "Sin tarjeta de crédito. Incluye 1 hora de configuración guiada.",
      monthly: "Mensual",
      annual: "Anual",
      popular: "Más popular",
      perMonth: "/mes",
      cta: "Prueba gratis 14 días",
      currencySymbol: "€",
      tiers: [
        { name: "Inicial", sub: "Pyme y Almacén Pequeño", monthly: 69, annual: 55, limits: "1 almacén · 3 usuarios · SKUs ilimitados", features: ["Entradas, Salidas e Historial simple", "Escáner móvil y etiquetas", "Mapa 3D y control de ocupación", "Alertas de stock bajo + 1h soporte"], highlighted: false },
        { name: "Crecimiento", sub: "Mayorista, Alimentación y E-Commerce", monthly: 139, annual: 111, limits: "3 almacenes · 10 usuarios · ERP y Tiendas", features: ["Mapa 3D Caducidad y Bloqueo FEFO", "Búsqueda OEM y Wave Picking", "Sincronización Odoo, Shopify y WooCommerce", "Resumen WhatsApp + Reportes PDF/Excel"], highlighted: true },
        { name: "Empresa y 3PL", sub: "Multialmacén y Logística", monthly: 279, annual: 223, limits: "Almacenes y usuarios ilimitados · SLA", features: ["Facturación 3PL Palet/Día", "Enlace 3D de solo lectura para clientes (72h)", "Recepción rápida y ERP a medida", "Soporte prioritario 24/7"], highlighted: false },
      ],
    },
    finalCta: { title: "Tome el control de su almacén hoy.", subtitle: "Configure su almacén en 10 minutos o pruebe la demo 3D en vivo.", demo: "Abrir Demo", start: "Empezar gratis" },
    footer: { tagline: "Gestión de Almacén 3D Simple y Rápida", security: "RGPD y Nube Segura" },
  },

  fr: {
    nav: { how: "Fonctionnement", sectors: "Secteurs", features: "Fonctionnalités", pricing: "Tarifs", openApp: "Ouvrir l'App", signIn: "Connexion", startFree: "Essai gratuit" },
    hero: {
      badge: "Le logiciel d'entrepôt 3D et stock le plus simple",
      titleLead: "Sachez ce qui est en stock et sur quel rack —",
      titleAccent: "en 10 secondes.",
      subtitle: "Fini le chaos Excel et les palettes périmées. Scannez avec votre smartphone, enregistrez vos entrées/sorties en un clic et visualisez tout votre entrepôt en 3D en temps réel.",
      demoCta: "Lancer la Démo 3D",
      trialCta: "Essai gratuit 14 jours",
      demoWaking: "Le serveur de démo démarre, réessayez dans quelques secondes.",
      m1Val: "10 min",
      m1Label: "Mise en place avec Excel",
      m2Val: "0 €",
      m2Label: "Aucun terminal dédié requis",
      m3Val: "100%",
      m3Label: "Suivi 3D des racks et DLC",
    },
    preview: { hubTitle: "Entrepôt Central · Carte 3D Live", hubHint: "Cliquez sur un rack pour voir le stock", liveSync: "Synchro Live", todayIn: "Entrées jour", todayOut: "Sorties jour", alerts: "Alertes", alertSummary: "2 Bas · 1 DLC", unitsLabel: "unités" },
    ecosystem: "Compatible avec vos ERP et boutiques e-commerce",
    how: {
      eyebrow: "COMMENT ÇA MARCHE",
      title: "Zéro complexité IT. Opérationnel en 3 étapes.",
      steps: [
        ["01", "Créez votre plan (2 min)", "Indiquez vos dimensions ; vos racks 3D sont générés instantanément."],
        ["02", "Importez vos articles (3 min)", "Importez Excel ou connectez Odoo/Shopify et imprimez vos codes-barres."],
        ["03", "Scannez et suivez en 3D", "Chaque scan mobile met à jour la 3D en direct avec un résumé quotidien."],
      ],
    },
    sectors: {
      eyebrow: "CONÇU POUR 4 SECTEURS CLÉS",
      title: "De 100 m² à 10 000 m² : chaîne du froid, e-commerce et PME",
      cta: "Démarrer gratuitement",
      items: [
        { tag: "A · PIÈCES AUTO & QUINCAILLERIE", title: "Trouvez toute pièce en 5 secondes", pain: "Des milliers de petites références et codes OEM.", bullets: ["Recherche OEM → le rack s'illumine en 3D", "Alertes automatiques de stock critique", "Scan par caméra smartphone"] },
        { tag: "B · AGROALIMENTAIRE & PHARMA", title: "Zéro perte liée aux DLC", pain: "Une seule palette périmée coûte plus cher que le logiciel.", bullets: ["Carte 3D des DLC par couleur", "Verrouillage FEFO automatique en sortie", "Traçabilité complète par lot"] },
        { tag: "C · E-COMMERCE & TEXTILE", title: "Stop aux erreurs de préparation", pain: "Pics de commandes et gestion complexe des retours.", bullets: ["Synchro temps réel Shopify et WooCommerce", "Préparation par vagues (Wave Picking)", "Retours rapides (RMA) et variantes"] },
        { tag: "D · PME & GESTION SIMPLE", title: "Passez d'Excel au Cloud en 10 min", pain: "La simplicité de BoxHero sans la lourdeur d'un ERP.", bullets: ["5 écrans clairs : Stock, Entrée, Sortie, Historique, 3D", "Étiquettes codes-barres et inventaire mobile", "Résumé matinal WhatsApp et PDF"] },
      ],
    },
    features: {
      eyebrow: "FONCTIONNALITÉS",
      title: "Tout ce dont un vrai entrepôt a besoin",
      items: [
        ["Entrées & Sorties Simples", "Saisie rapide en lot et transferts d'emplacements en secondes."],
        ["Carte 3D Réaliste", "Vues intérieur/extérieur, flux en direct et duplication en 1 clic."],
        ["Scanner Caméra Mobile", "Scan caméra en direct, mode hors-ligne et étiquettes."],
        ["Carte DLC & Verrou FEFO", "Repérez les lots à risque en 3D et sortez les plus anciens d'abord."],
        ["Résumé WhatsApp & PDF", "Partagez le bilan quotidien en un clic."],
        ["Synchro ERP & Boutiques", "Connectez Odoo, Shopify, WooCommerce et Excel."],
      ],
    },
    pricing: {
      eyebrow: "TARIFS TRANSPARENTS",
      title: "Aucun frais caché. 14 jours gratuits.",
      subtitle: "Sans carte bancaire. 1 heure d'accompagnement offerte.",
      monthly: "Mensuel",
      annual: "Annuel",
      popular: "Populaire",
      perMonth: "/mois",
      cta: "Essai gratuit 14 jours",
      currencySymbol: "€",
      tiers: [
        { name: "Démarrage", sub: "PME & Petit Entrepôt", monthly: 69, annual: 55, limits: "1 entrepôt · 3 utilisateurs · SKUs illimités", features: ["Entrées, Sorties & Historique simple", "Scanner caméra mobile & étiquettes", "Carte 3D & taux d'occupation", "Alertes stock bas + 1h de mise en place"], highlighted: false },
        { name: "Croissance", sub: "Grossiste, Food & E-Commerce", monthly: 139, annual: 111, limits: "3 entrepôts · 10 utilisateurs · ERP & Shops", features: ["Carte 3D DLC & Verrouillage FEFO", "Recherche OEM & Wave Picking", "Synchro Odoo, Shopify & WooCommerce", "Résumé WhatsApp + Rapports PDF/Excel"], highlighted: true },
        { name: "Entreprise & 3PL", sub: "Multi-sites & Logistique", monthly: 279, annual: 223, limits: "Entrepôts & utilisateurs illimités · SLA", features: ["Facturation 3PL Palette/Jour", "Lien client 3D lecture seule (72h)", "Réception rapide & ERP sur mesure", "Support prioritaire 24/7"], highlighted: false },
      ],
    },
    finalCta: { title: "Prenez le contrôle de votre entrepôt aujourd'hui.", subtitle: "Prêt en 10 minutes ou explorez la démo 3D en direct.", demo: "Ouvrir la Démo", start: "Essai gratuit" },
    footer: { tagline: "Gestion d'Entrepôt 3D Simple et Rapide", security: "RGPD & Cloud Sécurisé" },
  },

  ar: {
    nav: { how: "كيف يعمل؟", sectors: "القطاعات", features: "المميزات", pricing: "الأسعار", openApp: "افتح التطبيق", signIn: "تسجيل الدخول", startFree: "ابدأ مجاناً" },
    hero: {
      badge: "أبسط نظام سحابي لإدارة المستودعات والمخزون ثلاثي الأبعاد",
      titleLead: "اعرف ما في مستودعك وأي رف —",
      titleAccent: "خلال 10 ثوانٍ.",
      subtitle: "وداعاً لفوضى الإكسل والمنتجات المفقودة ومنتهية الصلاحية. امسح الباركود بكاميرا هاتفك، سجل الإدخال والإخراج بنقرة واحدة، وشاهد مستودعك كاملاً على خريطة 3D مباشرة.",
      demoCta: "جرب العرض المباشر 3D",
      trialCta: "ابدأ تجربة مجانية 14 يوماً",
      demoWaking: "خادم العرض يستعد، يرجى المحاولة بعد ثوانٍ.",
      m1Val: "10 د",
      m1Label: "إعداد أول مستودع عبر إكسل",
      m2Val: "$0",
      m2Label: "بدون تكلفة أجهزة مسح إضافية",
      m3Val: "100%",
      m3Label: "متابعة حية للرفوف وتواريخ الصلاحية",
    },
    preview: { hubTitle: "المستودع الرئيسي · خريطة الرفوف الحية", hubHint: "انقر على أي رف لعرض المخزون", liveSync: "مزامنة حية", todayIn: "إدخال اليوم", todayOut: "إخراج اليوم", alerts: "تنبيهات", alertSummary: "2 منخفض · 1 صلاحية", unitsLabel: "قطعة" },
    ecosystem: "متكامل مع أنظمة المحاسبة والمتاجر الحالية لديك",
    how: {
      eyebrow: "كيف يعمل؟",
      title: "بدون تعقيد تقني. ابدأ اليوم في 3 خطوات.",
      steps: [
        ["01", "اختر أو ارسم مستودعك (دقيقتان)", "أدخل أبعاد المستودع والقطاع؛ تتشكل رفوفك ثلاثية الأبعاد فوراً."],
        ["02", "استورد منتجاتك (3 دقائق)", "ارفع ملف إكسل أو اربط Odoo وShopify واطبع ملصقات الباركود."],
        ["03", "أدر بالهاتف وتابع بـ 3D", "كل مسح بالهاتف يحدث الرفوف الحية ويرسل ملخصاً يومياً عبر واتساب."],
      ],
    },
    sectors: {
      eyebrow: "مصمم لـ 4 قطاعات رئيسية",
      title: "من مستودعات 100 م² إلى مراكز التبريد والتجارة الإلكترونية",
      cta: "ابدأ مجاناً بهذا القالب",
      items: [
        { tag: "A · قطع غيار السيارات والعدد", title: "اعثر على أي قطعة في 5 ثوانٍ", pain: "آلاف القطع الصغيرة وأكواد OEM والاعتماد على الموظفين.", bullets: ["ابحث برقم OEM ليضيء الرف فوراً في 3D", "تنبيه تلقائي قبل نفاد القطع الحرجة", "مسح الباركود بكاميرا الهاتف"] },
        { tag: "B · الأغذية والأدوية والتبريد", title: "لا مزيد من خسائر انتهاء الصلاحية", pain: "تلف طبلية واحدة يكلف أكثر من سنتين من الاشتراك.", bullets: ["خريطة ألوان 3D لتواريخ الصلاحية", "قفل FEFO تلقائي يمنع صرف الأحدث قبل الأقدم", "تتبع كامل للتشغيلات وغرف التبريد"] },
        { tag: "C · التجارة الإلكترونية والأزياء", title: "أوقف أخطاء التجهيز والتأخير", pain: "ضغط الطلبات وأخطاء الالتقاط والمرتجعات.", bullets: ["مزامنة فورية مع Shopify وWooCommerce", "الالتقاط الجماعي بأقصر مسار", "إدارة سريعة للمرتجعات والمقاسات"] },
        { tag: "D · الشركات الصغيرة والمتوسطة", title: "انتقل من إكسل للسحابة في 10 دقائق", pain: "بساطة فورية بدون تعقيد أنظمة ERP.", bullets: ["5 شاشات واضحة فقط: المخزون، إدخال، إخراج، السجل، 3D", "طباعة الباركود والجرد عبر الجوال", "ملخص صباحي عبر واتساب وPDF"] },
      ],
    },
    features: {
      eyebrow: "المميزات",
      title: "كل ما يحتاجه المستودع الحقيقي فعلاً",
      items: [
        ["إدخال وإخراج بسيط", "تسجيل عدة منتجات ونقلها بين الرفوف في ثوانٍ."],
        ["خريطة مستودع 3D واقعية", "عرض داخلي وخارجي وحركة مباشرة ونسخ الرف بنقرة."],
        ["ماسح باركود بكاميرا الهاتف", "مسح مباشر، عمل بدون إنترنت وطباعة ملصقات."],
        ["خريطة الصلاحية وقفل FEFO", "تمييز الدفعات القريبة من الانتهاء تلقائياً."],
        ["ملخص واتساب وتقرير PDF", "شارك تقرير الإدارة اليومي بنقرة واحدة."],
        ["ربط ERP والمتاجر", "مزامنة حية مع Odoo وShopify وWooCommerce وإكسل."],
      ],
    },
    pricing: {
      eyebrow: "أسعار شفافة",
      title: "بدون رسوم خفية. جرب مجاناً لمدة 14 يوماً.",
      subtitle: "لا حاجة لبطاقة ائتمان. يشمل ساعة إعداد مجانية مع فريقنا.",
      monthly: "شهري",
      annual: "سنوي",
      popular: "الأكثر طلباً",
      perMonth: "/شهر",
      cta: "ابدأ التجربة المجانية",
      currencySymbol: "$",
      tiers: [
        { name: "البداية", sub: "للمستودعات الصغيرة", monthly: 79, annual: 63, limits: "مستودع 1 · 3 مستخدمين · منتجات غير محدودة", features: ["إدخال وإخراج وسجل حركات بسيط", "ماسح باركود بالهاتف وطباعة ملصقات", "خريطة 3D ومتابعة الإشغال", "تنبيهات المخزون المنخفض + إعداد مجاني"], highlighted: false },
        { name: "النمو", sub: "الجملة والأغذية والتجارة الإلكترونية", monthly: 149, annual: 119, limits: "3 مستودعات · 10 مستخدمين · ربط ERP", features: ["خريطة 3D للصلاحية وقفل FEFO", "بحث OEM والالتقاط الجماعي", "مزامنة Odoo وShopify وWooCommerce", "ملخص واتساب + تقارير PDF وإكسل"], highlighted: true },
        { name: "المؤسسات و3PL", sub: "متعدد المستودعات واللوجستيات", monthly: 299, annual: 239, limits: "مستودعات ومستخدمون بلا حدود · SLA", features: ["فوترة 3PL بالطبليات والأيام", "رابط 3D للعملاء للقراءة فقط (72 ساعة)", "استلام سريع وربط ERP مخصص", "دعم أولوية 24/7 وتدريب الفريق"], highlighted: false },
      ],
    },
    finalCta: { title: "تحكم في مستودعك بالكامل اليوم.", subtitle: "أنشئ مستودعك خلال 10 دقائق أو جرب العرض المباشر الآن.", demo: "افتح العرض المباشر", start: "ابدأ مجاناً" },
    footer: { tagline: "إدارة مستودعات 3D بسيطة وسريعة", security: "سحابة آمنة وحماية بيانات" },
  },
};
