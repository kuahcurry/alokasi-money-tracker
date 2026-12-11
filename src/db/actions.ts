import { allocateByPercentage, computeRolloverOutcome, validatePercentages } from "@/lib/allocator";
import type { CycleSummary } from "@/lib/allocator";
import { extractLearnableKeyword } from "@/lib/merchantRules";
import { createId } from "@/lib/utils";
import { db, type AlokasiDB } from "./database";
import {
  DEFAULT_BUCKETS,
  DEFAULT_SETTINGS,
  DEFAULT_SUB_BUCKETS,
  DEFAULT_TEMPLATES,
  DEFAULT_WALLETS,
  resetSeedCache,
} from "./seed";
import type {
  AppSettings,
  BackupPayload,
  Bucket,
  CycleSnapshot,
  CycleType,
  FixedCost,
  IOURecord,
  MerchantRule,
  QuickTemplate,
  RecurringRule,
  SavingsGoal,
  SubBucket,
  Transaction,
  Wallet,
} from "./types";

export async function updateSettings(
  patch: Partial<Omit<AppSettings, "id">>,
  database: AlokasiDB = db
): Promise<void> {
  const current = (await database.settings.get("default")) ?? DEFAULT_SETTINGS;
  await database.settings.put({
    ...current,
    ...patch,
    id: "default",
    updatedAt: Date.now(),
  });
}

export async function togglePrivacyBlur(database: AlokasiDB = db): Promise<boolean> {
  const current = (await database.settings.get("default")) ?? DEFAULT_SETTINGS;
  const next = !current.privacyBlur;
  await updateSettings({ privacyBlur: next }, database);
  return next;
}

export async function completeOnboarding(
  params: {
    monthlyAllowance: number;
    cycleType: CycleType;
    paydayDay: number;
    bucketPercentages: Record<string, number>;
    cycleKey: string;
    allowanceWalletId?: string;
    customWalletName?: string;
    creditAllowanceToWallet?: boolean;
  },
  database: AlokasiDB = db
): Promise<void> {
  const buckets = await database.buckets.toArray();
  const pctValues = buckets
    .filter((b) => !b.archived)
    .map((b) => params.bucketPercentages[b.id] ?? b.percentage);
  const { isValid } = validatePercentages(pctValues);
  if (!isValid) {
    throw new Error("Bucket percentages must total exactly 100%");
  }

  const cleanAllowance = Math.max(0, Math.round(params.monthlyAllowance));
  const shouldCredit = params.creditAllowanceToWallet ?? true;

  await database.transaction(
    "rw",
    [database.settings, database.buckets, database.wallets],
    async () => {
      for (const bucket of buckets) {
        const nextPct = params.bucketPercentages[bucket.id];
        if (typeof nextPct === "number") {
          await database.buckets.update(bucket.id, { percentage: nextPct });
        }
      }

      let targetWalletId = params.allowanceWalletId ?? "w_bank";
      const customName = params.customWalletName?.trim();

      if (customName) {
        const existingCount = await database.wallets.count();
        targetWalletId = createId("w");
        await database.wallets.put({
          id: targetWalletId,
          name: customName,
          icon: "account_balance",
          initialBalance: shouldCredit ? cleanAllowance : 0,
          sortOrder: existingCount,
        });
      } else if (shouldCredit) {
        const existingWallet = await database.wallets.get(targetWalletId);
        if (existingWallet) {
          await database.wallets.update(targetWalletId, {
            initialBalance: existingWallet.initialBalance + cleanAllowance,
          });
        }
      }

      await updateSettings(
        {
          monthlyAllowance: cleanAllowance,
          cycleType: params.cycleType,
          paydayDay: Math.max(1, Math.min(31, Math.round(params.paydayDay))),
          defaultAllowanceWalletId: targetWalletId,
          onboardingCompleted: true,
          lastActiveCycleKey: params.cycleKey,
        },
        database
      );
    }
  );
}

export async function depositAllowanceToWallet(
  walletId: string,
  amount: number,
  database: AlokasiDB = db
): Promise<void> {
  const wallet = await database.wallets.get(walletId);
  if (!wallet) return;
  const clean = Math.max(0, Math.round(amount));
  await database.wallets.update(walletId, {
    initialBalance: wallet.initialBalance + clean,
  });
}

