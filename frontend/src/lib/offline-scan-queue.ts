/**
 * Idempotent Offline Barcode Scan Queue for Mobile/Handheld Warehouse Operations.
 * Stores pending stock adjustments in localStorage when offline and replays them
 * safely with deterministic idempotency keys once connectivity returns.
 */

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

const STORAGE_KEY = "baytwin_offline_scan_queue_v1";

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

export function saveOfflineQueue(items: OfflineScanItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore quota errors
  }
}

export function enqueueOfflineScan(
  item: Omit<OfflineScanItem, "id" | "queued_at" | "idempotency_key"> & { idempotency_key?: string }
): OfflineScanItem[] {
  const existing = loadOfflineQueue();
  const id = `off-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const next: OfflineScanItem[] = [
    ...existing,
    {
      ...item,
      id,
      idempotency_key: item.idempotency_key || `offline-${id}`,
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
): Promise<{ synced: number; failed: number; remaining: OfflineScanItem[] }> {
  const queue = loadOfflineQueue();
  if (queue.length === 0) return { synced: 0, failed: 0, remaining: [] };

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
        last_error: err instanceof Error ? err.message : "Sync error",
      });
    }
  }

  saveOfflineQueue(remaining);
  return { synced, failed, remaining };
}
