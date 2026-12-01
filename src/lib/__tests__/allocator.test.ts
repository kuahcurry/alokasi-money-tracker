import { describe, expect, it } from "vitest";
import { DEFAULT_BUCKETS, DEFAULT_SETTINGS, DEFAULT_SUB_BUCKETS, DEFAULT_WALLETS } from "@/db/seed";
import type { FixedCost, Transaction } from "@/db/types";
import {
  allocateByPercentage,
  autoBalancePercentages,
  computeCycleSummary,
  computeRolloverOutcome,
  nominalsToPercentages,
  validatePercentages,
} from "../allocator";
import { getCycleWindow } from "../cycle";

describe("allocateByPercentage", () => {
  it("distributes exact integer IDR using Largest Remainder Method", () => {
    const result = allocateByPercentage(100_001, [
      { id: "a", percentage: 33.33 },
      { id: "b", percentage: 33.33 },
      { id: "c", percentage: 33.34 },
    ]);
    const total = result.a + result.b + result.c;
    expect(total).toBe(100_001);
  });

  it("validates and auto-balances percentages to 100%", () => {
    expect(validatePercentages([50, 30, 20]).isValid).toBe(true);
    expect(validatePercentages([50, 30, 10]).remaining).toBe(10);

    const balanced = autoBalancePercentages([
      { id: "a", percentage: 40 },
      { id: "b", percentage: 20 },
      { id: "c", percentage: 20 },
    ]);
    expect(balanced.a + balanced.b + balanced.c).toBe(100);
  });

  it("converts nominals to exact percentages summing to 100% when matching allowance", () => {
    const res = nominalsToPercentages(
      [
        { id: "foods", amount: 1_500_000 },
        { id: "needs", amount: 900_000 },
        { id: "wants", amount: 500_000 },
        { id: "savings", amount: 300_000 },
      ],
      3_200_000
    );
    expect(res.foods).toBeCloseTo(46.88, 2);
    expect(
      Math.round((res.foods + res.needs + res.wants + res.savings) * 100) / 100
    ).toBe(100);

    const partial = nominalsToPercentages(
      [
        { id: "foods", amount: 1_500_000 },
        { id: "needs", amount: 500_000 },
      ],
      3_200_000
    );
    expect(partial.foods).toBe(46.88);
    expect(partial.needs).toBe(15.63);
  });

  it("tracks per-bucket daily limits and breach days", () => {
    const cycle = getCycleWindow(new Date(), "monthly", 1);
    const today = new Date();
    const todayISO = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

    const cappedBuckets = DEFAULT_BUCKETS.map((b) =>
      b.id === "b_needs" ? { ...b, dailyLimit: 50_000 } : b
    );

    const txs: Transaction[] = [
      {
        id: "tx_day1",
        cycleKey: cycle.cycleKey,
        date: todayISO,
        createdAt: 1,
        type: "expense",
        amount: 65_000,
        bucketId: "b_needs",
        walletId: "w_cash",
        note: "Dinner + snacks",
        tags: [],
      },
    ];

    const summary = computeCycleSummary({
      settings: { ...DEFAULT_SETTINGS, monthlyAllowance: 3_200_000 },
      cycle,
      buckets: cappedBuckets,
      subBuckets: DEFAULT_SUB_BUCKETS,
      fixedCosts: [],
      wallets: DEFAULT_WALLETS,
      cycleTransactions: txs,
      allTransactions: txs,
    });

    const needs = summary.bucketStats.find((s) => s.bucket.id === "b_needs")!;
    expect(needs.dailyLimit).toBe(50_000);
    expect(needs.todaySpent).toBe(65_000);
    expect(needs.isOverDailyLimit).toBe(true);
    expect(needs.dailyLimitBreachDays).toBe(1);
  });

  it("tracks allowance payments to BRI/BSI toward monthly target without inflating buckets", () => {
    const cycle = getCycleWindow(new Date(2026, 11, 15), "monthly", 1);
    const wallets = [
      { id: "w_bri", name: "BRI", icon: "account_balance", initialBalance: 0, sortOrder: 0 },
      { id: "w_bsi", name: "BSI", icon: "account_balance", initialBalance: 0, sortOrder: 1 },
    ];
    const txs: Transaction[] = [
      {
        id: "tx_bri",
        cycleKey: cycle.cycleKey,
        date: "2026-12-02",
        createdAt: 1,
        type: "extra_income",
        countsTowardAllowance: true,
        amount: 2_000_000,
        walletId: "w_bri",
        note: "Salary BRI",
        tags: [],
      },
      {
        id: "tx_bsi",
        cycleKey: cycle.cycleKey,
        date: "2026-12-03",
        createdAt: 2,
        type: "extra_income",
        countsTowardAllowance: true,
        amount: 1_200_000,
        walletId: "w_bsi",
        note: "Freelance BSI",
        tags: [],
      },
    ];

    const summary = computeCycleSummary({
      settings: { ...DEFAULT_SETTINGS, monthlyAllowance: 3_200_000 },
      cycle,
      buckets: DEFAULT_BUCKETS,
      subBuckets: DEFAULT_SUB_BUCKETS,
      fixedCosts: [],
      wallets,
      cycleTransactions: txs,
      allTransactions: txs,
    });

    expect(summary.receivedTowardTarget).toBe(3_200_000);
    expect(summary.totalExtraIncome).toBe(0);
    expect(summary.totalAvailable).toBe(3_200_000);
    expect(summary.walletStats.find((w) => w.wallet.id === "w_bri")?.balance).toBe(2_000_000);
    expect(summary.walletStats.find((w) => w.wallet.id === "w_bsi")?.balance).toBe(1_200_000);
  });
});

