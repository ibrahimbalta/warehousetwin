"use client";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { UserPlus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api, ApiError } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";
import { formatDate } from "@/lib/utils";

interface Member { membership_id: string; user_id: string; email: string; full_name: string; role: string; is_active: boolean; last_login_at?: string | null }
interface RoleItem { role: string }

export default function TeamPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [form, setForm] = useState({ email: "", full_name: "", role: "warehouse_operator", password: "" });

  const { data: members = [], isLoading } = useQuery<Member[]>({ queryKey: ["members"], queryFn: () => api.get("/team/members") });
  const { data: roles = [] } = useQuery<RoleItem[]>({ queryKey: ["roles"], queryFn: () => api.get("/roles") });

  const add = useMutation({
    mutationFn: () => api.post("/team/members", { ...form, password: form.password || undefined }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["members"] }); setOpen(false); setError(""); },
    onError: (e) => setError(e instanceof ApiError ? e.message : tr("Üye eklenemedi", "Failed to add member")),
  });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => api.patch(`/team/members/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["members"] }),
    onError: (e) => setError(e instanceof ApiError ? e.message : tr("Güncelleme başarısız oldu", "Update failed")),
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{tr("Ekip ve Yetkiler", "Team & Permissions")}</h1>
          <p className="text-sm text-slate-500">{tr("Sunucu tarafında uygulanan rol tabanlı erişim kontrolü", "Role-based access, enforced server-side")}</p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><UserPlus className="mr-2 h-4 w-4" />{tr("Üye Ekle", "Add Member")}</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>{tr("Ekip Üyesi Ekle", "Add Team Member")}</DialogTitle></DialogHeader>
            <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); add.mutate(); }}>
              <Input placeholder={tr("Ad Soyad", "Full name")} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} required />
              <Input type="email" placeholder={tr("E-posta", "Email")} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required />
              <Input type="password" placeholder={tr("İlk şifre (en az 8 karakter, isteğe bağlı)", "Initial password (min 8, optional)")} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} minLength={form.password ? 8 : undefined} />
              <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{roles.map((r) => <SelectItem key={r.role} value={r.role}>{r.role}</SelectItem>)}</SelectContent>
              </Select>
              {error && <p className="text-sm text-red-600">{error}</p>}
              <Button type="submit" className="w-full" disabled={add.isPending}>{tr("Üye Ekle", "Add Member")}</Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>
      {error && !open && <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      <Card>
        <CardContent className="p-0">
          {isLoading ? <p className="p-8 text-center text-slate-500">{tr("Yükleniyor...", "Loading...")}</p> : (
            <>
              {/* Mobile Staff Cards */}
              <div className="divide-y divide-slate-100 md:hidden">
                {members.map((m) => (
                  <div key={m.membership_id} className="space-y-2.5 p-3.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-slate-900">{m.full_name}</p>
                        <p className="truncate text-xs text-slate-500">{m.email}</p>
                      </div>
                      <Badge variant={m.is_active ? "success" : "outline"}>
                        {m.is_active ? tr("aktif", "active") : tr("devre dışı", "disabled")}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <select
                        value={m.role}
                        onChange={(e) => update.mutate({ id: m.membership_id, body: { role: e.target.value } })}
                        className="h-8 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800"
                      >
                        {roles.map((r) => <option key={r.role} value={r.role}>{r.role}</option>)}
                      </select>
                      <Button size="sm" variant="outline" className="h-8 shrink-0 text-xs" onClick={() => update.mutate({ id: m.membership_id, body: { is_active: !m.is_active } })}>
                        {m.is_active ? tr("Devre Dışı", "Disable") : tr("Etkinleştir", "Enable")}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Desktop Staff Table */}
              <div className="hidden md:block">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{tr("Ad Soyad", "Name")}</TableHead>
                      <TableHead>{tr("E-posta", "Email")}</TableHead>
                      <TableHead>{tr("Rol", "Role")}</TableHead>
                      <TableHead>{tr("Durum", "Status")}</TableHead>
                      <TableHead>{tr("Son giriş", "Last login")}</TableHead>
                      <TableHead className="text-right">{tr("İşlemler", "Actions")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {members.map((m) => (
                      <TableRow key={m.membership_id}>
                        <TableCell className="font-medium text-slate-900">{m.full_name}</TableCell>
                        <TableCell>{m.email}</TableCell>
                        <TableCell>
                          <Select value={m.role} onValueChange={(v) => update.mutate({ id: m.membership_id, body: { role: v } })}>
                            <SelectTrigger className="h-8 w-48"><SelectValue /></SelectTrigger>
                            <SelectContent>{roles.map((r) => <SelectItem key={r.role} value={r.role}>{r.role}</SelectItem>)}</SelectContent>
                          </Select>
                        </TableCell>
                        <TableCell><Badge variant={m.is_active ? "success" : "outline"}>{m.is_active ? tr("aktif", "active") : tr("devre dışı", "disabled")}</Badge></TableCell>
                        <TableCell className="text-xs text-slate-500">{m.last_login_at ? formatDate(m.last_login_at) : tr("hiç", "never")}</TableCell>
                        <TableCell className="text-right">
                          <Button size="sm" variant="outline" onClick={() => update.mutate({ id: m.membership_id, body: { is_active: !m.is_active } })}>
                            {m.is_active ? tr("Devre Dışı Bırak", "Disable") : tr("Etkinleştir", "Enable")}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
