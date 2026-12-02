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

export default function LoginPage() {
  const router = useRouter();
  const setAuth = useAuthStore((s) => s.setAuth);
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [mfaRequired, setMfaRequired] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const data = await api.post<AuthResponse>("/auth/login", {
        email,
        password,
        ...(mfaRequired && totpCode ? { totp_code: totpCode } : {}),
      });
      setAuth(data);
      router.push("/dashboard");
    } catch (err) {
      if (err instanceof ApiError && err.message === "MFA_REQUIRED") {
        setMfaRequired(true);
        setError(
          isTr
            ? "Authenticator uygulamanızdaki 6 haneli doğrulama kodunu girin."
            : "Enter the 6-digit code from your Authenticator app."
        );
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError(isTr ? "Giriş yapılamadı. Lütfen tekrar deneyin." : "Login failed. Please try again.");
      }
    } finally {
      setLoading(false);
    }
  };

  const handleDemoLogin = async () => {
    setError("");
    setLoading(true);
    try {
      await api.post("/demo/seed", {}).catch(() => {});
      const data = await api.post<AuthResponse>("/auth/login", {
        email: "demo@warehousetwin.ai",
        password: "DemoPassword123!",
      });
      setAuth(data);
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : isTr ? "Demo girişi başarısız." : "Demo login failed.");
    } finally {
      setLoading(false);
    }
  };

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
            {isTr ? "Her rafı görün, her hareketi kontrol edin." : "See every bay. Predict every move."}
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>{isTr ? "Giriş Yap" : "Sign In"}</CardTitle>
            <CardDescription>
              {isTr ? "Deponuza erişmek için hesap bilgilerinizi girin" : "Enter your credentials to access the platform"}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {error && <div className="rounded-lg bg-red-600/10 p-3 text-sm text-red-600">{error}</div>}
              <div className="space-y-2">
                <label className="text-sm font-medium text-zinc-700">{isTr ? "E-posta" : "Email"}</label>
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ornek@firma.com"
                  required
                />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium text-zinc-700">{isTr ? "Şifre" : "Password"}</label>
                <Input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                />
              </div>
              {mfaRequired && (
                <div className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/60 p-3">
                  <label className="text-xs font-semibold text-blue-900">2FA Authenticator Code</label>
                  <Input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    placeholder="123456"
                    className="font-mono tracking-widest"
                    required
                    autoFocus
                  />
                </div>
              )}
              <Button type="submit" className="w-full" disabled={loading}>
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {isTr ? "Giriş Yap" : "Sign In"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="w-full border-blue-200 bg-blue-50/60 font-semibold text-blue-700 hover:bg-blue-100"
                disabled={loading}
                onClick={() => void handleDemoLogin()}
              >
                {isTr ? "Canlı Demo Deposunu İncele (Tek Tık)" : "Try Live Demo Warehouse (1-Click)"}
              </Button>
              <p className="text-center text-sm text-zinc-500">
                {isTr ? "Hesabınız yok mu?" : "Don't have an account?"}{" "}
                <Link href="/register" className="font-semibold text-blue-600 hover:underline">
                  {isTr ? "Ücretsiz Kayıt Ol" : "Sign Up"}
                </Link>
              </p>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
