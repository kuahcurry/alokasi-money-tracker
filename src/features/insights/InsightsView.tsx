import { useMemo, useState } from "react";
import { DonutChart } from "@/components/charts/DonutChart";
import { SpendingHeatmap } from "@/components/charts/SpendingHeatmap";
import { TrendBarChart } from "@/components/charts/TrendBarChart";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { HeaderSettingsButton } from "@/components/ui/HeaderSettingsButton";
import { Icon } from "@/components/ui/Icon";
import { PageHelpButton } from "@/components/ui/PageHelpButton";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Sheet } from "@/components/ui/Sheet";
import { SlidingSegmentedControl } from "@/components/ui/SlidingSegmentedControl";
import type {
  AppSettings,
  Bucket,
  IOURecord,
  NoSpendDay,
  Transaction,
  WishlistItem,
} from "@/db/types";
import type { CycleSummary } from "@/lib/allocator";
import {
  computeBucketDonutData,
  computeCycleCashflowComparison,
  computeFinancialHealthReport,
  computeHiddenFeesSummary,
  computeMonthlyTrends,
  computeMonthlyWrapped,
  computeNetLiquidSummary,
  computeSmartCallouts,
  computeTopTags,
  formatMonthlyReportText,
} from "@/lib/analytics";
import { formatIDR } from "@/lib/currency";
import { triggerHaptic } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import {
  buildMailtoUrl,
  computeWeeklyReport,
  formatMonthlyReportEmail,
  formatWeeklyReportEmail,
} from "@/lib/reports";
import { BUCKET_COLOR_TOKENS } from "@/lib/tokens";
import { cn, formatShortDate } from "@/lib/utils";

interface InsightsViewProps {
  settings: AppSettings;
  summary: CycleSummary;
  buckets: Bucket[];
  cycleTransactions: Transaction[];
  prevCycleTransactions: Transaction[];
  allTransactions: Transaction[];
  noSpendDays: NoSpendDay[];
  wishlistItems: WishlistItem[];
  ious: IOURecord[];
  cycleOffset?: number;
  onChangeCycleOffset?: (next: number) => void;
  onInspectDate?: (dateISO: string) => void;
  onOpenSettings?: () => void;
}

