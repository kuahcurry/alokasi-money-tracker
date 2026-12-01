import { exportFullBackupJSON, updateSettings } from "@/db/actions";
import { db } from "@/db/database";
import { pushBackupToGist } from "./gistSync";

let syncTimer: number | null = null;
let inFlight = false;
let lastAttemptAt = 0;

export async function runGistAutoSyncNow(force = false): Promise<boolean> {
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

  inFlight = true;
  lastAttemptAt = now;
  try {
    const json = await exportFullBackupJSON();
    const res = await pushBackupToGist(
      {
        token: settings.githubGistToken,
        gistId: settings.githubGistId,
      },
      json
    );
    await updateSettings({
      githubGistId: res.gistId,
      lastGistSyncedAt: Date.now(),
    });
    return true;
  } catch {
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
    void runGistAutoSyncNow();
  }, delayMs);
}
