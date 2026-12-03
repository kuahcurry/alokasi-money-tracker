import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import {
  applyCycleRollover,
  contributeToGoal,
  updateSettings,
} from "@/db/actions";
import type { SavingsGoal } from "@/db/types";
import type { CycleSummary } from "@/lib/allocator";
import { formatIDR } from "@/lib/currency";
import { triggerHaptic } from "@/lib/haptics";
import { t, type AppLanguage } from "@/lib/i18n";
import { BUCKET_COLOR_TOKENS } from "@/lib/tokens";
import { cn } from "@/lib/utils";

interface CycleRecapSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  prevSummary: CycleSummary | null;
  currentCycleKey: string;
  savingsGoals: SavingsGoal[];
  masked: boolean;
  language?: AppLanguage;
  onCompleted: (msg: string, celebrate?: boolean) => void;
}

export function CycleRecapSheet({
  open,
  onOpenChange,
  prevSummary,
  currentCycleKey,
  savingsGoals,
  masked,
  language,
  onCompleted,
}: CycleRecapSheetProps) {
  const [selectedGoalId, setSelectedGoalId] = useState<string>(
    savingsGoals[0]?.id ?? ""
  );
  const [applying, setApplying] = useState(false);

  if (!open || !prevSummary) return null;

  const positiveUnspent = prevSummary.bucketStats.reduce(
    (sum, s) => sum + Math.max(0, s.remaining),
    0
  );

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t(language, "recap.title")}
      description={`${prevSummary.cycle.label} closing summary`}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2.5 rounded-2xl border border-border bg-surface-high p-3.5 text-xs tabular-nums">
          <div>
            <p className="text-muted">Total Spent</p>
            <p className="mt-0.5 text-base font-bold text-foreground">
              {formatIDR(prevSummary.totalSpent, { compact: true, masked })}
            </p>
          </div>
          <div className="text-right">
            <p className="text-muted">Unspent / Saved</p>
            <p className="mt-0.5 text-base font-bold text-primary">
              {formatIDR(positiveUnspent, { compact: true, masked })}
            </p>
          </div>
        </div>

        <div className="space-y-2">
          {prevSummary.bucketStats.map((stat) => {
            const token = BUCKET_COLOR_TOKENS[stat.bucket.color];
            return (
              <div
                key={stat.bucket.id}
                className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-xs tabular-nums"
              >
                <div className="flex items-center gap-2">
                  <Icon name={stat.bucket.icon} size={16} className={token.text} />
                  <span className="font-semibold text-foreground">
                    {stat.bucket.name}
                  </span>
                </div>
                <span
                  className={cn(
                    "font-semibold",
                    stat.remaining < 0 ? "text-danger" : "text-primary"
                  )}
                >
                  {formatIDR(stat.remaining, { compact: true, signed: true, masked })}
                </span>
              </div>
            );
          })}
        </div>

        {savingsGoals.length > 0 && positiveUnspent > 0 && (
          <div className="space-y-2">
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted">
              Credit swept savings to a Goal (optional)
            </span>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setSelectedGoalId("")}
                className={cn(
                  "rounded-full border px-3 py-1 text-xs font-medium cursor-pointer",
                  !selectedGoalId
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-surface-high text-muted"
                )}
              >
                Bucket Only
              </button>
              {savingsGoals.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => setSelectedGoalId(g.id)}
                  className={cn(
                    "rounded-full border px-3 py-1 text-xs font-medium cursor-pointer",
                    selectedGoalId === g.id
                      ? "border-primary bg-primary/15 text-primary"
                      : "border-border bg-surface-high text-muted"
                  )}
                >
                  {g.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-2 pt-1">
          <Button
            variant="primary"
            className="w-full"
            disabled={applying}
            onClick={async () => {
              setApplying(true);
              try {
                const { sweptTotal } = await applyCycleRollover(
                  prevSummary,
                  currentCycleKey
                );
                const creditAmount = sweptTotal > 0 ? sweptTotal : positiveUnspent;
                if (selectedGoalId && creditAmount > 0) {
                  await contributeToGoal(selectedGoalId, creditAmount);
                }
                void triggerHaptic("success");
                onOpenChange(false);
                onCompleted(
                  creditAmount > 0
                    ? `Cycle closed! Swept ${formatIDR(creditAmount, { compact: true })}`
                    : "Cycle rollover applied",
                  creditAmount > 0
                );
              } finally {
                setApplying(false);
              }
            }}
          >
            <Icon name="task_alt" size={18} />
            <span>{t(language, "recap.apply")}</span>
          </Button>

          <Button
            variant="ghost"
            size="sm"
            className="w-full"
            onClick={async () => {
              await updateSettings({ lastActiveCycleKey: currentCycleKey });
              onOpenChange(false);
              onCompleted("Cycle recap dismissed");
            }}
          >
            <span>{t(language, "recap.skip")}</span>
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
