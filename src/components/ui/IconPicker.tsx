import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import {
  ICON_CATALOG,
  ICON_CATEGORY_META,
  type IconCategory,
} from "@/lib/tokens";
import { cn } from "@/lib/utils";

interface IconPickerProps {
  value: string;
  onChange: (iconName: string) => void;
  defaultCategory?: IconCategory | "all";
  maxHeightClass?: string;
}

export function inferIconCategoryFromName(name: string): IconCategory | "all" {
  const lower = name.trim().toLowerCase();
  if (!lower) return "all";
  if (
    /(food|makan|drink|coffee|kopi|lunch|dinner|breakfast|grocery|groceries|snack|jajan)/.test(
      lower
    )
  ) {
    return "foods";
  }
  if (
    /(saving|tabung|invest|saham|stock|crypto|emas|gold|emergency|darurat|fund|wealth)/.test(
      lower
    )
  ) {
    return "savings";
  }
  if (
    /(want|hiburan|entertain|travel|libur|game|movie|shop|hobby|lifestyle|hangout)/.test(
      lower
    )
  ) {
    return "wants";
  }
  if (
    /(need|kebutuhan|bill|rent|kos|transport|util|health|school|daily)/.test(
      lower
    )
  ) {
    return "needs";
  }
  return "all";
}

export function IconPicker({
  value,
  onChange,
  defaultCategory = "all",
  maxHeightClass = "max-h-52",
}: IconPickerProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<IconCategory | "all">(defaultCategory);

  useEffect(() => {
    setCategory(defaultCategory);
  }, [defaultCategory]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ICON_CATALOG.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      if (!q) return true;
      return (
        item.label.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.category.includes(q) ||
        item.keywords.some((kw) => kw.includes(q))
      );
    });
  }, [query, category]);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-surface-high px-3 py-2 focus-within:border-primary">
        <Icon name="search" size={16} className="shrink-0 text-muted" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search icons (e.g. food, coffee, invest, rent)..."
          className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted"
        />
        {query && (
          <button
            type="button"
            aria-label="Clear icon search"
            onClick={() => setQuery("")}
            className="text-muted hover:text-foreground cursor-pointer"
          >
            <Icon name="close" size={15} />
          </button>
        )}
      </div>

      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
        <button
          type="button"
          onClick={() => setCategory("all")}
          className={cn(
            "shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
            category === "all"
              ? "border-primary bg-primary/15 text-primary"
              : "border-border bg-surface-high text-muted hover:text-foreground"
          )}
        >
          All
        </button>
        {ICON_CATEGORY_META.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategory(cat.id)}
            className={cn(
              "shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer",
              category === cat.id
                ? "border-primary bg-primary/15 text-primary"
                : "border-border bg-surface-high text-muted hover:text-foreground"
            )}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border py-5 text-center text-xs text-muted">
          No icons matching &quot;{query.trim()}&quot;
        </p>
      ) : (
        <div
          className={cn(
            "grid grid-cols-5 gap-2 overflow-y-auto pr-1",
            maxHeightClass
          )}
        >
          {filtered.map((item) => {
            const active = value === item.name;
            return (
              <button
                key={item.name}
                type="button"
                title={item.label}
                aria-label={item.label}
                onClick={() => onChange(item.name)}
                className={cn(
                  "flex flex-col items-center justify-center gap-0.5 rounded-2xl border py-2 px-1 transition-colors cursor-pointer",
                  active
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-surface-high text-muted hover:text-foreground"
                )}
              >
                <Icon name={item.name} size={20} />
                <span className="max-w-full truncate text-[9px] leading-tight">
                  {item.label.split(" ")[0]}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
