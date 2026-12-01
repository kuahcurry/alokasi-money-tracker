import { cn } from "@/lib/utils";

interface IconProps {
  name: string;
  filled?: boolean;
  size?: number;
  className?: string;
}

export function Icon({ name, filled = false, size = 20, className }: IconProps) {
  return (
    <span
      aria-hidden="true"
      className={cn("material-symbols-rounded shrink-0", filled && "filled", className)}
      style={{ fontSize: `${size}px`, width: `${size}px`, height: `${size}px` }}
    >
      {name}
    </span>
  );
}
