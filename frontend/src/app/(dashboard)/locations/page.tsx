"use client";
import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";

interface WarehouseItem {
  id: string;
  name: string;
}

interface BinItem {
  id: string;
  code: string;
  max_capacity_units: number;
  on_hand: number;
  x?: number;
  y?: number;
  z?: number;
}

export default function LocationsPage() {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (t: string, e: string) => (isTr ? t : e);
  const [selectedWh, setSelectedWh] = useState<string>("");

  const { data: warehouses = [] } = useQuery<WarehouseItem[]>({
    queryKey: ["warehouses"],
    queryFn: () => api.get("/warehouses"),
  });

  const whId = selectedWh || warehouses[0]?.id || "";

  const { data: bins = [], isLoading } = useQuery<BinItem[]>({
    queryKey: ["warehouse-bins", whId],
    queryFn: () => api.get(`/warehouses/${whId}/bins`),
    enabled: !!whId,
  });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{tr("Depolama Lokasyonları", "Storage Locations")}</h1>
          <p className="text-sm text-slate-500">
            {tr("Hiyerarşik Bölge → Koridor → Raf Bloğu → Kat → Göz kaydı", "Hierarchical Zone → Aisle → Rack → Shelf → Bin registry")}
          </p>
        </div>
        {warehouses.length > 0 && (
          <Select value={whId} onValueChange={setSelectedWh}>
            <SelectTrigger className="w-56">
              <SelectValue placeholder={tr("Depo seçin", "Select warehouse")} />
            </SelectTrigger>
            <SelectContent>
              {warehouses.map((w) => (
                <SelectItem key={w.id} value={w.id}>
                  {w.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-8 text-center text-slate-500">{tr("Lokasyonlar yükleniyor...", "Loading locations...")}</div>
          ) : bins.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-12 text-slate-500">
              <MapPin className="h-10 w-10 text-slate-400" />
              <p>{tr("Bu depo için depolama rafı bulunamadı.", "No storage bins found for this warehouse.")}</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{tr("Raf Kodu", "Bin Code")}</TableHead>
                  <TableHead>{tr("Maks. Kapasite", "Max Capacity")}</TableHead>
                  <TableHead>{tr("Koordinatlar (X, Y, Z)", "Coordinates (X, Y, Z)")}</TableHead>
                  <TableHead>{tr("Durum", "Status")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bins.slice(0, 100).map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="font-mono text-blue-700">{b.code}</TableCell>
                    <TableCell>
                      {b.max_capacity_units} ({tr("mevcut", "on hand")}: {b.on_hand})
                    </TableCell>
                    <TableCell className="font-mono text-xs text-slate-500">
                      ({b.x?.toFixed(1) ?? 0}, {b.y?.toFixed(1) ?? 0}, {b.z?.toFixed(1) ?? 0})
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{tr("Aktif", "Active")}</Badge>
                    </TableCell>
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

