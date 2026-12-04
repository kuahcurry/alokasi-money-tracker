import { useEffect, useMemo, useRef, useState } from "react";
import * as Slider from "@radix-ui/react-slider";
import * as Switch from "@radix-ui/react-switch";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { HeaderSettingsButton } from "@/components/ui/HeaderSettingsButton";
import { Icon } from "@/components/ui/Icon";
import {
  IconPicker,
  inferIconCategoryFromName,
} from "@/components/ui/IconPicker";
import { NumericInput } from "@/components/ui/NumericInput";
import { PageHelpButton } from "@/components/ui/PageHelpButton";
import { Sheet } from "@/components/ui/Sheet";
import { SlidingSegmentedControl } from "@/components/ui/SlidingSegmentedControl";
import {
  applyCycleRollover,
  archiveBucket,
  deleteFixedCost,
  saveBucketPercentages,
  toggleFixedCost,
  updateSettings,
  upsertBucket,
  upsertFixedCost,
} from "@/db/actions";
import type {
  AppSettings,
  Bucket,
  FixedCost,
  FixedCostKind,
  RolloverRule,
  SubBucket,
  Wallet,
} from "@/db/types";
import {
  allocateByPercentage,
  autoBalancePercentages,
  computeRolloverOutcome,
  nominalsToPercentages,
  validatePercentages,
  type CycleSummary,
} from "@/lib/allocator";
import { formatIDR, parseIDRInput } from "@/lib/currency";
import { triggerHaptic } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import {
  ALLOCATION_PRESETS,
  BUCKET_COLOR_LIST,
  BUCKET_COLOR_TOKENS,
  SUB_BUCKET_ICONS,
  type BucketColorKey,
} from "@/lib/tokens";
import { cn, createId } from "@/lib/utils";

interface BucketsViewProps {
  settings: AppSettings;
  summary: CycleSummary;
  activeBuckets: Bucket[];
  subBuckets: SubBucket[];
  fixedCosts: FixedCost[];
  wallets: Wallet[];
  onBack?: () => void;
  onOpenSettings?: () => void;
  onOpenCycleRecap?: () => void;
  onNotify: (msg: string) => void;
}

interface SubDraft {
  id: string;
  name: string;
  icon: string;
  percentage: number;
}

const ROLLOVER_LABELS: Record<RolloverRule, { title: string; desc: string }> = {
  carry_over: {
    title: "Carry Over",
    desc: "Keep leftover balance in this bucket next cycle",
  },
  sweep_savings: {
    title: "Auto-Sweep to Savings",
    desc: "Move positive unspent balance to Savings on cycle close",
  },
  reset: {
    title: "Reset Cleanly",
    desc: "Start fresh next cycle with zero carried balance",
  },
};

const SUBSCRIPTION_PRESETS = [
  { name: "Spotify", amount: 54_990 },
  { name: "Netflix", amount: 120_000 },
  { name: "YouTube Premium", amount: 69_000 },
  { name: "iCloud+", amount: 45_000 },
  { name: "ChatGPT", amount: 320_000 },
  { name: "Gym", amount: 350_000 },
];

