import { cn } from "@/lib/utils";

interface AlokasiLogoProps {
  size?: number;
  className?: string;
}

export function AlokasiLogo({ size = 36, className }: AlokasiLogoProps) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 192 192"
      fill="none"
      width={size}
      height={size}
      aria-hidden="true"
      className={cn("shrink-0 rounded-[22%]", className)}
    >
      <rect width="192" height="192" rx="44" fill="#000000" />
      <rect
        x="4"
        y="4"
        width="184"
        height="184"
        rx="40"
        stroke="#27272A"
        strokeWidth="4"
      />
      <circle cx="96" cy="96" r="52" stroke="#1A1A20" strokeWidth="18" />
      <path
        d="M96 44 A52 52 0 1 1 44 96"
        stroke="#10B981"
        strokeWidth="18"
        strokeLinecap="round"
      />
      <path
        d="M44 96 A52 52 0 0 1 78.5 47"
        stroke="#3B82F6"
        strokeWidth="18"
        strokeLinecap="round"
      />
      <circle cx="96" cy="96" r="12" fill="#F4F4F6" />
    </svg>
  );
}
