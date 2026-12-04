import * as React from "react";
import { cn } from "@/lib/utils";

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  tone?: "low" | "default" | "high";
}

export function Card({ className, tone = "default", ...props }: CardProps) {
  const toneClass =
    tone === "low"
      ? "bg-surface-low"
      : tone === "high"
        ? "bg-surface-high"
        : "bg-surface";

  return (
    <div
      className={cn(
        "rounded-3xl border border-border surface-card",
        toneClass,
        className
      )}
      {...props}
    />
  );
}
