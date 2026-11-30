"use client";
import React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Bell } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { formatDate } from "@/lib/utils";

interface Notif { id: string; severity: string; category: string; title: string; message: string; link?: string | null; read_at?: string | null; created_at: string }

export default function NotificationsPage() {
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery<Notif[]>({ queryKey: ["notifications"], queryFn: () => api.get("/notifications") });
  const refresh = () => qc.invalidateQueries({ queryKey: ["notifications"] });
  const read = useMutation({ mutationFn: (id: string) => api.post(`/notifications/${id}/read`), onSuccess: refresh });
  const readAll = useMutation({ mutationFn: () => api.post("/notifications/read-all"), onSuccess: refresh });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">Notifications</h1>
          <p className="text-sm text-slate-400">Low-stock, IoT and sync alerts</p>
        </div>
        <Button variant="outline" onClick={() => readAll.mutate()}>Mark all read</Button>
      </div>
      <Card>
        <CardContent className="space-y-2 p-4">
          {isLoading ? <p className="text-slate-400">Loading...</p> : data.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-10 text-slate-500"><Bell className="h-8 w-8" /><p>No notifications.</p></div>
          ) : data.map((n) => (
            <div key={n.id} className={`flex items-start justify-between gap-3 rounded-lg p-3 ${n.read_at ? "bg-slate-900/40" : "bg-slate-800/60"}`}>
              <div>
                <p className="flex items-center gap-2 text-sm font-medium text-white">
                  <Badge variant={n.severity === "critical" ? "destructive" : n.severity === "warning" ? "warning" : "default"}>{n.severity}</Badge>{n.title}
                </p>
                <p className="text-xs text-slate-400">{n.message}</p>
                <p className="text-[10px] text-slate-500">{n.category} · {formatDate(n.created_at)}</p>
              </div>
              {!n.read_at && <Button size="sm" variant="ghost" onClick={() => read.mutate(n.id)}>Mark read</Button>}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
