import { describe, expect, it } from "vitest";
import { CHANGELOG } from "@/lib/changelog";
import {
  desktopQuitApp,
  desktopWindowClose,
  desktopWindowMinimize,
  desktopWindowStartDragging,
  desktopWindowToggleMaximize,
  downloadAndInstallDesktopUpdate,
  isTauriDesktop,
  setDesktopAlwaysOnTop,
  setDesktopCustomTitlebar,
  setDesktopMinimizeToTray,
} from "@/lib/desktop";
import { shouldPullRemoteGist } from "@/lib/gistSync";
import { checkForApkUpdate } from "@/lib/updater";

describe("v0.2.1 desktop settings & auto-sync", () => {
  it("includes v0.2.1 in CHANGELOG", () => {
    expect(CHANGELOG.some((c) => c.version === "0.2.1")).toBe(true);
  });

  it("safely no-ops Tauri desktop commands outside Tauri runtime", async () => {
    expect(isTauriDesktop()).toBe(false);
    await expect(setDesktopCustomTitlebar(true)).resolves.toBeUndefined();
    await expect(setDesktopMinimizeToTray(true)).resolves.toBeUndefined();
    await expect(setDesktopAlwaysOnTop(false)).resolves.toBeUndefined();
    await expect(desktopWindowMinimize()).resolves.toBeUndefined();
    await expect(desktopWindowToggleMaximize()).resolves.toBeUndefined();
    await expect(desktopWindowClose()).resolves.toBeUndefined();
    await expect(desktopWindowStartDragging()).resolves.toBeUndefined();
    await expect(desktopQuitApp()).resolves.toBeUndefined();
  });

  it("detects newer mobile Gist backups for immediate pull", () => {
    expect(shouldPullRemoteGist(Date.parse("2026-12-28T08:30:00Z"), 0)).toBe(true);
    expect(
      shouldPullRemoteGist(
        Date.parse("2026-12-28T08:30:00Z"),
        Date.parse("2026-12-28T08:29:00Z")
      )
    ).toBe(true);
  });

  it("parses both apkUrl and windowsExeUrl and rejects desktop updater outside Tauri", async () => {
    const mockFetch = (async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        tag_name: "v0.2.1",
        html_url: "https://github.com/kuahcurry/alokasi-money-tracker/releases/tag/v0.2.1",
        published_at: "2026-12-28T08:00:00Z",
        body: "Release notes",
        assets: [
          {
            name: "Alokasi-v0.2.1.apk",
            browser_download_url: "https://github.com/kuahcurry/alokasi-money-tracker/releases/download/v0.2.1/Alokasi-v0.2.1.apk",
          },
          {
            name: "Alokasi-v0.2.1-windows-setup.exe",
            browser_download_url: "https://github.com/kuahcurry/alokasi-money-tracker/releases/download/v0.2.1/Alokasi-v0.2.1-windows-setup.exe",
          },
        ],
      }),
    })) as unknown as typeof fetch;

    const info = await checkForApkUpdate("kuahcurry/alokasi-money-tracker", "0.2.0", mockFetch);
    expect(info.hasUpdate).toBe(true);
    expect(info.apkUrl).toContain(".apk");
    expect(info.windowsExeUrl).toContain("-windows-setup.exe");

    await expect(
      downloadAndInstallDesktopUpdate(info.windowsExeUrl ?? "")
    ).rejects.toThrow("Windows app");
  });
});
