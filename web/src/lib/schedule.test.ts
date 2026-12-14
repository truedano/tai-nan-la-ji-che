import { describe, expect, it } from "vitest";
import {
  computeDayRuns,
  daysLabel,
  findNextService,
  fmtDistance,
  fmtTime,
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
});
