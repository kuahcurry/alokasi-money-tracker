import { describe, expect, it } from "vitest";
import type {
  AppSettings,
  Bucket,
  IOURecord,
  Transaction,
  Wallet,
} from "@/db/types";
import { computeCycleSummary } from "../allocator";
import {
  computeHiddenFeesSummary,
  computeNetLiquidSummary,
} from "../analytics";
import { getCycleWindow, getShiftedCycleWindow } from "../cycle";

describe("getShiftedCycleWindow", () => {
  it("steps cleanly backward across monthly payday cycles", () => {
    const ref = new Date(2026, 5, 10); // Jun 10 -> May 25 - Jun 24
    const cur = getShiftedCycleWindow(ref, "monthly", 25, 0);
    const prev1 = getShiftedCycleWindow(ref, "monthly", 25, -1);
    const prev2 = getShiftedCycleWindow(ref, "monthly", 25, -2);

    expect(cur.startDate).toBe("2026-05-25");
    expect(cur.endDate).toBe("2026-06-24");
    expect(prev1.startDate).toBe("2026-04-25");
    expect(prev1.endDate).toBe("2026-05-24");
    expect(prev1.progressPct).toBe(100);
    expect(prev2.startDate).toBe("2026-03-25");
    expect(prev2.endDate).toBe("2026-04-24");
  });

  it("steps cleanly across weekly and biweekly cycles", () => {
    const ref = new Date(2026, 2, 18);
    const w0 = getShiftedCycleWindow(ref, "weekly", 1, 0);
    const w1 = getShiftedCycleWindow(ref, "weekly", 1, -1);
    expect(w1.endDate < w0.startDate).toBe(true);
    expect(w1.totalDays).toBe(7);

    const bw0 = getShiftedCycleWindow(ref, "biweekly", 1, 0);
    const bw1 = getShiftedCycleWindow(ref, "biweekly", 1, -1);
    expect(bw1.endDate < bw0.startDate).toBe(true);
    expect(bw1.totalDays).toBe(14);
  });
});

describe("adminFee and parkingFee accounting", () => {
  const settings: AppSettings = {
    id: "default",
    currency: "IDR",
    monthlyAllowance: 3_000_000,
    cycleType: "monthly",
    paydayDay: 1,
    fixedFirstMode: false,
    theme: "oled",
    privacyBlur: false,
    onboardingCompleted: true,
    updatedAt: 0,
  };

  const buckets: Bucket[] = [
    {
      id: "b_needs",
      name: "Needs",
      icon: "restaurant",
      color: "blue",
      percentage: 100,
      rolloverRule: "reset",
      carryOverBalance: 0,
      isSavingsBucket: false,
      sortOrder: 0,
      archived: false,
    },
  ];

  const wallets: Wallet[] = [
    { id: "w_bri", name: "BRI", icon: "account_balance", initialBalance: 1_000_000, sortOrder: 0 },
    { id: "w_gopay", name: "GoPay", icon: "wallet", initialBalance: 100_000, sortOrder: 1 },
  ];

  it("deducts adminFee & parkingFee on expenses and adminFee only from source wallet on transfers", () => {
    const cycle = getCycleWindow(new Date(2026, 4, 15), "monthly", 1);
    const txs: Transaction[] = [
      {
        id: "tx1",
        cycleKey: cycle.cycleKey,
        date: "2026-05-10",
        createdAt: 1,
        type: "expense",
        amount: 50_000,
        adminFee: 2_500,
        parkingFee: 3_000,
        bucketId: "b_needs",
        walletId: "w_bri",
        note: "Groceries",
        tags: [],
      },
      {
        id: "tx2",
        cycleKey: cycle.cycleKey,
        date: "2026-05-11",
        createdAt: 2,
        type: "wallet_transfer",
        amount: 200_000,
        adminFee: 6_500,
        walletId: "w_bri",
        toWalletId: "w_gopay",
        note: "Topup GoPay",
        tags: [],
      },
    ];

    const summary = computeCycleSummary({
      settings,
      cycle,
      buckets,
      subBuckets: [],
      fixedCosts: [],
      wallets,
      cycleTransactions: txs,
      allTransactions: txs,
    });

    // Bucket spend includes expense amount + admin + parking = 55,500 (not wallet transfer)
    expect(summary.totalSpent).toBe(55_500);

    const bri = summary.walletStats.find((w) => w.wallet.id === "w_bri")!;
    const gopay = summary.walletStats.find((w) => w.wallet.id === "w_gopay")!;
    // BRI: 1,000,000 - 55,500 (expense+fees) - 206,500 (transfer+admin) = 738,000
    expect(bri.balance).toBe(738_000);
    // GoPay receives exact transfer principal 200,000 -> 300,000
    expect(gopay.balance).toBe(300_000);

    const hidden = computeHiddenFeesSummary(txs, summary.totalSpent);
    expect(hidden.adminFeeTotal).toBe(9_000);
    expect(hidden.adminFeeCount).toBe(2);
    expect(hidden.parkingFeeTotal).toBe(3_000);
    expect(hidden.parkingFeeCount).toBe(1);
    expect(hidden.combinedTotal).toBe(12_000);
    expect(hidden.totalTxWithFees).toBe(2);
  });
});

describe("computeNetLiquidSummary", () => {
  it("combines cash across wallets plus open owed_to_me minus open i_owe", () => {
    const ious: IOURecord[] = [
      {
        id: "i1",
        person: "Budi",
        amount: 150_000,
        direction: "owed_to_me",
        note: "Dinner",
        date: "2026-05-10",
        status: "open",
        createdAt: 1,
      },
      {
        id: "i2",
        person: "Andi",
        amount: 50_000,
        direction: "i_owe",
        note: "Coffee",
        date: "2026-05-11",
        status: "open",
        createdAt: 2,
      },
      {
        id: "i3",
        person: "Settled",
        amount: 999_000,
        direction: "owed_to_me",
        note: "Done",
        date: "2026-05-01",
        status: "settled",
        createdAt: 3,
      },
    ];

    const net = computeNetLiquidSummary(
      [
        {
          wallet: { id: "w1", name: "BRI", icon: "account_balance", initialBalance: 0, sortOrder: 0 },
          balance: 700_000,
        },
        {
          wallet: { id: "w2", name: "Cash", icon: "payments", initialBalance: 0, sortOrder: 1 },
          balance: 100_000,
        },
      ],
      ious
    );

    expect(net.walletsTotal).toBe(800_000);
    expect(net.owedToMeTotal).toBe(150_000);
    expect(net.iOweTotal).toBe(50_000);
    expect(net.netLiquid).toBe(900_000);
  });
});
