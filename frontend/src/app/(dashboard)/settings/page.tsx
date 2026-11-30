"use client";
import React, { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, ApiError } from "@/lib/api";

interface Org { id: string; name: string; slug: string; country?: string | null; default_locale: string; timezone: string; is_demo: boolean }

const LOCALES: [string, string][] = [["en", "English"], ["tr", "Türkçe"], ["de", "Deutsch"], ["es", "Español"], ["fr", "Français"]];

export default function SettingsPage() {
  const qc = useQueryClient();
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState({ name: "", country: "", default_locale: "en", timezone: "UTC" });
  const { data: org } = useQuery<Org>({ queryKey: ["org"], queryFn: () => api.get("/organizations/current") });

  useEffect(() => {
    if (org) setForm({ name: org.name, country: org.country ?? "", default_locale: org.default_locale, timezone: org.timezone });
  }, [org]);

  const save = useMutation({
    mutationFn: () => api.patch("/organizations/current", { name: form.name, country: form.country || null, default_locale: form.default_locale, timezone: form.timezone }),
    onSuccess: () => { setMsg("Settings saved"); qc.invalidateQueries({ queryKey: ["org"] }); },
    onError: (e) => setMsg(e instanceof ApiError ? e.message : "Save failed"),
  });

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Settings</h1>
        <p className="text-sm text-slate-400">Organization profile and localization. Timestamps are stored in UTC and shown in this timezone.</p>
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">Organization {org?.is_demo && <span className="ml-2 rounded bg-amber-600/20 px-1.5 py-0.5 text-[10px] text-amber-400">DEMO WORKSPACE</span>}</CardTitle></CardHeader>
        <CardContent>
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
            <div><label className="text-xs text-slate-400">Name</label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required minLength={2} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div><label className="text-xs text-slate-400">Country (ISO-2)</label><Input maxLength={2} value={form.country} onChange={(e) => setForm({ ...form, country: e.target.value.toUpperCase() })} /></div>
              <div><label className="text-xs text-slate-400">Timezone (IANA)</label><Input value={form.timezone} onChange={(e) => setForm({ ...form, timezone: e.target.value })} /></div>
            </div>
            <div>
              <label className="text-xs text-slate-400">Default language</label>
              <Select value={form.default_locale} onValueChange={(v) => setForm({ ...form, default_locale: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{LOCALES.map(([c, n]) => <SelectItem key={c} value={c}>{n}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <Button type="submit" disabled={save.isPending}>{save.isPending ? "Saving..." : "Save"}</Button>
            {msg && <p className="text-sm text-blue-300">{msg}</p>}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
