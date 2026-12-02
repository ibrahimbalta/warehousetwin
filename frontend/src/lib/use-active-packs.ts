"use client";

import { useQuery } from "@tanstack/react-query";
import { api } from "@/lib/api";
import { useAuthStore } from "@/lib/auth-store";

export interface ActiveIndustryPack {
  id: string;
  name_en: string;
  name_tr: string;
  category: string;
  enabled: boolean;
  validation_rules?: Record<string, boolean>;
}

interface PacksResponse {
  total: number;
  enabled_count: number;
  packs: ActiveIndustryPack[];
}

export function useActivePacks() {
  const { isAuthenticated, activeOrgId } = useAuthStore();

  const { data } = useQuery<PacksResponse>({
    queryKey: ["industry-packs", activeOrgId],
    queryFn: () => api.get("/sectors/packs"),
    enabled: isAuthenticated && !!activeOrgId,
    staleTime: 30_000,
  });

  const activePacks = (data?.packs ?? []).filter((p) => p.enabled);
  const ids = new Set(activePacks.map((p) => p.id));
  const hasRule = (key: string) => activePacks.some((p) => Boolean(p.validation_rules?.[key]));

  return {
    activePacks,
    hasFefoExpiry:
      hasRule("require_fefo") ||
      hasRule("require_expiry") ||
      ids.has("food_beverage") ||
      ids.has("pharma_medical") ||
      ids.has("cold_storage") ||
      ids.has("cosmetics"),
    hasAutomotiveOem: hasRule("enable_oem_search") || ids.has("automotive"),
    hasEcommerceWave: hasRule("enable_wave_picking") || hasRule("enable_rma") || ids.has("ecommerce"),
    has3plBilling: ids.has("third_party_logistics") || ids.has("3pl_logistics"),
  };
}
