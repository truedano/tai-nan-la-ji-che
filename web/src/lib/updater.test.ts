import { afterEach, describe, expect, it, vi } from "vitest";
import {
  detectPlatformLabel,
  fetchRemoteVersion,
  formatAppVersion,
  isStandalonePwa,
  shouldEnablePwaSw,
  unregisterServiceWorkers,
} from "./updater";

describe("isStandalonePwa", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns true when display-mode is standalone", () => {
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: true }));
    expect(isStandalonePwa()).toBe(true);
  });

  it("returns false when not in standalone mode", () => {
    vi.stubGlobal("matchMedia", vi.fn().mockReturnValue({ matches: false }));
    expect(isStandalonePwa()).toBe(false);
  });
});

describe("fetchRemoteVersion", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("parses valid version.json manifest", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          versionCode: 12,
          versionName: "1.2.0",
          apkUrl: "https://github.com/org/repo/releases/download/v1.2.0/app.apk",
          releaseNotes: "修正定位",
        }),
      }),
    );

    const res = await fetchRemoteVersion();
    expect(res).toEqual({
      versionCode: 12,
      versionName: "1.2.0",
      apkUrl: "https://github.com/org/repo/releases/download/v1.2.0/app.apk",
      releaseNotes: "修正定位",
    });
  });

  it("returns null on network error or malformed manifest", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await fetchRemoteVersion()).toBeNull();

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ versionName: "1.0.0" }),
      }),
    );
    expect(await fetchRemoteVersion()).toBeNull();
  });
});

describe("formatAppVersion", () => {
  it("formats web version with v prefix without duplicating it", () => {
    expect(formatAppVersion("1.0.0")).toBe("v1.0.0");
    expect(formatAppVersion("v1.2.3")).toBe("v1.2.3");
  });

  it("includes versionCode or build id when provided", () => {
    expect(formatAppVersion("1.2.0", 12)).toBe("v1.2.0 (12)");
    expect(formatAppVersion("v1.2.0", 12)).toBe("v1.2.0 (12)");
    expect(formatAppVersion("1.0.0", "a1b2c3d")).toBe("v1.0.0 (a1b2c3d)");
    expect(formatAppVersion("1.0.0", "")).toBe("v1.0.0");
  });

  it("includes platform label when provided", () => {
    expect(formatAppVersion("1.0.0", 12, "Android")).toBe("Android v1.0.0 (12)");
    expect(formatAppVersion("1.0.0", "a1b2c3d", "iOS PWA")).toBe("iOS PWA v1.0.0 (a1b2c3d)");
    expect(formatAppVersion("1.0.0", undefined, "Web")).toBe("Web v1.0.0");
  });

  it("falls back to dev when versionName is empty", () => {
    expect(formatAppVersion("")).toBe("dev");
  });
});

describe("detectPlatformLabel", () => {
  it("detects native Android and iOS", () => {
    expect(detectPlatformLabel({ isNative: true, platform: "android", isStandalone: false, userAgent: "" })).toBe(
      "Android",
    );
    expect(detectPlatformLabel({ isNative: true, platform: "ios", isStandalone: false, userAgent: "" })).toBe("iOS");
  });

  it("detects standalone PWA on iOS and other platforms", () => {
    expect(
      detectPlatformLabel({
        isNative: false,
        platform: "web",
        isStandalone: true,
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
      }),
    ).toBe("iOS PWA");
    expect(
      detectPlatformLabel({
        isNative: false,
        platform: "web",
        isStandalone: true,
        userAgent: "Mozilla/5.0 (Linux; Android 14)",
      }),
    ).toBe("PWA");
  });

  it("falls back to Web for regular browsers", () => {
    expect(
      detectPlatformLabel({
        isNative: false,
        platform: "web",
        isStandalone: false,
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
      }),
    ).toBe("Web");
  });
});

describe("shouldEnablePwaSw & unregisterServiceWorkers", () => {
  it("disables PWA service worker on native platforms", () => {
    expect(shouldEnablePwaSw(true)).toBe(false);
    expect(shouldEnablePwaSw(false)).toBe(true);
  });

  it("unregisters all existing service worker registrations", async () => {
    const unregisterA = vi.fn().mockResolvedValue(true);
    const unregisterB = vi.fn().mockResolvedValue(true);
    const count = await unregisterServiceWorkers({
      getRegistrations: vi
        .fn()
        .mockResolvedValue([{ unregister: unregisterA }, { unregister: unregisterB }]),
    });
    expect(count).toBe(2);
    expect(unregisterA).toHaveBeenCalledTimes(1);
    expect(unregisterB).toHaveBeenCalledTimes(1);
  });

  it("returns 0 safely when serviceWorker is unavailable or rejects", async () => {
    expect(await unregisterServiceWorkers(undefined)).toBe(0);
    expect(
      await unregisterServiceWorkers({
        getRegistrations: vi.fn().mockRejectedValue(new Error("not allowed")),
      }),
    ).toBe(0);
  });
});
