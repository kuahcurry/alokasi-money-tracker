import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

let hapticsPref = true;
let soundPref = true;
let audioCtx: AudioContext | null = null;

export function setFeedbackPrefs(prefs: {
  haptics?: boolean;
  sound?: boolean;
}): void {
  if (typeof prefs.haptics === "boolean") hapticsPref = prefs.haptics;
  if (typeof prefs.sound === "boolean") soundPref = prefs.sound;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (audioCtx) {
    if (audioCtx.state === "suspended") {
      void audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctor) return null;
  audioCtx = new Ctor();
  return audioCtx;
}

function playTone(kind: "light" | "medium" | "success" | "warning"): void {
  if (!soundPref) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const playBeep = (
      freq: number,
      startOffset: number,
      duration: number,
      gainPeak: number
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.0001, now + startOffset);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + startOffset + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.01);
    };

    if (kind === "success") {
      playBeep(660, 0, 0.065, 0.045);
      playBeep(880, 0.055, 0.09, 0.045);
    } else if (kind === "warning") {
      playBeep(320, 0, 0.075, 0.04);
      playBeep(260, 0.065, 0.08, 0.035);
    } else if (kind === "medium") {
      playBeep(480, 0, 0.045, 0.03);
    } else {
      playBeep(560, 0, 0.03, 0.022);
    }
  } catch {
    // Ignore environments without Web Audio
  }
}

export async function triggerHaptic(
  kind: "light" | "medium" | "success" | "warning" = "light"
): Promise<void> {
  playTone(kind);

  if (!hapticsPref) return;
  try {
    if (Capacitor.isNativePlatform()) {
      if (kind === "success") {
        await Haptics.notification({ type: NotificationType.Success });
      } else if (kind === "warning") {
        await Haptics.notification({ type: NotificationType.Warning });
      } else {
        await Haptics.impact({
          style: kind === "medium" ? ImpactStyle.Medium : ImpactStyle.Light,
        });
      }
      return;
    }

    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      if (kind === "success") navigator.vibrate([12, 28, 14]);
      else if (kind === "warning") navigator.vibrate([18, 28, 18]);
      else navigator.vibrate(kind === "medium" ? 12 : 7);
    }
  } catch {
    // Ignore unsupported haptic environments
  }
}
