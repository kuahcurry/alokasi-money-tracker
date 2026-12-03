import type { CycleType } from "@/db/types";

export interface CycleWindow {
  cycleKey: string;
  label: string;
  startDate: string;
  endDate: string;
  totalDays: number;
  daysElapsed: number;
  daysRemaining: number;
  progressPct: number;
}

const MS_PER_DAY = 86_400_000;

function toLocalDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function toISO(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatLabelDate(date: Date): string {
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

function clampedDate(year: number, monthIndex: number, paydayDay: number): Date {
  const safeDay = Math.max(1, Math.min(paydayDay, daysInMonth(year, monthIndex)));
  return new Date(year, monthIndex, safeDay);
}

export function getCycleWindow(
  nowInput: Date,
  cycleType: CycleType,
  paydayDay = 1
): CycleWindow {
  const today = toLocalDay(nowInput);

  let start: Date;
  let end: Date;

  if (cycleType === "weekly") {
    const dayOfWeek = today.getDay(); // 0=Sun..6=Sat
    const diffToMonday = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    start = new Date(today);
    start.setDate(today.getDate() - diffToMonday);
    end = new Date(start);
    end.setDate(start.getDate() + 6);
  } else if (cycleType === "biweekly") {
    const anchor = new Date(2026, 0, 1);
    const daysSinceAnchor = Math.floor((today.getTime() - anchor.getTime()) / MS_PER_DAY);
    const periodIndex = Math.floor(daysSinceAnchor / 14);
    start = new Date(anchor);
    start.setDate(anchor.getDate() + periodIndex * 14);
    end = new Date(start);
    end.setDate(start.getDate() + 13);
  } else {
    const y = today.getFullYear();
    const m = today.getMonth();
    const thisMonthAnchor = clampedDate(y, m, paydayDay);

    if (today.getTime() >= thisMonthAnchor.getTime()) {
      start = thisMonthAnchor;
      const nextMonth = m === 11 ? 0 : m + 1;
      const nextYear = m === 11 ? y + 1 : y;
      const nextAnchor = clampedDate(nextYear, nextMonth, paydayDay);
      end = new Date(nextAnchor);
      end.setDate(nextAnchor.getDate() - 1);
    } else {
      const prevMonth = m === 0 ? 11 : m - 1;
      const prevYear = m === 0 ? y - 1 : y;
      start = clampedDate(prevYear, prevMonth, paydayDay);
      end = new Date(thisMonthAnchor);
      end.setDate(thisMonthAnchor.getDate() - 1);
    }
  }

  const totalDays = Math.max(
    1,
    Math.round((end.getTime() - start.getTime()) / MS_PER_DAY) + 1
  );
  const rawElapsed = Math.round((today.getTime() - start.getTime()) / MS_PER_DAY) + 1;
  const daysElapsed = Math.max(1, Math.min(totalDays, rawElapsed));
  const daysRemaining = Math.max(1, totalDays - daysElapsed + 1);
  const progressPct = Math.min(100, Math.max(0, (daysElapsed / totalDays) * 100));

  const startISO = toISO(start);
  const endISO = toISO(end);
  const cycleKey =
    cycleType === "monthly" ? startISO.slice(0, 7) + `-${String(paydayDay).padStart(2, "0")}` : `${cycleType}-${startISO}`;

  return {
    cycleKey,
    label: `${formatLabelDate(start)} - ${formatLabelDate(end)}`,
    startDate: startISO,
    endDate: endISO,
    totalDays,
    daysElapsed,
    daysRemaining,
    progressPct,
  };
}

export function getShiftedCycleWindow(
  nowInput: Date,
  cycleType: CycleType,
  paydayDay = 1,
  offset = 0
): CycleWindow {
  let win = getCycleWindow(nowInput, cycleType, paydayDay);
  if (offset >= 0) return win;

  const steps = Math.min(36, Math.abs(Math.trunc(offset)));
  for (let i = 0; i < steps; i++) {
    const [y, m, d] = win.startDate.split("-").map(Number);
    if (!y || !m || !d) break;
    const prevLastDay = new Date(y, m - 1, d - 1);
    win = getCycleWindow(prevLastDay, cycleType, paydayDay);
  }
  return win;
}
