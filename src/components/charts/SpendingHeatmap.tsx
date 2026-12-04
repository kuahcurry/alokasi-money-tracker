import { useMemo, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import type { NoSpendDay, Transaction } from "@/db/types";
import { computeDailySpendMap, type DailySpendCell } from "@/lib/analytics";
import { formatIDR } from "@/lib/currency";
import { t, type AppLanguage } from "@/lib/i18n";
import { cn, formatShortDate } from "@/lib/utils";

interface SpendingHeatmapProps {
  transactions: Transaction[];
  noSpendDays: NoSpendDay[];
  masked: boolean;
  language?: AppLanguage;
  onSelectDate?: (dateISO: string) => void;
}

const WEEKDAYS_EN = ["M", "T", "W", "T", "F", "S", "S"];
const WEEKDAYS_ID = ["S", "S", "R", "K", "J", "S", "M"];

const INTENSITY_CLASSES: Record<DailySpendCell["intensity"], string> = {
  0: "bg-surface-high text-muted border-border/60",
  1: "bg-primary/15 text-foreground border-primary/25",
  2: "bg-info/20 text-foreground border-info/35",
  3: "bg-warning/25 text-foreground border-warning/40",
  4: "bg-danger/25 text-foreground border-danger/45",
};

export function SpendingHeatmap({
  transactions,
  noSpendDays,
  masked,
  language,
  onSelectDate,
}: SpendingHeatmapProps) {
  const weekdays = language === "id" ? WEEKDAYS_ID : WEEKDAYS_EN;
  const now = new Date();
  const [cursor, setCursor] = useState({
    year: now.getFullYear(),
    monthIndex: now.getMonth(),
  });
  const [selectedCell, setSelectedCell] = useState<DailySpendCell | null>(null);

  const noSpendSet = useMemo(
    () => new Set(noSpendDays.map((d) => d.date)),
    [noSpendDays]
  );

  const monthMap = useMemo(
    () =>
      computeDailySpendMap(
        transactions,
        noSpendSet,
        cursor.year,
        cursor.monthIndex
      ),
    [transactions, noSpendSet, cursor.year, cursor.monthIndex]
  );

  const shiftMonth = (delta: number) => {
    const dt = new Date(cursor.year, cursor.monthIndex + delta, 1);
    setCursor({ year: dt.getFullYear(), monthIndex: dt.getMonth() });
    setSelectedCell(null);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <button
          type="button"
          aria-label="Previous month"
          onClick={() => shiftMonth(-1)}
          className="inline-flex size-8 items-center justify-center rounded-full border border-border bg-surface-high text-muted hover:text-foreground cursor-pointer"
        >
          <Icon name="chevron_left" size={18} />
        </button>
        <div className="text-center">
          <p className="text-sm font-semibold text-foreground">{monthMap.monthLabel}</p>
          <p className="text-[11px] text-muted tabular-nums">
            Total: {formatIDR(monthMap.totalMonthSpent, { compact: true, masked })}
          </p>
        </div>
        <button
          type="button"
          aria-label="Next month"
          onClick={() => shiftMonth(1)}
          className="inline-flex size-8 items-center justify-center rounded-full border border-border bg-surface-high text-muted hover:text-foreground cursor-pointer"
        >
          <Icon name="chevron_right" size={18} />
        </button>
      </div>

      <div className="grid grid-cols-7 gap-1.5 text-center">
        {weekdays.map((wd, idx) => (
          <span key={idx} className="text-[10px] font-semibold text-muted">
            {wd}
          </span>
        ))}

        {Array.from({ length: monthMap.leadingEmptySlots }).map((_, idx) => (
          <div key={`empty_${idx}`} className="aspect-square" />
        ))}

        {monthMap.days.map((cell) => {
          const isSelected = selectedCell?.date === cell.date;
          return (
            <button
              key={cell.date}
              type="button"
              onClick={() => setSelectedCell(cell)}
              className={cn(
                "relative flex aspect-square items-center justify-center rounded-xl border text-[11px] font-medium tabular-nums transition-transform duration-100 active:scale-95 cursor-pointer",
                INTENSITY_CLASSES[cell.intensity],
                isSelected && "ring-2 ring-foreground"
              )}
            >
              <span>{cell.day}</span>
              {cell.isNoSpend && (
                <span
                  aria-label="No-spend day"
                  className="absolute bottom-1 size-1 rounded-full bg-primary"
                />
              )}
            </button>
          );
        })}
      </div>

      {selectedCell ? (
        <div className="flex items-center justify-between gap-2 rounded-2xl border border-border bg-surface-high px-3.5 py-2 text-xs tabular-nums">
          <span className="font-medium text-foreground">
            {formatShortDate(selectedCell.date)}
            {selectedCell.isNoSpend ? ` · ${t(language, "home.noSpend")}` : ""}
          </span>
          {selectedCell.txCount > 0 && onSelectDate ? (
            <button
              type="button"
              onClick={() => onSelectDate(selectedCell.date)}
              className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2.5 py-1 font-semibold text-primary transition-colors hover:bg-primary/25 cursor-pointer"
            >
              <span>
                {selectedCell.txCount} tx ·{" "}
                {formatIDR(selectedCell.spent, { masked })}
              </span>
              <Icon name="chevron_right" size={14} />
            </button>
          ) : (
            <span className="text-muted">
              {selectedCell.txCount} tx ·{" "}
              <strong className="text-foreground">
                {formatIDR(selectedCell.spent, { masked })}
              </strong>
            </span>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-between text-[11px] text-muted">
          <span>{t(language, "insights.heatmapHint")}</span>
          <span className="inline-flex items-center gap-1">
            <span className="size-1.5 rounded-full bg-primary" />
            <span>{t(language, "insights.noSpendDay")}</span>
          </span>
        </div>
      )}
    </div>
  );
}
