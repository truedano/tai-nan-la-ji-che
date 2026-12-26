import { Capacitor } from "@capacitor/core";
import { Geolocation } from "@capacitor/geolocation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { LeafletMap, type MapMarker } from "./components/LeafletMap";
import { RecycleGuide } from "./components/RecycleGuide";
import { UpdateBanner } from "./components/UpdateBanner";
import {
  api,
  type Candidate,
  type NearbyStop,
  type StopItem,
} from "./lib/api";
import {
  loadFavorites,
  removeFavorite,
  saveFavorite,
  type Favorite,
} from "./lib/favorites";
import {
  cancelStopNotification,
  loadReminders,
  scheduleStopNotification,
  type LeadMinutes,
  type StopReminder,
} from "./lib/reminders";
import {
  WEEKDAY_LABEL,
  computeDayRuns,
  daysLabel,
  findNextService,
  fmtDistance,
  fmtTime,
  haversineM,
  parseTimeInput,
  resolveTimeRange,
  taipeiNow,
  walkMinutes,
  type TimePreset,
} from "./lib/schedule";
import { ApkUpdater, detectPlatformLabel, formatAppVersion, isAndroidNative } from "./lib/updater";

interface Center {
  lat: number;
  lng: number;
  label: string;
  precision?: Candidate["precision"];
  precisionNote?: string;
}

interface RoadInfo {
  label: string;
  stops: StopItem[];
}

const PRECISION_LABEL: Record<Candidate["precision"], string> = {
  exact: "精確位置",
  section: "路段約略位置",
  road: "路名約略位置",
};

const TAINAN_CENTER = { lat: 22.9998, lng: 120.227 };
const EPA_ANNOUNCEMENT_URL = "https://clean.tnepb.gov.tw/newslist.aspx";

function navUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=walking`;
}

async function getCurrentCoords(): Promise<{ lat: number; lng: number }> {
  if (Capacitor.isNativePlatform()) {
    const perm = await Geolocation.requestPermissions();
    if (perm.location === "denied") {
      throw new Error("未授權定位權限");
    }
    const pos = await Geolocation.getCurrentPosition({
      enableHighAccuracy: true,
      timeout: 10_000,
    });
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  }

  if (!navigator.geolocation) {
    throw new Error("這個瀏覽器不支援定位，請輸入住址查詢。");
  }
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => reject(new Error("定位失敗或未授權，請輸入住址查詢。")),
      { timeout: 10_000 },
    );
  });
}

function PinIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 21s-7-5.5-7-11a7 7 0 1 1 14 0c0 5.5-7 11-7 11Z" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="10" r="2.6" fill="currentColor" />
    </svg>
  );
}

function NavIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M3 11 21 3l-8 18-2.5-7.5L3 11Z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
    </svg>
  );
}

function StarIcon({ filled }: { filled?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} aria-hidden="true">
      <path d="m12 3 2.7 5.6 6.1.8-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1L3.2 9.4l6.1-.8L12 3Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

export function App() {
  const queryClient = useQueryClient();
  const [address, setAddress] = useState("");
  const [addressError, setAddressError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [roadInfo, setRoadInfo] = useState<RoadInfo | null>(null);
  const [pendingRoad, setPendingRoad] = useState<RoadInfo | null>(null);
  const [roadLimit, setRoadLimit] = useState(15);
  const [center, setCenter] = useState<Center | null>(null);
  const [radiusM, setRadiusM] = useState(800);
  const [sortBy, setSortBy] = useState<"distance" | "time">("distance");
  const [timePreset, setTimePreset] = useState<TimePreset>("all");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");
  const [dayOffset, setDayOffset] = useState(0);
  const [showMap, setShowMap] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [favorites, setFavorites] = useState<Favorite[]>(loadFavorites);
  const [favLabel, setFavLabel] = useState("");
  const [favSaved, setFavSaved] = useState<string | null>(null);
  const [favError, setFavError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  const [pickOpen, setPickOpen] = useState(false);
  const [pickPos, setPickPos] = useState(TAINAN_CENTER);
  const [pickZoom, setPickZoom] = useState(13);
  const [pickError, setPickError] = useState<string | null>(null);
  const [district, setDistrict] = useState("");
  const [keyword, setKeyword] = useState("");
  const [listLimit, setListLimit] = useState(60);
  const [searchArgs, setSearchArgs] = useState<{ keyword: string; district: string } | null>(null);
  const [now, setNow] = useState(taipeiNow);
  const androidNative = isAndroidNative();
  const [reminders, setReminders] = useState<StopReminder[]>(loadReminders);
  const [reminderPickerStopId, setReminderPickerStopId] = useState<number | null>(null);
  const [reminderError, setReminderError] = useState<string | null>(null);
  const [reminderStatus, setReminderStatus] = useState<string | null>(null);
  const [appVersion, setAppVersion] = useState(() =>
    formatAppVersion(
      typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : "",
      typeof __APP_BUILD__ !== "undefined" ? __APP_BUILD__ : "",
      detectPlatformLabel(),
    ),
  );
  const rowRefs = useRef(new Map<number, HTMLLIElement>());

  useEffect(() => {
    const t = setInterval(() => setNow(taipeiNow()), 30_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!isAndroidNative()) return;
    ApkUpdater.getAppVersion()
      .then((info) => {
        setAppVersion(formatAppVersion(info.versionName, info.versionCode, detectPlatformLabel()));
      })
      .catch(() => {
        // Keep web fallback version if native version lookup fails
      });
  }, []);

  const state = useQuery({ queryKey: ["state"], queryFn: api.getState });
  const nearby = useQuery({
    queryKey: ["nearby", center?.lat, center?.lng, radiusM],
    queryFn: () => api.nearby(center?.lat ?? 0, center?.lng ?? 0, radiusM),
    enabled: center !== null,
  });
  const search = useQuery({
    queryKey: ["search", searchArgs],
    queryFn: () =>
      api.searchStops(searchArgs?.keyword ?? "", searchArgs?.district ?? ""),
    enabled: searchArgs !== null,
  });

  const pickRounded = {
    lat: Math.round(pickPos.lat * 1000) / 1000,
    lng: Math.round(pickPos.lng * 1000) / 1000,
  };
  const pickLabel = useQuery({
    queryKey: ["reverse", pickRounded.lat, pickRounded.lng],
    queryFn: () => api.reverseGeocode(pickRounded.lat, pickRounded.lng),
    enabled: pickOpen,
    staleTime: 5 * 60_000,
  });

  const refresh = useMutation({
    mutationFn: api.refreshStops,
    onSuccess: () => queryClient.invalidateQueries(),
  });

  const geocode = useMutation({
    mutationFn: (addr: string) => api.geocode(addr),
    onSuccess: (data, addr) => {
      const road: RoadInfo | null =
        data.roadLabel && data.roadStops.length > 0
          ? { label: data.roadLabel, stops: data.roadStops }
          : null;
      if (data.candidates.length === 0) {
        setAddressError(
          "找不到這個地址。可以只輸入路名和段（例如「安南區安和路一段」），或改用定位／下方行政區搜尋。",
        );
        setCandidates([]);
      } else if (data.candidates.length === 1) {
        const c = data.candidates[0];
        if (c) {
          pickCenter(
            {
              lat: c.lat,
              lng: c.lng,
              label: addr,
              precision: c.precision,
              precisionNote: c.label,
            },
            road,
          );
        }
      } else {
        setCandidates(data.candidates);
        setPendingRoad(road);
      }
    },
    onError: (e) =>
      setAddressError(e instanceof Error ? e.message : "地址查詢失敗，請稍後再試。"),
  });

  function handleSaveFavorite(label: string) {
    if (!center) return;
    const trimmed = label.trim();
    if (!trimmed) {
      setFavError("請輸入名稱，例如「家」或「公司」。");
      return;
    }
    const updated = saveFavorite({
      label: trimmed,
      address: center.label,
      lat: center.lat,
      lng: center.lng,
    });
    setFavorites(updated);
    setFavLabel("");
    setFavError(null);
    setFavSaved(`已收藏「${trimmed}」，下次打開點上方按鈕就查。`);
  }

  function handleDeleteFavorite(id: number) {
    setFavorites(removeFavorite(id));
  }

  function pickCenter(c: Center, road?: RoadInfo | null) {
    setCenter(c);
    setRoadInfo(road ?? null);
    setPendingRoad(null);
    setRoadLimit(15);
    setCandidates([]);
    setAddressError(null);
    setDayOffset(0);
    setSelectedId(null);
    setFavSaved(null);
    setFavError(null);
  }

  function submitAddress(e: FormEvent) {
    e.preventDefault();
    const addr = address.trim();
    if (addr.length < 2) {
      setAddressError("請輸入住址，例如「台南市東區中華東路三段」。");
      return;
    }
    setAddressError(null);
    geocode.mutate(addr);
  }

  async function locate() {
    setLocateError(null);
    setLocating(true);
    try {
      const coords = await getCurrentCoords();
      pickCenter({ lat: coords.lat, lng: coords.lng, label: "目前位置" });
    } catch (err) {
      setLocateError(
        err instanceof Error ? err.message : "定位失敗或未授權，請輸入住址查詢。",
      );
    } finally {
      setLocating(false);
    }
  }

  function openPick() {
    if (center) {
      setPickPos({ lat: center.lat, lng: center.lng });
      setPickZoom(16);
    } else {
      setPickPos(TAINAN_CENTER);
      setPickZoom(13);
    }
    setPickError(null);
    setPickOpen(true);
  }

  async function locateToPick() {
    setPickError(null);
    setLocating(true);
    try {
      const coords = await getCurrentCoords();
      setPickPos(coords);
      setPickZoom(16);
    } catch (err) {
      setPickError(
        err instanceof Error ? err.message : "定位失敗或未授權，請直接點地圖選位置。",
      );
    } finally {
      setLocating(false);
    }
  }

  function confirmPick() {
    pickCenter({
      lat: pickPos.lat,
      lng: pickPos.lng,
      label: pickLabel.data?.label ?? "地圖選點",
    });
    setPickOpen(false);
  }

  const stops = useMemo(() => nearby.data?.stops ?? [], [nearby.data]);
  const viewWeekday = ((now.weekday - 1 + dayOffset) % 7) + 1;

  const timeRange = useMemo(
    () => resolveTimeRange(timePreset, customStart, customEnd),
    [timePreset, customStart, customEnd],
  );

  const timeRangeInvalid = useMemo(() => {
    if (timePreset !== "custom") return false;
    const s = parseTimeInput(customStart);
    const e = parseTimeInput(customEnd);
    return s !== null && e !== null && s > e;
  }, [timePreset, customStart, customEnd]);

  const dayRunsAll = useMemo(
    () => computeDayRuns(stops, viewWeekday, dayOffset, now.minutes, sortBy),
    [stops, viewWeekday, dayOffset, now.minutes, sortBy],
  );

  const dayRuns = useMemo(
    () => computeDayRuns(stops, viewWeekday, dayOffset, now.minutes, sortBy, timeRange),
    [stops, viewWeekday, dayOffset, now.minutes, sortBy, timeRange],
  );

  const todayHasService = useMemo(
    () => stops.some((s) => s.garbageDays.includes(String(now.weekday))),
    [stops, now.weekday],
  );

  const nextService = useMemo(() => {
    if (dayOffset !== 0 || dayRunsAll.length > 0) return null;
    return findNextService(stops, now.weekday);
  }, [dayOffset, dayRunsAll.length, stops, now.weekday]);

  const nextRun =
    dayOffset === 0
      ? [...dayRuns].sort((a, b) => a.minutes - b.minutes || a.distanceM - b.distanceM)[0]
      : undefined;

  const alreadyFavorite = center
    ? favorites.find(
        (f) => Math.abs(f.lat - center.lat) < 1e-6 && Math.abs(f.lng - center.lng) < 1e-6,
      )
    : undefined;
  const dataReady = (state.data?.stopCount ?? 0) > 0;

  const mapMarkers: MapMarker[] = useMemo(() => {
    const stopMarkers: MapMarker[] = dayRuns.slice(0, 60).map((s) => ({
      lat: s.lat,
      lng: s.lng,
      title: `${fmtTime(s.minutes)} ${s.location}`,
      subtitle: `${fmtDistance(s.distanceM)}・步行約 ${walkMinutes(s.distanceM)} 分鐘`,
      color: "#0b5d43",
      radius: 8,
    }));
    if (center) {
      stopMarkers.push({
        lat: center.lat,
        lng: center.lng,
        title: `查詢中心：${center.label}`,
        color: "#e8a020",
        radius: 10,
      });
    }
    return stopMarkers;
  }, [dayRuns, center]);

  const selectedIndex =
    selectedId === null
      ? null
      : dayRuns.slice(0, 60).findIndex((s) => s.id === selectedId);

  function selectStop(stop: NearbyStop, scroll: boolean) {
    setSelectedId(stop.id);
    if (scroll) {
      rowRefs.current.get(stop.id)?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  const reminderMap = useMemo(
    () => new Map(reminders.map((r) => [r.stopId, r])),
    [reminders],
  );

  async function handleSetReminder(stop: StopItem, leadMinutes: LeadMinutes) {
    setReminderError(null);
    setReminderStatus(null);
    try {
      const updated = await scheduleStopNotification({
        stopId: stop.id,
        district: stop.district,
        village: stop.village,
        location: stop.location,
        stopMinutes: stop.minutes,
        garbageDays: stop.garbageDays,
        leadMinutes,
      });
      setReminders(updated);
      setReminderPickerStopId(null);
      setReminderStatus(
        `已設定「${stop.location}」於垃圾車到站前 ${leadMinutes} 分鐘提醒`,
      );
    } catch (err) {
      setReminderError(err instanceof Error ? err.message : "設定提醒失敗");
    }
  }

  async function handleCancelReminder(stop: {
    id: number;
    location: string;
    garbageDays: string;
  }) {
    setReminderError(null);
    setReminderStatus(null);
    try {
      const updated = await cancelStopNotification(stop.id, stop.garbageDays);
      setReminders(updated);
      setReminderPickerStopId(null);
      setReminderStatus(`已取消「${stop.location}」的到站提醒`);
    } catch (err) {
      setReminderError(err instanceof Error ? err.message : "取消提醒失敗");
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] pb-safe text-[var(--text)]">
      <UpdateBanner />
      <div className="mx-auto w-full max-w-3xl px-4 pb-12">
        <header className="-mx-4 bg-[#0b5d43] px-4 pb-5 pt-safe-or-6 text-white">
          <p className="pt-2 text-sm text-white/80">
            現在 {now.label}（臺南）・查附近垃圾車班表
          </p>

          <section aria-label="收藏地點" className="mt-3">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold">
              <StarIcon filled /> 收藏地點
            </h2>
            {favorites.length > 0 ? (
              <div className="mt-2 flex flex-wrap gap-2">
                {favorites.map((f) => (
                  <span
                    key={f.id}
                    className="inline-flex items-center overflow-hidden rounded-full bg-white text-[#0b5d43] shadow-sm"
                  >
                    <button
                      type="button"
                      onClick={() => pickCenter({ lat: f.lat, lng: f.lng, label: f.label })}
                      className="flex min-h-11 items-center gap-1.5 py-1 pl-4 pr-1 font-bold"
                      aria-label={`查詢收藏地址 ${f.label}：${f.address}`}
                    >
                      <StarIcon filled /> {f.label}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteFavorite(f.id)}
                      className="min-h-11 px-2.5 text-[#5d6f66]"
                      aria-label={`刪除收藏 ${f.label}`}
                    >
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="mt-1 text-sm leading-6 text-white/75">
                還沒有收藏。查詢地址或選好位置後，就能在這裡收藏「家」「公司」，下次打開點一下就查。
              </p>
            )}
            {favSaved && (
              <p role="status" className="mt-2 text-sm font-semibold text-[#ffc95e]">
                {favSaved}
              </p>
            )}
            {center && alreadyFavorite && (
              <p className="mt-2 text-sm text-white/85">
                目前地點已收藏為「{alreadyFavorite.label}」。
              </p>
            )}
            {center && !alreadyFavorite && (
              <form
                className="mt-3 rounded-[var(--radius)] bg-white p-3 text-[#17211c]"
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSaveFavorite(favLabel);
                }}
              >
                <p className="text-sm font-semibold">收藏目前地點：{center.label}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {["家", "公司"].map((label) => {
                    const exists = favorites.some((f) => f.label === label);
                    return (
                      <button
                        key={label}
                        type="button"
                        disabled={exists}
                        onClick={() => handleSaveFavorite(label)}
                        aria-label={`收藏目前地點為${label}`}
                        className="min-h-11 flex-1 rounded-full bg-[#0b5d43] px-5 font-bold text-white disabled:opacity-40"
                      >
                        收藏為{label}
                      </button>
                    );
                  })}
                </div>
                {favorites.some((f) => f.label === "家" || f.label === "公司") && (
                  <p className="mt-2 text-xs text-[#5d6f66]">
                    已有同名收藏的按鈕不能再按；要換地點，先刪掉上方舊的再收藏。
                  </p>
                )}
                <div className="mt-2 flex gap-2">
                  <label className="sr-only" htmlFor="fav-label">自訂收藏名稱</label>
                  <input
                    id="fav-label"
                    type="text"
                    maxLength={20}
                    value={favLabel}
                    onChange={(e) => setFavLabel(e.target.value)}
                    placeholder="或自訂名稱"
                    className="min-h-11 min-w-0 flex-1 rounded-[var(--radius)] border border-[#d8e2dc] bg-transparent px-3"
                  />
                  <button
                    type="submit"
                    className="min-h-11 shrink-0 rounded-[var(--radius)] bg-[#e8a020] px-4 font-bold text-[#2a1c00]"
                  >
                    收藏
                  </button>
                </div>
                {favError && <p role="alert" className="mt-2 text-sm">{favError}</p>}
              </form>
            )}
          </section>

          <form onSubmit={submitAddress} className="mt-3">
            <label htmlFor="address" className="text-base font-semibold">
              輸入住址，看今天還剩哪幾班
            </label>
            <div className="mt-2 flex gap-2">
              <input
                id="address"
                type="text"
                maxLength={120}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="例如：台南市東區中華東路三段100號"
                className="min-h-12 min-w-0 flex-1 rounded-[var(--radius)] border-0 bg-white px-4 text-base text-[#17211c] outline-none placeholder:text-[#7a8a81]"
              />
              <button
                type="submit"
                disabled={geocode.isPending}
                className="min-h-12 shrink-0 rounded-[var(--radius)] bg-[#e8a020] px-5 text-base font-bold text-[#2a1c00] disabled:opacity-60"
              >
                {geocode.isPending ? "查詢中…" : "查詢"}
              </button>
            </div>
            {addressError && (
              <p role="alert" className="mt-2 text-sm text-[#ffd9a8]">{addressError}</p>
            )}
          </form>

          {candidates.length > 0 && (
            <div className="mt-3 rounded-[var(--radius)] bg-white p-2 text-[#17211c]">
              <p className="px-2 py-1 text-sm font-semibold">找到幾個相符地址，請選一個：</p>
              <ul>
                {candidates.map((c, i) => (
                  <li key={`${c.lat}-${c.lng}-${i}`}>
                    <button
                      type="button"
                      onClick={() =>
                        pickCenter(
                          {
                            lat: c.lat,
                            lng: c.lng,
                            label: address.trim(),
                            precision: c.precision,
                            precisionNote: c.label,
                          },
                          pendingRoad,
                        )
                      }
                      className="flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-[#eef3f0]"
                    >
                      <span className="mt-0.5 text-[#0b5d43]"><PinIcon /></span>
                      <span>
                        {c.label}
                        <span className="ml-2 rounded-full bg-[#fbeed3] px-2 py-0.5 text-xs font-semibold text-[#8a5a00]">
                          {PRECISION_LABEL[c.precision]}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={locate}
              disabled={locating}
              className="min-h-10 rounded-full border border-white/50 px-4 text-sm font-medium text-white disabled:opacity-60"
            >
              {locating ? "定位中…" : "用目前位置"}
            </button>
            <button
              type="button"
              onClick={() => (pickOpen ? setPickOpen(false) : openPick())}
              aria-expanded={pickOpen}
              className="min-h-10 rounded-full border border-white/50 px-4 text-sm font-medium text-white"
            >
              在地圖上選位置
            </button>
          </div>
          {locateError && <p role="alert" className="mt-2 text-sm text-[#ffd9a8]">{locateError}</p>}
        </header>

        {state.data?.notice ? (
          <section
            role="status"
            aria-label="停收與清運異動公告"
            className="mt-4 rounded-[var(--radius)] border border-[#e8a020] bg-[#fbeed3] px-4 py-3 text-sm leading-6 text-[#6b4700] dark:bg-[#3a2c10] dark:text-[#ffd9a8]"
          >
            <p className="font-bold">清運異動公告：{state.data.notice}</p>
            <a
              href={state.data.noticeUrl || EPA_ANNOUNCEMENT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-block font-semibold underline"
            >
              查看臺南市環保局官方公告 ↗
            </a>
          </section>
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius)] bg-[var(--surface)] px-4 py-2.5 text-xs text-[var(--dim)]">
            <span>連假、颱風或臨時停收異動，請以官方公告為準</span>
            <a
              href={EPA_ANNOUNCEMENT_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[var(--accent)] underline"
            >
              臺南市環保局公告 ↗
            </a>
          </div>
        )}

        {androidNative && reminderStatus && (
          <p
            role="status"
            className="mt-3 rounded-[var(--radius)] bg-[#e7f0ea] px-4 py-2.5 text-sm font-medium text-[#0b5d43] dark:bg-[#1d2f27] dark:text-[#7fd4ae]"
          >
            {reminderStatus}
          </p>
        )}
        {androidNative && reminderError && (
          <p
            role="alert"
            className="mt-3 rounded-[var(--radius)] bg-red-100 px-4 py-2.5 text-sm font-medium text-red-800 dark:bg-red-950 dark:text-red-200"
          >
            {reminderError}
          </p>
        )}

        {pickOpen && (
          <section
            aria-label="在地圖上選位置"
            className="mt-5 rounded-[var(--radius)] bg-[var(--surface)] p-4"
          >
            <h2 className="font-bold">在地圖上選位置</h2>
            <p className="mt-1 text-sm leading-6 text-[var(--dim)]">
              直接點擊地圖任意位置即可移動選點，確認後按「查這裡附近」。
            </p>
            <p className="mt-2 text-sm font-medium" aria-live="polite">
              {pickLabel.data?.label
                ? `選點在 ${pickLabel.data.label} 附近`
                : `座標：${pickPos.lat.toFixed(5)}, ${pickPos.lng.toFixed(5)}`}
            </p>
            <div className="mt-3 overflow-hidden rounded-[var(--radius)]">
              <LeafletMap
                center={pickPos}
                zoom={pickZoom}
                markers={[
                  {
                    lat: pickPos.lat,
                    lng: pickPos.lng,
                    title: pickLabel.data?.label ?? "選點位置",
                    color: "#e8a020",
                    radius: 10,
                  },
                ]}
                selectedIndex={0}
                onMapClick={(lat, lng) => {
                  setPickPos({ lat, lng });
                  setPickZoom((z) => Math.max(z, 15));
                }}
                className="h-80 w-full"
              />
            </div>
            {pickError && <p role="alert" className="mt-2 text-sm">{pickError}</p>}
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={confirmPick}
                className="min-h-11 flex-1 rounded-[var(--radius)] bg-[#e8a020] px-4 font-bold text-[#2a1c00]"
              >
                查這裡附近
              </button>
              <button
                type="button"
                onClick={locateToPick}
                disabled={locating}
                className="min-h-11 rounded-[var(--radius)] bg-[var(--bg)] px-4 font-medium disabled:opacity-60"
              >
                {locating ? "定位中…" : "移到目前位置"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setPickPos(TAINAN_CENTER);
                  setPickZoom(13);
                }}
                className="min-h-11 rounded-[var(--radius)] bg-[var(--bg)] px-4 font-medium"
              >
                回台南市中心
              </button>
              <button
                type="button"
                onClick={() => setPickOpen(false)}
                className="min-h-11 rounded-[var(--radius)] bg-[var(--bg)] px-4 font-medium"
              >
                關閉
              </button>
            </div>
            <p className="mt-3 text-xs leading-5 text-[var(--dim)]">
              查到附近站點後，可以在頁面上方把這個位置收藏為「家」或「公司」。
            </p>
          </section>
        )}

        {!dataReady && state.isSuccess && (
          <section className="mt-6 rounded-[var(--radius)] bg-[var(--surface)] p-5">
            <h2 className="text-lg font-bold">清運點資料尚未載入</h2>
            <p className="mt-1 text-sm text-[var(--dim)]">
              按下方按鈕從臺南市政府開放資料下載全市清運點（約 1.4 萬筆），之後每週自動更新。
            </p>
            <button
              type="button"
              onClick={() => refresh.mutate()}
              disabled={refresh.isPending}
              className="mt-4 min-h-11 rounded-[var(--radius)] bg-[var(--accent)] px-5 font-semibold text-[var(--on-accent)] disabled:opacity-60"
            >
              {refresh.isPending ? "下載中…" : "下載清運點資料"}
            </button>
          </section>
        )}

        {center && dataReady && (
          <main className="mt-5">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-bold">
                {center.label} 附近
                <span className="ml-2 text-sm font-normal text-[var(--dim)]">
                  {radiusM >= 1000 ? `${radiusM / 1000} 公里` : `${radiusM} 公尺`}內
                </span>
              </h2>
              <div className="flex gap-1" role="group" aria-label="搜尋範圍">
                {[500, 800, 1500].map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRadiusM(r)}
                    aria-pressed={radiusM === r}
                    className={`min-h-9 rounded-full px-3 text-sm ${
                      radiusM === r
                        ? "bg-[var(--accent)] font-semibold text-[var(--on-accent)]"
                        : "bg-[var(--surface)] text-[var(--dim)]"
                    }`}
                  >
                    {r >= 1000 ? "1.5 公里" : `${r} 公尺`}
                  </button>
                ))}
              </div>
            </div>

            {center.precision && center.precision !== "exact" && (
              <p className="mt-3 rounded-[var(--radius)] bg-[#fbeed3] px-4 py-3 text-sm leading-6 text-[#6b4700] dark:bg-[#3a2c10] dark:text-[#ffd9a8]">
                門牌查不到精確位置，以下以「{center.precisionNote}」查詢附近站點，距離為估計值。
                {roadInfo ? `整條${roadInfo.label}的站點列在下方。` : ""}
              </p>
            )}

            <div className="mt-3 flex flex-wrap gap-1" role="group" aria-label="查看日期">
              {[0, 1, 2, 3, 4, 5, 6].map((off) => {
                const wd = ((now.weekday - 1 + off) % 7) + 1;
                const label = off === 0 ? "今天" : off === 1 ? "明天" : `週${WEEKDAY_LABEL[wd]}`;
                return (
                  <button
                    key={off}
                    type="button"
                    onClick={() => setDayOffset(off)}
                    aria-pressed={dayOffset === off}
                    className={`min-h-10 flex-1 rounded-[var(--radius)] px-2 text-sm ${
                      dayOffset === off
                        ? "bg-[#0b5d43] font-bold text-white"
                        : "bg-[var(--surface)] text-[var(--dim)]"
                    }`}
                  >
                    {label}
                    {off > 1 && <span className="block text-xs font-normal">+{off} 天</span>}
                  </button>
                );
              })}
            </div>

            {nearby.isPending && <p className="mt-6 text-[var(--dim)]">查詢附近站點中…</p>}
            {nearby.isError && (
              <p role="alert" className="mt-6 text-sm">
                查詢失敗，請稍後再試。
              </p>
            )}

            {nearby.isSuccess && stops.length === 0 && (
              <section className="mt-6 rounded-[var(--radius)] bg-[var(--surface)] p-5">
                <h3 className="font-bold">附近沒有清運站點</h3>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  {nearby.data.nearestM !== null
                    ? `最近的站點約在 ${fmtDistance(nearby.data.nearestM)} 外，可以放寬搜尋範圍再看。`
                    : "這個位置附近查不到站點，請確認地址是否在臺南市內。"}
                </p>
                {radiusM < 1500 && (
                  <button
                    type="button"
                    onClick={() => setRadiusM(1500)}
                    className="mt-3 min-h-11 rounded-[var(--radius)] bg-[var(--accent)] px-4 font-semibold text-[var(--on-accent)]"
                  >
                    放寬到 1.5 公里
                  </button>
                )}
              </section>
            )}

            {nearby.isSuccess && stops.length > 0 && dayOffset === 0 && dayRunsAll.length === 0 && (
              <section className="mt-6 rounded-[var(--radius)] bg-[var(--surface)] p-5">
                <h3 className="text-lg font-bold">
                  {todayHasService ? "今天的班次都過了" : `今天（週${WEEKDAY_LABEL[now.weekday]}）附近停收`}
                </h3>
                {nextService ? (
                  <p className="mt-2 text-sm leading-6">
                    下一次清運是
                    <strong>
                      {nextService.offset === 1 ? "明天" : `${nextService.offset} 天後（週${WEEKDAY_LABEL[nextService.weekday]}）`}
                      {" "}{fmtTime(nextService.stop.minutes)}
                    </strong>
                    ，在{nextService.stop.district}{nextService.stop.village}「{nextService.stop.location}」
                    （{fmtDistance(nextService.stop.distanceM)}，步行約 {walkMinutes(nextService.stop.distanceM)} 分鐘）。
                    那天附近共有 {nextService.count} 班。
                  </p>
                ) : (
                  <p className="mt-2 text-sm text-[var(--dim)]">附近站點近期沒有清運班次。</p>
                )}
                {nextService && (
                  <button
                    type="button"
                    onClick={() => setDayOffset(nextService.offset)}
                    className="mt-3 min-h-11 rounded-[var(--radius)] bg-[var(--accent)] px-4 font-semibold text-[var(--on-accent)]"
                  >
                    看那天的班表
                  </button>
                )}
              </section>
            )}

            {nextRun && (
              <section
                aria-label="下一班"
                className="mt-5 rounded-[var(--radius)] bg-[#0b5d43] p-5 text-white"
              >
                <p className="text-sm text-white/80">下一班・今天還剩 {dayRuns.length} 班</p>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-4">
                  <span className="text-5xl font-bold tabular-nums">{fmtTime(nextRun.minutes)}</span>
                  <span className="text-xl font-semibold text-[#ffc95e]">
                    還有 {nextRun.minutes - now.minutes} 分鐘
                  </span>
                </div>
                <p className="mt-2 leading-6">
                  {nextRun.district}{nextRun.village}「{nextRun.location}」
                  <br />
                  <span className="text-white/85">
                    距離 {fmtDistance(nextRun.distanceM)}，步行約 {walkMinutes(nextRun.distanceM)} 分鐘
                    {walkMinutes(nextRun.distanceM) > nextRun.minutes - now.minutes
                      ? "——走過去可能來不及，看下一班比較穩"
                      : "——現在出門來得及"}
                  </span>
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <a
                    href={navUrl(nextRun.lat, nextRun.lng)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-11 items-center gap-2 rounded-[var(--radius)] bg-white px-4 font-semibold text-[#0b5d43]"
                  >
                    <NavIcon /> Google 地圖導航
                  </a>
                  {androidNative && (
                    <button
                      type="button"
                      onClick={() =>
                        setReminderPickerStopId((cur) =>
                          cur === nextRun.id ? null : nextRun.id,
                        )
                      }
                      className="inline-flex min-h-11 items-center gap-1 rounded-[var(--radius)] bg-white/20 px-3 text-sm font-semibold text-white"
                    >
                      {reminderMap.has(nextRun.id)
                        ? `已設 ${reminderMap.get(nextRun.id)!.leadMinutes}分前提醒`
                        : "設到站提醒"}
                    </button>
                  )}
                  <RunBadges stop={nextRun} weekday={viewWeekday} onDark />
                </div>
                {androidNative && reminderPickerStopId === nextRun.id && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 rounded-[var(--radius)] bg-white/15 p-2.5">
                    <span className="text-xs font-medium text-white/90">提前提醒：</span>
                    {([5, 10, 15] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => handleSetReminder(nextRun, m)}
                        className={`min-h-9 rounded-full px-3 text-xs font-bold ${
                          reminderMap.get(nextRun.id)?.leadMinutes === m
                            ? "bg-[#ffc95e] text-[#2a1c00]"
                            : "bg-white text-[#0b5d43]"
                        }`}
                      >
                        {m} 分鐘
                      </button>
                    ))}
                    {reminderMap.has(nextRun.id) && (
                      <button
                        type="button"
                        onClick={() => handleCancelReminder(nextRun)}
                        className="min-h-9 rounded-full bg-red-600 px-3 text-xs font-bold text-white"
                      >
                        取消提醒
                      </button>
                    )}
                  </div>
                )}
              </section>
            )}

            {dayRunsAll.length > 0 && (
              <>
                <div className="mt-6 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="font-bold">
                    {timeRange
                      ? `此時段共 ${dayRuns.length} 班`
                      : dayOffset === 0
                        ? `今天還剩 ${dayRuns.length} 班`
                        : `${dayOffset === 1 ? "明天" : `週${WEEKDAY_LABEL[viewWeekday]}`}共 ${dayRuns.length} 班`}
                    <span className="ml-2 text-sm font-normal text-[var(--dim)]">
                      {sortBy === "distance" ? "越近越上面" : "越早越上面"}
                    </span>
                  </h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <div
                      className="flex rounded-full bg-[var(--surface)] p-1"
                      role="group"
                      aria-label="班次排序方式"
                    >
                      {(
                        [
                          ["distance", "依距離"],
                          ["time", "依時間"],
                        ] as const
                      ).map(([value, label]) => (
                        <button
                          key={value}
                          type="button"
                          onClick={() => setSortBy(value)}
                          aria-pressed={sortBy === value}
                          className={`min-h-9 rounded-full px-3.5 text-sm ${
                            sortBy === value
                              ? "bg-[var(--accent)] font-bold text-[var(--on-accent)]"
                              : "text-[var(--dim)]"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowMap((v) => !v)}
                      aria-pressed={showMap}
                      className="min-h-10 rounded-full bg-[var(--surface)] px-4 text-sm font-medium"
                    >
                      {showMap ? "隱藏地圖" : "地圖檢視"}
                    </button>
                  </div>
                </div>

                <div
                  className="mt-3 flex flex-wrap items-center gap-1.5"
                  role="group"
                  aria-label="時段篩選"
                >
                  {(
                    [
                      ["all", "全部"],
                      ["morning", "上午"],
                      ["afternoon", "下午"],
                      ["evening", "晚上"],
                      ["custom", "自訂時間"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => {
                        setTimePreset(value);
                        setListLimit(60);
                        setRoadLimit(15);
                      }}
                      aria-pressed={timePreset === value}
                      className={`min-h-9 rounded-full px-3.5 text-sm ${
                        timePreset === value
                          ? "bg-[var(--accent)] font-bold text-[var(--on-accent)]"
                          : "bg-[var(--surface)] text-[var(--dim)]"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {timePreset === "custom" && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 rounded-[var(--radius)] bg-[var(--surface)] px-3.5 py-2.5 text-sm">
                    <label className="flex items-center gap-1.5">
                      <span className="text-[var(--dim)]">開始</span>
                      <input
                        type="time"
                        value={customStart}
                        onChange={(e) => {
                          setCustomStart(e.target.value);
                          setListLimit(60);
                          setRoadLimit(15);
                        }}
                        className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-sm tabular-nums"
                      />
                    </label>
                    <span className="text-[var(--dim)]">～</span>
                    <label className="flex items-center gap-1.5">
                      <span className="text-[var(--dim)]">結束</span>
                      <input
                        type="time"
                        value={customEnd}
                        onChange={(e) => {
                          setCustomEnd(e.target.value);
                          setListLimit(60);
                          setRoadLimit(15);
                        }}
                        className="min-h-9 rounded-lg border border-[var(--border)] bg-[var(--bg)] px-2 text-sm tabular-nums"
                      />
                    </label>
                    {(customStart || customEnd) && (
                      <button
                        type="button"
                        onClick={() => {
                          setCustomStart("");
                          setCustomEnd("");
                          setListLimit(60);
                          setRoadLimit(15);
                        }}
                        className="min-h-9 rounded-full bg-[var(--bg)] px-3 text-xs font-medium text-[var(--dim)]"
                      >
                        清除
                      </button>
                    )}
                    {timeRangeInvalid && (
                      <p className="w-full text-xs text-red-600 dark:text-red-400">
                        結束時間需晚於開始時間，目前尚未套用篩選。
                      </p>
                    )}
                  </div>
                )}

                {dayRuns.length === 0 ? (
                  <section className="mt-3 rounded-[var(--radius)] bg-[var(--surface)] p-5">
                    <h4 className="font-bold">此時段沒有班次</h4>
                    <p className="mt-1 text-sm text-[var(--dim)]">
                      {timeRange
                        ? `${fmtTime(timeRange.start)}～${fmtTime(timeRange.end)} 沒有符合的垃圾車，試試其他時段或放寬範圍。`
                        : "換個時段看看。"}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setTimePreset("all");
                        setCustomStart("");
                        setCustomEnd("");
                        setListLimit(60);
                        setRoadLimit(15);
                      }}
                      className="mt-3 min-h-10 rounded-full bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--on-accent)]"
                    >
                      清除篩選
                    </button>
                  </section>
                ) : (
                  <>

                {showMap && (
                  <div className="mt-3 overflow-hidden rounded-[var(--radius)]">
                    <LeafletMap
                      center={{ lat: center.lat, lng: center.lng }}
                      zoom={radiusM >= 1500 ? 14 : 15}
                      markers={mapMarkers}
                      selectedIndex={selectedIndex !== null && selectedIndex >= 0 ? selectedIndex : null}
                      onSelectMarker={(i) => {
                        const stop = dayRuns[i];
                        if (stop) selectStop(stop, true);
                      }}
                      className="h-80 w-full"
                    />
                  </div>
                )}

                <ul className="mt-3 divide-y divide-[var(--border)] rounded-[var(--radius)] bg-[var(--surface)]">
                  {dayRuns.slice(0, listLimit).map((stop) => (
                    <li
                      key={stop.id}
                      ref={(el) => {
                        if (el) rowRefs.current.set(stop.id, el);
                        else rowRefs.current.delete(stop.id);
                      }}
                      className={selectedId === stop.id ? "bg-[#e7f0ea] dark:bg-[#1d2f27]" : undefined}
                    >
                      <div className="flex items-center gap-3 px-4 py-3">
                        <button
                          type="button"
                          onClick={() => selectStop(stop, false)}
                          className="min-w-0 flex-1 text-left"
                          aria-label={`選取 ${fmtTime(stop.minutes)} ${stop.location}`}
                        >
                          <span className="flex flex-wrap items-baseline gap-x-2">
                            <span className="text-xl font-bold tabular-nums">{fmtTime(stop.minutes)}</span>
                            {dayOffset === 0 && (
                              <span className="text-sm font-medium text-[#b97a08] dark:text-[#ffc95e]">
                                還有 {stop.minutes - now.minutes} 分鐘
                              </span>
                            )}
                            <RunBadges stop={stop} weekday={viewWeekday} />
                          </span>
                          <span className="mt-0.5 block text-sm leading-5">
                            {stop.district}{stop.village}・{stop.location}
                          </span>
                          <span className="block text-xs text-[var(--dim)]">
                            {fmtDistance(stop.distanceM)}・步行約 {walkMinutes(stop.distanceM)} 分鐘（估計）
                          </span>
                        </button>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {androidNative && (
                            <button
                              type="button"
                              onClick={() =>
                                setReminderPickerStopId((cur) =>
                                  cur === stop.id ? null : stop.id,
                                )
                              }
                              aria-label={`設定 ${stop.location} 到站提醒`}
                              className={`min-h-11 rounded-full px-3 text-xs font-semibold ${
                                reminderMap.has(stop.id)
                                  ? "bg-[#fbeed3] text-[#8a5a00] dark:bg-[#3a2c10] dark:text-[#ffc95e]"
                                  : "bg-[var(--bg)] text-[var(--dim)]"
                              }`}
                            >
                              {reminderMap.has(stop.id)
                                ? `${reminderMap.get(stop.id)!.leadMinutes}分前`
                                : "提醒"}
                            </button>
                          )}
                          <a
                            href={navUrl(stop.lat, stop.lng)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`用 Google 地圖導航到 ${stop.location}`}
                            className="flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-[#e7f0ea] px-3 text-sm font-semibold text-[#0b5d43] dark:bg-[#1d2f27] dark:text-[#7fd4ae]"
                          >
                            <NavIcon /> 導航
                          </a>
                        </div>
                      </div>
                      {androidNative && reminderPickerStopId === stop.id && (
                        <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] px-4 py-2.5">
                          <span className="text-xs text-[var(--dim)]">到站前提醒：</span>
                          {([5, 10, 15] as const).map((m) => (
                            <button
                              key={m}
                              type="button"
                              onClick={() => handleSetReminder(stop, m)}
                              className={`min-h-9 rounded-full px-3 text-xs font-semibold ${
                                reminderMap.get(stop.id)?.leadMinutes === m
                                  ? "bg-[var(--accent)] text-[var(--on-accent)]"
                                  : "bg-[var(--bg)] text-[var(--text)]"
                              }`}
                            >
                              {m} 分鐘
                            </button>
                          ))}
                          {reminderMap.has(stop.id) && (
                            <button
                              type="button"
                              onClick={() => handleCancelReminder(stop)}
                              className="min-h-9 rounded-full bg-red-600 px-3 text-xs font-semibold text-white"
                            >
                              取消
                            </button>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
                {dayRuns.length > listLimit && (
                  <button
                    type="button"
                    onClick={() => setListLimit((n) => n + 120)}
                    className="mt-3 min-h-11 w-full rounded-[var(--radius)] bg-[var(--surface)] font-medium"
                  >
                    顯示更多班次（還有 {dayRuns.length - listLimit} 班）
                  </button>
                )}
                <p className="mt-2 text-xs leading-5 text-[var(--dim)]">
                  表定時間會因路況與清運量誤差幾分鐘，建議提早 5 分鐘到站點等候。步行時間為直線距離估計，實際路線以導航為準。
                </p>
                  </>
                )}
              </>
            )}

            {dayOffset !== 0 && nearby.isSuccess && stops.length > 0 && dayRunsAll.length === 0 && (
              <section className="mt-6 rounded-[var(--radius)] bg-[var(--surface)] p-5">
                <h3 className="font-bold">
                  {dayOffset === 1 ? "明天" : `週${WEEKDAY_LABEL[viewWeekday]}`}附近停收
                </h3>
                <p className="mt-1 text-sm text-[var(--dim)]">
                  附近站點那天沒有清運班次，換一天看看。
                </p>
              </section>
            )}

            {roadInfo && center.precision && center.precision !== "exact" && (() => {
              const roadDayRuns = roadInfo.stops
                .filter((s) => s.garbageDays.includes(String(viewWeekday)))
                .filter((s) => dayOffset !== 0 || s.minutes >= now.minutes)
                .filter((s) => !timeRange || (s.minutes >= timeRange.start && s.minutes <= timeRange.end))
                .map((s) => ({
                  ...s,
                  distanceM: haversineM(center.lat, center.lng, s.lat, s.lng),
                }))
                .sort((a, b) =>
                  sortBy === "distance"
                    ? a.distanceM - b.distanceM || a.minutes - b.minutes
                    : a.minutes - b.minutes || a.distanceM - b.distanceM,
                );
              const dayName =
                dayOffset === 0 ? "今天還剩" : dayOffset === 1 ? "明天" : `週${WEEKDAY_LABEL[viewWeekday]}`;
              return (
                <section className="mt-8" aria-label={`${roadInfo.label}上的站點`}>
                  <h3 className="font-bold">
                    {roadInfo.label}上的站點
                    <span className="ml-2 text-sm font-normal text-[var(--dim)]">
                      {dayName} {roadDayRuns.length} 班・
                      {sortBy === "distance" ? "依距離排序，越近越上面" : "依時間排序，越早越上面"}
                    </span>
                  </h3>
                  {roadDayRuns.length === 0 ? (
                    <p className="mt-2 text-sm text-[var(--dim)]">
                      {dayOffset === 0
                        ? "這條路段今天的班次都過了，換一天看看。"
                        : "這條路段那天沒有清運班次，換一天看看。"}
                    </p>
                  ) : (
                    <>
                      <ul className="mt-3 divide-y divide-[var(--border)] rounded-[var(--radius)] bg-[var(--surface)]">
                        {roadDayRuns.slice(0, roadLimit).map((stop) => (
                          <li key={stop.id} className="flex items-center gap-3 px-4 py-3">
                            <div className="min-w-0 flex-1">
                              <span className="flex flex-wrap items-baseline gap-x-2">
                                <span className="text-xl font-bold tabular-nums">
                                  {fmtTime(stop.minutes)}
                                </span>
                                {dayOffset === 0 && (
                                  <span className="text-sm font-medium text-[#b97a08] dark:text-[#ffc95e]">
                                    還有 {stop.minutes - now.minutes} 分鐘
                                  </span>
                                )}
                                <RunBadges stop={stop} weekday={viewWeekday} />
                              </span>
                              <span className="mt-0.5 block text-sm leading-5">
                                {stop.district}{stop.village}・{stop.location}
                              </span>
                              <span className="block text-xs text-[var(--dim)]">
                                {fmtDistance(stop.distanceM)}・步行約 {walkMinutes(stop.distanceM)} 分鐘（估計）
                              </span>
                            </div>
                            <a
                              href={navUrl(stop.lat, stop.lng)}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`用 Google 地圖導航到 ${stop.location}`}
                              className="flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-[#e7f0ea] px-3 text-sm font-semibold text-[#0b5d43] dark:bg-[#1d2f27] dark:text-[#7fd4ae]"
                            >
                              <NavIcon /> 導航
                            </a>
                          </li>
                        ))}
                      </ul>
                      {roadDayRuns.length > roadLimit && (
                        <button
                          type="button"
                          onClick={() => setRoadLimit((n) => n + 30)}
                          className="mt-3 min-h-11 w-full rounded-[var(--radius)] bg-[var(--surface)] font-medium"
                        >
                          顯示更多站點（還有 {roadDayRuns.length - roadLimit} 班）
                        </button>
                      )}
                    </>
                  )}
                </section>
              );
            })()}
          </main>
        )}

        {!center && dataReady && (
          <section className="mt-6 rounded-[var(--radius)] bg-[var(--surface)] p-5">
            <h2 className="font-bold">怎麼查</h2>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm leading-6 text-[var(--dim)]">
              <li>在上方輸入住址，含門牌號碼也可以（或按「用目前位置」「在地圖上選位置」）。</li>
              <li>立刻看到附近今天還剩哪幾班、還有幾分鐘、走過去多久。</li>
              <li>在頁面上方收藏「家」「公司」，下次打開點一下就查。</li>
            </ol>
            <p className="mt-3 text-sm text-[var(--dim)]">
              全市 {state.data?.stopCount.toLocaleString()} 個清運站點，週日多數路線停收。
            </p>
          </section>
        )}

        {dataReady && (
          <section className="mt-8">
            <h2 className="font-bold">依行政區／路名搜尋站點</h2>
            <form
              className="mt-3 flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                setSearchArgs({ keyword: keyword.trim(), district });
              }}
            >
              <label className="sr-only" htmlFor="district">行政區</label>
              <select
                id="district"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="min-h-11 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3"
              >
                <option value="">全部行政區</option>
                {(state.data?.districts ?? []).map((d) => (
                  <option key={d} value={d}>{d}</option>
                ))}
              </select>
              <label className="sr-only" htmlFor="keyword">里別或路名關鍵字</label>
              <input
                id="keyword"
                type="text"
                maxLength={60}
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                placeholder="里別或路名，例如：中華東路"
                className="min-h-11 min-w-40 flex-1 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-3"
              />
              <button
                type="submit"
                className="min-h-11 rounded-[var(--radius)] bg-[var(--accent)] px-4 font-semibold text-[var(--on-accent)]"
              >
                搜尋
              </button>
            </form>

            {search.isPending && searchArgs && (
              <p className="mt-4 text-[var(--dim)]">搜尋中…</p>
            )}
            {search.isSuccess && searchArgs && (
              <>
                <p className="mt-4 text-sm text-[var(--dim)]">
                  找到 {search.data.stops.length} 個站點
                  {search.data.truncated ? "（只顯示前 200 個，請縮小範圍）" : ""}
                </p>
                <ul className="mt-2 divide-y divide-[var(--border)] rounded-[var(--radius)] bg-[var(--surface)]">
                  {search.data.stops.map((stop) => (
                    <li key={stop.id} className="flex items-center gap-3 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <span className="text-lg font-bold tabular-nums">{fmtTime(stop.minutes)}</span>
                        <span className="ml-2 text-sm">
                          {stop.district}{stop.village}・{stop.location}
                        </span>
                        <span className="block text-xs text-[var(--dim)]">
                          垃圾：週{daysLabel(stop.garbageDays)}
                          {stop.recycleDays ? `・回收：週${daysLabel(stop.recycleDays)}` : "・無回收班次"}
                        </span>
                      </div>
                      <a
                        href={navUrl(stop.lat, stop.lng)}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`用 Google 地圖導航到 ${stop.location}`}
                        className="flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-[#e7f0ea] px-3 text-sm font-semibold text-[#0b5d43] dark:bg-[#1d2f27] dark:text-[#7fd4ae]"
                      >
                        <NavIcon /> 導航
                      </a>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        )}

        {androidNative && reminders.length > 0 && (
          <section className="mt-8" aria-label="已設定的到站提醒">
            <h2 className="font-bold">已設定的到站提醒（{reminders.length} 站）</h2>
            <ul className="mt-3 divide-y divide-[var(--border)] rounded-[var(--radius)] bg-[var(--surface)]">
              {reminders.map((r) => (
                <li key={r.stopId} className="flex items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <span className="font-bold tabular-nums">{fmtTime(r.stopMinutes)}</span>
                    <span className="ml-2 rounded-full bg-[#fbeed3] px-2 py-0.5 text-xs font-semibold text-[#8a5a00] dark:bg-[#3a2c10] dark:text-[#ffc95e]">
                      提前 {r.leadMinutes} 分鐘
                    </span>
                    <span className="mt-0.5 block text-sm">
                      {r.district}{r.village}・{r.location}
                    </span>
                    <span className="block text-xs text-[var(--dim)]">
                      週{daysLabel(r.garbageDays)}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      handleCancelReminder({
                        id: r.stopId,
                        location: r.location,
                        garbageDays: r.garbageDays,
                      })
                    }
                    className="min-h-10 shrink-0 rounded-full bg-[var(--bg)] px-3 text-xs font-semibold text-red-600 dark:text-red-400"
                  >
                    取消提醒
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <RecycleGuide />

        <footer className="mt-10 border-t border-[var(--border)] pt-4 text-xs leading-5 text-[var(--dim)]">
          <p>
            資料來源：
            <a
              href="https://data.tainan.gov.tw/DataSet/Detail/57aaa860-bb03-43c2-a797-73971d6cc73d"
              target="_blank"
              rel="noopener noreferrer"
              className="underline"
            >
              臺南市垃圾清運點資料
            </a>
            （{state.data?.sourceLabel ?? "臺南市政府資料開放平台"}）
            {state.data?.sourceUpdatedAt
              ? `・資料更新 ${new Date(state.data.sourceUpdatedAt).toLocaleDateString("zh-TW", { timeZone: "Asia/Taipei" })}`
              : ""}
            。地址定位 © OpenStreetMap contributors。
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-3">
            <span>
              {refresh.isPending
                ? "更新清運點資料中…"
                : state.data?.lastRefreshAt
                  ? `清運點資料最後更新：${new Date(state.data.lastRefreshAt).toLocaleString("zh-TW", { timeZone: "Asia/Taipei" })}`
                  : "尚未執行首次資料同步"}
            </span>
            <button
              type="button"
              onClick={() => refresh.mutate()}
              disabled={refresh.isPending}
              className="min-h-9 rounded-full bg-[var(--surface)] px-3 font-medium disabled:opacity-60"
            >
              立即更新資料
            </button>
          </div>
          {state.data?.lastRefreshError && (
            <p className="mt-1 text-red-600 dark:text-red-400">
              上次更新發生錯誤：{state.data.lastRefreshError}
            </p>
          )}
          <p className="mt-2">版本：{appVersion}</p>
        </footer>
      </div>
    </div>
  );
}

function RunBadges({
  stop,
  weekday,
  onDark,
}: {
  stop: { recycleDays: string };
  weekday: number;
  onDark?: boolean;
}) {
  const recycling = stop.recycleDays.includes(String(weekday));
  return (
    <span className="inline-flex gap-1 align-middle">
      <span
        className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
          onDark ? "bg-white/20 text-white" : "bg-[#e7f0ea] text-[#0b5d43] dark:bg-[#1d2f27] dark:text-[#7fd4ae]"
        }`}
      >
        垃圾
      </span>
      {recycling && (
        <span className="rounded-full bg-[#fbeed3] px-2 py-0.5 text-xs font-semibold text-[#8a5a00] dark:bg-[#3a2c10] dark:text-[#ffc95e]">
          回收
        </span>
      )}
    </span>
  );
}
