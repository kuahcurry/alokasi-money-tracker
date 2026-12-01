import { useState } from "react";
import type { DonutSlice } from "@/lib/analytics";
import { formatIDR } from "@/lib/currency";
import { BUCKET_COLOR_TOKENS } from "@/lib/tokens";
import { cn } from "@/lib/utils";

interface DonutChartProps {
  totalSpent: number;
  slices: DonutSlice[];
  masked: boolean;
}

const SIZE = 180;
const CENTER = SIZE / 2;
const RADIUS = 64;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function DonutChart({ totalSpent, slices, masked }: DonutChartProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selectedSlice = slices.find((s) => s.bucketId === selectedId) ?? null;

  let cumulativeOffset = 0;
  const segments = slices.map((slice) => {
    const rawLen = totalSpent > 0 ? (slice.amount / totalSpent) * CIRCUMFERENCE : 0;
    const gap = slices.length > 1 ? Math.min(4, rawLen * 0.15) : 0;
    const dashLen = Math.max(0, rawLen - gap);
    const offset = -cumulativeOffset;
    cumulativeOffset += rawLen;
    return {
      ...slice,
      dashArray: `${dashLen} ${CIRCUMFERENCE - dashLen}`,
      dashOffset: offset,
    };
  });

  return (
    <div className="space-y-4">
      <div className="relative mx-auto flex size-[180px] items-center justify-center">
        <svg
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          className="size-full -rotate-90"
          role="img"
          aria-label="Spending breakdown by bucket"
        >
          <circle
            cx={CENTER}
            cy={CENTER}
            r={RADIUS}
            fill="none"
            stroke="var(--surface-highest)"
            strokeWidth={20}
          />
          {segments.map((seg) => {
            const isSelected = selectedId === seg.bucketId;
            const dimmed = selectedId !== null && !isSelected;
            return (
              <circle
                key={seg.bucketId}
                cx={CENTER}
                cy={CENTER}
                r={RADIUS}
                fill="none"
                stroke={seg.hex}
                strokeWidth={isSelected ? 24 : 20}
                strokeDasharray={seg.dashArray}
                strokeDashoffset={seg.dashOffset}
                strokeLinecap="butt"
                opacity={dimmed ? 0.35 : 1}
                className="transition-[opacity,stroke-width] duration-150 cursor-pointer"
                onClick={() =>
                  setSelectedId((prev) =>
                    prev === seg.bucketId ? null : seg.bucketId
                  )
                }
              />
            );
          })}
        </svg>

        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
          <span className="truncate max-w-full text-[11px] font-medium uppercase tracking-wider text-muted">
            {selectedSlice ? selectedSlice.name : "Total Spent"}
          </span>
          <span className="mt-0.5 text-base font-bold text-foreground tabular-nums">
            {formatIDR(selectedSlice ? selectedSlice.amount : totalSpent, {
              compact: true,
              masked,
            })}
          </span>
          {selectedSlice && (
            <span className="text-[11px] font-semibold text-primary tabular-nums">
              {selectedSlice.pct}%
            </span>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        {slices.map((slice) => {
          const token = BUCKET_COLOR_TOKENS[slice.color];
          const active = selectedId === slice.bucketId;
          return (
            <button
              key={slice.bucketId}
              type="button"
              onClick={() =>
                setSelectedId((prev) =>
                  prev === slice.bucketId ? null : slice.bucketId
                )
              }
              className={cn(
                "flex w-full items-center justify-between rounded-2xl border px-3 py-2 text-xs transition-colors cursor-pointer",
                active
                  ? cn(token.border, token.bgSoft)
                  : "border-border bg-surface-high"
              )}
            >
              <div className="flex items-center gap-2">
                <span className={cn("size-2.5 rounded-full", token.bgSolid)} />
                <span className="font-semibold text-foreground">{slice.name}</span>
              </div>
              <div className="flex items-center gap-3 tabular-nums">
                <span className="text-muted">
                  {formatIDR(slice.amount, { compact: true, masked })}
                </span>
                <span className="w-11 text-right font-semibold text-foreground">
                  {slice.pct}%
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
