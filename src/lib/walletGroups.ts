import type { Wallet, WalletCategory } from "@/db/types";
import type { WalletStat } from "./allocator";

export const WALLET_CATEGORY_ORDER: WalletCategory[] = [
  "cash",
  "bank",
  "ewallet",
  "paylater",
];

export interface WalletCategoryMeta {
  id: WalletCategory;
  enLabel: string;
  idLabel: string;
  icon: string;
  accentText: string;
  accentBg: string;
  accentBorder: string;
}

export const WALLET_CATEGORY_META: Record<WalletCategory, WalletCategoryMeta> = {
  cash: {
    id: "cash",
    enLabel: "Cash",
    idLabel: "Tunai",
    icon: "payments",
    accentText: "text-primary",
    accentBg: "bg-primary/12",
    accentBorder: "border-primary/30",
  },
  bank: {
    id: "bank",
    enLabel: "Bank",
    idLabel: "Bank",
    icon: "account_balance",
    accentText: "text-info",
    accentBg: "bg-info/12",
    accentBorder: "border-info/30",
  },
  ewallet: {
    id: "ewallet",
    enLabel: "E-Wallet",
    idLabel: "E-Wallet",
    icon: "account_balance_wallet",
    accentText: "text-violet-500",
    accentBg: "bg-violet-500/12",
    accentBorder: "border-violet-500/30",
  },
  paylater: {
    id: "paylater",
    enLabel: "PayLater",
    idLabel: "PayLater",
    icon: "credit_score",
    accentText: "text-warning",
    accentBg: "bg-warning/12",
    accentBorder: "border-warning/30",
  },
};

export function inferWalletCategory(
  wallet: Pick<Wallet, "name" | "icon" | "category">
): WalletCategory {
  if (wallet.category && WALLET_CATEGORY_ORDER.includes(wallet.category)) {
    return wallet.category;
  }

  const name = wallet.name.toLowerCase();
  const icon = wallet.icon.toLowerCase();

  if (
    /paylater|spaylater|gopaylater|kredivo|akulaku|atome|indodana|kredit|credit|cicilan|card/.test(
      name
    ) ||
    icon === "credit_score" ||
    icon === "credit_card"
  ) {
    return "paylater";
  }

  if (
    /gopay|dana|ovo|shopeepay|spay|linkaja|isaku|qris|flazz|emoney|e-money|brizzi|tapcash|ewallet|e-wallet|wallet/.test(
      name
    ) ||
    icon === "account_balance_wallet" ||
    icon === "qr_code_2" ||
    icon === "smartphone"
  ) {
    return "ewallet";
  }

  if (
    /cash|tunai|dompet|petty/.test(name) ||
    icon === "payments"
  ) {
    return "cash";
  }

  if (
    /bank|bri|bca|bni|bsi|mandiri|seabank|jago|blu|cimb|permata|danamon|ocbc|btn|maybank|rekening|tabungan|debit/.test(
      name
    ) ||
    icon === "account_balance"
  ) {
    return "bank";
  }

  return "bank";
}

export interface WalletCategoryGroup {
  category: WalletCategory;
  meta: WalletCategoryMeta;
  accounts: WalletStat[];
  count: number;
  totalBalance: number;
  hasLowBalance: boolean;
}

export function groupWalletStats(
  walletStats: WalletStat[],
  lowBalanceThreshold = 0
): WalletCategoryGroup[] {
  const buckets = new Map<WalletCategory, WalletStat[]>();
  for (const cat of WALLET_CATEGORY_ORDER) {
    buckets.set(cat, []);
  }

  for (const stat of walletStats) {
    const cat = inferWalletCategory(stat.wallet);
    buckets.get(cat)?.push(stat);
  }

  return WALLET_CATEGORY_ORDER.map((category) => {
    const accounts = buckets.get(category) ?? [];
    const totalBalance = accounts.reduce(
      (sum, item) => sum + Math.round(item.balance),
      0
    );
    const hasLowBalance =
      lowBalanceThreshold > 0 &&
      accounts.some((item) => item.balance < lowBalanceThreshold);
    return {
      category,
      meta: WALLET_CATEGORY_META[category],
      accounts,
      count: accounts.length,
      totalBalance,
      hasLowBalance,
    };
  });
}
