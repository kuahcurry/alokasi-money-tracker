import type { Bucket, IOURecord, Transaction } from "@/db/types";
import { getTransactionFees, type CycleSummary } from "./allocator";
import {
  computeHiddenFeesSummary,
  computeNetLiquidSummary,
  type CycleCashflowComparison,
  type FinancialHealthReport,
  type HiddenFeesSummary,
  type MonthlyWrappedSummary,
  type NetLiquidSummary,
} from "./analytics";
import { formatIDR } from "./currency";
import { getTodayISO } from "./utils";

export interface WeeklyReportData {
  startDate: string;
  endDate: string;
  rangeLabel: string;
  totalSpent: number;
  prevWeekSpent: number;
  spentDeltaPct: number | null;
  totalIncome: number;
  dailyAverage: number;
  txCount: number;
  topBuckets: Array<{ name: string; spent: number; pct: number }>;
  hiddenFees: HiddenFeesSummary;
  netLiquid: NetLiquidSummary;
}

function addDaysLocal(base: Date, days: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
}

function formatShortRangeDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
  });
}

export function computeWeeklyReport(params: {
  allTransactions: Transaction[];
  buckets: Bucket[];
  summary: CycleSummary;
  ious: IOURecord[];
  now?: Date;
}): WeeklyReportData {
  const { allTransactions, buckets, summary, ious } = params;
  const now = params.now ?? new Date();
  const endDate = getTodayISO(now);
  const startDate = getTodayISO(addDaysLocal(now, -6));
  const prevEndDate = getTodayISO(addDaysLocal(now, -7));
  const prevStartDate = getTodayISO(addDaysLocal(now, -13));

  const weekTxs = allTransactions.filter(
    (tx) => tx.date >= startDate && tx.date <= endDate
  );
  const prevWeekTxs = allTransactions.filter(
    (tx) => tx.date >= prevStartDate && tx.date <= prevEndDate
  );

  const bucketNameMap = new Map(buckets.map((b) => [b.id, b.name]));
  const spendByBucket = new Map<string, number>();

  let totalSpent = 0;
  let totalIncome = 0;
  let txCount = 0;

  for (const tx of weekTxs) {
    if (tx.type === "expense") {
      const fees = getTransactionFees(tx);
      const total = Math.max(0, Math.round(tx.amount)) + fees;
      totalSpent += total;
      txCount += 1;

      if (tx.splits && tx.splits.length > 0) {
        tx.splits.forEach((s, idx) => {
          const amt = Math.max(0, Math.round(s.amount)) + (idx === 0 ? fees : 0);
          spendByBucket.set(s.bucketId, (spendByBucket.get(s.bucketId) ?? 0) + amt);
        });
      } else if (tx.bucketId) {
        spendByBucket.set(tx.bucketId, (spendByBucket.get(tx.bucketId) ?? 0) + total);
      }
    } else if (tx.type === "extra_income") {
      totalIncome += Math.max(0, Math.round(tx.amount));
    }
  }

  let prevWeekSpent = 0;
  for (const tx of prevWeekTxs) {
    if (tx.type === "expense") {
      prevWeekSpent += Math.max(0, Math.round(tx.amount)) + getTransactionFees(tx);
    }
  }

  const spentDeltaPct =
    prevWeekSpent > 0
      ? Math.round(((totalSpent - prevWeekSpent) / prevWeekSpent) * 1000) / 10
      : null;

  const topBuckets = [...spendByBucket.entries()]
    .map(([id, spent]) => ({
      name: bucketNameMap.get(id) ?? "Other",
      spent,
      pct: totalSpent > 0 ? Math.round((spent / totalSpent) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.spent - a.spent)
    .slice(0, 4);

  const hiddenFees = computeHiddenFeesSummary(weekTxs, totalSpent);
  const netLiquid = computeNetLiquidSummary(summary.walletStats, ious);

  return {
    startDate,
    endDate,
    rangeLabel: `${formatShortRangeDate(startDate)} - ${formatShortRangeDate(endDate)}`,
    totalSpent,
    prevWeekSpent,
    spentDeltaPct,
    totalIncome,
    dailyAverage: Math.round(totalSpent / 7),
    txCount,
    topBuckets,
    hiddenFees,
    netLiquid,
  };
}

export function formatWeeklyReportEmail(report: WeeklyReportData): {
  subject: string;
  body: string;
} {
  const deltaText =
    report.spentDeltaPct === null
      ? "no previous week baseline"
      : `${report.spentDeltaPct > 0 ? "+" : ""}${report.spentDeltaPct}% vs previous 7 days`;

  const lines = [
    `Alokasi Weekly Report (${report.rangeLabel})`,
    "==========================================",
    `Expenses (7 days): ${formatIDR(report.totalSpent)} (${deltaText})`,
    `Daily Average: ${formatIDR(report.dailyAverage)}/day (${report.txCount} transactions)`,
    `Income Logged: ${formatIDR(report.totalIncome)}`,
    `Biaya Admin & Parkir: ${formatIDR(report.hiddenFees.combinedTotal)} (Admin ${formatIDR(report.hiddenFees.adminFeeTotal)} | Parkir ${formatIDR(report.hiddenFees.parkingFeeTotal)})`,
    `Net Liquid Balance: ${formatIDR(report.netLiquid.netLiquid)}`,
  ];

  if (report.topBuckets.length > 0) {
    lines.push("", "Top Buckets This Week:");
    for (const b of report.topBuckets) {
      lines.push(`- ${b.name}: ${formatIDR(b.spent)} (${b.pct}%)`);
    }
  }

  lines.push("", "Generated locally by Alokasi.");

  return {
    subject: `Alokasi Weekly Report (${report.rangeLabel})`,
    body: lines.join("\n"),
  };
}

export function formatMonthlyReportEmail(params: {
  summary: CycleSummary;
  health: FinancialHealthReport;
  wrapped: MonthlyWrappedSummary;
  hiddenFees: HiddenFeesSummary;
  netLiquid: NetLiquidSummary;
  cashflow: CycleCashflowComparison;
}): { subject: string; body: string } {
  const { summary, health, wrapped, hiddenFees, netLiquid, cashflow } = params;
  const expDelta =
    cashflow.expenseDeltaPct === null
      ? "no prev cycle data"
      : `${cashflow.expenseDeltaPct > 0 ? "+" : ""}${cashflow.expenseDeltaPct}% vs last cycle`;
  const incDelta =
    cashflow.incomeDeltaPct === null
      ? "no prev cycle data"
      : `${cashflow.incomeDeltaPct > 0 ? "+" : ""}${cashflow.incomeDeltaPct}% vs last cycle`;

  const lines = [
    `Alokasi Monthly Report (${summary.cycle.label})`,
    "==========================================",
    `Health Score: ${health.score}/100 (Grade ${health.grade})`,
    `Expenses: ${formatIDR(cashflow.currentExpense)} (${expDelta})`,
    `Income: ${formatIDR(cashflow.currentIncome)} (${incDelta})`,
    `Remaining Allowance: ${formatIDR(summary.totalRemaining)} (${wrapped.savingsRatePct}% savings rate)`,
    `Biaya Admin & Parkir: ${formatIDR(hiddenFees.combinedTotal)} (Admin ${formatIDR(hiddenFees.adminFeeTotal)} | Parkir ${formatIDR(hiddenFees.parkingFeeTotal)})`,
    `Net Liquid Balance: ${formatIDR(netLiquid.netLiquid)}`,
    "",
    "Bucket Breakdown:",
    ...summary.bucketStats.map(
      (s) =>
        `- ${s.bucket.name}: ${formatIDR(s.spent)} / ${formatIDR(s.available)} (${s.spentPct}% used)`
    ),
    "",
    "Monthly Conclusions:",
    ...health.conclusions.map((c) => `- ${c}`),
    "",
    "Generated locally by Alokasi.",
  ];

  return {
    subject: `Alokasi Monthly Report (${summary.cycle.label})`,
    body: lines.join("\n"),
  };
}

export function buildMailtoUrl(opts: {
  to?: string;
  subject: string;
  body: string;
}): string {
  const recipient = (opts.to ?? "").trim();
  const params = new URLSearchParams({
    subject: opts.subject,
    body: opts.body,
  });
  // URLSearchParams encodes spaces as '+', which some mail clients show literally; use %20
  const encodedQuery = params.toString().replace(/\+/g, "%20");
  return `mailto:${encodeURIComponent(recipient)}?${encodedQuery}`;
}
