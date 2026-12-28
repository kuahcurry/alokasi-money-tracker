import {
  exportFullBackupJSON,
  importFullBackupJSON,
  updateSettings,
} from "@/db/actions";
import { db } from "@/db/database";
import {
  findAlokasiGist,
  pullBackupFromGist,
  pushBackupToGist,
  shouldPullRemoteGist,
} from "./gistSync";

export type SyncStatusState = "idle" | "syncing" | "synced" | "error";

let syncTimer: number | null = null;
let inFlight = false;
let lastAttemptAt = 0;
let currentStatus: SyncStatusState = "idle";
const listeners = new Set<(state: SyncStatusState) => void>();

function emitStatus(next: SyncStatusState) {
  currentStatus = next;
  for (const fn of listeners) {
    try {
      fn(next);
    } catch {
      // Ignore listener errors
    }
  }
}

export function subscribeSyncStatus(
  fn: (state: SyncStatusState) => void
): () => void {
  listeners.add(fn);
  fn(currentStatus);
  return () => {
    listeners.delete(fn);
  };
}

/**
 * Pulls newer cloud data from GitHub Gist if another device (Mobile or Desktop)
 * pushed a more recent snapshot, preserving local device credentials & tokens.
 */
export async function pullLatestFromGistIfNewer(
  force = false
): Promise<"pulled" | "up_to_date" | "skipped"> {
  if (inFlight) return "skipped";
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return "skipped";
  }

  const settings = await db.settings.get("default");
  if (!settings?.githubGistToken || settings.autoSyncGist === false) {
    return "skipped";
  }

  inFlight = true;
  emitStatus("syncing");
  try {
    let gistId = settings.githubGistId?.trim();
    if (!gistId) {
      const found = await findAlokasiGist(settings.githubGistToken);
      if (!found) {
        emitStatus("synced");
        return "up_to_date";
      }
      gistId = found.gistId;
    }

    const remote = await pullBackupFromGist({
      token: settings.githubGistToken,
      gistId,
    });

    const localLast = settings.lastGistSyncedAt ?? 0;
    const shouldPull =
      force || shouldPullRemoteGist(remote.updatedAtMs, localLast);

    if (!shouldPull) {
      if (gistId !== settings.githubGistId) {
        await updateSettings({ githubGistId: gistId });
      }
      emitStatus("synced");
      return "up_to_date";
    }

    // Preserve local device-only credentials & desktop preferences
    const preserved = {
      githubGistToken: settings.githubGistToken,
      githubGistId: gistId,
      githubUsername: settings.githubUsername,
      autoSyncGist: settings.autoSyncGist,
      geminiApiKey: settings.geminiApiKey,
      supabaseUrl: settings.supabaseUrl,
      supabaseAnonKey: settings.supabaseAnonKey,
      supabaseAccessToken: settings.supabaseAccessToken,
      supabaseRefreshToken: settings.supabaseRefreshToken,
      desktopCustomTitlebar: settings.desktopCustomTitlebar,
      desktopMinimizeToTray: settings.desktopMinimizeToTray,
      desktopAlwaysOnTop: settings.desktopAlwaysOnTop,
      desktopStartSidebarCollapsed: settings.desktopStartSidebarCollapsed,
    };

    await importFullBackupJSON(remote.payloadJson);
    await updateSettings({
      ...preserved,
      lastGistSyncedAt: Math.max(Date.now(), remote.updatedAtMs),
    });

    emitStatus("synced");
    return "pulled";
  } catch {
    emitStatus("error");
    return "skipped";
  } finally {
    inFlight = false;
  }
}

export async function runGistAutoSyncNow(
  force = false,
  mode: "two_way" | "push" = "two_way"
): Promise<boolean> {
  if (inFlight) return false;
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return false;
  }

  const now = Date.now();
  if (!force && now - lastAttemptAt < 12_000) {
    return false;
  }

  const settings = await db.settings.get("default");
  if (!settings?.githubGistToken || settings.autoSyncGist === false) {
    return false;
  }

  lastAttemptAt = now;

  if (mode === "two_way") {
    const pullRes = await pullLatestFromGistIfNewer(false);
    if (pullRes === "pulled") {
      return true;
    }
  }

  if (inFlight) return false;
  inFlight = true;
  emitStatus("syncing");
  try {
    const freshSettings = await db.settings.get("default");
    const token = freshSettings?.githubGistToken ?? settings.githubGistToken;
    const gistId = freshSettings?.githubGistId ?? settings.githubGistId;

    const json = await exportFullBackupJSON();
    const res = await pushBackupToGist(
      {
        token,
        gistId,
      },
      json
    );
    const remoteMs = Date.parse(res.updatedAt);
    await updateSettings({
      githubGistId: res.gistId,
      lastGistSyncedAt: Math.max(
        Date.now(),
        Number.isFinite(remoteMs) ? remoteMs : 0
      ),
    });
    emitStatus("synced");
    return true;
  } catch {
    emitStatus("error");
    return false;
  } finally {
    inFlight = false;
  }
}

export function scheduleGistAutoSync(delayMs = 2500): void {
  if (typeof window === "undefined") return;
  if (syncTimer !== null) {
    window.clearTimeout(syncTimer);
  }
  syncTimer = window.setTimeout(() => {
    syncTimer = null;
    void runGistAutoSyncNow(false, "push");
  }, delayMs);
}
