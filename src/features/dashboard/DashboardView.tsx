import { useMemo, useState } from "react";
import { TransactionRow } from "@/components/TransactionRow";
import { WalletGroupsGrid } from "@/components/WalletGroupsGrid";
import { AlokasiLogo } from "@/components/ui/AlokasiLogo";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { PageHelpButton } from "@/components/ui/PageHelpButton";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Sheet } from "@/components/ui/Sheet";
import {
  logRecurringRuleNow,
  saveTransaction,
  toggleNoSpendDay,
  togglePrivacyBlur,
} from "@/db/actions";
import { scheduleGistAutoSync } from "@/lib/autoSync";
import type {
  AppSettings,
  Bucket,
  NoSpendDay,
  RecurringRule,
  SubBucket,
  Transaction,
  Wallet,
} from "@/db/types";
import type { CycleSummary } from "@/lib/allocator";
import { getTransactionFees } from "@/lib/allocator";
import {
  computeCycleCashflowComparison,
  computeDisciplineStreaks,
  computeHiddenFeesSummary,
  computeSmartCallouts,
} from "@/lib/analytics";
import { formatIDR } from "@/lib/currency";
import { triggerHaptic } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { BUCKET_COLOR_TOKENS } from "@/lib/tokens";
import { cn, getTodayISO } from "@/lib/utils";
import { inferWalletCategory } from "@/lib/walletGroups";

function getTimeGreeting(lang?: "en" | "id"): string {
  const hr = new Date().getHours();
  if (lang === "id") {
    if (hr < 11) return "Selamat pagi";
    if (hr < 15) return "Selamat siang";
    if (hr < 18) return "Selamat sore";
    return "Selamat malam";
  }
  if (hr < 12) return "Good morning";
  if (hr < 17) return "Good afternoon";
  return "Good evening";
}

interface DashboardViewProps {
  settings: AppSettings;
  summary: CycleSummary;
  buckets: Bucket[];
  subBuckets: SubBucket[];
  wallets: Wallet[];
  cycleTransactions: Transaction[];
  prevCycleTransactions: Transaction[];
  allTransactions: Transaction[];
  noSpendDays: NoSpendDay[];
  dueRecurringRules: RecurringRule[];
  cycleOffset?: number;
  onChangeCycleOffset?: (next: number) => void;
  showCycleRecapBanner?: boolean;
  onOpenCycleRecap?: () => void;
  onOpenCalculator?: () => void;
  onOpenAffordability?: () => void;
  onManageWallets?: () => void;
  onOpenQuickAdd: (opts?: {
    tab?: "expense" | "income" | "transfer";
    bucketId?: string;
    amount?: number;
    note?: string;
    tx?: Transaction;
  }) => void;
  onNavigateTab: (
    tab: "home" | "buckets" | "activity" | "insights" | "plan" | "settings",
    opts?: { planSubTab?: "goals" | "cooldown" | "ious" | "recurring" }
  ) => void;
  onNotify: (msg: string) => void;
  onCelebrate?: () => void;
}

