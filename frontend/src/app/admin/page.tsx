"use client";
import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ShieldCheck,
  Building2,
  Users,
  Warehouse,
  Activity,
  DollarSign,
  Search,
  CheckCircle2,
  Ban,
  Clock,
  LogOut,
  ArrowLeft,
  Lock,
} from "lucide-react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BayTwinLogo } from "@/components/brand/baytwin-logo";
import { api, ApiError } from "@/lib/api";
import { useAuthStore, type User, type Organization } from "@/lib/auth-store";
import { useLocaleStore } from "@/lib/i18n";
import { formatCurrency, formatDate, formatNumber } from "@/lib/utils";

interface PlatformOverview {
  kpis: {
    total_organizations: number;
    active_organizations: number;
    suspended_organizations: number;
    demo_organizations: number;
    total_users: number;
    total_warehouses: number;
    total_products: number;
    total_movements: number;
    trialing_subscriptions: number;
    active_subscriptions: number;
    estimated_mrr_usd: number;
  };
  recent_audit_logs: {
    id: string;
    organization_id?: string | null;
    user_id?: string | null;
    action: string;
    entity_type?: string | null;
    ip_address?: string | null;
    created_at?: string | null;
  }[];
}

interface AdminOrg {
  id: string;
  name: string;
  slug: string;
  country?: string | null;
  is_demo: boolean;
  is_active: boolean;
  created_at?: string | null;
  users_count: number;
  warehouses_count: number;
  products_count: number;
  movements_count: number;
  subscription?: {
    plan_code: string;
    status: string;
    billing_cycle: string;
    trial_ends_at?: string | null;
  } | null;
}

interface AdminUser {
  id: string;
  email: string;
  full_name: string;
  is_active: boolean;
  is_platform_admin: boolean;
  org_count: number;
  last_login_at?: string | null;
}

