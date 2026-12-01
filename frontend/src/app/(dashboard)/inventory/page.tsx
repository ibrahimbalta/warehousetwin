"use client";
import React, { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Package, Upload, ArrowRightLeft } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";
import { formatDate, formatNumber } from "@/lib/utils";

interface BalanceItem {
  id: string;
  sku: string;
  product_name: string;
  warehouse_code: string;
  bin_code: string;
  quantity_on_hand: number;
  quantity_reserved: number;
  quantity_available: number;
}

interface MovementItem {
  id: string;
  sku: string;
  movement_type: string;
  quantity_delta: number;
  balance_after: number;
  reason?: string;
  created_at: string;
}

export default function InventoryPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (t: string, e: string) => (isTr ? t : e);
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [importResult, setImportResult] = useState<{ success_count: number; failed_count: number; duplicate_count: number } | null>(null);

  const movementTypeLabel = (t: string) => {
    if (!isTr) return t;
    const map: Record<string, string> = {
      receipt: "Mal Kabul",
      receive: "Mal Kabul",
      issue: "Çıkış",
      adjustment: "Düzeltme",
      transfer: "Transfer",
      return: "İade",
      pick: "Toplama",
      putaway: "Yerleştirme",
    };
    return map[t] ?? t;
  };

  const { data: balances = [], isLoading: balLoading } = useQuery<BalanceItem[]>({
    queryKey: ["inventory-balances"],
    queryFn: () => api.get("/inventory/balances"),
  });

  const { data: movements = [], isLoading: movLoading } = useQuery<MovementItem[]>({
    queryKey: ["inventory-movements"],
    queryFn: () => api.get("/inventory/movements"),
  });

  const importMutation = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error(tr("Dosya seçilmedi", "No file selected"));
      const fd = new FormData();
      fd.append("entity", "products");
      fd.append("file", file);
      return api.upload<{ success_count: number; failed_count: number; duplicate_count: number }>("/inventory/import", fd);
    },
    onSuccess: (res) => {
      setImportResult(res);
      qc.invalidateQueries({ queryKey: ["inventory-balances"] });
      qc.invalidateQueries({ queryKey: ["products"] });
    },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{tr("Envanter", "Inventory")}</h1>
        <p className="text-sm text-slate-500">
          {tr(
            "Gerçek zamanlı bakiyeler, değişmez hareket defteri ve toplu içe aktarma",
            "Real-time balances, immutable movement ledger, and bulk import"
          )}
        </p>
      </div>

      <Tabs defaultValue="balances">
        <TabsList>
          <TabsTrigger value="balances">
            <Package className="mr-2 h-4 w-4" />
            {tr("Bakiyeler", "Balances")}
          </TabsTrigger>
          <TabsTrigger value="movements">
            <ArrowRightLeft className="mr-2 h-4 w-4" />
            {tr("Hareket Defteri", "Movement Ledger")}
          </TabsTrigger>
          <TabsTrigger value="import">
            <Upload className="mr-2 h-4 w-4" />
            {tr("CSV / Excel İçe Aktarma", "CSV / Excel Import")}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="balances">
          <Card>
            <CardContent className="p-0">
              {balLoading ? (
                <div className="p-8 text-center text-slate-500">{tr("Bakiyeler yükleniyor...", "Loading balances...")}</div>
              ) : balances.length === 0 ? (
                <div className="p-12 text-center text-slate-500">
                  {tr("Henüz envanter bakiyesi kaydedilmedi.", "No inventory balances recorded yet.")}
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>SKU</TableHead>
                      <TableHead>{tr("Ürün", "Product")}</TableHead>
                      <TableHead>{tr("Depo", "Warehouse")}</TableHead>
                      <TableHead>{tr("Raf", "Bin")}</TableHead>
                      <TableHead>{tr("Mevcut", "On Hand")}</TableHead>
                      <TableHead>{tr("Rezerve", "Reserved")}</TableHead>
                      <TableHead>{tr("Kullanılabilir", "Available")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {balances.map((b) => (
                      <TableRow key={b.id}>
                        <TableCell className="font-mono text-blue-700">{b.sku}</TableCell>
                        <TableCell className="font-medium text-slate-900">{b.product_name}</TableCell>
                        <TableCell>{b.warehouse_code}</TableCell>
                        <TableCell className="font-mono">{b.bin_code}</TableCell>
                        <TableCell>{formatNumber(b.quantity_on_hand)}</TableCell>
                        <TableCell>{formatNumber(b.quantity_reserved)}</TableCell>
                        <TableCell>
                          <Badge variant={b.quantity_available > 0 ? "success" : "destructive"}>
                            {formatNumber(b.quantity_available)}
                          </Badge>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="movements">
          <Card>
            <CardContent className="p-0">
              {movLoading ? (
                <div className="p-8 text-center text-slate-500">{tr("Hareket defteri yükleniyor...", "Loading ledger...")}</div>
              ) : movements.length === 0 ? (
                <div className="p-12 text-center text-slate-500">
                  {tr("Henüz envanter hareketi yok.", "No inventory movements yet.")}
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>{tr("Tür", "Type")}</TableHead>
                      <TableHead>SKU</TableHead>
                      <TableHead>{tr("Değişim", "Delta")}</TableHead>
                      <TableHead>{tr("Sonraki Bakiye", "Balance After")}</TableHead>
                      <TableHead>{tr("Neden", "Reason")}</TableHead>
                      <TableHead>{tr("Zaman Damgası", "Timestamp")}</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {movements.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell>
                          <Badge variant={m.movement_type === "receipt" || m.movement_type === "receive" ? "success" : m.movement_type === "issue" ? "destructive" : "default"}>
                            {movementTypeLabel(m.movement_type)}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-blue-700">{m.sku}</TableCell>
                        <TableCell className={m.quantity_delta >= 0 ? "font-medium text-emerald-600" : "font-medium text-red-600"}>
                          {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                        </TableCell>
                        <TableCell>{formatNumber(m.balance_after)}</TableCell>
                        <TableCell className="text-slate-500">{m.reason || "—"}</TableCell>
                        <TableCell className="text-xs text-slate-500">{formatDate(m.created_at)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="import">
          <Card>
            <CardHeader>
              <CardTitle>{tr("Ürün İçe Aktar (CSV / XLSX)", "Import Products (CSV / XLSX)")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Input type="file" accept=".csv,.xlsx" onChange={(e) => setFile(e.target.files?.[0] || null)} />
              <Button onClick={() => importMutation.mutate()} disabled={!file || importMutation.isPending}>
                {importMutation.isPending ? tr("İçe aktarılıyor...", "Importing...") : tr("İçe Aktarmayı Başlat", "Run Import")}
              </Button>
              {importResult && (
                <div className="flex gap-4 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
                  <span className="font-medium text-emerald-700">
                    {tr("Başarılı", "Success")}: {importResult.success_count}
                  </span>
                  <span className="font-medium text-amber-700">
                    {tr("Yinelenen", "Duplicates")}: {importResult.duplicate_count}
                  </span>
                  <span className="font-medium text-red-700">
                    {tr("Başarısız", "Failed")}: {importResult.failed_count}
                  </span>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

