import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export interface AppVersionInfo {
  versionCode: number;
  versionName: string;
}

export interface RemoteVersionManifest {
  versionCode: number;
  versionName: string;
  apkUrl: string;
  releaseNotes?: string;
}

interface ApkUpdaterPlugin {
  getAppVersion(): Promise<AppVersionInfo>;
  downloadAndInstall(options: { url: string }): Promise<void>;
  addListener(
    eventName: "downloadProgress",
    listenerFunc: (info: { progress: number }) => void,
  ): Promise<PluginListenerHandle>;
}

export const ApkUpdater = registerPlugin<ApkUpdaterPlugin>("ApkUpdater");

export function isAndroidNative(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

export interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export function isStandalonePwa(): boolean {
  if (typeof window === "undefined") return false;
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    Boolean((window.navigator as { standalone?: boolean }).standalone)
  );
}

export function isIosSafariNotStandalone(): boolean {
  if (typeof window === "undefined" || Capacitor.isNativePlatform()) return false;
  const ua = window.navigator.userAgent;
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  return isIos && !isStandalonePwa();
}

const UPDATE_BASE = (import.meta.env.VITE_UPDATE_BASE ?? "").replace(/\/+$/, "");

export async function fetchRemoteVersion(): Promise<RemoteVersionManifest | null> {
  try {
    const res = await fetch(`${UPDATE_BASE}/version.json?t=${Date.now()}`, {
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<RemoteVersionManifest>;
    if (
      typeof data.versionCode !== "number" ||
      typeof data.versionName !== "string" ||
      typeof data.apkUrl !== "string"
    ) {
      return null;
    }
    return {
      versionCode: data.versionCode,
      versionName: data.versionName,
      apkUrl: data.apkUrl,
      releaseNotes: data.releaseNotes,
    };
  } catch {
    return null;
  }
}

export interface PlatformEnv {
  isNative: boolean;
  platform: string;
  isStandalone: boolean;
  userAgent: string;
}

export function detectPlatformLabel(env?: PlatformEnv): string {
  const resolved: PlatformEnv = env ?? {
    isNative: Capacitor.isNativePlatform(),
    platform: Capacitor.getPlatform(),
    isStandalone:
      typeof window !== "undefined" &&
      (window.matchMedia("(display-mode: standalone)").matches ||
        Boolean((window.navigator as { standalone?: boolean }).standalone)),
    userAgent: typeof window !== "undefined" ? window.navigator.userAgent : "",
  };

  if (resolved.isNative) {
    if (resolved.platform === "android") return "Android";
    if (resolved.platform === "ios") return "iOS";
    return resolved.platform;
  }
  if (resolved.isStandalone) {
    return /iPhone|iPad|iPod/i.test(resolved.userAgent) ? "iOS PWA" : "PWA";
  }
  return "Web";
}

export function formatAppVersion(
  versionName: string,
  buildId?: number | string,
  platformLabel?: string,
): string {
  const trimmed = versionName.trim();
  if (!trimmed) return "dev";
  const normalized = trimmed.startsWith("v") ? trimmed : `v${trimmed}`;
  const buildText =
    typeof buildId === "number"
      ? buildId > 0
        ? String(buildId)
        : ""
      : (buildId ?? "").trim();
  const base = buildText ? `${normalized} (${buildText})` : normalized;
  return platformLabel ? `${platformLabel} ${base}` : base;
}

export function shouldEnablePwaSw(isNative: boolean): boolean {
  return !isNative;
}

export async function unregisterServiceWorkers(
  sw?: { getRegistrations(): Promise<ArrayLike<{ unregister(): Promise<boolean> }>> },
): Promise<number> {
  if (!sw) return 0;
  try {
    const registrations = await sw.getRegistrations();
    const results = await Promise.all(
      Array.from(registrations, (reg) => reg.unregister().catch(() => false)),
    );
    return results.filter(Boolean).length;
  } catch {
    return 0;
  }
}
