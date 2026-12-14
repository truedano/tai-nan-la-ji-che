import { describe, expect, it } from "vitest";
import { haversineM, hitPrecision, normalizeAddress, parseAddress } from "./geo";

describe("normalizeAddress", () => {
  it("converts fullwidth digits, 台南市, 號/樓, and numeric sections", () => {
    expect(normalizeAddress("台南市 東區 中華東路3段１００号")).toBe(
      "臺南市東區中華東路三段100號",
    );
  });
});

describe("parseAddress", () => {
  const districts = ["東區", "南區", "安南區", "永康區"];

  it("parses district, road, section, and house number", () => {
    expect(parseAddress("臺南市安南區安和路一段459號", districts)).toEqual({
      district: "安南區",
      road: "安和路",
      section: "一段",
      targetNum: 459,
    });
  });

  it("picks longest district match on ties (安南區 vs 南區)", () => {
    expect(parseAddress("安南區安和路一段", districts)?.district).toBe("安南區");
  });

  it("drops leading village/neighborhood before road name", () => {
    expect(parseAddress("東區崇善里中華東路三段100號", districts)).toEqual({
      district: "東區",
      road: "中華東路",
      section: "三段",
      targetNum: 100,
    });
  });

  it("returns null when no road name is present", () => {
    expect(parseAddress("臺南市東區", districts)).toBeNull();
  });
});

describe("hitPrecision", () => {
  it("marks non-road OSM types as exact", () => {
    expect(
      hitPrecision({ label: "100號", lat: 23, lng: 120, addresstype: "house" }, null),
    ).toBe("exact");
  });

  it("marks road hits with section as section and without as road", () => {
    expect(
      hitPrecision(
        { label: "安和路一段", lat: 23, lng: 120, addresstype: "primary" },
        { district: "安南區", road: "安和路", section: "一段", targetNum: 459 },
      ),
    ).toBe("section");
    expect(
      hitPrecision(
        { label: "中華路", lat: 23, lng: 120, addresstype: "secondary" },
        { district: "永康區", road: "中華路", section: "", targetNum: null },
      ),
    ).toBe("road");
  });
});

describe("haversineM", () => {
  it("returns 0 for identical coordinates", () => {
    expect(haversineM(22.9998, 120.227, 22.9998, 120.227)).toBe(0);
  });

  it("measures ~111m per 0.001 degree latitude", () => {
    const d = haversineM(23.0, 120.2, 23.001, 120.2);
    expect(d).toBeGreaterThan(105);
    expect(d).toBeLessThan(118);
  });
});
