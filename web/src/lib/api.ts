export interface StopItem {
  id: number;
  district: string;
  village: string;
  location: string;
  minutes: number;
  lat: number;
  lng: number;
  garbageDays: string;
  recycleDays: string;
}

export interface NearbyStop extends StopItem {
  distanceM: number;
}

export type Precision = "exact" | "section" | "road";

export interface Candidate {
  label: string;
  lat: number;
  lng: number;
  precision: Precision;
}

export interface AppStateResponse {
  stopCount: number;
  sourceLabel: string;
  sourceUpdatedAt: string | null;
  lastRefreshAt: string | null;
  lastRefreshError: string | null;
  notice?: string | null;
  noticeUrl?: string | null;
  districts: string[];
}

export interface GeocodeResponse {
  candidates: Candidate[];
  roadLabel: string | null;
  roadStops: StopItem[];
}

export interface NearbyResponse {
  stops: NearbyStop[];
  nearestM: number | null;
}

export interface SearchStopsResponse {
  stops: StopItem[];
  truncated: boolean;
}

const API_BASE = (import.meta.env.VITE_API_BASE ?? "").replace(/\/+$/, "");

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "content-type": "application/json",
      ...init?.headers,
    },
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) {
    throw new Error(body.error ?? `連線錯誤 (${res.status})`);
  }
  return body as T;
}

export const api = {
  getState: () => request<AppStateResponse>("/api/state"),
  refreshStops: () =>
    request<{ ok: boolean; stopCount: number }>("/api/refresh", { method: "POST" }),
  geocode: (address: string) =>
    request<GeocodeResponse>("/api/geocode", {
      method: "POST",
      body: JSON.stringify({ address }),
    }),
  reverseGeocode: (lat: number, lng: number) =>
    request<{ label: string | null }>("/api/reverse-geocode", {
      method: "POST",
      body: JSON.stringify({ lat, lng }),
    }),
  nearby: (lat: number, lng: number, radiusM: number) => {
    const qs = new URLSearchParams({
      lat: String(lat),
      lng: String(lng),
      radiusM: String(radiusM),
    });
    return request<NearbyResponse>(`/api/nearby?${qs}`);
  },
  searchStops: (keyword: string, district: string) => {
    const qs = new URLSearchParams({ keyword, district });
    return request<SearchStopsResponse>(`/api/stops?${qs}`);
  },
};
