"use client";
import React, { useEffect } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "sonner";
import { useAuthStore } from "@/lib/auth-store";
import { useLocaleStore } from "@/lib/i18n";
import { PwaRegistrar } from "@/components/pwa/pwa-install";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 30_000 },
  },
});

function AuthHydrator({ children }: { children: React.ReactNode }) {
  const hydrate = useAuthStore((s) => s.hydrate);
  const hydrateLocale = useLocaleStore((s) => s.hydrate);
  useEffect(() => {
    hydrate();
    hydrateLocale();
  }, [hydrate, hydrateLocale]);
  return <>{children}</>;
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <PwaRegistrar />
        <Toaster position="top-center" richColors closeButton duration={3000} />
        <AuthHydrator>{children}</AuthHydrator>
      </TooltipProvider>
    </QueryClientProvider>
  );
}
