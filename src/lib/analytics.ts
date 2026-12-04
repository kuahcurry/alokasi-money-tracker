import type {
  AppSettings,
  IOURecord,
  NoSpendDay,
  RecurringRule,
  SavingsGoal,
  Transaction,
  WishlistItem,
} from "@/db/types";
import { getTransactionFees, type CycleSummary, type WalletStat } from "./allocator";
import { formatIDR } from "./currency";
import type { CycleWindow } from "./cycle";
import { BUCKET_COLOR_TOKENS, type BucketColorKey } from "./tokens";
import { getTodayISO } from "./utils";

function getExpenseTotal(tx: Transaction): number {
  return Math.max(0, Math.round(tx.amount)) + getTransactionFees(tx);
}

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
      spent: prev.spent + getExpenseTotal(tx),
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
      if (tx.type === "expense") spent += getExpenseTotal(tx);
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
    const txTotal = getExpenseTotal(tx);
    for (const rawTag of tx.tags) {
      const tag = rawTag.trim().toLowerCase();
      if (!tag) continue;
      const prev = map.get(tag) ?? { count: 0, total: 0 };
      map.set(tag, { count: prev.count + 1, total: prev.total + txTotal });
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
    dailySpend.set(tx.date, (dailySpend.get(tx.date) ?? 0) + getExpenseTotal(tx));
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

export interface CycleForecast {
  dailyBurnRate: number;
  projectedEndSpend: number;
  projectedEndBalance: number;
  runwayDays: number | null;
  onTrack: boolean;
}

export function computeCycleForecast(summary: CycleSummary): CycleForecast {
  const daysElapsed = Math.max(1, summary.cycle.daysElapsed);
  const totalDays = Math.max(1, summary.cycle.totalDays);
  const dailyBurnRate = Math.round(summary.totalSpent / daysElapsed);
  const projectedEndSpend = Math.round((summary.totalSpent / daysElapsed) * totalDays);
  const projectedEndBalance = summary.totalAvailable - projectedEndSpend;
  const runwayDays =
    dailyBurnRate > 0 && summary.totalRemaining > 0
      ? Math.floor(summary.totalRemaining / dailyBurnRate)
      : summary.totalRemaining <= 0 && summary.totalSpent > 0
        ? 0
        : null;

  return {
    dailyBurnRate,
    projectedEndSpend,
    projectedEndBalance,
    runwayDays,
    onTrack: projectedEndBalance >= 0,
  };
}

export interface WeekdayStat {
  dayIndex: number; // 0=Mon .. 6=Sun
  label: string;
  totalSpent: number;
  dayCount: number;
  avgSpend: number;
  isWeekend: boolean;
}

export interface WeekdayProfile {
  days: WeekdayStat[];
  weekdayAvg: number;
  weekendAvg: number;
  weekendMultiplier: number;
  peakDayLabel: string | null;
}

const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function computeWeekdayProfile(transactions: Transaction[]): WeekdayProfile {
  const totals = Array<number>(7).fill(0);
  const uniqueDates = Array.from({ length: 7 }, () => new Set<string>());

  for (const tx of transactions) {
    if (tx.type !== "expense") continue;
    const [y, m, d] = tx.date.split("-").map(Number);
    if (!y || !m || !d) continue;
    const jsDay = new Date(y, m - 1, d).getDay(); // 0=Sun..6=Sat
    const monIdx = jsDay === 0 ? 6 : jsDay - 1;
    totals[monIdx] += tx.amount;
    uniqueDates[monIdx].add(tx.date);
  }

  const days: WeekdayStat[] = WEEKDAY_LABELS.map((label, idx) => {
    const dayCount = uniqueDates[idx].size;
    const totalSpent = totals[idx];
    const avgSpend = dayCount > 0 ? Math.round(totalSpent / dayCount) : 0;
    return {
      dayIndex: idx,
      label,
      totalSpent,
      dayCount,
      avgSpend,
      isWeekend: idx >= 5,
    };
  });

  const weekdayActive = days.filter((d) => !d.isWeekend && d.dayCount > 0);
  const weekendActive = days.filter((d) => d.isWeekend && d.dayCount > 0);

  const weekdayAvg =
    weekdayActive.length > 0
      ? Math.round(
          weekdayActive.reduce((s, d) => s + d.totalSpent, 0) /
            weekdayActive.reduce((s, d) => s + d.dayCount, 0)
        )
      : 0;

  const weekendAvg =
    weekendActive.length > 0
      ? Math.round(
          weekendActive.reduce((s, d) => s + d.totalSpent, 0) /
            weekendActive.reduce((s, d) => s + d.dayCount, 0)
        )
      : 0;

  const weekendMultiplier =
    weekdayAvg > 0 ? Math.round((weekendAvg / weekdayAvg) * 10) / 10 : 0;

  const sortedByTotal = [...days]
    .filter((d) => d.totalSpent > 0)
    .sort((a, b) => b.totalSpent - a.totalSpent);

  return {
    days,
    weekdayAvg,
    weekendAvg,
    weekendMultiplier,
    peakDayLabel: sortedByTotal[0]?.label ?? null,
  };
}

export interface SubBucketLeader {
  id: string;
  name: string;
  icon: string;
  parentName: string;
  color: BucketColorKey;
  spent: number;
  allocated: number;
  spentPct: number;
  shareOfTotalPct: number;
}

export function computeSubBucketLeaderboard(
  summary: CycleSummary
): SubBucketLeader[] {
  const list: SubBucketLeader[] = [];
  for (const bStat of summary.bucketStats) {
    for (const sub of bStat.subBuckets) {
      if (sub.spent <= 0) continue;
      list.push({
        id: sub.subBucket.id,
        name: sub.subBucket.name,
        icon: sub.subBucket.icon,
        parentName: bStat.bucket.name,
        color: bStat.bucket.color,
        spent: sub.spent,
        allocated: sub.allocated,
        spentPct: sub.spentPct,
        shareOfTotalPct:
          summary.totalSpent > 0
            ? Math.round((sub.spent / summary.totalSpent) * 1000) / 10
            : 0,
      });
    }
  }
  return list.sort((a, b) => b.spent - a.spent);
}

export interface TransactionMetrics {
  avgTicket: number;
  medianTicket: number;
  txCount: number;
  txPerWeek: number;
  impulseSaved: number;
}

export function computeTransactionMetrics(
  cycleTransactions: Transaction[],
  wishlistItems: WishlistItem[]
): TransactionMetrics {
  const amounts = cycleTransactions
    .filter((t) => t.type === "expense")
    .map((t) => t.amount)
    .sort((a, b) => a - b);

  const txCount = amounts.length;
  const total = amounts.reduce((s, a) => s + a, 0);
  const avgTicket = txCount > 0 ? Math.round(total / txCount) : 0;

  let medianTicket = 0;
  if (txCount > 0) {
    const mid = Math.floor(txCount / 2);
    medianTicket =
      txCount % 2 === 1
        ? amounts[mid]
        : Math.round((amounts[mid - 1] + amounts[mid]) / 2);
  }

  const impulseSaved = wishlistItems
    .filter((w) => w.status === "skipped")
    .reduce((s, w) => s + w.amount, 0);

  return {
    avgTicket,
    medianTicket,
    txCount,
    txPerWeek: Math.round((txCount / 4.3) * 10) / 10,
    impulseSaved,
  };
}

export interface HealthPillars {
  savingsScore: number; // max 30
  pacingScore: number; // max 25
  adherenceScore: number; // max 25
  habitScore: number; // max 20
}

export interface DailyLimitInsight {
  bucketId: string;
  name: string;
  icon: string;
  color: BucketColorKey;
  dailyLimit: number;
  todaySpent: number;
  avgDailySpent: number;
  breachDays: number;
  elapsedDays: number;
  compliancePct: number;
}

export interface FinancialHealthReport {
  score: number;
  grade: "A+" | "A" | "B" | "C" | "D";
  pillars: HealthPillars;
  pacingHint: string;
  habitHint: string;
  forecast: CycleForecast;
  weekdayProfile: WeekdayProfile;
  subLeaderboard: SubBucketLeader[];
  txMetrics: TransactionMetrics;
  dailyLimits: DailyLimitInsight[];
  conclusions: string[];
}

export function computeFinancialHealthReport(
  summary: CycleSummary,
  cycleTransactions: Transaction[],
  allTransactions: Transaction[],
  noSpendDays: NoSpendDay[],
  wishlistItems: WishlistItem[]
): FinancialHealthReport {
  const forecast = computeCycleForecast(summary);
  const weekdayProfile = computeWeekdayProfile(cycleTransactions);
  const subLeaderboard = computeSubBucketLeaderboard(summary);
  const txMetrics = computeTransactionMetrics(cycleTransactions, wishlistItems);

  // 1. Savings pillar (0-30): target >= 20% remaining/projected savings rate
  const projectedRate =
    summary.totalAvailable > 0
      ? (forecast.projectedEndBalance / summary.totalAvailable) * 100
      : 0;
  const savingsScore = Math.max(
    0,
    Math.min(30, Math.round((projectedRate / 25) * 30))
  );

  // 2. Pacing pillar (0-25): spentPct vs cycle progressPct with early-cycle grace buffer
  const elapsedDays = Math.max(1, summary.cycle.daysElapsed);
  const graceBuffer = elapsedDays <= 5 ? 12 : 6;
  const rawPaceDelta = summary.overallSpentPct - summary.cycle.progressPct;
  const paceOvershoot = Math.max(0, rawPaceDelta - graceBuffer);
  const pacingScore =
    summary.totalSpent === 0
      ? 25
      : Math.max(0, Math.min(25, Math.round(25 - paceOvershoot * 0.55)));
  const pacingHint =
    summary.totalSpent === 0 || rawPaceDelta <= 0
      ? "Under cycle pace"
      : rawPaceDelta <= graceBuffer
        ? "On cycle pace"
        : paceOvershoot <= 15
          ? "Slightly fast"
          : "Fast burn";

  // 3. Bucket adherence pillar (0-25): penalize buckets at warn90 / over
  const totalBuckets = Math.max(1, summary.bucketStats.length);
  let adherencePenalty = 0;
  for (const stat of summary.bucketStats) {
    if (stat.status === "over") adherencePenalty += 12;
    else if (stat.status === "warn90") adherencePenalty += 6;
    else if (stat.status === "warn75") adherencePenalty += 2;
  }
  const adherenceScore = Math.max(
    0,
    Math.min(25, Math.round(25 - (adherencePenalty / totalBuckets) * 2))
  );

  // 4. Habit pillar (0-20): calm daily-cap days + natural/marked quiet days + mindful budget control
  const dailyAllowanceCap =
    summary.distributableAllowance / Math.max(1, summary.cycle.totalDays);
  const dailySpend = new Map<string, number>();
  for (const tx of allTransactions) {
    if (tx.type !== "expense") continue;
    dailySpend.set(tx.date, (dailySpend.get(tx.date) ?? 0) + getExpenseTotal(tx));
  }
  const noSpendSet = new Set(noSpendDays.map((d) => d.date));
  const [sy, sm, sd] = summary.cycle.startDate.split("-").map(Number);
  const startDay = sy && sm && sd ? new Date(sy, sm - 1, sd) : new Date();

  let daysWithinCap = 0;
  let quietDayCount = 0;
  for (let i = 0; i < elapsedDays; i++) {
    const dt = new Date(startDay.getFullYear(), startDay.getMonth(), startDay.getDate() + i);
    const iso = getTodayISO(dt);
    const spent = dailySpend.get(iso) ?? 0;
    if (spent <= dailyAllowanceCap) {
      daysWithinCap += 1;
    }
    if (spent === 0 || noSpendSet.has(iso)) {
      quietDayCount += 1;
    }
  }

  const dailyCapPts = Math.min(10, Math.round((daysWithinCap / elapsedDays) * 10));
  const quietDaysPts = Math.min(6, quietDayCount * 2);
  const overBucketCount = summary.bucketStats.filter((s) => s.status === "over").length;
  const mindfulControlPts =
    txMetrics.impulseSaved > 0 || (summary.totalSpent > 0 && overBucketCount === 0)
      ? 4
      : summary.totalSpent === 0
        ? 3
        : overBucketCount === 1
          ? 2
          : 0;
  const habitScore = Math.min(20, dailyCapPts + quietDaysPts + mindfulControlPts);
  const habitHint = `${daysWithinCap}/${elapsedDays}d calm · ${quietDayCount} quiet`;

  const score = Math.max(
    0,
    Math.min(100, savingsScore + pacingScore + adherenceScore + habitScore)
  );

  const grade: FinancialHealthReport["grade"] =
    score >= 90
      ? "A+"
      : score >= 80
        ? "A"
        : score >= 68
          ? "B"
          : score >= 52
            ? "C"
            : "D";

  // Generate concrete, data-driven monthly conclusions
  const conclusions: string[] = [];

  if (summary.totalSpent === 0) {
    conclusions.push(
      "Log expenses throughout the cycle to unlock end-of-month burn projections and habit conclusions."
    );
  } else {
    if (forecast.onTrack) {
      conclusions.push(
        `At ${formatIDR(forecast.dailyBurnRate, { compact: true })}/day, you are on pace to finish the cycle with ${formatIDR(forecast.projectedEndBalance, { compact: true })} left.`
      );
    } else {
      conclusions.push(
        `Current burn of ${formatIDR(forecast.dailyBurnRate, { compact: true })}/day projects a ${formatIDR(Math.abs(forecast.projectedEndBalance), { compact: true })} shortfall—trim daily spend to ${formatIDR(summary.safeToSpendPerDay, { compact: true })}/day.`
      );
    }

    const fastest = [...summary.bucketStats].sort(
      (a, b) => b.burnRateDelta - a.burnRateDelta
    )[0];
    if (fastest && fastest.burnRateDelta > 8) {
      conclusions.push(
        `${fastest.bucket.name} is burning fastest (+${fastest.burnRateDelta}% ahead of cycle pace, ${fastest.spentPct}% used).`
      );
    } else if (fastest) {
      conclusions.push(
        `All buckets are pacing smoothly—highest utilization is ${fastest.bucket.name} at ${fastest.spentPct}%.`
      );
    }

    if (weekdayProfile.weekendMultiplier >= 1.25) {
      conclusions.push(
        `Weekend spending averages ${weekdayProfile.weekendMultiplier}x higher than weekdays (${formatIDR(weekdayProfile.weekendAvg, { compact: true })} vs ${formatIDR(weekdayProfile.weekdayAvg, { compact: true })}/day).`
      );
    } else if (subLeaderboard[0]) {
      conclusions.push(
        `Top spending category is ${subLeaderboard[0].name} (${subLeaderboard[0].shareOfTotalPct}% of total spend, ${formatIDR(subLeaderboard[0].spent, { compact: true })}).`
      );
    }

    if (txMetrics.impulseSaved > 0) {
      conclusions.push(
        `Cooldown wishlist discipline saved ${formatIDR(txMetrics.impulseSaved, { compact: true })} by skipping impulse buys.`
      );
    }
  }

  const dailyLimits: DailyLimitInsight[] = summary.bucketStats
    .filter((s) => s.dailyLimit !== null)
    .map((s) => {
      const cap = s.dailyLimit!;
      const withinDays = Math.max(0, elapsedDays - s.dailyLimitBreachDays);
      return {
        bucketId: s.bucket.id,
        name: s.bucket.name,
        icon: s.bucket.icon,
        color: s.bucket.color,
        dailyLimit: cap,
        todaySpent: s.todaySpent,
        avgDailySpent: s.avgDailySpent,
        breachDays: s.dailyLimitBreachDays,
        elapsedDays,
        compliancePct: Math.round((withinDays / elapsedDays) * 100),
      };
    });

  for (const dl of dailyLimits) {
    if (dl.breachDays === 0) {
      conclusions.push(
        `${dl.name} daily cap (${formatIDR(dl.dailyLimit, { compact: true })}/d) held on all ${dl.elapsedDays} elapsed days (avg ${formatIDR(dl.avgDailySpent, { compact: true })}/d).`
      );
    } else {
      conclusions.push(
        `${dl.name} exceeded its ${formatIDR(dl.dailyLimit, { compact: true })}/d cap on ${dl.breachDays} day${dl.breachDays > 1 ? "s" : ""} (avg ${formatIDR(dl.avgDailySpent, { compact: true })}/d).`
      );
    }
  }

  return {
    score,
    grade,
    pillars: {
      savingsScore,
      pacingScore,
      adherenceScore,
      habitScore,
    },
    pacingHint,
    habitHint,
    forecast,
    weekdayProfile,
    subLeaderboard,
    txMetrics,
    dailyLimits,
    conclusions,
  };
}

export function formatMonthlyReportText(
  summary: CycleSummary,
  report: FinancialHealthReport,
  wrapped: MonthlyWrappedSummary
): string {
  const lines = [
    `Alokasi Monthly Report (${summary.cycle.label})`,
    `Health Score: ${report.score}/100 (Grade ${report.grade})`,
    `Spent: ${formatIDR(summary.totalSpent)} / ${formatIDR(summary.totalAvailable)} (${summary.overallSpentPct}%)`,
    `Remaining: ${formatIDR(summary.totalRemaining)} · Savings Rate: ${wrapped.savingsRatePct}%`,
    `Daily Burn Rate: ${formatIDR(report.forecast.dailyBurnRate)}/day`,
    `Projected End Balance: ${formatIDR(report.forecast.projectedEndBalance)}`,
    "",
    "Key Conclusions:",
    ...report.conclusions.map((c) => `- ${c}`),
  ];
  return lines.join("\n");
}

export interface HiddenFeesSummary {
  adminFeeTotal: number;
  adminFeeCount: number;
  parkingFeeTotal: number;
  parkingFeeCount: number;
  combinedTotal: number;
  totalTxWithFees: number;
  pctOfCycleSpend: number;
}

export function computeHiddenFeesSummary(
  cycleTransactions: Transaction[],
  totalCycleSpend: number
): HiddenFeesSummary {
  let adminFeeTotal = 0;
  let adminFeeCount = 0;
  let parkingFeeTotal = 0;
  let parkingFeeCount = 0;
  let totalTxWithFees = 0;

  for (const tx of cycleTransactions) {
    if (tx.type !== "expense" && tx.type !== "wallet_transfer") continue;
    const admin =
      typeof tx.adminFee === "number" && Number.isFinite(tx.adminFee) && tx.adminFee > 0
        ? Math.round(tx.adminFee)
        : 0;
    const parking =
      tx.type === "expense" &&
      typeof tx.parkingFee === "number" &&
      Number.isFinite(tx.parkingFee) &&
      tx.parkingFee > 0
        ? Math.round(tx.parkingFee)
        : 0;

    if (admin > 0) {
      adminFeeTotal += admin;
      adminFeeCount += 1;
    }
    if (parking > 0) {
      parkingFeeTotal += parking;
      parkingFeeCount += 1;
    }
    if (admin > 0 || parking > 0) {
      totalTxWithFees += 1;
    }
  }

  const combinedTotal = adminFeeTotal + parkingFeeTotal;
  const pctOfCycleSpend =
    totalCycleSpend > 0
      ? Math.round((combinedTotal / totalCycleSpend) * 1000) / 10
      : 0;

  return {
    adminFeeTotal,
    adminFeeCount,
    parkingFeeTotal,
    parkingFeeCount,
    combinedTotal,
    totalTxWithFees,
    pctOfCycleSpend,
  };
}

export interface NetLiquidSummary {
  walletsTotal: number;
  owedToMeTotal: number;
  iOweTotal: number;
  netLiquid: number;
}

export function computeNetLiquidSummary(
  walletStats: WalletStat[],
  ious: IOURecord[]
): NetLiquidSummary {
  const walletsTotal = walletStats.reduce(
    (sum, item) => sum + Math.round(item.balance),
    0
  );
  let owedToMeTotal = 0;
  let iOweTotal = 0;

  for (const iou of ious) {
    if (iou.status !== "open") continue;
    const amt = Math.max(0, Math.round(iou.amount));
    if (iou.direction === "owed_to_me") {
      owedToMeTotal += amt;
    } else if (iou.direction === "i_owe") {
      iOweTotal += amt;
    }
  }

  return {
    walletsTotal,
    owedToMeTotal,
    iOweTotal,
    netLiquid: walletsTotal + owedToMeTotal - iOweTotal,
  };
}

export interface CycleCashflowComparison {
  currentExpense: number;
  prevExpense: number;
  expenseDeltaPct: number | null;
  currentIncome: number;
  prevIncome: number;
  incomeDeltaPct: number | null;
}

export function computeCycleCashflowComparison(
  currentCycleTxs: Transaction[],
  prevCycleTxs: Transaction[]
): CycleCashflowComparison {
  let currentExpense = 0;
  let currentIncome = 0;
  for (const tx of currentCycleTxs) {
    if (tx.type === "expense") currentExpense += getExpenseTotal(tx);
    else if (tx.type === "extra_income") currentIncome += Math.max(0, Math.round(tx.amount));
  }

  let prevExpense = 0;
  let prevIncome = 0;
  for (const tx of prevCycleTxs) {
    if (tx.type === "expense") prevExpense += getExpenseTotal(tx);
    else if (tx.type === "extra_income") prevIncome += Math.max(0, Math.round(tx.amount));
  }

  const expenseDeltaPct =
    prevExpense > 0
      ? Math.round(((currentExpense - prevExpense) / prevExpense) * 1000) / 10
      : null;
  const incomeDeltaPct =
    prevIncome > 0
      ? Math.round(((currentIncome - prevIncome) / prevIncome) * 1000) / 10
      : null;

  return {
    currentExpense,
    prevExpense,
    expenseDeltaPct,
    currentIncome,
    prevIncome,
    incomeDeltaPct,
  };
}

export interface SmartCallout {
  id: string;
  tone: "warning" | "danger" | "positive" | "info";
  icon: string;
  title: string;
  detail: string;
  bucketId?: string;
}

export function computeSmartCallouts(params: {
  summary: CycleSummary;
  cycleTransactions: Transaction[];
  prevCycleTransactions: Transaction[];
  hiddenFees: HiddenFeesSummary;
  cashflow: CycleCashflowComparison;
  language?: "en" | "id";
  masked?: boolean;
}): SmartCallout[] {
  const {
    summary,
    cycleTransactions,
    prevCycleTransactions,
    hiddenFees,
    cashflow,
    language = "en",
    masked = false,
  } = params;
  const isId = language === "id";
  const callouts: SmartCallout[] = [];

  // 1. Most over-budget bucket
  const overBuckets = summary.bucketStats
    .filter((b) => b.remaining < 0)
    .sort((a, b) => a.remaining - b.remaining);
  if (overBuckets.length > 0) {
    const worst = overBuckets[0];
    const deficit = Math.abs(worst.remaining);
    const amtText = formatIDR(deficit, { compact: true, masked });
    callouts.push({
      id: `over_${worst.bucket.id}`,
      tone: "danger",
      icon: "warning",
      title: isId
        ? `Pos ${worst.bucket.name} lewat ${amtText}`
        : `${worst.bucket.name} is over by ${amtText}`,
      detail: isId
        ? "Ketuk untuk tutup defisit langsung dari pos lain yang surplus."
        : "Tap to cover the deficit from a surplus bucket in 1 tap.",
      bucketId: worst.bucket.id,
    });
  }

  // 2. Biggest bucket spending spike vs previous cycle
  const currByBucket = new Map<string, number>();
  for (const tx of cycleTransactions) {
    if (tx.type !== "expense") continue;
    if (tx.splits?.length) {
      for (const s of tx.splits) {
        currByBucket.set(s.bucketId, (currByBucket.get(s.bucketId) ?? 0) + s.amount);
      }
    } else if (tx.bucketId) {
      currByBucket.set(tx.bucketId, (currByBucket.get(tx.bucketId) ?? 0) + getExpenseTotal(tx));
    }
  }

  const prevByBucket = new Map<string, number>();
  for (const tx of prevCycleTransactions) {
    if (tx.type !== "expense") continue;
    if (tx.splits?.length) {
      for (const s of tx.splits) {
        prevByBucket.set(s.bucketId, (prevByBucket.get(s.bucketId) ?? 0) + s.amount);
      }
    } else if (tx.bucketId) {
      prevByBucket.set(tx.bucketId, (prevByBucket.get(tx.bucketId) ?? 0) + getExpenseTotal(tx));
    }
  }

  let topSpike: {
    bucketId: string;
    name: string;
    pct: number;
    curr: number;
    prev: number;
  } | null = null;

  for (const stat of summary.bucketStats) {
    const curr = currByBucket.get(stat.bucket.id) ?? 0;
    const prev = prevByBucket.get(stat.bucket.id) ?? 0;
    if (curr >= 50_000 && prev >= 50_000) {
      const pct = Math.round(((curr - prev) / prev) * 100);
      if (pct >= 20 && (!topSpike || pct > topSpike.pct)) {
        topSpike = {
          bucketId: stat.bucket.id,
          name: stat.bucket.name,
          pct,
          curr,
          prev,
        };
      }
    }
  }

  if (topSpike) {
    const currTxt = formatIDR(topSpike.curr, { compact: true, masked });
    const prevTxt = formatIDR(topSpike.prev, { compact: true, masked });
    callouts.push({
      id: `spike_${topSpike.bucketId}`,
      tone: "warning",
      icon: "trending_up",
      title: isId
        ? `${topSpike.name} naik +${topSpike.pct}% vs siklus lalu`
        : `${topSpike.name} is +${topSpike.pct}% vs last cycle`,
      detail: isId
        ? `${currTxt} di siklus ini dibanding ${prevTxt} sebelumnya.`
        : `${currTxt} this cycle vs ${prevTxt} in the previous cycle.`,
      bucketId: topSpike.bucketId,
    });
  }

  // 3. Hidden fees accumulation
  if (hiddenFees.combinedTotal >= 15_000) {
    const feeTxt = formatIDR(hiddenFees.combinedTotal, { compact: true, masked });
    callouts.push({
      id: "hidden_fees",
      tone: "info",
      icon: "receipt",
      title: isId
        ? `Biaya Admin & Parkir tembus ${feeTxt}`
        : `Biaya Admin & Parkir hit ${feeTxt}`,
      detail: isId
        ? `Dari ${hiddenFees.totalTxWithFees} transaksi (${hiddenFees.pctOfCycleSpend}% dari total belanja).`
        : `Across ${hiddenFees.totalTxWithFees} transactions (${hiddenFees.pctOfCycleSpend}% of spend).`,
    });
  }

  // 4. Positive savings / spending reduction win
  if (
    cashflow.expenseDeltaPct !== null &&
    cashflow.expenseDeltaPct <= -10 &&
    cashflow.currentExpense > 0 &&
    callouts.length < 3
  ) {
    const absPct = Math.abs(Math.round(cashflow.expenseDeltaPct));
    callouts.push({
      id: "spend_drop_win",
      tone: "positive",
      icon: "verified",
      title: isId
        ? `Belanja ${absPct}% lebih hemat dari siklus lalu`
        : `Spending is ${absPct}% lower than last cycle`,
      detail: isId
        ? "Ritme keuanganmu lagi bagus — pertahankan sampai akhir siklus!"
        : "Strong pacing — keep this momentum through the cycle.",
    });
  }

  return callouts.slice(0, 3);
}
