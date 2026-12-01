import type {
  AppSettings,
  NoSpendDay,
  RecurringRule,
  SavingsGoal,
  Transaction,
} from "@/db/types";
import type { CycleSummary } from "./allocator";
import type { CycleWindow } from "./cycle";
import { BUCKET_COLOR_TOKENS, type BucketColorKey } from "./tokens";
import { getTodayISO } from "./utils";

export interface DonutSlice {
  bucketId: string;
  name: string;
  color: BucketColorKey;
  hex: string;
  amount: number;
  pct: number;
}

export function computeBucketDonutData(summary: CycleSummary): {
  totalSpent: number;
  slices: DonutSlice[];
} {
  const totalSpent = summary.totalSpent;
  if (totalSpent <= 0) {
    return { totalSpent: 0, slices: [] };
  }

  const slices: DonutSlice[] = summary.bucketStats
    .filter((s) => s.spent > 0)
    .map((s) => ({
      bucketId: s.bucket.id,
      name: s.bucket.name,
      color: s.bucket.color,
      hex: BUCKET_COLOR_TOKENS[s.bucket.color].hex,
      amount: s.spent,
      pct: Math.round((s.spent / totalSpent) * 1000) / 10,
    }))
    .sort((a, b) => b.amount - a.amount);

  return { totalSpent, slices };
}

export interface DailySpendCell {
  date: string;
  day: number;
  spent: number;
  txCount: number;
  intensity: 0 | 1 | 2 | 3 | 4;
  isNoSpend: boolean;
}

export interface DailySpendMonthMap {
  year: number;
  monthIndex: number;
  monthLabel: string;
  leadingEmptySlots: number;
  days: DailySpendCell[];
  maxDailySpend: number;
  totalMonthSpent: number;
}

export function computeDailySpendMap(
  transactions: Transaction[],
  noSpendDates: Set<string>,
  year: number,
  monthIndex: number
): DailySpendMonthMap {
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const firstDayOfWeek = new Date(year, monthIndex, 1).getDay(); // 0=Sun..6=Sat
  const leadingEmptySlots = firstDayOfWeek === 0 ? 6 : firstDayOfWeek - 1; // Monday-first

  const monthPrefix = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
  const spendByDate = new Map<string, { spent: number; count: number }>();

  for (const tx of transactions) {
    if (tx.type !== "expense" || !tx.date.startsWith(monthPrefix)) continue;
    const prev = spendByDate.get(tx.date) ?? { spent: 0, count: 0 };
    spendByDate.set(tx.date, {
      spent: prev.spent + tx.amount,
      count: prev.count + 1,
    });
  }

  let maxDailySpend = 0;
  let totalMonthSpent = 0;
  for (const v of spendByDate.values()) {
    if (v.spent > maxDailySpend) maxDailySpend = v.spent;
    totalMonthSpent += v.spent;
  }

  const days: DailySpendCell[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    const iso = `${monthPrefix}-${String(d).padStart(2, "0")}`;
    const entry = spendByDate.get(iso);
    const spent = entry?.spent ?? 0;
    const txCount = entry?.count ?? 0;

    let intensity: 0 | 1 | 2 | 3 | 4 = 0;
    if (spent > 0 && maxDailySpend > 0) {
      const ratio = spent / maxDailySpend;
      if (ratio >= 0.75) intensity = 4;
      else if (ratio >= 0.45) intensity = 3;
      else if (ratio >= 0.2) intensity = 2;
      else intensity = 1;
    }

    days.push({
      date: iso,
      day: d,
      spent,
      txCount,
      intensity,
      isNoSpend: noSpendDates.has(iso),
    });
  }

  const monthLabel = new Date(year, monthIndex, 1).toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });

  return {
    year,
    monthIndex,
    monthLabel,
    leadingEmptySlots,
    days,
    maxDailySpend,
    totalMonthSpent,
  };
}

