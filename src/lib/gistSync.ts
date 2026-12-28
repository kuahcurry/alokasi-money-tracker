import type { AppSettings, BackupPayload } from "@/db/types";

export const GIST_FILENAME = "alokasi-backup.json";
const GIST_API_BASE = "https://api.github.com";

type FetchFn = typeof fetch;

function githubHeaders(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token.trim()}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
  };
}

async function parseGitHubError(res: Response): Promise<string> {
  try {
    const body = (await res.json()) as { message?: string };
    return body.message || `GitHub API error (${res.status})`;
  } catch {
    return `GitHub API error (${res.status})`;
  }
}

export function sanitizeBackupJson(rawJson: string): string {
  const parsed = JSON.parse(rawJson) as BackupPayload;
  if (parsed.data?.settings?.length) {
    parsed.data.settings = parsed.data.settings.map((entry) => {
      const cleaned: AppSettings = { ...entry };
      delete cleaned.githubGistToken;
      delete cleaned.supabaseAccessToken;
      delete cleaned.supabaseRefreshToken;
      delete cleaned.supabaseAnonKey;
      delete cleaned.geminiApiKey;
      return cleaned;
    });
  }
  return JSON.stringify(parsed, null, 2);
}

export async function verifyGitHubToken(
  token: string,
  fetchImpl: FetchFn = fetch
): Promise<{ username: string }> {
  const res = await fetchImpl(`${GIST_API_BASE}/user`, {
    method: "GET",
    headers: githubHeaders(token),
  });
  if (!res.ok) {
    throw new Error(await parseGitHubError(res));
  }
  const user = (await res.json()) as { login: string };
  return { username: user.login };
}

interface GistApiFile {
  content?: string;
  truncated?: boolean;
  raw_url?: string;
}

interface GistApiRecord {
  id: string;
  updated_at: string;
  html_url: string;
  files: Record<string, GistApiFile | undefined>;
}

export async function findAlokasiGist(
  token: string,
  fetchImpl: FetchFn = fetch
): Promise<{ gistId: string; updatedAt: string } | null> {
  const res = await fetchImpl(`${GIST_API_BASE}/gists?per_page=100`, {
    method: "GET",
    headers: githubHeaders(token),
  });
  if (!res.ok) {
    throw new Error(await parseGitHubError(res));
  }
  const list = (await res.json()) as GistApiRecord[];
  const found = list.find((g) => Boolean(g.files && g.files[GIST_FILENAME]));
  if (!found) return null;
  return { gistId: found.id, updatedAt: found.updated_at };
}

export async function pushBackupToGist(
  opts: { token: string; gistId?: string },
  rawBackupJson: string,
  fetchImpl: FetchFn = fetch
): Promise<{ gistId: string; updatedAt: string; htmlUrl: string }> {
  const content = sanitizeBackupJson(rawBackupJson);
  const endpoint = opts.gistId
    ? `${GIST_API_BASE}/gists/${encodeURIComponent(opts.gistId)}`
    : `${GIST_API_BASE}/gists`;

  const body = opts.gistId
    ? {
        files: {
          [GIST_FILENAME]: { content },
        },
      }
    : {
        description: "Alokasi Money Tracker Private Backup",
        public: false,
        files: {
          [GIST_FILENAME]: { content },
        },
      };

  const res = await fetchImpl(endpoint, {
    method: opts.gistId ? "PATCH" : "POST",
    headers: {
      ...githubHeaders(opts.token),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    throw new Error(await parseGitHubError(res));
  }

  const record = (await res.json()) as GistApiRecord;
  return {
    gistId: record.id,
    updatedAt: record.updated_at,
    htmlUrl: record.html_url,
  };
}

export function shouldPullRemoteGist(
  remoteUpdatedAtMs: number,
  localLastSyncedAt?: number,
  skewToleranceMs = 3000
): boolean {
  if (!Number.isFinite(remoteUpdatedAtMs) || remoteUpdatedAtMs <= 0) {
    return false;
  }
  const localTs =
    typeof localLastSyncedAt === "number" && Number.isFinite(localLastSyncedAt)
      ? localLastSyncedAt
      : 0;
  return remoteUpdatedAtMs > localTs + skewToleranceMs;
}

export async function pullBackupFromGist(
  opts: { token: string; gistId: string },
  fetchImpl: FetchFn = fetch
): Promise<{ payloadJson: string; updatedAt: string; updatedAtMs: number }> {
  const res = await fetchImpl(
    `${GIST_API_BASE}/gists/${encodeURIComponent(opts.gistId)}`,
    {
      method: "GET",
      headers: githubHeaders(opts.token),
    }
  );

  if (!res.ok) {
    throw new Error(await parseGitHubError(res));
  }

  const record = (await res.json()) as GistApiRecord;
  const file = record.files?.[GIST_FILENAME];
  if (!file) {
    throw new Error(`No ${GIST_FILENAME} found inside Gist`);
  }

  let payloadJson = file.content ?? "";
  if (file.truncated && file.raw_url) {
    const rawRes = await fetchImpl(file.raw_url, {
      method: "GET",
      headers: githubHeaders(opts.token),
    });
    if (!rawRes.ok) {
      throw new Error(await parseGitHubError(rawRes));
    }
    payloadJson = await rawRes.text();
  }

  if (!payloadJson) {
    throw new Error("Backup Gist file is empty");
  }

  const parsedMs = Date.parse(record.updated_at);
  return {
    payloadJson,
    updatedAt: record.updated_at,
    updatedAtMs: Number.isFinite(parsedMs) ? parsedMs : Date.now(),
  };
}
