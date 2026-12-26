import { and, asc, eq, gte, like, lte, or } from "drizzle-orm";
import { drizzle, type DrizzleD1Database } from "drizzle-orm/d1";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { z } from "zod";
import {
  haversineM,
  hitPrecision,
  normalizeAddress,
  parseAddress,
  type GeoCandidate,
  type NominatimHit,
  type ParsedAddress,
  type Precision,
} from "./geo";
import { detectServiceNotice } from "./notices";
import * as schema from "./schema";
import { fetchStops, recordRefreshError, saveStops } from "./stops-sync";

export interface Env {
  DB: D1Database;
  GEOCACHE?: KVNamespace;
}

type StopDbRow = typeof schema.stops.$inferSelect;

async function nominatimSearch(q: string, cache?: KVNamespace): Promise<NominatimHit[]> {
  const cacheKey = `geo:fwd:${q}`;
  if (cache) {
    const cached = await cache.get<NominatimHit[]>(cacheKey, "json");
    if (cached) return cached;
  }

  const params = new URLSearchParams({
    format: "jsonv2",
    limit: "5",
    countrycodes: "tw",
    viewbox: "120.02,23.42,120.68,22.85",
    bounded: "1",
    q,
  });
  const res = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
    headers: {
      "user-agent": "tai-nan-la-ji-che/1.0 (https://github.com/tai-nan-la-ji-che)",
      "accept-language": "zh-TW",
    },
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`nominatim ${res.status}`);
  const list = (await res.json()) as Array<{
    display_name: string;
    lat: string;
    lon: string;
    addresstype?: string;
  }>;
  const hits = list
    .map((c) => ({
      label: c.display_name,
      lat: Number(c.lat),
      lng: Number(c.lon),
      addresstype: c.addresstype ?? "",
    }))
    .filter((c) => Number.isFinite(c.lat) && Number.isFinite(c.lng));

  if (cache && hits.length > 0) {
    await cache.put(cacheKey, JSON.stringify(hits), { expirationTtl: 30 * 86_400 });
  }
  return hits;
}

async function matchRoadStops(
  db: DrizzleD1Database<typeof schema>,
  parsed: ParsedAddress,
): Promise<{
  candidate: GeoCandidate | null;
  roadLabel: string;
  roadStops: StopDbRow[];
} | null> {
  let road = parsed.road;
  for (let attempt = 0; attempt < 4; attempt++) {
    const names = parsed.section ? [`${road}${parsed.section}`, road] : [road];
    for (const name of names) {
      const rows = await db
        .select()
        .from(schema.stops)
        .where(like(schema.stops.location, `%${name}%`))
        .limit(600);
      if (rows.length === 0) continue;
      const inDistrict = parsed.district
        ? rows.filter((r) => r.district === parsed.district)
        : rows;
      const matched = inDistrict.length > 0 ? inDistrict : rows;
      const precision: Precision = name.includes("段") ? "section" : "road";
      const districtLabel =
        inDistrict.length > 0 && parsed.district
          ? parsed.district
          : (matched[0]?.district ?? "");
      const roadLabel = `${districtLabel}${name}`;

      const numbered = matched
        .map((r) => {
          const after = r.location.slice(r.location.indexOf(name) + name.length);
          const m = after.match(/^(?:[一二三四五六七八九十]+段)?(\d+)/);
          return { row: r, num: m?.[1] ? Number(m[1]) : null };
        })
        .filter((x): x is { row: StopDbRow; num: number } => x.num !== null);

      let center: StopDbRow | null = null;
      let bestDiff = Number.POSITIVE_INFINITY;
      if (parsed.targetNum !== null && numbered.length > 0) {
        for (const x of numbered) {
          const diff = Math.abs(x.num - parsed.targetNum);
          if (diff < bestDiff) {
            bestDiff = diff;
            center = x.row;
          }
        }
      }
      const centroidLat = matched.reduce((s, r) => s + r.lat, 0) / matched.length;
      const centroidLng = matched.reduce((s, r) => s + r.lng, 0) / matched.length;
      const spreadM = Math.max(
        ...matched.map((r) => haversineM(centroidLat, centroidLng, r.lat, r.lng)),
      );
      if (!center) {
        center = matched.reduce((best, r) =>
          haversineM(centroidLat, centroidLng, r.lat, r.lng) <
          haversineM(centroidLat, centroidLng, best.lat, best.lng)
            ? r
            : best,
        );
      }
      const ambiguous = !parsed.district && spreadM > 3000 && bestDiff > 80;
      return {
        candidate: ambiguous
          ? null
          : {
              label: `${roadLabel}（${precision === "section" ? "路段" : "路名"}約略位置）`,
              lat: center.lat,
              lng: center.lng,
              precision,
            },
        roadLabel,
        roadStops: [...matched].sort((a, b) => a.minutes - b.minutes).slice(0, 120),
      };
    }
    if (road.length <= 3) break;
    road = road.slice(1);
  }
  return null;
}

