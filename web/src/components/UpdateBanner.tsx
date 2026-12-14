import { useEffect, useState } from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import {
  ApkUpdater,
  fetchRemoteVersion,
  isAndroidNative,
  isIosSafariNotStandalone,
  type RemoteVersionManifest,
} from "../lib/updater";

const IOS_HINT_DISMISSED_KEY = "tainan-trash:ios-a2hs-dismissed";

export function UpdateBanner() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  const [apkUpdate, setApkUpdate] = useState<RemoteVersionManifest | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [apkError, setApkError] = useState<string | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);

  useEffect(() => {
    if (isIosSafariNotStandalone() && !localStorage.getItem(IOS_HINT_DISMISSED_KEY)) {
      setShowIosHint(true);
    }
  }, []);

  useEffect(() => {
    if (!isAndroidNative()) return;
    let active = true;
    (async () => {
      try {
        const [current, remote] = await Promise.all([
          ApkUpdater.getAppVersion(),
          fetchRemoteVersion(),
        ]);
        if (!active || !remote || !remote.apkUrl) return;
        if (remote.versionCode > current.versionCode) {
          setApkUpdate(remote);
        }
      } catch {
        // Ignore version check failure silently
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function handleApkInstall() {
    if (!apkUpdate?.apkUrl || downloading) return;
    setDownloading(true);
    setApkError(null);
    setProgress(0);
    let listener: { remove: () => Promise<void> } | null = null;
    try {
      listener = await ApkUpdater.addListener("downloadProgress", (info) => {
        setProgress(info.progress);
      });
      await ApkUpdater.downloadAndInstall({ url: apkUpdate.apkUrl });
    } catch (err) {
      setApkError(err instanceof Error ? err.message : "下載更新失敗，請稍後再試");
    } finally {
      setDownloading(false);
      await listener?.remove();
    }
  }

  return (
    <>
      {needRefresh && (
        <div className="fixed inset-x-3 bottom-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-[var(--radius)] border border-[var(--accent)] bg-[var(--surface)] px-4 py-3 shadow-lg">
          <div className="min-w-0">
            <p className="text-sm font-bold">發現網頁新版本</p>
            <p className="text-xs text-[var(--dim)]">點擊更新即可套用最新功能與修正</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setNeedRefresh(false)}
              className="rounded-lg border border-[var(--border)] px-2.5 py-1.5 text-xs"
            >
              稍後
            </button>
            <button
              type="button"
              onClick={() => updateServiceWorker(true)}
              className="rounded-lg bg-[var(--accent)] px-3 py-1.5 text-xs font-bold text-[var(--on-accent)]"
            >
              立即更新
            </button>
          </div>
        </div>
      )}

      {apkUpdate && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/45 p-3 sm:items-center">
          <div className="w-full max-w-md rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] p-4 shadow-xl">
            <p className="text-base font-bold">
              發現新版 Android App（v{apkUpdate.versionName}）
            </p>
            {apkUpdate.releaseNotes && (
              <p className="mt-1.5 whitespace-pre-line text-sm text-[var(--dim)]">
                {apkUpdate.releaseNotes}
              </p>
            )}
            {downloading && (
              <div className="mt-3">
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--border)]">
                  <div
                    className="h-full bg-[var(--accent)] transition-all"
                    style={{ width: `${progress ?? 0}%` }}
                  />
                </div>
                <p className="mt-1 text-xs text-[var(--dim)]">
                  下載安裝檔中… {progress !== null ? `${progress}%` : ""}
                </p>
              </div>
            )}
            {apkError && (
              <p className="mt-2 text-xs text-red-600 dark:text-red-400">{apkError}</p>
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={downloading}
                onClick={() => setApkUpdate(null)}
                className="rounded-lg border border-[var(--border)] px-3 py-2 text-sm disabled:opacity-50"
              >
                稍後再說
              </button>
              <button
                type="button"
                disabled={downloading}
                onClick={handleApkInstall}
                className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-bold text-[var(--on-accent)] disabled:opacity-50"
              >
                {downloading ? "下載中…" : "立即下載並安裝"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showIosHint && !needRefresh && (
        <div className="fixed inset-x-3 bottom-4 z-40 mx-auto flex max-w-md items-center justify-between gap-3 rounded-[var(--radius)] border border-[var(--border)] bg-[var(--surface)] px-4 py-3 shadow-lg">
          <p className="text-xs leading-relaxed text-[var(--text)]">
            💡 iPhone 可點 Safari 下方「<strong>分享</strong>」→「<strong>加入主畫面</strong>」，像 App 一樣一鍵開啟。
          </p>
          <button
            type="button"
            onClick={() => {
              localStorage.setItem(IOS_HINT_DISMISSED_KEY, "1");
              setShowIosHint(false);
            }}
            className="shrink-0 rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--dim)]"
          >
            知道了
          </button>
        </div>
      )}
    </>
  );
}
