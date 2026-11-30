import { api } from "@/lib/api";

export async function downloadExport(kind: "csv" | "pdf") {
  const blob = await api.get<Blob>(`/analytics/export/${kind}`);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `warehouse_twin_report.${kind}`;
  a.click();
  URL.revokeObjectURL(url);
}
