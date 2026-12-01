import { describe, expect, it } from "vitest";
import { getCycleWindow } from "../cycle";

describe("getCycleWindow", () => {
  it("computes standard monthly cycle starting on day 1", () => {
    const win = getCycleWindow(new Date(2026, 11, 10), "monthly", 1);
    expect(win.startDate).toBe("2026-12-01");
    expect(win.endDate).toBe("2026-12-31");
    expect(win.totalDays).toBe(31);
    expect(win.daysElapsed).toBe(10);
    expect(win.daysRemaining).toBe(22);
  });

  it("computes custom payday cycle spanning across months", () => {
    const win = getCycleWindow(new Date(2026, 11, 1), "monthly", 25);
    expect(win.startDate).toBe("2026-11-25");
    expect(win.endDate).toBe("2026-12-24");
    expect(win.totalDays).toBe(30);
  });

  it("clamps payday 31 safely in February (non-leap and leap)", () => {
    const nonLeap = getCycleWindow(new Date(2026, 1, 28), "monthly", 31);
    expect(nonLeap.startDate).toBe("2026-02-28");
    expect(nonLeap.endDate).toBe("2026-03-30");

    const leap = getCycleWindow(new Date(2024, 1, 29), "monthly", 31);
    expect(leap.startDate).toBe("2024-02-29");
    expect(leap.endDate).toBe("2024-03-30");
  });

  it("ensures daysRemaining is at least 1 on the final day", () => {
    const lastDay = getCycleWindow(new Date(2026, 11, 31), "monthly", 1);
    expect(lastDay.daysRemaining).toBe(1);
    expect(lastDay.progressPct).toBe(100);
  });

  it("computes weekly and biweekly cycles", () => {
    const weekly = getCycleWindow(new Date(2026, 11, 2), "weekly", 1);
    expect(weekly.totalDays).toBe(7);

    const biweekly = getCycleWindow(new Date(2026, 11, 2), "biweekly", 1);
    expect(biweekly.totalDays).toBe(14);
  });
});
