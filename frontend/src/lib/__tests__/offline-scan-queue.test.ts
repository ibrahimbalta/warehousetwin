import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  enqueueOfflineScan,
  loadOfflineQueue,
  removeOfflineScan,
  saveOfflineQueue,
  syncOfflineQueue,
} from "../offline-scan-queue";

describe("offline-scan-queue (idempotent offline WMS queue)", () => {
  beforeEach(() => {
    window.localStorage.clear();
    saveOfflineQueue([]);
  });

  it("enqueues offline transactions with unique idempotency keys and prevents duplicates", () => {
    const q1 = enqueueOfflineScan({
      warehouse_id: "wh-1",
      product_id: "prod-1",
      sku: "SKU-001",
      bin_id: "bin-1",
      bin_code: "A-01",
      movement_type: "receipt",
      quantity_delta: 25,
      reason: "Offline receiving",
      idempotency_key: "idem-fixed-1",
    });
    expect(q1).toHaveLength(1);
    expect(q1[0].idempotency_key).toBe("idem-fixed-1");

    // Duplicate idempotency key must not be added twice
    const q2 = enqueueOfflineScan({
      warehouse_id: "wh-1",
      product_id: "prod-1",
      sku: "SKU-001",
      bin_id: "bin-1",
      bin_code: "A-01",
      movement_type: "receipt",
      quantity_delta: 25,
      reason: "Offline receiving",
      idempotency_key: "idem-fixed-1",
    });
    expect(q2).toHaveLength(1);
  });

  it("replays queued items safely and retains conflict/failed items without silent overwrite", async () => {
    enqueueOfflineScan({
      warehouse_id: "wh-1",
      product_id: "p1",
      sku: "SKU-OK",
      bin_id: "b1",
      bin_code: "A-01",
      movement_type: "receipt",
      quantity_delta: 10,
      reason: "Good receipt",
      idempotency_key: "idem-ok",
    });
    enqueueOfflineScan({
      warehouse_id: "wh-1",
      product_id: "p2",
      sku: "SKU-CONFLICT",
      bin_id: "b2",
      bin_code: "A-02",
      movement_type: "issue",
      quantity_delta: -50,
      reason: "Negative stock conflict",
      idempotency_key: "idem-fail",
    });

    const mockPost = vi.fn(async (payload: { idempotency_key: string }) => {
      if (payload.idempotency_key === "idem-fail") {
        throw new Error("Insufficient stock on server");
      }
      return { ok: true };
    });

    const result = await syncOfflineQueue(mockPost);
    expect(result.synced).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.state).toBe("sync_failed");
    expect(result.remaining).toHaveLength(1);
    expect(result.remaining[0].sku).toBe("SKU-CONFLICT");
    expect(result.remaining[0].last_error).toContain("Insufficient stock");

    // Removing the failed item clears the queue
    const afterRemove = removeOfflineScan(result.remaining[0].id);
    expect(afterRemove).toHaveLength(0);
    expect(loadOfflineQueue()).toHaveLength(0);
  });
});
