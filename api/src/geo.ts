export type Precision = "exact" | "section" | "road";

export interface GeoCandidate {
  label: string;
  lat: number;
  lng: number;
  precision: Precision;
}

export interface ParsedAddress {
  district: string;
  road: string;
  section: string;
  targetNum: number | null;
}

export interface NominatimHit {
  label: string;
  lat: number;
  lng: number;
  addresstype: string;
}

export function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6_371_000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

const SECTION_DIGITS: Record<string, string> = {
  "1": "一", "2": "二", "3": "三", "4": "四", "5": "五",
  "6": "六", "7": "七", "8": "八", "9": "九", "10": "十",
};

export function normalizeAddress(raw: string): string {
  return raw
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/\s+/g, "")
    .replace(/台南市/g, "臺南市")
    .replace(/号/g, "號")
    .replace(/楼/g, "樓")
    .replace(/(\d+)段/g, (m, n: string) =>
      SECTION_DIGITS[n] ? `${SECTION_DIGITS[n]}段` : m,
    );
}

export function parseAddress(addr: string, knownDistricts: string[]): ParsedAddress | null {
  let district = "";
  let districtAt = Number.POSITIVE_INFINITY;
  for (const d of knownDistricts) {
    const at = addr.indexOf(d);
    if (at >= 0 && (at < districtAt || (at === districtAt && d.length > district.length))) {
      district = d;
      districtAt = at;
    }
  }
  if (!district) district = addr.match(/([\u4e00-\u9fff]{1,3}區)/)?.[1] ?? "";

  let rest = addr.replace(/^臺南市/, "");
  if (district && rest.startsWith(district)) rest = rest.slice(district.length);
  const village = rest.match(/^([\u4e00-\u9fff]{1,4}里)(.+)$/);
  if (village?.[2] && /(?:大道|路|街)/.test(village[2])) rest = village[2];
  rest = rest.replace(/^\d+鄰/, "");

  const roadMatch =
    rest.match(/^([\u4e00-\u9fff]{1,8}?(?:大道|路|街))([一二三四五六七八九十]+段)?/) ??
    rest.match(/([\u4e00-\u9fff]{2,8}?(?:大道|路|街))([一二三四五六七八九十]+段)?/);
  if (!roadMatch?.[1]) return null;
  const road = roadMatch[1];
  const section = roadMatch[2] ?? "";
  const after = rest.slice(rest.indexOf(road + section) + road.length + section.length);
  const numMatch = after.match(/^(\d+)/);
  return {
    district,
    road,
    section,
    targetNum: numMatch?.[1] ? Number(numMatch[1]) : null,
  };
}

const ROAD_TYPES = new Set([
  "road", "primary", "secondary", "tertiary", "residential",
  "unclassified", "living_street", "pedestrian", "service", "path",
]);

export function hitPrecision(hit: NominatimHit, parsed: ParsedAddress | null): Precision {
  if (
    !ROAD_TYPES.has(hit.addresstype) &&
    hit.addresstype !== "suburb" &&
    hit.addresstype !== "city_district" &&
    hit.addresstype !== "neighbourhood"
  ) {
    return "exact";
  }
  return parsed?.section ? "section" : "road";
}
