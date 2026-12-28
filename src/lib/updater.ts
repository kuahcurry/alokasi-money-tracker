import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";
import { APP_VERSION } from "./version";

export interface NativeBuildInfo {
  isDebugBuild: boolean;
  canInstallPackages: boolean;
  versionName?: string;
}

export interface ApkDownloadProgress {
  progress: number;
  downloadedBytes: number;
  totalBytes: number;
}

export interface SharedReceiptPayload {
  dataUrl: string;
  base64: string;
  mimeType: string;
  receivedAt: number;
}

export type ApkInstallStatus =
  | "installer_opened"
  | "permission_required"
  | "fallback_browser";

interface AppUpdaterPlugin {
  getBuildInfo(): Promise<NativeBuildInfo>;
  openInstallPermissionSettings(): Promise<{ opened: boolean }>;
  consumePendingSharedReceipt(): Promise<{ receipt?: SharedReceiptPayload | null }>;
  shareBackupToDrive(options: {
    json: string;
    filename: string;
  }): Promise<{ shared: boolean }>;
  downloadAndInstall(options: { url: string }): Promise<{
    status: "installer_opened" | "permission_required";
  }>;
  addListener(
    eventName: "downloadProgress",
    listenerFunc: (progress: ApkDownloadProgress) => void
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: "sharedReceipt",
    listenerFunc: (receipt: SharedReceiptPayload) => void
  ): Promise<PluginListenerHandle>;
}

const AppUpdater = registerPlugin<AppUpdaterPlugin>("AppUpdater");

export function isAllowedUpdateUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === "github.com" ||
      host.endsWith(".github.com") ||
      host.endsWith(".githubusercontent.com")
    );
  } catch {
    return false;
  }
}

export async function getNativeBuildInfo(): Promise<NativeBuildInfo | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    return await AppUpdater.getBuildInfo();
  } catch {
    return null;
  }
}

export async function getInstalledAppVersion(): Promise<string> {
  const info = await getNativeBuildInfo();
  const nativeVer = info?.versionName?.trim();
  return nativeVer || APP_VERSION;
}

export async function consumePendingSharedReceipt(): Promise<SharedReceiptPayload | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const res = await AppUpdater.consumePendingSharedReceipt();
    return res?.receipt?.base64 ? res.receipt : null;
  } catch {
    return null;
  }
}

export async function onSharedReceipt(
  listener: (receipt: SharedReceiptPayload) => void
): Promise<() => void> {
  if (!Capacitor.isNativePlatform()) return () => {};
  try {
    const handle = await AppUpdater.addListener("sharedReceipt", (receipt) => {
      if (receipt?.base64) {
        listener(receipt);
      }
    });
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}

export async function shareBackupToGoogleDrive(
  json: string,
  filename: string
): Promise<"shared" | "downloaded"> {
  if (Capacitor.isNativePlatform()) {
    try {
      await AppUpdater.shareBackupToDrive({ json, filename });
      return "shared";
    } catch {
      // Fallback to browser download if native bridge unavailable
    }
  }

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      const file = new File([json], filename, { type: "application/json" });
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: "Alokasi Backup",
        });
        return "shared";
      }
    } catch {
      // User cancelled or file sharing unsupported; fallback below
    }
  }

  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  return "downloaded";
}

export async function openAndroidInstallSettings(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await AppUpdater.openInstallPermissionSettings();
  } catch {
    // Older APKs without AppUpdater plugin ignore gracefully
  }
}

export async function downloadAndInstallApk(
  apkUrl: string,
  onProgress?: (progress: ApkDownloadProgress) => void
): Promise<ApkInstallStatus> {
  if (!isAllowedUpdateUrl(apkUrl)) {
    throw new Error("Blocked update download URL (must be HTTPS on GitHub)");
  }

  if (!Capacitor.isNativePlatform()) {
    window.open(apkUrl, "_blank", "noopener,noreferrer");
    return "fallback_browser";
  }

  let listener: PluginListenerHandle | null = null;
  try {
    if (onProgress) {
      listener = await AppUpdater.addListener("downloadProgress", onProgress);
    }
    const res = await AppUpdater.downloadAndInstall({ url: apkUrl });
    return res.status;
  } catch (err) {
    const msg = err instanceof Error ? err.message.toLowerCase() : "";
    if (
      msg.includes("not implemented") ||
      msg.includes("unimplemented") ||
      msg.includes("does not exist")
    ) {
      window.open(apkUrl, "_blank", "noopener,noreferrer");
      return "fallback_browser";
    }
    throw err;
  } finally {
    await listener?.remove();
  }
}

export interface ApkUpdateInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  apkUrl: string | null;
  windowsExeUrl: string | null;
  releaseUrl: string;
  publishedAt: string;
  notes: string;
}

type FetchFn = typeof fetch;

function parseSemverParts(raw: string): number[] {
  const clean = raw.trim().replace(/^v/i, "").split("-")[0];
  return clean.split(".").map((part) => Number.parseInt(part, 10) || 0);
}

export function compareSemver(current: string, latest: string): number {
  const a = parseSemverParts(current);
  const b = parseSemverParts(latest);
  const len = Math.max(a.length, b.length, 3);
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av < bv) return -1;
    if (av > bv) return 1;
  }
  return 0;
}

interface GitHubReleaseAsset {
  name: string;
  browser_download_url: string;
}

interface GitHubReleaseResponse {
  tag_name: string;
  html_url: string;
  published_at: string;
  body?: string;
  assets?: GitHubReleaseAsset[];
}

export async function checkForApkUpdate(
  repo: string,
  currentVersion: string = APP_VERSION,
  fetchImpl: FetchFn = fetch
): Promise<ApkUpdateInfo> {
  const res = await fetchImpl(
    `https://api.github.com/repos/${repo}/releases/latest`,
    {
      method: "GET",
      headers: {
        Accept: "application/vnd.github+json",
      },
    }
  );

  if (res.status === 404) {
    return {
      hasUpdate: false,
      currentVersion,
      latestVersion: currentVersion,
      apkUrl: null,
      windowsExeUrl: null,
      releaseUrl: `https://github.com/${repo}/releases`,
      publishedAt: "",
      notes: "",
    };
  }

  if (!res.ok) {
    throw new Error(`Could not check updates (${res.status})`);
  }

  const data = (await res.json()) as GitHubReleaseResponse;
  const latestVersion = data.tag_name.replace(/^v/i, "");
  const apkAsset =
    data.assets?.find((a) => a.name.toLowerCase().endsWith(".apk")) ?? null;
  const exeAsset =
    data.assets?.find((a) => a.name.toLowerCase().endsWith(".exe")) ?? null;

  return {
    hasUpdate: compareSemver(currentVersion, latestVersion) < 0,
    currentVersion,
    latestVersion,
    apkUrl: apkAsset?.browser_download_url ?? null,
    windowsExeUrl: exeAsset?.browser_download_url ?? null,
    releaseUrl: data.html_url,
    publishedAt: data.published_at,
    notes: data.body ?? "",
  };
}
