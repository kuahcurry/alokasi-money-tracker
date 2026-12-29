import type {
  AppSettings,
  Bucket,
  FixedCost,
  SubBucket,
  Transaction,
  Wallet,
} from "@/db/types";
import type { CycleWindow } from "./cycle";
import { getTodayISO } from "./utils";

export type BucketHealthStatus = "ok" | "warn75" | "warn90" | "over";

export function getTransactionFees(
  tx: Pick<Transaction, "adminFee" | "parkingFee">
): number {
  const admin =
    typeof tx.adminFee === "number" && Number.isFinite(tx.adminFee) && tx.adminFee > 0
      ? Math.round(tx.adminFee)
      : 0;
  const parking =
    typeof tx.parkingFee === "number" && Number.isFinite(tx.parkingFee) && tx.parkingFee > 0
      ? Math.round(tx.parkingFee)
      : 0;
  return admin + parking;
}

export interface SubBucketStat {
  subBucket: SubBucket;
  allocated: number;
  spent: number;
  remaining: number;
  spentPct: number;
}

export interface BucketStat {
  bucket: Bucket;
  allocated: number;
  carryOver: number;
  extraIncome: number;
  transfersNet: number;
  available: number;
  spent: number;
  remaining: number;
  spentPct: number;
  burnRateDelta: number;
  safePerDay: number;
  todaySpent: number;
  dailyLimit: number | null;
  todayLimitPct: number | null;
  isOverDailyLimit: boolean;
  dailyLimitBreachDays: number;
  avgDailySpent: number;
  status: BucketHealthStatus;
  subBuckets: SubBucketStat[];
}

export interface WalletStat {
  wallet: Wallet;
  balance: number;
}

export interface CycleSummary {
  cycle: CycleWindow;
  grossAllowance: number;
  fixedTotal: number;
  distributableAllowance: number;
  totalCarryOver: number;
  totalExtraIncome: number;
  receivedTowardTarget: number;
  totalAvailable: number;
  totalSpent: number;
  totalRemaining: number;
  overallSpentPct: number;
  safeToSpendPerDay: number;
  bucketStats: BucketStat[];
  walletStats: WalletStat[];
}

export function allocateByPercentage(
  totalAmount: number,
  items: Array<{ id: string; percentage: number }>
): Record<string, number> {
  const result: Record<string, number> = {};
  if (items.length === 0) return result;

  const safeTotal = Math.round(totalAmount);
  if (safeTotal === 0) {
    for (const item of items) result[item.id] = 0;
    return result;
  }

  const sign = safeTotal < 0 ? -1 : 1;
  const absTotal = Math.abs(safeTotal);

  const shares = items.map((item, idx) => {
    const exact = (absTotal * Math.max(0, item.percentage)) / 100;
    const floorVal = Math.floor(exact);
    return {
      id: item.id,
      idx,
      floorVal,
      remainder: exact - floorVal,
    };
  });

  const allocatedSum = shares.reduce((acc, s) => acc + s.floorVal, 0);
  let leftover = absTotal - allocatedSum;

  const sortedByRemainder = [...shares].sort((a, b) => {
    if (b.remainder !== a.remainder) return b.remainder - a.remainder;
    return a.idx - b.idx;
  });

  for (let i = 0; i < sortedByRemainder.length && leftover > 0; i++) {
    sortedByRemainder[i].floorVal += 1;
    leftover -= 1;
  }

  for (const share of shares) {
    result[share.id] = share.floorVal * sign;
  }
  return result;
}

export function validatePercentages(percentages: number[]): {
  sum: number;
  isValid: boolean;
  remaining: number;
} {
  const rawSum = percentages.reduce((acc, p) => acc + (Number.isFinite(p) ? p : 0), 0);
  const sum = Math.round(rawSum * 100) / 100;
  const remaining = Math.round((100 - sum) * 100) / 100;
  return {
    sum,
    isValid: Math.abs(sum - 100) < 0.01,
    remaining,
  };
}

