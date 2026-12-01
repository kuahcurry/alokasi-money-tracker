import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import {
  addWishlistItem,
  contributeToGoal,
  exportFullBackupJSON,
  importFullBackupJSON,
  learnMerchantRule,
  logRecurringRuleNow,
  resetAllData,
  resolveWishlistItem,
  saveTransaction,
  toggleNoSpendDay,
  toggleSettleIOU,
  upsertIOU,
  upsertRecurringRule,
  upsertSavingsGoal,
} from "@/db/actions";
import { AlokasiDB } from "@/db/database";
import { ensureInitialized } from "@/db/seed";

describe("AlokasiDB offline persistence & backup", () => {
  it("seeds defaults, saves transactions, and roundtrips Phase 1 + Phase 2 backup", async () => {
    const testDb = new AlokasiDB(`alokasi_test_${Date.now()}`);
    await ensureInitialized(testDb);

    const buckets = await testDb.buckets.toArray();
    expect(buckets).toHaveLength(3);
    expect(buckets.reduce((s, b) => s + b.percentage, 0)).toBe(100);

    const txId = await saveTransaction(
      {
        cycleKey: "2026-12-01",
        date: "2026-12-01",
        type: "expense",
        amount: 35_000,
        bucketId: "b_needs",
        subBucketId: "sb_food",
        walletId: "w_ewallet",
        note: "Nasi Padang",
        tags: ["food"],
      },
      testDb
    );
    expect(txId).toBeTruthy();

    // Phase 2 entities
    const recId = await upsertRecurringRule(
      {
        name: "Internet",
        amount: 300_000,
        frequency: "monthly",
        dueDay: 5,
        bucketId: "b_needs",
        walletId: "w_bank",
        icon: "event_repeat",
        active: true,
      },
      testDb
    );
    const rec = await testDb.recurringRules.get(recId);
    expect(rec).toBeTruthy();
    await logRecurringRuleNow(rec!, "2026-12-01", "2026-12-05", testDb);

    const goalId = await upsertSavingsGoal(
      {
        name: "Laptop",
        icon: "flag",
        color: "emerald",
        targetAmount: 10_000_000,
        currentAmount: 1_000_000,
        targetDate: "2027-12-01",
        sortOrder: 0,
      },
      testDb
    );
    await contributeToGoal(goalId, 500_000, testDb);
    expect((await testDb.savingsGoals.get(goalId))?.currentAmount).toBe(1_500_000);

    const wishId = await addWishlistItem(
      {
        name: "Headphones",
        amount: 400_000,
        bucketId: "b_wants",
        cooldownHours: 48,
      },
      testDb
    );
    await resolveWishlistItem(wishId, "skipped", undefined, testDb);
    expect((await testDb.wishlistItems.get(wishId))?.status).toBe("skipped");

    const iouId = await upsertIOU(
      {
        person: "Budi",
        amount: 50_000,
        direction: "owed_to_me",
        note: "Coffee",
        date: "2026-12-01",
        status: "open",
      },
      testDb
    );
    await toggleSettleIOU(iouId, testDb);
    expect((await testDb.ious.get(iouId))?.status).toBe("settled");

    await toggleNoSpendDay("2026-12-03", testDb);

    await learnMerchantRule(
      {
        note: "Kopi Kenangan Mantan",
        bucketId: "b_wants",
        walletId: "w_ewallet",
      },
      testDb
    );
    const learnedRules = await testDb.merchantRules.toArray();
    expect(learnedRules.some((r) => r.keyword === "kopi kenangan")).toBe(true);

    const backupJson = await exportFullBackupJSON(testDb);
    expect(backupJson).not.toContain("githubGistToken");
    expect(backupJson).not.toContain("geminiApiKey");
    await resetAllData(testDb);
    expect(await testDb.transactions.count()).toBe(0);
    expect(await testDb.savingsGoals.count()).toBe(0);
    expect(await testDb.merchantRules.count()).toBe(0);

    await importFullBackupJSON(backupJson, testDb);
    const restoredTxs = await testDb.transactions
      .orderBy("createdAt")
      .reverse()
      .toArray();
    expect(restoredTxs).toHaveLength(2);
    expect(restoredTxs.some((t) => t.note === "Nasi Padang")).toBe(true);
    expect(await testDb.savingsGoals.count()).toBe(1);
    expect(await testDb.noSpendDays.count()).toBe(1);
    expect(await testDb.merchantRules.count()).toBe(1);

    testDb.close();
  });
});
