"use client";
import React, { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Shield, KeyRound, Copy, Check, History, Building2, Layers, CheckCircle2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, ApiError } from "@/lib/api";
import { useLocaleStore, type CurrencyCode, type UnitSystem } from "@/lib/i18n";
import { formatDate } from "@/lib/utils";

interface Org {
  id: string;
  name: string;
  slug: string;
  country?: string | null;
  default_locale: string;
  timezone: string;
  is_demo: boolean;
}

interface MeResponse {
  user: { id: string; email: string; full_name: string; locale: string; mfa_enabled: boolean };
  role: string;
  permissions: string[];
}

interface AuditEntry {
  id: string;
  action: string;
  entity_type?: string | null;
  entity_id?: string | null;
  ip_address?: string | null;
  created_at: string;
}

interface IndustryPackItem {
  id: string;
  name_en: string;
  name_tr: string;
  category: string;
  recommended_plan: string;
  summary_en: string;
  summary_tr: string;
  features_en: string[];
  features_tr: string[];
  enabled: boolean;
}

interface IndustryPacksResponse {
  total: number;
  enabled_count: number;
  packs: IndustryPackItem[];
}

const LOCALES: [string, string][] = [
  ["en", "English"],
  ["tr", "Türkçe"],
  ["de", "Deutsch"],
  ["es", "Español"],
  ["fr", "Français"],
  ["ar", "العربية (RTL)"],
];

