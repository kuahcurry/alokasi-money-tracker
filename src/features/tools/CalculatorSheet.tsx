import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { SlidingSegmentedControl } from "@/components/ui/SlidingSegmentedControl";
import type { CycleSummary } from "@/lib/allocator";
import {
  computeBudgetReversePlan,
  computeGoalPace,
  computeTaxAndDiscount,
  evaluateMoneyExpression,
} from "@/lib/calculator";
import { formatIDR, parseIDRInput } from "@/lib/currency";
import { triggerHaptic } from "@/lib/haptics";
import { t, type AppLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface CalculatorSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  summary: CycleSummary;
  language?: AppLanguage;
  onSendToQuickLog: (amount: number, note?: string) => void;
}

type CalcTab = "quick" | "tax" | "planner";

const CALC_KEYS = [
  "7",
  "8",
  "9",
  "÷",
  "4",
  "5",
  "6",
  "×",
  "1",
  "2",
  "3",
  "-",
  "0",
  "rb",
  "jt",
  "+",
] as const;

export function CalculatorSheet({
  open,
  onOpenChange,
  summary,
  language,
  onSendToQuickLog,
}: CalculatorSheetProps) {
  const [tab, setTab] = useState<CalcTab>("quick");

  // Quick Calc state
  const [expr, setExpr] = useState("");
  const [calcNote, setCalcNote] = useState("");

  // Tax & Discount state
  const [subtotalRaw, setSubtotalRaw] = useState("");
  const [discountPct, setDiscountPct] = useState(0);
  const [discountCapRaw, setDiscountCapRaw] = useState("");
  const [servicePct, setServicePct] = useState(5);
  const [taxPct, setTaxPct] = useState(10);

  // Reverse Planner state
  const [dailyRaw, setDailyRaw] = useState("");
  const [planDays, setPlanDays] = useState(summary.cycle.totalDays || 30);
  const [goalTargetRaw, setGoalTargetRaw] = useState("");
  const [goalMonths, setGoalMonths] = useState(6);

  const quickResult = useMemo(() => evaluateMoneyExpression(expr), [expr]);

  const taxBreakdown = useMemo(
    () =>
      computeTaxAndDiscount({
        subtotal: parseIDRInput(subtotalRaw),
        discountPct,
        discountCap: parseIDRInput(discountCapRaw),
        servicePct,
        taxPct,
      }),
    [subtotalRaw, discountPct, discountCapRaw, servicePct, taxPct]
  );

  const reversePlan = useMemo(
    () =>
      computeBudgetReversePlan({
        dailyAmount: parseIDRInput(dailyRaw),
        daysPerCycle: planDays,
        allowance: summary.distributableAllowance,
      }),
    [dailyRaw, planDays, summary.distributableAllowance]
  );

  const goalPace = useMemo(
    () =>
      computeGoalPace({
        targetAmount: parseIDRInput(goalTargetRaw),
        months: goalMonths,
      }),
    [goalTargetRaw, goalMonths]
  );

  const pressKey = (key: string) => {
    void triggerHaptic("light");
    if (key === "C") {
      setExpr("");
      return;
    }
    if (key === "backspace") {
      setExpr((prev) => prev.slice(0, -1));
      return;
    }
    setExpr((prev) => `${prev}${key}`);
  };

  if (!open) return null;

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t(language, "tools.calculator")}
      description="IDR expression math, dining PB1 tax & budget planner"
    >
      <div className="space-y-4">
        <SlidingSegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { id: "quick", label: t(language, "calc.quick") },
            { id: "tax", label: t(language, "calc.tax") },
            { id: "planner", label: t(language, "calc.planner") },
          ]}
        />

        {tab === "quick" && (
          <div className="space-y-3">
            <div className="rounded-3xl border border-border bg-surface-high p-3.5 text-right">
              <input
                type="text"
                value={expr}
                onChange={(e) => setExpr(e.target.value)}
                placeholder="e.g. 45rb * 3 + 12rb"
                className="w-full bg-transparent text-right text-sm text-muted outline-none tabular-nums"
              />
              <p
                className={cn(
                  "mt-1 text-2xl font-bold tracking-tight tabular-nums",
                  quickResult.value !== null && quickResult.value > 0
                    ? "text-foreground"
                    : "text-muted"
                )}
              >
                {quickResult.value !== null
                  ? formatIDR(quickResult.value)
                  : quickResult.error || "Rp 0"}
              </p>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {CALC_KEYS.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => pressKey(key)}
                  className={cn(
                    "flex h-11 items-center justify-center rounded-2xl border border-border bg-surface-high text-sm font-semibold tabular-nums transition-transform active:scale-95 cursor-pointer",
                    ["÷", "×", "-", "+"].includes(key)
                      ? "text-primary"
                      : key === "rb" || key === "jt"
                        ? "text-info"
                        : "text-foreground"
                  )}
                >
                  {key}
                </button>
              ))}
              <button
                type="button"
                onClick={() => pressKey("(")}
                className="flex h-10 items-center justify-center rounded-2xl border border-border bg-surface-high text-xs font-semibold text-muted active:scale-95 cursor-pointer"
              >
                (
              </button>
              <button
                type="button"
                onClick={() => pressKey(")")}
                className="flex h-10 items-center justify-center rounded-2xl border border-border bg-surface-high text-xs font-semibold text-muted active:scale-95 cursor-pointer"
              >
                )
              </button>
              <button
                type="button"
                onClick={() => pressKey("C")}
                className="flex h-10 items-center justify-center rounded-2xl border border-border bg-surface-high text-xs font-semibold text-warning active:scale-95 cursor-pointer"
              >
                CLR
              </button>
              <button
                type="button"
                onClick={() => pressKey("backspace")}
                className="flex h-10 items-center justify-center rounded-2xl border border-border bg-surface-high text-muted active:scale-95 cursor-pointer"
              >
                <Icon name="backspace" size={18} />
              </button>
            </div>

            <input
              type="text"
              value={calcNote}
              onChange={(e) => setCalcNote(e.target.value)}
              placeholder="Optional note when logging (e.g., GrabFood)"
              className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-xs text-foreground outline-none focus:border-primary"
            />

            <Button
              variant="primary"
              className="w-full"
              disabled={!quickResult.value || quickResult.value <= 0}
              onClick={() => {
                if (!quickResult.value || quickResult.value <= 0) return;
                const amount = quickResult.value;
                const noteOut = calcNote.trim() || undefined;
                void triggerHaptic("success");
                setExpr("");
                setCalcNote("");
                onOpenChange(false);
                onSendToQuickLog(amount, noteOut);
              }}
            >
              <Icon name="arrow_forward" size={18} />
              <span>{t(language, "calc.sendToLog")}</span>
            </Button>
          </div>
        )}

        {tab === "tax" && (
          <div className="space-y-3">
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                Menu / Cart Subtotal (Rp)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={subtotalRaw}
                onChange={(e) => setSubtotalRaw(e.target.value)}
                placeholder="e.g. 100000"
                className="w-full rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm font-semibold text-foreground tabular-nums outline-none focus:border-primary"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Discount %
                </label>
                <div className="flex flex-wrap gap-1">
                  {[0, 10, 20, 30, 50].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setDiscountPct(pct)}
                      className={cn(
                        "rounded-full border px-2.5 py-1 text-[11px] font-semibold tabular-nums cursor-pointer",
                        discountPct === pct
                          ? "border-primary bg-primary/15 text-primary"
                          : "border-border bg-surface-high text-muted"
                      )}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Max Discount Cap (Rp)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  value={discountCapRaw}
                  onChange={(e) => setDiscountCapRaw(e.target.value)}
                  placeholder="Optional cap"
                  className="w-full rounded-2xl border border-border bg-surface-high px-3 py-1.5 text-xs font-semibold text-foreground tabular-nums outline-none focus:border-primary"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Service Charge
                </span>
                <div className="flex gap-1">
                  {[0, 5, 7].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setServicePct(pct)}
                      className={cn(
                        "flex-1 rounded-xl border py-1.5 text-xs font-semibold tabular-nums cursor-pointer",
                        servicePct === pct
                          ? "border-primary bg-primary/15 text-primary"
                          : "border-border bg-surface-high text-muted"
                      )}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted">
                  Tax (PB1 / PPN)
                </span>
                <div className="flex gap-1">
                  {[0, 10, 11].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => setTaxPct(pct)}
                      className={cn(
                        "flex-1 rounded-xl border py-1.5 text-xs font-semibold tabular-nums cursor-pointer",
                        taxPct === pct
                          ? "border-primary bg-primary/15 text-primary"
                          : "border-border bg-surface-high text-muted"
                      )}
                    >
                      {pct}%
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-1.5 rounded-2xl border border-border bg-surface-high p-3.5 text-xs tabular-nums">
              {taxBreakdown.discountAmount > 0 && (
                <div className="flex justify-between text-primary">
                  <span>Discount</span>
                  <span>-{formatIDR(taxBreakdown.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-muted">
                <span>Service ({servicePct}%)</span>
                <span>{formatIDR(taxBreakdown.serviceAmount)}</span>
              </div>
              <div className="flex justify-between text-muted">
                <span>Tax ({taxPct}%)</span>
                <span>{formatIDR(taxBreakdown.taxAmount)}</span>
              </div>
              <div className="flex items-baseline justify-between border-t border-border pt-2">
                <span className="font-semibold text-foreground">Final Total</span>
                <span className="text-lg font-bold text-primary">
                  {formatIDR(taxBreakdown.finalTotal)}
                </span>
              </div>
            </div>

            <Button
              variant="primary"
              className="w-full"
              disabled={taxBreakdown.finalTotal <= 0}
              onClick={() => {
                void triggerHaptic("success");
                onOpenChange(false);
                onSendToQuickLog(taxBreakdown.finalTotal);
              }}
            >
              <Icon name="receipt" size={18} />
              <span>{t(language, "calc.sendToLog")}</span>
            </Button>
          </div>
        )}

        {tab === "planner" && (
          <div className="space-y-4">
            <div className="space-y-2.5 rounded-2xl border border-border bg-surface-high p-3.5">
              <p className="text-xs font-semibold text-foreground">
                Daily Spend to Bucket %
              </p>
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2 space-y-1">
                  <label className="text-[10px] uppercase text-muted">
                    Daily Budget (Rp)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={dailyRaw}
                    onChange={(e) => setDailyRaw(e.target.value)}
                    placeholder="e.g. 50000"
                    className="w-full rounded-xl border border-border bg-surface px-3 py-1.5 text-sm font-semibold tabular-nums outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] uppercase text-muted">Days</label>
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={planDays}
                    onChange={(e) =>
                      setPlanDays(Math.max(1, Number(e.target.value) || 30))
                    }
                    className="w-full rounded-xl border border-border bg-surface px-3 py-1.5 text-sm font-semibold tabular-nums outline-none"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between pt-1 text-xs tabular-nums">
                <span className="text-muted">
                  Cycle need: <strong className="text-foreground">{formatIDR(reversePlan.cycleTotal)}</strong>
                </span>
                <span className="rounded-full bg-primary/15 px-2.5 py-0.5 font-bold text-primary">
                  {reversePlan.pctOfAllowance}% of split
                </span>
              </div>
            </div>

            <div className="space-y-2.5 rounded-2xl border border-border bg-surface-high p-3.5">
              <p className="text-xs font-semibold text-foreground">
                Savings Goal Pace
              </p>
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2 space-y-1">
                  <label className="text-[10px] uppercase text-muted">Target (Rp)</label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={goalTargetRaw}
                    onChange={(e) => setGoalTargetRaw(e.target.value)}
                    placeholder="e.g. 3000000"
                    className="w-full rounded-xl border border-border bg-surface px-3 py-1.5 text-sm font-semibold tabular-nums outline-none"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] uppercase text-muted">Months</label>
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={goalMonths}
                    onChange={(e) =>
                      setGoalMonths(Math.max(1, Number(e.target.value) || 1))
                    }
                    className="w-full rounded-xl border border-border bg-surface px-3 py-1.5 text-sm font-semibold tabular-nums outline-none"
                  />
                </div>
              </div>
              <div className="flex items-center justify-between pt-1 text-xs tabular-nums">
                <span className="text-muted">
                  Save <strong className="text-primary">{formatIDR(goalPace.perMonth)}/mo</strong>
                </span>
                <span className="text-muted">
                  ({formatIDR(goalPace.perDay, { compact: true })}/day)
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </Sheet>
  );
}
