import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

export const DAILY_REMINDER_ID = 1001;
export const TEST_NOTIFICATION_ID = 1099;

function parseTimeHHMM(raw: string): { hour: number; minute: number } {
  const [hStr = "20", mStr = "30"] = raw.split(":");
  const hour = Math.max(0, Math.min(23, Number.parseInt(hStr, 10) || 20));
  const minute = Math.max(0, Math.min(59, Number.parseInt(mStr, 10) || 30));
  return { hour, minute };
}

function isNativeCapacitor(): boolean {
  try {
    return typeof window !== "undefined" && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function syncDailyReminder(
  enabled: boolean,
  timeHHMM = "20:30"
): Promise<{ scheduled: boolean; message: string }> {
  const { hour, minute } = parseTimeHHMM(timeHHMM);

  if (isNativeCapacitor()) {
    try {
      await LocalNotifications.cancel({
        notifications: [{ id: DAILY_REMINDER_ID }],
      });
    } catch {
      // Ignore if not previously scheduled
    }

    if (!enabled) {
      return { scheduled: false, message: "Daily reminder turned off" };
    }

    let perms = await LocalNotifications.checkPermissions();
    if (perms.display !== "granted") {
      perms = await LocalNotifications.requestPermissions();
    }
    if (perms.display !== "granted") {
      throw new Error("Notification permission denied in Android settings");
    }

    await LocalNotifications.schedule({
      notifications: [
        {
          id: DAILY_REMINDER_ID,
          title: "Alokasi Daily Check-In",
          body: "Log today's spending and keep your pace streak on track.",
          schedule: {
            on: { hour, minute },
            allowWhileIdle: true,
          },
          sound: "default",
        },
      ],
    });

    const hh = String(hour).padStart(2, "0");
    const mm = String(minute).padStart(2, "0");
    return {
      scheduled: true,
      message: `Daily reminder set for ${hh}:${mm}`,
    };
  }

  if (!enabled) {
    return { scheduled: false, message: "Daily reminder turned off" };
  }

  if (typeof window !== "undefined" && "Notification" in window) {
    const res = await Notification.requestPermission();
    if (res === "granted") {
      return {
        scheduled: true,
        message: "Web notifications allowed (Android APK supports background daily alarms)",
      };
    }
  }

  return {
    scheduled: true,
    message: "Reminder preference saved (scheduled daily on Android APK)",
  };
}

export async function sendTestNotification(): Promise<void> {
  if (isNativeCapacitor()) {
    let perms = await LocalNotifications.checkPermissions();
    if (perms.display !== "granted") {
      perms = await LocalNotifications.requestPermissions();
    }
    if (perms.display !== "granted") {
      throw new Error("Please allow notifications in Android settings");
    }

    await LocalNotifications.schedule({
      notifications: [
        {
          id: TEST_NOTIFICATION_ID,
          title: "Alokasi Test Reminder",
          body: "Notifications are working on your device.",
          schedule: {
            at: new Date(Date.now() + 2000),
            allowWhileIdle: true,
          },
          sound: "default",
        },
      ],
    });
    return;
  }

  if (typeof window !== "undefined" && "Notification" in window) {
    const perm = await Notification.requestPermission();
    if (perm === "granted") {
      new Notification("Alokasi Test Reminder", {
        body: "Notifications are working on your browser.",
      });
      return;
    }
  }

  throw new Error("Notifications are blocked or unsupported in this browser");
}
