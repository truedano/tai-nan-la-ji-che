import type { DrizzleD1Database } from "drizzle-orm/d1";
import * as schema from "./schema";

const OFFICIAL_API =
  "https://soa.tainan.gov.tw/Api/Service/Get/84df8cd6-8741-41ed-919c-5105a28ecd6d";
const MIRROR_DATA =
  "https://raw.githubusercontent.com/Yukaii/taiwan-garbage-truck-map/data/tainan-trash-collection-points.json";
const MIRROR_META =
  "https://raw.githubusercontent.com/Yukaii/taiwan-garbage-truck-map/data/meta.json";

export interface StopRow {
  district: string;
  village: string;
  routeId: string;
  seq: number;
  location: string;
  minutes: number;
  lat: number;
  lng: number;
  garbageDays: string;
  recycleDays: string;
}

export interface FetchedData {
  rows: StopRow[];
  sourceLabel: string;
  sourceUpdatedAt: string | null;
}

export function parseDays(raw: string): string {
  const map: Record<string, string> = {
    一: "1", 二: "2", 三: "3", 四: "4", 五: "5", 六: "6", 日: "7", 天: "7",
  };
  const out = new Set<string>();
  for (const ch of raw) {
    const d = map[ch] ?? (/[0-7]/.test(ch) ? ch : null);
    if (d) out.add(d === "0" ? "7" : d);
  }
  return [...out].sort().join("");
}

