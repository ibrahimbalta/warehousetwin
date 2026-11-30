"use client";
import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { MapPin } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { api } from "@/lib/api";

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
          <h1 className="text-2xl font-bold text-white">Storage Locations</h1>
          <p className="text-sm text-slate-400">Hierarchical Zone â†’ Aisle â†’ Rack â†’ Shelf â†’ Bin registry</p>
        </div>
        {warehouses.length > 0 && (
          <Select value={whId} onValueChange={setSelectedWh}>
            <SelectTrigger className="w-56">
              <SelectValue placeholder="Select warehouse" />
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
            <div className="p-8 text-center text-slate-400">Loading locations...</div>
          ) : bins.length === 0 ? (
            <div className="flex flex-col items-center gap-2 p-12 text-slate-500">
              <MapPin className="h-10 w-10 text-slate-600" />
              <p>No storage bins found for this warehouse.</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Bin Code</TableHead>
                  <TableHead>Max Capacity</TableHead>
                  <TableHead>Coordinates (X, Y, Z)</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {bins.slice(0, 100).map((b) => (
                  <TableRow key={b.id}>
                    <TableCell className="font-mono text-cyan-400">{b.code}</TableCell>
                    <TableCell>{b.max_capacity_units} (on hand: {b.on_hand})</TableCell>
                    <TableCell className="font-mono text-xs text-slate-400">
                      ({b.x?.toFixed(1) ?? 0}, {b.y?.toFixed(1) ?? 0}, {b.z?.toFixed(1) ?? 0})
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">Active</Badge>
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

