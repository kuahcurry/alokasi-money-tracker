import { describe, expect, it } from "vitest";
import {
  DEFAULT_BUCKETS,
  DEFAULT_SETTINGS,
  DEFAULT_SUB_BUCKETS,
  DEFAULT_WALLETS,
} from "@/db/seed";
import type { Transaction } from "@/db/types";
import { evaluateSavingsStudy } from "../affordability";
import { computeCycleSummary } from "../allocator";
import { getCycleWindow } from "../cycle";
import {
  buildMailtoUrl,
  computeWeeklyReport,
  formatWeeklyReportEmail,
} from "../reports";

describe("evaluateSavingsStudy (Can I Afford — Save For It)", () => {
  const refNow = new Date(2026, 11, 4);
  const cycle = getCycleWindow(refNow, "monthly", 1);
  const summary = computeCycleSummary({
    settings: { ...DEFAULT_SETTINGS, monthlyAllowance: 3_000_000 },
    cycle,
    buckets: DEFAULT_BUCKETS, // Savings = 20% -> Rp 600,000/mo
    subBuckets: DEFAULT_SUB_BUCKETS,
    fixedCosts: [],
    wallets: DEFAULT_WALLETS,
    cycleTransactions: [],
    allTransactions: [],
  });

  it("marks realistic plans within monthly savings capacity", () => {
    const study = evaluateSavingsStudy({
      price: 3_600_000,
      alreadySaved: 600_000,
      targetMonths: 6, // 3,000,000 / 6 = 500,000/mo <= 600,000 capacity
      summary,
      now: refNow,
    });
    expect(study.remainingToSave).toBe(3_000_000);
    expect(study.requiredPerMonth).toBe(500_000);
    expect(study.verdict).toBe("realistic");
    expect(study.monthlyShortfall).toBe(0);
    expect(study.targetDateISO).toBe("2027-06-04");
  });

  it("calculates shortfall, recommended months, and Bucket Trim Simulator acceleration", () => {
    const baseStudy = evaluateSavingsStudy({
      price: 6_000_000,
      targetMonths: 6, // 1,000,000/mo vs 600,000 capacity -> stretch/needs_trim
      summary,
      shiftPct: 0,
      now: refNow,
    });
    expect(baseStudy.requiredPerMonth).toBe(1_000_000);
    expect(baseStudy.monthlyShortfall).toBe(400_000);
    expect(baseStudy.recommendedMonths).toBe(10); // 6jt / 600rb = 10m

    // Shifting +10% of 3jt = +300,000/mo -> capacity becomes 900,000/mo -> 7 months (saves 3 months!)
    const shifted = evaluateSavingsStudy({
      price: 6_000_000,
      targetMonths: 6,
      summary,
      shiftPct: 10,
      now: refNow,
    });
    expect(shifted.shiftAmountPerMonth).toBe(300_000);
    expect(shifted.boostedMonthlyCapacity).toBe(900_000);
    expect(shifted.recommendedMonths).toBe(7);
    expect(shifted.monthsSavedByShift).toBe(3);
    expect(shifted.verdict).toBe("needs_trim");
  });
});

describe("Weekly & Monthly Email Reports helpers", () => {
  const refNow = new Date(2026, 11, 10); // Dec 10 -> week: Dec 4..10, prev: Nov 27..Dec 3
  const cycle = getCycleWindow(refNow, "monthly", 1);

  const txs: Transaction[] = [
    {
      id: "w1",
      cycleKey: cycle.cycleKey,
      date: "2026-12-08",
      createdAt: 1,
      type: "expense",
      amount: 100_000,
      adminFee: 2_500,
      parkingFee: 2_000,
      bucketId: "b_needs",
      walletId: "w_bank",
      note: "Groceries",
      tags: [],
    },
    {
      id: "p1",
      cycleKey: "2026-11-01",
      date: "2026-12-01",
      createdAt: 2,
      type: "expense",
      amount: 200_000,
      bucketId: "b_wants",
      walletId: "w_bank",
      note: "Prior week",
      tags: [],
    },
  ];

  const summary = computeCycleSummary({
    settings: DEFAULT_SETTINGS,
    cycle,
    buckets: DEFAULT_BUCKETS,
    subBuckets: DEFAULT_SUB_BUCKETS,
    fixedCosts: [],
    wallets: DEFAULT_WALLETS,
    cycleTransactions: txs,
    allTransactions: txs,
  });

  it("computes 7-day weekly report with previous-week delta and builds valid mailto URL", () => {
    const report = computeWeeklyReport({
      allTransactions: txs,
      buckets: DEFAULT_BUCKETS,
      summary,
      ious: [],
      now: refNow,
    });

    expect(report.totalSpent).toBe(104_500);
    expect(report.prevWeekSpent).toBe(200_000);
    expect(report.spentDeltaPct).toBe(-47.7);
    expect(report.hiddenFees.combinedTotal).toBe(4_500);

    const email = formatWeeklyReportEmail(report);
    expect(email.subject).toContain("Alokasi Weekly Report");
    expect(email.body).toContain("Biaya Admin & Parkir");

    const url = buildMailtoUrl({
      to: "user@example.com",
      subject: email.subject,
      body: email.body,
    });
    expect(url.startsWith("mailto:user%40example.com?")).toBe(true);
    expect(url).not.toContain("+");
  });
});
