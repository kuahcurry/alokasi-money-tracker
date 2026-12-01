export type BucketColorKey =
  | "emerald"
  | "blue"
  | "amber"
  | "rose"
  | "violet"
  | "cyan"
  | "slate";

export interface BucketColorToken {
  key: BucketColorKey;
  label: string;
  hex: string;
  text: string;
  bgSoft: string;
  bgSolid: string;
  border: string;
  ring: string;
}

export const BUCKET_COLOR_TOKENS: Record<BucketColorKey, BucketColorToken> = {
  emerald: {
    key: "emerald",
    label: "Emerald",
    hex: "#10B981",
    text: "text-emerald-400",
    bgSoft: "bg-emerald-500/12",
    bgSolid: "bg-emerald-500",
    border: "border-emerald-500/30",
    ring: "ring-emerald-500/40",
  },
  blue: {
    key: "blue",
    label: "Blue",
    hex: "#3B82F6",
    text: "text-blue-400",
    bgSoft: "bg-blue-500/12",
    bgSolid: "bg-blue-500",
    border: "border-blue-500/30",
    ring: "ring-blue-500/40",
  },
  amber: {
    key: "amber",
    label: "Amber",
    hex: "#F59E0B",
    text: "text-amber-400",
    bgSoft: "bg-amber-500/12",
    bgSolid: "bg-amber-500",
    border: "border-amber-500/30",
    ring: "ring-amber-500/40",
  },
  rose: {
    key: "rose",
    label: "Rose",
    hex: "#F43F5E",
    text: "text-rose-400",
    bgSoft: "bg-rose-500/12",
    bgSolid: "bg-rose-500",
    border: "border-rose-500/30",
    ring: "ring-rose-500/40",
  },
  violet: {
    key: "violet",
    label: "Violet",
    hex: "#8B5CF6",
    text: "text-violet-400",
    bgSoft: "bg-violet-500/12",
    bgSolid: "bg-violet-500",
    border: "border-violet-500/30",
    ring: "ring-violet-500/40",
  },
  cyan: {
    key: "cyan",
    label: "Cyan",
    hex: "#06B6D4",
    text: "text-cyan-400",
    bgSoft: "bg-cyan-500/12",
    bgSolid: "bg-cyan-500",
    border: "border-cyan-500/30",
    ring: "ring-cyan-500/40",
  },
  slate: {
    key: "slate",
    label: "Slate",
    hex: "#94A3B8",
    text: "text-slate-400",
    bgSoft: "bg-slate-500/12",
    bgSolid: "bg-slate-400",
    border: "border-slate-500/30",
    ring: "ring-slate-400/40",
  },
};

export const BUCKET_COLOR_LIST: BucketColorToken[] = Object.values(BUCKET_COLOR_TOKENS);

export const BUCKET_ICONS: string[] = [
  "home",
  "restaurant",
  "directions_transit",
  "local_cafe",
  "shopping_bag",
  "savings",
  "account_balance",
  "bolt",
  "health_and_safety",
  "school",
  "subscriptions",
  "flight",
  "devices",
  "payments",
  "category",
];

export const WALLET_ICONS: string[] = [
  "payments",
  "account_balance",
  "account_balance_wallet",
  "credit_card",
  "qr_code_2",
  "savings",
];

export const SUB_BUCKET_ICONS: string[] = [
  "restaurant",
  "directions_transit",
  "local_cafe",
  "shopping_bag",
  "receipt_long",
  "subscriptions",
  "bolt",
  "shield",
  "movie",
  "sports_esports",
  "health_and_safety",
  "category",
];

export const ALLOCATION_PRESETS: Array<{
  id: string;
  label: string;
  description: string;
  splits: number[];
}> = [
  {
    id: "50-30-20",
    label: "50 / 30 / 20",
    description: "Needs, Wants, Savings",
    splits: [50, 30, 20],
  },
  {
    id: "70-20-10",
    label: "70 / 20 / 10",
    description: "Essentials-focused",
    splits: [70, 20, 10],
  },
  {
    id: "60-20-20",
    label: "60 / 20 / 20",
    description: "Balanced buffer",
    splits: [60, 20, 20],
  },
];
