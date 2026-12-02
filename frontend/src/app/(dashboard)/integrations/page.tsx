"use client";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Plug, Plus, RefreshCw, Activity, Webhook, KeyRound, ShieldCheck, Copy, Check, Trash2, ScanBarcode } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api, ApiError } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";
import { formatDate } from "@/lib/utils";

interface CatalogItem {
  type: string;
  name: string;
  auth: string;
  protocols: string[];
  variants: string[];
}

interface Conn {
  id: string;
  name: string;
  connector_type: string;
  variant?: string;
  mode: string;
  access_mode: string;
  config?: {
    base_url?: string;
    webhook_url?: string;
    field_mapping?: {
      sku_field?: string;
      qty_field?: string;
      location_field?: string;
    };
  };
  secrets_masked?: Record<string, string>;
  status: string;
  health?: string | null;
  target_warehouse_id?: string | null;
  sync_policy?: { schedule_minutes?: number; max_retries?: number; overwrite_fields?: string[] };
  last_successful_sync_at?: string | null;
  last_error?: string | null;
}

interface Job {
  id: string;
  status: string;
  sync_type: string;
  records_processed: number;
  records_created: number;
  records_updated: number;
  records_failed: number;
  conflicts: number;
  started_at: string;
}

interface WebhookLog {
  id: string;
  connection_id: string;
  event_id: string;
  event_type: string;
  processed: boolean;
  direction: string;
  delivery_status: string;
  http_status?: number | null;
  webhook_url?: string | null;
  signature_preview?: string | null;
  error?: string | null;
  mode?: string | null;
  created_at: string;
}

interface WebhookTestResponse {
  id: string;
  event_id: string;
  delivery_status: string;
  http_status?: number | null;
  signature: string;
  secret_source: string;
  error?: string | null;
}

function Jobs({ id, isTr }: { id: string; isTr: boolean }) {
  const { data: jobs = [] } = useQuery<Job[]>({
    queryKey: ["jobs", id],
    queryFn: () => api.get(`/integrations/${id}/jobs`),
  });
  if (jobs.length === 0) return <p className="text-xs text-slate-500">{isTr ? "Henüz senkronizasyon görevi yok." : "No sync jobs yet."}</p>;
  return (
    <div className="space-y-1.5">
      {jobs.slice(0, 4).map((j) => (
        <div
          key={j.id}
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700"
        >
          <span className="text-slate-500">{formatDate(j.started_at)}</span>
          <span className="font-mono text-[11px]">
            {j.records_processed} {isTr ? "kayıt" : "rec"} · +{j.records_created} · ~{j.records_updated} · ✗{j.records_failed} · ⚠{j.conflicts}
          </span>
          <Badge variant={j.status.startsWith("completed") ? "success" : "destructive"}>{j.status}</Badge>
        </div>
      ))}
    </div>
  );
}

const INITIAL_FORM = {
  name: "",
  connector_type: "sap",
  variant: "",
  mode: "sandbox",
  access_mode: "read_only",
  target_warehouse_id: "",
  base_url: "",
  api_key: "",
  webhook_url: "",
  webhook_secret: "",
  sku_field: "sku",
  qty_field: "quantity",
  location_field: "bin_code",
  schedule_minutes: "15",
};