describe("computeCycleSummary & rollover", () => {
  const cycle = getCycleWindow(new Date(2026, 11, 15), "monthly", 1);

  it("handles fixed-first deductions, split expenses, extra income, and bucket transfers", () => {
    const fixedCosts: FixedCost[] = [
      { id: "fc_1", name: "Internet", amount: 300_000, dueDay: 5, walletId: "w_bank", active: true },
    ];

    const txs: Transaction[] = [
      {
        id: "tx_1",
        cycleKey: cycle.cycleKey,
        date: "2026-12-05",
        createdAt: 1,
        type: "expense",
        amount: 200_000,
        splits: [
          { bucketId: "b_needs", amount: 150_000 },
          { bucketId: "b_wants", amount: 50_000 },
        ],
        walletId: "w_ewallet",
        note: "Groceries + snack",
        tags: [],
      },
      {
        id: "tx_2",
        cycleKey: cycle.cycleKey,
        date: "2026-12-06",
        createdAt: 2,
        type: "extra_income",
        amount: 1_000_000,
        autoSplitIncome: true,
        walletId: "w_bank",
        note: "Freelance",
        tags: [],
      },
      {
        id: "tx_3",
        cycleKey: cycle.cycleKey,
        date: "2026-12-07",
        createdAt: 3,
        type: "bucket_transfer",
        amount: 100_000,
        fromBucketId: "b_wants",
        toBucketId: "b_needs",
        walletId: "w_bank",
        note: "Reallocate",
        tags: [],
      },
    ];

    const summary = computeCycleSummary({
      settings: { ...DEFAULT_SETTINGS, monthlyAllowance: 3_300_000, fixedFirstMode: true },
      cycle,
      buckets: DEFAULT_BUCKETS,
      subBuckets: DEFAULT_SUB_BUCKETS,
      fixedCosts,
      wallets: DEFAULT_WALLETS,
      cycleTransactions: txs,
      allTransactions: txs,
    });

    expect(summary.fixedTotal).toBe(300_000);
    expect(summary.distributableAllowance).toBe(3_000_000);

    const needs = summary.bucketStats.find((b) => b.bucket.id === "b_needs")!;
    // Base 50% of 3jt = 1.5jt + 50% of 1jt income = 500rb + 100rb transfer = 2.1jt; spent 150rb => 1.95jt
    expect(needs.allocated).toBe(1_500_000);
    expect(needs.extraIncome).toBe(500_000);
    expect(needs.transfersNet).toBe(100_000);
    expect(needs.spent).toBe(150_000);
    expect(needs.remaining).toBe(1_950_000);

    const rollover = computeRolloverOutcome(summary, DEFAULT_BUCKETS);
    // Needs has sweep_savings, Wants has reset, Savings has carry_over
    expect(rollover.nextCarryOvers["b_needs"]).toBe(0);
    expect(rollover.nextCarryOvers["b_wants"]).toBe(0);
    expect(rollover.sweptTotal).toBe(1_950_000);
    expect(rollover.nextCarryOvers["b_savings"]).toBe(
      summary.bucketStats.find((b) => b.bucket.id === "b_savings")!.remaining + 1_950_000
    );
  });

  it("triggers threshold statuses at 75%, 90%, and 100%+", () => {
    const txs: Transaction[] = [
      {
        id: "tx_w75",
        cycleKey: cycle.cycleKey,
        date: "2026-12-05",
        createdAt: 1,
        type: "expense",
        amount: 1_150_000, // ~76.7% of 1.5jt Needs
        bucketId: "b_needs",
        walletId: "w_cash",
        note: "Needs spend",
        tags: [],
      },
      {
        id: "tx_w90",
        cycleKey: cycle.cycleKey,
        date: "2026-12-05",
        createdAt: 2,
        type: "expense",
        amount: 820_000, // ~91.1% of 900k Wants
        bucketId: "b_wants",
        walletId: "w_cash",
        note: "Wants spend",
        tags: [],
      },
      {
        id: "tx_over",
        cycleKey: cycle.cycleKey,
        date: "2026-12-05",
        createdAt: 3,
        type: "expense",
        amount: 700_000, // > 600k Savings
        bucketId: "b_savings",
        walletId: "w_cash",
        note: "Over spend",
        tags: [],
      },
    ];

    const summary = computeCycleSummary({
      settings: { ...DEFAULT_SETTINGS, monthlyAllowance: 3_000_000 },
      cycle,
      buckets: DEFAULT_BUCKETS,
      subBuckets: DEFAULT_SUB_BUCKETS,
      fixedCosts: [],
      wallets: DEFAULT_WALLETS,
      cycleTransactions: txs,
      allTransactions: txs,
    });

    expect(summary.bucketStats.find((b) => b.bucket.id === "b_needs")?.status).toBe("warn75");
    expect(summary.bucketStats.find((b) => b.bucket.id === "b_wants")?.status).toBe("warn90");
    expect(summary.bucketStats.find((b) => b.bucket.id === "b_savings")?.status).toBe("over");
  });
});
