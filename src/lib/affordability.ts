import type { BucketStat } from "./allocator";

export type AffordabilityVerdict = "comfortable" | "tight" | "over";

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
