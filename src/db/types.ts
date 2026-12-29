import type { BucketColorKey } from "@/lib/tokens";

export type CycleType = "monthly" | "biweekly" | "weekly";
export type ThemeMode = "oled" | "light" | "system";
export type RolloverRule = "carry_over" | "sweep_savings" | "reset";
export type FixedCostKind = "bill" | "subscription";
export type WalletCategory = "cash" | "bank" | "ewallet" | "paylater";
export type FXCurrency = "IDR" | "USD" | "SGD" | "MYR" | "JPY" | "EUR" | "AUD";
export type TransactionType =
  | "expense"
  | "extra_income"
  | "bucket_transfer"
  | "wallet_transfer";

export interface AppSettings {
  id: "default";
  currency: "IDR";
  monthlyAllowance: number;
  cycleType: CycleType;
  paydayDay: number;
  fixedFirstMode: boolean;
  theme: ThemeMode;
  privacyBlur: boolean;
  onboardingCompleted: boolean;
  lastActiveCycleKey?: string;
  lastSeenVersion?: string;
  pinHash?: string | null;
  pinSalt?: string | null;
  biometricCredentialId?: string | null;
  autoLockMinutes?: number;
  ocrEngine?: "offline" | "gemini";
  geminiApiKey?: string;
  fxRates?: Record<string, number>;
  fxUpdatedAt?: number;
  fxAutoRefresh?: boolean;
  defaultQuickAddWalletId?: string;
  defaultQuickAddBucketId?: string;
  compactNumbers?: boolean;
  swipeActionsEnabled?: boolean;
  lowBalanceThreshold?: number;
  lowBalanceIncludeEwallet?: boolean;
  desktopCustomTitlebar?: boolean;
  desktopMinimizeToTray?: boolean;
  desktopAlwaysOnTop?: boolean;
  desktopStartSidebarCollapsed?: boolean;
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  supabaseEmail?: string;
  supabaseUserId?: string;
  supabaseAccessToken?: string;
  supabaseRefreshToken?: string;
  lastSyncedAt?: number;
  githubGistToken?: string;
  githubGistId?: string;
  githubUsername?: string;
  lastGistSyncedAt?: number;
  autoSyncGist?: boolean;
  defaultAllowanceWalletId?: string;
  dailyReminderEnabled?: boolean;
  dailyReminderTime?: string;
  billReminderEnabled?: boolean;
  reportEmail?: string;
  weeklyReportReminder?: boolean;
  soundEffects?: boolean;
  hapticsEnabled?: boolean;
  language?: "en" | "id";
  updatedAt: number;
}

export interface Bucket {
  id: string;
  name: string;
  icon: string;
  color: BucketColorKey;
  percentage: number;
  rolloverRule: RolloverRule;
  carryOverBalance: number;
  isSavingsBucket: boolean;
  dailyLimit?: number | null;
  sortOrder: number;
  archived: boolean;
}

export interface SubBucket {
  id: string;
  bucketId: string;
  name: string;
  icon: string;
  percentage: number;
  sortOrder: number;
}

export interface Wallet {
  id: string;
  name: string;
  icon: string;
  category?: WalletCategory;
  accountNumber?: string;
  isSavingsWallet?: boolean;
  linkedSavingsBucketId?: string;
  initialBalance: number;
  sortOrder: number;
}

export interface FixedCost {
  id: string;
  name: string;
  amount: number;
  dueDay: number;
  walletId: string;
  kind?: FixedCostKind;
  active: boolean;
}

export interface TransactionSplit {
  bucketId: string;
  subBucketId?: string;
  amount: number;
}

export interface Transaction {
  id: string;
  cycleKey: string;
  date: string;
  createdAt: number;
  type: TransactionType;
  amount: number;
  bucketId?: string;
  subBucketId?: string;
  splits?: TransactionSplit[];
  autoSplitIncome?: boolean;
  countsTowardAllowance?: boolean;
  fromBucketId?: string;
  toBucketId?: string;
  walletId: string;
  toWalletId?: string;
  adminFee?: number;
  parkingFee?: number;
  note: string;
  tags: string[];
  receiptImage?: string;
}

export interface QuickTemplate {
  id: string;
  name: string;
  amount: number;
  bucketId: string;
  subBucketId?: string;
  walletId: string;
  icon: string;
  sortOrder: number;
}

export interface CycleSnapshot {
  cycleKey: string;
  label: string;
  startDate: string;
  endDate: string;
  grossAllowance: number;
  fixedTotal: number;
  totalSpent: number;
  totalSaved: number;
  bucketBalances: Record<string, number>;
  closedAt: number;
}

export interface RecurringRule {
  id: string;
  name: string;
  amount: number;
  frequency: "monthly" | "weekly";
  dueDay: number;
  bucketId: string;
  subBucketId?: string;
  walletId: string;
  icon: string;
  logoUrl?: string;
  active: boolean;
  lastLoggedCycleKey?: string;
  lastLoggedDate?: string;
}

export interface SavingsGoal {
  id: string;
  name: string;
  icon: string;
  color: BucketColorKey;
  targetAmount: number;
  currentAmount: number;
  targetDate: string;
  linkedBucketId?: string;
  sortOrder: number;
  createdAt: number;
}

export interface WishlistItem {
  id: string;
  name: string;
  amount: number;
  bucketId: string;
  note: string;
  links?: string[];
  cooldownHours: number;
  createdAt: number;
  unlockAt: number;
  status: "cooling" | "purchased" | "skipped";
}

export interface IOURecord {
  id: string;
  person: string;
  amount: number;
  direction: "owed_to_me" | "i_owe";
  note: string;
  date: string;
  status: "open" | "settled";
  settledAt?: number;
  createdAt: number;
}

export interface NoSpendDay {
  date: string;
  markedAt: number;
}

export interface MerchantRule {
  id: string;
  keyword: string;
  bucketId: string;
  subBucketId?: string;
  walletId?: string;
  hitCount: number;
  updatedAt: number;
}

export interface BackupPayload {
  version: 1 | 2;
  exportedAt: number;
  app: "alokasi";
  data: {
    settings: AppSettings[];
    buckets: Bucket[];
    subBuckets: SubBucket[];
    wallets: Wallet[];
    fixedCosts: FixedCost[];
    transactions: Transaction[];
    templates: QuickTemplate[];
    cycles: CycleSnapshot[];
    recurringRules?: RecurringRule[];
    savingsGoals?: SavingsGoal[];
    wishlistItems?: WishlistItem[];
    ious?: IOURecord[];
    noSpendDays?: NoSpendDay[];
    merchantRules?: MerchantRule[];
  };
}
