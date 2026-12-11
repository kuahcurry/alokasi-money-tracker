import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { formatIDR } from "@/lib/currency";
import {
  fetchFxHistory,
  SUPPORTED_FX_CODES,
  type FxHistorySeries,
} from "@/lib/fx";
import { triggerHaptic } from "@/lib/haptics";
import type { AppLanguage } from "@/lib/i18n";
import { cn, formatShortDate } from "@/lib/utils";

interface FxTrendChartProps {
  currentRates: Record<string, number>;
  language?: AppLanguage;
}

const PERIODS: Array<{ days: 7 | 30 | 90; label: string }> = [
  { days: 7, label: "7D" },
  { days: 30, label: "30D" },
  { days: 90, label: "90D" },
];

export function FxTrendChart({ currentRates, language }: FxTrendChartProps) {
  const isId = language === "id";
  const [code, setCode] = useState<string>("USD");
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [series, setSeries] = useState<FxHistorySeries | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setSelectedIdx(null);

    fetchFxHistory(code, days)
      .then((res) => {
        if (!active) return;
        setSeries(res);
      })
      .catch((err) => {
        if (!active) return;
        setSeries(null);
        setError(err instanceof Error ? err.message : "Offline");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [code, days]);

  const points = series?.points ?? [];
  const activePoint =
    selectedIdx !== null && points[selectedIdx]
      ? points[selectedIdx]
      : points.length > 0
        ? points[points.length - 1]
        : null;

  const displayRate = activePoint?.rate ?? currentRates[code] ?? 0;
  const deltaPct = series?.deltaPct ?? 0;
  const isUp = deltaPct > 0;
  const strokeColor = deltaPct >= 0 ? "#10B981" : "#EF4444";

  // SVG coordinates
  const W = 280;
  const H = 96;
  const padX = 8;
  const padY = 10;
  const minVal = series?.min ?? 0;
  const maxVal = series?.max ?? 1;
  const range = Math.max(1, maxVal - minVal);

  const coords = points.map((p, idx) => {
    const x =
      points.length > 1
        ? padX + (idx / (points.length - 1)) * (W - padX * 2)
        : W / 2;
    const y = padY + (1 - (p.rate - minVal) / range) * (H - padY * 2);
    return { x, y, ...p };
  });

  const linePath =
    coords.length > 1
      ? coords
          .map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
          .join(" ")
      : "";

  const areaPath =
    coords.length > 1
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${H} L ${coords[0].x.toFixed(1)} ${H} Z`
      : "";

  const selectedCoord =
    selectedIdx !== null && coords[selectedIdx]
      ? coords[selectedIdx]
      : coords.length > 0
        ? coords[coords.length - 1]
        : null;

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface-high p-3.5">
      {/* Currency Selector */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
        {SUPPORTED_FX_CODES.map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => {
              void triggerHaptic("light");
              setCode(c);
            }}
            className={cn(
              "shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors cursor-pointer",
              code === c
                ? "border-primary bg-primary text-on-primary"
                : "border-border bg-surface text-muted hover:text-foreground"
            )}
          >
            {c}
          </button>
        ))}
      </div>

      {/* Header Rate + Period Toggle */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-baseline gap-1.5 tabular-nums">
            <span className="text-lg font-bold text-foreground">
              {formatIDR(displayRate)}
            </span>
            {series && (
              <span
                className={cn(
                  "rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                  isUp
                    ? "bg-primary/15 text-primary"
                    : deltaPct < 0
                      ? "bg-danger/15 text-danger"
                      : "bg-surface text-muted"
                )}
              >
                {isUp ? "+" : ""}
                {deltaPct}%
              </span>
            )}
          </div>
          <p className="text-[11px] text-muted tabular-nums">
            1 {code} ·{" "}
            {activePoint
              ? formatShortDate(activePoint.date)
              : isId
                ? "Kurs tersimpan"
                : "Saved rate"}
          </p>
        </div>

        <div className="inline-flex shrink-0 rounded-full border border-border bg-surface p-0.5 text-[10px] font-semibold">
          {PERIODS.map((p) => (
            <button
              key={p.days}
              type="button"
              onClick={() => {
                void triggerHaptic("light");
                setDays(p.days);
              }}
              className={cn(
                "rounded-full px-2 py-0.5 transition-colors cursor-pointer",
                days === p.days
                  ? "bg-primary text-on-primary"
                  : "text-muted hover:text-foreground"
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {/* SVG Trend Line Chart */}
      <div className="relative">
        {loading ? (
          <div className="flex h-24 items-center justify-center gap-2 text-xs text-muted">
            <Icon name="sync" size={16} className="animate-spin text-primary" />
            <span>{isId ? "Memuat tren kurs..." : "Loading trend..."}</span>
          </div>
        ) : error || coords.length < 2 ? (
          <div className="flex h-24 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border text-center text-[11px] text-muted">
            <Icon name="wifi_off" size={18} />
            <span>
              {isId
                ? "Butuh koneksi internet untuk grafik tren historis."
                : "Connect online to load historical FX trend."}
            </span>
          </div>
        ) : (
          <>
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="h-24 w-full overflow-visible"
              role="img"
              aria-label={`${code} to IDR ${days}-day trend`}
            >
              <defs>
                <linearGradient id={`fxGrad_${code}`} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
                  <stop offset="100%" stopColor={strokeColor} stopOpacity="0" />
                </linearGradient>
              </defs>

              <path d={areaPath} fill={`url(#fxGrad_${code})`} />
              <path
                d={linePath}
                fill="none"
                stroke={strokeColor}
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />

              {selectedCoord && (
                <>
                  <line
                    x1={selectedCoord.x}
                    y1={padY}
                    x2={selectedCoord.x}
                    y2={H}
                    stroke={strokeColor}
                    strokeOpacity="0.35"
                    strokeDasharray="3 3"
                  />
                  <circle
                    cx={selectedCoord.x}
                    cy={selectedCoord.y}
                    r="4"
                    fill={strokeColor}
                    stroke="var(--surface)"
                    strokeWidth="2"
                  />
                </>
              )}

              {/* Invisible tap columns for smooth inspection */}
              {coords.map((c, idx) => {
                const colW = W / coords.length;
                return (
                  <rect
                    key={c.date}
                    x={Math.max(0, c.x - colW / 2)}
                    y={0}
                    width={Math.max(8, colW)}
                    height={H}
                    fill="transparent"
                    className="cursor-pointer"
                    onClick={() => setSelectedIdx(idx)}
                  />
                );
              })}
            </svg>

            <div className="mt-1 flex items-center justify-between text-[10px] text-muted tabular-nums">
              <span>
                {isId ? "Terendah" : "Low"}: {formatIDR(series?.min ?? 0)}
              </span>
              <span>
                {isId ? "Ketuk grafik untuk cek tanggal" : "Tap line to inspect"}
              </span>
              <span>
                {isId ? "Tertinggi" : "High"}: {formatIDR(series?.max ?? 0)}
              </span>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