const app = new Hono<{ Bindings: Env }>();

app.use(
  "/api/*",
  cors({
    origin: "*",
    allowMethods: ["GET", "POST", "OPTIONS"],
    allowHeaders: ["Content-Type"],
  }),
);

app.get("/api/health", (c) => c.json({ ok: true }));

const AUTO_NOTICE_TTL_MS = 30 * 60 * 1000;
const AUTO_NOTICE_RETRY_MS = 5 * 60 * 1000;

async function upsertMeta(
  db: DrizzleD1Database<typeof schema>,
  key: string,
  value: string,
): Promise<void> {
  await db
    .insert(schema.meta)
    .values({ key, value })
    .onConflictDoUpdate({ target: schema.meta.key, set: { value } });
}

app.get("/api/state", async (c) => {
  const db = drizzle(c.env.DB, { schema });
  const metaRows = await db.select().from(schema.meta);
  const meta = new Map(metaRows.map((r) => [r.key, r.value]));
  const districtRows = await db
    .select({ district: schema.stops.district })
    .from(schema.stops)
    .groupBy(schema.stops.district)
    .orderBy(asc(schema.stops.district));

  let notice = meta.get("notice") || null;
  let noticeUrl = meta.get("noticeUrl") || null;

  if (!notice) {
    const checkedAt = Number(meta.get("autoNoticeCheckedAt") ?? 0);
    const failedAt = Number(meta.get("autoNoticeFailedAt") ?? 0);
    const nowMs = Date.now();
    const ttlExpired = !Number.isFinite(checkedAt) || nowMs - checkedAt > AUTO_NOTICE_TTL_MS;
    const retryReady = !Number.isFinite(failedAt) || nowMs - failedAt > AUTO_NOTICE_RETRY_MS;
    if (ttlExpired && retryReady) {
      try {
        const detected = await detectServiceNotice(fetch, nowMs);
        await upsertMeta(db, "autoNotice", detected?.notice ?? "");
        await upsertMeta(db, "autoNoticeUrl", detected?.noticeUrl ?? "");
        await upsertMeta(db, "autoNoticeCheckedAt", String(nowMs));
        await upsertMeta(db, "autoNoticeFailedAt", "0");
        notice = detected?.notice ?? null;
        noticeUrl = detected?.noticeUrl ?? null;
      } catch {
        await upsertMeta(db, "autoNoticeFailedAt", String(nowMs)).catch(() => {});
        notice = meta.get("autoNotice") || null;
        noticeUrl = meta.get("autoNoticeUrl") || null;
      }
    } else {
      notice = meta.get("autoNotice") || null;
      noticeUrl = meta.get("autoNoticeUrl") || null;
    }
  }

  return c.json({
    stopCount: Number(meta.get("stopCount") ?? 0),
    sourceLabel: meta.get("sourceLabel") ?? "臺南市政府資料開放平台（環境保護局）",
    sourceUpdatedAt: meta.get("sourceUpdatedAt") || null,
    lastRefreshAt: meta.get("lastRefreshAt") || null,
    lastRefreshError: meta.get("lastRefreshError") || null,
    notice,
    noticeUrl,
    districts: districtRows.map((r) => r.district),
  });
});

app.post("/api/refresh", async (c) => {
  const db = drizzle(c.env.DB, { schema });
  try {
    const data = await fetchStops(c.req.raw.signal);
    await saveStops(c.env.DB, db, data);
    return c.json({ ok: true, stopCount: data.rows.length });
  } catch (err) {
    const message = err instanceof Error ? err.message : "資料更新失敗";
    await recordRefreshError(db, message);
    return c.json({ ok: false, error: message }, 500);
  }
});

const geocodeBody = z.object({ address: z.string().trim().min(2).max(120) });

