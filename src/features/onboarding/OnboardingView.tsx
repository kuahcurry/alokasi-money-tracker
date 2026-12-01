import { useEffect, useMemo, useState } from "react";
import * as Switch from "@radix-ui/react-switch";
import { AlokasiLogo } from "@/components/ui/AlokasiLogo";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ElasticScrollContainer } from "@/components/ui/ElasticScrollContainer";
import { Icon } from "@/components/ui/Icon";
import { NumericInput } from "@/components/ui/NumericInput";
import { completeOnboarding } from "@/db/actions";
import type { Bucket, CycleType, Wallet } from "@/db/types";
import {
  allocateByPercentage,
  nominalsToPercentages,
  validatePercentages,
} from "@/lib/allocator";
import { formatIDR, parseIDRInput } from "@/lib/currency";
import { getCycleWindow } from "@/lib/cycle";
import { ALLOCATION_PRESETS, BUCKET_COLOR_TOKENS } from "@/lib/tokens";
import { cn } from "@/lib/utils";

interface OnboardingViewProps {
  buckets: Bucket[];
  wallets: Wallet[];
  onCompleted: () => void;
}

const ALLOWANCE_PRESETS = [1_500_000, 3_000_000, 5_000_000, 7_500_000];

export function OnboardingView({
  buckets,
  wallets,
  onCompleted,
}: OnboardingViewProps) {
  const [allowanceInput, setAllowanceInput] = useState("3.000.000");
  const [selectedWalletId, setSelectedWalletId] = useState<string>(
    wallets.find((w) => w.id === "w_bank")?.id ?? wallets[0]?.id ?? "w_bank"
  );
  const [useCustomBank, setUseCustomBank] = useState(false);
  const [customBankName, setCustomBankName] = useState("");
  const [creditToWallet, setCreditToWallet] = useState(true);

  const [cycleType, setCycleType] = useState<CycleType>("monthly");
  const [paydayDay, setPaydayDay] = useState(1);
  const [percentages, setPercentages] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const b of buckets) {
      initial[b.id] = b.percentage;
    }
    return initial;
  });
  const [splitInputMode, setSplitInputMode] = useState<"percent" | "nominal">("percent");
  const [nominalDrafts, setNominalDrafts] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (wallets.length > 0 && !wallets.some((w) => w.id === selectedWalletId)) {
      setSelectedWalletId(wallets.find((w) => w.id === "w_bank")?.id ?? wallets[0].id);
    }
  }, [wallets, selectedWalletId]);

  const allowanceAmount = useMemo(
    () => parseIDRInput(allowanceInput),
    [allowanceInput]
  );

  const pctCheck = useMemo(
    () => validatePercentages(buckets.map((b) => percentages[b.id] ?? 0)),
    [buckets, percentages]
  );

  const previewAllocations = useMemo(
    () =>
      allocateByPercentage(
        allowanceAmount,
        buckets.map((b) => ({ id: b.id, percentage: percentages[b.id] ?? 0 }))
      ),
    [allowanceAmount, buckets, percentages]
  );

  const activeAccountLabel = useMemo(() => {
    if (useCustomBank) return customBankName.trim() || "Custom Bank";
    return wallets.find((w) => w.id === selectedWalletId)?.name ?? "Bank Debit";
  }, [useCustomBank, customBankName, wallets, selectedWalletId]);

  const applyPreset = (splits: number[]) => {
    const next: Record<string, number> = {};
    buckets.forEach((b, idx) => {
      next[b.id] = splits[idx] ?? 0;
    });
    setPercentages(next);
    if (splitInputMode === "nominal") {
      const allocs = allocateByPercentage(
        allowanceAmount,
        buckets.map((b) => ({ id: b.id, percentage: next[b.id] ?? 0 }))
      );
      const nextNom: Record<string, string> = {};
      for (const b of buckets) {
        nextNom[b.id] = String(allocs[b.id] ?? 0);
      }
      setNominalDrafts(nextNom);
    }
  };

  const handleAllowanceTextChange = (rawText: string) => {
    setAllowanceInput(rawText);
    if (splitInputMode === "nominal") {
      const nextAllowance = parseIDRInput(rawText);
      const items = buckets.map((b) => ({
        id: b.id,
        amount: parseIDRInput(nominalDrafts[b.id] ?? ""),
      }));
      setPercentages(nominalsToPercentages(items, nextAllowance));
    }
  };

  const switchSplitMode = (mode: "percent" | "nominal") => {
    if (mode === splitInputMode) return;
    if (mode === "nominal") {
      const nextNom: Record<string, string> = {};
      for (const b of buckets) {
        nextNom[b.id] = String(previewAllocations[b.id] ?? 0);
      }
      setNominalDrafts(nextNom);
    }
    setSplitInputMode(mode);
  };

  const updateBucketNominal = (bucketId: string, rawVal: string) => {
    const nextDrafts = { ...nominalDrafts, [bucketId]: rawVal };
    setNominalDrafts(nextDrafts);
    const items = buckets.map((b) => ({
      id: b.id,
      amount: parseIDRInput(nextDrafts[b.id] ?? ""),
    }));
    setPercentages(nominalsToPercentages(items, allowanceAmount));
  };

  const nominalAssignedTotal = useMemo(
    () =>
      buckets.reduce(
        (sum, b) => sum + parseIDRInput(nominalDrafts[b.id] ?? ""),
        0
      ),
    [buckets, nominalDrafts]
  );

  const handleStart = async () => {
    if (allowanceAmount <= 0 || !pctCheck.isValid) return;
    if (useCustomBank && !customBankName.trim()) return;
    setSaving(true);
    try {
      const cycle = getCycleWindow(new Date(), cycleType, paydayDay);
      await completeOnboarding({
        monthlyAllowance: allowanceAmount,
        cycleType,
        paydayDay,
        bucketPercentages: percentages,
        cycleKey: cycle.cycleKey,
        allowanceWalletId: useCustomBank ? undefined : selectedWalletId,
        customWalletName: useCustomBank ? customBankName.trim() : undefined,
        creditAllowanceToWallet: creditToWallet,
      });
      onCompleted();
    } finally {
      setSaving(false);
    }
  };

  return (
    <ElasticScrollContainer className="app-scroll-shell safe-top-pad mx-auto flex w-full max-w-md flex-col justify-between bg-canvas px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div className="space-y-6 pt-2">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-primary">
            <AlokasiLogo size={18} />
            <span>Alokasi</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-balance text-foreground">
            Partition your monthly allowance by percentage
          </h1>
          <p className="text-sm text-muted text-pretty">
            Set your IDR allowance, choose where it sits, and split it into clean envelopes. Everything stays private and offline on your device.
          </p>
        </div>

        <Card className="space-y-4 p-4">
          <div className="flex items-center justify-between">
            <label
              htmlFor="onboarding-allowance"
              className="text-xs font-semibold uppercase tracking-wider text-muted"
            >
              Allowance Amount (IDR)
            </label>
            <span className="text-xs font-medium text-primary tabular-nums">
              {formatIDR(allowanceAmount)}
            </span>
          </div>

          <div className="flex items-center gap-2 rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 focus-within:border-primary">
            <span className="text-sm font-semibold text-muted">Rp</span>
            <input
              id="onboarding-allowance"
              type="text"
              inputMode="numeric"
              value={allowanceInput}
              onChange={(e) => handleAllowanceTextChange(e.target.value)}
              placeholder="3000000"
              className="w-full bg-transparent text-xl font-bold tracking-tight text-foreground outline-none tabular-nums"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            {ALLOWANCE_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() =>
                  handleAllowanceTextChange(
                    new Intl.NumberFormat("id-ID").format(preset)
                  )
                }
                className={cn(
                  "rounded-full border px-3 py-1.5 text-xs font-medium tabular-nums transition-colors duration-150 cursor-pointer",
                  allowanceAmount === preset
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-surface-high text-muted hover:text-foreground"
                )}
              >
                {formatIDR(preset, { compact: true })}
              </button>
            ))}
          </div>
        </Card>

        {/* Allowance Bank / Account Selection */}
        <Card className="space-y-3.5 p-4">
          <span className="block text-xs font-semibold uppercase tracking-wider text-muted">
            Which Bank or Account Holds This?
          </span>

          <div className="flex flex-wrap gap-2">
            {wallets.map((w) => {
              const active = !useCustomBank && selectedWalletId === w.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => {
                    setUseCustomBank(false);
                    setSelectedWalletId(w.id);
                  }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                    active
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border bg-surface-high text-muted hover:text-foreground"
                  )}
                >
                  <Icon name={w.icon} size={15} />
                  <span>{w.name}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setUseCustomBank(true)}
              className={cn(
                "inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                useCustomBank
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-border bg-surface-high text-muted hover:text-foreground"
              )}
            >
              <Icon name="add" size={15} />
              <span>Custom Bank</span>
            </button>
          </div>

          {useCustomBank && (
            <input
              type="text"
              value={customBankName}
              onChange={(e) => setCustomBankName(e.target.value)}
              placeholder="e.g., BCA, Mandiri, SeaBank, GoPay"
              className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm text-foreground outline-none focus:border-primary"
            />
          )}

          <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface-high px-3.5 py-2.5">
            <div className="min-w-0">
              <p className="text-xs font-medium text-foreground">
                Credit starting balance automatically
              </p>
              <p className="truncate text-[11px] text-muted tabular-nums">
                {creditToWallet
                  ? `${formatIDR(allowanceAmount, { compact: true })} -> ${activeAccountLabel}`
                  : "Keep wallet starting balance at Rp 0"}
              </p>
            </div>
            <Switch.Root
              checked={creditToWallet}
              onCheckedChange={setCreditToWallet}
              className="relative h-7 w-12 shrink-0 rounded-full border border-border bg-surface-highest data-[state=checked]:border-primary data-[state=checked]:bg-primary cursor-pointer"
            >
              <Switch.Thumb className="block size-5 translate-x-1 rounded-full bg-foreground transition-transform duration-150 data-[state=checked]:translate-x-6 data-[state=checked]:bg-on-primary" />
            </Switch.Root>
          </div>
        </Card>

        <Card className="space-y-4 p-4">
          <span className="block text-xs font-semibold uppercase tracking-wider text-muted">
            Allowance Cycle
          </span>

          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: "monthly", label: "Monthly" },
                { id: "biweekly", label: "Bi-weekly" },
                { id: "weekly", label: "Weekly" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setCycleType(opt.id)}
                className={cn(
                  "min-h-[40px] rounded-2xl border text-xs font-medium transition-colors duration-150 cursor-pointer",
                  cycleType === opt.id
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-surface-high text-muted hover:text-foreground"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {cycleType === "monthly" && (
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface-high px-3.5 py-2.5">
              <div>
                <p className="text-sm font-medium text-foreground">Payday Date</p>
                <p className="text-xs text-muted">Day of month your allowance resets</p>
              </div>
              <NumericInput
                min={1}
                max={31}
                emptyFallback={1}
                value={paydayDay}
                onValueChange={setPaydayDay}
                aria-label="Payday Date"
                className="w-16 rounded-xl border border-border bg-surface px-2 py-1.5 text-center text-sm font-semibold text-foreground tabular-nums outline-none focus:border-primary"
              />
            </div>
          )}
        </Card>

        <Card className="space-y-4 p-4">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Allocation Split
            </span>
            <div className="flex items-center gap-2">
              <div className="inline-flex rounded-full border border-border bg-surface-high p-0.5 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => switchSplitMode("percent")}
                  className={cn(
                    "rounded-full px-2.5 py-1 transition-colors cursor-pointer",
                    splitInputMode === "percent"
                      ? "bg-primary text-on-primary font-semibold"
                      : "text-muted hover:text-foreground"
                  )}
                >
                  By %
                </button>
                <button
                  type="button"
                  onClick={() => switchSplitMode("nominal")}
                  className={cn(
                    "rounded-full px-2.5 py-1 transition-colors cursor-pointer",
                    splitInputMode === "nominal"
                      ? "bg-primary text-on-primary font-semibold"
                      : "text-muted hover:text-foreground"
                  )}
                >
                  By Nominal (Rp)
                </button>
              </div>
              <span
                className={cn(
                  "text-xs font-semibold tabular-nums",
                  pctCheck.isValid ? "text-primary" : "text-danger"
                )}
              >
                {pctCheck.sum}%
              </span>
            </div>
          </div>

          {splitInputMode === "nominal" && (
            <div className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3 py-2 text-xs tabular-nums">
              <span className="text-muted">Assigned Nominal</span>
              <span
                className={cn(
                  "font-semibold",
                  nominalAssignedTotal === allowanceAmount
                    ? "text-primary"
                    : "text-warning"
                )}
              >
                {formatIDR(nominalAssignedTotal, { compact: true })} /{" "}
                {formatIDR(allowanceAmount, { compact: true })}
              </span>
            </div>
          )}

          <div className="flex flex-wrap gap-2">
            {ALLOCATION_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => applyPreset(preset.splits)}
                className="rounded-full border border-border bg-surface-high px-3 py-1.5 text-xs font-medium text-foreground hover:border-primary/50 cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="space-y-2.5">
            {buckets.map((bucket) => {
              const token = BUCKET_COLOR_TOKENS[bucket.color];
              const pct = percentages[bucket.id] ?? 0;
              const currentNominal = parseIDRInput(nominalDrafts[bucket.id] ?? "");
              const remainingNominal = Math.max(
                0,
                allowanceAmount - (nominalAssignedTotal - currentNominal)
              );

              return (
                <div
                  key={bucket.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-surface-high px-3 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <div
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-xl",
                        token.bgSoft
                      )}
                    >
                      <Icon name={bucket.icon} size={18} className={token.text} />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-foreground">
                        {bucket.name}
                      </p>
                      <p className="text-xs text-muted tabular-nums">
                        {splitInputMode === "nominal"
                          ? `Converted: ${pct}%`
                          : formatIDR(previewAllocations[bucket.id] ?? 0)}
                      </p>
                    </div>
                  </div>

                  {splitInputMode === "nominal" ? (
                    <div className="flex items-center gap-1.5">
                      {remainingNominal > 0 && remainingNominal !== currentNominal && (
                        <button
                          type="button"
                          onClick={() =>
                            updateBucketNominal(bucket.id, String(remainingNominal))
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
                        onChange={(e) => updateBucketNominal(bucket.id, e.target.value)}
                        placeholder="0"
                        className="w-28 rounded-xl border border-border bg-surface px-2.5 py-1 text-right text-xs font-semibold text-foreground tabular-nums outline-none focus:border-primary"
                      />
                    </div>
                  ) : (
                    <div className="flex items-center gap-1">
                      <NumericInput
                        min={0}
                        max={100}
                        allowDecimal
                        emptyFallback={0}
                        value={pct}
                        onValueChange={(nextPct) =>
                          setPercentages((prev) => ({
                            ...prev,
                            [bucket.id]: nextPct,
                          }))
                        }
                        aria-label={`${bucket.name} percentage`}
                        className="w-16 rounded-xl border border-border bg-surface px-2 py-1 text-right text-sm font-semibold text-foreground tabular-nums outline-none focus:border-primary"
                      />
                      <span className="text-xs font-medium text-muted">%</span>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      </div>

      <div className="pt-6">
        <Button
          size="lg"
          className="w-full"
          disabled={
            saving ||
            allowanceAmount <= 0 ||
            !pctCheck.isValid ||
            (useCustomBank && !customBankName.trim())
          }
          onClick={handleStart}
        >
          <span>{saving ? "Setting up..." : "Start Tracking"}</span>
          <Icon name="arrow_forward" size={18} />
        </Button>
      </div>
    </ElasticScrollContainer>
  );
}
