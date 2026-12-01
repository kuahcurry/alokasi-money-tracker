import Dexie, { type EntityTable } from "dexie";
import type {
  AppSettings,
  Bucket,
  CycleSnapshot,
  FixedCost,
  IOURecord,
  MerchantRule,
  NoSpendDay,
  QuickTemplate,
  RecurringRule,
  SavingsGoal,
  SubBucket,
  Transaction,
  Wallet,
  WishlistItem,
} from "./types";

export class AlokasiDB extends Dexie {
  settings!: EntityTable<AppSettings, "id">;
  buckets!: EntityTable<Bucket, "id">;
  subBuckets!: EntityTable<SubBucket, "id">;
  wallets!: EntityTable<Wallet, "id">;
  fixedCosts!: EntityTable<FixedCost, "id">;
  transactions!: EntityTable<Transaction, "id">;
  templates!: EntityTable<QuickTemplate, "id">;
  cycles!: EntityTable<CycleSnapshot, "cycleKey">;
  recurringRules!: EntityTable<RecurringRule, "id">;
  savingsGoals!: EntityTable<SavingsGoal, "id">;
  wishlistItems!: EntityTable<WishlistItem, "id">;
  ious!: EntityTable<IOURecord, "id">;
  noSpendDays!: EntityTable<NoSpendDay, "date">;
  merchantRules!: EntityTable<MerchantRule, "id">;

  constructor(name = "alokasi_db") {
    super(name);
    this.version(1).stores({
      settings: "id",
      buckets: "id, sortOrder, archived",
      subBuckets: "id, bucketId, sortOrder",
      wallets: "id, sortOrder",
      fixedCosts: "id, active",
      transactions: "id, cycleKey, date, type, bucketId, walletId",
      templates: "id, sortOrder",
      cycles: "cycleKey",
    });

    this.version(2).stores({
      transactions: "id, cycleKey, date, createdAt, type, bucketId, walletId",
    });

    this.version(3).stores({
      recurringRules: "id, active, dueDay",
      savingsGoals: "id, targetDate, sortOrder",
      wishlistItems: "id, status, unlockAt",
      ious: "id, status, direction, createdAt",
      noSpendDays: "date",
    });

    this.version(4).stores({
      merchantRules: "id, keyword, updatedAt",
    });
  }
}

export const db = new AlokasiDB();
