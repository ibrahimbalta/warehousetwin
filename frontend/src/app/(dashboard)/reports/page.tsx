"use client";
import React from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, FileSpreadsheet } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { downloadExport } from "@/lib/download";
import { formatDate } from "@/lib/utils";

interface Log { id: string; action: string; entity_type?: string | null; ip_address?: string | null; created_at: string }

export default function ReportsPage() {
  const { data: logs = [] } = useQuery<Log[]>({ queryKey: ["audit"], queryFn: () => api.get("/audit-logs") });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Reports</h1>
        <p className="text-sm text-slate-400">Export operational reports and review the audit trail</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><FileSpreadsheet className="h-4 w-4 text-emerald-400" />Inventory Report (CSV)</CardTitle></CardHeader>
          <CardContent className="space-y-3"><p className="text-sm text-slate-400">Every balance by warehouse, bin and SKU with UTC generation timestamp.</p><Button onClick={() => downloadExport("csv")}>Download CSV</Button></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="flex items-center gap-2 text-base"><FileText className="h-4 w-4 text-red-400" />Operations Report (PDF)</CardTitle></CardHeader>
          <CardContent className="space-y-3"><p className="text-sm text-slate-400">Executive KPI summary for the last 30 days.</p><Button onClick={() => downloadExport("pdf")}>Download PDF</Button></CardContent>
        </Card>
      </div>
      <Card>
        <CardHeader><CardTitle className="text-base">Audit Log</CardTitle></CardHeader>
        <CardContent className="p-0">
          {logs.length === 0 ? <p className="p-8 text-center text-sm text-slate-500">No audit entries.</p> : (
            <Table>
              <TableHeader><TableRow><TableHead>Time</TableHead><TableHead>Action</TableHead><TableHead>Entity</TableHead><TableHead>IP</TableHead></TableRow></TableHeader>
              <TableBody>
                {logs.map((l) => (
                  <TableRow key={l.id}>
                    <TableCell className="text-xs text-slate-400">{formatDate(l.created_at)}</TableCell>
                    <TableCell className="font-mono text-cyan-400">{l.action}</TableCell>
                    <TableCell>{l.entity_type ?? "—"}</TableCell>
                    <TableCell className="text-xs text-slate-400">{l.ip_address ?? "—"}</TableCell>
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
