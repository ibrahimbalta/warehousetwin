"use client";
import React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";
import { formatDate } from "@/lib/utils";

interface Notif { id: string; severity: string; category: string; title: string; message: string; link?: string | null; read_at?: string | null; created_at: string }

export default function NotificationsPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery<Notif[]>({ queryKey: ["notifications"], queryFn: () => api.get("/notifications") });
  const refresh = () => qc.invalidateQueries({ queryKey: ["notifications"] });
  const read = useMutation({ mutationFn: (id: string) => api.post(`/notifications/${id}/read`), onSuccess: refresh });
  const readAll = useMutation({ mutationFn: () => api.post("/notifications/read-all"), onSuccess: refresh });

  const severityLabel = (s: string) => {
    if (!isTr) return s;
    const map: Record<string, string> = { info: "bilgi", warning: "uyarı", critical: "kritik" };
    return map[s] ?? s;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{tr("Bildirimler", "Notifications")}</h1>
          <p className="text-sm text-slate-500">{tr("Düşük stok, IoT ve senkronizasyon uyarıları", "Low-stock, IoT and sync alerts")}</p>
        </div>
        <Button variant="outline" onClick={() => readAll.mutate()}>{tr("Tümünü okundu işaretle", "Mark all read")}</Button>
      </div>
      <Card>
        <CardContent className="space-y-2 p-4">
          {isLoading ? <p className="text-slate-500">{tr("Yükleniyor...", "Loading...")}</p> : data.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-10 text-slate-500"><Bell className="h-8 w-8" /><p>{tr("Bildirim yok.", "No notifications.")}</p></div>
          ) : data.map((n) => (
            <div key={n.id} className={`flex items-start justify-between gap-3 rounded-lg border p-3 ${n.read_at ? "border-slate-200 bg-slate-50/70" : "border-blue-200 bg-blue-50/50"}`}>
              <div>
                <p className="flex items-center gap-2 text-sm font-medium text-slate-900">
                  <Badge variant={n.severity === "critical" ? "destructive" : n.severity === "warning" ? "warning" : "default"}>{severityLabel(n.severity)}</Badge>{n.title}
                </p>
                <p className="text-xs text-slate-600">{n.message}</p>
                <p className="text-[10px] text-slate-500">{n.category} · {formatDate(n.created_at)}</p>
              </div>
              {!n.read_at && <Button size="sm" variant="ghost" onClick={() => read.mutate(n.id)}>{tr("Okundu işaretle", "Mark read")}</Button>}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
