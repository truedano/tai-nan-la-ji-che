import type { NearbyStop } from "./api";

export const WEEKDAY_LABEL = ["", "一", "二", "三", "四", "五", "六", "日"];

export function taipeiNow(date: Date = new Date()): {
  weekday: number;
  minutes: number;
  label: string;
} {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Taipei",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const wdMap: Record<string, number> = {
    Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7,
  };
  const weekday = wdMap[get("weekday")] ?? 1;
  const minutes = Number(get("hour")) * 60 + Number(get("minute"));
  return {
    weekday,
    minutes,
    label: `週${WEEKDAY_LABEL[weekday]} ${fmtTime(minutes)}`,
  };
}

export function fmtTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function fmtDistance(m: number): string {
  return m < 1000 ? `${m} 公尺` : `${(m / 1000).toFixed(1)} 公里`;
}

export function walkMinutes(distanceM: number): number {
  return Math.max(1, Math.round((distanceM * 1.3) / 80));
}

export function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(a)));
}

export function daysLabel(days: string): string {
  if (!days) return "無";
  return [...days].map((d) => WEEKDAY_LABEL[Number(d)] ?? d).join("、");
}

export function computeDayRuns(
  stops: NearbyStop[],
  viewWeekday: number,
  dayOffset: number,
  nowMinutes: number,
  sortBy: "distance" | "time",
): NearbyStop[] {
  return stops
    .filter((s) => s.garbageDays.includes(String(viewWeekday)))
    .filter((s) => dayOffset !== 0 || s.minutes >= nowMinutes)
    .sort((a, b) =>
      sortBy === "distance"
        ? a.distanceM - b.distanceM || a.minutes - b.minutes
        : a.minutes - b.minutes || a.distanceM - b.distanceM,
    );
}

export function findNextService(
  stops: NearbyStop[],
  currentWeekday: number,
): { offset: number; weekday: number; stop: NearbyStop; count: number } | null {
  if (stops.length === 0) return null;
  for (let off = 1; off <= 7; off++) {
    const wd = ((currentWeekday - 1 + off) % 7) + 1;
    const runs = stops
      .filter((s) => s.garbageDays.includes(String(wd)))
      .sort((a, b) => a.minutes - b.minutes || a.distanceM - b.distanceM);
    const first = runs[0];
    if (first) return { offset: off, weekday: wd, stop: first, count: runs.length };
  }
  return null;
}
