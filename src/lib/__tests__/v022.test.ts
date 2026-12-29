import { describe, expect, it } from "vitest";
import type { Bucket, SubBucket, Transaction, Wallet } from "@/db/types";
import { computeCycleSummary } from "@/lib/allocator";
import { CHANGELOG } from "@/lib/changelog";
import { parseIDRInput } from "@/lib/currency";
import { parseNaturalExpense } from "@/lib/nlp";

const BUCKETS: Bucket[] = [
  {
    id: "b_needs",
    name: "Needs",
    icon: "home",
    color: "emerald",
    percentage: 50,
    rolloverRule: "reset",
    carryOverBalance: 0,
    isSavingsBucket: false,
    sortOrder: 0,
    archived: false,
  },
  {
    id: "b_wants",
    name: "Wants",
    icon: "shopping_bag",
    color: "violet",
    percentage: 30,
    rolloverRule: "reset",
    carryOverBalance: 0,
    isSavingsBucket: false,
    sortOrder: 1,
    archived: false,
  },
  {
    id: "b_savings",
    name: "Savings",
    icon: "savings",
    color: "blue",
    percentage: 20,
    rolloverRule: "carry_over",
    carryOverBalance: 0,
    isSavingsBucket: true,
    sortOrder: 2,
    archived: false,
  },
];

const SUB_BUCKETS: SubBucket[] = [
  { id: "sb_food", bucketId: "b_needs", name: "Foods", icon: "restaurant", percentage: 60, sortOrder: 0 },
  { id: "sb_snack", bucketId: "b_wants", name: "Snacks", icon: "local_cafe", percentage: 40, sortOrder: 0 },
];

const WALLETS: Wallet[] = [
  { id: "w_bri", name: "BRImo", icon: "account_balance", category: "bank", initialBalance: 1_000_000, sortOrder: 0 },
  { id: "w_sopay", name: "ShopeePay", icon: "wallet", category: "ewallet", initialBalance: 300_000, sortOrder: 1 },
  { id: "w_sea", name: "SeaBank Tabungan", icon: "savings", category: "bank", isSavingsWallet: true, initialBalance: 500_000, sortOrder: 2 },
];

describe("v0.2.2 direct savings wallet & natural sentence input", () => {
  it("parses Indonesian ribu/juta shorthand in parseIDRInput", () => {
    expect(parseIDRInput("15 ribu")).toBe(15_000);
    expect(parseIDRInput("1.5 juta")).toBe(1_500_000);
    expect(parseIDRInput("25k")).toBe(25_000);
    expect(parseIDRInput("10rb")).toBe(10_000);
  });

  it("parses everyday natural sentences cleanly with note extraction", () => {
    const foodEntry = parseNaturalExpense(
      "15 Ribu Pentol Brimo Makan",
      BUCKETS,
      SUB_BUCKETS,
      WALLETS
    );
    expect(foodEntry.type).toBe("expense");
    expect(foodEntry.amount).toBe(15_000);
    expect(foodEntry.note).toBe("Pentol");
    expect(foodEntry.walletId).toBe("w_bri");
    expect(foodEntry.bucketId).toBe("b_needs");

    const wantsEntry = parseNaturalExpense(
      "15k Pentol Sopay Wants",
      BUCKETS,
      SUB_BUCKETS,
      WALLETS
    );
    expect(wantsEntry.type).toBe("expense");
    expect(wantsEntry.amount).toBe(15_000);
    expect(wantsEntry.note).toBe("Pentol");
    expect(wantsEntry.walletId).toBe("w_sopay");
    expect(wantsEntry.bucketId).toBe("b_wants");

    const transferEntry = parseNaturalExpense(
      "500rb brimo ke seabank",
      BUCKETS,
      SUB_BUCKETS,
      WALLETS
    );
    expect(transferEntry.type).toBe("wallet_transfer");
    expect(transferEntry.amount).toBe(500_000);
    expect(transferEntry.walletId).toBe("w_bri");
    expect(transferEntry.toWalletId).toBe("w_sea");
  });

  it("auto-credits Savings bucket on transfer into an isSavingsWallet bank", () => {
    const tx: Transaction = {
      id: "tx_save_1",
      createdAt: 1,
      cycleKey: "2026-12",
      date: "2026-12-29",
      type: "wallet_transfer",
      amount: 200_000,
      walletId: "w_bri",
      toWalletId: "w_sea",
      note: "Tabungan bulanan",
      tags: [],
    };

    const summary = computeCycleSummary({
      settings: {
        id: "default",
        currency: "IDR",
        monthlyAllowance: 2_000_000,
        cycleType: "monthly",
        paydayDay: 1,
        fixedFirstMode: false,
        theme: "oled",
        privacyBlur: false,
        onboardingCompleted: true,
        updatedAt: 1,
      },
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
      buckets: BUCKETS,
      subBuckets: SUB_BUCKETS,
      fixedCosts: [],
      wallets: WALLETS,
      cycleTransactions: [tx],
      allTransactions: [tx],
    });

    const savingsStat = summary.bucketStats.find((b) => b.bucket.id === "b_savings");
    expect(savingsStat?.spent).toBe(200_000);
    expect(savingsStat?.remaining).toBe(200_000);

    const briBal = summary.walletStats.find((w) => w.wallet.id === "w_bri")?.balance;
    const seaBal = summary.walletStats.find((w) => w.wallet.id === "w_sea")?.balance;
    expect(briBal).toBe(800_000);
    expect(seaBal).toBe(700_000);
    expect(CHANGELOG[0].version).toBe("0.2.2");
  });
});