export default function StandaloneSuperAdminPortal() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (t: string, e: string) => (isTr ? t : e);
  const { user, isLoading, setAuth, logout } = useAuthStore();
  const qc = useQueryClient();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);
  const [search, setSearch] = useState("");

  const isAdmin = Boolean(user?.is_platform_admin);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setLoggingIn(true);
    try {
      const res = await api.post<{
        access_token: string;
        refresh_token: string;
        user: User;
        organizations: Organization[];
        active_organization_id: string | null;
      }>("/auth/login", { email, password });

      if (!res.user.is_platform_admin) {
        setLoginError(
          tr(
            "Bu hesap Platform Super Admin yetkisine sahip değil. Müşteri girişi için /login kullanın.",
            "This account does not have Platform Super Admin privileges. Use /login for customer access."
          )
        );
        return;
      }
      setAuth(res);
      toast.success(tr("SaaS Platform Yönetimine hoş geldiniz.", "Welcome to SaaS Platform Control Panel."));
    } catch (err) {
      setLoginError(err instanceof ApiError ? err.message : tr("Giriş başarısız.", "Login failed."));
    } finally {
      setLoggingIn(false);
    }
  };

  const { data: overview, isLoading: ovLoading } = useQuery<PlatformOverview>({
    queryKey: ["super-admin-overview"],
    queryFn: () => api.get("/super-admin/overview"),
    enabled: isAdmin,
  });

  const { data: orgs = [], isLoading: orgsLoading } = useQuery<AdminOrg[]>({
    queryKey: ["super-admin-orgs"],
    queryFn: () => api.get("/super-admin/organizations"),
    enabled: isAdmin,
  });

  const { data: users = [] } = useQuery<AdminUser[]>({
    queryKey: ["super-admin-users"],
    queryFn: () => api.get("/super-admin/users"),
    enabled: isAdmin,
  });

  const updateOrg = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) =>
      api.patch(`/super-admin/organizations/${id}`, body),
    onSuccess: () => {
      toast.success(tr("Firma ayarları güncellendi.", "Organization updated."));
      qc.invalidateQueries({ queryKey: ["super-admin-orgs"] });
      qc.invalidateQueries({ queryKey: ["super-admin-overview"] });
    },
    onError: (e) => {
      toast.error(e instanceof ApiError ? e.message : tr("Güncelleme başarısız.", "Update failed."));
    },
  });

  const filteredOrgs = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return orgs;
    return orgs.filter(
      (o) =>
        o.name.toLowerCase().includes(q) ||
        o.slug.toLowerCase().includes(q) ||
        (o.subscription?.plan_code || "").toLowerCase().includes(q)
    );
  }, [orgs, search]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
      </div>
    );
  }

  // Dedicated Standalone Super Admin Login Screen (Completely separate from customer/demo login)
  if (!isAdmin) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 p-4 text-white">
        <div className="mb-6 flex flex-col items-center gap-2 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-600 shadow-lg shadow-indigo-600/30">
            <ShieldCheck className="h-6 w-6 text-white" />
          </div>
          <h1 className="text-xl font-extrabold tracking-tight">BayTwin SaaS Control</h1>
          <p className="text-xs text-slate-400">
            {tr("Yalnızca Platform Yöneticileri (Super Admin) İçin Bağımsız Yönetim Portalı", "Dedicated Portal for Platform Super Admins Only")}
          </p>
        </div>

        <div className="w-full max-w-sm rounded-2xl border border-slate-800 bg-white p-6 text-slate-900 shadow-2xl">
          <div className="mb-4 flex items-center gap-2">
            <Lock className="h-4 w-4 text-indigo-600" />
            <h2 className="text-base font-bold">{tr("Super Admin Girişi", "Super Admin Sign In")}</h2>
          </div>

          {user && !user.is_platform_admin && (
            <div className="mb-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              {tr(
                `Şu an normal/demo hesapla (${user.email}) oturum açık. Admin paneline girmek için platform admin hesabıyla giriş yapın.`,
                `Currently signed in as ${user.email}. Sign in with your platform admin account below.`
              )}
            </div>
          )}

          <form onSubmit={handleAdminLogin} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                {tr("Admin E-posta", "Admin Email")}
              </label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@baytwin.ai"
                required
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                {tr("Şifre", "Password")}
              </label>
              <Input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                required
              />
            </div>
            {loginError && (
              <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-xs font-medium text-red-700">
                {loginError}
              </div>
            )}
            <Button type="submit" className="w-full bg-indigo-600 font-bold text-white hover:bg-indigo-700" disabled={loggingIn}>
              {loggingIn ? tr("Doğrulanıyor...", "Verifying...") : tr("Platform Paneline Gir", "Enter Platform Console")}
            </Button>
          </form>

          <div className="mt-4 border-t border-slate-100 pt-3 text-center">
            <Link href="/" className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-900">
              <ArrowLeft className="h-3.5 w-3.5" />
              {tr("Ana Sayfaya Dön", "Back to Home")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const k = overview?.kpis;

  return (
    <div className="min-h-screen bg-[#f8fafc] text-slate-900">
      {/* Dedicated Standalone Platform Admin Header (Zero Customer/Demo Sidebar!) */}
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950 text-white shadow-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-3">
            <BayTwinLogo theme="dark" size="sm" />
            <span className="rounded-md bg-indigo-600 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white">
              SAAS SUPER ADMIN
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-xs text-slate-300 sm:inline">{user?.email}</span>
            <Button
              size="sm"
              variant="outline"
              onClick={logout}
              className="h-8 gap-1.5 border-slate-700 bg-slate-900 text-xs text-slate-200 hover:bg-slate-800 hover:text-white"
            >
              <LogOut className="h-3.5 w-3.5" />
              {tr("Çıkış", "Logout")}
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-5 p-4 sm:p-6">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900">
            <ShieldCheck className="h-6 w-6 text-indigo-600" />
            {tr("SaaS Platform Yönetimi", "SaaS Platform Control Panel")}
          </h1>
          <p className="text-sm text-slate-500">
            {tr(
              "Müşteri firmalardan tamamen bağımsız SaaS yönetim konsolu: abonelikler, deneme süreleri, hesap askıya alma ve platform sağlığı.",
              "Standalone SaaS control console isolated from customer workspaces."
            )}
          </p>
        </div>

        {/* Live SaaS Platform KPIs */}
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
          <Card>
            <CardContent className="pt-4">
              <p className="text-[11px] font-semibold text-slate-500">{tr("Toplam Firma", "Total Tenants")}</p>
              <p className="mt-1 flex items-center gap-1.5 text-xl font-extrabold text-slate-900">
                <Building2 className="h-4 w-4 text-blue-600" />
                {ovLoading ? "…" : formatNumber(k?.total_organizations ?? 0)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-[11px] font-semibold text-emerald-700">{tr("Aktif / Askıda", "Active / Suspended")}</p>
              <p className="mt-1 text-xl font-extrabold text-emerald-700">
                {ovLoading ? "…" : `${k?.active_organizations ?? 0} / ${k?.suspended_organizations ?? 0}`}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-[11px] font-semibold text-indigo-700">{tr("Tahmini MRR", "Est. MRR")}</p>
              <p className="mt-1 flex items-center gap-1 text-xl font-extrabold text-indigo-700">
                <DollarSign className="h-4 w-4" />
                {ovLoading ? "…" : formatCurrency(k?.estimated_mrr_usd ?? 0)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-[11px] font-semibold text-slate-500">{tr("Kullanıcılar", "Users")}</p>
              <p className="mt-1 flex items-center gap-1.5 text-xl font-extrabold text-slate-900">
                <Users className="h-4 w-4 text-violet-600" />
                {ovLoading ? "…" : formatNumber(k?.total_users ?? 0)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-[11px] font-semibold text-slate-500">{tr("Toplam Depo", "Warehouses")}</p>
              <p className="mt-1 flex items-center gap-1.5 text-xl font-extrabold text-slate-900">
                <Warehouse className="h-4 w-4 text-sky-600" />
                {ovLoading ? "…" : formatNumber(k?.total_warehouses ?? 0)}
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-4">
              <p className="text-[11px] font-semibold text-slate-500">{tr("Stok Hareketi", "Movements")}</p>
              <p className="mt-1 flex items-center gap-1.5 text-xl font-extrabold text-slate-900">
                <Activity className="h-4 w-4 text-amber-600" />
                {ovLoading ? "…" : formatNumber(k?.total_movements ?? 0)}
              </p>
            </CardContent>
          </Card>
        </div>

        <Tabs defaultValue="orgs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <TabsList>
              <TabsTrigger value="orgs">
                {tr("Firmalar", "Tenants")} ({orgs.length})
              </TabsTrigger>
              <TabsTrigger value="users">
                {tr("Kullanıcılar", "Users")} ({users.length})
              </TabsTrigger>
              <TabsTrigger value="audit">
                {tr("Denetim Kayıtları", "Audit Log")}
              </TabsTrigger>
            </TabsList>

            <div className="relative w-full sm:w-64">
              <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={tr("Firma adı veya plan ara...", "Search tenant or plan...")}
                className="h-9 pl-8 text-xs"
              />
            </div>
          </div>

          <TabsContent value="orgs">
            <Card>
              <CardContent className="p-0">
                {orgsLoading ? (
                  <div className="p-8 text-center text-sm text-slate-500">{tr("Firmalar yükleniyor...", "Loading tenants...")}</div>
                ) : (
                  <>
                    {/* Mobile Tenant Cards */}
                    <div className="divide-y divide-slate-100 md:hidden">
                      {filteredOrgs.map((o) => (
                        <div key={o.id} className="space-y-2.5 p-3.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-slate-900">{o.name}</p>
                              <p className="font-mono text-[11px] text-slate-500">
                                {o.warehouses_count} {tr("depo", "wh")} · {o.products_count} SKU · {o.users_count} {tr("kişi", "users")}
                              </p>
                            </div>
                            <Badge variant={o.is_active ? "success" : "destructive"}>
                              {o.is_active ? tr("Aktif", "Active") : tr("Askıda", "Suspended")}
                            </Badge>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={o.subscription?.plan_code || "starter"}
                              onChange={(e) => updateOrg.mutate({ id: o.id, body: { plan_code: e.target.value } })}
                              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold"
                            >
                              <option value="starter">Starter</option>
                              <option value="professional">Professional</option>
                              <option value="business">Business</option>
                              <option value="enterprise">Enterprise</option>
                            </select>
                            <select
                              value={o.subscription?.status || "trialing"}
                              onChange={(e) => updateOrg.mutate({ id: o.id, body: { subscription_status: e.target.value } })}
                              className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold"
                            >
                              <option value="trialing">{tr("Deneme", "Trialing")}</option>
                              <option value="active">{tr("Aktif Ödeyen", "Active Paid")}</option>
                              <option value="past_due">{tr("Gecikmiş", "Past Due")}</option>
                              <option value="canceled">{tr("İptal", "Canceled")}</option>
                            </select>
                          </div>
                          <div className="flex gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 flex-1 text-xs"
                              onClick={() => updateOrg.mutate({ id: o.id, body: { extend_trial_days: 14 } })}
                            >
                              <Clock className="mr-1 h-3.5 w-3.5" />
                              +14g
                            </Button>
                            <Button
                              size="sm"
                              variant={o.is_active ? "destructive" : "default"}
                              className="h-8 flex-1 text-xs"
                              onClick={() => updateOrg.mutate({ id: o.id, body: { is_active: !o.is_active } })}
                            >
                              {o.is_active ? tr("Askıya Al", "Suspend") : tr("Aktifleştir", "Activate")}
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Desktop Tenant Table */}
                    <div className="hidden md:block">
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>{tr("Firma", "Organization")}</TableHead>
                            <TableHead>{tr("Kullanım", "Usage")}</TableHead>
                            <TableHead>{tr("Plan", "Plan")}</TableHead>
                            <TableHead>{tr("Abonelik", "Status")}</TableHead>
                            <TableHead>{tr("Durum", "State")}</TableHead>
                            <TableHead className="text-right">{tr("İşlemler", "Actions")}</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {filteredOrgs.map((o) => (
                            <TableRow key={o.id}>
                              <TableCell>
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-slate-900">{o.name}</span>
                                  {o.is_demo && <Badge variant="warning" className="text-[10px]">DEMO</Badge>}
                                </div>
                                <p className="font-mono text-[11px] text-slate-400">{o.slug}</p>
                              </TableCell>
                              <TableCell className="text-xs text-slate-600">
                                <b>{o.warehouses_count}</b> {tr("depo", "wh")} · <b>{o.products_count}</b> SKU · <b>{o.users_count}</b> {tr("kişi", "users")}
                              </TableCell>
                              <TableCell>
                                <select
                                  value={o.subscription?.plan_code || "starter"}
                                  onChange={(e) => updateOrg.mutate({ id: o.id, body: { plan_code: e.target.value } })}
                                  className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800"
                                >
                                  <option value="starter">Starter</option>
                                  <option value="professional">Professional</option>
                                  <option value="business">Business</option>
                                  <option value="enterprise">Enterprise</option>
                                </select>
                              </TableCell>
                              <TableCell>
                                <select
                                  value={o.subscription?.status || "trialing"}
                                  onChange={(e) => updateOrg.mutate({ id: o.id, body: { subscription_status: e.target.value } })}
                                  className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs font-semibold text-slate-800"
                                >
                                  <option value="trialing">{tr("Deneme", "Trialing")}</option>
                                  <option value="active">{tr("Aktif Ödeyen", "Active")}</option>
                                  <option value="past_due">{tr("Gecikmiş", "Past Due")}</option>
                                  <option value="canceled">{tr("İptal", "Canceled")}</option>
                                </select>
                              </TableCell>
                              <TableCell>
                                <Badge variant={o.is_active ? "success" : "destructive"}>
                                  {o.is_active ? tr("Aktif", "Active") : tr("Askıda", "Suspended")}
                                </Badge>
                              </TableCell>
                              <TableCell className="text-right">
                                <div className="flex justify-end gap-1.5">
                                  <Button
                                    size="sm"
                                    variant="outline"
                                    className="h-8 text-xs"
                                    onClick={() => updateOrg.mutate({ id: o.id, body: { extend_trial_days: 14 } })}
                                  >
                                    +14g
                                  </Button>
                                  <Button
                                    size="sm"
                                    variant={o.is_active ? "outline" : "default"}
                                    className="h-8 text-xs"
                                    onClick={() => updateOrg.mutate({ id: o.id, body: { is_active: !o.is_active } })}
                                  >
                                    {o.is_active ? (
                                      <><Ban className="mr-1 h-3.5 w-3.5 text-red-600" />{tr("Askıya Al", "Suspend")}</>
                                    ) : (
                                      <><CheckCircle2 className="mr-1 h-3.5 w-3.5" />{tr("Aç", "Activate")}</>
                                    )}
                                  </Button>
                                </div>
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
          </TabsContent>

          <TabsContent value="users">
            <Card>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{tr("Ad Soyad", "Name")}</TableHead>
                      <TableHead>{tr("E-posta", "Email")}</TableHead>
                      <TableHead>{tr("Firma Sayısı", "Orgs")}</TableHead>
                      <TableHead>{tr("Yetki", "Role")}</TableHead>
                      <TableHead>{tr("Son Giriş", "Last Login")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {users.map((u) => (
                      <TableRow key={u.id}>
                        <TableCell className="font-semibold text-slate-900">{u.full_name}</TableCell>
                        <TableCell className="font-mono text-xs">{u.email}</TableCell>
                        <TableCell>{u.org_count}</TableCell>
                        <TableCell>
                          {u.is_platform_admin ? (
                            <Badge className="bg-indigo-600 text-white">SUPER ADMIN</Badge>
                          ) : (
                            <Badge variant="outline">{tr("Müşteri", "Tenant User")}</Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-xs text-slate-500">
                          {u.last_login_at ? formatDate(u.last_login_at) : "—"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="audit">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{tr("Son Platform Denetim Kayıtları", "Recent Platform Audit Trail")}</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{tr("İşlem", "Action")}</TableHead>
                      <TableHead>{tr("Varlık", "Entity")}</TableHead>
                      <TableHead>IP</TableHead>
                      <TableHead>{tr("Tarih", "Time")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(overview?.recent_audit_logs ?? []).map((lg) => (
                      <TableRow key={lg.id}>
                        <TableCell className="font-mono text-xs font-semibold text-blue-700">{lg.action}</TableCell>
                        <TableCell className="text-xs">{lg.entity_type || "—"}</TableCell>
                        <TableCell className="font-mono text-xs text-slate-500">{lg.ip_address || "—"}</TableCell>
                        <TableCell className="text-xs text-slate-500">{lg.created_at ? formatDate(lg.created_at) : "—"}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </main>
    </div>
  );
}