export function autoBalancePercentages(
  items: Array<{ id: string; percentage: number }>,
  lockedId?: string
): Record<string, number> {
  const result: Record<string, number> = {};
  if (items.length === 0) return result;

  if (items.length === 1) {
    result[items[0].id] = 100;
    return result;
  }

  const locked = lockedId ? items.find((i) => i.id === lockedId) : undefined;
  const lockedPct = locked ? Math.max(0, Math.min(100, Math.round(locked.percentage))) : 0;
  if (locked) {
    result[locked.id] = lockedPct;
  }

  const adjustable = items.filter((i) => i.id !== lockedId);
  const targetForAdjustable = 100 - lockedPct;
  const currentAdjustableSum = adjustable.reduce((acc, i) => acc + Math.max(0, i.percentage), 0);

  if (currentAdjustableSum <= 0) {
    const even = Math.floor(targetForAdjustable / adjustable.length);
    let rem = targetForAdjustable - even * adjustable.length;
    for (const item of adjustable) {
      result[item.id] = even + (rem > 0 ? 1 : 0);
      if (rem > 0) rem -= 1;
    }
    return result;
  }

  const scaled = allocateByPercentage(
    targetForAdjustable,
    adjustable.map((i) => ({
      id: i.id,
      percentage: (Math.max(0, i.percentage) / currentAdjustableSum) * 100,
    }))
  );

  for (const item of adjustable) {
    result[item.id] = scaled[item.id] ?? 0;
  }
  return result;
}

export function nominalsToPercentages(
  items: Array<{ id: string; amount: number }>,
  totalAllowance: number
): Record<string, number> {
  const result: Record<string, number> = {};
  if (items.length === 0) return result;
  const safeTotal = Math.max(0, Math.round(totalAllowance));
  if (safeTotal <= 0) {
    for (const item of items) result[item.id] = 0;
    return result;
  }

  const cleaned = items.map((item, idx) => ({
    id: item.id,
    idx,
    amount: Math.max(0, Math.round(item.amount)),
  }));
  const sumAmounts = cleaned.reduce((s, item) => s + item.amount, 0);

  if (Math.abs(sumAmounts - safeTotal) <= 1) {
    const shares = cleaned.map((item) => {
      const exactBps = (item.amount / safeTotal) * 10000;
      const floorBps = Math.floor(exactBps);
      return {
        id: item.id,
        idx: item.idx,
        floorBps,
        remainder: exactBps - floorBps,
      };
    });
    const bpsSum = shares.reduce((s, x) => s + x.floorBps, 0);
    let leftover = 10000 - bpsSum;
    const sorted = [...shares].sort((a, b) => {
      if (b.remainder !== a.remainder) return b.remainder - a.remainder;
      return a.idx - b.idx;
    });
    for (let i = 0; i < sorted.length && leftover > 0; i++) {
      sorted[i].floorBps += 1;
      leftover -= 1;
    }
    for (const s of shares) {
      result[s.id] = s.floorBps / 100;
    }
    return result;
  }

  for (const item of cleaned) {
    result[item.id] = Math.round((item.amount / safeTotal) * 10000) / 100;
  }
  return result;
}