export function InsightsView({
  settings,
  summary,
  buckets,
  cycleTransactions,
  prevCycleTransactions,
  allTransactions,
  noSpendDays,
  wishlistItems,
  ious,
  cycleOffset = 0,
  onChangeCycleOffset,
  onInspectDate,
  onOpenSettings,
}: InsightsViewProps) {
  const masked = settings.privacyBlur;
  const compact = settings.compactNumbers ?? true;
  const lang = settings.language;
  const [wrappedOpen, setWrappedOpen] = useState(false);
  const [copiedReport, setCopiedReport] = useState(false);
  const [hubTab, setHubTab] = useState<"liquid" | "fees" | "limits" | "reports">("liquid");
  const [reportPeriod, setReportPeriod] = useState<"weekly" | "monthly">("weekly");
  const [copiedEmailText, setCopiedEmailText] = useState(false);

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
  const hiddenFees = useMemo(
    () => computeHiddenFeesSummary(cycleTransactions, summary.totalSpent),
    [cycleTransactions, summary.totalSpent]
  );
  const netLiquid = useMemo(
    () => computeNetLiquidSummary(summary.walletStats, ious),
    [summary.walletStats, ious]
  );
  const cashflow = useMemo(
    () => computeCycleCashflowComparison(cycleTransactions, prevCycleTransactions),
    [cycleTransactions, prevCycleTransactions]
  );
  const smartCallouts = useMemo(
    () =>
      computeSmartCallouts({
        summary,
        cycleTransactions,
        prevCycleTransactions,
        hiddenFees,
        cashflow,
        language: lang,
        masked,
      }),
    [summary, cycleTransactions, prevCycleTransactions, hiddenFees, cashflow, lang, masked]
  );
  const weeklyReport = useMemo(
    () =>
      computeWeeklyReport({
        allTransactions,
        buckets,
        summary,
        ious,
      }),
    [allTransactions, buckets, summary, ious]
  );
  const health = useMemo(
    () =>
      computeFinancialHealthReport(
        summary,
        cycleTransactions,
        allTransactions,
        noSpendDays,
        wishlistItems
      ),
    [summary, cycleTransactions, allTransactions, noSpendDays, wishlistItems]
  );

  const maxWeekdayAvg = Math.max(
    1,
    ...health.weekdayProfile.days.map((d) => d.avgSpend)
  );

  const handleCopySummary = async () => {
    const text = formatMonthlyReportText(summary, health, wrapped);
    await navigator.clipboard?.writeText(text);
    setCopiedReport(true);
    window.setTimeout(() => setCopiedReport(false), 2000);
  };

  const activeEmailPayload = useMemo(() => {
    if (reportPeriod === "weekly") {
      return formatWeeklyReportEmail(weeklyReport);
    }
    return formatMonthlyReportEmail({
      summary,
      health,
      wrapped,
      hiddenFees,
      netLiquid,
      cashflow,
    });
  }, [
    reportPeriod,
    weeklyReport,
    summary,
    health,
    wrapped,
    hiddenFees,
    netLiquid,
    cashflow,
  ]);

  const handleOpenEmailReport = () => {
    void triggerHaptic("light");
    const mailto = buildMailtoUrl({
      to: settings.reportEmail,
      subject: activeEmailPayload.subject,
      body: activeEmailPayload.body,
    });
    window.location.href = mailto;
  };

  const handleCopyEmailReport = async () => {
    await navigator.clipboard?.writeText(activeEmailPayload.body);
    void triggerHaptic("success");
    setCopiedEmailText(true);
    window.setTimeout(() => setCopiedEmailText(false), 2000);
  };

  return (
    <div className="space-y-5 pb-4">
      <div className="space-y-3 lg:flex lg:items-end lg:justify-between lg:gap-4 lg:space-y-0 lg:border-b lg:border-border/60 lg:pb-4">
        <header className="flex items-center justify-between gap-2 pt-1 lg:pt-0 lg:gap-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground lg:text-2xl">
              {t(lang, "insights.title")}
            </h1>
            <p className="text-xs text-muted">
              {t(lang, "insights.subtitle")}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <PageHelpButton page="insights" />
            <div className="lg:hidden">
              <HeaderSettingsButton onClick={onOpenSettings} language={lang} />
            </div>
            <button
              type="button"
              onClick={() => setWrappedOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/12 px-3 py-1.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20 cursor-pointer"
            >
              <Icon name="auto_awesome" size={15} filled />
              <span>{t(lang, "insights.wrapped")}</span>
            </button>
          </div>
        </header>

        {onChangeCycleOffset && (
          <div className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-surface px-3 py-2 text-xs lg:shrink-0">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Previous cycle"
              onClick={() => {
                void triggerHaptic("light");
                onChangeCycleOffset(cycleOffset - 1);
              }}
              className="inline-flex size-7 items-center justify-center rounded-full border border-border bg-surface-high text-muted hover:text-foreground cursor-pointer"
            >
              <Icon name="chevron_left" size={16} />
            </button>
            <span className="font-semibold text-foreground tabular-nums">
              {summary.cycle.label}
            </span>
            <button
              type="button"
              aria-label="Next cycle"
              disabled={cycleOffset >= 0}
              onClick={() => {
                void triggerHaptic("light");
                onChangeCycleOffset(Math.min(0, cycleOffset + 1));
              }}
              className="inline-flex size-7 items-center justify-center rounded-full border border-border bg-surface-high text-muted hover:text-foreground disabled:opacity-35 cursor-pointer"
            >
              <Icon name="chevron_right" size={16} />
            </button>
          </div>
          {cycleOffset < 0 && (
            <button
              type="button"
              onClick={() => {
                void triggerHaptic("light");
                onChangeCycleOffset(0);
              }}
              className="rounded-full bg-primary/15 px-2.5 py-0.5 text-[11px] font-semibold text-primary cursor-pointer"
            >
              {t(lang, "home.currentCycle")}
            </button>
          )}
        </div>
      )}
      </div>

      {/* Desktop 2-Column Bento Grid (preserves exact mobile order via contents + order) */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:items-start lg:gap-5">
        {/* Left Bento Column */}
        <div className="contents lg:col-span-7 lg:flex lg:flex-col lg:gap-5">
          {/* Executive Monthly Health & Conclusions */}
          <div className="order-1">
            <Card className="glass-hero space-y-4 p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              {t(lang, "insights.healthScore")}
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight text-foreground tabular-nums">
                {health.score}
              </span>
              <span className="text-xs font-medium text-muted">/ 100</span>
            </div>
          </div>

          <div
            className={cn(
              "flex size-12 items-center justify-center rounded-2xl border text-lg font-bold",
              health.score >= 80
                ? "border-primary/40 bg-primary/15 text-primary"
                : health.score >= 60
                  ? "border-warning/40 bg-warning/15 text-warning"
                  : "border-danger/40 bg-danger/15 text-danger"
            )}
          >
            {health.grade}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          {[
            {
              label: t(lang, "insights.savings"),
              sub: t(lang, "insights.savingsSub"),
              icon: "savings",
              val: health.pillars.savingsScore,
              max: 30,
            },
            {
              label: t(lang, "insights.pacing"),
              sub: health.pacingHint,
              icon: "speed",
              val: health.pillars.pacingScore,
              max: 25,
            },
            {
              label: t(lang, "insights.buckets"),
              sub: t(lang, "insights.bucketsSub"),
              icon: "pie_chart",
              val: health.pillars.adherenceScore,
              max: 25,
            },
            {
              label: t(lang, "insights.habits"),
              sub: health.habitHint,
              icon: "local_fire_department",
              val: health.pillars.habitScore,
              max: 20,
            },
          ].map((p) => {
            const pct = Math.min(100, Math.max(0, (p.val / p.max) * 100));
            const fillHex = pct >= 70 ? "#10B981" : pct >= 45 ? "#F59E0B" : "#EF4444";
            return (
              <div
                key={p.label}
                className="relative overflow-hidden rounded-2xl border border-border bg-surface-high p-3"
              >
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-300"
                  style={{
                    width: `${pct}%`,
                    background: `linear-gradient(90deg, ${fillHex}26 0%, ${fillHex}0D 100%)`,
                  }}
                />
                <div className="relative z-10 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <Icon
                        name={p.icon}
                        size={14}
                        className={
                          pct >= 70
                            ? "text-primary"
                            : pct >= 45
                              ? "text-warning"
                              : "text-danger"
                        }
                      />
                      <span className="truncate font-semibold text-foreground">
                        {p.label}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[10px] text-muted">{p.sub}</p>
                  </div>
                  <span className="shrink-0 whitespace-nowrap font-bold text-foreground tabular-nums">
                    {p.val}/{p.max}
                  </span>
                </div>
              </div>
            );
          })}
        </div>

        <div className="space-y-2 border-t border-border pt-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              {t(lang, "insights.conclusions")}
            </span>
            <button
              type="button"
              onClick={handleCopySummary}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:opacity-80 cursor-pointer"
            >
              <Icon name={copiedReport ? "check" : "content_copy"} size={13} />
              <span>{copiedReport ? t(lang, "insights.copied") : t(lang, "insights.copyReport")}</span>
            </button>
          </div>
          <ul className="space-y-1.5">
            {health.conclusions.map((line, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2 text-xs text-foreground text-pretty"
              >
                <Icon
                  name="arrow_right"
                  size={15}
                  className="mt-0.5 shrink-0 text-primary"
                />
                <span>{line}</span>
              </li>
            ))}
          </ul>
        </div>
      </Card>
          </div>

      {/* Unified Insights Hub: Net Liquid, Hidden Fees, Daily Limits, Email Reports */}
      <div className="order-4">
      <Card className="space-y-3.5 p-4">
        <SlidingSegmentedControl
          value={hubTab}
          onChange={(v) => {
            void triggerHaptic("light");
            setHubTab(v);
          }}
          size="sm"
          variant="primary"
          className="w-full"
          options={[
            { id: "liquid", label: t(lang, "insights.hubLiquid") },
            { id: "fees", label: t(lang, "insights.hubFees") },
            { id: "limits", label: t(lang, "insights.hubLimits") },
            { id: "reports", label: t(lang, "insights.hubReports") },
          ]}
        />

        {hubTab === "liquid" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex size-8 items-center justify-center rounded-xl bg-primary/12 text-primary">
                  <Icon name="account_balance" size={17} />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    {t(lang, "insights.netLiquid")}
                  </h2>
                  <p className="text-[11px] text-muted">
                    {t(lang, "insights.netLiquidDesc")}
                  </p>
                </div>
              </div>
              <p
                className={cn(
                  "text-base font-bold tabular-nums",
                  netLiquid.netLiquid < 0 ? "text-danger" : "text-primary"
                )}
              >
                {formatIDR(netLiquid.netLiquid, { compact, masked })}
              </p>
            </div>

            <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
              <div className="rounded-2xl border border-border bg-surface-high p-2.5">
                <p className="text-[11px] text-muted">{t(lang, "insights.accounts")}</p>
                <p className="mt-0.5 font-semibold text-foreground">
                  {formatIDR(netLiquid.walletsTotal, { compact, masked })}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-surface-high p-2.5">
                <p className="text-[11px] text-muted">+ {t(lang, "plan.owedToMe")}</p>
                <p className="mt-0.5 font-semibold text-primary">
                  {formatIDR(netLiquid.owedToMeTotal, { compact, masked })}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-surface-high p-2.5 text-right">
                <p className="text-[11px] text-muted">- {t(lang, "plan.iOwe")}</p>
                <p className="mt-0.5 font-semibold text-warning">
                  {formatIDR(netLiquid.iOweTotal, { compact, masked })}
                </p>
              </div>
            </div>
          </div>
        )}

        {hubTab === "fees" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex size-8 items-center justify-center rounded-xl bg-warning/12 text-warning">
                  <Icon name="receipt" size={17} />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    {t(lang, "insights.hiddenFees")}
                  </h2>
                  <p className="text-[11px] text-muted">
                    {t(lang, "insights.hiddenFeesDesc")}
                  </p>
                </div>
              </div>
              <div className="text-right tabular-nums">
                <p className="text-base font-bold text-warning">
                  {formatIDR(hiddenFees.combinedTotal, { compact, masked })}
                </p>
                {hiddenFees.pctOfCycleSpend > 0 && (
                  <p className="text-[10px] text-muted">
                    {hiddenFees.pctOfCycleSpend}% {t(lang, "home.of")}{" "}
                    {t(lang, "home.spent").toLowerCase()}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs tabular-nums">
              <div className="rounded-2xl border border-border bg-surface-high p-3">
                <div className="flex items-center justify-between text-[11px] text-muted">
                  <span>{t(lang, "quickAdd.adminFee")}</span>
                  <span>{hiddenFees.adminFeeCount}x</span>
                </div>
                <p className="mt-1 text-sm font-bold text-foreground">
                  {formatIDR(hiddenFees.adminFeeTotal, { compact, masked })}
                </p>
              </div>
              <div className="rounded-2xl border border-border bg-surface-high p-3">
                <div className="flex items-center justify-between text-[11px] text-muted">
                  <span>{t(lang, "quickAdd.parkingFee")}</span>
                  <span>{hiddenFees.parkingFeeCount}x</span>
                </div>
                <p className="mt-1 text-sm font-bold text-foreground">
                  {formatIDR(hiddenFees.parkingFeeTotal, { compact, masked })}
                </p>
              </div>
            </div>
          </div>
        )}

        {hubTab === "limits" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">
                {t(lang, "insights.dailyGuardrails")}
              </h2>
              <span className="text-[11px] text-muted">
                {t(lang, "insights.perBucketCaps")}
              </span>
            </div>

            {health.dailyLimits.length === 0 ? (
              <p className="rounded-2xl border border-border bg-surface-high px-3.5 py-5 text-center text-xs text-muted">
                {t(lang, "insights.noDailyLimits")}
              </p>
            ) : (
              <div className="space-y-2.5">
                {health.dailyLimits.map((dl) => {
                  const token = BUCKET_COLOR_TOKENS[dl.color];
                  const overToday = dl.todaySpent > dl.dailyLimit;
                  return (
                    <div
                      key={dl.bucketId}
                      className="space-y-2 rounded-2xl border border-border bg-surface-high p-3 text-xs tabular-nums"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <Icon
                            name={dl.icon}
                            size={16}
                            className={cn("shrink-0", token.text)}
                          />
                          <span className="truncate font-semibold text-foreground">
                            {dl.name}
                          </span>
                        </div>
                        <span
                          className={cn(
                            "shrink-0 whitespace-nowrap font-semibold",
                            dl.breachDays === 0 ? "text-primary" : "text-warning"
                          )}
                        >
                          {dl.compliancePct}% ({dl.elapsedDays - dl.breachDays}/
                          {dl.elapsedDays}d)
                        </span>
                      </div>

                      <ProgressBar
                        valuePct={dl.compliancePct}
                        heightClass="h-1.5"
                        barClassName={
                          dl.breachDays === 0 ? "bg-primary" : "bg-warning"
                        }
                      />

                      <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
                        <span>
                          Cap {formatIDR(dl.dailyLimit, { compact: true, masked })}/d ·
                          Avg {formatIDR(dl.avgDailySpent, { compact: true, masked })}/d
                        </span>
                        <span
                          className={cn(
                            "whitespace-nowrap font-semibold",
                            overToday ? "text-danger" : "text-foreground"
                          )}
                        >
                          Today {formatIDR(dl.todaySpent, { compact: true, masked })}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {hubTab === "reports" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex size-8 items-center justify-center rounded-xl bg-info/12 text-info">
                  <Icon name="mail" size={17} />
                </div>
                <div>
                  <h2 className="text-sm font-semibold text-foreground">
                    {t(lang, "reports.title")}
                  </h2>
                  <p className="text-[11px] text-muted">
                    {reportPeriod === "weekly"
                      ? weeklyReport.rangeLabel
                      : summary.cycle.label}
                  </p>
                </div>
              </div>

              <SlidingSegmentedControl
                value={reportPeriod}
                onChange={setReportPeriod}
                size="sm"
                variant="primary"
                className="w-[144px] rounded-full"
                options={[
                  { id: "weekly", label: t(lang, "reports.weekly") },
                  { id: "monthly", label: t(lang, "reports.monthly") },
                ]}
              />
            </div>

            {reportPeriod === "weekly" ? (
              <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                <div className="rounded-2xl border border-border bg-surface-high p-2.5">
                  <p className="text-[10px] text-muted">{t(lang, "reports.spent7d")}</p>
                  <p className="mt-0.5 font-bold text-foreground">
                    {formatIDR(weeklyReport.totalSpent, { compact, masked })}
                  </p>
                </div>
                <div className="rounded-2xl border border-border bg-surface-high p-2.5">
                  <p className="text-[10px] text-muted">{t(lang, "reports.dailyAvg")}</p>
                  <p className="mt-0.5 font-bold text-foreground">
                    {formatIDR(weeklyReport.dailyAverage, { compact, masked })}
                  </p>
                </div>
                <div className="rounded-2xl border border-border bg-surface-high p-2.5 text-right">
                  <p className="text-[10px] text-muted">{t(lang, "reports.vsPrevWeek")}</p>
                  <p
                    className={cn(
                      "mt-0.5 font-bold",
                      weeklyReport.spentDeltaPct === null
                        ? "text-muted"
                        : weeklyReport.spentDeltaPct > 0
                          ? "text-danger"
                          : "text-primary"
                    )}
                  >
                    {weeklyReport.spentDeltaPct === null
                      ? "—"
                      : `${weeklyReport.spentDeltaPct > 0 ? "+" : ""}${weeklyReport.spentDeltaPct}%`}
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
                <div className="rounded-2xl border border-border bg-surface-high p-2.5">
                  <p className="text-[10px] text-muted">{t(lang, "cashflow.expenses")}</p>
                  <p className="mt-0.5 font-bold text-foreground">
                    {formatIDR(cashflow.currentExpense, { compact, masked })}
                  </p>
                </div>
                <div className="rounded-2xl border border-border bg-surface-high p-2.5">
                  <p className="text-[10px] text-muted">{t(lang, "insights.savings")}</p>
                  <p className="mt-0.5 font-bold text-primary">
                    {wrapped.savingsRatePct}%
                  </p>
                </div>
                <div className="rounded-2xl border border-border bg-surface-high p-2.5 text-right">
                  <p className="text-[10px] text-muted">Grade</p>
                  <p className="mt-0.5 font-bold text-foreground">
                    {health.grade} ({health.score})
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <Button variant="primary" size="sm" onClick={handleOpenEmailReport}>
                <Icon name="send" size={15} />
                <span>{t(lang, "reports.emailBtn")}</span>
              </Button>
              <Button variant="tonal" size="sm" onClick={handleCopyEmailReport}>
                <Icon name={copiedEmailText ? "check" : "content_copy"} size={15} />
                <span>
                  {copiedEmailText
                    ? t(lang, "insights.copied")
                    : t(lang, "reports.copyBtn")}
                </span>
              </Button>
            </div>

            <p className="text-[11px] text-muted">
              {settings.reportEmail
                ? `${t(lang, "reports.sendingTo")} ${settings.reportEmail}`
                : t(lang, "reports.setEmailHint")}
            </p>
          </div>
        )}
      </Card>
      </div>

      {/* C3: Spending Calendar Heatmap */}
      <div className="order-9">
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            {t(lang, "insights.heatmap")}
          </h2>
          <Icon name="calendar_month" size={18} className="text-muted" />
        </div>
        <SpendingHeatmap
          transactions={allTransactions}
          noSpendDays={noSpendDays}
          masked={masked}
          language={lang}
          onSelectDate={onInspectDate}
        />
      </Card>
      </div>

      {/* C4: 6-Month Spending & Savings Trend */}
      <div className="order-11">
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            {t(lang, "insights.sixMonthTrend")}
          </h2>
          <span className="text-[11px] text-muted">
            {t(lang, "insights.dashedAllowance")}
          </span>
        </div>
        <TrendBarChart points={trends} masked={masked} language={lang} />
      </Card>
      </div>
      </div>
      {/* End Left Bento Column */}

      {/* Right Bento Column */}
      <div className="contents lg:col-span-5 lg:flex lg:flex-col lg:gap-5">
        {/* Expenses & Income vs Prev Cycle */}
        <div className="order-2 grid grid-cols-2 gap-2.5">
          <Card className="space-y-1 p-3.5 tabular-nums">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                {t(lang, "cashflow.expenses")}
              </span>
              <Icon name="arrow_upward" size={14} className="text-danger" />
            </div>
            <p className="truncate text-base font-bold text-foreground">
              {formatIDR(cashflow.currentExpense, { compact, masked })}
            </p>
            <p
              className={cn(
                "text-[11px] font-medium",
                cashflow.expenseDeltaPct === null
                  ? "text-muted"
                  : cashflow.expenseDeltaPct > 0
                    ? "text-danger"
                    : cashflow.expenseDeltaPct < 0
                      ? "text-primary"
                      : "text-muted"
              )}
            >
              {cashflow.expenseDeltaPct === null
                ? t(lang, "cashflow.noPrev")
                : `${cashflow.expenseDeltaPct > 0 ? "+" : ""}${cashflow.expenseDeltaPct}% ${t(
                    lang,
                    "cashflow.vsPrev"
                  )}`}
            </p>
          </Card>

          <Card className="space-y-1 p-3.5 tabular-nums">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                {t(lang, "cashflow.income")}
              </span>
              <Icon name="arrow_downward" size={14} className="text-primary" />
            </div>
            <p className="truncate text-base font-bold text-primary">
              {formatIDR(cashflow.currentIncome, { compact, masked })}
            </p>
            <p
              className={cn(
                "text-[11px] font-medium",
                cashflow.incomeDeltaPct === null
                  ? "text-muted"
                  : cashflow.incomeDeltaPct > 0
                    ? "text-primary"
                    : cashflow.incomeDeltaPct < 0
                      ? "text-warning"
                      : "text-muted"
              )}
            >
              {cashflow.incomeDeltaPct === null
                ? t(lang, "cashflow.noPrev")
                : `${cashflow.incomeDeltaPct > 0 ? "+" : ""}${cashflow.incomeDeltaPct}% ${t(
                    lang,
                    "cashflow.vsPrev"
                  )}`}
            </p>
          </Card>
        </div>

        {/* Smart Spend Callouts */}
        {smartCallouts.length > 0 && (
          <div className="order-3">
            <Card className="space-y-2.5 p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-foreground">
                  {t(lang, "insights.smartCallouts")}
                </h2>
                <Icon name="auto_awesome" size={16} className="text-primary" />
              </div>
              <div className="space-y-2">
                {smartCallouts.map((c) => (
                  <div
                    key={c.id}
                    className={cn(
                      "flex items-start gap-2.5 rounded-2xl border p-3 text-xs",
                      c.tone === "danger"
                        ? "border-danger/30 bg-danger/10"
                        : c.tone === "warning"
                          ? "border-warning/30 bg-warning/10"
                          : c.tone === "positive"
                            ? "border-primary/30 bg-primary/10"
                            : "border-info/30 bg-info/10"
                    )}
                  >
                    <Icon
                      name={c.icon}
                      size={16}
                      className={cn(
                        "mt-0.5 shrink-0",
                        c.tone === "danger"
                          ? "text-danger"
                          : c.tone === "warning"
                            ? "text-warning"
                            : c.tone === "positive"
                              ? "text-primary"
                              : "text-info"
                      )}
                    />
                    <div className="min-w-0">
                      <p className="font-semibold text-foreground">{c.title}</p>
                      <p className="mt-0.5 text-[11px] text-muted">{c.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>
        )}

      {/* End-of-Cycle Forecast & Runway */}
      <div className="order-5">
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            {t(lang, "insights.forecast")}
          </h2>
          <span
            className={cn(
              "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
              health.forecast.onTrack
                ? "border-primary/30 bg-primary/12 text-primary"
                : "border-danger/30 bg-danger/12 text-danger"
            )}
          >
            {health.forecast.onTrack
              ? t(lang, "insights.surplusPace")
              : t(lang, "insights.deficitRisk")}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 text-xs">
          <div className="rounded-2xl border border-border bg-surface-high p-3">
            <p className="text-muted">{t(lang, "insights.projectedSpend")}</p>
            <p className="mt-0.5 text-base font-bold text-foreground tabular-nums">
              {formatIDR(health.forecast.projectedEndSpend, {
                compact: true,
                masked,
              })}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-surface-high p-3 text-right">
            <p className="text-muted">{t(lang, "insights.projectedClosing")}</p>
            <p
              className={cn(
                "mt-0.5 text-base font-bold tabular-nums",
                health.forecast.projectedEndBalance >= 0
                  ? "text-primary"
                  : "text-danger"
              )}
            >
              {formatIDR(health.forecast.projectedEndBalance, {
                compact: true,
                signed: true,
                masked,
              })}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-surface-high p-3">
            <p className="text-muted">{t(lang, "insights.burnRate")}</p>
            <p className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
              {formatIDR(health.forecast.dailyBurnRate, {
                compact: true,
                masked,
              })}
              /d
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-surface-high p-3 text-right">
            <p className="text-muted">{t(lang, "insights.runway")}</p>
            <p className="mt-0.5 text-sm font-semibold text-foreground tabular-nums">
              {health.forecast.runwayDays === null
                ? t(lang, "insights.fullCycle")
                : `${health.forecast.runwayDays} ${t(lang, "insights.daysLeft")}`}
            </p>
          </div>
        </div>
      </Card>
      </div>

      {/* C2: Spending Breakdown Donut */}
      <div className="order-6">
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            {t(lang, "insights.breakdown")}
          </h2>
          <span className="text-[11px] text-muted">{t(lang, "insights.tapSlice")}</span>
        </div>

        {donut.slices.length === 0 ? (
          <p className="px-4 py-8 text-center text-xs text-muted">
            {t(lang, "home.noTransactions")}
          </p>
        ) : (
          <DonutChart
            totalSpent={donut.totalSpent}
            slices={donut.slices}
            masked={masked}
          />
        )}
      </Card>
      </div>

      {/* Weekday vs Weekend Habit Profile */}
      <div className="order-7">
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            {t(lang, "insights.weekdayHabit")}
          </h2>
          {health.weekdayProfile.weekendMultiplier > 0 && (
            <span className="text-[11px] font-semibold text-muted tabular-nums">
              Weekend {health.weekdayProfile.weekendMultiplier}x
            </span>
          )}
        </div>

        <div className="grid grid-cols-7 items-end gap-2 pt-2" style={{ height: "100px" }}>
          {health.weekdayProfile.days.map((d) => {
            const heightPx =
              d.avgSpend > 0 ? Math.max(8, Math.round((d.avgSpend / maxWeekdayAvg) * 64)) : 4;
            return (
              <div
                key={d.label}
                className="flex h-full flex-col items-center justify-end gap-1.5"
              >
                <div
                  style={{ height: `${heightPx}px` }}
                  className={cn(
                    "w-full max-w-[24px] rounded-t-lg",
                    d.avgSpend === 0
                      ? "bg-surface-highest"
                      : d.isWeekend
                        ? "bg-warning"
                        : "bg-primary"
                  )}
                />
                <span className="text-[10px] font-medium text-muted">{d.label}</span>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between border-t border-border pt-2.5 text-xs tabular-nums">
          <span className="text-muted">
            {t(lang, "insights.weekdayAvg")}{" "}
            <strong className="text-foreground">
              {formatIDR(health.weekdayProfile.weekdayAvg, { compact: true, masked })}
            </strong>
          </span>
          <span className="text-muted">
            {t(lang, "insights.weekendAvg")}{" "}
            <strong className="text-warning">
              {formatIDR(health.weekdayProfile.weekendAvg, { compact: true, masked })}
            </strong>
          </span>
        </div>
      </Card>
      </div>

      {/* Budget Variance & Sub-Bucket Leaderboard */}
      <div className="order-8">
      <Card className="space-y-4 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            {t(lang, "insights.leaderboard")}
          </h2>
          <span className="text-[11px] text-muted tabular-nums">
            {health.txMetrics.txCount}x
          </span>
        </div>

        <div className="grid grid-cols-3 gap-2 text-xs tabular-nums">
          <div className="rounded-2xl border border-border bg-surface-high p-2.5">
            <p className="text-[11px] text-muted">{t(lang, "insights.avgSpend")}</p>
            <p className="mt-0.5 font-semibold text-foreground">
              {formatIDR(health.txMetrics.avgTicket, { compact: true, masked })}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-surface-high p-2.5">
            <p className="text-[11px] text-muted">{t(lang, "insights.median")}</p>
            <p className="mt-0.5 font-semibold text-foreground">
              {formatIDR(health.txMetrics.medianTicket, { compact: true, masked })}
            </p>
          </div>
          <div className="rounded-2xl border border-border bg-surface-high p-2.5 text-right">
            <p className="text-[11px] text-muted">{t(lang, "insights.frequency")}</p>
            <p className="mt-0.5 font-semibold text-foreground">
              {health.txMetrics.txPerWeek}/wk
            </p>
          </div>
        </div>

        {health.subLeaderboard.length > 0 && (
          <div className="space-y-2 border-t border-border pt-3">
            {health.subLeaderboard.slice(0, 5).map((sub) => {
              const token = BUCKET_COLOR_TOKENS[sub.color];
              return (
                <div
                  key={sub.id}
                  className="flex items-center justify-between text-xs"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Icon name={sub.icon} size={15} className={token.text} />
                    <span className="truncate font-medium text-foreground">
                      {sub.name}
                    </span>
                    <span className="text-[11px] text-muted">({sub.parentName})</span>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <span className="font-semibold text-foreground">
                      {formatIDR(sub.spent, { compact: true, masked })}
                    </span>
                    <span className="ml-2 text-muted">{sub.shareOfTotalPct}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
      </div>

      {/* C1: Burn-Rate Pace per Bucket */}
      <div className="order-10">
      <Card className="space-y-4 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            {t(lang, "insights.burnRatePace")}
          </h2>
          <span className="text-[11px] text-muted">
            vs {Math.round(summary.cycle.progressPct)}% {t(lang, "home.cycleElapsed")}
          </span>
        </div>

        <div className="space-y-3.5">
          {summary.bucketStats.map((stat) => {
            const token = BUCKET_COLOR_TOKENS[stat.bucket.color];
            const ahead = stat.burnRateDelta > 5;
            const paceLabel =
              stat.status === "over"
                ? t(lang, "insights.overBudget")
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
      </div>

      {/* C5: Top Tags */}
      <div className="order-12">
      <Card className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-foreground">
            {t(lang, "insights.topTags")}
          </h2>
          <Icon name="tag" size={16} className="text-muted" />
        </div>
        {topTags.length === 0 ? (
          <p className="py-3 text-center text-xs text-muted">
            {t(lang, "insights.topTagsEmpty")}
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
      </div>
      </div>
      {/* End Right Bento Column */}
      </div>
      {/* End Desktop 2-Column Bento Grid */}

      {/* C6: Monthly Wrapped Summary Sheet */}
      <Sheet
        open={wrappedOpen}
        onOpenChange={setWrappedOpen}
        title={t(lang, "wrapped.title")}
        description={`${t(lang, "wrapped.subtitle")} ${summary.cycle.label}`}
      >
        <div className="space-y-4">
          <Card tone="high" className="space-y-1 p-5 text-center">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted">
              {t(lang, "wrapped.grade")} {health.grade} · {health.score}/100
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
              {t(lang, "wrapped.savingsRate")} {wrapped.savingsRatePct}% · {wrapped.txCount}{" "}
              {t(lang, "wrapped.expensesLogged")}
            </p>
          </Card>

          <div className="grid grid-cols-2 gap-2.5">
            <Card className="p-3.5">
              <p className="text-[11px] text-muted">{t(lang, "wrapped.totalSpent")}</p>
              <p className="mt-1 text-base font-bold text-foreground tabular-nums">
                {formatIDR(wrapped.totalSpent, { compact: true, masked })}
              </p>
            </Card>
            <Card className="p-3.5">
              <p className="text-[11px] text-muted">{t(lang, "wrapped.dailyAvg")}</p>
              <p className="mt-1 text-base font-bold text-foreground tabular-nums">
                {formatIDR(wrapped.avgDailySpend, { compact: true, masked })}
              </p>
            </Card>
            <Card className="p-3.5">
              <p className="text-[11px] text-muted">{t(lang, "wrapped.bestBucket")}</p>
              <p className="mt-1 truncate text-sm font-bold text-primary">
                {wrapped.bestManagedBucket
                  ? `${wrapped.bestManagedBucket.name} (${wrapped.bestManagedBucket.spentPct}%)`
                  : "N/A"}
              </p>
            </Card>
            <Card className="p-3.5">
              <p className="text-[11px] text-muted">{t(lang, "wrapped.noSpendDays")}</p>
              <p className="mt-1 text-base font-bold text-foreground tabular-nums">
                {wrapped.noSpendCount} {t(lang, "wrapped.daysUnit")}
              </p>
            </Card>
          </div>

          {wrapped.biggestExpense && (
            <Card className="flex items-center justify-between p-4">
              <div>
                <p className="text-[11px] text-muted">{t(lang, "wrapped.biggestExpense")}</p>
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
              <span className="text-xs text-muted">{t(lang, "wrapped.topTag")}</span>
              <span className="text-sm font-bold text-primary">
                #{wrapped.topTag}
              </span>
            </Card>
          )}

          <Button variant="tonal" className="w-full" onClick={handleCopySummary}>
            <Icon name={copiedReport ? "check" : "content_copy"} size={16} />
            <span>
              {copiedReport ? t(lang, "insights.copied") : t(lang, "wrapped.copySummary")}
            </span>
          </Button>
        </div>
      </Sheet>
    </div>
  );
}
