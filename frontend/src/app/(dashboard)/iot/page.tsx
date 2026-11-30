"use client";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Cpu, Plus, Copy } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { api, ApiError } from "@/lib/api";
import { formatDate } from "@/lib/utils";

interface Device { id: string; device_uid: string; name: string; device_type: string; protocol: string; status: string; telemetry_connected: boolean; last_seen_at?: string | null; last_values?: Record<string, number> | null }
interface Rule { id: string; name: string; device_type?: string | null; metric: string; operator: string; threshold: number; severity: string }
interface Alert { id: string; message: string; created_at: string }

const TYPES = ["temperature", "humidity", "weight", "rfid", "scanner", "forklift"];

export default function IoTPage() {
  const qc = useQueryClient();
  const [devOpen, setDevOpen] = useState(false);
  const [ruleOpen, setRuleOpen] = useState(false);
  const [newKey, setNewKey] = useState<{ uid: string; key: string; topic: string } | null>(null);
  const [error, setError] = useState("");
  const [dev, setDev] = useState({ device_uid: "", name: "", device_type: "temperature" });
  const [rule, setRule] = useState({ name: "", device_type: "temperature", metric: "temperature_c", operator: ">", threshold: "8", severity: "warning" });

  const { data: devices = [] } = useQuery<Device[]>({ queryKey: ["devices"], queryFn: () => api.get("/iot/devices") });
  const { data: rules = [] } = useQuery<Rule[]>({ queryKey: ["rules"], queryFn: () => api.get("/iot/rules") });
  const { data: alerts = [] } = useQuery<Alert[]>({ queryKey: ["alerts"], queryFn: () => api.get("/iot/alerts") });

  const fail = (e: unknown) => setError(e instanceof ApiError ? e.message : "Request failed");
  const addDevice = useMutation({
    mutationFn: () => api.post<{ device_uid: string; device_api_key: string; mqtt_topic: string }>("/iot/devices", dev),
    onSuccess: (r) => { setNewKey({ uid: r.device_uid, key: r.device_api_key, topic: r.mqtt_topic }); setDevOpen(false); qc.invalidateQueries({ queryKey: ["devices"] }); },
    onError: fail,
  });
  const addRule = useMutation({
    mutationFn: () => api.post("/iot/rules", { ...rule, threshold: Number(rule.threshold) }),
    onSuccess: () => { setRuleOpen(false); qc.invalidateQueries({ queryKey: ["rules"] }); },
    onError: fail,
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-white">IoT &amp; Devices</h1>
          <p className="text-sm text-slate-400">Devices report via HTTP ingest or MQTT. Status reflects real telemetry only.</p>
        </div>
        <div className="flex gap-2">
          <Dialog open={ruleOpen} onOpenChange={setRuleOpen}>
            <DialogTrigger asChild><Button variant="outline">Add Alert Rule</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Alert Rule</DialogTitle></DialogHeader>
              <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); addRule.mutate(); }}>
                <Input placeholder="Rule name" value={rule.name} onChange={(e) => setRule({ ...rule, name: e.target.value })} required />
                <Select value={rule.device_type} onValueChange={(v) => setRule({ ...rule, device_type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
                <Input placeholder="Metric (e.g. temperature_c)" value={rule.metric} onChange={(e) => setRule({ ...rule, metric: e.target.value })} required />
                <div className="grid grid-cols-3 gap-2">
                  <Select value={rule.operator} onValueChange={(v) => setRule({ ...rule, operator: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{[">", "<", ">=", "<=", "=="].map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
                  </Select>
                  <Input type="number" step="any" value={rule.threshold} onChange={(e) => setRule({ ...rule, threshold: e.target.value })} required />
                  <Select value={rule.severity} onValueChange={(v) => setRule({ ...rule, severity: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{["info", "warning", "critical"].map((o) => <SelectItem key={o} value={o}>{o}</SelectItem>)}</SelectContent>
                  </Select>
                </div>
                <Button type="submit" className="w-full">Create Rule</Button>
              </form>
            </DialogContent>
          </Dialog>
          <Dialog open={devOpen} onOpenChange={setDevOpen}>
            <DialogTrigger asChild><Button><Plus className="mr-2 h-4 w-4" />Register Device</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>Register Device</DialogTitle></DialogHeader>
              <form className="mt-4 space-y-3" onSubmit={(e) => { e.preventDefault(); addDevice.mutate(); }}>
                <Input placeholder="Device UID" value={dev.device_uid} onChange={(e) => setDev({ ...dev, device_uid: e.target.value })} required minLength={2} />
                <Input placeholder="Name" value={dev.name} onChange={(e) => setDev({ ...dev, name: e.target.value })} required minLength={2} />
                <Select value={dev.device_type} onValueChange={(v) => setDev({ ...dev, device_type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>{TYPES.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
                <Button type="submit" className="w-full">Register</Button>
              </form>
            </DialogContent>
          </Dialog>
        </div>
      </div>

      {error && <div className="rounded-lg bg-red-600/10 p-3 text-sm text-red-400">{error}</div>}
      {newKey && (
        <div className="space-y-1 rounded-lg border border-amber-500/40 bg-amber-600/10 p-4 text-sm">
          <p className="font-medium text-amber-300">Device {newKey.uid} registered — copy the API key now, it will not be shown again.</p>
          <p className="flex items-center gap-2 break-all font-mono text-xs text-white">{newKey.key}
            <Button size="icon" variant="ghost" onClick={() => navigator.clipboard.writeText(newKey.key)}><Copy className="h-3 w-3" /></Button></p>
          <p className="text-xs text-slate-400">MQTT topic: {newKey.topic} · HTTP: POST /api/v1/iot/ingest with header X-Device-Key</p>
        </div>
      )}

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Cpu className="h-4 w-4 text-indigo-400" />Devices</CardTitle></CardHeader>
        <CardContent className="p-0">
          {devices.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">No devices registered.</p> : (
            <Table>
              <TableHeader><TableRow><TableHead>UID</TableHead><TableHead>Name</TableHead><TableHead>Type</TableHead><TableHead>Status</TableHead><TableHead>Last values</TableHead><TableHead>Last seen</TableHead></TableRow></TableHeader>
              <TableBody>
                {devices.map((d) => (
                  <TableRow key={d.id}>
                    <TableCell className="font-mono text-cyan-400">{d.device_uid}</TableCell>
                    <TableCell>{d.name}</TableCell>
                    <TableCell>{d.device_type}</TableCell>
                    <TableCell><Badge variant={d.status === "online" ? "success" : "outline"}>{d.status}</Badge></TableCell>
                    <TableCell className="text-xs text-slate-400">{d.last_values ? Object.entries(d.last_values).map(([k, v]) => `${k}=${v}`).join(", ") : "no telemetry"}</TableCell>
                    <TableCell className="text-xs text-slate-400">{d.last_seen_at ? formatDate(d.last_seen_at) : "never"}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-base">Alert Rules</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {rules.length === 0 ? <p className="text-sm text-slate-500">No rules.</p> : rules.map((r) => (
              <div key={r.id} className="flex items-center justify-between rounded-lg bg-slate-800/40 p-2 text-sm">
                <span>{r.name}</span>
                <span className="font-mono text-xs text-slate-400">{r.metric} {r.operator} {r.threshold}</span>
                <Badge variant={r.severity === "critical" ? "destructive" : r.severity === "warning" ? "warning" : "default"}>{r.severity}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-base">Recent Alerts</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {alerts.length === 0 ? <p className="text-sm text-slate-500">No alerts triggered.</p> : alerts.map((a) => (
              <div key={a.id} className="rounded-lg bg-red-600/10 p-2 text-xs text-red-300">{a.message}<span className="ml-2 text-slate-500">{formatDate(a.created_at)}</span></div>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
