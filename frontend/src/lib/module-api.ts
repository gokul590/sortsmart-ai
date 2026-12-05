export const API_BASE = process.env.NEXT_PUBLIC_API_BASE_URL || "http://localhost:8000";

export function collectionToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.sessionStorage.getItem("sortsmart.collection.token");
}

async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const token = collectionToken();
  const headers = new Headers(init.headers);
  if (token) headers.set("Authorization", `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(url, { ...init, headers, cache: "no-store" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail = payload.detail;
    const message = detail && typeof detail === "object" ? detail.message : detail;
    throw new Error(typeof message === "string" ? message : `Request failed (${response.status}).`);
  }
  return payload as T;
}

export function moduleRequest<T>(path: string, init: RequestInit = {}) {
  return request<T>(`${API_BASE}/api/modules${path}`, init);
}

export function collectionRequest<T>(path: string, init: RequestInit = {}) {
  return request<T>(`${API_BASE}/api/collection${path}`, init);
}

export type BinRecord = {
  id: string; label: string; category: string; latitude: number; longitude: number;
  fill_pct: number; capacity_liters: number; status?: string; simulated?: boolean;
  source?: string; priority?: { level?: string; score?: number };
};

export type VehicleRecord = {
  id: string; label: string; latitude: number; longitude: number; available?: boolean; simulated?: boolean;
};

export type CentreRecord = { id: string; label: string; latitude: number; longitude: number; simulated?: boolean };

export type CollectionRecord = {
  id: string; bin_id?: string; category?: string; volume_liters?: number; status: string;
  created_at?: string; completed_at?: string; scheduled_for?: string; simulated?: boolean;
};

export type RouteRecord = { id: string; geometry?: { coordinates?: number[][] }; provider?: string; simulated?: boolean };
