"use client";

import React, { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, Copy, Trash2, RotateCw, Undo2, Redo2, Download, CheckCircle2, AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { api, ApiError } from "@/lib/api";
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
  const qc = useQueryClient();
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [undoStack, setUndoStack] = useState<Snapshot[]>([]);
  const [redoStack, setRedoStack] = useState<Snapshot[]>([]);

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
      setMsg(`Created persisted object ${obj.code}`);
      onSelectObject(obj);
      refresh();
    },
    onError: (e) => {
      setMsg("");
      setErr(e instanceof ApiError ? e.message : "Failed to create object");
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
      setMsg(`Updated ${obj.code}`);
      onSelectObject(obj);
      refresh();
    },
    onError: (e) => {
      setMsg("");
      setErr(e instanceof ApiError ? e.message : "Update failed");
    },
  });

  const duplicateObj = useMutation({
    mutationFn: (id: string) => api.post<DigitalObjectItem>(`/digital-twin/${warehouseId}/objects/${id}/duplicate`),
    onSuccess: (obj) => {
      setErr("");
      setMsg(`Duplicated as ${obj.code}`);
      onSelectObject(obj);
      refresh();
    },
    onError: (e) => {
      setMsg("");
      setErr(e instanceof ApiError ? e.message : "Duplicate failed");
    },
  });

  const deleteObj = useMutation({
    mutationFn: (id: string) => api.del(`/digital-twin/${warehouseId}/objects/${id}`),
    onSuccess: () => {
      setErr("");
      setMsg("Object deleted");
      onSelectObject(null);
      refresh();
    },
    onError: (e) => {
      setMsg("");
      setErr(e instanceof ApiError ? e.message : "Delete failed");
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
      setMsg("Layout JSON exported.");
    } catch {
      setErr("Layout export failed.");
    }
  };

  const boxCls = lightMode ? "rounded-lg border border-zinc-200 bg-zinc-50 p-2.5" : "rounded-lg bg-slate-800/60 p-2.5";

  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-center justify-between gap-1">
        <div className="flex gap-1">
          <Button size="sm" variant="outline" className="h-7 px-2" disabled={undoStack.length === 0} onClick={handleUndo} title="Undo">
            <Undo2 className="h-3.5 w-3.5" />
          </Button>
          <Button size="sm" variant="outline" className="h-7 px-2" disabled={redoStack.length === 0} onClick={handleRedo} title="Redo">
            <Redo2 className="h-3.5 w-3.5" />
          </Button>
        </div>
        <Button size="sm" variant="outline" className="h-7 px-2 text-[11px]" onClick={handleExport}>
          <Download className="mr-1 h-3 w-3" />
          Export JSON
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
            <Badge variant="outline" className="text-[10px]">{selectedObject.object_type}</Badge>
          </div>
          <p className="font-mono text-[10px] opacity-70">
            Pos: ({selectedObject.x}m, {selectedObject.y}m) · Rot: {selectedObject.rotation_deg}° · Size: {selectedObject.length_m}×{selectedObject.width_m}×{selectedObject.height_m}m
          </p>
          <div className="grid grid-cols-2 gap-1.5">
            <Button
              size="sm"
              variant="outline"
              className="h-7 text-[11px]"
              onClick={() => updateObj.mutate({ id: selectedObject.id, body: { x: selectedObject.x + 1 }, recordUndo: true })}
            >
              Move +1m X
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
            <label className="mb-1 block text-[10px] font-semibold uppercase opacity-70">Operate Status</label>
            <Select
              value={selectedObject.status}
              onValueChange={(v) => updateObj.mutate({ id: selectedObject.id, body: { status: v }, recordUndo: true })}
            >
              <SelectTrigger className="h-7 text-[11px]"><SelectValue /></SelectTrigger>
              <SelectContent>
                {STATUSES.map((st) => <SelectItem key={st} value={st}>{st}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div className="flex gap-1.5 pt-1">
            <Button size="sm" variant="outline" className="h-7 flex-1 text-[11px]" onClick={() => duplicateObj.mutate(selectedObject.id)}>
              <Copy className="mr-1 h-3 w-3" />Duplicate
            </Button>
            <Button
              size="sm"
              variant="destructive"
              className="h-7 px-2.5 text-[11px]"
              onClick={() => {
                if (window.confirm(`Delete digital object ${selectedObject.code}?`)) {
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
        <p className="font-semibold">Add Persistent Digital Object</p>
        <div className="grid grid-cols-2 gap-1.5">
          <Input className="h-7 text-xs" placeholder="Code" value={createForm.code} onChange={(e) => setCreateForm({ ...createForm, code: e.target.value })} required />
          <Select value={createForm.object_type} onValueChange={(v) => setCreateForm({ ...createForm, object_type: v })}>
            <SelectTrigger className="h-7 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>{OBJECT_TYPES.map((ot) => <SelectItem key={ot} value={ot}>{ot}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <Input className="h-7 text-xs" placeholder="Asset name" value={createForm.name} onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })} required />
        <div className="grid grid-cols-2 gap-1.5">
          <Input className="h-7 text-xs" type="number" step="0.5" placeholder="X (m)" value={createForm.x} onChange={(e) => setCreateForm({ ...createForm, x: e.target.value })} />
          <Input className="h-7 text-xs" type="number" step="0.5" placeholder="Y (m)" value={createForm.y} onChange={(e) => setCreateForm({ ...createForm, y: e.target.value })} />
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <Input className="h-7 text-xs" type="number" step="0.5" placeholder="L (m)" value={createForm.length_m} onChange={(e) => setCreateForm({ ...createForm, length_m: e.target.value })} />
          <Input className="h-7 text-xs" type="number" step="0.5" placeholder="W (m)" value={createForm.width_m} onChange={(e) => setCreateForm({ ...createForm, width_m: e.target.value })} />
          <Input className="h-7 text-xs" type="number" step="0.5" placeholder="H (m)" value={createForm.height_m} onChange={(e) => setCreateForm({ ...createForm, height_m: e.target.value })} />
        </div>
        <Button size="sm" type="submit" className="h-7 w-full text-xs" disabled={createObj.isPending}>
          <Plus className="mr-1 h-3.5 w-3.5" />
          {createObj.isPending ? "Saving..." : "Add Object to Facility"}
        </Button>
      </form>
    </div>
  );
}
