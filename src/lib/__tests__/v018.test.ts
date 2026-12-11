import { describe, expect, it } from "vitest";
import type { Bucket, Transaction } from "@/db/types";
import type { CycleSummary } from "@/lib/allocator";
import {
  computeCycleCashflowComparison,
  computeHiddenFeesSummary,
  computeSmartCallouts,
} from "@/lib/analytics";
import { CHANGELOG } from "@/lib/changelog";
import { compareSemver } from "@/lib/updater";

const MOCK_BUCKETS: Bucket[] = [
  {
    id: "b_food",
    name: "Food",
    percentage: 40,
    icon: "restaurant",
    color: "emerald",
    rolloverRule: "reset",
    carryOverBalance: 0,
    isSavingsBucket: false,
    sortOrder: 0,
    archived: false,
  },
  {
    id: "b_fun",
    name: "Fun",
    percentage: 20,
    icon: "sports_esports",
    color: "violet",
    rolloverRule: "reset",
    carryOverBalance: 0,
    isSavingsBucket: false,
    sortOrder: 1,
    archived: false,
  },
];

function makeTx(partial: Partial<Transaction>): Transaction {
  return {
    id: partial.id ?? "tx_1",
    createdAt: 1,
    cycleKey: "2026-12",
    date: partial.date ?? "2026-12-04",
    type: partial.type ?? "expense",
    amount: partial.amount ?? 50_000,
    bucketId: partial.bucketId ?? "b_food",
    walletId: partial.walletId ?? "w_bank",
    note: partial.note ?? "Test",
    tags: [],
    adminFee: partial.adminFee,
    parkingFee: partial.parkingFee,
  };
}

function makeSummary(overFun: boolean): CycleSummary {
  return {
    cycle: {
      cycleKey: "2026-12",
      startDate: "2026-12-01",
      endDate: "2026-12-31",
      label: "Dec 2026",
      totalDays: 31,
      daysElapsed: 10,
      daysRemaining: 21,
      progressPct: 32,
    },
    grossAllowance: 3_000_000,
    fixedTotal: 0,
    distributableAllowance: 3_000_000,
    totalCarryOver: 0,
    totalExtraIncome: 0,
    receivedTowardTarget: 3_000_000,
    totalAvailable: 3_000_000,
    totalSpent: 1_000_000,
    totalRemaining: 2_000_000,
    overallSpentPct: 33,
    safeToSpendPerDay: 95_000,
    bucketStats: [
      {
        bucket: MOCK_BUCKETS[0],
        allocated: 1_200_000,
        carryOver: 0,
        extraIncome: 0,
        transfersNet: 0,
        available: 1_200_000,
        spent: 600_000,
        remaining: 600_000,
        spentPct: 50,
        safePerDay: 28_500,
        todaySpent: 40_000,
        dailyLimit: null,
        todayLimitPct: null,
        isOverDailyLimit: false,
        avgDailySpent: 60_000,
        dailyLimitBreachDays: 0,
        burnRateDelta: 18,
        status: "ok",
        subBuckets: [],
      },
      {
        bucket: MOCK_BUCKETS[1],
        allocated: 600_000,
        carryOver: 0,
        extraIncome: 0,
        transfersNet: 0,
        available: 600_000,
        spent: overFun ? 720_000 : 200_000,
        remaining: overFun ? -120_000 : 400_000,
        spentPct: overFun ? 120 : 33,
        safePerDay: overFun ? 0 : 19_000,
        todaySpent: 0,
        dailyLimit: null,
        todayLimitPct: null,
        isOverDailyLimit: false,
        avgDailySpent: 20_000,
        dailyLimitBreachDays: 0,
        burnRateDelta: 0,
        status: overFun ? "over" : "ok",
        subBuckets: [],
      },
    ],
    walletStats: [],
  };
}

describe("v0.1.8 utilities", () => {
  it("supports 4-part version comparisons in compareSemver", () => {
    expect(compareSemver("0.1.7", "0.1.7.1")).toBe(-1);
    expect(compareSemver("0.1.7.1", "0.1.7")).toBe(1);
    expect(compareSemver("0.1.7.1", "0.1.8")).toBe(-1);
    expect(compareSemver("0.1.8", "0.1.8")).toBe(0);
  });

  it("detects over-budget buckets, category spikes, and hidden fees in computeSmartCallouts", () => {
    const cycleTxs = [
      makeTx({ id: "t1", bucketId: "b_food", amount: 300_000, adminFee: 10_000, parkingFee: 10_000 }),
      makeTx({ id: "t2", bucketId: "b_fun", amount: 720_000 }),
    ];
    const prevTxs = [
      makeTx({ id: "p1", bucketId: "b_food", amount: 200_000 }),
    ];
    const summary = makeSummary(true);
    const hiddenFees = computeHiddenFeesSummary(cycleTxs, summary.totalSpent);
    const cashflow = computeCycleCashflowComparison(cycleTxs, prevTxs);

    const callouts = computeSmartCallouts({
      summary,
      cycleTransactions: cycleTxs,
      prevCycleTransactions: prevTxs,
      hiddenFees,
      cashflow,
      language: "en",
    });

    expect(callouts.some((c) => c.id === "over_b_fun" && c.tone === "danger")).toBe(true);
    expect(callouts.some((c) => c.id === "spike_b_food" && c.tone === "warning")).toBe(true);
    expect(callouts.some((c) => c.id === "hidden_fees" && c.tone === "info")).toBe(true);
  });

  it("emits localized Indonesian callouts and includes v0.1.8 at top of CHANGELOG", () => {
    const cycleTxs = [makeTx({ id: "t1", bucketId: "b_food", amount: 150_000 })];
    const prevTxs = [makeTx({ id: "p1", bucketId: "b_food", amount: 300_000 })];
    const summary = makeSummary(false);
    const hiddenFees = computeHiddenFeesSummary(cycleTxs, summary.totalSpent);
    const cashflow = computeCycleCashflowComparison(cycleTxs, prevTxs);

    const callouts = computeSmartCallouts({
      summary,
      cycleTransactions: cycleTxs,
      prevCycleTransactions: prevTxs,
      hiddenFees,
      cashflow,
      language: "id",
    });

    expect(callouts.some((c) => c.id === "spend_drop_win" && c.title.includes("lebih hemat"))).toBe(true);
    expect(CHANGELOG.some((c) => c.version === "0.1.8")).toBe(true);
  });
});