export async function saveBucketPercentages(
  percentagesById: Record<string, number>,
  database: AlokasiDB = db
): Promise<void> {
  const activeBuckets = (await database.buckets.toArray()).filter((b) => !b.archived);
  const nextValues = activeBuckets.map((b) => percentagesById[b.id] ?? b.percentage);
  const { isValid } = validatePercentages(nextValues);
  if (!isValid) {
    throw new Error("Total percentage must equal 100%");
  }

  await database.transaction("rw", database.buckets, async () => {
    for (const bucket of activeBuckets) {
      const val = percentagesById[bucket.id];
      if (typeof val === "number") {
        await database.buckets.update(bucket.id, {
          percentage: Math.round(val * 100) / 100,
        });
      }
    }
  });
}

export async function upsertBucket(
  bucket: Omit<Bucket, "id"> & { id?: string },
  subBucketsPayload?: Array<
    Omit<SubBucket, "id" | "bucketId" | "sortOrder"> & {
      id?: string;
      sortOrder?: number;
    }
  >,
  database: AlokasiDB = db
): Promise<string> {
  const id = bucket.id ?? createId("b");
  await database.transaction("rw", [database.buckets, database.subBuckets], async () => {
    await database.buckets.put({ ...bucket, id });

    if (subBucketsPayload) {
      const existingSubs = await database.subBuckets.where("bucketId").equals(id).toArray();
      const incomingIds = new Set(subBucketsPayload.map((s) => s.id).filter(Boolean));

      for (const old of existingSubs) {
        if (!incomingIds.has(old.id)) {
          await database.subBuckets.delete(old.id);
        }
      }

      for (let i = 0; i < subBucketsPayload.length; i++) {
        const sub = subBucketsPayload[i];
        await database.subBuckets.put({
          id: sub.id ?? createId("sb"),
          bucketId: id,
          name: sub.name.trim(),
          icon: sub.icon,
          percentage: sub.percentage,
          sortOrder: i,
        });
      }
    }
  });
  return id;
}

export async function archiveBucket(
  bucketId: string,
  rebalanceToBucketId?: string,
  database: AlokasiDB = db
): Promise<void> {
  await database.transaction("rw", database.buckets, async () => {
    const target = await database.buckets.get(bucketId);
    if (!target) return;

    const active = (await database.buckets.toArray()).filter(
      (b) => !b.archived && b.id !== bucketId
    );
    if (active.length === 0) {
      throw new Error("At least one active bucket is required");
    }

    const receiver =
      (rebalanceToBucketId
        ? active.find((b) => b.id === rebalanceToBucketId)
        : undefined) ?? active[0];

    await database.buckets.update(bucketId, { archived: true, percentage: 0 });
    await database.buckets.update(receiver.id, {
      percentage: Math.round((receiver.percentage + target.percentage) * 100) / 100,
    });
  });
}

export async function upsertFixedCost(
  item: Omit<FixedCost, "id"> & { id?: string },
  database: AlokasiDB = db
): Promise<string> {
  const id = item.id ?? createId("fc");
  await database.fixedCosts.put({
    ...item,
    id,
    amount: Math.max(0, Math.round(item.amount)),
    dueDay: Math.max(1, Math.min(31, Math.round(item.dueDay))),
  });
  return id;
}

export async function deleteFixedCost(id: string, database: AlokasiDB = db): Promise<void> {
  await database.fixedCosts.delete(id);
}

export async function toggleFixedCost(id: string, database: AlokasiDB = db): Promise<void> {
  const existing = await database.fixedCosts.get(id);
  if (!existing) return;
  await database.fixedCosts.update(id, { active: !existing.active });
}

export async function upsertWallet(
  wallet: Omit<Wallet, "id"> & { id?: string },
  database: AlokasiDB = db
): Promise<string> {
  const id = wallet.id ?? createId("w");
  await database.wallets.put({
    ...wallet,
    id,
    initialBalance: Math.round(wallet.initialBalance),
  });
  return id;
}

export async function deleteWallet(id: string, database: AlokasiDB = db): Promise<void> {
  const count = await database.wallets.count();
  if (count <= 1) {
    throw new Error("At least one wallet is required");
  }
  await database.wallets.delete(id);
}

export async function upsertTemplate(
  tpl: Omit<QuickTemplate, "id"> & { id?: string },
  database: AlokasiDB = db
): Promise<string> {
  const id = tpl.id ?? createId("tpl");
  await database.templates.put({
    ...tpl,
    id,
    amount: Math.max(0, Math.round(tpl.amount)),
  });
  return id;
}

export async function deleteTemplate(id: string, database: AlokasiDB = db): Promise<void> {
  await database.templates.delete(id);
}

