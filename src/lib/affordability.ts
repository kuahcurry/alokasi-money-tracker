import type { BucketStat, CycleSummary } from "./allocator";

export type AffordabilityVerdict = "comfortable" | "tight" | "over";
export type SavingsStudyVerdict = "realistic" | "needs_trim" | "stretch";

export interface AffordabilityResult {
  verdict: AffordabilityVerdict;
  remainingBefore: number;
  remainingAfter: number;
  safePerDayBefore: number;
  safePerDayAfter: number;
  pctOfRemaining: number;
  exceedsDailyLimit: boolean;
  projectedTodaySpend: number;
}

/**
 * Previews how an optional purchase impacts a bucket's remaining balance, safe/day pace, and daily cap.
 */
export function evaluateAffordability(opts: {
  price: number;
  bucketStat: BucketStat;
  daysRemaining: number;
}): AffordabilityResult {
  const price = Math.max(0, Math.round(opts.price));
  const days = Math.max(1, opts.daysRemaining);
  const { bucketStat } = opts;

  const remainingBefore = bucketStat.remaining;
  const remainingAfter = remainingBefore - price;
  const safePerDayBefore = bucketStat.safePerDay;
  const safePerDayAfter = Math.floor(Math.max(0, remainingAfter) / days);
  const pctOfRemaining =
    remainingBefore > 0
      ? Math.round((price / remainingBefore) * 100)
      : price > 0
        ? 100
        : 0;

  const projectedTodaySpend = bucketStat.todaySpent + price;
  const exceedsDailyLimit =
    bucketStat.dailyLimit !== null &&
    bucketStat.dailyLimit > 0 &&
    projectedTodaySpend > bucketStat.dailyLimit;

  let verdict: AffordabilityVerdict = "comfortable";
  if (remainingAfter < 0 || exceedsDailyLimit) {
    verdict = "over";
  } else if (
    pctOfRemaining >= 50 ||
    (safePerDayBefore > 0 && safePerDayAfter < safePerDayBefore * 0.6)
  ) {
    verdict = "tight";
  }

  return {
    verdict,
    remainingBefore,
    remainingAfter,
    safePerDayBefore,
    safePerDayAfter,
    pctOfRemaining,
    exceedsDailyLimit,
    projectedTodaySpend,
  };
}

export interface SavingsStudyResult {
  price: number;
  alreadySaved: number;
  remainingToSave: number;
  targetMonths: number;
  requiredPerMonth: number;
  requiredPerDay: number;
  pctOfAllowance: number;
  baseMonthlyCapacity: number;
  boostedMonthlyCapacity: number;
  shiftAmountPerMonth: number;
  monthlyShortfall: number;
  dailyTrimNeeded: number;
  recommendedMonths: number;
  monthsSavedByShift: number;
  verdict: SavingsStudyVerdict;
  targetDateISO: string;
  targetDateLabel: string;
}

/**
 * Evaluates a multi-month savings plan for a desired purchase against the user's
 * real Alokasi savings allocation, historical monthly surplus, and optional bucket trim shift.
 */
export function evaluateSavingsStudy(opts: {
  price: number;
  alreadySaved?: number;
  targetMonths: number;
  summary: CycleSummary;
  historicalAvgMonthlySaved?: number;
  shiftPct?: number;
  now?: Date;
}): SavingsStudyResult {
  const price = Math.max(0, Math.round(opts.price));
  const alreadySaved = Math.max(0, Math.round(opts.alreadySaved ?? 0));
  const remainingToSave = Math.max(0, price - alreadySaved);
  const targetMonths = Math.max(1, Math.min(60, Math.round(opts.targetMonths)));
  const shiftPct = Math.max(0, Math.min(30, Math.round(opts.shiftPct ?? 0)));
  const now = opts.now ?? new Date();

  const requiredPerMonth =
    remainingToSave > 0 ? Math.ceil(remainingToSave / targetMonths) : 0;
  const requiredPerDay =
    requiredPerMonth > 0 ? Math.ceil(requiredPerMonth / 30) : 0;

  const allowanceBasis = Math.max(
    1,
    opts.summary.grossAllowance || opts.summary.distributableAllowance
  );
  const pctOfAllowance =
    requiredPerMonth > 0
      ? Math.round((requiredPerMonth / allowanceBasis) * 1000) / 10
      : 0;

  const savingsBucketAllocated = opts.summary.bucketStats
    .filter((b) => b.bucket.isSavingsBucket)
    .reduce((sum, b) => sum + Math.max(0, b.allocated), 0);

  const histAvg = Math.max(0, Math.round(opts.historicalAvgMonthlySaved ?? 0));
  const fallbackCapacity = Math.round(opts.summary.distributableAllowance * 0.15);

  let baseMonthlyCapacity = savingsBucketAllocated;
  if (baseMonthlyCapacity <= 0) {
    baseMonthlyCapacity = histAvg > 0 ? histAvg : fallbackCapacity;
  } else if (histAvg > 0) {
    baseMonthlyCapacity = Math.max(
      savingsBucketAllocated,
      Math.round((savingsBucketAllocated + histAvg) / 2)
    );
  }

  const shiftAmountPerMonth = Math.round(
    (opts.summary.distributableAllowance * shiftPct) / 100
  );
  const boostedMonthlyCapacity = baseMonthlyCapacity + shiftAmountPerMonth;

  const monthlyShortfall = Math.max(0, requiredPerMonth - boostedMonthlyCapacity);
  const dailyTrimNeeded =
    monthlyShortfall > 0 ? Math.ceil(monthlyShortfall / 30) : 0;

  const baseMonths =
    remainingToSave > 0 && baseMonthlyCapacity > 0
      ? Math.max(1, Math.ceil(remainingToSave / baseMonthlyCapacity))
      : targetMonths;
  const recommendedMonths =
    remainingToSave > 0 && boostedMonthlyCapacity > 0
      ? Math.max(1, Math.ceil(remainingToSave / boostedMonthlyCapacity))
      : remainingToSave === 0
        ? 0
        : targetMonths;
  const monthsSavedByShift =
    shiftPct > 0 && remainingToSave > 0 && baseMonthlyCapacity > 0
      ? Math.max(0, baseMonths - recommendedMonths)
      : 0;

  let verdict: SavingsStudyVerdict = "realistic";
  if (remainingToSave === 0 || requiredPerMonth <= boostedMonthlyCapacity) {
    verdict = "realistic";
  } else if (
    boostedMonthlyCapacity > 0 &&
    requiredPerMonth <= boostedMonthlyCapacity * 1.5
  ) {
    verdict = "needs_trim";
  } else {
    verdict = "stretch";
  }

  const targetDate = new Date(
    now.getFullYear(),
    now.getMonth() + targetMonths,
    Math.min(28, now.getDate())
  );
  const y = targetDate.getFullYear();
  const m = String(targetDate.getMonth() + 1).padStart(2, "0");
  const d = String(targetDate.getDate()).padStart(2, "0");
  const targetDateISO = `${y}-${m}-${d}`;
  const targetDateLabel = targetDate.toLocaleDateString("en-GB", {
    month: "short",
    year: "numeric",
  });

  return {
    price,
    alreadySaved,
    remainingToSave,
    targetMonths,
    requiredPerMonth,
    requiredPerDay,
    pctOfAllowance,
    baseMonthlyCapacity,
    boostedMonthlyCapacity,
    shiftAmountPerMonth,
    monthlyShortfall,
    dailyTrimNeeded,
    recommendedMonths,
    monthsSavedByShift,
    verdict,
    targetDateISO,
    targetDateLabel,
  };
}