export default function IntegrationsPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState(INITIAL_FORM);

  const { data: catalog = [] } = useQuery<CatalogItem[]>({
    queryKey: ["catalog"],
    queryFn: () => api.get("/integrations/catalog"),
  });
  const { data: conns = [] } = useQuery<Conn[]>({
    queryKey: ["integrations"],
    queryFn: () => api.get("/integrations"),
  });
  const { data: warehouses = [] } = useQuery<{ id: string; name: string }[]>({
    queryKey: ["warehouses"],
    queryFn: () => api.get("/warehouses"),
  });
  const { data: webhookLogs = [] } = useQuery<WebhookLog[]>({
    queryKey: ["integration-webhooks"],
    queryFn: () => api.get("/integrations/webhooks"),
  });

  // Self-Service API Keys & GS1-128 Parser
  const [newKeyName, setNewKeyName] = useState("");
  const [createdPlainKey, setCreatedPlainKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [gs1Input, setGs1Input] = useState("(01)08690001234567(17)271231(10)LOT99(21)SN7788(30)24");
  const [gs1Result, setGs1Result] = useState<{
    gtin?: string | null;
    batch_number?: string | null;
    expires_on?: string | null;
    serial_number?: string | null;
    quantity?: number | null;
  } | null>(null);

  const { data: apiKeys = [] } = useQuery<
    { id: string; name: string; key_prefix: string; scopes: string[]; is_active: boolean; created_at: string }[]
  >({
    queryKey: ["integration-api-keys"],
    queryFn: () => api.get("/integrations/api-keys"),
  });

  const createApiKey = useMutation({
    mutationFn: () =>
      api.post<{ plaintext_key: string }>("/integrations/api-keys", {
        name: newKeyName.trim(),
        scopes: ["inventory:read", "inventory:write", "orders:read", "orders:write"],
      }),
    onSuccess: (res) => {
      setCreatedPlainKey(res.plaintext_key);
      setNewKeyName("");
      qc.invalidateQueries({ queryKey: ["integration-api-keys"] });
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : tr("API anahtarı oluşturulamadı", "Failed to create API key")),
  });

  const revokeApiKey = useMutation({
    mutationFn: (id: string) => api.del(`/integrations/api-keys/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["integration-api-keys"] }),
  });

  const parseGs1 = useMutation({
    mutationFn: () => api.get<typeof gs1Result>(`/integrations/gs1/parse?barcode=${encodeURIComponent(gs1Input)}`),
    onSuccess: (res) => setGs1Result(res),
  });

  const [createError, setCreateError] = useState("");
  const fail = (e: unknown) => setMsg(e instanceof ApiError ? e.message : tr("İstek başarısız oldu", "Request failed"));

  const create = useMutation({
    mutationFn: () => {
      const config: Record<string, unknown> = {};
      if (form.base_url.trim()) config.base_url = form.base_url.trim();
      if (form.webhook_url.trim()) config.webhook_url = form.webhook_url.trim();
      if (form.sku_field.trim() || form.qty_field.trim() || form.location_field.trim()) {
        config.field_mapping = {
          sku_field: form.sku_field.trim() || "sku",
          qty_field: form.qty_field.trim() || "quantity",
          location_field: form.location_field.trim() || "bin_code",
        };
      }
      const secrets: Record<string, string> = {};
      if (form.api_key.trim()) secrets.api_key = form.api_key.trim();
      if (form.webhook_secret.trim()) secrets.webhook_secret = form.webhook_secret.trim();

      const effectiveTargetWh =
        form.target_warehouse_id === "__AUTO__"
          ? null
          : form.target_warehouse_id || warehouses[0]?.id || null;

      return api.post("/integrations", {
        name: form.name,
        connector_type: form.connector_type,
        variant: form.variant || null,
        mode: form.mode,
        access_mode: form.access_mode,
        target_warehouse_id: effectiveTargetWh,
        sync_policy: {
          schedule_minutes: Number(form.schedule_minutes) || 0,
          max_retries: 2,
          overwrite_fields: [],
        },
        config,
        secrets,
      });
    },
    onSuccess: () => {
      setCreateError("");
      qc.invalidateQueries({ queryKey: ["integrations"] });
      setForm(INITIAL_FORM);
      setOpen(false);
      setMsg(
        tr(
          "Bağlantı oluşturuldu. Gizli anahtarlar Fernet ile şifrelenir ve yanıtlarda maskelenir.",
          "Connection created. Secrets are encrypted at rest with Fernet and masked in responses."
        )
      );
    },
    onError: (e: unknown) => {
      const m = e instanceof ApiError ? e.message : tr("Bağlantı oluşturulamadı", "Failed to create connection");
      setCreateError(m);
      setMsg(m);
    },
  });

  const updateConn = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => api.patch(`/integrations/${id}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["integrations"] });
      setMsg(tr("Bağlantı ayarları güncellendi.", "Connection settings updated."));
    },
    onError: fail,
  });

  const test = useMutation({
    mutationFn: (id: string) => api.post<{ ok: boolean; simulated?: boolean; message?: string; error?: string }>(`/integrations/${id}/test`),
    onSuccess: (r) => {
      const detail = r.message || r.error;
      setMsg(
        `${r.ok ? tr("Bağlantı başarılı", "Connection OK") : tr("Bağlantı başarısız", "Connection failed")}${r.simulated ? tr(" (sandbox simülasyonu)", " (sandbox simulated)") : ""}${detail ? ` — ${detail}` : ""}`
      );
      qc.invalidateQueries({ queryKey: ["integrations"] });
    },
    onError: fail,
  });

  const sync = useMutation({
    mutationFn: (id: string) => api.post(`/integrations/${id}/sync`, { sync_type: "full" }),
    onSuccess: (_r, id) => {
      setMsg(tr("Senkronizasyon tamamlandı", "Sync completed"));
      qc.invalidateQueries({ queryKey: ["jobs", id] });
      qc.invalidateQueries({ queryKey: ["integrations"] });
      qc.invalidateQueries({ queryKey: ["products"] });
    },
    onError: fail,
  });

  const testWebhook = useMutation({
    mutationFn: (id: string) => api.post<WebhookTestResponse>(`/integrations/${id}/webhook-test`, {}),
    onSuccess: (r) => {
      const sigPreview = r.signature.slice(0, 24) + "...";
      setMsg(
        `Webhook ${r.delivery_status}${r.http_status ? ` (HTTP ${r.http_status})` : ""} · HMAC ${sigPreview} (${r.secret_source})${r.error ? ` — ${r.error}` : ""}`
      );
      qc.invalidateQueries({ queryKey: ["integration-webhooks"] });
    },
    onError: fail,
  });

  const variants = catalog.find((c) => c.type === form.connector_type)?.variants ?? [];
  const showAdvanced = form.mode === "live" || form.connector_type === "generic";

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">{tr("Entegrasyon Merkezi", "Integrations Hub")}</h1>
          <p className="text-sm text-slate-500">
            {tr(
              "SAP, Odoo, Dynamics 365, Oracle SCM, REST ve HMAC Webhook'lar. Sandbox ve Canlı Yapılandırma durumu açıkça etiketlenir.",
              "SAP, Odoo, Dynamics 365, Oracle SCM, REST & HMAC Webhooks. Sandbox vs Live Configured status is strictly labeled."
            )}
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              {tr("Bağlantı Ekle", "Add Connection")}
            </Button>
          </DialogTrigger>
          <DialogContent className="max-h-[85vh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{tr("Yeni Kurumsal Bağlantı", "New Enterprise Connection")}</DialogTitle>
            </DialogHeader>
            <form
              className="mt-4 space-y-3"
              autoComplete="off"
              onSubmit={(e) => {
                e.preventDefault();
                setCreateError("");
                create.mutate();
              }}
            >
              {createError && (
                <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs font-medium text-red-700">
                  {createError}
                </div>
              )}
              <Input
                placeholder={tr("Bağlantı adı (örn. SAP S/4HANA Canlı)", "Connection name (e.g. SAP S/4HANA Prod)")}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                required
              />
              <div className="grid grid-cols-2 gap-2">
                <Select value={form.connector_type} onValueChange={(v) => setForm({ ...form, connector_type: v, variant: "" })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {catalog.map((c) => (
                      <SelectItem key={c.type} value={c.type}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={form.variant} onValueChange={(v) => setForm({ ...form, variant: v })}>
                  <SelectTrigger>
                    <SelectValue placeholder={tr("Varyant", "Variant")} />
                  </SelectTrigger>
                  <SelectContent>
                    {variants.map((v) => (
                      <SelectItem key={v} value={v}>
                        {v}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Select value={form.mode} onValueChange={(v) => setForm({ ...form, mode: v })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sandbox">{tr("Sandbox (simülasyon)", "Sandbox (simulated)")}</SelectItem>
                    <SelectItem value="live">{tr("Canlı (kimlik + SSRF koruması)", "Live (credentials + SSRF guard)")}</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={form.access_mode} onValueChange={(v) => setForm({ ...form, access_mode: v })}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="read_only">{tr("Salt okunur", "Read-only")}</SelectItem>
                    <SelectItem value="read_write">{tr("Okuma / Yazma", "Read / Write")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-[11px] font-medium text-slate-600">{tr("Hedef Depo", "Target Warehouse")}</label>
                  <Select
                    value={form.target_warehouse_id || warehouses[0]?.id || "__AUTO__"}
                    onValueChange={(v) => setForm({ ...form, target_warehouse_id: v })}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder={tr("Hedef depo seçin", "Select target warehouse")} />
                    </SelectTrigger>
                    <SelectContent>
                      {warehouses.map((w) => (
                        <SelectItem key={w.id} value={w.id}>
                          {w.name}
                        </SelectItem>
                      ))}
                      <SelectItem value="__AUTO__">
                        {tr("+ ERP'den yeni depo otomatik oluştur", "+ Auto-create new warehouse from ERP")}
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-[11px] font-medium text-slate-600">{tr("Otomatik Eşitleme", "Auto-Sync Schedule")}</label>
                  <Select value={form.schedule_minutes} onValueChange={(v) => setForm({ ...form, schedule_minutes: v })}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0">{tr("Manuel (Sadece Yenile deyince)", "Manual only")}</SelectItem>
                      <SelectItem value="5">{tr("Otomatik · Her 5 dk", "Auto · Every 5 min")}</SelectItem>
                      <SelectItem value="15">{tr("Otomatik · Her 15 dk", "Auto · Every 15 min")}</SelectItem>
                      <SelectItem value="60">{tr("Otomatik · Her 60 dk", "Auto · Every 60 min")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {showAdvanced && (
                <div className="space-y-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                    <KeyRound className="h-3.5 w-3.5 text-blue-600" />
                    {tr("Canlı Kimlik Bilgileri ve Uç Nokta (Fernet şifreli, SSRF doğrulamalı)", "Live Credentials & Endpoint (Fernet-encrypted, SSRF-validated)")}
                  </p>
                  <Input
                    autoComplete="off"
                    placeholder={tr("Temel URL (https://sirket.odoo.com)", "Base URL (https://company.odoo.com)")}
                    value={form.base_url}
                    onChange={(e) => setForm({ ...form, base_url: e.target.value })}
                  />
                  <Input
                    type="password"
                    autoComplete="new-password"
                    placeholder={tr("API Anahtarı / Bearer Token (şifreli saklanır)", "API Key / Bearer Token (encrypted at rest)")}
                    value={form.api_key}
                    onChange={(e) => setForm({ ...form, api_key: e.target.value })}
                  />
                  <p className="pt-1 text-xs font-semibold text-slate-700">{tr("Alan Eşleme", "Field Mapping")}</p>
                  <div className="grid grid-cols-3 gap-2">
                    <Input
                      placeholder={tr("SKU alanı", "SKU field")}
                      value={form.sku_field}
                      onChange={(e) => setForm({ ...form, sku_field: e.target.value })}
                    />
                    <Input
                      placeholder={tr("Miktar alanı", "Qty field")}
                      value={form.qty_field}
                      onChange={(e) => setForm({ ...form, qty_field: e.target.value })}
                    />
                    <Input
                      placeholder={tr("Göz alanı", "Bin field")}
                      value={form.location_field}
                      onChange={(e) => setForm({ ...form, location_field: e.target.value })}
                    />
                  </div>
                </div>
              )}

              <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50 p-3">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                  <Webhook className="h-3.5 w-3.5 text-indigo-600" />
                  {tr("Giden Webhook (HMAC-SHA256)", "Outbound Webhook (HMAC-SHA256)")}
                </p>
                <Input
                  autoComplete="off"
                  name="baytwin_outbound_webhook_url"
                  placeholder={tr("Webhook URL (isteğe bağlı — https://hooks.sirket.com)", "Webhook URL (optional — https://hooks.company.com)")}
                  value={form.webhook_url}
                  onChange={(e) => setForm({ ...form, webhook_url: e.target.value })}
                />
                <Input
                  type="password"
                  autoComplete="new-password"
                  name="baytwin_outbound_webhook_secret"
                  placeholder={tr("Webhook HMAC Gizli Anahtarı (isteğe bağlı, şifreli)", "Webhook HMAC Secret (optional, encrypted)")}
                  value={form.webhook_secret}
                  onChange={(e) => setForm({ ...form, webhook_secret: e.target.value })}
                />
              </div>

              <Button type="submit" className="w-full" disabled={create.isPending}>
                {tr("Bağlantı Oluştur", "Create Connection")}
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {msg && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3.5 py-2.5 text-sm text-blue-800">{msg}</div>
      )}

      <div className="grid gap-4 md:grid-cols-3">
        {catalog.map((c) => (
          <Card key={c.type}>
            <CardContent className="space-y-1 p-4">
              <p className="flex items-center gap-2 font-medium text-slate-900">
                <Plug className="h-4 w-4 text-blue-600" />
                {c.name}
              </p>
              <p className="text-xs text-slate-600">{tr("Kimlik:", "Auth:")} {c.auth}</p>
              <p className="text-xs text-slate-500">{c.protocols.join(" · ")}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="space-y-4">
        {conns.length === 0 && (
          <Card>
            <CardContent className="p-6 text-sm text-slate-500">
              {isTr ? (
                <>Henüz yapılandırılmış bağlantı yok. Sandbox veya canlı bağlayıcı eklemek için <strong>Bağlantı Ekle</strong> düğmesine tıklayın.</>
              ) : (
                <>No connections configured yet. Click <strong>Add Connection</strong> to configure a sandbox or live connector.</>
              )}
            </CardContent>
          </Card>
        )}
        {conns.map((c) => {
          const maskedEntries = Object.entries(c.secrets_masked ?? {});
          const mapping = c.config?.field_mapping;
          return (
            <Card key={c.id}>
              <CardHeader className="pb-3">
                <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
                  <span className="text-slate-900">
                    {c.name}{" "}
                    <span className="text-xs font-normal text-slate-500">
                      ({c.connector_type}
                      {c.variant ? ` / ${c.variant}` : ""})
                    </span>
                  </span>
                  <span className="flex flex-wrap gap-1.5">
                    <Badge variant={c.mode === "sandbox" ? "warning" : "success"}>
                      {c.mode === "sandbox" ? "SANDBOX" : tr("CANLI YAPILANDIRILDI", "LIVE CONFIGURED")}
                    </Badge>
                    <Badge variant="outline">{c.access_mode === "read_only" ? tr("salt okunur", "read_only") : c.access_mode === "read_write" ? tr("okuma/yazma", "read_write") : c.access_mode}</Badge>
                    <Badge variant={c.status === "error" ? "destructive" : "default"}>{c.status}</Badge>
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Button size="sm" variant="outline" onClick={() => test.mutate(c.id)} disabled={test.isPending}>
                    <Activity className="mr-1 h-3.5 w-3.5" />
                    {tr("Test Et", "Test")}
                  </Button>
                  <Button size="sm" onClick={() => sync.mutate(c.id)} disabled={sync.isPending}>
                    <RefreshCw className="mr-1 h-3.5 w-3.5" />
                    {tr("Şimdi Eşitle", "Sync Now")}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => testWebhook.mutate(c.id)} disabled={testWebhook.isPending}>
                    <Webhook className="mr-1 h-3.5 w-3.5" />
                    {tr("Webhook Testi (HMAC)", "Test Webhook (HMAC)")}
                  </Button>
                  {c.last_successful_sync_at && (
                    <span className="text-xs text-slate-500">{tr("Son eşitleme:", "Last sync")} {formatDate(c.last_successful_sync_at)}</span>
                  )}
                </div>

                {/* Inline Target Warehouse & Auto-Sync Controls (Change anytime without recreating connection!) */}
                <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-500">{tr("Hedef Depo:", "Target Warehouse:")}</span>
                    <Select
                      value={c.target_warehouse_id || "__AUTO__"}
                      onValueChange={(v) =>
                        updateConn.mutate({
                          id: c.id,
                          body: { target_warehouse_id: v === "__AUTO__" ? null : v },
                        })
                      }
                    >
                      <SelectTrigger className="h-7 w-52 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {warehouses.map((w) => (
                          <SelectItem key={w.id} value={w.id}>
                            {w.name}
                          </SelectItem>
                        ))}
                        <SelectItem value="__AUTO__">
                          {tr("+ ERP'den otomatik oluştur", "+ Auto-create from ERP")}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-500">{tr("Otomatik Eşitleme:", "Auto-Sync:")}</span>
                    <Select
                      value={String(c.sync_policy?.schedule_minutes ?? 0)}
                      onValueChange={(v) =>
                        updateConn.mutate({
                          id: c.id,
                          body: {
                            sync_policy: {
                              ...(c.sync_policy || {}),
                              schedule_minutes: Number(v),
                            },
                          },
                        })
                      }
                    >
                      <SelectTrigger className="h-7 w-40 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="0">{tr("Manuel", "Manual only")}</SelectItem>
                        <SelectItem value="5">{tr("Her 5 dk", "Every 5 min")}</SelectItem>
                        <SelectItem value="15">{tr("Her 15 dk", "Every 15 min")}</SelectItem>
                        <SelectItem value="60">{tr("Her 60 dk", "Every 60 min")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {(c.config?.base_url || c.config?.webhook_url || maskedEntries.length > 0 || mapping) && (
                  <div className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 md:grid-cols-2">
                    {c.config?.base_url && (
                      <div>
                        <span className="font-semibold text-slate-500">{tr("Uç Nokta:", "Endpoint:")} </span>
                        <span className="font-mono">{c.config.base_url}</span>
                      </div>
                    )}
                    {c.config?.webhook_url && (
                      <div>
                        <span className="font-semibold text-slate-500">Webhook URL: </span>
                        <span className="font-mono">{c.config.webhook_url}</span>
                      </div>
                    )}
                    {maskedEntries.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                        <span className="font-semibold text-slate-500">{tr("Şifreli Anahtarlar:", "Encrypted Secrets:")}</span>
                        {maskedEntries.map(([k, v]) => (
                          <span key={k} className="rounded bg-white px-1.5 py-0.5 font-mono text-[11px] ring-1 ring-slate-200">
                            {k}: {v}
                          </span>
                        ))}
                      </div>
                    )}
                    {mapping && (
                      <div>
                        <span className="font-semibold text-slate-500">{tr("Alan Eşleme:", "Field Mapping:")} </span>
                        <span className="font-mono">
                          sku→{mapping.sku_field ?? "sku"}, qty→{mapping.qty_field ?? "quantity"}, bin→{mapping.location_field ?? "bin_code"}
                        </span>
                      </div>
                    )}
                  </div>
                )}

                {c.last_error && <p className="text-xs text-red-600">{c.last_error}</p>}
                <Jobs id={c.id} isTr={isTr} />
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Self-Service API Keys & GS1-128 Supply Chain Parser */}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <KeyRound className="h-4 w-4 text-emerald-600" />
              {tr("REST API Anahtarları (Self-Servis)", "REST API Keys (Self-Service)")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (newKeyName.trim().length >= 2) createApiKey.mutate();
              }}
              className="flex gap-2"
            >
              <Input
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                placeholder={tr("Anahtar adı (örn. Logo / Trendyol Köprüsü)", "Key name (e.g. Shopify / ERP Bridge)")}
                className="h-9 text-xs"
              />
              <Button type="submit" size="sm" disabled={newKeyName.trim().length < 2 || createApiKey.isPending}>
                <Plus className="mr-1 h-3.5 w-3.5" />
                {tr("Oluştur", "Create")}
              </Button>
            </form>

            {createdPlainKey && (
              <div className="space-y-1.5 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs">
                <p className="font-semibold text-amber-900">
                  {tr("Bu anahtarı şimdi kopyalayın — güvenlik gereği bir daha gösterilmez:", "Copy this key now — it will never be shown again:")}
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 truncate rounded border border-amber-200 bg-white px-2 py-1 font-mono text-[11px] text-slate-900">
                    {createdPlainKey}
                  </code>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard.writeText(createdPlainKey);
                      setCopiedKey(true);
                      setTimeout(() => setCopiedKey(false), 2000);
                    }}
                  >
                    {copiedKey ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  </Button>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              {apiKeys.length === 0 ? (
                <p className="text-xs text-slate-500">{tr("Henüz API anahtarı oluşturulmadı.", "No API keys created yet.")}</p>
              ) : (
                apiKeys.slice(0, 8).map((k) => (
                  <div key={k.id} className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{k.name}</p>
                      <p className="font-mono text-[11px] text-slate-500">{k.key_prefix}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={k.is_active ? "success" : "destructive"} className="text-[10px]">
                        {k.is_active ? tr("Aktif", "Active") : tr("İptal", "Revoked")}
                      </Badge>
                      {k.is_active && (
                        <Button size="sm" variant="ghost" onClick={() => revokeApiKey.mutate(k.id)} title={tr("İptal Et", "Revoke")}>
                          <Trash2 className="h-3.5 w-3.5 text-red-600" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <ScanBarcode className="h-4 w-4 text-blue-600" />
              {tr("GS1-128 Barkod Ayrıştırıcı", "GS1-128 Barcode Parser")}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 text-xs">
            <p className="text-slate-500">
              {tr(
                "Küresel tedarik zinciri standartlarındaki (01) GTIN, (10) Parti, (17) SKT, (21) Seri ve (30) Miktar barkodlarını anında ayrıştırır.",
                "Instantly decodes GS1-128 (01) GTIN, (10) Batch, (17) Expiry, (21) Serial, and (30) Quantity identifiers."
              )}
            </p>
            <div className="flex gap-2">
              <Input value={gs1Input} onChange={(e) => setGs1Input(e.target.value)} className="h-9 font-mono text-xs" />
              <Button size="sm" onClick={() => parseGs1.mutate()} disabled={parseGs1.isPending}>
                {tr("Ayrıştır", "Parse")}
              </Button>
            </div>
            {gs1Result && (
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-[11px]">
                <div><span className="text-slate-400">GTIN (01):</span> <b className="text-slate-900">{gs1Result.gtin || "—"}</b></div>
                <div><span className="text-slate-400">SKT (17):</span> <b className="text-slate-900">{gs1Result.expires_on || "—"}</b></div>
                <div><span className="text-slate-400">LOT (10):</span> <b className="text-slate-900">{gs1Result.batch_number || "—"}</b></div>
                <div><span className="text-slate-400">SERİ (21):</span> <b className="text-slate-900">{gs1Result.serial_number || "—"}</b></div>
                <div><span className="text-slate-400">ADET (30):</span> <b className="text-slate-900">{gs1Result.quantity ?? "—"}</b></div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base text-slate-900">
            <Webhook className="h-4 w-4 text-indigo-600" />
            {tr("Webhook Teslimat Kayıtları (HMAC-SHA256)", "Webhook Delivery Logs (HMAC-SHA256)")}
          </CardTitle>
        </CardHeader>
        <CardContent>
          {webhookLogs.length === 0 ? (
            <p className="text-xs text-slate-500">
              {isTr ? (
                <>Henüz webhook teslimatı kaydedilmedi. Bir olayı imzalayıp kaydetmek için herhangi bir bağlantıda <strong>Webhook Testi (HMAC)</strong> düğmesine tıklayın.</>
              ) : (
                <>No webhook deliveries logged yet. Click <strong>Test Webhook (HMAC)</strong> on any connection to sign and record an event.</>
              )}
            </p>
          ) : (
            <div className="space-y-2">
              {webhookLogs.slice(0, 15).map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-700"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-slate-900">{log.event_type}</span>
                      <span className="font-mono text-[11px] text-slate-500">{log.event_id}</span>
                      <Badge variant="outline">{log.direction}</Badge>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
                      {log.webhook_url && <span className="font-mono">{log.webhook_url}</span>}
                      {log.signature_preview && <span className="font-mono text-indigo-700">HMAC {log.signature_preview}</span>}
                      {log.error && <span className="text-red-600">{log.error}</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-slate-500">{formatDate(log.created_at)}</span>
                    <Badge
                      variant={
                        log.delivery_status === "delivered" || log.delivery_status === "received"
                          ? "success"
                          : log.delivery_status === "sandbox_simulated"
                          ? "warning"
                          : "destructive"
                      }
                    >
                      {log.delivery_status}
                      {log.http_status ? ` (${log.http_status})` : ""}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
