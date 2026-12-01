import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat("en-US").format(n);
}

export function formatCurrency(n: number, currency?: string): string {
  const activeCurrency =
    currency ||
    (typeof window !== "undefined" ? window.localStorage.getItem("wt_currency") || "USD" : "USD");
  return new Intl.NumberFormat("en-US", { style: "currency", currency: activeCurrency }).format(n);
}

export function formatLength(meters: number, unitSystem?: "metric" | "imperial"): string {
  const sys =
    unitSystem ||
    (typeof window !== "undefined" && window.localStorage.getItem("wt_unit_system") === "imperial"
      ? "imperial"
      : "metric");
  if (sys === "imperial") return `${(meters * 3.28084).toFixed(1)} ft`;
  return `${meters.toFixed(1)} m`;
}

export function formatWeight(kg: number, unitSystem?: "metric" | "imperial"): string {
  const sys =
    unitSystem ||
    (typeof window !== "undefined" && window.localStorage.getItem("wt_unit_system") === "imperial"
      ? "imperial"
      : "metric");
  if (sys === "imperial") return `${(kg * 2.20462).toFixed(1)} lb`;
  return `${kg.toFixed(1)} kg`;
}

export function formatDate(d: string | Date): string {
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(d));
}

export function formatRelativeTime(d: string | Date): string {
  const now = Date.now();
  const then = new Date(d).getTime();
  const diff = now - then;
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}