export function parseMinutes(raw: string): number | null {
  const digits = raw.replace(/[^0-9]/g, "");
  if (digits.length < 3 || digits.length > 4) return null;
  const padded = digits.padStart(4, "0");
  const h = Number(padded.slice(0, 2));
  const m = Number(padded.slice(2));
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

export function validRow(r: StopRow): boolean {
  return (
    r.district.length > 0 &&
    r.location.length > 0 &&
    Number.isFinite(r.lat) &&
    Number.isFinite(r.lng) &&
    r.lat > 22.8 && r.lat < 23.5 &&
    r.lng > 120.0 && r.lng < 120.7 &&
    r.garbageDays.length > 0
  );
}

async function fetchOfficial(signal: AbortSignal): Promise<FetchedData> {
  const timeout = AbortSignal.timeout(12_000);
  const res = await fetch(OFFICIAL_API, {
    signal: AbortSignal.any([signal, timeout]),
    headers: { accept: "application/json" },
  });
  if (!res.ok) throw new Error(`official API ${res.status}`);
  const body: unknown = await res.json();
  const list: unknown[] = Array.isArray(body)
    ? body
    : Array.isArray((body as { data?: unknown }).data)
      ? (body as { data: unknown[] }).data
      : [];
  const rows: StopRow[] = [];
  for (const item of list) {
    const p = item as Record<string, unknown>;
    const minutes = parseMinutes(String(p.TIME ?? ""));
    if (minutes === null) continue;
    const row: StopRow = {
      district: String(p.AREA ?? "").trim(),
      village: String(p.VILLAGE ?? "").trim(),
      routeId: String(p.ROUTEID ?? "").trim(),
      seq: Number(p.ROUTEORDER) || 0,
      location: String(p.POINTNAME ?? "").trim(),
      minutes,
      lat: Number(p.LATITUDE),
      lng: Number(p.LONGITUDE),
      garbageDays: parseDays(String(p.WORKDAY ?? p.WORDDAY ?? "")),
      recycleDays: parseDays(String(p.RECYCLEDAY ?? "")),
    };
    if (validRow(row)) rows.push(row);
  }
  if (rows.length < 10_000) throw new Error(`official rows ${rows.length}`);
  return {
    rows,
    sourceLabel: "臺南市政府資料開放平台（環境保護局）",
    sourceUpdatedAt: null,
  };
}

async function fetchMirror(signal: AbortSignal): Promise<FetchedData> {
  const res = await fetch(MIRROR_DATA, { signal });
  if (!res.ok) throw new Error(`mirror ${res.status}`);
  const list = (await res.json()) as Array<Record<string, unknown>>;
  const rows: StopRow[] = [];
  for (const p of list) {
    const minutes = parseMinutes(String(p.arrivalTime ?? ""));
    if (minutes === null) continue;
    const row: StopRow = {
      district: String(p.district ?? "").trim(),
      village: String(p.village ?? "").trim(),
      routeId: String(p.routeId ?? "").trim(),
      seq: Number(p.seq) || 0,
      location: String(p.location ?? "").trim(),
      minutes,
      lat: Number(p.latitude),
      lng: Number(p.longitude),
      garbageDays: parseDays(String(p.garbageDays ?? "")),
      recycleDays: parseDays(String(p.recyclingDays ?? "")),
    };
    if (validRow(row)) rows.push(row);
  }
  if (rows.length < 10_000) throw new Error(`mirror rows ${rows.length}`);
  let sourceUpdatedAt: string | null = null;
  try {
    const metaRes = await fetch(MIRROR_META, { signal });
    if (metaRes.ok) {
      const meta = (await metaRes.json()) as {
        tainan?: { updatedAt?: string };
      };
      sourceUpdatedAt = meta.tainan?.updatedAt ?? null;
    }
  } catch {
    // optional metadata
  }
  return {
    rows,
    sourceLabel: "臺南市政府開放資料（經 garbage.yukai.dev 每週同步）",
    sourceUpdatedAt,
  };
}

export async function fetchStops(signal: AbortSignal): Promise<FetchedData> {
  try {
    return await fetchOfficial(signal);
  } catch {
    return fetchMirror(signal);
  }
}

/**
 * Persist stops into Cloudflare D1.
 * D1 enforces a ~100 bound-parameter limit per SQL statement; 8 rows × 10 cols = 80 params.
 */
export async function saveStops(
  d1: D1Database,
  db: DrizzleD1Database<typeof schema>,
  data: FetchedData,
): Promise<void> {
  await db.delete(schema.stops);

  const ROWS_PER_INSERT = 8;
  const STMTS_PER_BATCH = 100;
  const stmts: D1PreparedStatement[] = [];

  for (let i = 0; i < data.rows.length; i += ROWS_PER_INSERT) {
    const chunk = data.rows.slice(i, i + ROWS_PER_INSERT);
    const placeholders = chunk.map(() => "(?,?,?,?,?,?,?,?,?,?)").join(",");
    const params: unknown[] = [];
    for (const r of chunk) {
      params.push(
        r.district,
        r.village,
        r.routeId,
        r.seq,
        r.location,
        r.minutes,
        r.lat,
        r.lng,
        r.garbageDays,
        r.recycleDays,
      );
    }
    stmts.push(
      d1
        .prepare(
          `INSERT INTO stops (district, village, route_id, seq, location, minutes, lat, lng, garbage_days, recycle_days) VALUES ${placeholders}`,
        )
        .bind(...params),
    );
  }

  for (let i = 0; i < stmts.length; i += STMTS_PER_BATCH) {
    await d1.batch(stmts.slice(i, i + STMTS_PER_BATCH));
  }

  const nowIso = new Date().toISOString();
  const entries: Array<[string, string]> = [
    ["sourceLabel", data.sourceLabel],
    ["sourceUpdatedAt", data.sourceUpdatedAt ?? ""],
    ["stopCount", String(data.rows.length)],
    ["lastRefreshAt", nowIso],
    ["lastRefreshError", ""],
  ];
  for (const [key, value] of entries) {
    await db
      .insert(schema.meta)
      .values({ key, value })
      .onConflictDoUpdate({ target: schema.meta.key, set: { value } });
  }
}

export async function recordRefreshError(
  db: DrizzleD1Database<typeof schema>,
  message: string,
): Promise<void> {
  await db
    .insert(schema.meta)
    .values({ key: "lastRefreshError", value: message })
    .onConflictDoUpdate({
      target: schema.meta.key,
      set: { value: message },
    });
}
