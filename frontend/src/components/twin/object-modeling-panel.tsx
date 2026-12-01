"use client";

import React, { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Copy, Trash2, RotateCw, Undo2, Redo2, Download, CheckCircle2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, ApiError } from "@/lib/api";
import { useLocaleStore } from "@/lib/i18n";
import type { DigitalObjectItem } from "./warehouse-scene";

const OBJECT_TYPES = [
  "machine",
  "workstation",
  "service_bay",
  "lift",
  "cold_room",
  "conveyor",
  "rack",
  "shelf",
  "sensor",
  "dock",
  "agv",
  "custom",
];

const STATUSES = ["operational", "idle", "warning", "maintenance", "offline"];

interface Props {
  warehouseId: string;
  sectorId: string;
  selectedObject: DigitalObjectItem | null;
  onSelectObject: (obj: DigitalObjectItem | null) => void;
  lightMode: boolean;
}

interface Snapshot {
  id: string;
  x: number;
  y: number;
  rotation_deg: number;
  status: string;
}

export function ObjectModelingPanel({ warehouseId, sectorId, selectedObject, onSelectObject, lightMode }: Props) {
  const isTr = useLocaleStore((s) => s.locale) === "tr";
  const tr = (trText: string, enText: string) => (isTr ? trText : enText);
  const qc = useQueryClient();
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [undoStack, setUndoStack] = useState<Snapshot[]>([]);
  const [redoStack, setRedoStack] = useState<Snapshot[]>([]);

  const objectTypeLabel = (ot: string) => {
    if (!isTr) return ot;
    const map: Record<string, string> = {
      machine: "makine",
      workstation: "iş istasyonu",
      service_bay: "servis alanı",
      lift: "asansör / kaldırma",
      cold_room: "soğuk oda",
      conveyor: "konveyör",
      rack: "raf",
      shelf: "raf ünitesi",
      sensor: "sensör",
      dock: "yükleme rampası",
      agv: "AGV",
      custom: "özel",
    };
    return map[ot] ?? ot;
  };

  const statusLabel = (st: string) => {
    if (!isTr) return st;
    const map: Record<string, string> = {
      operational: "çalışıyor",
      idle: "boşta",
      warning: "uyarı",
      maintenance: "bakımda",
      offline: "çevrimdışı",
    };
    return map[st] ?? st;
  };

  const [createForm, setCreateForm] = useState({
    code: "CNC-01",
    name: "CNC Milling Cell #1",
    object_type: "machine",
    x: "8",
    y: "8",
    length_m: "3.5",
    width_m: "2.5",
    height_m: "2.4",
    rotation_deg: "0",
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["digital-twin", warehouseId] });
  };

  const createObj = useMutation({
    mutationFn: () =>
      api.post<DigitalObjectItem>(`/digital-twin/${warehouseId}/objects`, {
        code: createForm.code.trim().toUpperCase(),
        name: createForm.name.trim(),
        object_type: createForm.object_type,
        sector_id: sectorId,
        x: Number(createForm.x),
        y: Number(createForm.y),
        length_m: Number(createForm.length_m),
        width_m: Number(createForm.width_m),
        height_m: Number(createForm.height_m),
        rotation_deg: Number(createForm.rotation_deg),
      }),
    onSuccess: (obj) => {
      setErr("");
      setMsg(tr(`Kalıcı nesne oluşturuldu: ${obj.code}`, `Created persisted object ${obj.code}`));
      onSelectObject(obj);
      refresh();
    },
    onError: (e) => {
      setMsg("");
      setErr(e instanceof ApiError ? e.message : tr("Nesne oluşturulamadı", "Failed to create object"));
    },
  });

  const updateObj = useMutation({
    mutationFn: ({ id, body, recordUndo }: { id: string; body: Record<string, unknown>; recordUndo?: boolean }) => {
      if (recordUndo && selectedObject && selectedObject.id === id) {
        setUndoStack((prev) => [
          ...prev.slice(-14),
          {
            id: selectedObject.id,
            x: selectedObject.x,
            y: selectedObject.y,
            rotation_deg: selectedObject.rotation_deg,
            status: selectedObject.status,
          },
        ]);
        setRedoStack([]);
      }
      return api.patch<DigitalObjectItem>(`/digital-twin/${warehouseId}/objects/${id}`, body);
    },
    onSuccess: (obj) => {
      setErr("");
      setMsg(tr(`${obj.code} güncellendi`, `Updated ${obj.code}`));
      onSelectObject(obj);
      refresh();
    },
    onError: (e) => {
      setMsg("");
      setErr(e instanceof ApiError ? e.message : tr("Güncelleme başarısız oldu", "Update failed"));
    },
  });

  const duplicateObj = useMutation({
    mutationFn: (id: string) => api.post<DigitalObjectItem>(`/digital-twin/${warehouseId}/objects/${id}/duplicate`),
    onSuccess: (obj) => {
      setErr("");
      setMsg(tr(`${obj.code} olarak çoğaltıldı`, `Duplicated as ${obj.code}`));
      onSelectObject(obj);
      refresh();
    },
    onError: (e) => {
      setMsg("");
      setErr(e instanceof ApiError ? e.message : tr("Çoğaltma başarısız oldu", "Duplicate failed"));
    },
  });

  const deleteObj = useMutation({
    mutationFn: (id: string) => api.del(`/digital-twin/${warehouseId}/objects/${id}`),
    onSuccess: () => {
      setErr("");
      setMsg(tr("Nesne silindi", "Object deleted"));
      onSelectObject(null);
      refresh();
    },
    onError: (e) => {
      setMsg("");
      setErr(e instanceof ApiError ? e.message : tr("Silme başarısız oldu", "Delete failed"));
    },
  });

  const handleUndo = () => {
    const last = undoStack[undoStack.length - 1];
    if (!last || !selectedObject) return;
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [
      ...prev,
      {
        id: selectedObject.id,
        x: selectedObject.x,
        y: selectedObject.y,
        rotation_deg: selectedObject.rotation_deg,
        status: selectedObject.status,
      },
    ]);
    updateObj.mutate({
      id: last.id,
      body: { x: last.x, y: last.y, rotation_deg: last.rotation_deg, status: last.status },
      recordUndo: false,
    });
  };

  const handleRedo = () => {
    const next = redoStack[redoStack.length - 1];
    if (!next || !selectedObject) return;
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [
      ...prev,
      {
        id: selectedObject.id,
        x: selectedObject.x,
        y: selectedObject.y,
        rotation_deg: selectedObject.rotation_deg,
        status: selectedObject.status,
      },
    ]);
    updateObj.mutate({
      id: next.id,
      body: { x: next.x, y: next.y, rotation_deg: next.rotation_deg, status: next.status },
      recordUndo: false,
    });
  };

  const handleExport = async () => {
    try {
      const data = await api.get<Record<string, unknown>>(`/digital-twin/${warehouseId}/layout-export`);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `baytwin-layout-${warehouseId.slice(0, 8)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setMsg(tr("Yerleşim JSON dışa aktarıldı.", "Layout JSON exported."));
    } catch {
      setErr(tr("Yerleşim dışa aktarılamadı.", "Layout export failed."));
    }
  };

  const boxCls = lightMode ? "rounded-lg border border-zinc-200 bg-zinc-50 p-2.5" : "rounded-lg bg-slate-800/60 p-2.5";

  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-center justify-between gap-1">
        <div className="flex gap-1">
          <Button size="sm" variant="outline" className="h-7 px-2" disabled={undoStack.length === 0} onClick={handleUndo} title={tr("Geri Al", "Undo")}>
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 px-2" disabled={redoStack.length === 0} onClick={handleRedo} title={tr("Yinele", "Redo")}>
            <Redo2 className="h-3.5 w-3.5" />
          </Button>
        </div>
        <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={handleExport}>
          <Download className="mr-1 h-3 w-3" />
          {tr("JSON Dışa Aktar", "Export JSON")}
        </Button>
      </div>

      {err && (
        <div className="flex items-center gap-1.5 rounded bg-red-500/10 p-2 text-[11px] text-red-600">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          {err}
        </div>
      )}
      {msg && (
        <div className="flex items-center gap-1.5 rounded bg-emerald-500/10 p-2 text-[11px] text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          {msg}
        </div>
      )}

      {/* Selected Digital Object Inspector + Inline Operate Actions */}
      {selectedObject && (
        <div className={`space-y-2 ${boxCls}`}>
          <div className="flex items-center justify-between">
            <div>
              <p className="font-mono font-semibold">{selectedObject.code}</p>
              <p className="text-[11px] opacity-75">{selectedObject.name}</p>
            </div>
            <Badge variant="outline" className="text-[10px]">{objectTypeLabel(selectedObject.object_type)}</Badge>
          </div>
          <p className="font-mono text-[10px] opacity-70">
            {tr("Konum:", "Pos:")} ({selectedObject.x}m, {selectedObject.y}m) · {tr("Dönüş:", "Rot:")} {selectedObject.rotation_deg}° · {tr("Boyut:", "Size:")} {selectedObject.length_m}×{selectedObject.width_m}×{selectedObject.height_m}m
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[11px]"
              onClick={() => updateObj.mutate({ id: selectedObject.id, body: { x: selectedObject.x + 1 }, recordUndo: true })}
            >
              {tr("+1m X Taşı", "Move +1m X")}
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[11px]"
              onClick={() =>
                updateObj.mutate({
                  id: selectedObject.id,
                  body: { rotation_deg: (selectedObject.rotation_deg + 90) % 360 },
                  recordUndo: true,
                })
              }
            >
              <RotateCw className="mr-1 h-3 w-3" />+90°
            </Button>
          </div>

          <div>
            <label className="mb-1 block text-[10px] font-semibold uppercase opacity-70">{tr("Çalışma Durumu", "Operate Status")}</label>
            <Select
              value={selectedObject.status}
              onValueChange={(v) => updateObj.mutate({ id: selectedObject.id, body: { status: v }, recordUndo: true })}
            >
              <SelectTrigger className="h-7 text-[11px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                {STATUSES.map((st) => <SelectItem key={st} value={st}>{statusLabel(st)}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="flex gap-1.5 pt-1">
            <Button size="sm" variant="outline" className="h-7 flex-1 text-[11px]" onClick={() => duplicateObj.mutate(selectedObject.id)}>
              <Copy className="mr-1 h-3 w-3" />{tr("Çoğalt", "Duplicate")}
            </Button>
            <Button
              size="sm"
              variant="destructive"
              className="h-7 px-2.5 text-[11px]"
              onClick={() => {
                if (window.confirm(tr(`${selectedObject.code} dijital nesnesi silinsin mi?`, `Delete digital object ${selectedObject.code}?`))) {
                  deleteObj.mutate(selectedObject.id);
                }
              }}
            >
              <Trash2 className="h-3 w-3" />
            </Button>
          </div>
        </div>
      )}

      {/* Add New Persistent Digital Object */}
      <form
        className={`space-y-2 ${boxCls}`}
        onSubmit={(e) => {
          e.preventDefault();
          createObj.mutate();
        }}
      >
        <p className="font-semibold">{tr("Kalıcı Dijital Nesne Ekle", "Add Persistent Digital Object")}</p>
        <div className="grid grid-cols-2 gap-1.5">
          <Input className="h-7 text-xs" placeholder={tr("Kod", "Code")} value={createForm.code} onChange={(e) => setCreateForm({ ...createForm, code: e.target.value })} required />
          <Select value={createForm.object_type} onValueChange={(v) => setCreateForm({ ...createForm, object_type: v })}>
            <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>{OBJECT_TYPES.map((ot) => <SelectItem key={ot} value={ot}>{objectTypeLabel(ot)}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <Input className="h-7 text-xs" placeholder={tr("Varlık adı", "Asset name")} value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} required />
        <div className="grid grid-cols-2 gap-1.5">
          <Input className="h-7 text-xs" type="number" step="0.5" placeholder="X (m)" value={createForm.x} onChange={(e) => setCreateForm({ ...createForm, x: e.target.value })} />
          <Input className="h-7 text-xs" type="number" step="0.5" placeholder="Y (m)" value={createForm.y} onChange={(e) => setCreateForm({ ...createForm, y: e.target.value })} />
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <Input className="h-7 text-xs" type="number" step="0.5" placeholder={tr("U (m)", "L (m)")} value={createForm.length_m} onChange={(e) => setCreateForm({ ...createForm, length_m: e.target.value })} />
          <Input className="h-7 text-xs" type="number" step="0.5" placeholder={tr("G (m)", "W (m)")} value={createForm.width_m} onChange={(e) => setCreateForm({ ...createForm, width_m: e.target.value })} />
          <Input className="h-7 text-xs" type="number" step="0.5" placeholder={tr("Y (m)", "H (m)")} value={createForm.height_m} onChange={(e) => setCreateForm({ ...createForm, height_m: e.target.value })} />
        </div>
        <Button size="sm" type="submit" className="h-7 w-full text-xs" disabled={createObj.isPending}>
          <Plus className="mr-1 h-3.5 w-3.5" />
          {createObj.isPending ? tr("Kaydediliyor...", "Saving...") : tr("Tesise Nesne Ekle", "Add Object to Facility")}
        </Button>
      </form>
    </div>
  );
}
