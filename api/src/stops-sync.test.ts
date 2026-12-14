import { describe, expect, it } from "vitest";
import { parseDays, parseMinutes, validRow } from "./stops-sync";

describe("parseDays", () => {
  it("parses Chinese weekday characters and sorts digits", () => {
    expect(parseDays("六、二、四、一")).toBe("1246");
  });

  it("normalizes Sunday 0 and 日/天 to 7", () => {
    expect(parseDays("0")).toBe("7");
    expect(parseDays("日")).toBe("7");
    expect(parseDays("135天")).toBe("1357");
  });
});

describe("parseMinutes", () => {
  it("parses HH:MM and HHMM strings", () => {
    expect(parseMinutes("16:43")).toBe(16 * 60 + 43);
    expect(parseMinutes("0459")).toBe(4 * 60 + 59);
  });

  it("rejects out-of-range or malformed times", () => {
    expect(parseMinutes("25:00")).toBeNull();
    expect(parseMinutes("12:60")).toBeNull();
    expect(parseMinutes("ab")).toBeNull();
  });
});

describe("validRow", () => {
  const base = {
    district: "七股區",
    village: "中寮里",
    routeId: "1",
    seq: 1,
    location: "中寮里砂崙寮7-1號路口",
    minutes: 1003,
    lat: 23.1467,
    lng: 120.1104,
    garbageDays: "1356",
    recycleDays: "1",
  };

  it("accepts a valid Tainan stop", () => {
    expect(validRow(base)).toBe(true);
  });

  it("rejects coordinates outside Tainan bounding box", () => {
    expect(validRow({ ...base, lat: 25.03 })).toBe(false);
    expect(validRow({ ...base, lng: 121.5 })).toBe(false);
  });

  it("rejects rows without garbageDays", () => {
    expect(validRow({ ...base, garbageDays: "" })).toBe(false);
  });
});
