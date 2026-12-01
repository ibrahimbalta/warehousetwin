import { describe, it, expect } from "vitest";
import { useLocaleStore, LOCALE_LABELS } from "@/lib/i18n";
import { formatLength, formatWeight } from "@/lib/utils";

describe("i18n locale, RTL, currency & unit store", () => {
  it("supports all 6 global locales including Arabic (RTL)", () => {
    expect(Object.keys(LOCALE_LABELS)).toEqual(["en", "tr", "de", "es", "fr", "ar"]);
  });

  it("switches locale, toggles RTL for Arabic, and persists preferences", () => {
    useLocaleStore.getState().setLocale("ar");
    expect(useLocaleStore.getState().locale).toBe("ar");
    expect(document.documentElement.dir).toBe("rtl");

    useLocaleStore.getState().setLocale("tr");
    expect(document.documentElement.dir).toBe("ltr");
    expect(localStorage.getItem("wt_locale")).toBe("tr");

    useLocaleStore.getState().setCurrency("TRY");
    expect(useLocaleStore.getState().currency).toBe("TRY");
    expect(localStorage.getItem("wt_currency")).toBe("TRY");

    useLocaleStore.getState().setUnitSystem("imperial");
    expect(formatLength(10, "imperial")).toBe("32.8 ft");
    expect(formatWeight(10, "imperial")).toBe("22.0 lb");
    expect(formatLength(10, "metric")).toBe("10.0 m");

    // reset to default USD/metric for other tests
    useLocaleStore.getState().setCurrency("USD");
    useLocaleStore.getState().setUnitSystem("metric");
  });
});
