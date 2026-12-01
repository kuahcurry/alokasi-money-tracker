import { Capacitor } from "@capacitor/core";
import { StatusBar, Style } from "@capacitor/status-bar";

export async function syncNativeStatusBar(isDark: boolean): Promise<void> {
  try {
    if (!Capacitor.isNativePlatform()) return;
    document.documentElement.style.setProperty("--native-status-bar-pad", "34px");
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light });
    await StatusBar.setBackgroundColor({
      color: isDark ? "#000000" : "#F6F7F9",
    });
  } catch {
    // Ignore on platforms where StatusBar is unavailable
  }
}
