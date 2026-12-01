import type { Locale } from "@/lib/i18n";

export interface LandingCopy {
  nav: {
    platform: string;
    plan3d: string;
    comparison: string;
    roi: string;
    pricing: string;
    signIn: string;
    startTrial: string;
    openWorkspace: string;
  };
  hero: {
    badge: string;
    titleLine1: string;
    titleLine2: string;
    subtitle: string;
    launchDemo: string;
    launching: string;
    calcRoi: string;
    proof1Label: string;
    proof1Val: string;
    proof2Label: string;
    proof2Val: string;
    proof3Label: string;
    proof3Val: string;
    consoleTitle: string;
    consoleLive: string;
    modeTwin: string;
    modePlan: string;
    modeAi: string;
    layerCap: string;
    layerHeat: string;
    layerSlot: string;
    selectedBay: string;
    onHand: string;
    occupancy: string;
    temp: string;
    clickHint: string;
    aiQuestion: string;
    aiAnswer: string;
    planStep: string;
  };
  plan3d: {
    eyebrow: string;
    title: string;
    subtitle: string;
    s1Title: string;
    s1Desc: string;
    s2Title: string;
    s2Desc: string;
    s3Title: string;
    s3Desc: string;
    cta: string;
  };
  bento: {
    eyebrow: string;
    title: string;
    subtitle: string;
    cards: { tag: string; title: string; desc: string; metric: string }[];
  };
  compare: {
    eyebrow: string;
    title: string;
    subtitle: string;
    colFeature: string;
    colSim: string;
    colWms: string;
    colBaytwin: string;
    rows: [string, string, string, string][];
  };
  roi: {
    eyebrow: string;
    title: string;
    subtitle: string;
    ordersLabel: string;
    staffLabel: string;
    annualSavings: string;
    distanceSaved: string;
    payback: string;
    months: string;
    formulaNote: string;
  };
  security: {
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
    saveBadge: string;
    perMonth: string;
    popular: string;
    cta: string;
    enterpriseCta: string;
  };
  footer: {
    tagline: string;
    rights: string;
  };
}