export async function saveTransaction(
  tx: Omit<Transaction, "id" | "createdAt"> & { id?: string; createdAt?: number },
  database: AlokasiDB = db
): Promise<string> {
  const id = tx.id ?? createId("tx");
  const cleanAmount = Math.max(0, Math.round(tx.amount));
  if (cleanAmount <= 0) {
    throw new Error("Amount must be greater than zero");
  }

  const cleanAdminFee =
    tx.adminFee && tx.adminFee > 0 ? Math.round(tx.adminFee) : undefined;
  const cleanParkingFee =
    tx.parkingFee && tx.parkingFee > 0 ? Math.round(tx.parkingFee) : undefined;

  await database.transactions.put({
    ...tx,
    id,
    amount: cleanAmount,
    adminFee: cleanAdminFee,
    parkingFee: cleanParkingFee,
    createdAt: tx.createdAt ?? Date.now(),
    note: tx.note.trim(),
    tags: tx.tags,
  });
  return id;
}

export async function deleteTransaction(id: string, database: AlokasiDB = db): Promise<void> {
  await database.transactions.delete(id);
}

export async function applyCycleRollover(
  summary: CycleSummary,
  nextCycleKey: string,
  database: AlokasiDB = db
): Promise<{ sweptTotal: number }> {
  const buckets = await database.buckets.toArray();
  const outcome = computeRolloverOutcome(summary, buckets);

  const bucketBalances: Record<string, number> = {};
  let totalSaved = 0;
  for (const stat of summary.bucketStats) {
    bucketBalances[stat.bucket.id] = stat.remaining;
    if (stat.bucket.isSavingsBucket) {
      totalSaved += Math.max(0, stat.remaining);
    }
  }

  const snapshot: CycleSnapshot = {
    cycleKey: summary.cycle.cycleKey,
    label: summary.cycle.label,
    startDate: summary.cycle.startDate,
    endDate: summary.cycle.endDate,
    grossAllowance: summary.grossAllowance,
    fixedTotal: summary.fixedTotal,
    totalSpent: summary.totalSpent,
    totalSaved,
    bucketBalances,
    closedAt: Date.now(),
  };

  await database.transaction("rw", [database.buckets, database.cycles, database.settings], async () => {
    await database.cycles.put(snapshot);
    for (const [bucketId, nextCarry] of Object.entries(outcome.nextCarryOvers)) {
      await database.buckets.update(bucketId, { carryOverBalance: nextCarry });
    }
    await updateSettings({ lastActiveCycleKey: nextCycleKey }, database);
  });

  return { sweptTotal: outcome.sweptTotal };
}

export async function exportFullBackupJSON(
  database: AlokasiDB = db,
  opts?: { includeSecrets?: boolean }
): Promise<string> {
  const rawSettings = await database.settings.toArray();
  const safeSettings = opts?.includeSecrets
    ? rawSettings
    : rawSettings.map((entry) => {
        const cleaned = { ...entry };
        delete cleaned.githubGistToken;
        delete cleaned.supabaseAccessToken;
        delete cleaned.supabaseRefreshToken;
        delete cleaned.supabaseAnonKey;
        delete cleaned.geminiApiKey;
        return cleaned;
      });

  const payload: BackupPayload = {
    version: 2,
    exportedAt: Date.now(),
    app: "alokasi",
    data: {
      settings: safeSettings,
      buckets: await database.buckets.toArray(),
      subBuckets: await database.subBuckets.toArray(),
      wallets: await database.wallets.toArray(),
      fixedCosts: await database.fixedCosts.toArray(),
      transactions: await database.transactions.toArray(),
      templates: await database.templates.toArray(),
      cycles: await database.cycles.toArray(),
      recurringRules: await database.recurringRules.toArray(),
      savingsGoals: await database.savingsGoals.toArray(),
      wishlistItems: await database.wishlistItems.toArray(),
      ious: await database.ious.toArray(),
      noSpendDays: await database.noSpendDays.toArray(),
      merchantRules: await database.merchantRules.toArray(),
    },
  };
  return JSON.stringify(payload, null, 2);
}