export function DashboardView({
  settings,
  summary,
  buckets,
  subBuckets,
  wallets,
  cycleTransactions,
  prevCycleTransactions,
  allTransactions,
  noSpendDays,
  dueRecurringRules,
  cycleOffset = 0,
  onChangeCycleOffset,
  showCycleRecapBanner,
  onOpenCycleRecap,
  onOpenCalculator,
  onOpenAffordability,
  onManageWallets,
  onOpenQuickAdd,
  onNavigateTab,
  onNotify,
  onCelebrate,
}: DashboardViewProps) {
  const [selectedBucketId, setSelectedBucketId] = useState<string | null>(null);
  const [coveringDeficit, setCoveringDeficit] = useState(false);
  const [alertsExpanded, setAlertsExpanded] = useState(false);
  const masked = settings.privacyBlur;
  const compact = settings.compactNumbers ?? true;
  const lowThresh = settings.lowBalanceThreshold ?? 50_000;
  const includeEwalletAlerts = settings.lowBalanceIncludeEwallet ?? false;
  const lang = settings.language;
  const todayISO = getTodayISO();

  const todaySpent = useMemo(
    () =>
      cycleTransactions
        .filter((tx) => tx.type === "expense" && tx.date === todayISO)
        .reduce((sum, tx) => sum + tx.amount + getTransactionFees(tx), 0),
    [cycleTransactions, todayISO]
  );

  const lowBalanceWallets = useMemo(
    () =>
      lowThresh > 0
        ? summary.walletStats.filter((w) => {
            if (w.balance >= lowThresh) return false;
            const cat = inferWalletCategory(w.wallet);
            if (cat === "ewallet" && !includeEwalletAlerts) return false;
            return true;
          })
        : [],
    [summary.walletStats, lowThresh, includeEwalletAlerts]
  );

  const highUsageBuckets = useMemo(
    () =>
      summary.bucketStats.filter(
        (s) => !s.bucket.isSavingsBucket && s.spentPct >= 85
      ),
    [summary.bucketStats]
  );

  const cashflow = useMemo(
    () => computeCycleCashflowComparison(cycleTransactions, prevCycleTransactions),
    [cycleTransactions, prevCycleTransactions]
  );

  const streaks = useMemo(
    () =>
      computeDisciplineStreaks(
        allTransactions,
        summary,
        noSpendDays,
        new Date()
      ),
    [allTransactions, summary, noSpendDays]
  );

  const bucketMap = useMemo(() => new Map(buckets.map((b) => [b.id, b])), [buckets]);
  const subBucketMap = useMemo(
    () => new Map(subBuckets.map((s) => [s.id, s])),
    [subBuckets]
  );
  const walletMap = useMemo(() => new Map(wallets.map((w) => [w.id, w])), [wallets]);

  const selectedStat = useMemo(
    () => summary.bucketStats.find((s) => s.bucket.id === selectedBucketId) ?? null,
    [summary.bucketStats, selectedBucketId]
  );

  const selectedBucketTransactions = useMemo(() => {
    if (!selectedBucketId) return [];
    return cycleTransactions.filter(
      (tx) =>
        tx.bucketId === selectedBucketId ||
        tx.fromBucketId === selectedBucketId ||
        tx.toBucketId === selectedBucketId ||
        tx.splits?.some((s) => s.bucketId === selectedBucketId)
    );
  }, [cycleTransactions, selectedBucketId]);

  const recentTransactions = cycleTransactions.slice(0, 5);

  const hiddenFees = useMemo(
    () => computeHiddenFeesSummary(cycleTransactions, summary.totalSpent),
    [cycleTransactions, summary.totalSpent]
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

  const surplusBucketsForSelected = useMemo(() => {
    if (!selectedStat || selectedStat.remaining >= 0) return [];
    return summary.bucketStats
      .filter((b) => b.bucket.id !== selectedStat.bucket.id && b.remaining > 0)
      .sort((a, b) => b.remaining - a.remaining)
      .slice(0, 3);
  }, [selectedStat, summary.bucketStats]);

  const handleCoverDeficit = async (fromBucketId: string, fromBucketName: string, amount: number) => {
    if (!selectedStat || amount <= 0 || coveringDeficit) return;
    setCoveringDeficit(true);
    try {
      await saveTransaction({
        cycleKey: summary.cycle.cycleKey,
        date: todayISO,
        type: "bucket_transfer",
        amount,
        fromBucketId,
        toBucketId: selectedStat.bucket.id,
        walletId: wallets[0]?.id ?? "w_bank",
        note: `${t(lang, "buckets.coverNote")} (${fromBucketName} -> ${selectedStat.bucket.name})`,
        tags: [],
      });
      void triggerHaptic("success");
      scheduleGistAutoSync();
      onCelebrate?.();
      onNotify(
        lang === "id"
          ? `Tutup defisit ${formatIDR(amount, { compact: true })} dari ${fromBucketName}`
          : `Covered ${formatIDR(amount, { compact: true })} from ${fromBucketName}`
      );
    } finally {
      setCoveringDeficit(false);
    }
  };

  return (
    <div className="space-y-5 pb-4">
      {/* Top Bar (Mobile) */}
      <header className="flex items-center justify-between pt-1 lg:hidden">
        <div className="flex items-center gap-2.5">
          <AlokasiLogo size={36} />
          <div>
            <h1 className="text-base font-bold tracking-tight text-foreground">Alokasi</h1>
            <p className="text-xs text-muted tabular-nums">
              {getTimeGreeting(lang)} · {summary.cycle.daysRemaining}
              {t(lang, "home.daysLeft")}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <PageHelpButton page="home" />
          <button
            type="button"
            onClick={() => {
              void triggerHaptic("light");
              void togglePrivacyBlur();
            }}
            aria-label={masked ? "Show balances" : "Hide balances"}
            className="inline-flex size-9 items-center justify-center rounded-full border border-foreground/10 bg-surface text-muted transition-colors duration-150 hover:text-foreground cursor-pointer"
          >
            <Icon name={masked ? "visibility_off" : "visibility"} size={19} />
          </button>
          <button
            type="button"
            onClick={() => {
              void triggerHaptic("light");
              onNavigateTab("settings");
            }}
            aria-label="Open settings"
            className="inline-flex size-9 items-center justify-center rounded-full border border-foreground/10 bg-surface text-muted transition-colors duration-150 hover:text-foreground cursor-pointer"
          >
            <Icon name="settings" size={19} />
          </button>
        </div>
      </header>

      {/* Notion-Style Page Title (Desktop) */}
      <header className="hidden lg:flex lg:items-end lg:justify-between lg:border-b lg:border-border/60 lg:pb-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">
            {getTimeGreeting(lang)}
          </h1>
          <p className="mt-0.5 text-xs text-muted tabular-nums">
            {summary.cycle.label} · {summary.cycle.daysRemaining}
            {t(lang, "home.daysLeft")}
          </p>
        </div>
        <PageHelpButton page="home" />
      </header>

      {/* Payday Cycle-Close Recap Prompt */}
      {cycleOffset === 0 && showCycleRecapBanner && onOpenCycleRecap && (
        <Card className="flex items-center justify-between gap-3 border-primary/35 bg-primary/10 p-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex size-9 shrink-0 items-center justify-center rounded-2xl bg-primary/18 text-primary">
              <Icon name="event_available" size={18} />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-primary">
                New Payday Cycle Started
              </p>
              <p className="truncate text-xs text-muted">
                Review last cycle savings &amp; sweep rollover
              </p>
            </div>
          </div>
          <Button variant="primary" size="sm" onClick={onOpenCycleRecap}>
            <span>{t(lang, "tools.cycleRecap")}</span>
          </Button>
        </Card>
      )}

      {/* Due Recurring Bills Banner */}
      {cycleOffset === 0 && dueRecurringRules.length > 0 && (
        <Card className="flex items-center justify-between gap-3 border-warning/30 bg-warning/10 p-3.5">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-warning">
              {dueRecurringRules.length} recurring bill
              {dueRecurringRules.length > 1 ? "s" : ""} due
            </p>
            <p className="truncate text-xs text-foreground tabular-nums">
              {dueRecurringRules[0].name} ·{" "}
              {formatIDR(dueRecurringRules[0].amount, { compact: true, masked })}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              variant="primary"
              size="sm"
              onClick={async () => {
                const first = dueRecurringRules[0];
                await logRecurringRuleNow(
                  first,
                  summary.cycle.cycleKey,
                  getTodayISO()
                );
                void triggerHaptic("success");
                onCelebrate?.();
                onNotify(`Logged ${first.name}`);
              }}
            >
              <span>Log</span>
            </Button>
            <Button
              variant="tonal"
              size="sm"
              onClick={() =>
                onNavigateTab("plan", { planSubTab: "recurring" })
              }
            >
              <span>All</span>
            </Button>
          </div>
        </Card>
      )}

      {/* Main Responsive 2-Column Desktop Canvas (preserves exact mobile order via contents + order) */}
      <div className="flex flex-col gap-5 lg:grid lg:grid-cols-12 lg:items-start lg:gap-6">
        {/* Left Primary Column (Desktop) */}
        <div className="contents lg:col-span-7 lg:flex lg:flex-col lg:gap-5">
          {/* Hero Allowance Card */}
          <div className="order-1">
            <Card className="glass-hero space-y-4 p-5">
        {onChangeCycleOffset && (
          <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-2.5 text-xs">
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

        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-muted">
              {t(settings.language, "home.remaining")}
            </p>
            <p
              className={cn(
                "mt-1 text-3xl font-bold tracking-tight tabular-nums",
                summary.totalRemaining < 0 ? "text-danger" : "text-foreground"
              )}
            >
              {formatIDR(summary.totalRemaining, { masked })}
            </p>
          </div>

          <div className="rounded-2xl border border-primary/25 bg-primary/10 px-3 py-1.5 text-right">
            <p className="text-[11px] font-medium text-primary">
              {t(lang, "home.safePerDay")}
            </p>
            <p className="text-sm font-bold text-primary tabular-nums">
              {formatIDR(summary.safeToSpendPerDay, { compact, masked })}
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-muted tabular-nums">
            <span>
              {t(lang, "home.spent")}{" "}
              {formatIDR(summary.totalSpent, { compact, masked })}{" "}
              {t(lang, "home.of")}{" "}
              {formatIDR(summary.totalAvailable, { compact, masked })}
            </span>
            <span>
              {Math.round(summary.cycle.progressPct)}% {t(lang, "home.cycleElapsed")}
            </span>
          </div>
          <ProgressBar
            valuePct={summary.overallSpentPct}
            barClassName={
              summary.overallSpentPct >= 100
                ? "bg-danger"
                : summary.overallSpentPct > summary.cycle.progressPct + 12
                  ? "bg-warning"
                  : "bg-primary"
            }
          />
        </div>

        <div className="space-y-2 border-t border-border pt-3 text-xs">
          <div className="grid grid-cols-3 gap-2">
            <div>
              <p className="text-muted">{t(settings.language, "home.target")}</p>
              <p className="mt-0.5 font-semibold text-foreground tabular-nums">
                {formatIDR(summary.grossAllowance, { compact, masked })}
              </p>
            </div>
            <div>
              <p className="text-muted">
                {settings.fixedFirstMode
                  ? t(settings.language, "home.fixed")
                  : t(settings.language, "home.extra")}
              </p>
              <p className="mt-0.5 font-semibold text-foreground tabular-nums">
                {settings.fixedFirstMode
                  ? formatIDR(summary.fixedTotal, { compact, masked })
                  : formatIDR(summary.totalExtraIncome, {
                      compact,
                      signed: true,
                      masked,
                    })}
              </p>
            </div>
            <div className="text-right">
              <p className="text-muted">{t(settings.language, "home.spentRate")}</p>
              <p className="mt-0.5 font-semibold text-foreground tabular-nums">
                {summary.overallSpentPct}%
              </p>
            </div>
          </div>

          {summary.receivedTowardTarget > 0 && (
            <div className="flex items-center justify-between rounded-xl border border-primary/20 bg-primary/8 px-2.5 py-1.5 text-[11px] tabular-nums">
              <span className="text-muted">
                {t(lang, "home.receivedTowardTarget")}
              </span>
              <span className="font-semibold text-primary">
                {formatIDR(summary.receivedTowardTarget, { compact: true, masked })} /{" "}
                {formatIDR(summary.grossAllowance, { compact: true, masked })}
              </span>
            </div>
          )}
        </div>
      </Card>
          </div>

      {/* Unified Cashflow & Daily Pulse Summary */}
      <div className="order-2">
      <Card className="overflow-hidden p-0">
        <div className="grid grid-cols-2 divide-x divide-border/60">
          <div className="space-y-0.5 px-3.5 py-3 tabular-nums">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                {t(lang, "cashflow.expenses")}
              </span>
              <Icon name="arrow_upward" size={13} className="text-danger" />
            </div>
            <p className="truncate text-sm font-bold text-foreground">
              {formatIDR(cashflow.currentExpense, { compact, masked })}
            </p>
            <p
              className={cn(
                "truncate text-[10px] font-medium",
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
          </div>

          <div className="space-y-0.5 px-3.5 py-3 tabular-nums">
            <div className="flex items-center justify-between gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                {t(lang, "cashflow.income")}
              </span>
              <Icon name="arrow_downward" size={13} className="text-primary" />
            </div>
            <p className="truncate text-sm font-bold text-primary">
              {formatIDR(cashflow.currentIncome, { compact, masked })}
            </p>
            <p
              className={cn(
                "truncate text-[10px] font-medium",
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
          </div>
        </div>

        {cycleOffset === 0 && (
          <div className="grid grid-cols-3 divide-x divide-border/60 border-t border-border/60 bg-surface-low/60">
            <button
              type="button"
              onClick={() => {
                void triggerHaptic("light");
                onNavigateTab("activity");
              }}
              className="flex flex-col items-start justify-between px-3 py-2.5 text-left transition-colors hover:bg-surface-high/60 cursor-pointer"
            >
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted">
                {t(lang, "home.today")}
              </span>
              <span className="mt-0.5 truncate text-xs font-bold text-foreground tabular-nums">
                {formatIDR(todaySpent, { compact: true, masked })}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                void triggerHaptic("light");
                onNavigateTab("plan");
              }}
              className="flex flex-col items-start justify-between px-3 py-2.5 text-left transition-colors hover:bg-surface-high/60 cursor-pointer"
            >
              <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                <Icon
                  name="local_fire_department"
                  size={12}
                  className={
                    streaks.underBudgetStreak > 0 ? "text-warning" : "text-muted"
                  }
                />
                <span>{t(lang, "home.streak")}</span>
              </span>
              <span className="mt-0.5 text-xs font-bold text-foreground tabular-nums">
                {streaks.underBudgetStreak}
                {t(lang, "home.daysPace")}
              </span>
            </button>

            <button
              type="button"
              onClick={async () => {
                const marked = await toggleNoSpendDay(todayISO);
                if (marked) {
                  void triggerHaptic("success");
                  onCelebrate?.();
                  onNotify("Nice! Marked today as a No-Spend Day");
                } else {
                  void triggerHaptic("light");
                  onNotify("Removed today's No-Spend mark");
                }
              }}
              className={cn(
                "flex flex-col items-start justify-between px-3 py-2.5 text-left transition-colors cursor-pointer",
                streaks.isTodayNoSpend
                  ? "bg-primary/12 text-primary"
                  : "text-foreground hover:bg-surface-high/60"
              )}
            >
              <span className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                <Icon
                  name={streaks.isTodayNoSpend ? "check_circle" : "spa"}
                  size={12}
                  filled={streaks.isTodayNoSpend}
                  className={streaks.isTodayNoSpend ? "text-primary" : "text-muted"}
                />
                <span className={streaks.isTodayNoSpend ? "text-primary" : ""}>
                  {t(lang, "home.noSpend")}
                </span>
              </span>
              <span className="mt-0.5 text-xs font-bold">
                {streaks.isTodayNoSpend ? t(lang, "home.active") : t(lang, "home.markDay")}
              </span>
            </button>
          </div>
        )}
      </Card>
      </div>

      {/* Stacked Allocation Ratio Bar */}
      <div className="order-6">
        <Card tone="low" className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              {t(lang, "home.percentageSplit")}
            </span>
            <button
              type="button"
              onClick={() => onNavigateTab("buckets")}
              className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:opacity-80 cursor-pointer"
            >
              <span>{t(lang, "home.adjust")}</span>
              <Icon name="tune" size={14} />
            </button>
          </div>

          <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-surface-high gap-0.5">
            {summary.bucketStats.map((stat) => {
              const token = BUCKET_COLOR_TOKENS[stat.bucket.color];
              return (
                <div
                  key={stat.bucket.id}
                  style={{ width: `${Math.max(0, stat.bucket.percentage)}%` }}
                  className={cn("h-full first:rounded-l-full last:rounded-r-full", token.bgSolid)}
                />
              );
            })}
          </div>

          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {summary.bucketStats.map((stat) => {
              const token = BUCKET_COLOR_TOKENS[stat.bucket.color];
              return (
                <div key={stat.bucket.id} className="flex items-center gap-1.5 text-xs">
                  <span className={cn("size-2 rounded-full", token.bgSolid)} />
                  <span className="text-muted">{stat.bucket.name}</span>
                  <span className="font-semibold text-foreground tabular-nums">
                    {stat.bucket.percentage}%
                  </span>
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Bucket Cards */}
      <section className="order-7 space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
              {t(lang, "home.buckets")}
            </h2>
            <span className="text-[11px] text-muted">· {t(lang, "home.fillSpent")}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              void triggerHaptic("light");
              onNavigateTab("buckets");
            }}
            className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold text-primary hover:bg-primary/15 cursor-pointer"
          >
            <Icon name="pie_chart" size={12} />
            <span>{t(lang, "home.manageBuckets")}</span>
          </button>
        </div>

        <div className="space-y-2.5 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
          {summary.bucketStats.map((stat) => {
            const token = BUCKET_COLOR_TOKENS[stat.bucket.color];
            const fillHex = token.hex;
            const fillPct = Math.min(100, Math.max(0, stat.spentPct));
            const roundedBucketPct = Math.round(stat.bucket.percentage * 10) / 10;

            return (
              <button
                key={stat.bucket.id}
                type="button"
                onClick={() => setSelectedBucketId(stat.bucket.id)}
                className="relative w-full overflow-hidden rounded-3xl border border-border bg-surface p-4 text-left transition-transform duration-150 active:scale-[0.99] cursor-pointer"
              >
                {/* Dynamic Container-Fill Gradient Progress */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 transition-[width] duration-300 ease-out"
                  style={{
                    width: `${fillPct}%`,
                    background: `linear-gradient(90deg, ${fillHex}2E 0%, ${fillHex}1C 72%, ${fillHex}0D 100%)`,
                    borderRight:
                      fillPct > 0 && fillPct < 100
                        ? `1.5px solid ${fillHex}66`
                        : undefined,
                  }}
                />

                <div className="relative z-10">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <div
                        className={cn(
                          "flex size-10 shrink-0 items-center justify-center rounded-2xl border border-border/50",
                          token.bgSoft
                        )}
                      >
                        <Icon name={stat.bucket.icon} size={20} className={token.text} />
                      </div>
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="truncate text-sm font-semibold text-foreground">
                          {stat.bucket.name}
                        </span>
                        <span className="shrink-0 whitespace-nowrap rounded-full bg-surface-highest/90 px-2 py-0.5 text-[11px] font-semibold text-muted tabular-nums">
                          {roundedBucketPct}%
                        </span>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <p
                        className={cn(
                          "whitespace-nowrap text-sm font-bold tabular-nums",
                          stat.remaining < 0 ? "text-danger" : "text-foreground"
                        )}
                      >
                        {formatIDR(stat.remaining, { masked })}
                      </p>
                      <p className="mt-0.5 whitespace-nowrap text-[11px] text-muted tabular-nums">
                        {formatIDR(stat.safePerDay, { compact, masked })}/d
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 space-y-1 border-t border-foreground/10 pt-2 text-xs tabular-nums">
                    <div className="flex items-center justify-between gap-2">
                      <p className="min-w-0 truncate text-muted">
                        {formatIDR(stat.spent, { compact, masked })}{" "}
                        {t(lang, "home.of")}{" "}
                        {formatIDR(stat.available, { compact, masked })}
                        {stat.transfersNet !== 0 && (
                          <span
                            className={cn(
                              "font-medium",
                              stat.transfersNet > 0 ? "text-primary" : "text-warning"
                            )}
                          >
                            {" "}
                            · Moved{" "}
                            {formatIDR(stat.transfersNet, {
                              compact,
                              signed: true,
                              masked,
                            })}
                          </span>
                        )}
                      </p>
                      <span
                        className={cn(
                          "shrink-0 whitespace-nowrap font-semibold",
                          stat.status === "over"
                            ? "text-danger"
                            : stat.status === "warn90" || stat.status === "warn75"
                              ? "text-warning"
                              : "text-muted"
                        )}
                      >
                        {stat.status === "over"
                          ? `${Math.round(stat.spentPct)}% · ${t(lang, "home.over")}`
                          : `${Math.round(stat.spentPct)}% ${t(lang, "home.used")}`}
                      </span>
                    </div>

                    {stat.dailyLimit !== null && (
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-muted">{t(lang, "home.dailyCap")}</span>
                        <span
                          className={cn(
                            "whitespace-nowrap font-semibold",
                            stat.isOverDailyLimit
                              ? "text-danger"
                              : (stat.todayLimitPct ?? 0) >= 80
                                ? "text-warning"
                                : "text-primary"
                          )}
                        >
                          {t(lang, "home.today")}{" "}
                          {formatIDR(stat.todaySpent, { compact: true, masked })} /{" "}
                          {formatIDR(stat.dailyLimit, { compact: true, masked })}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>
      </div>
      {/* End Left Primary Column */}

      {/* Right Secondary Column (Desktop) */}
      <div className="contents lg:col-span-5 lg:flex lg:flex-col lg:gap-5">
        {/* Quick Tools: Money Calculator & Can I Afford It? */}
        {(onOpenCalculator || onOpenAffordability) && (
          <div className="order-3 grid grid-cols-2 gap-2">
            {onOpenCalculator && (
              <button
                type="button"
                onClick={() => {
                  void triggerHaptic("light");
                  onOpenCalculator();
                }}
                className="flex items-center gap-2.5 rounded-2xl border border-border bg-surface px-3.5 py-2.5 text-left transition-transform duration-150 active:scale-[0.98] cursor-pointer"
              >
                <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary">
                  <Icon name="calculate" size={17} />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-foreground">
                    {t(lang, "tools.calculator")}
                  </p>
                  <p className="truncate text-[10px] text-muted">Tax, split &amp; %</p>
                </div>
              </button>
            )}
            {onOpenAffordability && (
              <button
                type="button"
                onClick={() => {
                  void triggerHaptic("light");
                  onOpenAffordability();
                }}
                className="flex items-center gap-2.5 rounded-2xl border border-border bg-surface px-3.5 py-2.5 text-left transition-transform duration-150 active:scale-[0.98] cursor-pointer"
              >
                <div className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-warning/12 text-warning">
                  <Icon name="shopping_bag" size={17} />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-xs font-semibold text-foreground">
                    {t(lang, "tools.affordCheck")}
                  </p>
                  <p className="truncate text-[10px] text-muted">Safe/day preview</p>
                </div>
              </button>
            )}
          </div>
        )}

        {/* 4 Payment Method Account Groups */}
        <div className="order-4">
          <WalletGroupsGrid
            walletStats={summary.walletStats}
            lowBalanceThreshold={lowThresh}
            includeEwalletInLowAlerts={includeEwalletAlerts}
            compact={compact}
            masked={masked}
            language={lang}
            onManageWallets={onManageWallets}
            onNotify={onNotify}
          />
        </div>

        {/* Compact Collapsible Alerts & Warnings Bar */}
        {cycleOffset === 0 && (lowBalanceWallets.length > 0 || highUsageBuckets.length > 0) && (() => {
          const totalAlerts = lowBalanceWallets.length + highUsageBuckets.length;
          const topSummary =
            highUsageBuckets.length > 0
              ? `${highUsageBuckets[0].bucket.name} (${Math.round(highUsageBuckets[0].spentPct)}%)`
              : `${lowBalanceWallets[0].wallet.name} (${formatIDR(lowBalanceWallets[0].balance, {
                  compact: true,
                  masked,
                })})`;

          return (
            <div className="order-5">
              <Card className="overflow-hidden border-warning/35 bg-warning/8 p-0 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    void triggerHaptic("light");
                    setAlertsExpanded((v) => !v);
                  }}
                  className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-left cursor-pointer"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <Icon
                      name="notifications_active"
                      size={15}
                      className="shrink-0 text-warning"
                    />
                    <span className="truncate font-semibold text-foreground">
                      {topSummary}
                    </span>
                    {totalAlerts > 1 && (
                      <span className="shrink-0 rounded-full bg-warning/20 px-1.5 py-0.5 text-[10px] font-bold text-warning tabular-nums">
                        +{totalAlerts - 1}
                      </span>
                    )}
                  </div>
                  <Icon
                    name={alertsExpanded ? "expand_less" : "expand_more"}
                    size={18}
                    className="shrink-0 text-muted"
                  />
                </button>

                {alertsExpanded && (
                  <div className="space-y-1.5 border-t border-warning/20 px-3.5 py-2.5 text-foreground">
                    {highUsageBuckets.map((stat) => (
                      <button
                        key={stat.bucket.id}
                        type="button"
                        onClick={() => setSelectedBucketId(stat.bucket.id)}
                        className="flex w-full items-center justify-between gap-2 text-left tabular-nums hover:opacity-80 cursor-pointer"
                      >
                        <span className="truncate">
                          {stat.bucket.name} {t(lang, "alerts.bucketNearCap")}
                        </span>
                        <span
                          className={cn(
                            "shrink-0 font-semibold",
                            stat.spentPct >= 100 ? "text-danger" : "text-warning"
                          )}
                        >
                          {Math.round(stat.spentPct)}%
                        </span>
                      </button>
                    ))}
                    {lowBalanceWallets.map(({ wallet, balance }) => (
                      <p
                        key={wallet.id}
                        className="flex items-center justify-between gap-2 tabular-nums"
                      >
                        <span className="truncate">
                          {wallet.name} {t(lang, "alerts.below")}{" "}
                          {formatIDR(lowThresh, { compact: true, masked })}
                        </span>
                        <span className="shrink-0 font-semibold text-warning">
                          {formatIDR(balance, { compact, masked })}
                        </span>
                      </p>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          );
        })()}

      {/* Smart Spend Callout Highlight */}
      {smartCallouts.length > 0 && (
        <button
          type="button"
          onClick={() => {
            void triggerHaptic("light");
            const first = smartCallouts[0];
            if (first.bucketId && first.tone === "danger") {
              setSelectedBucketId(first.bucketId);
            } else {
              onNavigateTab("insights");
            }
          }}
          className={cn(
            "order-8 flex w-full items-center justify-between gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left transition-colors cursor-pointer",
            smartCallouts[0].tone === "danger"
              ? "border-danger/30 bg-danger/10"
              : smartCallouts[0].tone === "warning"
                ? "border-warning/30 bg-warning/10"
                : smartCallouts[0].tone === "positive"
                  ? "border-primary/30 bg-primary/10"
                  : "border-info/30 bg-info/10"
          )}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <Icon
              name={smartCallouts[0].icon}
              size={18}
              className={cn(
                "shrink-0",
                smartCallouts[0].tone === "danger"
                  ? "text-danger"
                  : smartCallouts[0].tone === "warning"
                    ? "text-warning"
                    : smartCallouts[0].tone === "positive"
                      ? "text-primary"
                      : "text-info"
              )}
            />
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-foreground">
                {smartCallouts[0].title}
              </p>
              <p className="truncate text-[11px] text-muted">
                {smartCallouts[0].detail}
              </p>
            </div>
          </div>
          <Icon name="chevron_right" size={18} className="shrink-0 text-muted" />
        </button>
      )}

      {/* Recent Activity */}
      <section className="order-9 space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            {t(lang, "home.recentActivity")}
          </h2>
          <button
            type="button"
            onClick={() => onNavigateTab("activity")}
            className="text-xs font-medium text-primary hover:opacity-80 cursor-pointer"
          >
            {t(lang, "home.viewAll")}
          </button>
        </div>

        <Card className="p-1.5">
          {recentTransactions.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 px-6 py-8 text-center">
              <Icon name="receipt_long" size={28} className="text-muted" />
              <p className="text-sm font-medium text-foreground">
                {t(lang, "home.noTransactions")}
              </p>
              <p className="max-w-xs text-xs text-muted">
                {t(lang, "home.logExpense")}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-border/50">
              {recentTransactions.map((tx) => (
                <TransactionRow
                  key={tx.id}
                  tx={tx}
                  bucketMap={bucketMap}
                  subBucketMap={subBucketMap}
                  walletMap={walletMap}
                  masked={masked}
                  onSelect={(item) => onOpenQuickAdd({ tx: item })}
                />
              ))}
            </div>
          )}
        </Card>
      </section>
      </div>
      {/* End Right Secondary Column */}
      </div>
      {/* End Main Responsive 2-Column Desktop Canvas */}

      {/* Bucket Detail Sheet */}
      <Sheet
        open={Boolean(selectedStat)}
        onOpenChange={(open) => {
          if (!open) setSelectedBucketId(null);
        }}
        title={selectedStat?.bucket.name ?? "Bucket"}
        description={
          selectedStat
            ? `${selectedStat.bucket.percentage}% allocation · ${selectedStat.spentPct}% used`
            : undefined
        }
      >
        {selectedStat && (
          <div className="space-y-5">
            <Card tone="high" className="grid grid-cols-2 gap-3 p-4">
              <div>
                <p className="text-xs text-muted">Remaining</p>
                <p
                  className={cn(
                    "mt-0.5 text-xl font-bold tabular-nums",
                    selectedStat.remaining < 0 ? "text-danger" : "text-foreground"
                  )}
                >
                  {formatIDR(selectedStat.remaining, { masked })}
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-muted">Safe per day</p>
                <p className="mt-0.5 text-xl font-bold text-primary tabular-nums">
                  {formatIDR(selectedStat.safePerDay, { masked })}
                </p>
              </div>
              <div className="col-span-2 flex items-center justify-between border-t border-border pt-2.5 text-xs text-muted tabular-nums">
                <span>Base: {formatIDR(selectedStat.allocated, { compact: true, masked })}</span>
                <span>Carry: {formatIDR(selectedStat.carryOver, { compact: true, masked })}</span>
                <span>
                  Moves: {formatIDR(selectedStat.transfersNet, { compact: true, signed: true, masked })}
                </span>
              </div>
            </Card>

            {/* 1-Tap Cover Deficit Rebalance */}
            {selectedStat.remaining < 0 && surplusBucketsForSelected.length > 0 && (
              <div className="space-y-2.5 rounded-2xl border border-danger/30 bg-danger/8 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-danger">
                    <Icon name="balance" size={16} />
                    <span>{t(lang, "buckets.coverDeficitTitle")}</span>
                  </div>
                  <span className="text-xs font-bold text-danger tabular-nums">
                    {formatIDR(Math.abs(selectedStat.remaining), { compact: true, masked })}
                  </span>
                </div>
                <p className="text-[11px] text-muted">
                  {t(lang, "buckets.coverDeficitDesc")}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {surplusBucketsForSelected.map((src) => {
                    const coverAmt = Math.min(
                      Math.abs(selectedStat.remaining),
                      src.remaining
                    );
                    return (
                      <button
                        key={src.bucket.id}
                        type="button"
                        disabled={coveringDeficit}
                        onClick={() =>
                          handleCoverDeficit(src.bucket.id, src.bucket.name, coverAmt)
                        }
                        className="inline-flex items-center gap-1.5 rounded-full border border-primary/35 bg-surface px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:border-primary hover:bg-primary/10 disabled:opacity-50 cursor-pointer tabular-nums"
                      >
                        <Icon name={src.bucket.icon} size={14} className="text-primary" />
                        <span>
                          {src.bucket.name} ({formatIDR(coverAmt, { compact: true, masked })})
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <Button
                variant="primary"
                onClick={() => {
                  const id = selectedStat.bucket.id;
                  setSelectedBucketId(null);
                  onOpenQuickAdd({ tab: "expense", bucketId: id });
                }}
              >
                <Icon name="add" size={18} />
                <span>{t(lang, "buckets.logExpenseBtn")}</span>
              </Button>
              <Button
                variant="tonal"
                onClick={() => {
                  const id = selectedStat.bucket.id;
                  setSelectedBucketId(null);
                  onOpenQuickAdd({ tab: "transfer", bucketId: id });
                }}
              >
                <Icon name="swap_horiz" size={18} />
                <span>{t(lang, "buckets.transferFundsBtn")}</span>
              </Button>
            </div>

            {selectedStat.subBuckets.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Sub-Buckets
                </h3>
                <div className="space-y-2">
                  {selectedStat.subBuckets.map((sub) => (
                    <div
                      key={sub.subBucket.id}
                      className="rounded-2xl border border-border bg-surface p-3"
                    >
                      <div className="flex items-center justify-between text-sm">
                        <div className="flex items-center gap-2">
                          <Icon name={sub.subBucket.icon} size={18} className="text-muted" />
                          <span className="font-medium text-foreground">
                            {sub.subBucket.name}
                          </span>
                          <span className="text-xs text-muted tabular-nums">
                            ({sub.subBucket.percentage}%)
                          </span>
                        </div>
                        <span className="font-semibold text-foreground tabular-nums">
                          {formatIDR(sub.remaining, { masked })}
                        </span>
                      </div>
                      <div className="mt-2">
                        <ProgressBar
                          valuePct={sub.spentPct}
                          heightClass="h-1.5"
                          barClassName={
                            sub.remaining < 0 ? "bg-danger" : "bg-primary"
                          }
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">
                Transactions in Bucket
              </h3>
              {selectedBucketTransactions.length === 0 ? (
                <p className="rounded-2xl border border-border bg-surface py-6 text-center text-xs text-muted">
                  No transactions recorded in this bucket yet.
                </p>
              ) : (
                <Card className="divide-y divide-border/50 p-1">
                  {selectedBucketTransactions.map((tx) => (
                    <TransactionRow
                      key={tx.id}
                      tx={tx}
                      bucketMap={bucketMap}
                      subBucketMap={subBucketMap}
                      walletMap={walletMap}
                      masked={masked}
                      onSelect={(item) => {
                        setSelectedBucketId(null);
                        onOpenQuickAdd({ tx: item });
                      }}
                    />
                  ))}
                </Card>
              )}
            </div>
          </div>
        )}
      </Sheet>
    </div>
  );
}
