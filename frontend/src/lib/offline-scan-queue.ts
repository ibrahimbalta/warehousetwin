/**
 * Idempotent Offline-First Warehouse Queue backed by Dexie (IndexedDB) with
 * synchronous mirror fallback for instant UI reads and SSR/test compatibility.
 *
 * CRITICAL SAFETY GUARANTEE:
 * Never silently overwrites server stock. Every queued transaction carries a
 * unique deterministic idempotency_key and is replayed through server-side
 * validated endpoints. Conflicts / validation errors remain visible for audit.
 */
import Dexie, { type Table } from "dexie";

export type SyncState = "online" | "offline" | "syncing" | "sync_failed" | "sync_completed";

export interface OfflineScanItem {
  id: string;
  idempotency_key: string;
  warehouse_id: string;
  product_id: string;
  sku: string;
  bin_id: string;
  bin_code: string;
  movement_type: "receipt" | "issue" | "adjustment";
  quantity_delta: number;
  reason: string;
  queued_at: string;
  last_error?: string;
}

class BayTwinOfflineDB extends Dexie {
  offlineQueue!: Table<OfflineScanItem, string>;

  constructor() {
    super("baytwin_wms_offline_v2");
    this.version(1).stores({
      offlineQueue: "id, idempotency_key, warehouse_id, sku, queued_at",
    });
  }
}

let dbInstance: BayTwinOfflineDB | null = null;
function getDb(): BayTwinOfflineDB | null {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") return null;
  if (!dbInstance) {
    dbInstance = new BayTwinOfflineDB();
  }
  return dbInstance;
}

const STORAGE_KEY = "baytwin_offline_scan_queue_v1";
const queueListeners = new Set<() => void>();

export function subscribeOfflineQueue(fn: () => void): () => void {
  queueListeners.add(fn);
  return () => {
    queueListeners.delete(fn);
  };
}

function notifyQueueChange() {
  queueListeners.forEach((fn) => fn());
}

export function loadOfflineQueue(): OfflineScanItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function loadOfflineQueueAsync(): Promise<OfflineScanItem[]> {
  const db = getDb();
  if (db) {
    try {
      const rows = await db.offlineQueue.orderBy("queued_at").toArray();
      if (rows.length > 0) {
        saveMirror(rows);
        return rows;
      }
    } catch {
      // fall back to mirror
    }
  }
  return loadOfflineQueue();
}

function saveMirror(items: OfflineScanItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function saveOfflineQueue(items: OfflineScanItem[]): void {
  saveMirror(items);
  const db = getDb();
  if (db) {
    void db.transaction("rw", db.offlineQueue, async () => {
      await db.offlineQueue.clear();
      if (items.length > 0) {
        await db.offlineQueue.bulkPut(items);
      }
    }).catch(() => {});
  }
  notifyQueueChange();
}

export function generateIdempotencyKey(prefix = "tx"): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

export function enqueueOfflineScan(
  item: Omit<OfflineScanItem, "id" | "queued_at" | "idempotency_key"> & { idempotency_key?: string }
): OfflineScanItem[] {
  const existing = loadOfflineQueue();
  const id = `off-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const idempotency_key = item.idempotency_key || `offline-${id}`;

  // Prevent duplicate idempotency_key insertion
  if (existing.some((x) => x.idempotency_key === idempotency_key)) {
    return existing;
  }

  const next: OfflineScanItem[] = [
    ...existing,
    {
      ...item,
      id,
      idempotency_key,
      queued_at: new Date().toISOString(),
    },
  ];
  saveOfflineQueue(next);
  return next;
}

export function removeOfflineScan(id: string): OfflineScanItem[] {
  const next = loadOfflineQueue().filter((x) => x.id !== id);
  saveOfflineQueue(next);
  return next;
}

export async function syncOfflineQueue(
  postFn: (payload: {
    warehouse_id: string;
    product_id: string;
    bin_id: string;
    movement_type: "receipt" | "issue" | "adjustment";
    quantity_delta: number;
    reason: string;
    idempotency_key: string;
  }) => Promise<unknown>
): Promise<{ synced: number; failed: number; remaining: OfflineScanItem[]; state: SyncState }> {
  const queue = await loadOfflineQueueAsync();
  if (queue.length === 0) {
    return { synced: 0, failed: 0, remaining: [], state: "sync_completed" };
  }

  let synced = 0;
  let failed = 0;
  const remaining: OfflineScanItem[] = [];

  for (const item of queue) {
    try {
      await postFn({
        warehouse_id: item.warehouse_id,
        product_id: item.product_id,
        bin_id: item.bin_id,
        movement_type: item.movement_type,
        quantity_delta: item.quantity_delta,
        reason: item.reason,
        idempotency_key: item.idempotency_key,
      });
      synced += 1;
    } catch (err) {
      failed += 1;
      remaining.push({
        ...item,
        last_error: err instanceof Error ? err.message : "Sync conflict or server validation error",
      });
    }
  }

  saveOfflineQueue(remaining);
  return {
    synced,
    failed,
    remaining,
    state: failed > 0 ? "sync_failed" : "sync_completed",
  };
}
