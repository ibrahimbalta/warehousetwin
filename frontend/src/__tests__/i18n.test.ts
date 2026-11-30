import { describe, it, expect } from "vitest";
import { useLocaleStore, LOCALE_LABELS } from "@/lib/i18n";

describe("i18n locale store", () => {
  it("supports all 5 target locales", () => {
    expect(Object.keys(LOCALE_LABELS)).toEqual(["en", "tr", "de", "es", "fr"]);
  });

  it("switches locale and persists to localStorage", () => {
    useLocaleStore.getState().setLocale("tr");
    expect(useLocaleStore.getState().locale).toBe("tr");
    expect(localStorage.getItem("wt_locale")).toBe("tr");

    useLocaleStore.getState().setLocale("de");
    expect(useLocaleStore.getState().locale).toBe("de");
  });
});
