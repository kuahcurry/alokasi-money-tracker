import { describe, expect, it } from "vitest";
import {
  DEFAULT_BUCKETS,
  DEFAULT_SETTINGS,
  DEFAULT_SUB_BUCKETS,
  DEFAULT_WALLETS,
} from "@/db/seed";
import type {
  NoSpendDay,
  RecurringRule,
  SavingsGoal,
  Transaction,
  WishlistItem,
} from "@/db/types";
import { computeCycleSummary } from "../allocator";
import {
  computeBucketDonutData,
  computeCycleForecast,
  computeDailySpendMap,
  computeDisciplineStreaks,
  computeFinancialHealthReport,
  computeGoalProjection,
  computeMonthlyTrends,
  computeMonthlyWrapped,
  computeTopTags,
  computeTransactionMetrics,
  computeWeekdayProfile,
  getDueRecurringRules,
} from "../analytics";
import { getCycleWindow } from "../cycle";

describe("Phase 2 analytics & discipline helpers", () => {
  const refNow = new Date(2026, 11, 15);
  const cycle = getCycleWindow(refNow, "monthly", 1);

  const sampleTxs: Transaction[] = [
    {
      id: "t1",
      cycleKey: cycle.cycleKey,
      date: "2026-12-02",
      createdAt: 1,
      type: "expense",
      amount: 100_000,
      bucketId: "b_needs",
      walletId: "w_ewallet",
      note: "Lunch",
      tags: ["food", "work"],
    },
    {
      id: "t2",
      cycleKey: cycle.cycleKey,
      date: "2026-12-02",
      createdAt: 2,
      type: "expense",
      amount: 50_000,
      bucketId: "b_wants",
      walletId: "w_cash",
      note: "Coffee",
      tags: ["coffee", "work"],
    },
    {
      id: "t3",
      cycleKey: "2026-11-01",
      date: "2026-11-20",
      createdAt: 3,
      type: "expense",
      amount: 300_000,
      bucketId: "b_needs",
      walletId: "w_bank",
      note: "Groceries",
      tags: ["food"],
    },
  ];

  const cycleTxs = sampleTxs.filter((t) => t.cycleKey === cycle.cycleKey);
  const summary = computeCycleSummary({
    settings: { ...DEFAULT_SETTINGS, monthlyAllowance: 3_000_000 },
    cycle,
    buckets: DEFAULT_BUCKETS,
    subBuckets: DEFAULT_SUB_BUCKETS,
    fixedCosts: [],
    wallets: DEFAULT_WALLETS,
    cycleTransactions: cycleTxs,
    allTransactions: sampleTxs,
  });

  const noSpendDays: NoSpendDay[] = [{ date: "2026-12-03", markedAt: 100 }];

  it("computes donut slices summing to total cycle spend", () => {
    const donut = computeBucketDonutData(summary);
    expect(donut.totalSpent).toBe(150_000);
    expect(donut.slices).toHaveLength(2);
    expect(donut.slices[0].bucketId).toBe("b_needs");
  });

  it("computes daily spend calendar heatmap with no-spend marks", () => {
    const map = computeDailySpendMap(
      sampleTxs,
      new Set(["2026-12-03"]),
      2026,
      11
    );
    expect(map.days).toHaveLength(31);
    const dec2 = map.days.find((d) => d.day === 2)!;
    expect(dec2.spent).toBe(150_000);
    expect(dec2.txCount).toBe(2);
    expect(dec2.intensity).toBe(4);
    expect(map.days.find((d) => d.day === 3)?.isNoSpend).toBe(true);
  });

  it("computes 6-month trends ordered oldest to newest", () => {
    const trends = computeMonthlyTrends(sampleTxs, DEFAULT_SETTINGS, refNow, 6);
    expect(trends).toHaveLength(6);
    expect(trends[4].monthKey).toBe("2026-11");
    expect(trends[4].spent).toBe(300_000);
    expect(trends[5].monthKey).toBe("2026-12");
    expect(trends[5].spent).toBe(150_000);
  });

  it("computes top tags and Monthly Wrapped scorecard", () => {
    const tags = computeTopTags(cycleTxs);
    expect(tags[0]).toEqual({ tag: "work", count: 2, total: 150_000 });

    const wrapped = computeMonthlyWrapped(summary, cycleTxs, noSpendDays);
    expect(wrapped.totalSpent).toBe(150_000);
    expect(wrapped.biggestExpense?.note).toBe("Lunch");
    expect(wrapped.noSpendCount).toBe(1);
    expect(wrapped.topTag).toBe("work");
  });

  it("computes streaks, recurring due rules, and goal projections", () => {
    const streaks = computeDisciplineStreaks(
      sampleTxs,
      summary,
      noSpendDays,
      refNow
    );
    expect(streaks.noSpendCountThisCycle).toBe(1);
    expect(streaks.underBudgetStreak).toBeGreaterThanOrEqual(1);

    const rules: RecurringRule[] = [
      {
        id: "r1",
        name: "Wi-Fi",
        amount: 300_000,
        frequency: "monthly",
        dueDay: 10,
        bucketId: "b_needs",
        walletId: "w_bank",
        icon: "event_repeat",
        active: true,
      },
      {
        id: "r2",
        name: "Music",
        amount: 55_000,
        frequency: "monthly",
        dueDay: 5,
        bucketId: "b_wants",
        walletId: "w_ewallet",
        icon: "event_repeat",
        active: true,
        lastLoggedCycleKey: cycle.cycleKey,
      },
    ];
    const due = getDueRecurringRules(rules, cycle, refNow);
    expect(due).toHaveLength(1);
    expect(due[0].id).toBe("r1");

    const goal: SavingsGoal = {
      id: "g1",
      name: "Phone",
      icon: "flag",
      color: "emerald",
      targetAmount: 6_000_000,
      currentAmount: 2_000_000,
      targetDate: "2027-04-01",
      sortOrder: 0,
      createdAt: 1,
    };
    const proj = computeGoalProjection(goal, refNow);
    expect(proj.remainingAmount).toBe(4_000_000);
    expect(proj.monthsLeft).toBe(4);
    expect(proj.recommendedPerMonth).toBe(1_000_000);
  });

  it("computes forecast, weekday profile, ticket metrics, and health report", () => {
    const forecast = computeCycleForecast(summary);
    expect(forecast.dailyBurnRate).toBe(10_000);
    expect(forecast.projectedEndSpend).toBe(310_000);
    expect(forecast.onTrack).toBe(true);

    const profile = computeWeekdayProfile(cycleTxs);
    // 2026-12-02 is Wednesday (index 2)
    expect(profile.days[2].totalSpent).toBe(150_000);
    expect(profile.peakDayLabel).toBe("Wed");

    const wishlist: WishlistItem[] = [
      {
        id: "w1",
        name: "Shoes",
        amount: 350_000,
        bucketId: "b_wants",
        note: "",
        cooldownHours: 48,
        createdAt: 1,
        unlockAt: 2,
        status: "skipped",
      },
    ];
    const metrics = computeTransactionMetrics(cycleTxs, wishlist);
    expect(metrics.avgTicket).toBe(75_000);
    expect(metrics.medianTicket).toBe(75_000);
    expect(metrics.impulseSaved).toBe(350_000);

    const report = computeFinancialHealthReport(
      summary,
      cycleTxs,
      sampleTxs,
      noSpendDays,
      wishlist
    );
    expect(report.score).toBeGreaterThanOrEqual(70);
    expect(report.conclusions.length).toBeGreaterThanOrEqual(2);
  });
});
