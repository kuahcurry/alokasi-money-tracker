import { APP_VERSION } from "./version";

export interface ApkUpdateInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  apkUrl: string | null;
  releaseUrl: string;
  publishedAt: string;
  notes: string;
}

type FetchFn = typeof fetch;

function parseSemverParts(raw: string): [number, number, number] {
  const clean = raw.trim().replace(/^v/i, "").split("-")[0];
  const [maj = "0", min = "0", pat = "0"] = clean.split(".");
  return [
    Number.parseInt(maj, 10) || 0,
    Number.parseInt(min, 10) || 0,
    Number.parseInt(pat, 10) || 0,
  ];
}

export function compareSemver(current: string, latest: string): number {
  const a = parseSemverParts(current);
  const b = parseSemverParts(latest);
  for (let i = 0; i < 3; i++) {
    if (a[i] < b[i]) return -1;
    if (a[i] > b[i]) return 1;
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

  return {
    hasUpdate: compareSemver(currentVersion, latestVersion) < 0,
    currentVersion,
    latestVersion,
    apkUrl: apkAsset?.browser_download_url ?? null,
    releaseUrl: data.html_url,
    publishedAt: data.published_at,
    notes: data.body ?? "",
  };
}
