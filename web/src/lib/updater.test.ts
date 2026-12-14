import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchRemoteVersion } from "./updater";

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
