import { Capacitor } from "@capacitor/core";

interface TauriInternals {
  invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
}

function getTauriInvoke(): TauriInternals["invoke"] | null {
  if (typeof window === "undefined") return null;
  const internals = (window as unknown as { __TAURI_INTERNALS__?: TauriInternals })
    .__TAURI_INTERNALS__;
  return typeof internals?.invoke === "function" ? internals.invoke : null;
}

export function isTauriDesktop(): boolean {
  return getTauriInvoke() !== null;
}

export function isDesktopUI(): boolean {
  if (isTauriDesktop()) return true;
  if (Capacitor.isNativePlatform()) return false;
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(min-width: 1024px)").matches;
}

async function safeInvoke(
  cmd: string,
  args?: Record<string, unknown>
): Promise<void> {
  const invoke = getTauriInvoke();
  if (!invoke) return;
  try {
    await invoke(cmd, args);
  } catch {
    // Ignore errors outside supported desktop window contexts
  }
}

export async function setDesktopCustomTitlebar(enabled: boolean): Promise<void> {
  await safeInvoke("set_custom_titlebar", { enabled });
}

export async function setDesktopMinimizeToTray(enabled: boolean): Promise<void> {
  await safeInvoke("set_minimize_to_tray", { enabled });
}

export async function setDesktopAlwaysOnTop(enabled: boolean): Promise<void> {
  await safeInvoke("set_always_on_top", { enabled });
}

export async function desktopWindowMinimize(): Promise<void> {
  await safeInvoke("window_minimize");
}

export async function desktopWindowToggleMaximize(): Promise<void> {
  await safeInvoke("window_toggle_maximize");
}

export async function desktopWindowClose(): Promise<void> {
  await safeInvoke("window_close");
}

export async function desktopWindowStartDragging(): Promise<void> {
  await safeInvoke("window_start_dragging");
}

export async function desktopQuitApp(): Promise<void> {
  await safeInvoke("app_quit");
}

export async function downloadAndInstallDesktopUpdate(url: string): Promise<void> {
  const invoke = getTauriInvoke();
  if (!invoke) {
    throw new Error("Desktop updater is only available in the Windows app");
  }
  await invoke("download_and_install_windows_update", { url });
}
