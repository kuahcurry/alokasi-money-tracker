import { db, type AlokasiDB } from "./database";
import type {
  AppSettings,
  Bucket,
  QuickTemplate,
  SubBucket,
  Wallet,
} from "./types";

export const DEFAULT_FX_RATES: Record<string, number> = {
  USD: 16200,
  SGD: 12000,
  MYR: 3650,
  JPY: 108,
  EUR: 17500,
  AUD: 10500,
};

export const DEFAULT_SETTINGS: AppSettings = {
  id: "default",
  currency: "IDR",
  monthlyAllowance: 3_000_000,
  cycleType: "monthly",
  paydayDay: 1,
  fixedFirstMode: false,
  theme: "oled",
  privacyBlur: false,
  onboardingCompleted: false,
  autoLockMinutes: 5,
  ocrEngine: "offline",
  fxRates: DEFAULT_FX_RATES,
  defaultAllowanceWalletId: "w_bank",
  dailyReminderEnabled: false,
  dailyReminderTime: "20:30",
  billReminderEnabled: true,
  autoSyncGist: true,
  soundEffects: true,
  hapticsEnabled: true,
  language: "en",
  updatedAt: Date.now(),
};

export const DEFAULT_WALLETS: Wallet[] = [
  {
    id: "w_cash",
    name: "Cash",
    icon: "payments",
    category: "cash",
    initialBalance: 0,
    sortOrder: 0,
  },
  {
    id: "w_bank",
    name: "Bank Debit",
    icon: "account_balance",
    category: "bank",
    initialBalance: 0,
    sortOrder: 1,
  },
  {
    id: "w_ewallet",
    name: "E-Wallet",
    icon: "account_balance_wallet",
    category: "ewallet",
    initialBalance: 0,
    sortOrder: 2,
  },
];

export const DEFAULT_BUCKETS: Bucket[] = [
  {
    id: "b_needs",
    name: "Needs",
    icon: "home",
    color: "blue",
    percentage: 50,
    rolloverRule: "sweep_savings",
    carryOverBalance: 0,
    isSavingsBucket: false,
    sortOrder: 0,
    archived: false,
  },
  {
    id: "b_wants",
    name: "Wants",
    icon: "local_cafe",
    color: "amber",
    percentage: 30,
    rolloverRule: "reset",
    carryOverBalance: 0,
    isSavingsBucket: false,
    sortOrder: 1,
    archived: false,
  },
  {
    id: "b_savings",
    name: "Savings",
    icon: "savings",
    color: "emerald",
    percentage: 20,
    rolloverRule: "carry_over",
    carryOverBalance: 0,
    isSavingsBucket: true,
    sortOrder: 2,
    archived: false,
  },
];

export const DEFAULT_SUB_BUCKETS: SubBucket[] = [
  {
    id: "sb_food",
    bucketId: "b_needs",
    name: "Food",
    icon: "restaurant",
    percentage: 55,
    sortOrder: 0,
  },
  {
    id: "sb_transport",
    bucketId: "b_needs",
    name: "Transport",
    icon: "directions_transit",
    percentage: 25,
    sortOrder: 1,
  },
  {
    id: "sb_daily",
    bucketId: "b_needs",
    name: "Daily Needs",
    icon: "shopping_bag",
    percentage: 20,
    sortOrder: 2,
  },
  {
    id: "sb_lifestyle",
    bucketId: "b_wants",
    name: "Coffee & Dining",
    icon: "local_cafe",
    percentage: 60,
    sortOrder: 0,
  },
  {
    id: "sb_entertainment",
    bucketId: "b_wants",
    name: "Entertainment",
    icon: "movie",
    percentage: 40,
    sortOrder: 1,
  },
  {
    id: "sb_emergency",
    bucketId: "b_savings",
    name: "Emergency Fund",
    icon: "shield",
    percentage: 100,
    sortOrder: 0,
  },
];

export const DEFAULT_TEMPLATES: QuickTemplate[] = [
  {
    id: "tpl_lunch",
    name: "Lunch",
    amount: 25_000,
    bucketId: "b_needs",
    subBucketId: "sb_food",
    walletId: "w_ewallet",
    icon: "restaurant",
    sortOrder: 0,
  },
  {
    id: "tpl_coffee",
    name: "Coffee",
    amount: 22_000,
    bucketId: "b_wants",
    subBucketId: "sb_lifestyle",
    walletId: "w_ewallet",
    icon: "local_cafe",
    sortOrder: 1,
  },
  {
    id: "tpl_commute",
    name: "Commute",
    amount: 15_000,
    bucketId: "b_needs",
    subBucketId: "sb_transport",
    walletId: "w_cash",
    icon: "directions_transit",
    sortOrder: 2,
  },
];

let initPromise: Promise<void> | null = null;

export async function ensureInitialized(database: AlokasiDB = db): Promise<void> {
  if (database === db && initPromise) {
    return initPromise;
  }

  const run = async () => {
    await database.transaction(
      "rw",
      [
        database.settings,
        database.wallets,
        database.buckets,
        database.subBuckets,
        database.templates,
      ],
      async () => {
        const existingSettings = await database.settings.get("default");
        if (!existingSettings) {
          await database.settings.put({ ...DEFAULT_SETTINGS, updatedAt: Date.now() });
        }

        const walletCount = await database.wallets.count();
        if (walletCount === 0) {
          await database.wallets.bulkPut(DEFAULT_WALLETS);
        }

        const bucketCount = await database.buckets.count();
        if (bucketCount === 0) {
          await database.buckets.bulkPut(DEFAULT_BUCKETS);
          await database.subBuckets.bulkPut(DEFAULT_SUB_BUCKETS);
        }

        const templateCount = await database.templates.count();
        if (templateCount === 0) {
          await database.templates.bulkPut(DEFAULT_TEMPLATES);
        }
      }
    );
  };

  if (database === db) {
    initPromise = run().catch((err) => {
      initPromise = null;
      throw err;
    });
    return initPromise;
  }

  return run();
}

export function resetSeedCache(): void {
  initPromise = null;
}
