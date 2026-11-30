"use client";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plug, Plus, RefreshCw, Activity } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/utils";

interface CatalogItem { type: string; name: string; auth: string; protocols: string[]; variants: string[] }
interface Conn {
  id: string; name: string; connector_type: string; variant?: string; mode: string; access_mode: string;
  status: string; health?: Record<string, unknown> | null; last_successful_sync_at?: string | null; last_error?: string | null;
}
interface Job { id: string; status: string; sync_type: string; records_processed: number; records_created: number; records_updated: number; records_failed: number; conflicts: number; started_at: string }

function Jobs({ id }: { id: string }) {
  const { data: jobs = [] } = useQuery<Job[]>({ queryKey: ["jobs", id], queryFn: () => api.get(`/integrations/${id}/jobs`) });
  if (jobs.length === 0) return <p className="text-xs text-slate-500">No sync jobs yet.</p>;
  return (
    <div className="space-y-1">
      {jobs.slice(0, 4).map((j) => (
        <div key={j.id} className="flex items-center justify-between rounded bg-slate-900 px-2 py-1 text-xs">
          <span className="text-slate-400">{formatDate(j.started_at)}</span>
          <span>{j.records_processed} rec · +{j.records_created} · ~{j.records_updated} · ✗{j.records_failed} · ⚠{j.conflicts}</span>
          <Badge variant={j.status.startsWith("completed") ? "success" : "destructive"}>{j.status}</Badge>
        </div>
      ))}
    </div>
  );
}

export default function IntegrationsPage() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState({ name: "", connector_type: "sap", variant: "", mode: "sandbox", target_warehouse_id: "" });

  const { data: catalog = [] } = useQuery<CatalogItem[]>({ queryKey: ["catalog"], queryFn: () => api.get("/integrations/catalog") });
  const { data: conns = [] } = useQuery<Conn[]>({ queryKey: ["integrations"], queryFn: () => api.get("/integrations") });
  const { data: warehouses = [] } = useQuery<{ id: string; name: string }[]>({ queryKey: ["warehouses"], queryFn: () => api.get("/warehouses") });

  const fail = (e: unknown) => setMsg(e instanceof ApiError ? e.message : "Request failed");
  const create = useMutation({
    mutationFn: () => api.post("/integrations", { ...form, variant: form.variant || null, target_warehouse_id: form.target_warehouse_id || null }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["integrations"] }); setOpen(false); },
    onError: fail,
  });
  const test = useMutation({
    mutationFn: (id: string) => api.post<{ ok: boolean; simulated?: boolean; message?: string }>(`/integrations/${id}/test`),
    onSuccess: (r) => { setMsg(`${r.ok ? "Connection OK" : "Connection failed"}${r.simulated ? " (sandbox simulated)" : ""}${r.message ? ` — ${r.message}` : ""}`); qc.invalidateQueries({ queryKey: ["integrations"] }); },
    onError: fail,
  });
  const sync = useMutation({
    mutationFn: (id: string) => api.post(`/integrations/${id}/sync`, { sync_type: "full" }),
    onSuccess: (_r, id) => { setMsg("Sync completed"); qc.invalidateQueries({ queryKey: ["jobs", id] }); qc.invalidateQueries({ queryKey: ["integrations"] }); qc.invalidateQueries({ queryKey: ["products"] }); },
    onError: fail,
  });

  const variants = catalog.find((c) => c.type === form.connector_type)?.variants ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Integrations Hub</h1>
          <p className="text-sm text-slate-400">SAP, Odoo, Dynamics 365, Oracle SCM, REST and CSV connectors. Sandbox mode is always labeled.</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" />Add Connection</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>New Connection</DialogTitle></DialogHeader>
            <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); create.mutate(); }}>
              <Input placeholder="Connection name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              <Select value={form.connector_type} onValueChange={(v) => setForm({ ...form, connector_type: v, variant: "" })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{catalog.map((c) => <SelectItem key={c.type} value={c.type}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
              <Select value={form.variant} onValueChange={(v) => setForm({ ...form, variant: v })}>
                <SelectTrigger><SelectValue placeholder="Variant" /></SelectTrigger>
                <SelectContent>{variants.map((v) => <SelectItem key={v} value={v}>{v}</SelectItem>)}</SelectContent>
              </Select>
              <Select value={form.mode} onValueChange={(v) => setForm({ ...form, mode: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="sandbox">Sandbox (simulated, no credentials)</SelectItem>
                  <SelectItem value="live">Live (requires credentials)</SelectItem>
                </SelectContent>
              </Select>
              <Select value={form.target_warehouse_id} onValueChange={(v) => setForm({ ...form, target_warehouse_id: v })}>
                <SelectTrigger><SelectValue placeholder="Target warehouse" /></SelectTrigger>
                <SelectContent>{warehouses.map((w) => <SelectItem key={w.id} value={w.id}>{w.name}</SelectItem>)}</SelectContent>
              </Select>
              <Button type="submit" className="w-full" disabled={create.isPending}>Create</Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {msg && <div className="rounded-lg bg-blue-600/10 p-3 text-sm text-blue-300">{msg}</div>}

      <div className="grid gap-4 md:grid-cols-3">
        {catalog.map((c) => (
          <Card key={c.type}>
            <CardContent className="space-y-1 p-4">
              <p className="flex items-center gap-2 font-medium text-white"><Plug className="h-4 w-4 text-cyan-400" />{c.name}</p>
              <p className="text-xs text-slate-400">Auth: {c.auth}</p>
              <p className="text-xs text-slate-500">{c.protocols.join(" · ")}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="space-y-4">
        {conns.length === 0 && <p className="text-sm text-slate-500">No connections configured.</p>}
        {conns.map((c) => (
          <Card key={c.id}>
            <CardHeader>
              <CardTitle className="flex items-center justify-between text-base">
                <span>{c.name} <span className="text-xs text-slate-500">({c.connector_type}{c.variant ? ` / ${c.variant}` : ""})</span></span>
                <span className="flex gap-2">
                  <Badge variant={c.mode === "sandbox" ? "warning" : "success"}>{c.mode === "sandbox" ? "SANDBOX" : "LIVE"}</Badge>
                  <Badge variant="outline">{c.access_mode}</Badge>
                  <Badge>{c.status}</Badge>
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => test.mutate(c.id)}><Activity className="mr-1 h-3 w-3" />Test</Button>
                <Button size="sm" onClick={() => sync.mutate(c.id)} disabled={sync.isPending}><RefreshCw className="mr-1 h-3 w-3" />Sync now</Button>
                {c.last_successful_sync_at && <span className="text-xs text-slate-500">Last sync {formatDate(c.last_successful_sync_at)}</span>}
              </div>
              {c.last_error && <p className="text-xs text-red-400">{c.last_error}</p>}
              <Jobs id={c.id} />
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
