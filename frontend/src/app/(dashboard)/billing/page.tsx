"use client";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { api, ApiError } from "@/lib/api";
import { formatCurrency, formatDate } from "@/lib/utils";

interface Plan { code: string; name: string; monthly_price_usd: number; annual_price_usd: number; max_warehouses: number; max_users: number; max_ai_queries_per_month: number; features: string[] }
interface Sub {
  plan_code: string; plan_name: string; billing_cycle: string; status: string; trial_ends_at?: string | null; current_period_end?: string | null;
  limits: Record<string, number>; usage: Record<string, number>;
  invoices: { id: string; invoice_number: string; amount_usd: number; status: string; description?: string; created_at: string }[];
}

export default function BillingPage() {
  const qc = useQueryClient();
  const [cycle, setCycle] = useState<"monthly" | "annual">("monthly");
  const [error, setError] = useState("");
  const { data: plans = [] } = useQuery<Plan[]>({ queryKey: ["plans"], queryFn: () => api.get("/billing/plans") });
  const { data: sub } = useQuery<Sub>({ queryKey: ["subscription"], queryFn: () => api.get("/billing/subscription") });

  const change = useMutation({
    mutationFn: (plan_code: string) => api.post("/billing/subscription/change", { plan_code, billing_cycle: cycle }),
    onSuccess: () => { setError(""); qc.invalidateQueries({ queryKey: ["subscription"] }); },
    onError: (e) => setError(e instanceof ApiError ? e.message : "Plan change failed"),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Billing</h1>
          <p className="text-sm text-slate-400">Plans, usage limits and invoices</p>
        </div>
        <div className="flex gap-1 rounded-lg bg-slate-900 p-1">
          {(["monthly", "annual"] as const).map((c) => (
            <Button key={c} size="sm" variant={cycle === c ? "default" : "ghost"} onClick={() => setCycle(c)}>{c}</Button>
          ))}
        </div>
      </div>
      {error && <div className="rounded-lg bg-red-600/10 p-3 text-sm text-red-400">{error}</div>}

      {sub && (
        <Card>
          <CardHeader><CardTitle className="flex items-center justify-between text-base">Current plan: {sub.plan_name}<Badge variant={sub.status === "active" ? "success" : "warning"}>{sub.status}</Badge></CardTitle></CardHeader>
          <CardContent className="grid gap-4 text-sm md:grid-cols-3">
            <div>Warehouses: <b>{sub.usage.warehouses}</b> / {sub.limits.max_warehouses}</div>
            <div>Users: <b>{sub.usage.users}</b> / {sub.limits.max_users}</div>
            <div>AI queries: <b>{sub.usage.ai_queries_used}</b> / {sub.limits.max_ai_queries_per_month}</div>
            {sub.trial_ends_at && <div className="text-xs text-slate-400">Trial ends {formatDate(sub.trial_ends_at)}</div>}
            {sub.current_period_end && <div className="text-xs text-slate-400">Renews {formatDate(sub.current_period_end)}</div>}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {plans.map((p) => (
          <Card key={p.code} className={sub?.plan_code === p.code ? "border-blue-500" : ""}>
            <CardHeader>
              <CardTitle>{p.name}</CardTitle>
              <p className="text-2xl font-bold text-white">{formatCurrency(cycle === "monthly" ? p.monthly_price_usd : p.annual_price_usd)}<span className="text-xs font-normal text-slate-400">/{cycle === "monthly" ? "mo" : "yr"}</span></p>
            </CardHeader>
            <CardContent className="space-y-2">
              <ul className="space-y-1 text-xs text-slate-300">
                <li>{p.max_warehouses} warehouses · {p.max_users} users</li>
                <li>{p.max_ai_queries_per_month} AI queries/mo</li>
                {p.features.map((f) => <li key={f} className="flex items-center gap-1"><Check className="h-3 w-3 text-emerald-400" />{f}</li>)}
              </ul>
              <Button className="w-full" variant={sub?.plan_code === p.code ? "secondary" : "default"} disabled={change.isPending} onClick={() => change.mutate(p.code)}>
                {sub?.plan_code === p.code ? "Current / switch cycle" : "Select plan"}
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader><CardTitle className="text-base">Invoices</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {!sub || sub.invoices.length === 0 ? <p className="text-sm text-slate-500">No invoices yet.</p> : sub.invoices.map((i) => (
            <div key={i.id} className="flex justify-between rounded bg-slate-800/40 p-2 text-sm">
              <span className="font-mono text-cyan-400">{i.invoice_number}</span><span>{formatCurrency(i.amount_usd)}</span><Badge variant="outline">{i.status}</Badge><span className="text-xs text-slate-400">{formatDate(i.created_at)}</span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
