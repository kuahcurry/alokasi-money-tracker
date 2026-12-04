import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { SlidingSegmentedControl } from "@/components/ui/SlidingSegmentedControl";
import { addWishlistItem, upsertSavingsGoal } from "@/db/actions";
import type { AppSettings, Transaction } from "@/db/types";
import { evaluateAffordability, evaluateSavingsStudy } from "@/lib/affordability";
import type { CycleSummary } from "@/lib/allocator";
import { computeMonthlyTrends } from "@/lib/analytics";
import { formatIDR, parseIDRInput } from "@/lib/currency";
import { triggerHaptic } from "@/lib/haptics";
import { t, type AppLanguage } from "@/lib/i18n";
import { BUCKET_COLOR_TOKENS } from "@/lib/tokens";
import { cn } from "@/lib/utils";

interface AffordabilitySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  summary: CycleSummary;
  settings?: AppSettings;
  allTransactions?: Transaction[];
  savingsGoalsCount?: number;
  masked: boolean;
  language?: AppLanguage;
  onNotify: (msg: string) => void;
  onBuyNow: (opts: { bucketId: string; amount: number; note?: string }) => void;
}

const COOLDOWN_HOURS = [
  { hours: 24, label: "24h" },
  { hours: 48, label: "48h" },
  { hours: 72, label: "3d" },
  { hours: 168, label: "7d" },
];

const MONTH_PRESETS = [3, 6, 9, 12, 18, 24] as const;
const SHIFT_PRESETS = [0, 5, 10, 15] as const;