app.post("/api/geocode", async (c) => {
  const parsedBody = geocodeBody.safeParse(await c.req.json().catch(() => null));
  if (!parsedBody.success) {
    return c.json({ error: "請輸入至少 2 個字的地址" }, 400);
  }

  const db = drizzle(c.env.DB, { schema });
  const addr = normalizeAddress(parsedBody.data.address);
  const full = addr.includes("臺南") ? addr : `臺南市${addr}`;
  const districtRows = await db
    .select({ district: schema.stops.district })
    .from(schema.stops)
    .groupBy(schema.stops.district);
  const parsed = parseAddress(
    addr,
    districtRows.map((r) => r.district),
  );

  const roadMatch = parsed ? await matchRoadStops(db, parsed) : null;
  const roadStops = (roadMatch?.roadStops ?? []).map((r) => ({
    id: r.id,
    district: r.district,
    village: r.village,
    location: r.location,
    minutes: r.minutes,
    lat: r.lat,
    lng: r.lng,
    garbageDays: r.garbageDays,
    recycleDays: r.recycleDays,
  }));
  const roadLabel = roadMatch?.roadLabel ?? null;

  let roadLevelHits: GeoCandidate[] = [];
  let nominatimFailed = false;
  try {
    const hits = await nominatimSearch(full, c.env.GEOCACHE);
    const candidates = hits.map((h) => ({
      label: h.label,
      lat: h.lat,
      lng: h.lng,
      precision: hitPrecision(h, parsed),
    }));
    const exact = candidates.filter((x) => x.precision === "exact");
    if (exact.length > 0) return c.json({ candidates: exact, roadLabel, roadStops });
    roadLevelHits = candidates;
  } catch {
    nominatimFailed = true;
  }

  if (roadMatch?.candidate) {
    return c.json({ candidates: [roadMatch.candidate], roadLabel, roadStops });
  }
  if (roadLevelHits.length > 0) {
    return c.json({ candidates: roadLevelHits, roadLabel, roadStops });
  }

  const stripped: Array<{ q: string; precision: Precision }> = [];
  if (parsed) {
    const base = `臺南市${parsed.district}`;
    if (parsed.section) {
      stripped.push({ q: `${base}${parsed.road}${parsed.section}`, precision: "section" });
    }
    stripped.push({ q: `${base}${parsed.road}`, precision: "road" });
  } else {
    const noNumber = full.replace(/\d+\s*號.*$/, "").replace(/\d+\s*[巷弄].*$/, "");
    if (noNumber !== full && noNumber.length >= 5) {
      stripped.push({ q: noNumber, precision: "section" });
    }
  }
  for (const layer of stripped) {
    if (layer.q === full) continue;
    try {
      await new Promise((r) => setTimeout(r, 1100));
      const hits = await nominatimSearch(layer.q, c.env.GEOCACHE);
      if (hits.length > 0) {
        return c.json({
          candidates: hits.map((h) => ({
            label: h.label,
            lat: h.lat,
            lng: h.lng,
            precision: layer.precision,
          })),
          roadLabel,
          roadStops,
        });
      }
    } catch {
      nominatimFailed = true;
    }
  }

  if (nominatimFailed && !roadMatch) {
    return c.json({ error: "地址查詢服務暫時無法使用，請稍後再試" }, 502);
  }
  return c.json({ candidates: [], roadLabel, roadStops });
});

const reverseBody = z.object({
  lat: z.number().min(22.5).max(23.8),
  lng: z.number().min(119.8).max(120.9),
});

app.post("/api/reverse-geocode", async (c) => {
  const parsed = reverseBody.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ label: null });

  const { lat, lng } = parsed.data;
  const cacheKey = `geo:rev:${lat.toFixed(3)}:${lng.toFixed(3)}`;
  if (c.env.GEOCACHE) {
    const cached = await c.env.GEOCACHE.get<{ label: string | null }>(cacheKey, "json");
    if (cached) return c.json(cached);
  }

  try {
    const params = new URLSearchParams({
      format: "jsonv2",
      lat: String(lat),
      lon: String(lng),
      zoom: "17",
    });
    const res = await fetch(`https://nominatim.openstreetmap.org/reverse?${params}`, {
      headers: {
        "user-agent": "tai-nan-la-ji-che/1.0 (https://github.com/tai-nan-la-ji-che)",
        "accept-language": "zh-TW",
      },
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return c.json({ label: null });
    const body = (await res.json()) as {
      display_name?: string;
      address?: Record<string, string>;
    };
    const a = body.address ?? {};
    const label =
      [a.town ?? a.city_district ?? "", a.suburb ?? "", a.road ?? ""]
        .filter(Boolean)
        .join("") ||
      (body.display_name ?? "").split(",").slice(0, 3).join("").trim() ||
      null;

    if (c.env.GEOCACHE && label) {
      await c.env.GEOCACHE.put(cacheKey, JSON.stringify({ label }), {
        expirationTtl: 30 * 86_400,
      });
    }
    return c.json({ label });
  } catch {
    return c.json({ label: null });
  }
});