export function computeCycleSummary(params: {
  settings: AppSettings;
  cycle: CycleWindow;
  buckets: Bucket[];
  subBuckets: SubBucket[];
  fixedCosts: FixedCost[];
  wallets: Wallet[];
  cycleTransactions: Transaction[];
  allTransactions: Transaction[];
}): CycleSummary {
  const {
    settings,
    cycle,
    buckets,
    subBuckets,
    fixedCosts,
    wallets,
    cycleTransactions,
    allTransactions,
  } = params;

  const activeBuckets = [...buckets]
    .filter((b) => !b.archived)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const grossAllowance = Math.max(0, Math.round(settings.monthlyAllowance));
  const fixedTotal = settings.fixedFirstMode
    ? fixedCosts
        .filter((f) => f.active)
        .reduce((sum, f) => sum + Math.max(0, Math.round(f.amount)), 0)
    : 0;

  const distributableAllowance = Math.max(0, grossAllowance - fixedTotal);
  const baseAllocations = allocateByPercentage(
    distributableAllowance,
    activeBuckets.map((b) => ({ id: b.id, percentage: b.percentage }))
  );

  const extraByBucket: Record<string, number> = {};
  const transfersByBucket: Record<string, number> = {};
  const spentByBucket: Record<string, number> = {};
  const spentBySubBucket: Record<string, number> = {};
  const spendByBucketDay: Record<string, Map<string, number>> = {};
  const todayISO = getTodayISO();

  const addDaySpend = (bId: string, date: string, amt: number) => {
    if (!spendByBucketDay[bId]) spendByBucketDay[bId] = new Map();
    spendByBucketDay[bId].set(date, (spendByBucketDay[bId].get(date) ?? 0) + amt);
  };

  for (const b of activeBuckets) {
    extraByBucket[b.id] = 0;
    transfersByBucket[b.id] = 0;
    spentByBucket[b.id] = 0;
  }

  let totalExtraIncome = 0;
  let receivedTowardTarget = 0;

  const walletById = new Map(wallets.map((w) => [w.id, w]));
  const defaultSavingsBucket = activeBuckets.find((b) => b.isSavingsBucket) ?? null;

  for (const tx of cycleTransactions) {
    const txAmount = Math.max(0, Math.round(tx.amount));

    if (tx.type === "expense") {
      const fees = getTransactionFees(tx);
      if (tx.splits && tx.splits.length > 0) {
        tx.splits.forEach((split, idx) => {
          const splitAmt = Math.max(0, Math.round(split.amount)) + (idx === 0 ? fees : 0);
          spentByBucket[split.bucketId] = (spentByBucket[split.bucketId] ?? 0) + splitAmt;
          addDaySpend(split.bucketId, tx.date, splitAmt);
          if (split.subBucketId) {
            spentBySubBucket[split.subBucketId] =
              (spentBySubBucket[split.subBucketId] ?? 0) + splitAmt;
          }
        });
      } else if (tx.bucketId) {
        const totalExpense = txAmount + fees;
        spentByBucket[tx.bucketId] = (spentByBucket[tx.bucketId] ?? 0) + totalExpense;
        addDaySpend(tx.bucketId, tx.date, totalExpense);
        if (tx.subBucketId) {
          spentBySubBucket[tx.subBucketId] =
            (spentBySubBucket[tx.subBucketId] ?? 0) + totalExpense;
        }
      }
    } else if (tx.type === "extra_income") {
      if (tx.countsTowardAllowance) {
        receivedTowardTarget += txAmount;
      } else {
        totalExtraIncome += txAmount;
        if (tx.autoSplitIncome) {
          const splitMap = allocateByPercentage(
            txAmount,
            activeBuckets.map((b) => ({ id: b.id, percentage: b.percentage }))
          );
          for (const [bId, val] of Object.entries(splitMap)) {
            extraByBucket[bId] = (extraByBucket[bId] ?? 0) + val;
          }
        } else if (tx.bucketId) {
          extraByBucket[tx.bucketId] = (extraByBucket[tx.bucketId] ?? 0) + txAmount;
        }
      }
    } else if (tx.type === "bucket_transfer") {
      if (tx.fromBucketId) {
        transfersByBucket[tx.fromBucketId] =
          (transfersByBucket[tx.fromBucketId] ?? 0) - txAmount;
      }
      if (tx.toBucketId) {
        transfersByBucket[tx.toBucketId] =
          (transfersByBucket[tx.toBucketId] ?? 0) + txAmount;
      }
    } else if (tx.type === "wallet_transfer") {
      const fromW = walletById.get(tx.walletId);
      const toW = tx.toWalletId ? walletById.get(tx.toWalletId) : undefined;
      if (toW?.isSavingsWallet && !fromW?.isSavingsWallet) {
        const targetBucketId =
          tx.bucketId || toW.linkedSavingsBucketId || defaultSavingsBucket?.id;
        if (targetBucketId && spentByBucket[targetBucketId] !== undefined) {
          spentByBucket[targetBucketId] += txAmount;
          addDaySpend(targetBucketId, tx.date, txAmount);
        }
      }
    }
  }

  const bucketStats: BucketStat[] = activeBuckets.map((bucket) => {
    const allocated = baseAllocations[bucket.id] ?? 0;
    const carryOver = Math.round(bucket.carryOverBalance ?? 0);
    const extraIncome = extraByBucket[bucket.id] ?? 0;
    const transfersNet = transfersByBucket[bucket.id] ?? 0;
    const available = allocated + carryOver + extraIncome + transfersNet;
    const spent = spentByBucket[bucket.id] ?? 0;
    const remaining = available - spent;

    const spentPct =
      available > 0 ? Math.round((spent / available) * 1000) / 10 : spent > 0 ? 100 : 0;

    const burnRateDelta = Math.round((spentPct - cycle.progressPct) * 10) / 10;
    const safePerDay =
      remaining > 0 ? Math.floor(remaining / Math.max(1, cycle.daysRemaining)) : 0;

    const dayMap = spendByBucketDay[bucket.id];
    const todaySpent = dayMap?.get(todayISO) ?? 0;
    const dailyLimit =
      typeof bucket.dailyLimit === "number" && bucket.dailyLimit > 0
        ? Math.round(bucket.dailyLimit)
        : null;
    const todayLimitPct =
      dailyLimit !== null
        ? Math.round((todaySpent / dailyLimit) * 1000) / 10
        : null;
    const isOverDailyLimit = dailyLimit !== null && todaySpent > dailyLimit;
    let dailyLimitBreachDays = 0;
    if (dailyLimit !== null && dayMap) {
      for (const dayAmt of dayMap.values()) {
        if (dayAmt > dailyLimit) dailyLimitBreachDays += 1;
      }
    }
    const avgDailySpent = Math.round(spent / Math.max(1, cycle.daysElapsed));

    let status: BucketHealthStatus = "ok";
    if (remaining < 0 || spentPct >= 100) {
      status = "over";
    } else if (spentPct >= 90) {
      status = "warn90";
    } else if (spentPct >= 75) {
      status = "warn75";
    }

    const childSubs = subBuckets
      .filter((s) => s.bucketId === bucket.id)
      .sort((a, b) => a.sortOrder - b.sortOrder);

    const subAllocations = allocateByPercentage(
      Math.max(0, available),
      childSubs.map((s) => ({ id: s.id, percentage: s.percentage }))
    );

    const subStats: SubBucketStat[] = childSubs.map((sub) => {
      const subAlloc = subAllocations[sub.id] ?? 0;
      const subSpent = spentBySubBucket[sub.id] ?? 0;
      const subRem = subAlloc - subSpent;
      const subPct =
        subAlloc > 0 ? Math.round((subSpent / subAlloc) * 1000) / 10 : subSpent > 0 ? 100 : 0;
      return {
        subBucket: sub,
        allocated: subAlloc,
        spent: subSpent,
        remaining: subRem,
        spentPct: subPct,
      };
    });

    return {
      bucket,
      allocated,
      carryOver,
      extraIncome,
      transfersNet,
      available,
      spent,
      remaining,
      spentPct,
      burnRateDelta,
      safePerDay,
      todaySpent,
      dailyLimit,
      todayLimitPct,
      isOverDailyLimit,
      dailyLimitBreachDays,
      avgDailySpent,
      status,
      subBuckets: subStats,
    };
  });

  const totalCarryOver = bucketStats.reduce((s, b) => s + b.carryOver, 0);
  const totalAvailable = bucketStats.reduce((s, b) => s + b.available, 0);
  const totalSpent = bucketStats.reduce((s, b) => s + b.spent, 0);
  const totalRemaining = totalAvailable - totalSpent;
  const overallSpentPct =
    totalAvailable > 0
      ? Math.round((totalSpent / totalAvailable) * 1000) / 10
      : 0;

  const nonSavingsRemaining = bucketStats
    .filter((b) => !b.bucket.isSavingsBucket)
    .reduce((sum, b) => sum + Math.max(0, b.remaining), 0);

  const safeBasis = nonSavingsRemaining > 0 ? nonSavingsRemaining : Math.max(0, totalRemaining);
  const safeToSpendPerDay = Math.floor(safeBasis / Math.max(1, cycle.daysRemaining));

  const walletBalances: Record<string, number> = {};
  for (const w of wallets) {
    walletBalances[w.id] = Math.round(w.initialBalance);
  }
  for (const tx of allTransactions) {
    const amt = Math.max(0, Math.round(tx.amount));
    const fees = getTransactionFees(tx);
    if (tx.type === "expense") {
      walletBalances[tx.walletId] = (walletBalances[tx.walletId] ?? 0) - amt - fees;
    } else if (tx.type === "extra_income") {
      walletBalances[tx.walletId] = (walletBalances[tx.walletId] ?? 0) + amt;
    } else if (tx.type === "wallet_transfer") {
      walletBalances[tx.walletId] = (walletBalances[tx.walletId] ?? 0) - amt - fees;
      if (tx.toWalletId) {
        walletBalances[tx.toWalletId] = (walletBalances[tx.toWalletId] ?? 0) + amt;
      }
    }
  }

  const walletStats: WalletStat[] = [...wallets]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((wallet) => ({
      wallet,
      balance: walletBalances[wallet.id] ?? wallet.initialBalance,
    }));

  return {
    cycle,
    grossAllowance,
    fixedTotal,
    distributableAllowance,
    totalCarryOver,
    totalExtraIncome,
    receivedTowardTarget,
    totalAvailable,
    totalSpent,
    totalRemaining,
    overallSpentPct,
    safeToSpendPerDay,
    bucketStats,
    walletStats,
  };
}