export async function importFullBackupJSON(
  rawJson: string,
  database: AlokasiDB = db
): Promise<void> {
  const parsed = JSON.parse(rawJson) as Partial<BackupPayload>;
  if (
    parsed.app !== "alokasi" ||
    (parsed.version !== 1 && parsed.version !== 2) ||
    !parsed.data
  ) {
    throw new Error("Invalid Alokasi backup file format");
  }

  const d = parsed.data;
  await database.transaction(
    "rw",
    [
      database.settings,
      database.buckets,
      database.subBuckets,
      database.wallets,
      database.fixedCosts,
      database.transactions,
      database.templates,
      database.cycles,
      database.recurringRules,
      database.savingsGoals,
      database.wishlistItems,
      database.ious,
      database.noSpendDays,
      database.merchantRules,
    ],
    async () => {
      await database.settings.clear();
      await database.buckets.clear();
      await database.subBuckets.clear();
      await database.wallets.clear();
      await database.fixedCosts.clear();
      await database.transactions.clear();
      await database.templates.clear();
      await database.cycles.clear();
      await database.recurringRules.clear();
      await database.savingsGoals.clear();
      await database.wishlistItems.clear();
      await database.ious.clear();
      await database.noSpendDays.clear();
      await database.merchantRules.clear();

      if (d.settings?.length) await database.settings.bulkPut(d.settings);
      if (d.buckets?.length) await database.buckets.bulkPut(d.buckets);
      if (d.subBuckets?.length) await database.subBuckets.bulkPut(d.subBuckets);
      if (d.wallets?.length) await database.wallets.bulkPut(d.wallets);
      if (d.fixedCosts?.length) await database.fixedCosts.bulkPut(d.fixedCosts);
      if (d.transactions?.length) await database.transactions.bulkPut(d.transactions);
      if (d.templates?.length) await database.templates.bulkPut(d.templates);
      if (d.cycles?.length) await database.cycles.bulkPut(d.cycles);
      if (d.recurringRules?.length)
        await database.recurringRules.bulkPut(d.recurringRules);
      if (d.savingsGoals?.length) await database.savingsGoals.bulkPut(d.savingsGoals);
      if (d.wishlistItems?.length)
        await database.wishlistItems.bulkPut(d.wishlistItems);
      if (d.ious?.length) await database.ious.bulkPut(d.ious);
      if (d.noSpendDays?.length) await database.noSpendDays.bulkPut(d.noSpendDays);
      if (d.merchantRules?.length)
        await database.merchantRules.bulkPut(d.merchantRules);
    }
  );
}