const nearbyQuery = z.object({
  lat: z.coerce.number().min(22.5).max(23.8),
  lng: z.coerce.number().min(119.8).max(120.9),
  radiusM: z.coerce.number().int().min(200).max(5000).default(800),
});

app.get("/api/nearby", async (c) => {
  const parsed = nearbyQuery.safeParse(c.req.query());
  if (!parsed.success) {
    return c.json({ error: "座標參數不正確" }, 400);
  }
  const { lat, lng, radiusM } = parsed.data;
  const db = drizzle(c.env.DB, { schema });
  const latDelta = radiusM / 111_320;
  const lngDelta = radiusM / (111_320 * Math.cos((lat * Math.PI) / 180));

  const rows = await db
    .select()
    .from(schema.stops)
    .where(
      and(
        gte(schema.stops.lat, lat - latDelta),
        lte(schema.stops.lat, lat + latDelta),
        gte(schema.stops.lng, lng - lngDelta),
        lte(schema.stops.lng, lng + lngDelta),
      ),
    );

  const withDistance = rows
    .map((r) => ({ ...r, distanceM: Math.round(haversineM(lat, lng, r.lat, r.lng)) }))
    .filter((r) => r.distanceM <= radiusM)
    .sort((a, b) => a.distanceM - b.distanceM)
    .slice(0, 300);

  let nearestM: number | null = withDistance[0]?.distanceM ?? null;
  if (nearestM === null) {
    const wide = await db
      .select()
      .from(schema.stops)
      .where(
        and(
          gte(schema.stops.lat, lat - 0.09),
          lte(schema.stops.lat, lat + 0.09),
          gte(schema.stops.lng, lng - 0.1),
          lte(schema.stops.lng, lng + 0.1),
        ),
      );
    for (const r of wide) {
      const d = Math.round(haversineM(lat, lng, r.lat, r.lng));
      if (nearestM === null || d < nearestM) nearestM = d;
    }
  }

  return c.json({
    stops: withDistance.map((r) => ({
      id: r.id,
      district: r.district,
      village: r.village,
      location: r.location,
      minutes: r.minutes,
      lat: r.lat,
      lng: r.lng,
      garbageDays: r.garbageDays,
      recycleDays: r.recycleDays,
      distanceM: r.distanceM,
    })),
    nearestM,
  });
});

const searchQuery = z.object({
  keyword: z.string().trim().max(60).default(""),
  district: z.string().trim().max(20).default(""),
});

app.get("/api/stops", async (c) => {
  const parsed = searchQuery.safeParse(c.req.query());
  if (!parsed.success) return c.json({ stops: [], truncated: false });

  const { keyword, district } = parsed.data;
  const db = drizzle(c.env.DB, { schema });
  const conditions = [];
  if (district) conditions.push(eq(schema.stops.district, district));
  if (keyword) {
    const pat = `%${keyword}%`;
    conditions.push(
      or(
        like(schema.stops.location, pat),
        like(schema.stops.village, pat),
        like(schema.stops.district, pat),
      ),
    );
  }
  const rows = await db
    .select()
    .from(schema.stops)
    .where(conditions.length ? and(...conditions) : undefined)
    .orderBy(asc(schema.stops.district), asc(schema.stops.minutes))
    .limit(201);

  return c.json({
    stops: rows.slice(0, 200).map((r) => ({
      id: r.id,
      district: r.district,
      village: r.village,
      location: r.location,
      minutes: r.minutes,
      lat: r.lat,
      lng: r.lng,
      garbageDays: r.garbageDays,
      recycleDays: r.recycleDays,
    })),
    truncated: rows.length > 200,
  });
});

export default {
  fetch: app.fetch,
  async scheduled(_event: ScheduledEvent, env: Env, ctx: ExecutionContext) {
    const db = drizzle(env.DB, { schema });
    ctx.waitUntil(
      (async () => {
        try {
          const data = await fetchStops(new AbortController().signal);
          await saveStops(env.DB, db, data);
        } catch (err) {
          const message = err instanceof Error ? err.message : "排程更新失敗";
          await recordRefreshError(db, message);
        }
      })(),
    );
  },
};
