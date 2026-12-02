"use client";
import React, { useEffect, useState } from "react";
import { Download, Smartphone, CheckCircle2, Share2, X } from "lucide-react";
import { useLocaleStore } from "@/lib/i18n";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

let deferredPromptGlobal: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function notifyListeners() {
  listeners.forEach((fn) => fn());
}

export function usePwaInstall() {
  const [canInstallPwa, setCanInstallPwa] = useState(false);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIos, setIsIos] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const standalone =
      window.matchMedia?.("(display-mode: standalone)")?.matches ||
      (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
    setIsInstalled(standalone);
    setIsIos(/iphone|ipad|ipod/i.test(window.navigator.userAgent));

    const sync = () => setCanInstallPwa(!!deferredPromptGlobal);
    sync();
    listeners.add(sync);
    return () => {
      listeners.delete(sync);
    };
  }, []);

  const triggerPwaInstall = async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    if (!deferredPromptGlobal) return "unavailable";
    await deferredPromptGlobal.prompt();
    const choice = await deferredPromptGlobal.userChoice;
    if (choice.outcome === "accepted") {
      deferredPromptGlobal = null;
      notifyListeners();
      setIsInstalled(true);
    }
    return choice.outcome;
  };

  return { canInstallPwa, isInstalled, isIos, triggerPwaInstall };
}

export function PwaRegistrar() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      deferredPromptGlobal = e as BeforeInstallPromptEvent;
      notifyListeners();
    };
    const onInstalled = () => {
      deferredPromptGlobal = null;
      notifyListeners();
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  return null;
}

export function PwaDownloadBanner({ compact = false }: { compact?: boolean }) {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const { canInstallPwa, isInstalled, isIos, triggerPwaInstall } = usePwaInstall();
  const [showIosGuide, setShowIosGuide] = useState(false);

  if (isInstalled) return null;

  const handlePwaClick = async () => {
    const res = await triggerPwaInstall();
    if (res === "unavailable") {
      setShowIosGuide(true);
    }
  };

  if (compact) {
    return (
      <div className="space-y-2 rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50 to-indigo-50 p-3">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white">
            <Smartphone className="h-4 w-4" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-slate-900">
              {isTr ? "BayTwin Mobil Uygulama" : "BayTwin Mobile App"}
            </p>
            <p className="text-[10px] text-slate-600">
              {isTr ? "Android APK veya PWA olarak yükleyin" : "Install as Android APK or PWA"}
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <a
            href="https://github.com/ibrahimbalta/warehousetwin/raw/main/android-apk/baytwin.apk"
            download="BayTwin.apk"
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-2 text-[11px] font-bold text-white shadow-sm transition hover:bg-emerald-700"
          >
            <Download className="h-3.5 w-3.5" />
            {isTr ? "APK İndir" : "Download APK"}
          </a>
          <button
            type="button"
            onClick={handlePwaClick}
            className="inline-flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-2.5 py-2 text-[11px] font-bold text-white shadow-sm transition hover:bg-blue-700"
          >
            <Smartphone className="h-3.5 w-3.5" />
            {canInstallPwa ? (isTr ? "PWA Yükle" : "Install PWA") : (isTr ? "Ana Ekrana Ekle" : "Add to Home")}
          </button>
        </div>
        {showIosGuide && (
          <div className="relative rounded-lg border border-blue-200 bg-white p-2.5 text-[11px] text-slate-700">
            <button
              type="button"
              onClick={() => setShowIosGuide(false)}
              className="absolute right-2 top-2 text-slate-400 hover:text-slate-700"
            >
              <X className="h-3.5 w-3.5" />
            </button>
            <p className="font-bold text-slate-900">
              {isIos
                ? isTr ? "iPhone / iPad Kurulumu:" : "iPhone / iPad Install:"
                : isTr ? "Tarayıcıdan Kurulum:" : "Browser Install:"}
            </p>
            <p className="mt-0.5 pr-4">
              {isIos
                ? isTr
                  ? "Alt menüdeki Paylaş (↑) simgesine dokunun → 'Ana Ekrana Ekle' seçin."
                  : "Tap Share (↑) at the bottom → select 'Add to Home Screen'."
                : isTr
                  ? "Tarayıcı menüsünden (⋮) 'Uygulamayı yükle' veya 'Ana ekrana ekle' seçeneğine dokunun."
                  : "Open browser menu (⋮) → tap 'Install app' or 'Add to Home screen'."}
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-indigo-200 bg-gradient-to-r from-indigo-50 via-blue-50 to-emerald-50 p-3.5 shadow-sm">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 text-white shadow-sm">
            <Smartphone className="h-5 w-5" />
          </div>
          <div>
            <p className="text-xs font-extrabold text-slate-900">
              {isTr ? "Telefonunuza Uygulama Olarak İndirin" : "Install BayTwin on Your Phone"}
            </p>
            <p className="text-[11px] text-slate-600">
              {isTr ? "Android APK veya tek tıkla PWA kurulumu" : "Direct Android APK or 1-tap PWA install"}
            </p>
          </div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <a
          href="https://github.com/ibrahimbalta/warehousetwin/raw/main/android-apk/baytwin.apk"
          download="BayTwin.apk"
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-bold text-white shadow-sm transition active:scale-[0.98] hover:bg-emerald-700"
        >
          <Download className="h-4 w-4" />
          {isTr ? "Android APK İndir" : "Download APK"}
        </a>
        <button
          type="button"
          onClick={handlePwaClick}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-blue-600 px-3 py-2.5 text-xs font-bold text-white shadow-sm transition active:scale-[0.98] hover:bg-blue-700"
        >
          {canInstallPwa ? <CheckCircle2 className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
          {canInstallPwa
            ? isTr ? "PWA Kur (1 Tık)" : "Install PWA"
            : isTr ? "Ana Ekrana Ekle" : "Add to Home"}
        </button>
      </div>

      {showIosGuide && (
        <div className="relative mt-2.5 rounded-xl border border-blue-200 bg-white p-2.5 text-[11px] text-slate-700">
          <button
            type="button"
            onClick={() => setShowIosGuide(false)}
            className="absolute right-2 top-2 text-slate-400 hover:text-slate-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
          <p className="font-bold text-slate-900">
            {isIos
              ? isTr ? "iOS (Safari) Kurulum Adımları" : "iOS (Safari) Steps"
              : isTr ? "PWA Kurulum Adımları" : "PWA Install Steps"}
          </p>
          <p className="mt-0.5 pr-4">
            {isIos
              ? isTr
                ? "1) Alttaki Paylaş (↑) butonuna dokunun. 2) 'Ana Ekrana Ekle' seçip onaylayın."
                : "1) Tap Share (↑) below. 2) Select 'Add to Home Screen'."
              : isTr
                ? "Tarayıcının sağ üst menüsünden (⋮) 'Uygulamayı yükle' seçeneğine dokunun veya doğrudan soldaki 'Android APK İndir' butonunu kullanın."
                : "Tap browser menu (⋮) → 'Install app', or tap 'Download APK' directly."}
          </p>
        </div>
      )}
    </div>
  );
}