export default function SettingsPage() {
  const { locale, currency, unitSystem, setCurrency, setUnitSystem } = useLocaleStore();
  const isTr = locale === "tr";
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);
  const qc = useQueryClient();
  const [msg, setMsg] = useState("");
  const [mfaUri, setMfaUri] = useState<string | null>(null);
  const [copiedUri, setCopiedUri] = useState(false);
  const [form, setForm] = useState({ name: "", country: "", default_locale: "en", timezone: "UTC" });

  const { data: org } = useQuery<Org>({ queryKey: ["org"], queryFn: () => api.get("/organizations/current") });
  const { data: me } = useQuery<MeResponse>({ queryKey: ["auth-me"], queryFn: () => api.get("/auth/me") });
  const { data: auditLogs = [] } = useQuery<AuditEntry[]>({
    queryKey: ["audit-logs"],
    queryFn: () => api.get("/audit-logs", { limit: "50" }),
  });
  const [packCategory, setPackCategory] = useState<string>("ALL");
  const { data: packsData } = useQuery<IndustryPacksResponse>({
    queryKey: ["industry-packs"],
    queryFn: () => api.get("/sectors/industry-packs"),
  });

  const togglePack = useMutation({
    mutationFn: ({ packId, enabled }: { packId: string; enabled: boolean }) =>
      api.put(`/sectors/industry-packs/${packId}`, { enabled }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["industry-packs"] });
      qc.invalidateQueries({ queryKey: ["audit-logs"] });
    },
  });

  useEffect(() => {
    if (org) setForm({ name: org.name, country: org.country ?? "", default_locale: org.default_locale, timezone: org.timezone });
  }, [org]);

  const save = useMutation({
    mutationFn: () =>
      api.patch("/organizations/current", {
        name: form.name,
        country: form.country || null,
        default_locale: form.default_locale,
        timezone: form.timezone,
      }),
    onSuccess: () => {
      setMsg(tr("Kuruluş ayarları kaydedildi.", "Organization settings saved."));
      qc.invalidateQueries({ queryKey: ["org"] });
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : tr("Kaydetme başarısız oldu", "Save failed")),
  });

  const setupMfa = useMutation({
    mutationFn: () => api.post<{ mfa_enabled: boolean; provisioning_uri: string }>("/auth/mfa/setup"),
    onSuccess: (r) => {
      setMfaUri(r.provisioning_uri);
      qc.invalidateQueries({ queryKey: ["auth-me"] });
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : tr("MFA kurulumu başarısız oldu", "MFA setup failed")),
  });

  const copyUri = () => {
    if (!mfaUri) return;
    navigator.clipboard.writeText(mfaUri);
    setCopiedUri(true);
    setTimeout(() => setCopiedUri(false), 2000);
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{tr("Ayarlar ve Güvenlik", "Settings & Security")}</h1>
        <p className="text-sm text-slate-500">
          {tr(
            "Kuruluş profili, yerelleştirme, çok faktörlü kimlik doğrulama (TOTP) ve uyumluluk denetim kaydı.",
            "Organization profile, localization, multi-factor authentication (TOTP), and compliance audit trail."
          )}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Organization Profile */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <Building2 className="h-4 w-4 text-blue-600" />
              {tr("Kuruluş", "Organization")}
              {org?.is_demo && (
                <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                  {tr("DEMO ÇALIŞMA ALANI", "DEMO WORKSPACE")}
                </span>
              )}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                save.mutate();
              }}
            >
              <div>
                <label className="text-xs font-medium text-slate-600">{tr("Ad", "Name")}</label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-600">{tr("Ülke (ISO-2)", "Country (ISO-2)")}</label>
                  <Input
                    maxLength={2}
                    value={form.country}
                    onChange={(e) => setForm({ ...form, country: e.target.value.toUpperCase() })}
                  />
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600">{tr("Saat Dilimi (IANA)", "Timezone (IANA)")}</label>
                  <Input value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-medium text-slate-600">{tr("Varsayılan Dil", "Default Language")}</label>
                  <Select value={form.default_locale} onValueChange={(v) => setForm({ ...form, default_locale: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {LOCALES.map(([c, n]) => (
                        <SelectItem key={c} value={c}>{n}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600">{tr("Para Birimi", "Currency")}</label>
                  <Select value={currency} onValueChange={(v) => setCurrency(v as CurrencyCode)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="TRY">TRY (₺)</SelectItem>
                      <SelectItem value="USD">USD ($)</SelectItem>
                      <SelectItem value="EUR">EUR (€)</SelectItem>
                      <SelectItem value="GBP">GBP (£)</SelectItem>
                      <SelectItem value="AED">AED (د.إ)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-xs font-medium text-slate-600">{tr("Ölçü Sistemi", "Unit System")}</label>
                  <Select value={unitSystem} onValueChange={(v) => setUnitSystem(v as UnitSystem)}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="metric">{tr("Metrik (m, kg)", "Metric (m, kg)")}</SelectItem>
                      <SelectItem value="imperial">{tr("Emperyal (ft, lb)", "Imperial (ft, lb)")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? tr("Kaydediliyor...", "Saving...") : tr("Kuruluşu Kaydet", "Save Organization")}
              </Button>
              {msg && <p className="text-sm text-blue-700">{msg}</p>}
            </form>
          </CardContent>
        </Card>

        {/* Security & 2FA / MFA */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base text-slate-900">
              <span className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-emerald-600" />
                {tr("Hesap Güvenliği ve 2FA (MFA)", "Account Security & 2FA (MFA)")}
              </span>
              <Badge variant={me?.user.mfa_enabled ? "success" : "outline"}>
                {me?.user.mfa_enabled ? tr("MFA Etkin", "MFA Enabled") : tr("MFA Kapalı", "MFA Off")}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              <p>{tr("Oturum açan kullanıcı:", "Signed in as:")} <b className="text-slate-900">{me?.user.email ?? "—"}</b></p>
              <p className="mt-1">{tr("Aktif RBAC Rolü:", "Active RBAC Role:")} <Badge variant="outline" className="ml-1">{me?.role ?? "—"}</Badge></p>
              <p className="mt-1 text-slate-500">
                {tr("Verilen yetkiler:", "Permissions granted:")} <span className="font-mono font-semibold text-blue-700">{me?.permissions.length ?? 0}</span> {tr("sunucu tarafından uygulanan kapsam", "server-enforced scopes")}
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs text-slate-500">
                {tr(
                  "Çalışma alanınızı TOTP Authenticator (Google Authenticator, 1Password, Microsoft Authenticator) ile koruyun.",
                  "Protect your workspace with TOTP Authenticator (Google Authenticator, 1Password, Microsoft Authenticator)."
                )}
              </p>
              <Button onClick={() => setupMfa.mutate()} disabled={setupMfa.isPending} variant="outline">
                <KeyRound className="mr-2 h-4 w-4 text-blue-600" />
                {setupMfa.isPending
                  ? tr("Oluşturuluyor...", "Generating...")
                  : me?.user.mfa_enabled
                  ? tr("TOTP Anahtarını Yenile", "Rotate TOTP Secret")
                  : tr("2FA / MFA Etkinleştir", "Enable 2FA / MFA")}
              </Button>
            </div>

            {mfaUri && (
              <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                <p className="text-xs font-medium text-emerald-800">
                  {tr(
                    "MFA etkinleştirildi! Bu sağlama URI'sini Authenticator uygulamanıza ekleyin:",
                    "MFA activated! Add this provisioning URI to your Authenticator app:"
                  )}
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 truncate rounded border border-slate-200 bg-white px-2 py-1.5 text-[11px] text-slate-800">
                    {mfaUri}
                  </code>
                  <Button size="sm" variant="outline" onClick={copyUri}>
                    {copiedUri ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 18 Configurable Industry Intelligence Packs */}
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base text-slate-900">
              <Layers className="h-4 w-4 text-blue-600" />
              {tr("Sektör Zeka Paketleri (18 Sektör)", "Industry Intelligence Packs (18 Markets)")}
              <Badge variant="success" className="ml-1 text-[10px]">
                {packsData?.enabled_count ?? 0} / {packsData?.total ?? 18} {tr("Aktif", "Active")}
              </Badge>
            </CardTitle>
            <p className="mt-1 text-xs text-slate-500">
              {tr(
                "Yalnızca kendi sektörünüze özel iş akışlarını ve doğrulama kurallarını tek tıkla aktifleştirin.",
                "Activate only the workflows and validation rules tailored to your warehouse industry."
              )}
            </p>
          </div>
          <div className="flex flex-wrap gap-1">
            {(["ALL", "Distribution", "Commerce", "Industrial", "Regulated", "Logistics"] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setPackCategory(cat)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition ${
                  packCategory === cat
                    ? "bg-zinc-950 text-white"
                    : "border border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
                }`}
              >
                {cat === "ALL"
                  ? tr("Hepsi (18)", "All (18)")
                  : isTr
                    ? ({ Distribution: "Dağıtım", Commerce: "Ticaret", Industrial: "Sanayi", Regulated: "Gıda & İlaç", Logistics: "Lojistik" }[cat] ?? cat)
                    : cat}
              </button>
            ))}
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
            {(packsData?.packs ?? [])
              .filter((p) => packCategory === "ALL" || p.category === packCategory)
              .map((p) => (
                <div
                  key={p.id}
                  className={`flex flex-col justify-between rounded-xl border p-3.5 transition ${
                    p.enabled ? "border-emerald-300 bg-emerald-50/40" : "border-slate-200 bg-white"
                  }`}
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-bold text-slate-900">{isTr ? p.name_tr : p.name_en}</p>
                      <Badge variant={p.enabled ? "success" : "outline"} className="shrink-0 text-[9px] uppercase">
                        {p.enabled ? tr("Aktif", "Active") : p.recommended_plan}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-slate-600">{isTr ? p.summary_tr : p.summary_en}</p>
                    <div className="mt-2 flex flex-wrap gap-1">
                      {(isTr ? p.features_tr : p.features_en).map((f) => (
                        <span key={f} className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                          {f}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="mt-3 pt-2 border-t border-slate-100">
                    <Button
                      size="sm"
                      variant={p.enabled ? "outline" : "default"}
                      className="h-8 w-full text-xs"
                      disabled={togglePack.isPending}
                      onClick={() => togglePack.mutate({ packId: p.id, enabled: !p.enabled })}
                    >
                      {p.enabled ? (
                        <>
                          <CheckCircle2 className="mr-1.5 h-3.5 w-3.5 text-emerald-600" />
                          {tr("Aktif — Kapat", "Enabled — Disable")}
                        </>
                      ) : (
                        tr("Paketi Aktifleştir", "Enable Pack")
                      )}
                    </Button>
                  </div>
                </div>
              ))}
          </div>
        </CardContent>
      </Card>

      {/* Compliance Audit Log */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base text-slate-900">
            <History className="h-4 w-4 text-blue-600" />
            {tr("Uyumluluk Denetim Kaydı (Son 50 Olay)", "Compliance Audit Trail (Latest 50 Events)")}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {auditLogs.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500">{tr("Henüz denetim olayı kaydedilmedi.", "No audit events recorded yet.")}</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tr("Zaman Damgası", "Timestamp")}</TableHead>
                  <TableHead>{tr("İşlem", "Action")}</TableHead>
                  <TableHead>{tr("Varlık", "Entity")}</TableHead>
                  <TableHead>{tr("IP Adresi", "IP Address")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {auditLogs.slice(0, 20).map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="text-xs text-slate-500">{formatDate(log.created_at)}</TableCell>
                    <TableCell><Badge variant="outline" className="font-mono text-[11px]">{log.action}</Badge></TableCell>
                    <TableCell className="font-mono text-xs text-slate-700">
                      {log.entity_type ? `${log.entity_type}:${log.entity_id?.slice(0, 8) ?? ""}` : "—"}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-slate-500">{log.ip_address ?? "—"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