export function AffordabilitySheet({
  open,
  onOpenChange,
  summary,
  settings,
  allTransactions = [],
  savingsGoalsCount = 0,
  masked,
  language,
  onNotify,
  onBuyNow,
}: AffordabilitySheetProps) {
  const defaultBucketId =
    summary.bucketStats.find((s) => !s.bucket.isSavingsBucket)?.bucket.id ??
    summary.bucketStats[0]?.bucket.id ??
    "";

  const [mode, setMode] = useState<"buy_now" | "save_plan">("buy_now");
  const [itemName, setItemName] = useState("");
  const [itemDescription, setItemDescription] = useState("");
  const [priceRaw, setPriceRaw] = useState("");
  const [bucketId, setBucketId] = useState(defaultBucketId);
  const [cooldownHours, setCooldownHours] = useState(48);

  // Save For It state
  const [alreadySavedRaw, setAlreadySavedRaw] = useState("");
  const [targetMonths, setTargetMonths] = useState(6);
  const [shiftPct, setShiftPct] = useState(0);

  const selectedStat = useMemo(
    () =>
      summary.bucketStats.find((s) => s.bucket.id === bucketId) ??
      summary.bucketStats[0] ??
      null,
    [summary.bucketStats, bucketId]
  );

  const price = parseIDRInput(priceRaw);
  const alreadySaved = parseIDRInput(alreadySavedRaw);

  const historicalAvgMonthlySaved = useMemo(() => {
    if (!settings || allTransactions.length === 0) return 0;
    const trends = computeMonthlyTrends(allTransactions, settings, new Date(), 6);
    const activeMonths = trends.filter((pt) => pt.spent > 0 || pt.extraIncome > 0);
    if (activeMonths.length === 0) return 0;
    const avg =
      activeMonths.reduce((sum, pt) => sum + Math.max(0, pt.netSaved), 0) /
      activeMonths.length;
    return Math.round(avg);
  }, [allTransactions, settings]);

  const impact = useMemo(() => {
    if (!selectedStat || price <= 0) return null;
    return evaluateAffordability({
      price,
      bucketStat: selectedStat,
      daysRemaining: summary.cycle.daysRemaining,
    });
  }, [price, selectedStat, summary.cycle.daysRemaining]);

  const savingsStudy = useMemo(() => {
    if (price <= 0) return null;
    return evaluateSavingsStudy({
      price,
      alreadySaved,
      targetMonths,
      summary,
      historicalAvgMonthlySaved,
      shiftPct,
    });
  }, [price, alreadySaved, targetMonths, summary, historicalAvgMonthlySaved, shiftPct]);

  if (!open) return null;

  const verdictLabel =
    impact?.verdict === "over"
      ? t(language, "afford.over")
      : impact?.verdict === "tight"
        ? t(language, "afford.tight")
        : t(language, "afford.comfortable");

  const studyVerdictLabel =
    savingsStudy?.verdict === "realistic"
      ? t(language, "afford.realistic")
      : savingsStudy?.verdict === "needs_trim"
        ? t(language, "afford.needsTrim")
        : t(language, "afford.stretch");

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t(language, "afford.title")}
      description={t(language, "afford.subtitle")}
    >
      <div className="space-y-4">
        <SlidingSegmentedControl
          value={mode}
          onChange={setMode}
          options={[
            { id: "buy_now", label: t(language, "afford.modeBuyNow") },
            { id: "save_plan", label: t(language, "afford.modeSavePlan") },
          ]}
        />

        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder={t(language, "afford.itemPlaceholder")}
              className="rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-xs text-foreground outline-none focus:border-primary"
            />
            <input
              type="text"
              inputMode="numeric"
              value={priceRaw}
              onChange={(e) => setPriceRaw(e.target.value)}
              placeholder={t(language, "afford.pricePlaceholder")}
              className="rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm font-semibold text-foreground tabular-nums outline-none focus:border-primary"
            />
          </div>

          {mode === "save_plan" && (
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={itemDescription}
                onChange={(e) => setItemDescription(e.target.value)}
                placeholder={t(language, "afford.descPlaceholder")}
                className="rounded-2xl border border-border bg-surface-high px-3.5 py-2 text-xs text-foreground outline-none focus:border-primary"
              />
              <input
                type="text"
                inputMode="numeric"
                value={alreadySavedRaw}
                onChange={(e) => setAlreadySavedRaw(e.target.value)}
                placeholder={t(language, "afford.alreadySavedPlaceholder")}
                className="rounded-2xl border border-border bg-surface-high px-3.5 py-2 text-xs font-semibold text-foreground tabular-nums outline-none focus:border-primary"
              />
            </div>
          )}
        </div>

        {mode === "buy_now" ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              {summary.bucketStats.map((stat) => {
                const token = BUCKET_COLOR_TOKENS[stat.bucket.color];
                const selected = stat.bucket.id === (selectedStat?.bucket.id ?? "");
                return (
                  <button
                    key={stat.bucket.id}
                    type="button"
                    onClick={() => setBucketId(stat.bucket.id)}
                    className={cn(
                      "rounded-2xl border p-2.5 text-left transition-colors cursor-pointer",
                      selected
                        ? cn(token.border, token.bgSoft)
                        : "border-border bg-surface-high"
                    )}
                  >
                    <div className="flex items-center gap-1.5">
                      <Icon
                        name={stat.bucket.icon}
                        size={15}
                        className={selected ? token.text : "text-muted"}
                      />
                      <span className="truncate text-xs font-semibold text-foreground">
                        {stat.bucket.name}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-muted tabular-nums">
                      {formatIDR(stat.remaining, { compact: true, masked })} left
                    </p>
                  </button>
                );
              })}
            </div>

            {impact && selectedStat ? (
              <div className="space-y-2.5 rounded-2xl border border-border bg-surface-high p-3.5 text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">
                    {selectedStat.bucket.name} impact ({impact.pctOfRemaining}% of remaining)
                  </span>
                  <span
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                      impact.verdict === "over"
                        ? "border-danger/35 bg-danger/15 text-danger"
                        : impact.verdict === "tight"
                          ? "border-warning/35 bg-warning/15 text-warning"
                          : "border-primary/35 bg-primary/15 text-primary"
                    )}
                  >
                    {verdictLabel}
                  </span>
                </div>

                <div className="flex items-center justify-between text-muted">
                  <span>Remaining</span>
                  <span>
                    {formatIDR(impact.remainingBefore, { compact: true, masked })} -&gt;{" "}
                    <strong
                      className={
                        impact.remainingAfter < 0 ? "text-danger" : "text-foreground"
                      }
                    >
                      {formatIDR(impact.remainingAfter, { compact: true, masked })}
                    </strong>
                  </span>
                </div>

                <div className="flex items-center justify-between text-muted">
                  <span>Safe / day pace</span>
                  <span>
                    {formatIDR(impact.safePerDayBefore, { compact: true, masked })} -&gt;{" "}
                    <strong className="text-foreground">
                      {formatIDR(impact.safePerDayAfter, { compact: true, masked })}
                    </strong>
                  </span>
                </div>

                {impact.exceedsDailyLimit && selectedStat.dailyLimit && (
                  <p className="rounded-xl border border-danger/30 bg-danger/10 px-2.5 py-1.5 text-[11px] font-medium text-danger">
                    Exceeds today&apos;s {formatIDR(selectedStat.dailyLimit, { compact: true })}{" "}
                    daily cap ({formatIDR(impact.projectedTodaySpend, { compact: true })}).
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-xs text-muted">
                Enter a price above to preview safe/day and bucket headroom.
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs text-muted">Cooldown timer:</span>
              <div className="flex gap-1.5">
                {COOLDOWN_HOURS.map((c) => (
                  <button
                    key={c.hours}
                    type="button"
                    onClick={() => setCooldownHours(c.hours)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-[11px] font-semibold cursor-pointer",
                      cooldownHours === c.hours
                        ? "border-primary bg-primary/15 text-primary"
                        : "border-border bg-surface-high text-muted"
                    )}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="tonal"
                disabled={price <= 0 || !selectedStat}
                onClick={async () => {
                  if (!selectedStat || price <= 0) return;
                  await addWishlistItem({
                    name: itemName.trim() || `${selectedStat.bucket.name} item`,
                    amount: price,
                    bucketId: selectedStat.bucket.id,
                    cooldownHours,
                    note: itemDescription.trim() || "Added via Afford Check",
                  });
                  void triggerHaptic("success");
                  onOpenChange(false);
                  onNotify(`Parked in Cooldown (${cooldownHours}h)`);
                }}
              >
                <Icon name="hourglass_top" size={16} />
                <span>{t(language, "afford.park")}</span>
              </Button>

              <Button
                variant="primary"
                disabled={price <= 0 || !selectedStat}
                onClick={() => {
                  if (!selectedStat || price <= 0) return;
                  onOpenChange(false);
                  onBuyNow({
                    bucketId: selectedStat.bucket.id,
                    amount: price,
                    note: itemName.trim() || undefined,
                  });
                }}
              >
                <Icon name="check" size={16} />
                <span>{t(language, "afford.buyLog")}</span>
              </Button>
            </div>
          </>
        ) : (
          <>
            {/* Target Months Selector */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-muted">
                  {t(language, "afford.targetMonths")}
                </span>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={60}
                    value={targetMonths}
                    onChange={(e) =>
                      setTargetMonths(
                        Math.max(1, Math.min(60, Number.parseInt(e.target.value, 10) || 1))
                      )
                    }
                    aria-label="Target months"
                    className="w-14 rounded-xl border border-border bg-surface-high px-2 py-1 text-center text-xs font-bold text-foreground tabular-nums outline-none focus:border-primary"
                  />
                  <span className="text-[11px] text-muted">
                    {t(language, "afford.monthsUnit")}
                  </span>
                </div>
              </div>
              <div className="grid grid-cols-6 gap-1.5">
                {MONTH_PRESETS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      void triggerHaptic("light");
                      setTargetMonths(m);
                    }}
                    className={cn(
                      "rounded-xl border py-1.5 text-xs font-semibold tabular-nums cursor-pointer",
                      targetMonths === m
                        ? "border-primary bg-primary/15 text-primary"
                        : "border-border bg-surface-high text-muted hover:text-foreground"
                    )}
                  >
                    {m}m
                  </button>
                ))}
              </div>
            </div>

            {/* Bonus: Bucket Trim Simulator */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-muted">
                  {t(language, "afford.trimSimulator")}
                </span>
                {savingsStudy && savingsStudy.shiftAmountPerMonth > 0 && (
                  <span className="text-[11px] font-semibold text-primary tabular-nums">
                    +{formatIDR(savingsStudy.shiftAmountPerMonth, { compact: true, masked })}/mo
                  </span>
                )}
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {SHIFT_PRESETS.map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => {
                      void triggerHaptic("light");
                      setShiftPct(pct);
                    }}
                    className={cn(
                      "rounded-xl border py-1.5 text-xs font-semibold tabular-nums cursor-pointer",
                      shiftPct === pct
                        ? "border-primary bg-primary/15 text-primary"
                        : "border-border bg-surface-high text-muted hover:text-foreground"
                    )}
                  >
                    {pct === 0 ? "Current" : `+${pct}%`}
                  </button>
                ))}
              </div>
            </div>

            {savingsStudy ? (
              <div className="space-y-3 rounded-2xl border border-border bg-surface-high p-3.5 text-xs tabular-nums">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] uppercase tracking-wider text-muted">
                      {t(language, "afford.savePerMonth")}
                    </p>
                    <p className="mt-0.5 text-2xl font-bold tracking-tight text-foreground">
                      {formatIDR(savingsStudy.requiredPerMonth, { masked })}
                    </p>
                    <p className="text-[11px] text-muted">
                      {formatIDR(savingsStudy.requiredPerDay, { compact: true, masked })}/day ·{" "}
                      {savingsStudy.pctOfAllowance}% {t(language, "afford.ofAllowance")} ·{" "}
                      {savingsStudy.targetDateLabel}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold",
                      savingsStudy.verdict === "realistic"
                        ? "border-primary/35 bg-primary/15 text-primary"
                        : savingsStudy.verdict === "needs_trim"
                          ? "border-warning/35 bg-warning/15 text-warning"
                          : "border-danger/35 bg-danger/15 text-danger"
                    )}
                  >
                    {studyVerdictLabel}
                  </span>
                </div>

                <div className="space-y-1.5 border-t border-border pt-2.5">
                  <div className="flex items-center justify-between text-muted">
                    <span>{t(language, "afford.yourCapacity")}</span>
                    <strong className="text-foreground">
                      {formatIDR(savingsStudy.boostedMonthlyCapacity, {
                        compact: true,
                        masked,
                      })}
                      /mo
                    </strong>
                  </div>

                  {savingsStudy.monthlyShortfall > 0 && (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-warning/30 bg-warning/10 px-2.5 py-2 text-[11px] text-warning">
                      <span>
                        Trim {formatIDR(savingsStudy.dailyTrimNeeded, { compact: true, masked })}
                        /day or save over{" "}
                        <strong>{savingsStudy.recommendedMonths}m</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setTargetMonths(savingsStudy.recommendedMonths)}
                        className="shrink-0 rounded-lg bg-warning/20 px-2 py-0.5 font-semibold text-warning cursor-pointer"
                      >
                        Use {savingsStudy.recommendedMonths}m
                      </button>
                    </div>
                  )}

                  {savingsStudy.monthsSavedByShift > 0 && (
                    <p className="rounded-xl border border-primary/25 bg-primary/10 px-2.5 py-1.5 text-[11px] font-medium text-primary">
                      Shifting +{shiftPct}% reaches this {savingsStudy.monthsSavedByShift}{" "}
                      month{savingsStudy.monthsSavedByShift > 1 ? "s" : ""} faster.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-xs text-muted">
                {t(language, "afford.saveStudyEmpty")}
              </div>
            )}

            <Button
              variant="primary"
              className="w-full"
              disabled={!savingsStudy || price <= 0}
              onClick={async () => {
                if (!savingsStudy || price <= 0) return;
                const savingsBucket = summary.bucketStats.find(
                  (b) => b.bucket.isSavingsBucket
                )?.bucket;
                const cleanName = itemName.trim() || "Target Purchase";
                await upsertSavingsGoal({
                  name: itemDescription.trim()
                    ? `${cleanName} (${itemDescription.trim()})`
                    : cleanName,
                  icon: "flag",
                  color: "emerald",
                  targetAmount: price,
                  currentAmount: alreadySaved,
                  targetDate: savingsStudy.targetDateISO,
                  linkedBucketId: savingsBucket?.id,
                  sortOrder: savingsGoalsCount,
                });
                void triggerHaptic("success");
                onOpenChange(false);
                onNotify(`Savings goal "${cleanName}" created`);
              }}
            >
              <Icon name="flag" size={16} />
              <span>{t(language, "afford.createGoal")}</span>
            </Button>
          </>
        )}
      </div>
    </Sheet>
  );
}
