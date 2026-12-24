import { describe, expect, it } from "vitest";
import {
  computeDayRuns,
  daysLabel,
  findNextService,
  fmtDistance,
  fmtTime,
  parseTimeInput,
  resolveTimeRange,
  taipeiNow,
  walkMinutes,
} from "./schedule";

describe("taipeiNow", () => {
  it("computes Asia/Taipei weekday and minutes from UTC date", () => {
    // 2026-12-14 11:30:00 UTC = 2026-12-14 19:30:00 Asia/Taipei (Monday = 1)
    const d = new Date("2026-12-14T11:30:00Z");
    expect(taipeiNow(d)).toEqual({
      weekday: 1,
      minutes: 19 * 60 + 30,
      label: "週一 19:30",
    });
  });
});

describe("formatting helpers", () => {
  it("formats minutes as HH:MM", () => {
    expect(fmtTime(4 * 60 + 5)).toBe("04:05");
    expect(fmtTime(19 * 60 + 30)).toBe("19:30");
  });

  it("formats distance in meters or kilometers", () => {
    expect(fmtDistance(450)).toBe("450 公尺");
    expect(fmtDistance(1250)).toBe("1.3 公里");
  });

  it("estimates walking minutes with 1.3 route factor and minimum 1 min", () => {
    expect(walkMinutes(10)).toBe(1);
    expect(walkMinutes(800)).toBe(13);
  });

  it("formats weekday digits into Chinese labels", () => {
    expect(daysLabel("1246")).toBe("一、二、四、六");
    expect(daysLabel("")).toBe("無");
  });
});

describe("computeDayRuns & findNextService", () => {
  const sampleStops = [
    {
      id: 1,
      district: "東區",
      village: "崇善里",
      location: "中華東路100號",
      minutes: 18 * 60,
      lat: 22.98,
      lng: 120.22,
      garbageDays: "1246",
      recycleDays: "14",
      distanceM: 300,
    },
    {
      id: 2,
      district: "東區",
      village: "崇善里",
      location: "中華東路50號",
      minutes: 17 * 60,
      lat: 22.98,
      lng: 120.22,
      garbageDays: "1246",
      recycleDays: "26",
      distanceM: 120,
    },
    {
      id: 3,
      district: "東區",
      village: "崇善里",
      location: "仁和路10號",
      minutes: 19 * 60 + 30,
      lat: 22.98,
      lng: 120.22,
      garbageDays: "246",
      recycleDays: "",
      distanceM: 200,
    },
  ];

  it("filters remaining stops for today and sorts by distance or time", () => {
    const byDist = computeDayRuns(sampleStops, 1, 0, 17 * 60 + 30, "distance");
    expect(byDist.map((s) => s.id)).toEqual([1]);

    const byTimeAll = computeDayRuns(sampleStops, 2, 1, 17 * 60 + 30, "time");
    expect(byTimeAll.map((s) => s.id)).toEqual([2, 1, 3]);
  });

  it("finds earliest run on the next active service day", () => {
    const next = findNextService(sampleStops, 7); // Sunday -> Monday (offset 1)
    expect(next?.offset).toBe(1);
    expect(next?.weekday).toBe(1);
    expect(next?.stop.id).toBe(2);
    expect(next?.count).toBe(2);
  });

  it("filters day runs by inclusive time range", () => {
    const ranged = computeDayRuns(sampleStops, 2, 1, 0, "time", {
      start: 17 * 60 + 30,
      end: 18 * 60,
    });
    expect(ranged.map((s) => s.id)).toEqual([1]);

    const exactBoundary = computeDayRuns(sampleStops, 2, 1, 0, "time", {
      start: 17 * 60,
      end: 19 * 60 + 30,
    });
    expect(exactBoundary.map((s) => s.id)).toEqual([2, 1, 3]);
  });
});

describe("parseTimeInput & resolveTimeRange", () => {
  it("parses valid HH:MM time strings into minutes", () => {
    expect(parseTimeInput("00:00")).toBe(0);
    expect(parseTimeInput("09:30")).toBe(9 * 60 + 30);
    expect(parseTimeInput("23:59")).toBe(23 * 60 + 59);
  });

  it("returns null for empty or invalid time strings", () => {
    expect(parseTimeInput("")).toBeNull();
    expect(parseTimeInput("24:00")).toBeNull();
    expect(parseTimeInput("12:60")).toBeNull();
    expect(parseTimeInput("bad")).toBeNull();
  });

  it("resolves preset time ranges", () => {
    expect(resolveTimeRange("all", "", "")).toBeNull();
    expect(resolveTimeRange("morning", "", "")).toEqual({ start: 0, end: 11 * 60 + 59 });
    expect(resolveTimeRange("afternoon", "", "")).toEqual({ start: 12 * 60, end: 16 * 60 + 59 });
    expect(resolveTimeRange("evening", "", "")).toEqual({ start: 17 * 60, end: 23 * 60 + 59 });
  });

  it("resolves custom time ranges including single-sided bounds and rejects inverted ranges", () => {
    expect(resolveTimeRange("custom", "18:00", "19:30")).toEqual({
      start: 18 * 60,
      end: 19 * 60 + 30,
    });
    expect(resolveTimeRange("custom", "18:00", "")).toEqual({
      start: 18 * 60,
      end: 23 * 60 + 59,
    });
    expect(resolveTimeRange("custom", "", "19:30")).toEqual({
      start: 0,
      end: 19 * 60 + 30,
    });
    expect(resolveTimeRange("custom", "", "")).toBeNull();
    expect(resolveTimeRange("custom", "20:00", "18:00")).toBeNull();
  });
});