export interface MonthlyTrendPoint {
  monthKey: string;
  label: string;
  spent: number;
  extraIncome: number;
  allowance: number;
  netSaved: number;
  savingsRatePct: number;
}

export function computeMonthlyTrends(
  allTransactions: Transaction[],
  settings: AppSettings,
  referenceDate: Date = new Date(),
  monthsCount = 6
): MonthlyTrendPoint[] {
  const points: MonthlyTrendPoint[] = [];
  const baseAllowance = Math.max(0, Math.round(settings.monthlyAllowance));

  for (let offset = monthsCount - 1; offset >= 0; offset--) {
    const dt = new Date(referenceDate.getFullYear(), referenceDate.getMonth() - offset, 1);
    const monthKey = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
    const label = dt.toLocaleDateString("en-GB", { month: "short" });

    let spent = 0;
    let extraIncome = 0;
    for (const tx of allTransactions) {
      if (!tx.date.startsWith(monthKey)) continue;
      if (tx.type === "expense") spent += tx.amount;
      else if (tx.type === "extra_income") extraIncome += tx.amount;
    }

    const totalInflow = baseAllowance + extraIncome;
    const netSaved = totalInflow - spent;
    const savingsRatePct =
      totalInflow > 0 ? Math.round((netSaved / totalInflow) * 1000) / 10 : 0;

    points.push({
      monthKey,
      label,
      spent,
      extraIncome,
      allowance: baseAllowance,
      netSaved,
      savingsRatePct,
    });
  }

  return points;
}

export interface TagStat {
  tag: string;
  count: number;
  total: number;
}

export function computeTopTags(transactions: Transaction[]): TagStat[] {
  const map = new Map<string, { count: number; total: number }>();
  for (const tx of transactions) {
    if (tx.type !== "expense" || !tx.tags?.length) continue;
    for (const rawTag of tx.tags) {
      const tag = rawTag.trim().toLowerCase();
      if (!tag) continue;
      const prev = map.get(tag) ?? { count: 0, total: 0 };
      map.set(tag, { count: prev.count + 1, total: prev.total + tx.amount });
    }
  }

  return [...map.entries()]
    .map(([tag, stat]) => ({ tag, ...stat }))
    .sort((a, b) => b.total - a.total || b.count - a.count);
}

export interface MonthlyWrappedSummary {
  totalSpent: number;
  totalSaved: number;
  savingsRatePct: number;
  avgDailySpend: number;
  bestManagedBucket: { name: string; spentPct: number } | null;
  biggestExpense: { note: string; amount: number; date: string } | null;
  topTag: string | null;
  noSpendCount: number;
  txCount: number;
}

export function computeMonthlyWrapped(
  summary: CycleSummary,
  cycleTransactions: Transaction[],
  noSpendDays: NoSpendDay[]
): MonthlyWrappedSummary {
  const expenses = cycleTransactions.filter((t) => t.type === "expense");
  const totalInflow = summary.totalAvailable;
  const totalSaved = summary.totalRemaining;
  const savingsRatePct =
    totalInflow > 0 ? Math.round((totalSaved / totalInflow) * 1000) / 10 : 0;
  const avgDailySpend = Math.round(
    summary.totalSpent / Math.max(1, summary.cycle.daysElapsed)
  );

  const nonSavings = summary.bucketStats.filter((b) => !b.bucket.isSavingsBucket);
  const candidates = nonSavings.length > 0 ? nonSavings : summary.bucketStats;
  const best =
    candidates.length > 0
      ? [...candidates].sort((a, b) => a.spentPct - b.spentPct)[0]
      : null;

  const biggestTx =
    expenses.length > 0
      ? [...expenses].sort((a, b) => b.amount - a.amount)[0]
      : null;

  const tags = computeTopTags(expenses);
  const noSpendCount = noSpendDays.filter(
    (d) => d.date >= summary.cycle.startDate && d.date <= summary.cycle.endDate
  ).length;

  return {
    totalSpent: summary.totalSpent,
    totalSaved,
    savingsRatePct,
    avgDailySpend,
    bestManagedBucket: best
      ? { name: best.bucket.name, spentPct: best.spentPct }
      : null,
    biggestExpense: biggestTx
      ? {
          note: biggestTx.note || "Expense",
          amount: biggestTx.amount,
          date: biggestTx.date,
        }
      : null,
    topTag: tags[0]?.tag ?? null,
    noSpendCount,
    txCount: expenses.length,
  };
}

