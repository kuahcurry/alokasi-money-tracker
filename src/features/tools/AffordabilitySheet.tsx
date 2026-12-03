import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import { addWishlistItem } from "@/db/actions";
import { evaluateAffordability } from "@/lib/affordability";
import type { CycleSummary } from "@/lib/allocator";
import { formatIDR, parseIDRInput } from "@/lib/currency";
import { triggerHaptic } from "@/lib/haptics";
import { t, type AppLanguage } from "@/lib/i18n";
import { BUCKET_COLOR_TOKENS } from "@/lib/tokens";
import { cn } from "@/lib/utils";

interface AffordabilitySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  summary: CycleSummary;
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

export function AffordabilitySheet({
  open,
  onOpenChange,
  summary,
  masked,
  language,
  onNotify,
  onBuyNow,
}: AffordabilitySheetProps) {
  const defaultBucketId =
    summary.bucketStats.find((s) => !s.bucket.isSavingsBucket)?.bucket.id ??
    summary.bucketStats[0]?.bucket.id ??
    "";

  const [itemName, setItemName] = useState("");
  const [priceRaw, setPriceRaw] = useState("");
  const [bucketId, setBucketId] = useState(defaultBucketId);
  const [cooldownHours, setCooldownHours] = useState(48);

  const selectedStat = useMemo(
    () =>
      summary.bucketStats.find((s) => s.bucket.id === bucketId) ??
      summary.bucketStats[0] ??
      null,
    [summary.bucketStats, bucketId]
  );

  const price = parseIDRInput(priceRaw);

  const impact = useMemo(() => {
    if (!selectedStat || price <= 0) return null;
    return evaluateAffordability({
      price,
      bucketStat: selectedStat,
      daysRemaining: summary.cycle.daysRemaining,
    });
  }, [price, selectedStat, summary.cycle.daysRemaining]);

  if (!open) return null;

  const verdictLabel =
    impact?.verdict === "over"
      ? t(language, "afford.over")
      : impact?.verdict === "tight"
        ? t(language, "afford.tight")
        : t(language, "afford.comfortable");

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t(language, "afford.title")}
      description={t(language, "afford.subtitle")}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <input
            type="text"
            value={itemName}
            onChange={(e) => setItemName(e.target.value)}
            placeholder="Item name (optional)"
            className="rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-xs text-foreground outline-none focus:border-primary"
          />
          <input
            type="text"
            inputMode="numeric"
            value={priceRaw}
            onChange={(e) => setPriceRaw(e.target.value)}
            placeholder="Price (e.g. 250000)"
            className="rounded-2xl border border-border bg-surface-high px-3.5 py-2.5 text-sm font-semibold text-foreground tabular-nums outline-none focus:border-primary"
          />
        </div>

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
                note: "Added via Afford Check",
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
      </div>
    </Sheet>
  );
}