const BASE_LANDING_COPY: Record<Exclude<Locale, "ar">, LandingCopy> = {
  en: {
    nav: {
      platform: "Architecture",
      plan3d: "Plan→3D",
      comparison: "Why BayTwin",
      roi: "ROI Calculator",
      pricing: "Pricing",
      signIn: "Sign in",
      startTrial: "Start free trial",
      openWorkspace: "Open workspace",
    },
    hero: {
      badge: "3D Digital Twin · Plan→3D Vision · Grounded AI · Live WMS",
      titleLine1: "The Spatial Operating System",
      titleLine2: "for Modern Warehouses.",
      subtitle:
        "BayTwin unifies live 3D digital twins, instant Floorplan-to-3D generation, Google OR-Tools routing, and zero-hallucination AI operations in one secure browser-native platform.",
      launchDemo: "Launch live 3D demo",
      launching: "Booting live workspace…",
      calcRoi: "Calculate ROI",
      proof1Val: "0.63 ms",
      proof1Label: "p95 spatial query @ 100k objects",
      proof2Val: "-23%",
      proof2Label: "Picking travel via OR-Tools",
      proof3Val: "RFC 6238",
      proof3Label: "TOTP 2FA · Fernet · 26 RBAC scopes",
      consoleTitle: "BAYTWIN SPATIAL ENGINE · LIVE PREVIEW",
      consoleLive: "PostgreSQL Synced",
      modeTwin: "3D Rack Twin",
      modePlan: "Plan→3D CV",
      modeAi: "AI Co-Pilot",
      layerCap: "Capacity",
      layerHeat: "Heatmap",
      layerSlot: "Slotting",
      selectedBay: "Selected Bay",
      onHand: "On-Hand Ledger",
      occupancy: "Occupancy",
      temp: "Temp",
      clickHint: "Click any steel bay to inspect live ledger state",
      aiQuestion: "Which SKUs should move closer to dispatch?",
      aiAnswer:
        "Relocating BT-4091 (Class A) from B-03 to Golden Zone A-01 saves 18.4m per pick (~$1,420/mo labor ROI). Click Approve to execute in 3D.",
      planStep: "PNG/CAD Floorplan → 84 Racks, 336 Bins & 3 Stations in 0.7s",
    },
    plan3d: {
      eyebrow: "UNFAIR ADVANTAGE · PLAN→3D ENGINE",
      title: "Upload your floorplan. Simulate in 3D in 60 seconds.",
      subtitle:
        "Legacy tools take 6 months of CAD consultants. BayTwin's built-in computer vision engine parses your drawing into real racks, aisles, zones, and addressable bins automatically.",
      s1Title: "1. Upload Drawing or Sketch",
      s1Desc: "Drop any PNG, JPG, or CAD export and enter real warehouse meters (e.g. 60m × 40m).",
      s2Title: "2. Automatic CV Segmentation",
      s2Desc: "Detects rack rows, modular pallet bays, aisles, zones, and workstations with live 2D overlay.",
      s3Title: "3. 1-to-1 Live 3D Simulation",
      s3Desc: "Projects your blueprint onto the 3D floor and creates real PostgreSQL racks, shelves, and bins.",
      cta: "Try Plan→3D in Live Demo",
    },
    bento: {
      eyebrow: "ENGINEERED FOR PRODUCTION",
      title: "Six enterprise engines. One unified platform.",
      subtitle: "Every visual object is bound to a real database record, audited, and tenant-isolated.",
      cards: [
        {
          tag: "3D DIGITAL TWIN",
          title: "Interactive Steel Racking & Live Stock Control",
          desc: "GPU InstancedMesh renders 100k+ objects with galvanized shelf decks, wooden pallets, and cartons. Click any rack to add or issue stock live.",
          metric: "6.10 MB GPU @ 100k",
        },
        {
          tag: "PRO AI SLOTTING",
          title: "Dynamic Reslotting & Co-Order Affinity",
          desc: "Detects market-basket SKU pairs and calculates exact payback before 1-click human-approved 3D relocation.",
          metric: "18–25% less travel",
        },
        {
          tag: "AI OPERATIONS",
          title: "14 Grounded Database Tools — Zero Hallucinations",
          desc: "Answers stockouts, overstock, bottlenecks, OEE, and OR-Tools routes strictly from verified SQL queries with provenance.",
          metric: "100% SQL-grounded",
        },
        {
          tag: "WHAT-IF SIMULATION",
          title: "Workforce, Forklift & Expansion Scenarios",
          desc: "Test 2× peak demand, extra pickers, forklifts, or +25% warehouse expansion with before-and-after throughput & cost KPIs.",
          metric: "Zero live-floor risk",
        },
        {
          tag: "COMPLETE WMS + OEE",
          title: "RF Scanner, FEFO, Cycle Count, Work Orders & RMA",
          desc: "Guided put-away, Zebra ZPL label printing, 3D-synced machine downtime, grounded OEE, and QC restock/scrap.",
          metric: "Immutable ledger",
        },
        {
          tag: "ENTERPRISE ERP HUB",
          title: "SAP, Odoo, Dynamics, Oracle & HMAC Webhooks",
          desc: "Fernet-encrypted credentials, field mapping, SSRF outbound firewall, and HMAC-SHA256 signed webhook delivery logs.",
          metric: "AES-128 + HMAC-256",
        },
      ],
    },
    compare: {
      eyebrow: "COMPETITIVE BENCHMARK",
      title: "Why teams replace 3 disconnected tools with BayTwin",
      subtitle: "No 6-month CAD consulting. No offline-only simulation silos.",
      colFeature: "Capability",
      colSim: "Omniverse / FlexSim / AnyLogic",
      colWms: "Legacy WMS (Manhattan / Blue Yonder)",
      colBaytwin: "BayTwin Pro",
      rows: [
        ["Browser-Native 3D Twin (Zero Install)", "Desktop / GPU Cluster", "2D / Limited", "Full WebGL 3D + 2D"],
        ["Instant Floorplan → 3D (`Plan→3D`)", "Manual CAD (Months)", "Not available", "Automatic in <1 min"],
        ["Live Stock In/Out Inside 3D Racks", "Offline simulation only", "Forms & tables only", "Direct 3D + Ledger"],
        ["Dynamic Slotting + 1-Click 3D Execute", "Simulation only", "Expensive add-on", "Built-in + Atomic Transfer"],
        ["Grounded Multi-Language AI Co-Pilot", "No", "Paid add-on", "14 DB Tools (EN/TR/DE/ES/FR)"],
        ["Time to Live Pilot", "3–6 months", "6–12 months", "Same day"],
      ],
    },
    roi: {
      eyebrow: "MEASURABLE PAYBACK",
      title: "Estimate your annual operational savings",
      subtitle: "Conservative model based on 18% picking travel reduction via OR-Tools routing & dynamic slotting.",
      ordersLabel: "Daily outbound orders",
      staffLabel: "Warehouse operators",
      annualSavings: "Est. Annual Labor Savings",
      distanceSaved: "Walking Distance Saved / yr",
      payback: "Estimated Payback",
      months: "months",
      formulaNote: "Transparent estimate: 18% travel reduction · 260 operating days/yr · $28/hr fully-loaded labor rate.",
    },
    security: {
      eyebrow: "ENTERPRISE SECURITY & ARCHITECTURE",
      title: "Built by systems engineers, verified by 124 automated tests",
      items: [
        ["RFC 6238 TOTP 2FA", "Enforced MFA login + silent rotating JWT refresh tokens"],
        ["26 Granular RBAC Scopes", "Strict multi-tenant isolation enforced on every API & WS channel"],
        ["Fernet + HMAC-SHA256", "Encrypted ERP secrets at rest, SSRF outbound guard, signed webhooks"],
        ["PostgreSQL 16 + Alembic", "Single-head migrations, /ready DB probe, encrypted backup restore drill"],
      ],
    },
    pricing: {
      eyebrow: "TRANSPARENT SAAS PRICING",
      title: "Start with one facility. Scale globally.",
      subtitle: "Every tier includes full security, audit trail, and zero hidden consulting fees.",
      monthly: "Monthly",
      annual: "Annual",
      saveBadge: "Save 20%",
      perMonth: "/mo",
      popular: "Most Popular",
      cta: "Start free trial",
      enterpriseCta: "Contact sales",
    },
    footer: {
      tagline: "Universal 3D Digital Twin & AI-Powered Enterprise Operations Platform.",
      rights: "All rights reserved.",
    },
  },

  tr: {
    nav: {
      platform: "Mimari",
      plan3d: "Plan→3D",
      comparison: "Neden BayTwin",
      roi: "ROI Hesaplayıcı",
      pricing: "Fiyatlandırma",
      signIn: "Giriş Yap",
      startTrial: "Ücretsiz Başla",
      openWorkspace: "Çalışma Alanını Aç",
    },
    hero: {
      badge: "3D Dijital İkiz · Plan→3D Görüş · Kanıtlı AI · Canlı WMS",
      titleLine1: "Modern Depolar İçin",
      titleLine2: "Mekânsal İşletim Sistemi.",
      subtitle:
        "BayTwin; canlı 3D dijital ikizi, saniyeler içinde Kat Planından 3D üretimini, Google OR-Tools rota optimizasyonunu ve uydurmasız yapay zekâ operasyon yönetimini tek güvenli platformda birleştirir.",
      launchDemo: "Canlı 3D Demoyu Başlat",
      launching: "Canlı sistem başlatılıyor…",
      calcRoi: "ROI Hesapla",
      proof1Val: "0.63 ms",
      proof1Label: "100 bin nesnede p95 uzamsal sorgu",
      proof2Val: "-%23",
      proof2Label: "OR-Tools ile toplama mesafesi tasarrufu",
      proof3Val: "RFC 6238",
      proof3Label: "TOTP 2FA · Fernet · 26 RBAC yetkisi",
      consoleTitle: "BAYTWIN MEKÂNSAL MOTOR · CANLI ÖNİZLEME",
      consoleLive: "PostgreSQL Senkron",
      modeTwin: "3D Raf İkizi",
      modePlan: "Plan→3D CV",
      modeAi: "AI Asistan",
      layerCap: "Kapasite",
      layerHeat: "Isı Haritası",
      layerSlot: "Slotting",
      selectedBay: "Seçili Raf Gözü",
      onHand: "Stok Defteri",
      occupancy: "Doluluk",
      temp: "Sıcaklık",
      clickHint: "Canlı stok durumunu incelemek için herhangi bir çelik rafa tıklayın",
      aiQuestion: "Hangi ürünler sevkiyata daha yakın taşınmalı?",
      aiAnswer:
        "BT-4091 (A Sınıfı) ürününü B-03'ten Altın Bölge A-01'e taşımak toplama başına 18.4m kazandırır (~$1,420/ay tasarruf). 3D'de taşımak için Onayla'ya tıklayın.",
      planStep: "PNG/CAD Kat Planı → 0.7 sn'de 84 Raf, 336 Göz ve 3 İstasyon",
    },
    plan3d: {
      eyebrow: "BENZERSİZ AVANTAJ · PLAN→3D MOTORU",
      title: "Kat planınızı yükleyin. 60 saniyede 3D simülasyon başlatın.",
      subtitle:
        "Klasik yazılımlar 6 ay CAD danışmanlığı gerektirir. BayTwin'in yerleşik bilgisayarlı görü motoru depo çiziminizi otomatik olarak gerçek raflara, koridorlara ve adreslenebilir gözlerle 3D'ye çevirir.",
      s1Title: "1. Çizim veya Kroki Yükleyin",
      s1Desc: "PNG, JPG veya CAD çıktınızı yükleyin ve gerçek depo ölçülerini (ör. 60m × 40m) girin.",
      s2Title: "2. Otomatik Görü Segmentasyonu",
      s2Desc: "Raf sıralarını, modüler palet gözlerini, bölgeleri ve istasyonları 2D önizleme üzerinde çıkarır.",
      s3Title: "3. Birebir Canlı 3D Simülasyon",
      s3Desc: "Çiziminizi 3D zemine altlık olarak oturtur ve PostgreSQL'de gerçek raf, kat ve stok gözleri oluşturur.",
      cta: "Canlı Demoda Plan→3D'yi Dene",
    },
    bento: {
      eyebrow: "ÜRETİM İÇİN MÜHENDİSLİK",
      title: "Altı kurumsal motor. Tek birleşik platform.",
      subtitle: "Her 3D nesne gerçek bir veritabanı kaydına bağlıdır, denetlenir ve tenant bazlı izoledir.",
      cards: [
        {
          tag: "3D DİJİTAL İKİZ",
          title: "Çelik Palet Rafları & Doğrudan 3D Stok İşlemi",
          desc: "GPU InstancedMesh ile 100 bin+ nesne, galvaniz raf tablaları, ahşap palet ve koliler. Herhangi bir rafa tıklayıp anında stok ekleyin/çıkarın.",
          metric: "100k nesne = 6.10 MB",
        },
        {
          tag: "PRO AI SLOTTING",
          title: "Dinamik Slotting & Sepet Birlikteliği",
          desc: "Birlikte sipariş edilen ürünleri tespit eder, geri ödeme süresini hesaplar ve insan onayıyla tek tıkla 3D'de taşır.",
          metric: "%18–25 daha az yürüme",
        },
        {
          tag: "AI OPERASYON MOTORU",
          title: "14 Canlı Veritabanı Aracı — Sıfır Halüsinasyon",
          desc: "Kritik stok, aşırı stok, darboğaz, OEE ve OR-Tools rotalarını yalnızca doğrulanmış SQL sonuçlarından yanıtlar.",
          metric: "%100 SQL Kanıtlı",
        },
        {
          tag: "WHAT-IF SİMÜLASYON",
          title: "İşgücü, Forklift & Depo Genişletme Senaryoları",
          desc: "2× talep artışı, ek personel, forklift veya +%25 depo genişletmesini öncesi/sonrası verim ve maliyet KPI'larıyla test edin.",
          metric: "Sıfır saha riski",
        },
        {
          tag: "TAM WMS + OEE",
          title: "El Terminali, FEFO, Sayım, İş Emirleri & RMA",
          desc: "Yönlendirmeli yerleştirme, Zebra ZPL barkod baskısı, 3D senkron makine arızaları, gerçek OEE ve iade kalite kontrol.",
          metric: "Değişmez stok defteri",
        },
        {
          tag: "KURUMSAL ERP MERKEZİ",
          title: "SAP, Odoo, Dynamics, Oracle & HMAC Webhook",
          desc: "Fernet şifreli kimlik bilgileri, alan eşleme, SSRF güvenlik duvarı ve HMAC-SHA256 imzalı webhook teslimat kayıtları.",
          metric: "AES-128 + HMAC-256",
        },
      ],
    },
    compare: {
      eyebrow: "REKABET KARŞILAŞTIRMASI",
      title: "Ekipler neden 3 ayrı yazılım yerine BayTwin seçiyor?",
      subtitle: "6 aylık CAD danışmanlığı yok. Canlı stoktan kopuk simülasyon siloları yok.",
      colFeature: "Yetenek",
      colSim: "Omniverse / FlexSim / AnyLogic",
      colWms: "Geleneksel WMS (Manhattan / Blue Yonder)",
      colBaytwin: "BayTwin Pro",
      rows: [
        ["Tarayıcı Tabanlı 3D İkiz (Kurulumsuz)", "Masaüstü / GPU Sunucu", "2D / Kısıtlı", "Tam WebGL 3D + 2D"],
        ["Anında Kat Planı → 3D (`Plan→3D`)", "Manuel CAD (Aylar sürer)", "Yok", "1 dakikada otomatik"],
        ["3D Raf İçinden Canlı Stok Ekle/Çıkar", "Sadece çevrimdışı simülasyon", "Sadece form ve tablo", "Doğrudan 3D + Defter"],
        ["Dinamik Slotting + Tek Tık 3D Taşıma", "Sadece simülasyon", "Pahalı ek modül", "Dahili + Atomik Transfer"],
        ["Çok Dilli Kanıtlı AI Operasyon Asistanı", "Yok", "Ücretli ek modül", "14 DB Aracı (TR/EN/DE/ES/FR)"],
        ["Canlı Pilota Geçiş Süresi", "3–6 ay", "6–12 ay", "Aynı gün"],
      ],
    },
    roi: {
      eyebrow: "ÖLÇÜLEBİLİR GERİ DÖNÜŞ",
      title: "Yıllık operasyonel tasarrufunuzu hesaplayın",
      subtitle: "OR-Tools rota optimizasyonu ve dinamik slotting ile %18 toplama mesafesi azalmasına dayalı şeffaf model.",
      ordersLabel: "Günlük sevkiyat siparişi",
      staffLabel: "Depo operatörü sayısı",
      annualSavings: "Tahmini Yıllık İşgücü Tasarrufu",
      distanceSaved: "Yıllık Yürüme Mesafesi Kazancı",
      payback: "Tahmini Geri Ödeme",
      months: "ay",
      formulaNote: "Şeffaf formül: %18 yürüme tasarrufu · yılda 260 iş günü · $28/saat toplam işçilik maliyeti.",
    },
    security: {
      eyebrow: "KURUMSAL GÜVENLİK VE MİMARİ",
      title: "Kıdemli sistem mimarisi, 124 otomatik testle doğrulandı",
      items: [
        ["RFC 6238 TOTP 2FA", "Zorunlu iki adımlı giriş + sessiz dönen JWT oturum yenileme"],
        ["26 İnce Ayarlı RBAC Yetkisi", "Her API ve WebSocket kanalında katı çoklu kiracı (tenant) izolasyonu"],
        ["Fernet + HMAC-SHA256", "Şifreli ERP sırları, SSRF dış ağ koruması ve imzalı webhook kayıtları"],
        ["PostgreSQL 16 + Alembic", "Tek çizgili migrasyonlar, /ready DB probu ve şifreli yedek tatbikatı"],
      ],
    },
    pricing: {
      eyebrow: "ŞEFFAF SAAS FİYATLANDIRMA",
      title: "Tek tesisle başlayın. Küresel ölçekte büyüyün.",
      subtitle: "Tüm paketlerde tam güvenlik, denetim izi ve sıfır gizli danışmanlık ücreti.",
      monthly: "Aylık",
      annual: "Yıllık",
      saveBadge: "%20 Tasarruf",
      perMonth: "/ay",
      popular: "En Popüler",
      cta: "Ücretsiz Başla",
      enterpriseCta: "Satışla Görüş",
    },
    footer: {
      tagline: "Evrensel 3D Dijital İkiz ve Yapay Zekâ Destekli Kurumsal Operasyon Platformu.",
      rights: "Tüm hakları saklıdır.",
    },
  },

  de: {
    nav: {
      platform: "Architektur",
      plan3d: "Plan→3D",
      comparison: "Warum BayTwin",
      roi: "ROI-Rechner",
      pricing: "Preise",
      signIn: "Anmelden",
      startTrial: "Kostenlos testen",
      openWorkspace: "Workspace öffnen",
    },
    hero: {
      badge: "3D-Digital-Twin · Plan→3D Vision · Verifizierte KI · Live-WMS",
      titleLine1: "Das räumliche Betriebssystem",
      titleLine2: "für moderne Lager.",
      subtitle:
        "BayTwin vereint Echtzeit-3D-Zwillinge, sofortige Grundriss-zu-3D-Generierung, Google OR-Tools-Routing und halluzinationsfreie KI-Steuerung in einer sicheren Browser-Plattform.",
      launchDemo: "Live-3D-Demo starten",
      launching: "Live-Workspace wird gestartet…",
      calcRoi: "ROI berechnen",
      proof1Val: "0.63 ms",
      proof1Label: "p95-Abfrage bei 100k Objekten",
      proof2Val: "-23%",
      proof2Label: "Laufweg-Ersparnis via OR-Tools",
      proof3Val: "RFC 6238",
      proof3Label: "TOTP 2FA · Fernet · 26 RBAC-Rechte",
      consoleTitle: "BAYTWIN SPATIAL ENGINE · LIVE-VORSCHAU",
      consoleLive: "PostgreSQL Synchron",
      modeTwin: "3D-Regalzwilling",
      modePlan: "Plan→3D CV",
      modeAi: "KI-Copilot",
      layerCap: "Kapazität",
      layerHeat: "Heatmap",
      layerSlot: "Slotting",
      selectedBay: "Ausgewähltes Fach",
      onHand: "Bestand",
      occupancy: "Auslastung",
      temp: "Temp.",
      clickHint: "Klicken Sie auf ein Regal für Live-Bestandsdaten",
      aiQuestion: "Welche Artikel sollten näher an den Versand?",
      aiAnswer:
        "Umlagerung von BT-4091 (Klasse A) nach A-01 spart 18,4m pro Pick (~$1.420/Monat). Mit einem Klick in 3D ausführen.",
      planStep: "PNG/CAD-Grundriss → 84 Regale, 336 Fächer & 3 Stationen in 0,7s",
    },
    plan3d: {
      eyebrow: "EINZIGARTIGER VORTEIL · PLAN→3D",
      title: "Grundriss hochladen. In 60 Sekunden in 3D simulieren.",
      subtitle:
        "Statt 6 Monaten CAD-Beratung erkennt unsere Computer-Vision-Engine Regale, Gänge und Zonen automatisch aus Ihrem Plan.",
      s1Title: "1. Plan oder Skizze hochladen",
      s1Desc: "PNG, JPG oder CAD-Export hochladen und reale Hallenmaße eingeben.",
      s2Title: "2. Automatische CV-Erkennung",
      s2Desc: "Erkennt Regalreihen, Stellplätze, Zonen und Arbeitsplätze mit 2D-Vorschau.",
      s3Title: "3. 1-zu-1 Live-3D-Simulation",
      s3Desc: "Projiziert den Grundriss auf den 3D-Boden und erstellt echte PostgreSQL-Lagerplätze.",
      cta: "Plan→3D in der Demo testen",
    },
    bento: {
      eyebrow: "FÜR DEN PRODUKTIVEINSATZ GEBAUT",
      title: "Sechs Enterprise-Engines. Eine Plattform.",
      subtitle: "Jedes 3D-Objekt ist mit echten Datenbankdaten verbunden, auditiert und mandantengetrennt.",
      cards: [
        { tag: "3D-DIGITAL-TWIN", title: "Stahlregale & Live-Bestandsbuchung", desc: "GPU InstancedMesh für 100k+ Objekte mit Paletten und Kartons. Bestand direkt im 3D-Regal buchen.", metric: "6,10 MB GPU @ 100k" },
        { tag: "PRO KI-SLOTTING", title: "Dynamisches Slotting & Affinität", desc: "Erkennt gemeinsam bestellte SKUs und berechnet den ROI vor der 1-Klick-Umlagerung.", metric: "18–25% weniger Weg" },
        { tag: "KI-OPERATIONEN", title: "14 SQL-basierte Tools — Keine Halluzinationen", desc: "Antwortet zu Engpässen, Überbestand, OEE und Routen strikt auf Basis echter Daten.", metric: "100% SQL-verifiziert" },
        { tag: "WHAT-IF-SIMULATION", title: "Personal-, Stapler- & Flächen-Szenarien", desc: "Testen Sie 2× Auftragsspitzen, mehr Picker oder +25% Erweiterung mit Vorher/Nachher-KPIs.", metric: "Kein Betriebsrisiko" },
        { tag: "KOMPLETT-WMS + OEE", title: "Scanner, FEFO, Inventur, Wartung & RMA", desc: "Geführte Einlagerung, Zebra-ZPL-Etiketten, 3D-Störungsstatus und OEE.", metric: "Revisionssicher" },
        { tag: "ENTERPRISE ERP HUB", title: "SAP, Odoo, Dynamics, Oracle & HMAC", desc: "Fernet-Verschlüsselung, Feldmapping, SSRF-Schutz und signierte Webhooks.", metric: "AES-128 + HMAC-256" },
      ],
    },
    compare: {
      eyebrow: "WETTBEWERBSVERGLEICH",
      title: "Warum Teams 3 Tools durch BayTwin ersetzen",
      subtitle: "Keine 6-monatigen CAD-Projekte. Keine isolierten Offline-Simulationen.",
      colFeature: "Funktion",
      colSim: "Omniverse / FlexSim / AnyLogic",
      colWms: "Klassisches WMS",
      colBaytwin: "BayTwin Pro",
      rows: [
        ["Browser-nativer 3D-Twin", "Desktop / GPU-Cluster", "2D / Begrenzt", "WebGL 3D + 2D"],
        ["Sofortiger Grundriss → 3D", "Manuelles CAD", "Nicht verfügbar", "Automatisch (<1 Min.)"],
        ["Live-Buchung direkt im 3D-Regal", "Nur Offline-Sim", "Nur Tabellen", "Direkt 3D + Ledger"],
        ["Dynamisches Slotting + 1-Klick", "Nur Simulation", "Teures Add-on", "Integriert + Atomar"],
        ["Mehrsprachiger KI-Copilot", "Nein", "Kostenpflichtig", "14 DB-Tools (5 Sprachen)"],
        ["Zeit bis zum Live-Piloten", "3–6 Monate", "6–12 Monate", "Am selben Tag"],
      ],
    },
    roi: {
      eyebrow: "MESSBARE AMORTISATION",
      title: "Berechnen Sie Ihre jährliche Ersparnis",
      subtitle: "Konservatives Modell mit 18% weniger Kommissionierweg durch OR-Tools & Slotting.",
      ordersLabel: "Tägliche Versandaufträge",
      staffLabel: "Lagermitarbeiter",
      annualSavings: "Gesch. jährliche Ersparnis",
      distanceSaved: "Eingesparte Laufstrecke / Jahr",
      payback: "Amortisationszeit",
      months: "Monate",
      formulaNote: "Transparente Berechnung: 18% weniger Weg · 260 Arbeitstage · $28/Std. Arbeitskosten.",
    },
    security: {
      eyebrow: "ENTERPRISE-SICHERHEIT",
      title: "Entwickelt für Produktion, verifiziert durch 124 Tests",
      items: [
        ["RFC 6238 TOTP 2FA", "Erzwungene 2FA-Anmeldung & rotierende JWT-Refresh-Tokens"],
        ["26 RBAC-Berechtigungen", "Strikte Mandantentrennung auf jedem API- und WS-Kanal"],
        ["Fernet + HMAC-SHA256", "Verschlüsselte ERP-Zugänge, SSRF-Guard & signierte Webhooks"],
        ["PostgreSQL 16 + Alembic", "Saubere Migrationen, /ready-Probe & verschlüsselte Backups"],
      ],
    },
    pricing: {
      eyebrow: "TRANSPARENTE PREISE",
      title: "Starten Sie mit einem Standort. Skalieren Sie global.",
      subtitle: "Alle Tarife inklusive Sicherheit, Audit-Log und ohne versteckte Beratungskosten.",
      monthly: "Monatlich",
      annual: "Jährlich",
      saveBadge: "20% sparen",
      perMonth: "/Monat",
      popular: "Beliebt",
      cta: "Kostenlos testen",
      enterpriseCta: "Vertrieb kontaktieren",
    },
    footer: {
      tagline: "Universeller 3D-Digital-Twin & KI-gestützte Enterprise-Operations-Plattform.",
      rights: "Alle Rechte vorbehalten.",
    },
  },

  es: {
    nav: {
      platform: "Arquitectura",
      plan3d: "Plan→3D",
      comparison: "Por qué BayTwin",
      roi: "Calculadora ROI",
      pricing: "Precios",
      signIn: "Iniciar sesión",
      startTrial: "Prueba gratis",
      openWorkspace: "Abrir espacio",
    },
    hero: {
      badge: "Gemelo Digital 3D · Plan→3D Visión · IA Verificada · WMS en Vivo",
      titleLine1: "El Sistema Operativo Espacial",
      titleLine2: "para Almacenes Modernos.",
      subtitle:
        "BayTwin unifica gemelos digitales 3D en tiempo real, generación instantánea de Planos a 3D, rutas Google OR-Tools e IA sin alucinaciones en una sola plataforma segura.",
      launchDemo: "Iniciar demo 3D en vivo",
      launching: "Iniciando espacio en vivo…",
      calcRoi: "Calcular ROI",
      proof1Val: "0.63 ms",
      proof1Label: "Consulta espacial p95 @ 100k objetos",
      proof2Val: "-23%",
      proof2Label: "Distancia de picking con OR-Tools",
      proof3Val: "RFC 6238",
      proof3Label: "TOTP 2FA · Fernet · 26 permisos RBAC",
      consoleTitle: "MOTOR ESPACIAL BAYTWIN · VISTA EN VIVO",
      consoleLive: "PostgreSQL Sincronizado",
      modeTwin: "Gemelo 3D",
      modePlan: "Plan→3D CV",
      modeAi: "Copiloto IA",
      layerCap: "Capacidad",
      layerHeat: "Mapa Calor",
      layerSlot: "Slotting",
      selectedBay: "Ubicación Seleccionada",
      onHand: "Stock Real",
      occupancy: "Ocupación",
      temp: "Temp.",
      clickHint: "Haz clic en cualquier rack para ver su inventario real",
      aiQuestion: "¿Qué SKUs deberían acercarse a expedición?",
      aiAnswer:
        "Mover BT-4091 (Clase A) de B-03 a Zona Dorada A-01 ahorra 18.4m por pick (~$1,420/mes). Aprueba para ejecutar en 3D.",
      planStep: "Plano PNG/CAD → 84 Racks, 336 Ubicaciones y 3 Estaciones en 0.7s",
    },
    plan3d: {
      eyebrow: "VENTAJA ÚNICA · MOTOR PLAN→3D",
      title: "Sube tu plano. Simula en 3D en 60 segundos.",
      subtitle:
        "Sin 6 meses de consultores CAD. Nuestra visión artificial convierte tu plano en racks, pasillos y zonas reales automáticamente.",
      s1Title: "1. Sube tu Plano o Boceto",
      s1Desc: "Sube cualquier PNG, JPG o plano CAD e indica las medidas reales en metros.",
      s2Title: "2. Segmentación Automática CV",
      s2Desc: "Detecta filas de racks, niveles, zonas y estaciones con vista previa 2D.",
      s3Title: "3. Simulación 3D 1-a-1 en Vivo",
      s3Desc: "Proyecta el plano en el suelo 3D y crea racks y ubicaciones reales en PostgreSQL.",
      cta: "Probar Plan→3D en Demo",
    },
    bento: {
      eyebrow: "INGENIERÍA PARA PRODUCCIÓN",
      title: "Seis motores empresariales. Una plataforma.",
      subtitle: "Cada objeto 3D está conectado a datos reales, auditado y aislado por tenant.",
      cards: [
        { tag: "GEMELO DIGITAL 3D", title: "Racks Metálicos y Stock Directo en 3D", desc: "GPU InstancedMesh para 100k+ objetos con palets y cajas. Añade o retira stock desde el rack 3D.", metric: "6.10 MB GPU @ 100k" },
        { tag: "SLOTTING IA PRO", title: "Slotting Dinámico y Afinidad de Pedidos", desc: "Detecta SKUs pedidos juntos y calcula el retorno antes de moverlos en 3D con 1 clic.", metric: "18–25% menos recorrido" },
        { tag: "OPERACIONES IA", title: "14 Herramientas SQL — Cero Alucinaciones", desc: "Responde sobre roturas, sobrestock, cuellos de botella, OEE y rutas con datos verificados.", metric: "100% basado en SQL" },
        { tag: "SIMULACIÓN WHAT-IF", title: "Personal, Montacargas y Expansión", desc: "Simula picos 2×, más operarios o +25% de espacio con KPIs de antes y después.", metric: "Cero riesgo operativo" },
        { tag: "WMS COMPLETO + OEE", title: "Escáner RF, FEFO, Conteos, OEE y RMA", desc: "Ubicación guiada, etiquetas Zebra ZPL, paros sincronizados en 3D y devoluciones QC.", metric: "Libro inmutable" },
        { tag: "HUB ERP EMPRESARIAL", title: "SAP, Odoo, Dynamics, Oracle y Webhooks", desc: "Credenciales Fernet, mapeo de campos, firewall SSRF y webhooks firmados HMAC-SHA256.", metric: "AES-128 + HMAC-256" },
      ],
    },
    compare: {
      eyebrow: "COMPARATIVA COMPETITIVA",
      title: "Por qué los equipos reemplazan 3 sistemas por BayTwin",
      subtitle: "Sin consultoría CAD de 6 meses. Sin simulaciones desconectadas.",
      colFeature: "Capacidad",
      colSim: "Omniverse / FlexSim / AnyLogic",
      colWms: "WMS Tradicional",
      colBaytwin: "BayTwin Pro",
      rows: [
        ["Gemelo 3D en Navegador", "Escritorio / GPU", "2D / Limitado", "WebGL 3D + 2D"],
        ["Plano → 3D Instantáneo", "CAD manual (meses)", "No disponible", "Automático (<1 min)"],
        ["Entradas/Salidas en Racks 3D", "Solo offline", "Solo tablas", "Directo 3D + Libro"],
        ["Slotting Dinámico + 1 Clic", "Solo simulación", "Módulo costoso", "Integrado + Atómico"],
        ["Copiloto IA Multilingüe", "No", "De pago", "14 Herramientas (5 idiomas)"],
        ["Tiempo hasta Piloto", "3–6 meses", "6–12 meses", "El mismo día"],
      ],
    },
    roi: {
      eyebrow: "RETORNO MEDIBLE",
      title: "Calcula tu ahorro operativo anual",
      subtitle: "Modelo conservador basado en 18% menos recorrido con OR-Tools y slotting dinámico.",
      ordersLabel: "Pedidos diarios de salida",
      staffLabel: "Operarios de almacén",
      annualSavings: "Ahorro Laboral Anual Est.",
      distanceSaved: "Distancia Ahorrada / año",
      payback: "Retorno Estimado",
      months: "meses",
      formulaNote: "Cálculo transparente: 18% menos recorrido · 260 días/año · $28/hora mano de obra.",
    },
    security: {
      eyebrow: "SEGURIDAD Y ARQUITECTURA",
      title: "Diseñado por arquitectos, verificado con 124 pruebas",
      items: [
        ["RFC 6238 TOTP 2FA", "MFA obligatorio y rotación silenciosa de tokens JWT"],
        ["26 Permisos RBAC", "Aislamiento multi-tenant estricto en cada API y WebSocket"],
        ["Fernet + HMAC-SHA256", "Secretos ERP cifrados, protección SSRF y webhooks firmados"],
        ["PostgreSQL 16 + Alembic", "Migraciones limpias, sonda /ready y copias cifradas"],
      ],
    },
    pricing: {
      eyebrow: "PRECIOS TRANSPARENTES",
      title: "Empieza con un almacén. Escala globalmente.",
      subtitle: "Todos los planes incluyen seguridad completa, auditoría y cero costos ocultos.",
      monthly: "Mensual",
      annual: "Anual",
      saveBadge: "Ahorra 20%",
      perMonth: "/mes",
      popular: "Más Popular",
      cta: "Empezar gratis",
      enterpriseCta: "Contactar ventas",
    },
    footer: {
      tagline: "Plataforma Universal de Gemelo Digital 3D y Operaciones con IA.",
      rights: "Todos los derechos reservados.",
    },
  },

  fr: {
    nav: {
      platform: "Architecture",
      plan3d: "Plan→3D",
      comparison: "Pourquoi BayTwin",
      roi: "Calculateur ROI",
      pricing: "Tarifs",
      signIn: "Connexion",
      startTrial: "Essai gratuit",
      openWorkspace: "Ouvrir l'espace",
    },
    hero: {
      badge: "Jumeau Numérique 3D · Vision Plan→3D · IA Vérifiée · WMS Live",
      titleLine1: "Le Système d'Exploitation Spatial",
      titleLine2: "des Entrepôts Modernes.",
      subtitle:
        "BayTwin réunit jumeau numérique 3D temps réel, génération instantanée Plan-vers-3D, routage Google OR-Tools et IA sans hallucination dans une plateforme web sécurisée.",
      launchDemo: "Lancer la démo 3D en direct",
      launching: "Démarrage de l'espace…",
      calcRoi: "Calculer le ROI",
      proof1Val: "0.63 ms",
      proof1Label: "Requête spatiale p95 @ 100k objets",
      proof2Val: "-23%",
      proof2Label: "Trajets réduits via OR-Tools",
      proof3Val: "RFC 6238",
      proof3Label: "TOTP 2FA · Fernet · 26 droits RBAC",
      consoleTitle: "MOTEUR SPATIAL BAYTWIN · APERÇU LIVE",
      consoleLive: "PostgreSQL Synchronisé",
      modeTwin: "Jumeau 3D",
      modePlan: "Plan→3D CV",
      modeAi: "Copilote IA",
      layerCap: "Capacité",
      layerHeat: "Thermique",
      layerSlot: "Slotting",
      selectedBay: "Emplacement Sélectionné",
      onHand: "Stock Réel",
      occupancy: "Occupation",
      temp: "Temp.",
      clickHint: "Cliquez sur un rack pour inspecter son stock en direct",
      aiQuestion: "Quels SKU rapprocher de l'expédition ?",
      aiAnswer:
        "Déplacer BT-4091 (Classe A) de B-03 vers A-01 économise 18,4m/pick (~$1 420/mois). Approuvez pour exécuter en 3D.",
      planStep: "Plan PNG/CAD → 84 Racks, 336 Emplacements & 3 Postes en 0,7s",
    },
    plan3d: {
      eyebrow: "AVANTAGE UNIQUE · MOTEUR PLAN→3D",
      title: "Importez votre plan. Simulez en 3D en 60 secondes.",
      subtitle:
        "Fini les 6 mois de conseil CAO. Notre moteur de vision par ordinateur transforme votre plan en racks, allées et zones réels automatiquement.",
      s1Title: "1. Importez un Plan ou Croquis",
      s1Desc: "Déposez un PNG, JPG ou export CAO avec les dimensions réelles en mètres.",
      s2Title: "2. Segmentation Automatique CV",
      s2Desc: "Détecte rangées de racks, alvéoles, zones et postes avec aperçu 2D.",
      s3Title: "3. Simulation 3D 1-pour-1 en Direct",
      s3Desc: "Projette le plan au sol 3D et crée les racks et emplacements dans PostgreSQL.",
      cta: "Essayer Plan→3D en Démo",
    },
    bento: {
      eyebrow: "CONÇU POUR LA PRODUCTION",
      title: "Six moteurs d'entreprise. Une plateforme unifiée.",
      subtitle: "Chaque objet 3D est lié à la base de données, audité et isolé par locataire.",
      cards: [
        { tag: "JUMEAU NUMÉRIQUE 3D", title: "Racks Acier & Stock Direct en 3D", desc: "GPU InstancedMesh pour 100k+ objets avec palettes et cartons. Ajoutez ou sortez du stock en 3D.", metric: "6,10 Mo GPU @ 100k" },
        { tag: "SLOTTING IA PRO", title: "Slotting Dynamique & Affinité", desc: "Détecte les SKU commandés ensemble et calcule le ROI avant déplacement 3D en 1 clic.", metric: "18–25% trajets en moins" },
        { tag: "OPÉRATIONS IA", title: "14 Outils SQL — Zéro Hallucination", desc: "Répond sur ruptures, surstocks, goulots, TRS/OEE et trajets à partir de données vérifiées.", metric: "100% basé sur SQL" },
        { tag: "SIMULATION WHAT-IF", title: "Effectifs, Chariots & Extension", desc: "Testez un pic 2×, plus d'opérateurs ou +25% de surface avec KPIs avant/après.", metric: "Zéro risque terrain" },
        { tag: "WMS COMPLET + OEE", title: "Scanner RF, FEFO, Inventaire & RMA", desc: "Rangement guidé, étiquettes Zebra ZPL, pannes synchronisées 3D et retours QC.", metric: "Registre immuable" },
        { tag: "HUB ERP ENTREPRISE", title: "SAP, Odoo, Dynamics, Oracle & Webhooks", desc: "Identifiants Fernet, mappage, pare-feu SSRF et webhooks signés HMAC-SHA256.", metric: "AES-128 + HMAC-256" },
      ],
    },
    compare: {
      eyebrow: "BENCHMARK CONCURRENTIEL",
      title: "Pourquoi remplacer 3 outils par BayTwin",
      subtitle: "Sans 6 mois de CAO. Sans simulations hors-ligne déconnectées.",
      colFeature: "Capacité",
      colSim: "Omniverse / FlexSim / AnyLogic",
      colWms: "WMS Classique",
      colBaytwin: "BayTwin Pro",
      rows: [
        ["Jumeau 3D Navigateur", "Bureau / Cluster GPU", "2D / Limité", "WebGL 3D + 2D"],
        ["Plan → 3D Instantané", "CAO manuel (mois)", "Indisponible", "Automatique (<1 min)"],
        ["Stock en Direct dans les Racks 3D", "Simulation hors-ligne", "Formulaires seuls", "3D Direct + Registre"],
        ["Slotting Dynamique + 1 Clic 3D", "Simulation seule", "Module coûteux", "Intégré + Atomique"],
        ["Copilote IA Multilingue", "Non", "Option payante", "14 Outils (5 langues)"],
        ["Délai de Mise en Pilote", "3–6 mois", "6–12 mois", "Le jour même"],
      ],
    },
    roi: {
      eyebrow: "RETOUR MESURABLE",
      title: "Estimez vos économies annuelles",
      subtitle: "Modèle prudent basé sur 18% de réduction des déplacements via OR-Tools et slotting.",
      ordersLabel: "Commandes expédiées / jour",
      staffLabel: "Opérateurs d'entrepôt",
      annualSavings: "Économies Annuelles Est.",
      distanceSaved: "Distance Économisée / an",
      payback: "Retour Estimé",
      months: "mois",
      formulaNote: "Formule transparente : 18% trajets en moins · 260 jours/an · $28/h coût horaire.",
    },
    security: {
      eyebrow: "SÉCURITÉ & ARCHITECTURE",
      title: "Conçu par des architectes, vérifié par 124 tests",
      items: [
        ["RFC 6238 TOTP 2FA", "MFA imposé et rotation silencieuse des jetons JWT"],
        ["26 Droits RBAC", "Isolation multi-locataire stricte sur chaque API et WebSocket"],
        ["Fernet + HMAC-SHA256", "Secrets ERP chiffrés, garde SSRF et webhooks signés"],
        ["PostgreSQL 16 + Alembic", "Migrations propres, sonde /ready et sauvegardes chiffrées"],
      ],
    },
    pricing: {
      eyebrow: "TARIFS TRANSPARENTS",
      title: "Démarrez sur un site. Déployez à l'international.",
      subtitle: "Sécurité complète, journal d'audit et zéro frais cachés inclus.",
      monthly: "Mensuel",
      annual: "Annuel",
      saveBadge: "-20%",
      perMonth: "/mois",
      popular: "Populaire",
      cta: "Essai gratuit",
      enterpriseCta: "Contacter les ventes",
    },
    footer: {
      tagline: "Plateforme Universelle de Jumeau Numérique 3D et d'Opérations par IA.",
      rights: "Tous droits réservés.",
    },
  },
};

export const LANDING_COPY: Record<Locale, LandingCopy> = {
  ...BASE_LANDING_COPY,
  ar: BASE_LANDING_COPY.en,
};
