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
      <rect width="192" height="192" rx="44" fill="#FFFFFF" />
      <g transform="translate(36 36) scale(5)">
        <path
          fill="#119EFF"
          d="M0.029 8.785l3.713-3.713 15.173 15.173-3.713 3.714-5.732-5.726L3.7 24 0 20.285l5.754-5.764L.029 8.785z"
        />
        <path
          fill="#53B9FF"
          d="M24 3.7l-5.766 5.766 5.725 5.736-3.713 3.712L5.073 3.742 8.786.03l5.736 5.726L20.284 0 24 3.7z"
        />
      </g>
    </svg>
  );
}
