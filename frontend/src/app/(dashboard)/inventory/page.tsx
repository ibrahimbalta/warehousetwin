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
  const qc = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [importResult, setImportResult] = useState<{ success_count: number; failed_count: number; duplicate_count: number } | null>(null);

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
      if (!file) throw new Error("No file selected");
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
        <h1 className="text-2xl font-bold text-white">Inventory</h1>
        <p className="text-sm text-slate-400">Real-time balances, immutable movement ledger, and bulk import</p>
      </div>

      <Tabs defaultValue="balances">
        <TabsList>
          <TabsTrigger value="balances">
            <Package className="mr-2 h-4 w-4" />
            Balances
          </TabsTrigger>
          <TabsTrigger value="movements">
            <ArrowRightLeft className="mr-2 h-4 w-4" />
            Movement Ledger
          </TabsTrigger>
          <TabsTrigger value="import">
            <Upload className="mr-2 h-4 w-4" />
            CSV / Excel Import
          </TabsTrigger>
        </TabsList>

        <TabsContent value="balances">
          <Card>
            <CardContent className="p-0">
              {balLoading ? (
                <div className="p-8 text-center text-slate-400">Loading balances...</div>
              ) : balances.length === 0 ? (
                <div className="p-12 text-center text-slate-500">No inventory balances recorded yet.</div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>SKU</TableHead>
                      <TableHead>Product</TableHead>
                      <TableHead>Warehouse</TableHead>
                      <TableHead>Bin</TableHead>
                      <TableHead>On Hand</TableHead>
                      <TableHead>Reserved</TableHead>
                      <TableHead>Available</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {balances.map((b) => (
                      <TableRow key={b.id}>
                        <TableCell className="font-mono text-cyan-400">{b.sku}</TableCell>
                        <TableCell className="text-white">{b.product_name}</TableCell>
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
                <div className="p-8 text-center text-slate-400">Loading ledger...</div>
              ) : movements.length === 0 ? (
                <div className="p-12 text-center text-slate-500">No inventory movements yet.</div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Type</TableHead>
                      <TableHead>SKU</TableHead>
                      <TableHead>Delta</TableHead>
                      <TableHead>Balance After</TableHead>
                      <TableHead>Reason</TableHead>
                      <TableHead>Timestamp</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {movements.map((m) => (
                      <TableRow key={m.id}>
                        <TableCell>
                          <Badge variant={m.movement_type === "receipt" ? "success" : m.movement_type === "issue" ? "destructive" : "default"}>
                            {m.movement_type}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono text-cyan-400">{m.sku}</TableCell>
                        <TableCell className={m.quantity_delta >= 0 ? "text-emerald-400" : "text-red-400"}>
                          {m.quantity_delta >= 0 ? `+${m.quantity_delta}` : m.quantity_delta}
                        </TableCell>
                        <TableCell>{formatNumber(m.balance_after)}</TableCell>
                        <TableCell className="text-slate-400">{m.reason || "â€”"}</TableCell>
                        <TableCell className="text-xs text-slate-400">{formatDate(m.created_at)}</TableCell>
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
              <CardTitle>Import Products (CSV / XLSX)</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <Input type="file" accept=".csv,.xlsx" onChange={(e) => setFile(e.target.files?.[0] || null)} />
              <Button onClick={() => importMutation.mutate()} disabled={!file || importMutation.isPending}>
                {importMutation.isPending ? "Importing..." : "Run Import"}
              </Button>
              {importResult && (
                <div className="flex gap-4 rounded-lg bg-slate-900 p-4 text-sm">
                  <span className="text-emerald-400">Success: {importResult.success_count}</span>
                  <span className="text-amber-400">Duplicates: {importResult.duplicate_count}</span>
                  <span className="text-red-400">Failed: {importResult.failed_count}</span>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

