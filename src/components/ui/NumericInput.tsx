import { useEffect, useRef, useState } from "react";

interface NumericInputProps {
  value: number;
  onValueChange: (next: number) => void;
  min?: number;
  max?: number;
  allowDecimal?: boolean;
  emptyFallback?: number;
  placeholder?: string;
  className?: string;
  "aria-label"?: string;
}

export function NumericInput({
  value,
  onValueChange,
  min = 0,
  max,
  allowDecimal = false,
  emptyFallback,
  placeholder,
  className,
  "aria-label": ariaLabel,
}: NumericInputProps) {
  const [draft, setDraft] = useState(() => String(value));
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) {
      setDraft(String(value));
    }
  }, [value]);

  const clampValue = (num: number): number => {
    let clamped = Math.max(min, num);
    if (typeof max === "number") {
      clamped = Math.min(max, clamped);
    }
    return allowDecimal ? Math.round(clamped * 100) / 100 : Math.round(clamped);
  };

  const handleChange = (raw: string) => {
    const normalized = allowDecimal
      ? raw.replace(",", ".").replace(/[^0-9.]/g, "")
      : raw.replace(/\D/g, "");

    if (allowDecimal) {
      const parts = normalized.split(".");
      const clean =
        parts.length > 2 ? `${parts[0]}.${parts.slice(1).join("")}` : normalized;
      setDraft(clean);
      if (clean === "" || clean === ".") return;
      const parsed = Number.parseFloat(clean);
      if (Number.isFinite(parsed)) {
        onValueChange(clampValue(parsed));
      }
      return;
    }

    setDraft(normalized);
    if (normalized === "") return;
    const parsed = Number.parseInt(normalized, 10);
    if (Number.isFinite(parsed)) {
      onValueChange(clampValue(parsed));
    }
  };

  const handleBlur = () => {
    focusedRef.current = false;
    const fallback = emptyFallback ?? min;
    if (draft.trim() === "" || draft === ".") {
      const safe = clampValue(fallback);
      setDraft(String(safe));
      onValueChange(safe);
      return;
    }
    const parsed = allowDecimal
      ? Number.parseFloat(draft)
      : Number.parseInt(draft, 10);
    const safe = Number.isFinite(parsed)
      ? clampValue(parsed)
      : clampValue(fallback);
    setDraft(String(safe));
    onValueChange(safe);
  };

  return (
    <input
      type="text"
      inputMode={allowDecimal ? "decimal" : "numeric"}
      aria-label={ariaLabel}
      placeholder={placeholder}
      value={draft}
      onFocus={() => {
        focusedRef.current = true;
      }}
      onBlur={handleBlur}
      onChange={(e) => handleChange(e.target.value)}
      className={className}
    />
  );
}
