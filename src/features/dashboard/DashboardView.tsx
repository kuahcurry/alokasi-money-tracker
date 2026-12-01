import { useEffect, useMemo, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { TransactionRow } from "@/components/TransactionRow";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Sheet } from "@/components/ui/Sheet";
import { logRecurringRuleNow, togglePrivacyBlur } from "@/db/actions";
import type {
  AppSettings,
  Bucket,
  RecurringRule,
  SubBucket,
  Transaction,
  Wallet,
} from "@/db/types";
import type { BucketStat, CycleSummary } from "@/lib/allocator";
import { formatIDR } from "@/lib/currency";
import { BUCKET_COLOR_TOKENS } from "@/lib/tokens";
import { checkForApkUpdate, type ApkUpdateInfo } from "@/lib/updater";
import { cn, getTodayISO } from "@/lib/utils";
import { APP_VERSION, DEFAULT_UPDATE_REPO } from "@/lib/version";

interface DashboardViewProps {
  settings: AppSettings;
  summary: CycleSummary;
  buckets: Bucket[];
  subBuckets: SubBucket[];
  wallets: Wallet[];
  cycleTransactions: Transaction[];
  dueRecurringRules: RecurringRule[];
  onOpenQuickAdd: (opts?: {
    tab?: "expense" | "income" | "transfer";
    bucketId?: string;
    tx?: Transaction;
  }) => void;
  onNavigateTab: (
    tab: "home" | "buckets" | "activity" | "insights" | "plan" | "settings",
    opts?: { planSubTab?: "goals" | "cooldown" | "ious" | "recurring" }
  ) => void;
  onNotify: (msg: string) => void;
}

const STATUS_BADGE: Record<
  BucketStat["status"],
  { label: string; className: string; barClass: string } | null
> = {
  ok: null,
  warn75: {
    label: "75% used",
    className: "bg-warning/15 text-warning border-warning/30",
    barClass: "bg-warning",
  },
  warn90: {
    label: "90% cap",
    className: "bg-warning/20 text-warning border-warning/40",
    barClass: "bg-warning",
  },
  over: {
    label: "Over limit",
    className: "bg-danger/15 text-danger border-danger/30",
    barClass: "bg-danger",
  },
};

