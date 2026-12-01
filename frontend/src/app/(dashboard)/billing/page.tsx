"use client";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { api, ApiError } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";
import { formatCurrency, formatDate } from "@/lib/utils";

interface Plan { code: string; name: string; monthly_price_usd: number; annual_price_usd: number; max_warehouses: number; max_users: number; max_ai_queries_per_month: number; features: string[] }
interface Sub {
  plan_code: string; plan_name: string; billing_cycle: string; status: string; trial_ends_at?: string | null; current_period_end?: string | null;
  limits: Record<string, number>; usage: Record<string, number>;
  invoices: { id: string; invoice_number: string; amount_usd: number; status: string; description?: string; created_at: string }[];
}

export default function BillingPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);
  const qc = useQueryClient();
  const [cycle, setCycle] = useState<"monthly" | "annual">("monthly");
  const [error, setError] = useState("");
  const { data: plans = [] } = useQuery<Plan[]>({ queryKey: ["plans"], queryFn: () => api.get("/billing/plans") });
  const { data: sub } = useQuery<Sub>({ queryKey: ["subscription"], queryFn: () => api.get("/billing/subscription") });

  const change = useMutation({
    mutationFn: (plan_code: string) => api.post("/billing/subscription/change", { plan_code, billing_cycle: cycle }),
    onSuccess: () => { setError(""); qc.invalidateQueries({ queryKey: ["subscription"] }); },
    onError: (e) => setError(e instanceof ApiError ? e.message : tr("Plan değişikliği başarısız oldu", "Plan change failed")),
  });

  const subStatusLabel = (s: string) => {
    if (!isTr) return s;
    const map: Record<string, string> = { active: "aktif", trialing: "deneme", past_due: "gecikmiş", canceled: "iptal edildi", paid: "ödendi" };
    return map[s] ?? s;
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{tr("Faturalandırma", "Billing")}</h1>
          <p className="text-sm text-slate-500">{tr("Planlar, kullanım limitleri ve faturalar", "Plans, usage limits and invoices")}</p>
        </div>
        <div className="flex gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1">
          {(["monthly", "annual"] as const).map((c) => (
            <Button key={c} size="sm" variant={cycle === c ? "default" : "ghost"} onClick={() => setCycle(c)}>
              {c === "monthly" ? tr("Aylık", "Monthly") : tr("Yıllık", "Annual")}
            </Button>
          ))}
        </div>
      </div>
      {error && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      {sub && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base text-slate-900">
              {tr("Mevcut plan:", "Current plan:")} {sub.plan_name}
              <Badge variant={sub.status === "active" ? "success" : "warning"}>{subStatusLabel(sub.status)}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 text-sm text-slate-700 md:grid-cols-3">
            <div>{tr("Depolar:", "Warehouses:")} <b className="text-slate-900">{sub.usage.warehouses}</b> / {sub.limits.max_warehouses}</div>
            <div>{tr("Kullanıcılar:", "Users:")} <b className="text-slate-900">{sub.usage.users}</b> / {sub.limits.max_users}</div>
            <div>{tr("Yapay zeka sorguları:", "AI queries:")} <b className="text-slate-900">{sub.usage.ai_queries_used}</b> / {sub.limits.max_ai_queries_per_month}</div>
            {sub.trial_ends_at && <div className="text-xs text-slate-500">{tr("Deneme bitişi:", "Trial ends")} {formatDate(sub.trial_ends_at)}</div>}
            {sub.current_period_end && <div className="text-xs text-slate-500">{tr("Yenileme:", "Renews")} {formatDate(sub.current_period_end)}</div>}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {plans.map((p) => (
          <Card key={p.code} className={sub?.plan_code === p.code ? "border-blue-500 ring-1 ring-blue-200" : ""}>
            <CardHeader>
              <CardTitle className="text-slate-900">{p.name}</CardTitle>
              <p className="text-2xl font-bold text-slate-900">
                {formatCurrency(cycle === "monthly" ? p.monthly_price_usd : p.annual_price_usd)}
                <span className="text-xs font-normal text-slate-500">/{cycle === "monthly" ? tr("ay", "mo") : tr("yıl", "yr")}</span>
              </p>
            </CardHeader>
            <CardContent className="space-y-2">
              <ul className="space-y-1 text-xs text-slate-600">
                <li>{p.max_warehouses} {tr("depo", "warehouses")} · {p.max_users} {tr("kullanıcı", "users")}</li>
                <li>{p.max_ai_queries_per_month} {tr("yapay zeka sorgusu/ay", "AI queries/mo")}</li>
                {p.features.map((f) => <li key={f} className="flex items-center gap-1"><Check className="h-3 w-3 text-emerald-600" />{f}</li>)}
              </ul>
              <Button className="w-full" variant={sub?.plan_code === p.code ? "secondary" : "default"} disabled={change.isPending} onClick={() => change.mutate(p.code)}>
                {sub?.plan_code === p.code ? tr("Mevcut / dönemi değiştir", "Current / switch cycle") : tr("Planı seç", "Select plan")}
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base text-slate-900">{tr("Faturalar", "Invoices")}</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {!sub || sub.invoices.length === 0 ? <p className="text-sm text-slate-500">{tr("Henüz fatura yok.", "No invoices yet.")}</p> : sub.invoices.map((i) => (
            <div key={i.id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-sm text-slate-800">
              <span className="font-mono font-medium text-blue-700">{i.invoice_number}</span>
              <span className="font-medium">{formatCurrency(i.amount_usd)}</span>
              <Badge variant="outline">{subStatusLabel(i.status)}</Badge>
              <span className="text-xs text-slate-500">{formatDate(i.created_at)}</span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