export function computeDisciplineStreaks(
  allTransactions: Transaction[],
  summary: CycleSummary,
  noSpendDays: NoSpendDay[],
  now: Date = new Date()
): {
  underBudgetStreak: number;
  noSpendCountThisCycle: number;
  isTodayNoSpend: boolean;
} {
  const dailyAllowanceCap =
    summary.distributableAllowance / Math.max(1, summary.cycle.totalDays);

  const dailySpend = new Map<string, number>();
  for (const tx of allTransactions) {
    if (tx.type !== "expense") continue;
    dailySpend.set(tx.date, (dailySpend.get(tx.date) ?? 0) + tx.amount);
  }

  let streak = 0;
  for (let i = 0; i < 60; i++) {
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const iso = getTodayISO(dt);
    if (iso < summary.cycle.startDate && i > 0) break;
    const spent = dailySpend.get(iso) ?? 0;
    if (spent <= dailyAllowanceCap) {
      streak += 1;
    } else {
      break;
    }
  }

  const todayISO = getTodayISO(now);
  const noSpendSet = new Set(noSpendDays.map((d) => d.date));
  const noSpendCountThisCycle = noSpendDays.filter(
    (d) => d.date >= summary.cycle.startDate && d.date <= summary.cycle.endDate
  ).length;

  return {
    underBudgetStreak: streak,
    noSpendCountThisCycle,
    isTodayNoSpend: noSpendSet.has(todayISO),
  };
}

export function getDueRecurringRules(
  rules: RecurringRule[],
  cycle: CycleWindow,
  now: Date = new Date()
): RecurringRule[] {
  const todayDay = now.getDate();
  const todayMs = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  return rules.filter((rule) => {
    if (!rule.active) return false;

    if (rule.frequency === "weekly") {
      if (!rule.lastLoggedDate) return true;
      const [y, m, d] = rule.lastLoggedDate.split("-").map(Number);
      if (!y || !m || !d) return true;
      const lastMs = new Date(y, m - 1, d).getTime();
      return todayMs - lastMs >= 7 * 86_400_000;
    }

    if (rule.lastLoggedCycleKey === cycle.cycleKey) {
      return false;
    }

    const startMonth = cycle.startDate.slice(0, 7);
    const todayMonth = getTodayISO(now).slice(0, 7);
    if (todayMonth > startMonth) {
      return true;
    }
    return todayDay >= rule.dueDay;
  });
}

export function computeGoalProjection(
  goal: SavingsGoal,
  now: Date = new Date()
): {
  progressPct: number;
  remainingAmount: number;
  monthsLeft: number;
  recommendedPerMonth: number;
} {
  const target = Math.max(1, goal.targetAmount);
  const progressPct = Math.min(100, Math.round((goal.currentAmount / target) * 1000) / 10);
  const remainingAmount = Math.max(0, target - goal.currentAmount);

  const [ty, tm] = goal.targetDate.split("-").map(Number);
  let monthsLeft = 1;
  if (ty && tm) {
    const diff = (ty - now.getFullYear()) * 12 + (tm - 1 - now.getMonth());
    monthsLeft = Math.max(1, diff);
  }

  const recommendedPerMonth =
    remainingAmount > 0 ? Math.ceil(remainingAmount / monthsLeft) : 0;

  return {
    progressPct,
    remainingAmount,
    monthsLeft,
    recommendedPerMonth,
  };
}
