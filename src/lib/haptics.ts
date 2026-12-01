import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

export async function triggerHaptic(
  kind: "light" | "medium" | "success" = "light"
): Promise<void> {
  try {
    if (Capacitor.isNativePlatform()) {
      if (kind === "success") {
        await Haptics.notification({ type: NotificationType.Success });
      } else {
        await Haptics.impact({
          style: kind === "medium" ? ImpactStyle.Medium : ImpactStyle.Light,
        });
      }
      return;
    }

    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(kind === "success" ? [12, 30, 12] : 8);
    }
  } catch {
    // Ignore unsupported haptic environments
  }
}