export function BucketsView({
  settings,
  summary,
  activeBuckets,
  subBuckets,
  fixedCosts,
  wallets,
  onBack,
  onOpenSettings,
  onOpenCycleRecap,
  onNotify,
}: BucketsViewProps) {
  const masked = settings.privacyBlur;
  const compact = settings.compactNumbers ?? true;
  const lang = settings.language;
  const sliderDetentsRef = useRef<Record<string, number>>({});

  const [draftPcts, setDraftPcts] = useState<Record<string, number>>({});
  const [splitInputMode, setSplitInputMode] = useState<"percent" | "nominal">("percent");
  const [nominalDrafts, setNominalDrafts] = useState<Record<string, string>>({});
  const [savingPct, setSavingPct] = useState(false);

  const [editingBucket, setEditingBucket] = useState<Bucket | "new" | null>(null);
  const [bucketName, setBucketName] = useState("");
  const [bucketIcon, setBucketIcon] = useState("category");
  const [bucketColor, setBucketColor] = useState<BucketColorKey>("emerald");
  const [bucketRule, setBucketRule] = useState<RolloverRule>("reset");
  const [bucketIsSavings, setBucketIsSavings] = useState(false);
  const [bucketDailyLimitEnabled, setBucketDailyLimitEnabled] = useState(false);
  const [bucketDailyLimitRaw, setBucketDailyLimitRaw] = useState("");
  const [subDrafts, setSubDrafts] = useState<SubDraft[]>([]);
  const [pickingSubIconIdx, setPickingSubIconIdx] = useState<number | null>(null);

  const [fixedSheetOpen, setFixedSheetOpen] = useState(false);
  const [editingFixed, setEditingFixed] = useState<FixedCost | null>(null);
  const [fixedKind, setFixedKind] = useState<FixedCostKind>("bill");
  const [fixedName, setFixedName] = useState("");
  const [fixedAmountRaw, setFixedAmountRaw] = useState("");
  const [fixedDueDay, setFixedDueDay] = useState(1);
  const [fixedWalletId, setFixedWalletId] = useState(wallets[0]?.id ?? "w_bank");

  const [rolloverOpen, setRolloverOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    description: string;
    confirmLabel: string;
    tone: "danger" | "primary";
    run: () => void | Promise<void>;
  } | null>(null);

  useEffect(() => {
    const next: Record<string, number> = {};
    for (const b of activeBuckets) {
      next[b.id] = b.percentage;
    }
    setDraftPcts(next);
  }, [activeBuckets]);

  const pctValidation = useMemo(
    () => validatePercentages(activeBuckets.map((b) => draftPcts[b.id] ?? 0)),
    [activeBuckets, draftPcts]
  );

  const hasDirtyPcts = useMemo(
    () =>
      activeBuckets.some(
        (b) => Math.abs((draftPcts[b.id] ?? b.percentage) - b.percentage) > 0.001
      ),
    [activeBuckets, draftPcts]
  );

  const previewRp = useMemo(
    () =>
      allocateByPercentage(
        summary.distributableAllowance,
        activeBuckets.map((b) => ({
          id: b.id,
          percentage: draftPcts[b.id] ?? b.percentage,
        }))
      ),
    [summary.distributableAllowance, activeBuckets, draftPcts]
  );

  const rolloverPreview = useMemo(
    () => computeRolloverOutcome(summary, activeBuckets),
    [summary, activeBuckets]
  );

  const handleAutoBalance = () => {
    const balanced = autoBalancePercentages(
      activeBuckets.map((b) => ({ id: b.id, percentage: draftPcts[b.id] ?? 0 }))
    );
    setDraftPcts(balanced);
    if (splitInputMode === "nominal") {
      const alloc = allocateByPercentage(
        summary.distributableAllowance,
        activeBuckets.map((b) => ({ id: b.id, percentage: balanced[b.id] ?? 0 }))
      );
      const nextNom: Record<string, string> = {};
      for (const b of activeBuckets) nextNom[b.id] = String(alloc[b.id] ?? 0);
      setNominalDrafts(nextNom);
    }
  };

  const syncNominalsFromPcts = (pcts: Record<string, number>) => {
    const alloc = allocateByPercentage(
      summary.distributableAllowance,
      activeBuckets.map((b) => ({ id: b.id, percentage: pcts[b.id] ?? 0 }))
    );
    const nextNom: Record<string, string> = {};
    for (const b of activeBuckets) nextNom[b.id] = String(alloc[b.id] ?? 0);
    setNominalDrafts(nextNom);
  };

  const handleSwitchSplitMode = (mode: "percent" | "nominal") => {
    if (mode === splitInputMode) return;
    if (mode === "nominal") {
      syncNominalsFromPcts(draftPcts);
    }
    setSplitInputMode(mode);
  };

  const handleNominalChange = (bucketId: string, rawVal: string) => {
    const nextNom = { ...nominalDrafts, [bucketId]: rawVal };
    setNominalDrafts(nextNom);
    const items = activeBuckets.map((b) => ({
      id: b.id,
      amount: parseIDRInput(nextNom[b.id] ?? ""),
    }));
    setDraftPcts(nominalsToPercentages(items, summary.distributableAllowance));
  };

  const nominalAssignedSum = useMemo(
    () =>
      activeBuckets.reduce(
        (sum, b) => sum + parseIDRInput(nominalDrafts[b.id] ?? ""),
        0
      ),
    [activeBuckets, nominalDrafts]
  );

  const handleApplyPreset = (splits: number[]) => {
    if (activeBuckets.length === 0) return;
    if (activeBuckets.length === 3) {
      const next: Record<string, number> = {};
      activeBuckets.forEach((b, idx) => {
        next[b.id] = splits[idx] ?? 0;
      });
      setDraftPcts(next);
      if (splitInputMode === "nominal") syncNominalsFromPcts(next);
      return;
    }
    const equal = autoBalancePercentages(
      activeBuckets.map((b, idx) => ({
        id: b.id,
        percentage: splits[idx] ?? 10,
      }))
    );
    setDraftPcts(equal);
    if (splitInputMode === "nominal") syncNominalsFromPcts(equal);
  };

  const handleSavePercentages = async () => {
    if (!pctValidation.isValid) return;
    setSavingPct(true);
    try {
      await saveBucketPercentages(draftPcts);
      void triggerHaptic("success");
      onNotify("Allocation percentages saved");
    } finally {
      setSavingPct(false);
    }
  };

  const openBucketEditor = (target: Bucket | "new") => {
    setEditingBucket(target);
    if (target === "new") {
      setBucketName("");
      setBucketIcon("category");
      setBucketColor("violet");
      setBucketRule("reset");
      setBucketIsSavings(false);
      setBucketDailyLimitEnabled(false);
      setBucketDailyLimitRaw("");
      setSubDrafts([]);
    } else {
      setBucketName(target.name);
      setBucketIcon(target.icon);
      setBucketColor(target.color);
      setBucketRule(target.rolloverRule);
      setBucketIsSavings(target.isSavingsBucket);
      const hasDaily =
        typeof target.dailyLimit === "number" && target.dailyLimit > 0;
      setBucketDailyLimitEnabled(hasDaily);
      setBucketDailyLimitRaw(hasDaily ? String(target.dailyLimit) : "");
      setSubDrafts(
        subBuckets
          .filter((s) => s.bucketId === target.id)
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((s) => ({
            id: s.id,
            name: s.name,
            icon: s.icon,
            percentage: s.percentage,
          }))
      );
    }
  };

  const handleSaveBucket = async () => {
    if (!bucketName.trim()) return;
    const isNew = editingBucket === "new";
    const cleanedSubs = subDrafts.filter((s) => s.name.trim().length > 0);
    const parsedDaily = parseIDRInput(bucketDailyLimitRaw);

    await upsertBucket(
      {
        id: isNew ? undefined : editingBucket?.id,
        name: bucketName.trim(),
        icon: bucketIcon,
        color: bucketColor,
        percentage: isNew ? 0 : editingBucket?.percentage ?? 0,
        rolloverRule: bucketRule,
        carryOverBalance: isNew ? 0 : editingBucket?.carryOverBalance ?? 0,
        isSavingsBucket: bucketIsSavings,
        dailyLimit:
          bucketDailyLimitEnabled && parsedDaily > 0 ? parsedDaily : null,
        sortOrder: isNew ? activeBuckets.length : editingBucket?.sortOrder ?? 0,
        archived: false,
      },
      cleanedSubs
    );

    setEditingBucket(null);
    void triggerHaptic("success");
    onNotify(isNew ? "Bucket created (adjust % to allocate)" : "Bucket updated");
  };

  const handleArchiveBucket = async () => {
    if (!editingBucket || editingBucket === "new") return;
    if (activeBuckets.length <= 1) {
      onNotify("Keep at least one active bucket");
      return;
    }
    await archiveBucket(editingBucket.id);
    setEditingBucket(null);
    onNotify("Bucket archived and percentage rebalanced");
  };

  const openFixedEditor = (
    item?: FixedCost,
    defaultKind: FixedCostKind = "bill"
  ) => {
    if (item) {
      setEditingFixed(item);
      setFixedKind(item.kind ?? "bill");
      setFixedName(item.name);
      setFixedAmountRaw(String(item.amount));
      setFixedDueDay(item.dueDay);
      setFixedWalletId(item.walletId);
    } else {
      setEditingFixed(null);
      setFixedKind(defaultKind);
      setFixedName("");
      setFixedAmountRaw("");
      setFixedDueDay(1);
      setFixedWalletId(wallets[0]?.id ?? "w_bank");
    }
    setFixedSheetOpen(true);
  };

  const handleSaveFixed = async () => {
    const amount = parseIDRInput(fixedAmountRaw);
    if (!fixedName.trim() || amount <= 0) return;
    await upsertFixedCost({
      id: editingFixed?.id,
      name: fixedName.trim(),
      amount,
      dueDay: fixedDueDay,
      walletId: fixedWalletId,
      kind: fixedKind,
      active: editingFixed?.active ?? true,
    });
    setFixedSheetOpen(false);
    void triggerHaptic("success");
    onNotify(
      fixedKind === "subscription"
        ? "Monthly subscription saved"
        : "Fixed monthly bill saved"
    );
  };

  const handleApplyRollover = async () => {
    const { sweptTotal } = await applyCycleRollover(summary, summary.cycle.cycleKey);
    setRolloverOpen(false);
    onNotify(
      sweptTotal > 0
        ? `Rollover applied (${formatIDR(sweptTotal, { compact: true })} swept to Savings)`
        : "Cycle rollover applied"
    );
  };

  const subPctCheck = validatePercentages(subDrafts.map((s) => s.percentage));

  return (
    <div className="space-y-5 pb-4">
      <header className="flex items-center justify-between gap-2 pt-1">
        <div className="flex min-w-0 items-center gap-2.5">
          {onBack && (
            <button
              type="button"
              aria-label="Back"
              onClick={onBack}
              className="inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface text-foreground hover:bg-surface-high cursor-pointer"
            >
              <Icon name="arrow_back" size={20} />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="truncate text-xl font-bold tracking-tight text-foreground">
              {t(lang, "buckets.title")}
            </h1>
            <p className="truncate text-xs text-muted">
              {t(lang, "buckets.partitionBy")}{" "}
              {formatIDR(summary.distributableAllowance, { compact, masked })}{" "}
              {t(lang, "buckets.byPct")}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <PageHelpButton page="buckets" />
          <HeaderSettingsButton onClick={onOpenSettings} language={lang} />
          <Button variant="tonal" size="sm" onClick={() => openBucketEditor("new")}>
            <Icon name="add" size={16} />
            <span>{t(lang, "buckets.newBucket")}</span>
          </Button>
        </div>
      </header>

      {/* Percentage Allocator Card */}
      <Card className="space-y-4 p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold tabular-nums",
                pctValidation.isValid
                  ? "border-primary/30 bg-primary/12 text-primary"
                  : "border-danger/30 bg-danger/12 text-danger"
              )}
            >
              <Icon
                name={pctValidation.isValid ? "check_circle" : "error"}
                size={14}
                filled
              />
              <span>
                {t(lang, "buckets.total")}: {pctValidation.sum}%
              </span>
            </span>
            {!pctValidation.isValid && (
              <span className="text-xs text-muted tabular-nums">
                {pctValidation.remaining > 0
                  ? `${pctValidation.remaining}% left`
                  : `${Math.abs(pctValidation.remaining)}% over`}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            {!pctValidation.isValid && splitInputMode === "percent" && (
              <button
                type="button"
                onClick={handleAutoBalance}
                className="rounded-full border border-border bg-surface-high px-2.5 py-1 text-[11px] font-medium text-primary hover:bg-surface-highest cursor-pointer"
              >
                {t(lang, "buckets.autoBalance")}
              </button>
            )}
            <SlidingSegmentedControl
              value={splitInputMode}
              onChange={handleSwitchSplitMode}
              variant="primary"
              size="sm"
              className="w-[136px] rounded-full"
              options={[
                { id: "percent", label: t(lang, "buckets.byPercent") },
                { id: "nominal", label: t(lang, "buckets.nominal") },
              ]}
            />
          </div>
        </div>

        {splitInputMode === "nominal" && (
          <div className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3.5 py-2 text-xs tabular-nums">
            <span className="text-muted">{t(lang, "buckets.nominalHint")}</span>
            <span
              className={cn(
                "font-semibold",
                nominalAssignedSum === summary.distributableAllowance
                  ? "text-primary"
                  : "text-warning"
              )}
            >
              {formatIDR(nominalAssignedSum, { compact: true })} /{" "}
              {formatIDR(summary.distributableAllowance, { compact: true })}
            </span>
          </div>
        )}

        {/* Presets */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {ALLOCATION_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => handleApplyPreset(preset.splits)}
              className="shrink-0 rounded-full border border-border bg-surface-high px-3 py-1.5 text-xs font-medium text-foreground hover:border-primary/40 cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {/* Bucket Sliders */}
        <div className="space-y-3">
          {activeBuckets.map((bucket) => {
            const token = BUCKET_COLOR_TOKENS[bucket.color];
            const pct = draftPcts[bucket.id] ?? bucket.percentage;
            const rpAmount = previewRp[bucket.id] ?? 0;

            return (
              <div
                key={bucket.id}
                className="space-y-2.5 rounded-2xl border border-border bg-surface-high p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => openBucketEditor(bucket)}
                    className="flex min-w-0 items-center gap-2.5 text-left cursor-pointer"
                  >
                    <div
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-xl",
                        token.bgSoft
                      )}
                    >
                      <Icon name={bucket.icon} size={18} className={token.text} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-semibold text-foreground">
                          {bucket.name}
                        </span>
                        <Icon name="edit" size={13} className="text-muted" />
                      </div>
                      <p className="text-xs text-muted tabular-nums">
                        {formatIDR(rpAmount, { compact, masked })} ·{" "}
                        {ROLLOVER_LABELS[bucket.rolloverRule].title}
                      </p>
                    </div>
                  </button>

                  {splitInputMode === "nominal" ? (
                    <div className="flex items-center gap-1.5">
                      {summary.distributableAllowance -
                        (nominalAssignedSum -
                          parseIDRInput(nominalDrafts[bucket.id] ?? "")) >
                        0 &&
                        summary.distributableAllowance -
                          (nominalAssignedSum -
                            parseIDRInput(nominalDrafts[bucket.id] ?? "")) !==
                          parseIDRInput(nominalDrafts[bucket.id] ?? "") && (
                          <button
                            type="button"
                            onClick={() =>
                              handleNominalChange(
                                bucket.id,
                                String(
                                  Math.max(
                                    0,
                                    summary.distributableAllowance -
                                      (nominalAssignedSum -
                                        parseIDRInput(nominalDrafts[bucket.id] ?? ""))
                                  )
                                )
                              )
                            }
                            className="rounded-lg bg-surface px-2 py-1 text-[10px] font-semibold text-primary cursor-pointer"
                          >
                            Rest
                          </button>
                        )}
                      <input
                        type="text"
                        inputMode="numeric"
                        value={nominalDrafts[bucket.id] ?? ""}
                        onChange={(e) =>
                          handleNominalChange(bucket.id, e.target.value)
                        }
                        placeholder="0"
                        className="w-28 rounded-xl border border-border bg-surface px-2.5 py-1 text-right text-xs font-bold text-foreground tabular-nums outline-none focus:border-primary"
                      />
                      <span className="w-11 text-right text-[11px] font-semibold text-primary tabular-nums">
                        {pct}%
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1">
                      <NumericInput
                        min={0}
                        max={100}
                        allowDecimal
                        emptyFallback={0}
                        value={pct}
                        onValueChange={(nextVal) =>
                          setDraftPcts((prev) => ({
                            ...prev,
                            [bucket.id]: nextVal,
                          }))
                        }
                        aria-label={`${bucket.name} percentage`}
                        className="w-16 rounded-xl border border-border bg-surface px-2 py-1 text-right text-sm font-bold text-foreground tabular-nums outline-none focus:border-primary"
                      />
                      <span className="text-xs font-medium text-muted">%</span>
                    </div>
                  )}
                </div>

                {splitInputMode === "percent" && (
                  <Slider.Root
                    className="relative flex h-5 w-full touch-none select-none items-center"
                    min={0}
                    max={100}
                    step={1}
                    value={[Math.round(pct)]}
                    onValueChange={([val]) => {
                      if (
                        sliderDetentsRef.current[bucket.id] !== undefined &&
                        sliderDetentsRef.current[bucket.id] !== val
                      ) {
                        void triggerHaptic("light");
                      }
                      sliderDetentsRef.current[bucket.id] = val;
                      setDraftPcts((prev) => ({ ...prev, [bucket.id]: val }));
                    }}
                  >
                    <Slider.Track className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-surface-highest">
                      <Slider.Range className={cn("absolute h-full rounded-full", token.bgSolid)} />
                    </Slider.Track>
                    <Slider.Thumb
                      aria-label={`${bucket.name} percentage`}
                      className="block size-4 rounded-full border-2 border-canvas bg-foreground shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-primary cursor-grab"
                    />
                  </Slider.Root>
                )}
              </div>
            );
          })}
        </div>

        <Button
          variant="primary"
          className="w-full"
          disabled={!pctValidation.isValid || !hasDirtyPcts || savingPct}
          onClick={handleSavePercentages}
        >
          <span>
            {savingPct ? t(lang, "buckets.saving") : t(lang, "buckets.saveSplit")}
          </span>
        </Button>
      </Card>

      {/* Fixed-First Monthly Bills */}
      <Card className="space-y-4 p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              {t(lang, "buckets.fixedFirstTitle")}
            </h2>
            <p className="text-xs text-muted">
              {t(lang, "buckets.fixedFirstDesc")}
            </p>
          </div>

          <Switch.Root
            checked={settings.fixedFirstMode}
            onCheckedChange={(checked) => updateSettings({ fixedFirstMode: checked })}
            className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest transition-colors duration-150 data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
          >
            <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
          </Switch.Root>
        </div>

        <div className="space-y-2 rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-xs tabular-nums">
          <div className="flex items-center justify-between">
            <span className="text-muted">
              Gross {formatIDR(summary.grossAllowance, { compact: true, masked })} - Fixed{" "}
              {formatIDR(summary.fixedTotal, { compact: true, masked })}
            </span>
            <span className="font-semibold text-primary">
              = {formatIDR(summary.distributableAllowance, { compact: true, masked })}
            </span>
          </div>
          {fixedCosts.some((f) => f.active && f.kind === "subscription") && (
            <div className="flex items-center justify-between border-t border-border/70 pt-1.5 text-[11px] text-muted">
              <span>
                Bills:{" "}
                {formatIDR(
                  fixedCosts
                    .filter((f) => f.active && (f.kind ?? "bill") === "bill")
                    .reduce((s, f) => s + f.amount, 0),
                  { compact: true, masked }
                )}
              </span>
              <span className="text-info font-medium">
                Subscriptions:{" "}
                {formatIDR(
                  fixedCosts
                    .filter((f) => f.active && f.kind === "subscription")
                    .reduce((s, f) => s + f.amount, 0),
                  { compact: true, masked }
                )}
              </span>
            </div>
          )}
        </div>

        {fixedCosts.length === 0 ? (
          <p className="py-2 text-center text-xs text-muted">
            No fixed bills or subscriptions added yet.
          </p>
        ) : (
          <div className="space-y-2">
            {fixedCosts.map((fc) => {
              const isSub = fc.kind === "subscription";
              return (
                <div
                  key={fc.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-surface-high px-3 py-2.5"
                >
                  <button
                    type="button"
                    onClick={() => openFixedEditor(fc)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left cursor-pointer"
                  >
                    <div
                      className={cn(
                        "flex size-8 shrink-0 items-center justify-center rounded-xl",
                        isSub
                          ? "bg-info/15 text-info"
                          : "bg-surface text-muted"
                      )}
                    >
                      <Icon
                        name={isSub ? "subscriptions" : "receipt_long"}
                        size={16}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-medium text-foreground">
                          {fc.name}
                        </p>
                        {isSub && (
                          <span className="shrink-0 rounded-full bg-info/15 px-1.5 py-0.5 text-[10px] font-semibold text-info">
                            Sub
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted tabular-nums">
                        {formatIDR(fc.amount, { masked })} · Due day {fc.dueDay}
                      </p>
                    </div>
                  </button>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleFixedCost(fc.id)}
                      className={cn(
                        "rounded-full px-2.5 py-1 text-[11px] font-semibold cursor-pointer",
                        fc.active
                          ? "bg-primary/15 text-primary"
                          : "bg-surface text-muted"
                      )}
                    >
                      {fc.active ? "Active" : "Paused"}
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${fc.name}`}
                      onClick={() =>
                        setConfirmAction({
                          title: `Delete "${fc.name}"?`,
                          description:
                            "This recurring bill or subscription will be removed from Fixed-First deductions.",
                          confirmLabel: "Delete",
                          tone: "danger",
                          run: async () => {
                            await deleteFixedCost(fc.id);
                            onNotify(`Deleted "${fc.name}"`);
                          },
                        })
                      }
                      className="inline-flex size-8 items-center justify-center rounded-full text-muted hover:bg-surface hover:text-danger cursor-pointer"
                    >
                      <Icon name="delete" size={16} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => openFixedEditor(undefined, "bill")}
          >
            <Icon name="add" size={16} />
            <span>{t(lang, "buckets.addBill")}</span>
          </Button>
          <Button
            variant="tonal"
            size="sm"
            onClick={() => openFixedEditor(undefined, "subscription")}
          >
            <Icon name="subscriptions" size={16} />
            <span>{t(lang, "buckets.addSub")}</span>
          </Button>
        </div>
      </Card>

      {/* Cycle Rollover Action Card */}
      <Card tone="low" className="flex items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-foreground">
            {t(lang, "buckets.rolloverTitle")}
          </h2>
          <p className="text-xs text-muted">
            {t(lang, "buckets.rolloverDesc")}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {onOpenCycleRecap && (
            <Button variant="primary" size="sm" onClick={onOpenCycleRecap}>
              <span>{t(lang, "tools.cycleRecap")}</span>
            </Button>
          )}
          <Button variant="tonal" size="sm" onClick={() => setRolloverOpen(true)}>
            <span>Preview</span>
          </Button>
        </div>
      </Card>

      {/* Bucket Editor Sheet */}
      <Sheet
        open={editingBucket !== null}
        onOpenChange={(open) => {
          if (!open) setEditingBucket(null);
        }}
        title={editingBucket === "new" ? "New Bucket" : `Edit ${bucketName || "Bucket"}`}
      >
        <div className="space-y-5">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted">
              Bucket Name
            </label>
            <input
              type="text"
              value={bucketName}
              onChange={(e) => setBucketName(e.target.value)}
              placeholder="e.g., Investments"
              className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm text-foreground outline-none focus:border-primary"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-semibold uppercase tracking-wider text-muted">
              Accent Color
            </span>
            <div className="flex flex-wrap gap-2">
              {BUCKET_COLOR_LIST.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setBucketColor(c.key)}
                  className={cn(
                    "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer",
                    bucketColor === c.key
                      ? cn(c.border, c.bgSoft, "text-foreground")
                      : "border-border bg-surface-high text-muted"
                  )}
                >
                  <span className={cn("size-2.5 rounded-full", c.bgSolid)} />
                  <span>{c.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-semibold uppercase tracking-wider text-muted">
              Icon (Needs · Foods · Wants · Savings &amp; Invest)
            </span>
            <IconPicker
              value={bucketIcon}
              onChange={setBucketIcon}
              defaultCategory={inferIconCategoryFromName(bucketName)}
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-semibold uppercase tracking-wider text-muted">
              Month-End Rollover Rule
            </span>
            <div className="space-y-2">
              {(Object.keys(ROLLOVER_LABELS) as RolloverRule[]).map((rule) => (
                <button
                  key={rule}
                  type="button"
                  onClick={() => setBucketRule(rule)}
                  className={cn(
                    "w-full rounded-2xl border p-3 text-left transition-colors cursor-pointer",
                    bucketRule === rule
                      ? "border-primary bg-primary/10"
                      : "border-border bg-surface-high"
                  )}
                >
                  <p className="text-sm font-semibold text-foreground">
                    {ROLLOVER_LABELS[rule].title}
                  </p>
                  <p className="text-xs text-muted">{ROLLOVER_LABELS[rule].desc}</p>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3.5 py-3">
            <div>
              <p className="text-sm font-medium text-foreground">Savings Destination</p>
              <p className="text-xs text-muted">Receives swept funds &amp; excluded from daily spend</p>
            </div>
            <Switch.Root
              checked={bucketIsSavings}
              onCheckedChange={setBucketIsSavings}
              className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
            >
              <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
            </Switch.Root>
          </div>

          {/* Daily Spending Limit Toggle */}
          <div className="space-y-3 rounded-2xl border border-border bg-surface-high px-3.5 py-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-foreground">
                  Daily Spending Limit
                </p>
                <p className="text-xs text-muted">
                  Flag days &amp; monitor habit when spend exceeds daily cap
                </p>
              </div>
              <Switch.Root
                checked={bucketDailyLimitEnabled}
                onCheckedChange={setBucketDailyLimitEnabled}
                className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
              >
                <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
              </Switch.Root>
            </div>

            {bucketDailyLimitEnabled && (
              <div className="space-y-1.5 border-t border-border/70 pt-2.5">
                <div className="flex items-center gap-2 rounded-xl border border-border bg-surface px-3 py-2 focus-within:border-primary">
                  <span className="text-xs font-semibold text-muted">Rp</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={bucketDailyLimitRaw}
                    onChange={(e) => setBucketDailyLimitRaw(e.target.value)}
                    placeholder="e.g., 50000"
                    className="w-full bg-transparent text-sm font-bold text-foreground tabular-nums outline-none"
                  />
                  <span className="text-xs text-muted">/day</span>
                </div>
                {parseIDRInput(bucketDailyLimitRaw) > 0 && (
                  <p className="text-[11px] text-primary tabular-nums">
                    30-day equivalent:{" "}
                    {formatIDR(parseIDRInput(bucketDailyLimitRaw) * 30, {
                      compact: true,
                    })}
                    {summary.distributableAllowance > 0
                      ? ` (${Math.round(((parseIDRInput(bucketDailyLimitRaw) * 30) / summary.distributableAllowance) * 1000) / 10}% of allowance)`
                      : ""}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Nested Sub-Buckets */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold uppercase tracking-wider text-muted">
                  Nested Sub-Buckets
                </span>
                {subDrafts.length > 0 && (
                  <p
                    className={cn(
                      "text-[11px] tabular-nums",
                      subPctCheck.isValid ? "text-primary" : "text-warning"
                    )}
                  >
                    Internal sum: {subPctCheck.sum}%
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  setSubDrafts((prev) => [
                    ...prev,
                    {
                      id: createId("sb"),
                      name: "",
                      icon: SUB_BUCKET_ICONS[prev.length % SUB_BUCKET_ICONS.length],
                      percentage: prev.length === 0 ? 100 : 0,
                    },
                  ])
                }
                className="inline-flex items-center gap-1 rounded-full bg-surface-high px-3 py-1 text-xs font-medium text-primary cursor-pointer"
              >
                <Icon name="add" size={14} />
                <span>Add Sub</span>
              </button>
            </div>

            {subDrafts.map((sub, idx) => (
              <div
                key={sub.id}
                className="flex items-center gap-2 rounded-2xl border border-border bg-surface-high p-2.5"
              >
                <button
                  type="button"
                  aria-label="Choose sub-bucket icon"
                  onClick={() => setPickingSubIconIdx(idx)}
                  className="flex size-8 shrink-0 items-center justify-center rounded-xl border border-border bg-surface text-primary hover:border-primary cursor-pointer"
                >
                  <Icon name={sub.icon} size={18} />
                </button>
                <input
                  type="text"
                  value={sub.name}
                  placeholder="Sub-bucket name"
                  onChange={(e) => {
                    const val = e.target.value;
                    setSubDrafts((prev) =>
                      prev.map((s, i) => (i === idx ? { ...s, name: val } : s))
                    );
                  }}
                  className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none"
                />
                <NumericInput
                  min={0}
                  max={100}
                  allowDecimal
                  emptyFallback={0}
                  value={sub.percentage}
                  onValueChange={(val) => {
                    setSubDrafts((prev) =>
                      prev.map((s, i) => (i === idx ? { ...s, percentage: val } : s))
                    );
                  }}
                  aria-label={`${sub.name || "Sub-bucket"} percentage`}
                  className="w-12 rounded-xl border border-border bg-surface px-1.5 py-1 text-right text-xs font-semibold tabular-nums outline-none"
                />
                <span className="text-xs text-muted">%</span>
                <button
                  type="button"
                  aria-label="Remove sub-bucket"
                  onClick={() =>
                    setConfirmAction({
                      title: `Remove "${sub.name || "Sub-Bucket"}"?`,
                      description:
                        "Transactions previously linked to this sub-bucket will stay in the parent bucket.",
                      confirmLabel: "Remove",
                      tone: "danger",
                      run: () => {
                        setSubDrafts((prev) => prev.filter((_, i) => i !== idx));
                      },
                    })
                  }
                  className="inline-flex size-8 items-center justify-center rounded-full text-muted hover:text-danger cursor-pointer"
                >
                  <Icon name="close" size={16} />
                </button>
              </div>
            ))}
          </div>

          <div className="flex gap-2.5 pt-2">
            {editingBucket !== "new" && activeBuckets.length > 1 && (
              <Button
                variant="danger"
                onClick={() =>
                  setConfirmAction({
                    title: `Archive "${editingBucket?.name ?? "Bucket"}"?`,
                    description:
                      "Its remaining percentage will be auto-balanced across your other active buckets.",
                    confirmLabel: "Archive",
                    tone: "danger",
                    run: handleArchiveBucket,
                  })
                }
              >
                <Icon name="archive" size={18} />
                <span>Archive</span>
              </Button>
            )}
            <Button
              variant="primary"
              className="flex-1"
              disabled={!bucketName.trim()}
              onClick={handleSaveBucket}
            >
              <span>Save Bucket</span>
            </Button>
          </div>
        </div>
      </Sheet>

      {/* Fixed Cost / Subscription Sheet */}
      <Sheet
        open={fixedSheetOpen}
        onOpenChange={setFixedSheetOpen}
        title={
          editingFixed
            ? fixedKind === "subscription"
              ? "Edit Subscription"
              : "Edit Fixed Bill"
            : fixedKind === "subscription"
              ? "Add Subscription"
              : "Add Fixed Bill"
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-surface-high p-1">
            {(
              [
                { id: "bill", label: "Fixed Bill", icon: "receipt_long" },
                { id: "subscription", label: "Subscription", icon: "subscriptions" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setFixedKind(opt.id)}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition-colors cursor-pointer",
                  fixedKind === opt.id
                    ? "bg-surface text-foreground shadow-xs"
                    : "text-muted hover:text-foreground"
                )}
              >
                <Icon
                  name={opt.icon}
                  size={15}
                  className={fixedKind === opt.id ? "text-primary" : "text-muted"}
                />
                <span>{opt.label}</span>
              </button>
            ))}
          </div>

          {fixedKind === "subscription" && !editingFixed && (
            <div className="flex flex-wrap gap-1.5">
              {SUBSCRIPTION_PRESETS.map((p) => (
                <button
                  key={p.name}
                  type="button"
                  onClick={() => {
                    setFixedName(p.name);
                    setFixedAmountRaw(String(p.amount));
                  }}
                  className="rounded-full border border-border bg-surface-high px-2.5 py-1 text-[11px] font-medium text-foreground hover:border-info/50 cursor-pointer"
                >
                  {p.name}
                </button>
              ))}
            </div>
          )}

          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted">
              {fixedKind === "subscription" ? "Service Name" : "Bill / Commitment Name"}
            </label>
            <input
              type="text"
              value={fixedName}
              onChange={(e) => setFixedName(e.target.value)}
              placeholder={
                fixedKind === "subscription"
                  ? "e.g., Spotify, Netflix, iCloud+"
                  : "e.g., Internet, Kosan, Phone Plan"
              }
              className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm text-foreground outline-none focus:border-primary"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-muted">
              Monthly Amount (IDR)
            </label>
            <input
              type="text"
              inputMode="numeric"
              value={fixedAmountRaw}
              onChange={(e) => setFixedAmountRaw(e.target.value)}
              placeholder="e.g., 350000 or 350rb"
              className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm text-foreground tabular-nums outline-none focus:border-primary"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted">
                Due Day
              </label>
              <NumericInput
                min={1}
                max={31}
                emptyFallback={1}
                value={fixedDueDay}
                onValueChange={setFixedDueDay}
                aria-label="Fixed cost due day"
                className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm text-foreground tabular-nums outline-none focus:border-primary"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-semibold uppercase tracking-wider text-muted">
                Wallet
              </label>
              <select
                value={fixedWalletId}
                onChange={(e) => setFixedWalletId(e.target.value)}
                className="w-full rounded-2xl border border-border bg-surface-high px-3 py-2.5 text-sm text-foreground outline-none focus:border-primary"
              >
                {wallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <Button
            variant="primary"
            className="w-full"
            disabled={!fixedName.trim() || parseIDRInput(fixedAmountRaw) <= 0}
            onClick={handleSaveFixed}
          >
            <span>Save Fixed Cost</span>
          </Button>
        </div>
      </Sheet>

      {/* Rollover Preview Sheet */}
      <Sheet
        open={rolloverOpen}
        onOpenChange={setRolloverOpen}
        title="Cycle Rollover Preview"
        description={`Snapshot ${summary.cycle.label} and apply each bucket's rollover rule`}
      >
        <div className="space-y-4">
          <div className="space-y-2">
            {summary.bucketStats.map((stat) => (
              <div
                key={stat.bucket.id}
                className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3.5 py-3 text-sm"
              >
                <div>
                  <p className="font-semibold text-foreground">{stat.bucket.name}</p>
                  <p className="text-xs text-muted">
                    {ROLLOVER_LABELS[stat.bucket.rolloverRule].title}
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="text-xs text-muted">
                    Now: {formatIDR(stat.remaining, { compact: true, masked })}
                  </p>
                  <p className="font-semibold text-primary">
                    Next carry:{" "}
                    {formatIDR(rolloverPreview.nextCarryOvers[stat.bucket.id] ?? 0, {
                      compact: true,
                      masked,
                    })}
                  </p>
                </div>
              </div>
            ))}
          </div>

          <Button
            variant="primary"
            className="w-full"
            onClick={() =>
              setConfirmAction({
                title: "Close Cycle & Apply Rollover?",
                description:
                  "This snapshots the current cycle and updates carry-over balances across your buckets.",
                confirmLabel: "Apply Rollover",
                tone: "primary",
                run: handleApplyRollover,
              })
            }
          >
            <Icon name="check" size={18} />
            <span>Close Cycle &amp; Apply Rollover</span>
          </Button>
        </div>
      </Sheet>

      {/* Sub-Bucket Icon Picker Sheet */}
      <Sheet
        open={pickingSubIconIdx !== null}
        onOpenChange={(open) => {
          if (!open) setPickingSubIconIdx(null);
        }}
        title="Choose Sub-Bucket Icon"
        description="Search or filter across Needs, Foods, Wants & Savings/Investments"
      >
        {pickingSubIconIdx !== null && subDrafts[pickingSubIconIdx] && (
          <IconPicker
            value={subDrafts[pickingSubIconIdx].icon}
            defaultCategory={inferIconCategoryFromName(
              subDrafts[pickingSubIconIdx].name || bucketName
            )}
            maxHeightClass="max-h-72"
            onChange={(ic) => {
              const targetIdx = pickingSubIconIdx;
              setSubDrafts((prev) =>
                prev.map((s, i) => (i === targetIdx ? { ...s, icon: ic } : s))
              );
              setPickingSubIconIdx(null);
            }}
          />
        )}
      </Sheet>

      <ConfirmDialog
        open={Boolean(confirmAction)}
        onOpenChange={(o) => {
          if (!o) setConfirmAction(null);
        }}
        title={confirmAction?.title ?? ""}
        description={confirmAction?.description ?? ""}
        confirmLabel={confirmAction?.confirmLabel ?? "Confirm"}
        tone={confirmAction?.tone ?? "danger"}
        onConfirm={async () => {
          await confirmAction?.run();
        }}
      />
    </div>
  );
}
