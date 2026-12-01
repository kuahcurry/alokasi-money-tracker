import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { completeOnboarding } from "@/db/actions";
import type { Bucket, CycleType } from "@/db/types";
import { allocateByPercentage, validatePercentages } from "@/lib/allocator";
import { formatIDR, parseIDRInput } from "@/lib/currency";
import { getCycleWindow } from "@/lib/cycle";
import { ALLOCATION_PRESETS, BUCKET_COLOR_TOKENS } from "@/lib/tokens";
import { cn } from "@/lib/utils";

interface OnboardingViewProps {
  buckets: Bucket[];
  onCompleted: () => void;
}

const ALLOWANCE_PRESETS = [1_500_000, 3_000_000, 5_000_000, 7_500_000];

export function OnboardingView({ buckets, onCompleted }: OnboardingViewProps) {
  const [allowanceInput, setAllowanceInput] = useState("3.000.000");
  const [cycleType, setCycleType] = useState<CycleType>("monthly");
  const [paydayDay, setPaydayDay] = useState(1);
  const [percentages, setPercentages] = useState<Record<string, number>>(() => {
    const initial: Record<string, number> = {};
    for (const b of buckets) {
      initial[b.id] = b.percentage;
    }
    return initial;
  });
  const [saving, setSaving] = useState(false);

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

  const applyPreset = (splits: number[]) => {
    const next: Record<string, number> = {};
    buckets.forEach((b, idx) => {
      next[b.id] = splits[idx] ?? 0;
    });
    setPercentages(next);
  };

  const handleStart = async () => {
    if (allowanceAmount <= 0 || !pctCheck.isValid) return;
    setSaving(true);
    try {
      const cycle = getCycleWindow(new Date(), cycleType, paydayDay);
      await completeOnboarding({
        monthlyAllowance: allowanceAmount,
        cycleType,
        paydayDay,
        bucketPercentages: percentages,
        cycleKey: cycle.cycleKey,
      });
      onCompleted();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-between bg-canvas px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-8">
      <div className="space-y-6">
        <div className="space-y-2">
          <div className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-primary">
            <Icon name="pie_chart" size={16} filled />
            <span>Alokasi</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-balance text-foreground">
            Partition your monthly allowance by percentage
          </h1>
          <p className="text-sm text-muted text-pretty">
            Set your IDR allowance, pick your payday cycle, and split it into clean envelopes. Everything stays private and offline on your device.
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
              onChange={(e) => setAllowanceInput(e.target.value)}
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
                  setAllowanceInput(new Intl.NumberFormat("id-ID").format(preset))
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
              <input
                type="number"
                min={1}
                max={31}
                value={paydayDay}
                onChange={(e) =>
                  setPaydayDay(Math.max(1, Math.min(31, Number(e.target.value) || 1)))
                }
                className="w-16 rounded-xl border border-border bg-surface px-2 py-1.5 text-center text-sm font-semibold text-foreground tabular-nums outline-none focus:border-primary"
              />
            </div>
          )}
        </Card>

        <Card className="space-y-4 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted">
              Percentage Split
            </span>
            <span
              className={cn(
                "text-xs font-semibold tabular-nums",
                pctCheck.isValid ? "text-primary" : "text-danger"
              )}
            >
              Total {pctCheck.sum}%
            </span>
          </div>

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
                        {formatIDR(previewAllocations[bucket.id] ?? 0)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1">
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={pct}
                      onChange={(e) =>
                        setPercentages((prev) => ({
                          ...prev,
                          [bucket.id]: Math.max(
                            0,
                            Math.min(100, Number(e.target.value) || 0)
                          ),
                        }))
                      }
                      className="w-14 rounded-xl border border-border bg-surface px-2 py-1 text-right text-sm font-semibold text-foreground tabular-nums outline-none focus:border-primary"
                    />
                    <span className="text-xs font-medium text-muted">%</span>
                  </div>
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
          disabled={saving || allowanceAmount <= 0 || !pctCheck.isValid}
          onClick={handleStart}
        >
          <span>{saving ? "Setting up..." : "Start Tracking"}</span>
          <Icon name="arrow_forward" size={18} />
        </Button>
      </div>
    </div>
  );
}
