"use client";
import React, { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Shield, KeyRound, Copy, Check, History, Building2 } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api, ApiError } from "@/lib/api";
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

const LOCALES: [string, string][] = [
  ["en", "English"],
  ["tr", "Türkçe"],
  ["de", "Deutsch"],
  ["es", "Español"],
  ["fr", "Français"],
];

export default function SettingsPage() {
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
      setMsg("Organization settings saved.");
      qc.invalidateQueries({ queryKey: ["org"] });
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : "Save failed"),
  });

  const setupMfa = useMutation({
    mutationFn: () => api.post<{ mfa_enabled: boolean; provisioning_uri: string }>("/auth/mfa/setup"),
    onSuccess: (r) => {
      setMfaUri(r.provisioning_uri);
      qc.invalidateQueries({ queryKey: ["auth-me"] });
    },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : "MFA setup failed"),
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
        <h1 className="text-2xl font-bold text-white">Settings &amp; Security</h1>
        <p className="text-sm text-slate-400">
          Organization profile, localization, multi-factor authentication (TOTP), and compliance audit trail.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Organization Profile */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-4 w-4 text-blue-400" />
              Organization
              {org?.is_demo && (
                <span className="ml-2 rounded bg-amber-600/20 px-1.5 py-0.5 text-[10px] text-amber-400">
                  DEMO WORKSPACE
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
                <label className="text-xs text-slate-400">Name</label>
                <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-400">Country (ISO-2)</label>
                  <Input
                    maxLength={2}
                    value={form.country}
                    onChange={(e) => setForm({ ...form, country: e.target.value.toUpperCase() })}
                  />
                </div>
                <div>
                  <label className="text-xs text-slate-400">Timezone (IANA)</label>
                  <Input value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} />
                </div>
              </div>
              <div>
                <label className="text-xs text-slate-400">Default language</label>
                <Select value={form.default_locale} onValueChange={(v) => setForm({ ...form, default_locale: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {LOCALES.map(([c, n]) => (
                      <SelectItem key={c} value={c}>{n}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <Button type="submit" disabled={save.isPending}>
                {save.isPending ? "Saving..." : "Save Organization"}
              </Button>
              {msg && <p className="text-sm text-blue-300">{msg}</p>}
            </form>
          </CardContent>
        </Card>

        {/* Security & 2FA / MFA */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center justify-between text-base">
              <span className="flex items-center gap-2">
                <Shield className="h-4 w-4 text-emerald-400" />
                Account Security &amp; 2FA (MFA)
              </span>
              <Badge variant={me?.user.mfa_enabled ? "success" : "outline"}>
                {me?.user.mfa_enabled ? "MFA Enabled" : "MFA Off"}
              </Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3 text-xs text-slate-300">
              <p>Signed in as: <b className="text-white">{me?.user.email ?? "—"}</b></p>
              <p className="mt-1">Active RBAC Role: <Badge variant="outline" className="ml-1">{me?.role ?? "—"}</Badge></p>
              <p className="mt-1 text-slate-400">
                Permissions granted: <span className="font-mono text-cyan-400">{me?.permissions.length ?? 0}</span> server-enforced scopes
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs text-slate-400">
                Protect your workspace with TOTP Authenticator (Google Authenticator, 1Password, Microsoft Authenticator).
              </p>
              <Button onClick={() => setupMfa.mutate()} disabled={setupMfa.isPending} variant="outline">
                <KeyRound className="mr-2 h-4 w-4 text-cyan-400" />
                {setupMfa.isPending ? "Generating..." : me?.user.mfa_enabled ? "Rotate TOTP Secret" : "Enable 2FA / MFA"}
              </Button>
            </div>

            {mfaUri && (
              <div className="space-y-2 rounded-lg border border-emerald-500/40 bg-emerald-600/10 p-3">
                <p className="text-xs font-medium text-emerald-300">
                  MFA activated! Add this provisioning URI to your Authenticator app:
                </p>
                <div className="flex items-center gap-2">
                  <code className="flex-1 truncate rounded bg-slate-950 px-2 py-1.5 text-[11px] text-cyan-300">
                    {mfaUri}
                  </code>
                  <Button size="sm" variant="outline" onClick={copyUri}>
                    {copiedUri ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                  </Button>
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Compliance Audit Log */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <History className="h-4 w-4 text-cyan-400" />
            Compliance Audit Trail (Latest 50 Events)
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {auditLogs.length === 0 ? (
            <p className="p-6 text-center text-sm text-slate-500">No audit events recorded yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Timestamp</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Entity</TableHead>
                  <TableHead>IP Address</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {auditLogs.slice(0, 20).map((log) => (
                  <TableRow key={log.id}>
                    <TableCell className="text-xs text-slate-400">{formatDate(log.created_at)}</TableCell>
                    <TableCell><Badge variant="outline" className="font-mono text-[11px]">{log.action}</Badge></TableCell>
                    <TableCell className="font-mono text-xs text-slate-300">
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
