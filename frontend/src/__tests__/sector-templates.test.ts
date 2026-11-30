import { describe, it, expect } from "vitest";
import { SECTOR_LIST, SECTOR_TEMPLATES } from "@/lib/sector-templates";

describe("Universal Sector Template System", () => {
  it("registers all 8 required enterprise sectors", () => {
    expect(SECTOR_LIST).toHaveLength(8);
    expect(Object.keys(SECTOR_TEMPLATES)).toEqual([
      "warehousing",
      "manufacturing",
      "ecommerce",
      "retail",
      "automotive",
      "cold_storage",
      "wholesale",
      "construction",
    ]);
  });

  it("ensures every sector template defines 7 workflow stages, floors, sensors, and AI prompts", () => {
    for (const tpl of SECTOR_LIST) {
      expect(tpl.workflows).toHaveLength(7);
      expect(tpl.floors.length).toBeGreaterThanOrEqual(2);
      expect(tpl.sensorTypes.length).toBeGreaterThan(0);
      expect(tpl.aiPrompts.length).toBeGreaterThan(0);
    }
  });
});
