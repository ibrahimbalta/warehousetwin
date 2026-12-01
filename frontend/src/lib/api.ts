type Method = "GET" | "POST" | "PATCH" | "PUT" | "DELETE";

interface FetchOptions {
  method?: Method;
  body?: unknown;
  headers?: Record<string, string>;
  params?: Record<string, string>;
}

export class ApiError extends Error {
  status: number;
  data: unknown;
  constructor(status: number, data: unknown) {
    super(
      typeof data === "object" && data && "detail" in data
        ? String((data as { detail: unknown }).detail)
        : `HTTP ${status}`
    );
    this.status = status;
    this.data = data;
  }
}

const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");

async function request<T = unknown>(path: string, opts: FetchOptions = {}): Promise<T> {
  const { method = "GET", body, headers: extraHeaders = {}, params } = opts;

  let url = path.startsWith("http") ? path : `${API_BASE}/api/v1${path}`;
  if (params) {
    const sp = new URLSearchParams(params);
    url += `?${sp.toString()}`;
  }

  const headers: Record<string, string> = { ...extraHeaders };

  const token = typeof window !== "undefined" ? localStorage.getItem("wt_access_token") : null;
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const orgId = typeof window !== "undefined" ? localStorage.getItem("wt_org_id") : null;
  if (orgId) headers["X-Organization-Id"] = orgId;

  if (body && !(body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(url, {
    method,
    headers,
    body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    const data = await res.json().catch(() => null);
    throw new ApiError(res.status, data);
  }

  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) return res.json();
  if (ct.includes("text/csv") || ct.includes("application/pdf")) return res.blob() as unknown as T;
  return res.text() as unknown as T;
}

export const api = {
  get: <T = unknown>(path: string, params?: Record<string, string>) => request<T>(path, { params }),
  post: <T = unknown>(path: string, body?: unknown) => request<T>(path, { method: "POST", body }),
  patch: <T = unknown>(path: string, body?: unknown) => request<T>(path, { method: "PATCH", body }),
  put: <T = unknown>(path: string, body?: unknown) => request<T>(path, { method: "PUT", body }),
  del: <T = unknown>(path: string) => request<T>(path, { method: "DELETE" }),
  upload: <T = unknown>(path: string, formData: FormData) => request<T>(path, { method: "POST", body: formData }),
};