export function computeRolloverOutcome(
  summary: CycleSummary,
  buckets: Bucket[]
): {
  nextCarryOvers: Record<string, number>;
  sweptTotal: number;
  savingsTargetId?: string;
} {
  const active = buckets.filter((b) => !b.archived).sort((a, b) => a.sortOrder - b.sortOrder);
  const savingsTarget =
    active.find((b) => b.isSavingsBucket) ?? active[active.length - 1];

  const nextCarryOvers: Record<string, number> = {};
  let sweptTotal = 0;

  for (const stat of summary.bucketStats) {
    const { bucket, remaining } = stat;
    if (bucket.rolloverRule === "carry_over") {
      nextCarryOvers[bucket.id] = remaining;
    } else if (bucket.rolloverRule === "sweep_savings") {
      if (remaining > 0 && savingsTarget && savingsTarget.id !== bucket.id) {
        sweptTotal += remaining;
        nextCarryOvers[bucket.id] = 0;
      } else {
        nextCarryOvers[bucket.id] = remaining < 0 ? remaining : 0;
      }
    } else {
      nextCarryOvers[bucket.id] = 0;
    }
  }

  if (savingsTarget && sweptTotal > 0) {
    nextCarryOvers[savingsTarget.id] =
      (nextCarryOvers[savingsTarget.id] ?? 0) + sweptTotal;
  }

  return {
    nextCarryOvers,
    sweptTotal,
    savingsTargetId: savingsTarget?.id,
  };
}
