import { describe, expect, it } from "vitest";
import {
  DEFAULT_BUCKETS,
  DEFAULT_SETTINGS,
  DEFAULT_SUB_BUCKETS,
} from "@/db/seed";
import type { Transaction, Wallet } from "@/db/types";
import { computeCycleSummary } from "../allocator";
import {
  computeCycleCashflowComparison,
  computeFinancialHealthReport,
} from "../analytics";
import { getCycleWindow } from "../cycle";
import { groupWalletStats, inferWalletCategory } from "../walletGroups";

describe("inferWalletCategory & groupWalletStats", () => {
  it("classifies Indonesian banks, e-wallets, cash, and paylater cleanly", () => {
    expect(
      inferWalletCategory({ name: "BRI BritAma", icon: "account_balance" })
    ).toBe("bank");
    expect(
      inferWalletCategory({ name: "GoPay", icon: "account_balance_wallet" })
    ).toBe("ewallet");
    expect(inferWalletCategory({ name: "Tunai", icon: "payments" })).toBe(
      "cash"
    );
    expect(
      inferWalletCategory({ name: "SPayLater", icon: "credit_score" })
    ).toBe("paylater");
    expect(
      inferWalletCategory({
        name: "My Card",
        icon: "wallet",
        category: "paylater",
      })
    ).toBe("paylater");
  });

  it("groups accounts into all 4 canonical payment categories", () => {
    const wallets: Wallet[] = [
      { id: "w1", name: "Cash", icon: "payments", category: "cash", initialBalance: 120_000, sortOrder: 0 },
      { id: "w2", name: "BCA", icon: "account_balance", category: "bank", accountNumber: "1234567890", initialBalance: 2_000_000, sortOrder: 1 },
      { id: "w3", name: "SeaBank", icon: "account_balance", category: "bank", initialBalance: 500_000, sortOrder: 2 },
      { id: "w4", name: "DANA", icon: "account_balance_wallet", category: "ewallet", initialBalance: 30_000, sortOrder: 3 },
    ];

    const groups = groupWalletStats(
      wallets.map((wallet) => ({ wallet, balance: wallet.initialBalance })),
      50_000
    );

    expect(groups).toHaveLength(4);
    expect(groups.map((g) => g.category)).toEqual([
      "cash",
      "bank",
      "ewallet",
      "paylater",
    ]);
    expect(groups[1].count).toBe(2);
    expect(groups[1].totalBalance).toBe(2_500_000);
    expect(groups[2].hasLowBalance).toBe(true);
    expect(groups[3].count).toBe(0);
    expect(groups[3].totalBalance).toBe(0);
  });
});

describe("computeCycleCashflowComparison", () => {
  it("computes previous-cycle percentage deltas for expenses and income", () => {
    const prevTxs: Transaction[] = [
      {
        id: "p1",
        cycleKey: "2026-10-01",
        date: "2026-10-10",
        createdAt: 1,
        type: "expense",
        amount: 95_000,
        adminFee: 5_000,
        bucketId: "b_needs",
        walletId: "w_bank",
        note: "Groceries",
        tags: [],
      },
      {
        id: "p2",
        cycleKey: "2026-10-01",
        date: "2026-10-12",
        createdAt: 2,
        type: "extra_income",
        amount: 500_000,
        walletId: "w_bank",
        note: "Bonus",
        tags: [],
      },
    ];

    const curTxs: Transaction[] = [
      {
        id: "c1",
        cycleKey: "2026-11-01",
        date: "2026-11-10",
        createdAt: 3,
        type: "expense",
        amount: 120_000,
        bucketId: "b_needs",
        walletId: "w_bank",
        note: "Food",
        tags: [],
      },
      {
        id: "c2",
        cycleKey: "2026-11-01",
        date: "2026-11-11",
        createdAt: 4,
        type: "extra_income",
        amount: 600_000,
        walletId: "w_bank",
        note: "Freelance",
        tags: [],
      },
    ];

    const cmp = computeCycleCashflowComparison(curTxs, prevTxs);
    expect(cmp.currentExpense).toBe(120_000);
    expect(cmp.prevExpense).toBe(100_000);
    expect(cmp.expenseDeltaPct).toBe(20);
    expect(cmp.currentIncome).toBe(600_000);
    expect(cmp.prevIncome).toBe(500_000);
    expect(cmp.incomeDeltaPct).toBe(20);

    const noPrev = computeCycleCashflowComparison(curTxs, []);
    expect(noPrev.expenseDeltaPct).toBeNull();
    expect(noPrev.incomeDeltaPct).toBeNull();
  });
});

describe("refined Pacing & Habits in Monthly Health Score", () => {
  it("applies early-cycle grace buffer and credits natural calm days", () => {
    const earlyRef = new Date(2026, 11, 2); // Day 2 of cycle (~6.5% elapsed)
    const cycle = getCycleWindow(earlyRef, "monthly", 1);
    const txs: Transaction[] = [
      {
        id: "e1",
        cycleKey: cycle.cycleKey,
        date: "2026-12-01",
        createdAt: 1,
        type: "expense",
        amount: 450_000, // 15% of 3,000,000 -> within 12% early grace buffer
        bucketId: "b_needs",
        walletId: "w_bank",
        note: "Monthly Transit Pass",
        tags: [],
      },
    ];

    const summary = computeCycleSummary({
      settings: { ...DEFAULT_SETTINGS, monthlyAllowance: 3_000_000 },
      cycle,
      buckets: DEFAULT_BUCKETS,
      subBuckets: DEFAULT_SUB_BUCKETS,
      fixedCosts: [],
      wallets: [
        { id: "w_bank", name: "BCA", icon: "account_balance", initialBalance: 3_000_000, sortOrder: 0 },
      ],
      cycleTransactions: txs,
      allTransactions: txs,
    });

    const report = computeFinancialHealthReport(summary, txs, txs, [], []);
    expect(report.pillars.pacingScore).toBe(25);
    expect(report.pacingHint).toBe("On cycle pace");
    // Dec 2 had 0 spend -> counts as 1 quiet day + 1 calm day + 4 mindful control pts
    expect(report.pillars.habitScore).toBeGreaterThanOrEqual(10);
    expect(report.habitHint).toContain("calm");
  });
});
