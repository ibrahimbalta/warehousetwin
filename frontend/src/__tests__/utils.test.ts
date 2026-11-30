import { describe, it, expect } from "vitest";
import { cn, formatNumber, formatCurrency, formatRelativeTime } from "@/lib/utils";

describe("utils", () => {
  it("merges tailwind classes cleanly", () => {
    expect(cn("p-2", "p-4", false && "hidden")).toBe("p-4");
  });

  it("formats numbers and currency", () => {
    expect(formatNumber(12345)).toBe("12,345");
    expect(formatCurrency(99.5, "USD")).toBe("$99.50");
  });

  it("formats relative times", () => {
    expect(formatRelativeTime(new Date())).toBe("just now");
    const fiveMinAgo = new Date(Date.now() - 5 * 60 * 1000);
    expect(formatRelativeTime(fiveMinAgo)).toBe("5m ago");
    const twoHrsAgo = new Date(Date.now() - 2 * 3600 * 1000);
    expect(formatRelativeTime(twoHrsAgo)).toBe("2h ago");
  });
});
