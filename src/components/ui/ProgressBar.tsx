import { cn } from "@/lib/utils";

interface ProgressBarProps {
  valuePct: number;
  pacePct?: number;
  barClassName?: string;
  trackClassName?: string;
  heightClass?: string;
}

export function ProgressBar({
  valuePct,
  pacePct,
  barClassName = "bg-primary",
  trackClassName = "bg-surface-highest",
  heightClass = "h-2",
}: ProgressBarProps) {
  const clamped = Math.max(0, Math.min(100, valuePct));
  const clampedPace =
    typeof pacePct === "number" ? Math.max(2, Math.min(98, pacePct)) : undefined;

  return (
    <div className="relative w-full">
      <div
        className={cn(
          "w-full overflow-hidden rounded-full",
          heightClass,
          trackClassName
        )}
      >
        <div
          className={cn(
            "h-full w-full origin-left rounded-full transition-transform duration-200 ease-out motion-reduce:transition-none",
            barClassName
          )}
          style={{ transform: `scaleX(${clamped / 100})` }}
        />
      </div>
      {typeof clampedPace === "number" && (
        <div
          title={`Cycle pace: ${Math.round(clampedPace)}%`}
          className="pointer-events-none absolute -top-0.5 -bottom-0.5 w-0.5 rounded-full bg-foreground/60"
          style={{ left: `${clampedPace}%` }}
        />
      )}
    </div>
  );
}
