import { describe, it, expect, beforeEach } from "vitest";
import {
  enqueueOfflineScan,
  loadOfflineQueue,
  removeOfflineScan,
  syncOfflineQueue,
} from "@/lib/offline-scan-queue";

describe("Offline Barcode Scan Queue", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("enqueues scans with deterministic idempotency keys and persists them", () => {
    const q1 = enqueueOfflineScan({
      warehouse_id: "wh-1",
      product_id: "prod-1",
      sku: "SKU-100",
      bin_id: "bin-1",
      bin_code: "A01-S1-B1",
      movement_type: "receipt",
      quantity_delta: 25,
      reason: "Offline receiving",
    });
    expect(q1).toHaveLength(1);
    expect(q1[0].idempotency_key).toMatch(/^offline-off-/);
    expect(loadOfflineQueue()).toHaveLength(1);

    const afterRemove = removeOfflineScan(q1[0].id);
    expect(afterRemove).toHaveLength(0);
  });

  it("syncs succeeded items and retains failed items with error message", async () => {
    enqueueOfflineScan({
      warehouse_id: "wh-1",
      product_id: "prod-1",
      sku: "SKU-OK",
      bin_id: "bin-1",
      bin_code: "A01",
      movement_type: "receipt",
      quantity_delta: 10,
      reason: "ok",
      idempotency_key: "key-ok",
    });
    enqueueOfflineScan({
      warehouse_id: "wh-1",
      product_id: "prod-2",
      sku: "SKU-FAIL",
      bin_id: "bin-2",
      bin_code: "A02",
      movement_type: "issue",
      quantity_delta: -5,
      reason: "fail",
      idempotency_key: "key-fail",
    });

    const seenKeys: string[] = [];
    const res = await syncOfflineQueue(async (payload) => {
      seenKeys.push(payload.idempotency_key);
      if (payload.idempotency_key === "key-fail") {
        throw new Error("Insufficient stock");
      }
    });

    expect(seenKeys).toEqual(["key-ok", "key-fail"]);
    expect(res.synced).toBe(1);
    expect(res.failed).toBe(1);
    expect(res.remaining).toHaveLength(1);
    expect(res.remaining[0].sku).toBe("SKU-FAIL");
    expect(res.remaining[0].last_error).toBe("Insufficient stock");
    expect(loadOfflineQueue()).toHaveLength(1);
  });
});