export function DashboardView({
  settings,
  summary,
  buckets,
  subBuckets,
  wallets,
  cycleTransactions,
  dueRecurringRules,
  onOpenQuickAdd,
  onNavigateTab,
  onNotify,
}: DashboardViewProps) {
  const [selectedBucketId, setSelectedBucketId] = useState<string | null>(null);
  const [apkUpdate, setApkUpdate] = useState<ApkUpdateInfo | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const masked = settings.privacyBlur;

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let active = true;
    checkForApkUpdate(DEFAULT_UPDATE_REPO, APP_VERSION)
      .then((info) => {
        if (active && info.hasUpdate && info.apkUrl) {
          setApkUpdate(info);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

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

  return (
    <div className="space-y-5 pb-4">
      {/* Top Bar */}
      <header className="flex items-center justify-between pt-1">
        <div className="flex items-center gap-2.5">
          <div className="flex size-9 items-center justify-center rounded-2xl bg-primary/15 text-primary">
            <Icon name="pie_chart" size={20} filled />
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-foreground">Alokasi</h1>
            <p className="text-xs text-muted tabular-nums">
              {summary.cycle.label} · {summary.cycle.daysRemaining}d left
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => togglePrivacyBlur()}
            aria-label={masked ? "Show balances" : "Hide balances"}
            className="inline-flex size-10 items-center justify-center rounded-full border border-border bg-surface text-muted transition-colors duration-150 hover:text-foreground cursor-pointer"
          >
            <Icon name={masked ? "visibility_off" : "visibility"} size={20} />
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab("settings")}
            aria-label="Open settings"
            className="inline-flex size-10 items-center justify-center rounded-full border border-border bg-surface text-muted transition-colors duration-150 hover:text-foreground cursor-pointer"
          >
            <Icon name="settings" size={20} />
          </button>
        </div>
      </header>

      {/* APK Update Banner (Native Android only) */}
      {apkUpdate?.hasUpdate && apkUpdate.apkUrl && !updateDismissed && (
        <Card className="flex items-center justify-between gap-3 border-primary/35 bg-primary/10 p-3.5">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-primary">
              Update Available · v{apkUpdate.latestVersion}
            </p>
            <p className="truncate text-xs text-muted">
              Installed: v{apkUpdate.currentVersion}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <a
              href={apkUpdate.apkUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-9 items-center justify-center rounded-full bg-primary px-3.5 text-xs font-semibold text-on-primary"
            >
              Download APK
            </a>
            <button
              type="button"
              aria-label="Dismiss update"
              onClick={() => setUpdateDismissed(true)}
              className="inline-flex size-8 items-center justify-center rounded-full text-muted hover:text-foreground cursor-pointer"
            >
              <Icon name="close" size={16} />
            </button>
          </div>
        </Card>
      )}

      {/* Due Recurring Bills Banner */}
      {dueRecurringRules.length > 0 && (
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

      {/* Hero Allowance Card */}
      <Card className="space-y-4 p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-muted">
              Remaining Allowance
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
            <p className="text-[11px] font-medium text-primary">Safe / day</p>
            <p className="text-sm font-bold text-primary tabular-nums">
              {formatIDR(summary.safeToSpendPerDay, { compact: true, masked })}
            </p>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-muted tabular-nums">
            <span>
              Spent {formatIDR(summary.totalSpent, { compact: true, masked })} of{" "}
              {formatIDR(summary.totalAvailable, { compact: true, masked })}
            </span>
            <span>
              Cycle {Math.round(summary.cycle.progressPct)}% elapsed
            </span>
          </div>
          <ProgressBar
            valuePct={summary.overallSpentPct}
            pacePct={summary.cycle.progressPct}
            barClassName={
              summary.overallSpentPct >= 100
                ? "bg-danger"
                : summary.overallSpentPct > summary.cycle.progressPct + 12
                  ? "bg-warning"
                  : "bg-primary"
            }
          />
        </div>

        <div className="grid grid-cols-3 gap-2 border-t border-border pt-3 text-xs">
          <div>
            <p className="text-muted">Monthly Base</p>
            <p className="mt-0.5 font-semibold text-foreground tabular-nums">
              {formatIDR(summary.grossAllowance, { compact: true, masked })}
            </p>
          </div>
          <div>
            <p className="text-muted">
              {settings.fixedFirstMode ? "Fixed Costs" : "Extra Income"}
            </p>
            <p className="mt-0.5 font-semibold text-foreground tabular-nums">
              {settings.fixedFirstMode
                ? formatIDR(summary.fixedTotal, { compact: true, masked })
                : formatIDR(summary.totalExtraIncome, {
                    compact: true,
                    signed: true,
                    masked,
                  })}
            </p>
          </div>
          <div className="text-right">
            <p className="text-muted">Spent Rate</p>
            <p className="mt-0.5 font-semibold text-foreground tabular-nums">
              {summary.overallSpentPct}%
            </p>
          </div>
        </div>
      </Card>

      {/* Stacked Allocation Ratio Bar */}
      <Card tone="low" className="space-y-3 p-4">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted">
            Percentage Split
          </span>
          <button
            type="button"
            onClick={() => onNavigateTab("buckets")}
            className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:opacity-80 cursor-pointer"
          >
            <span>Adjust</span>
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

      {/* Bucket Cards */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Buckets
          </h2>
          <span className="text-[11px] text-muted">Marker = cycle pace</span>
        </div>

        <div className="space-y-2.5">
          {summary.bucketStats.map((stat) => {
            const token = BUCKET_COLOR_TOKENS[stat.bucket.color];
            const badge = STATUS_BADGE[stat.status];
            const barClass = badge ? badge.barClass : token.bgSolid;

            return (
              <button
                key={stat.bucket.id}
                type="button"
                onClick={() => setSelectedBucketId(stat.bucket.id)}
                className="w-full rounded-3xl border border-border bg-surface p-4 text-left transition-colors duration-150 hover:bg-surface-high active:scale-[0.99] cursor-pointer"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div
                      className={cn(
                        "flex size-10 shrink-0 items-center justify-center rounded-2xl",
                        token.bgSoft
                      )}
                    >
                      <Icon name={stat.bucket.icon} size={20} className={token.text} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate text-sm font-semibold text-foreground">
                          {stat.bucket.name}
                        </span>
                        <span className="rounded-full bg-surface-highest px-2 py-0.5 text-[11px] font-semibold text-muted tabular-nums">
                          {stat.bucket.percentage}%
                        </span>
                        {badge && (
                          <span
                            className={cn(
                              "rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                              badge.className
                            )}
                          >
                            {badge.label}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-muted tabular-nums">
                        {formatIDR(stat.spent, { compact: true, masked })} spent of{" "}
                        {formatIDR(stat.available, { compact: true, masked })}
                      </p>
                    </div>
                  </div>

                  <div className="shrink-0 text-right">
                    <p
                      className={cn(
                        "text-sm font-bold tabular-nums",
                        stat.remaining < 0 ? "text-danger" : "text-foreground"
                      )}
                    >
                      {formatIDR(stat.remaining, { masked })}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted tabular-nums">
                      {formatIDR(stat.safePerDay, { compact: true, masked })}/d
                    </p>
                  </div>
                </div>

                <div className="mt-3">
                  <ProgressBar
                    valuePct={stat.spentPct}
                    pacePct={summary.cycle.progressPct}
                    barClassName={barClass}
                    heightClass="h-1.5"
                  />
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Recent Activity */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
            Recent Activity
          </h2>
          <button
            type="button"
            onClick={() => onNavigateTab("activity")}
            className="text-xs font-medium text-primary hover:opacity-80 cursor-pointer"
          >
            View all
          </button>
        </div>

        <Card className="p-1.5">
          {recentTransactions.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
              <Icon name="receipt_long" size={28} className="text-muted" />
              <p className="text-sm font-medium text-foreground">No transactions yet</p>
              <p className="max-w-xs text-xs text-muted">
                Tap the + button below to log your first expense in under 3 seconds.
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
                <span>Log Expense</span>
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
                <span>Transfer Funds</span>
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
