import { useMemo, useState } from "react";
import { DonutChart } from "@/components/charts/DonutChart";
import { SpendingHeatmap } from "@/components/charts/SpendingHeatmap";
import { TrendBarChart } from "@/components/charts/TrendBarChart";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Sheet } from "@/components/ui/Sheet";
import type { AppSettings, NoSpendDay, Transaction } from "@/db/types";
import type { CycleSummary } from "@/lib/allocator";
import {
  computeBucketDonutData,
  computeMonthlyTrends,
  computeMonthlyWrapped,
  computeTopTags,
} from "@/lib/analytics";
import { formatIDR } from "@/lib/currency";
import { BUCKET_COLOR_TOKENS } from "@/lib/tokens";
import { cn, formatShortDate } from "@/lib/utils";

interface InsightsViewProps {
  settings: AppSettings;
  summary: CycleSummary;
  cycleTransactions: Transaction[];
  allTransactions: Transaction[];
  noSpendDays: NoSpendDay[];
}

export function InsightsView({
  settings,
  summary,
  cycleTransactions,
  allTransactions,
  noSpendDays,
}: InsightsViewProps) {
  const masked = settings.privacyBlur;
  const [wrappedOpen, setWrappedOpen] = useState(false);

  const donut = useMemo(() => computeBucketDonutData(summary), [summary]);
  const trends = useMemo(
    () => computeMonthlyTrends(allTransactions, settings, new Date(), 6),
    [allTransactions, settings]
  );
  const topTags = useMemo(
    () => computeTopTags(cycleTransactions),
    [cycleTransactions]
  );
  const wrapped = useMemo(
    () => computeMonthlyWrapped(summary, cycleTransactions, noSpendDays),
    [summary, cycleTransactions, noSpendDays]
  );

  return (
    <div className="space-y-5 pb-4">
      <header className="flex items-center justify-between gap-2 pt-1">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Insights</h1>
          <p className="text-xs text-muted">
            Breakdown, daily heatmap & 6-month trends
          </p>
        </div>

        <button
          type="button"
          onClick={() => setWrappedOpen(true)}
          className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/12 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20 cursor-pointer"
        >
          <Icon name="auto_awesome" size={15} filled />
          <span>Wrapped</span>
        </button>
      </header>

      {/* Cycle Pacing Overview */}
      <Card className="grid grid-cols-2 gap-3 p-4">
        <div>
          <p className="text-xs text-muted">Cycle Elapsed</p>
          <p className="mt-0.5 text-xl font-bold text-foreground tabular-nums">
            {Math.round(summary.cycle.progressPct)}%
          </p>
          <p className="text-[11px] text-muted tabular-nums">
            Day {summary.cycle.daysElapsed} of {summary.cycle.totalDays}
          </p>
        </div>
        <div className="text-right">
          <p className="text-xs text-muted">Allowance Used</p>
          <p
            className={cn(
              "mt-0.5 text-xl font-bold tabular-nums",
              summary.overallSpentPct > summary.cycle.progressPct + 10
                ? "text-warning"
                : "text-primary"
            )}
          >
            {summary.overallSpentPct}%
          </p>
          <p className="text-[11px] text-muted tabular-nums">
            {formatIDR(summary.totalSpent, { compact: true, masked })} spent
          </p>
        </div>
      </Card>

      {/* C2: Spending Breakdown Donut */}
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            Spending Breakdown
          </h2>
          <span className="text-[11px] text-muted">Tap slice to inspect</span>
        </div>

        {donut.slices.length === 0 ? (
          <p className="py-8 text-center text-xs text-muted">
            Log expenses this cycle to view your spending distribution.
          </p>
        ) : (
          <DonutChart
            totalSpent={donut.totalSpent}
            slices={donut.slices}
            masked={masked}
          />
        )}
      </Card>

      {/* C3: Spending Calendar Heatmap */}
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            Daily Spending Heatmap
          </h2>
          <Icon name="calendar_month" size={18} className="text-muted" />
        </div>
        <SpendingHeatmap
          transactions={allTransactions}
          noSpendDays={noSpendDays}
          masked={masked}
        />
      </Card>

      {/* C1: Burn-Rate Pace per Bucket */}
      <Card className="space-y-4 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            Bucket Burn-Rate Pace
          </h2>
          <span className="text-[11px] text-muted">
            vs {Math.round(summary.cycle.progressPct)}% time
          </span>
        </div>

        <div className="space-y-3.5">
          {summary.bucketStats.map((stat) => {
            const token = BUCKET_COLOR_TOKENS[stat.bucket.color];
            const ahead = stat.burnRateDelta > 5;
            const paceLabel =
              stat.status === "over"
                ? "Over budget"
                : ahead
                  ? `+${stat.burnRateDelta}% fast`
                  : `${stat.burnRateDelta}% pace`;

            return (
              <div key={stat.bucket.id} className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2">
                    <span className={cn("size-2 rounded-full", token.bgSolid)} />
                    <span className="font-semibold text-foreground">
                      {stat.bucket.name}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 tabular-nums">
                    <span
                      className={cn(
                        "font-medium",
                        stat.status === "over"
                          ? "text-danger"
                          : ahead
                            ? "text-warning"
                            : "text-primary"
                      )}
                    >
                      {paceLabel}
                    </span>
                    <span className="text-muted">{stat.spentPct}%</span>
                  </div>
                </div>
                <ProgressBar
                  valuePct={stat.spentPct}
                  pacePct={summary.cycle.progressPct}
                  barClassName={
                    stat.status === "over"
                      ? "bg-danger"
                      : ahead
                        ? "bg-warning"
                        : token.bgSolid
                  }
                  heightClass="h-2"
                />
              </div>
            );
          })}
        </div>
      </Card>

      {/* C4: 6-Month Spending & Savings Trend */}
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            6-Month Spend Trend
          </h2>
          <span className="text-[11px] text-muted">Dashed = allowance</span>
        </div>
        <TrendBarChart points={trends} masked={masked} />
      </Card>

      {/* C5: Top Tags */}
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">Top Tags</h2>
          <Icon name="tag" size={16} className="text-muted" />
        </div>
        {topTags.length === 0 ? (
          <p className="py-3 text-center text-xs text-muted">
            Add #tags when logging expenses to track micro-habits like #coffee or #food.
          </p>
        ) : (
          <div className="space-y-2">
            {topTags.slice(0, 6).map((item) => (
              <div
                key={item.tag}
                className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3 py-2 text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-primary">#{item.tag}</span>
                  <span className="text-muted tabular-nums">{item.count}x</span>
                </div>
                <span className="font-semibold text-foreground tabular-nums">
                  {formatIDR(item.total, { masked })}
                </span>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* C6: Monthly Wrapped Summary Sheet */}
      <Sheet
        open={wrappedOpen}
        onOpenChange={setWrappedOpen}
        title="Monthly Wrapped"
        description={`Scorecard for ${summary.cycle.label}`}
      >
        <div className="space-y-4">
          <Card tone="high" className="space-y-1 p-5 text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              Cycle Remaining / Saved
            </p>
            <p
              className={cn(
                "text-3xl font-bold tracking-tight tabular-nums",
                wrapped.totalSaved >= 0 ? "text-primary" : "text-danger"
              )}
            >
              {formatIDR(wrapped.totalSaved, { masked })}
            </p>
            <p className="text-xs text-muted tabular-nums">
              Savings rate {wrapped.savingsRatePct}% · {wrapped.txCount} expenses logged
            </p>
          </Card>

          <div className="grid grid-cols-2 gap-2.5">
            <Card className="p-3.5">
              <p className="text-[11px] text-muted">Total Spent</p>
              <p className="mt-1 text-base font-bold text-foreground tabular-nums">
                {formatIDR(wrapped.totalSpent, { compact: true, masked })}
              </p>
            </Card>
            <Card className="p-3.5">
              <p className="text-[11px] text-muted">Daily Average</p>
              <p className="mt-1 text-base font-bold text-foreground tabular-nums">
                {formatIDR(wrapped.avgDailySpend, { compact: true, masked })}
              </p>
            </Card>
            <Card className="p-3.5">
              <p className="text-[11px] text-muted">Best Managed Bucket</p>
              <p className="mt-1 truncate text-sm font-bold text-primary">
                {wrapped.bestManagedBucket
                  ? `${wrapped.bestManagedBucket.name} (${wrapped.bestManagedBucket.spentPct}%)`
                  : "N/A"}
              </p>
            </Card>
            <Card className="p-3.5">
              <p className="text-[11px] text-muted">No-Spend Days</p>
              <p className="mt-1 text-base font-bold text-foreground tabular-nums">
                {wrapped.noSpendCount} days
              </p>
            </Card>
          </div>

          {wrapped.biggestExpense && (
            <Card className="flex items-center justify-between p-4">
              <div>
                <p className="text-[11px] text-muted">Biggest Expense</p>
                <p className="text-sm font-semibold text-foreground">
                  {wrapped.biggestExpense.note}
                </p>
                <p className="text-xs text-muted">
                  {formatShortDate(wrapped.biggestExpense.date)}
                </p>
              </div>
              <p className="text-base font-bold text-foreground tabular-nums">
                {formatIDR(wrapped.biggestExpense.amount, { masked })}
              </p>
            </Card>
          )}

          {wrapped.topTag && (
            <Card className="flex items-center justify-between p-4">
              <span className="text-xs text-muted">Most Used Tag</span>
              <span className="text-sm font-bold text-primary">
                #{wrapped.topTag}
              </span>
            </Card>
          )}
        </div>
      </Sheet>
    </div>
  );
}
