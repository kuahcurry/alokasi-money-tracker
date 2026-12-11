import { useState } from "react";
import type { MonthlyTrendPoint } from "@/lib/analytics";
import { formatIDR } from "@/lib/currency";
import { triggerHaptic } from "@/lib/haptics";
import type { AppLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";

interface TrendBarChartProps {
  points: MonthlyTrendPoint[];
  masked: boolean;
  language?: AppLanguage;
}

export function TrendBarChart({ points, masked, language }: TrendBarChartProps) {
  const isId = language === "id";
  const [selectedKey, setSelectedKey] = useState<string>(
    points[points.length - 1]?.monthKey ?? ""
  );

  const selected =
    points.find((p) => p.monthKey === selectedKey) ?? points[points.length - 1];

  const maxVal = Math.max(
    1,
    ...points.map((p) => Math.max(p.spent, p.allowance))
  );

  const chartHeight = 132;
  const baselineRatio = selected ? Math.min(1, selected.allowance / maxVal) : 0;
  const baselineY = chartHeight - baselineRatio * (chartHeight - 28);

  return (
    <div className="space-y-3">
      {selected && (
        <div className="flex items-center justify-between rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-xs">
          <div>
            <p className="font-semibold text-foreground">{selected.label}</p>
            <p className="text-muted tabular-nums">
              {isId ? "Belanja" : "Spent"}{" "}
              <strong className="text-foreground">
                {formatIDR(selected.spent, { compact: false, masked })}
              </strong>
            </p>
          </div>
          <div className="text-right tabular-nums">
            <p
              className={cn(
                "font-semibold",
                selected.netSaved >= 0 ? "text-primary" : "text-danger"
              )}
            >
              {selected.netSaved >= 0
                ? isId
                  ? "Sisa "
                  : "Saved "
                : isId
                  ? "Lewat "
                  : "Over "}
              {formatIDR(Math.abs(selected.netSaved), { compact: true, masked })}
            </p>
            <p className="text-muted">
              {isId ? "Rasio tabungan" : "Savings rate"} {selected.savingsRatePct}%
            </p>
          </div>
        </div>
      )}

      <div className="relative pt-3">
        <div
          className="pointer-events-none absolute inset-x-0 border-t border-dashed border-muted/40"
          style={{ top: `${baselineY + 12}px` }}
        />

        <div
          className="grid grid-cols-6 items-end gap-2"
          style={{ height: `${chartHeight}px` }}
        >
          {points.map((pt) => {
            const barHeight =
              pt.spent > 0
                ? Math.max(6, Math.round((pt.spent / maxVal) * (chartHeight - 38)))
                : 4;
            const active = pt.monthKey === selected?.monthKey;
            const overCap = pt.spent > pt.allowance && pt.allowance > 0;

            return (
              <button
                key={pt.monthKey}
                type="button"
                onClick={() => {
                  void triggerHaptic("light");
                  setSelectedKey(pt.monthKey);
                }}
                className="flex h-full flex-col items-center justify-end gap-1.5 cursor-pointer"
              >
                {active && (
                  <span className="animate-pop-origin whitespace-nowrap rounded-full bg-foreground px-1.5 py-0.5 text-[9px] font-bold text-canvas tabular-nums shadow-xs">
                    {formatIDR(pt.spent, { compact: true, masked })}
                  </span>
                )}
                <div
                  style={{ height: `${barHeight}px` }}
                  className={cn(
                    "w-full max-w-[28px] rounded-t-lg transition-all duration-150",
                    overCap ? "bg-warning" : "bg-primary",
                    active
                      ? "opacity-100 ring-2 ring-foreground/20"
                      : "opacity-45 hover:opacity-75"
                  )}
                />
                <span
                  className={cn(
                    "text-[11px] font-medium",
                    active ? "text-foreground font-semibold" : "text-muted"
                  )}
                >
                  {pt.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