function escapeCSV(val: string | number): string {
  const raw = String(val);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export async function exportTransactionsCSV(database: AlokasiDB = db): Promise<string> {
  const [transactions, buckets, wallets] = await Promise.all([
    database.transactions.orderBy("date").reverse().toArray(),
    database.buckets.toArray(),
    database.wallets.toArray(),
  ]);

  const bucketMap = new Map(buckets.map((b) => [b.id, b.name]));
  const walletMap = new Map(wallets.map((w) => [w.id, w.name]));

  const headers = [
    "Date",
    "Type",
    "Amount (IDR)",
    "Bucket",
    "Wallet",
    "Note",
    "Cycle",
  ];
  const rows = transactions.map((tx) => {
    const bucketLabel =
      tx.type === "expense" && tx.splits?.length
        ? tx.splits.map((s) => `${bucketMap.get(s.bucketId) ?? s.bucketId}:${s.amount}`).join(" | ")
        : tx.type === "bucket_transfer"
          ? `${bucketMap.get(tx.fromBucketId ?? "") ?? ""} -> ${bucketMap.get(tx.toBucketId ?? "") ?? ""}`
          : tx.autoSplitIncome
            ? "Auto-Split"
            : bucketMap.get(tx.bucketId ?? "") ?? "";

    const walletLabel =
      tx.type === "wallet_transfer"
        ? `${walletMap.get(tx.walletId) ?? ""} -> ${walletMap.get(tx.toWalletId ?? "") ?? ""}`
        : walletMap.get(tx.walletId) ?? "";

    return [
      tx.date,
      tx.type,
      tx.amount,
      bucketLabel,
      walletLabel,
      tx.note,
      tx.cycleKey,
    ]
      .map(escapeCSV)
      .join(",");
  });

  return [headers.join(","), ...rows].join("\n");
}

export async function resetAllData(database: AlokasiDB = db): Promise<void> {
  await database.transaction(
    "rw",
    [
      database.settings,
      database.buckets,
      database.subBuckets,
      database.wallets,
      database.fixedCosts,
      database.transactions,
      database.templates,
      database.cycles,
      database.recurringRules,
      database.savingsGoals,
      database.wishlistItems,
      database.ious,
      database.noSpendDays,
      database.merchantRules,
    ],
    async () => {
      await database.settings.clear();
      await database.buckets.clear();
      await database.subBuckets.clear();
      await database.wallets.clear();
      await database.fixedCosts.clear();
      await database.transactions.clear();
      await database.templates.clear();
      await database.cycles.clear();
      await database.recurringRules.clear();
      await database.savingsGoals.clear();
      await database.wishlistItems.clear();
      await database.ious.clear();
      await database.noSpendDays.clear();
      await database.merchantRules.clear();

      await database.settings.put({ ...DEFAULT_SETTINGS, updatedAt: Date.now() });
      await database.wallets.bulkPut(DEFAULT_WALLETS);
      await database.buckets.bulkPut(DEFAULT_BUCKETS);
      await database.subBuckets.bulkPut(DEFAULT_SUB_BUCKETS);
      await database.templates.bulkPut(DEFAULT_TEMPLATES);
    }
  );
  resetSeedCache();
}

export async function upsertRecurringRule(
  rule: Omit<RecurringRule, "id"> & { id?: string },
  database: AlokasiDB = db
): Promise<string> {
  const id = rule.id ?? createId("rec");
  await database.recurringRules.put({
    ...rule,
    id,
    name: rule.name.trim(),
    amount: Math.max(0, Math.round(rule.amount)),
    dueDay: Math.max(1, Math.min(31, Math.round(rule.dueDay))),
  });
  return id;
}

export async function toggleRecurringRule(
  id: string,
  database: AlokasiDB = db
): Promise<void> {
  const existing = await database.recurringRules.get(id);
  if (!existing) return;
  await database.recurringRules.update(id, { active: !existing.active });
}

export async function deleteRecurringRule(
  id: string,
  database: AlokasiDB = db
): Promise<void> {
  await database.recurringRules.delete(id);
}

export async function logRecurringRuleNow(
  rule: RecurringRule,
  cycleKey: string,
  todayISO: string,
  database: AlokasiDB = db
): Promise<string> {
  const txId = createId("tx");
  await database.transaction(
    "rw",
    [database.transactions, database.recurringRules],
    async () => {
      await database.transactions.put({
        id: txId,
        cycleKey,
        date: todayISO,
        createdAt: Date.now(),
        type: "expense",
        amount: Math.max(0, Math.round(rule.amount)),
        bucketId: rule.bucketId,
        subBucketId: rule.subBucketId,
        walletId: rule.walletId,
        note: rule.name,
        tags: ["recurring"],
      });
      await database.recurringRules.update(rule.id, {
        lastLoggedCycleKey: cycleKey,
        lastLoggedDate: todayISO,
      });
    }
  );
  return txId;
}

export async function upsertSavingsGoal(
  goal: Omit<SavingsGoal, "id" | "createdAt"> & { id?: string; createdAt?: number },
  database: AlokasiDB = db
): Promise<string> {
  const id = goal.id ?? createId("goal");
  await database.savingsGoals.put({
    ...goal,
    id,
    name: goal.name.trim(),
    targetAmount: Math.max(1, Math.round(goal.targetAmount)),
    currentAmount: Math.max(0, Math.round(goal.currentAmount)),
    createdAt: goal.createdAt ?? Date.now(),
  });
  return id;
}

export async function contributeToGoal(
  goalId: string,
  amount: number,
  database: AlokasiDB = db
): Promise<void> {
  const goal = await database.savingsGoals.get(goalId);
  if (!goal) return;
  const delta = Math.round(amount);
  await database.savingsGoals.update(goalId, {
    currentAmount: Math.max(0, goal.currentAmount + delta),
  });
}

export async function deleteSavingsGoal(
  id: string,
  database: AlokasiDB = db
): Promise<void> {
  await database.savingsGoals.delete(id);
}

export async function addWishlistItem(
  item: {
    name: string;
    amount: number;
    bucketId: string;
    note?: string;
    links?: string[];
    cooldownHours: number;
  },
  database: AlokasiDB = db
): Promise<string> {
  const id = createId("wish");
  const now = Date.now();
  const cleanHours = Math.max(1, Math.round(item.cooldownHours));
  const cleanLinks = (item.links ?? [])
    .map((u) => u.trim())
    .filter(Boolean)
    .slice(0, 5);
  await database.wishlistItems.put({
    id,
    name: item.name.trim(),
    amount: Math.max(0, Math.round(item.amount)),
    bucketId: item.bucketId,
    note: (item.note ?? "").trim(),
    links: cleanLinks.length > 0 ? cleanLinks : undefined,
    cooldownHours: cleanHours,
    createdAt: now,
    unlockAt: now + cleanHours * 3_600_000,
    status: "cooling",
  });
  return id;
}

export async function resolveWishlistItem(
  id: string,
  resolution: "purchased" | "skipped",
  opts?: { cycleKey: string; walletId: string; date: string },
  database: AlokasiDB = db
): Promise<void> {
  const item = await database.wishlistItems.get(id);
  if (!item) return;

  await database.transaction(
    "rw",
    [database.wishlistItems, database.transactions],
    async () => {
      if (resolution === "purchased" && opts) {
        await database.transactions.put({
          id: createId("tx"),
          cycleKey: opts.cycleKey,
          date: opts.date,
          createdAt: Date.now(),
          type: "expense",
          amount: item.amount,
          bucketId: item.bucketId,
          walletId: opts.walletId,
          note: item.name,
          tags: ["wishlist"],
        });
      }
      await database.wishlistItems.update(id, { status: resolution });
    }
  );
}

export async function deleteWishlistItem(
  id: string,
  database: AlokasiDB = db
): Promise<void> {
  await database.wishlistItems.delete(id);
}

export async function upsertIOU(
  iou: Omit<IOURecord, "id" | "createdAt"> & { id?: string; createdAt?: number },
  database: AlokasiDB = db
): Promise<string> {
  const id = iou.id ?? createId("iou");
  await database.ious.put({
    ...iou,
    id,
    person: iou.person.trim(),
    note: iou.note.trim(),
    amount: Math.max(1, Math.round(iou.amount)),
    createdAt: iou.createdAt ?? Date.now(),
  });
  return id;
}

export async function toggleSettleIOU(
  id: string,
  database: AlokasiDB = db
): Promise<void> {
  const existing = await database.ious.get(id);
  if (!existing) return;
  const nextStatus = existing.status === "open" ? "settled" : "open";
  await database.ious.update(id, {
    status: nextStatus,
    settledAt: nextStatus === "settled" ? Date.now() : undefined,
  });
}

export async function deleteIOU(id: string, database: AlokasiDB = db): Promise<void> {
  await database.ious.delete(id);
}

export async function toggleNoSpendDay(
  dateISO: string,
  database: AlokasiDB = db
): Promise<boolean> {
  const existing = await database.noSpendDays.get(dateISO);
  if (existing) {
    await database.noSpendDays.delete(dateISO);
    return false;
  }
  await database.noSpendDays.put({ date: dateISO, markedAt: Date.now() });
  return true;
}

export async function upsertMerchantRule(
  rule: Omit<MerchantRule, "id" | "updatedAt" | "hitCount"> & {
    id?: string;
    hitCount?: number;
  },
  database: AlokasiDB = db
): Promise<string> {
  const keyword = rule.keyword.trim().toLowerCase();
  if (!keyword) {
    throw new Error("Keyword is required");
  }
  const existing = await database.merchantRules
    .where("keyword")
    .equals(keyword)
    .first();

  const id = rule.id ?? existing?.id ?? createId("mr");
  await database.merchantRules.put({
    id,
    keyword,
    bucketId: rule.bucketId,
    subBucketId: rule.subBucketId,
    walletId: rule.walletId,
    hitCount: rule.hitCount ?? (existing ? existing.hitCount + 1 : 1),
    updatedAt: Date.now(),
  });
  return id;
}

export async function learnMerchantRule(
  params: {
    note: string;
    bucketId: string;
    subBucketId?: string;
    walletId?: string;
  },
  database: AlokasiDB = db
): Promise<string | null> {
  const keyword = extractLearnableKeyword(params.note);
  if (!keyword || !params.bucketId) return null;
  return upsertMerchantRule(
    {
      keyword,
      bucketId: params.bucketId,
      subBucketId: params.subBucketId,
      walletId: params.walletId,
    },
    database
  );
}

export async function deleteMerchantRule(
  id: string,
  database: AlokasiDB = db
): Promise<void> {
  await database.merchantRules.delete(id);
}

export function previewAutoSplit(
  amount: number,
  buckets: Bucket[]
): Array<{ bucket: Bucket; amount: number }> {
  const active = buckets.filter((b) => !b.archived).sort((a, b) => a.sortOrder - b.sortOrder);
  const map = allocateByPercentage(
    amount,
    active.map((b) => ({ id: b.id, percentage: b.percentage }))
  );
  return active.map((bucket) => ({ bucket, amount: map[bucket.id] ?? 0 }));
}
