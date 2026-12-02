"use client";
import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { BayTwinLogo } from "@/components/brand/baytwin-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { useAuthStore, type User, type Organization } from "@/lib/auth-store";
import { useLocaleStore } from "@/lib/i18n";
import { api, ApiError } from "@/lib/api";

interface AuthResponse {
  access_token: string;
  refresh_token: string;
  user: User;
  organizations: Organization[];
  active_organization_id: string | null;
}

export default function RegisterPage() {
  const router = useRouter();
  const setAuth = useAuthStore((s) => s.setAuth);
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const [form, setForm] = useState({ email: "", full_name: "", password: "", organization_name: "" });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await api.post<AuthResponse>("/auth/register", form);
      setAuth(data);
      router.push("/dashboard");
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError("Registration failed. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const update = (key: keyof typeof form, value: string) => setForm((f) => ({ ...f, [key]: value }));

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-[#f8fafc] p-4">
      <Link
        href="/"
        className="absolute left-4 top-4 inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-xs font-semibold text-zinc-700 shadow-xs transition hover:bg-zinc-50 hover:text-zinc-950"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        {isTr ? "Ana Sayfaya Dön" : "Back to Home"}
      </Link>
      <div className="w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-2.5">
          <Link href="/">
            <BayTwinLogo theme="light" size="lg" />
          </Link>
          <p className="text-sm text-zinc-500">
            {isTr ? "15 dakikada 3D dijital deponuzu kurun." : "Spatial operations for physical facilities."}
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>{isTr ? "Ücretsiz Hesap Oluştur" : "Create Account"}</CardTitle>
            <CardDescription>
              {isTr ? "14 gün ücretsiz deneyin — kredi kartı gerekmez" : "Start your 14-day free trial"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && <div className="rounded-lg bg-red-600/10 p-3 text-sm text-red-600">{error}</div>}
              <div className="space-y-2">
                <label className="text-sm font-medium text-zinc-700">{isTr ? "Ad Soyad" : "Full Name"}</label>
                <Input
                  value={form.full_name}
                  onChange={(e) => update("full_name", e.target.value)}
                  placeholder={isTr ? "Ahmet Yılmaz" : "John Doe"}
                  required
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-zinc-700">{isTr ? "E-posta" : "Email"}</label>
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => update("email", e.target.value)}
                  placeholder="ornek@firma.com"
                  required
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-zinc-700">{isTr ? "Firma Adı" : "Company Name"}</label>
                <Input
                  value={form.organization_name}
                  onChange={(e) => update("organization_name", e.target.value)}
                  placeholder={isTr ? "Anadolu Toptan Lojistik" : "Acme Logistics"}
                  required
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-zinc-700">{isTr ? "Şifre (en az 8 karakter)" : "Password"}</label>
                <Input
                  type="password"
                  value={form.password}
                  onChange={(e) => update("password", e.target.value)}
                  placeholder="••••••••"
                  required
                  minLength={8}
                />
              </div>
              <Button type="submit" className="w-full" disabled={loading}>
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {isTr ? "Hesap Oluştur ve Başla" : "Create Account"}
              </Button>
              <p className="text-center text-sm text-zinc-500">
                {isTr ? "Zaten hesabınız var mı?" : "Already have an account?"}{" "}
                <Link href="/login" className="font-semibold text-blue-600 hover:underline">
                  {isTr ? "Giriş Yap" : "Sign In"}
                </Link>
              </p>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
