import { describe, expect, it } from "vitest";
import type { BucketStat } from "../allocator";
import { evaluateAffordability } from "../affordability";
import {
  computeBudgetReversePlan,
  computeGoalPace,
  computeTaxAndDiscount,
  evaluateMoneyExpression,
} from "../calculator";

describe("evaluateMoneyExpression", () => {
  it("evaluates Indonesian rb and jt shorthands cleanly", () => {
    expect(evaluateMoneyExpression("45rb * 3 + 12rb").value).toBe(147_000);
    expect(evaluateMoneyExpression("1.5jt / 30").value).toBe(50_000);
    expect(evaluateMoneyExpression("(25rb + 15k) × 2").value).toBe(80_000);
    expect(evaluateMoneyExpression("50.000 + 25.000").value).toBe(75_000);
  });

  it("handles invalid expressions safely without throwing", () => {
    expect(evaluateMoneyExpression("").value).toBeNull();
    expect(evaluateMoneyExpression("10 / 0").value).toBeNull();
    expect(evaluateMoneyExpression("abc + 10").value).toBeNull();
  });
});

describe("computeTaxAndDiscount", () => {
  it("calculates capped discount, service charge, and PB1 tax in order", () => {
    const res = computeTaxAndDiscount({
      subtotal: 200_000,
      discountPct: 30,
      discountCap: 25_000,
      servicePct: 5,
      taxPct: 10,
    });
    expect(res.discountAmount).toBe(25_000);
    expect(res.afterDiscount).toBe(175_000);
    expect(res.serviceAmount).toBe(8_750);
    expect(res.taxAmount).toBe(18_375);
    expect(res.finalTotal).toBe(202_125);
  });
});

describe("computeBudgetReversePlan & computeGoalPace", () => {
  it("converts daily target into allowance percentage", () => {
    const plan = computeBudgetReversePlan({
      dailyAmount: 50_000,
      daysPerCycle: 30,
      allowance: 3_200_000,
    });
    expect(plan.cycleTotal).toBe(1_500_000);
    expect(plan.pctOfAllowance).toBe(46.88);
  });

  it("computes remaining monthly and daily goal savings pace", () => {
    const pace = computeGoalPace({
      targetAmount: 5_000_000,
      currentAmount: 1_400_000,
      months: 6,
    });
    expect(pace.remaining).toBe(3_600_000);
    expect(pace.perMonth).toBe(600_000);
    expect(pace.perDay).toBe(20_000);
  });
});

describe("evaluateAffordability", () => {
  const baseStat: BucketStat = {
    bucket: {
      id: "b_wants",
      name: "Wants",
      icon: "shopping_bag",
      color: "amber",
      percentage: 25,
      rolloverRule: "reset",
      carryOverBalance: 0,
      isSavingsBucket: false,
      dailyLimit: 100_000,
      sortOrder: 1,
      archived: false,
    },
    allocated: 1_000_000,
    carryOver: 0,
    extraIncome: 0,
    transfersNet: 0,
    available: 1_000_000,
    spent: 400_000,
    remaining: 600_000,
    spentPct: 40,
    burnRateDelta: 0,
    safePerDay: 60_000,
    todaySpent: 20_000,
    dailyLimit: 100_000,
    todayLimitPct: 20,
    isOverDailyLimit: false,
    dailyLimitBreachDays: 0,
    avgDailySpent: 20_000,
    status: "ok",
    subBuckets: [],
  };

  it("reports comfortable, tight, and over verdicts accurately", () => {
    const comfortable = evaluateAffordability({
      price: 50_000,
      bucketStat: baseStat,
      daysRemaining: 10,
    });
    expect(comfortable.verdict).toBe("comfortable");
    expect(comfortable.safePerDayAfter).toBe(55_000);

    const tight = evaluateAffordability({
      price: 75_000,
      bucketStat: { ...baseStat, bucket: { ...baseStat.bucket, dailyLimit: null }, dailyLimit: null },
      daysRemaining: 10,
    });
    expect(tight.verdict).toBe("comfortable");

    const tightHalf = evaluateAffordability({
      price: 350_000,
      bucketStat: { ...baseStat, bucket: { ...baseStat.bucket, dailyLimit: null }, dailyLimit: null },
      daysRemaining: 10,
    });
    expect(tightHalf.verdict).toBe("tight");

    const overDaily = evaluateAffordability({
      price: 90_000,
      bucketStat: baseStat,
      daysRemaining: 10,
    });
    expect(overDaily.exceedsDailyLimit).toBe(true);
    expect(overDaily.verdict).toBe("over");

    const overTotal = evaluateAffordability({
      price: 700_000,
      bucketStat: baseStat,
      daysRemaining: 10,
    });
    expect(overTotal.verdict).toBe("over");
  });
});
