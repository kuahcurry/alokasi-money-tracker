import { triggerHaptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  id: T;
  label: string;
}

interface SlidingSegmentedControlProps<T extends string> {
  options: Array<SegmentedOption<T>>;
  value: T;
  onChange: (next: T) => void;
  variant?: "surface" | "primary";
  size?: "sm" | "md";
  className?: string;
}

/**
 * Equal-width segmented selector with a GPU-composited sliding pill indicator.
 */
export function SlidingSegmentedControl<T extends string>({
  options,
  value,
  onChange,
  variant = "surface",
  size = "md",
  className,
}: SlidingSegmentedControlProps<T>) {
  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.id === value)
  );
  const count = Math.max(1, options.length);

  return (
    <div
      role="tablist"
      className={cn(
        "rounded-2xl border border-border bg-surface-high p-1",
        className
      )}
    >
      <div
        className="relative grid"
        style={{ gridTemplateColumns: `repeat(${count}, minmax(0, 1fr))` }}
      >
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute inset-y-0 left-0 rounded-xl shadow-xs transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none will-change-transform",
            variant === "primary" ? "bg-primary" : "bg-surface"
          )}
          style={{
            width: `${100 / count}%`,
            transform: `translate3d(${activeIdx * 100}%, 0, 0)`,
          }}
        />
        {options.map((opt) => {
          const active = opt.id === value;
          return (
            <button
              key={opt.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                if (opt.id !== value) {
                  void triggerHaptic("light");
                  onChange(opt.id);
                }
              }}
              className={cn(
                "relative z-10 truncate px-2 font-semibold transition-colors duration-150 cursor-pointer",
                size === "sm" ? "rounded-xl py-1 text-[11px]" : "rounded-xl py-2 text-xs",
                active
                  ? variant === "primary"
                    ? "text-on-primary"
                    : "text-foreground"
                  : "text-muted hover:text-foreground"
              )}
            >
              {opt.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
