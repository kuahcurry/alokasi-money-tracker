import { useEffect, useMemo, useState } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { db } from "@/db/database";
import { ensureInitialized } from "@/db/seed";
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
} from "@/db/types";
import { computeCycleSummary, type CycleSummary } from "@/lib/allocator";
import { getDueRecurringRules } from "@/lib/analytics";
import {
  getCycleWindow,
  getShiftedCycleWindow,
  type CycleWindow,
} from "@/lib/cycle";
import { syncNativeStatusBar } from "@/lib/native";

export interface AlokasiDataState {
  ready: boolean;
  settings: AppSettings | null;
  buckets: Bucket[];
  activeBuckets: Bucket[];
  subBuckets: SubBucket[];
  wallets: Wallet[];
  fixedCosts: FixedCost[];
  templates: QuickTemplate[];
  allTransactions: Transaction[];
  cycleTransactions: Transaction[];
  prevCycleTransactions: Transaction[];
  cycles: CycleSnapshot[];
  recurringRules: RecurringRule[];
  dueRecurringRules: RecurringRule[];
  savingsGoals: SavingsGoal[];
  wishlistItems: WishlistItem[];
  ious: IOURecord[];
  noSpendDays: NoSpendDay[];
  merchantRules: MerchantRule[];
  currentCycleWindow: CycleWindow | null;
  cycleWindow: CycleWindow | null;
  summary: CycleSummary | null;
}

export function useAlokasiData(cycleOffset = 0): AlokasiDataState {
  const [seeded, setSeeded] = useState(false);

  useEffect(() => {
    let mounted = true;
    ensureInitialized().then(() => {
      if (mounted) setSeeded(true);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const settings = useLiveQuery(() => db.settings.get("default"), []);
  const buckets = useLiveQuery(() => db.buckets.orderBy("sortOrder").toArray(), []) ?? [];
  const subBuckets =
    useLiveQuery(() => db.subBuckets.orderBy("sortOrder").toArray(), []) ?? [];
  const wallets = useLiveQuery(() => db.wallets.orderBy("sortOrder").toArray(), []) ?? [];
  const fixedCosts = useLiveQuery(() => db.fixedCosts.toArray(), []) ?? [];
  const templates =
    useLiveQuery(() => db.templates.orderBy("sortOrder").toArray(), []) ?? [];
  const allTransactions =
    useLiveQuery(
      () => db.transactions.orderBy("createdAt").reverse().toArray(),
      []
    ) ?? [];
  const cycles = useLiveQuery(() => db.cycles.toArray(), []) ?? [];
  const recurringRules = useLiveQuery(() => db.recurringRules.toArray(), []) ?? [];
  const savingsGoals =
    useLiveQuery(() => db.savingsGoals.orderBy("sortOrder").toArray(), []) ?? [];
  const wishlistItems =
    useLiveQuery(() => db.wishlistItems.orderBy("unlockAt").toArray(), []) ?? [];
  const ious =
    useLiveQuery(() => db.ious.orderBy("createdAt").reverse().toArray(), []) ?? [];
  const noSpendDays = useLiveQuery(() => db.noSpendDays.toArray(), []) ?? [];
  const merchantRules =
    useLiveQuery(() => db.merchantRules.orderBy("updatedAt").reverse().toArray(), []) ??
    [];

  useEffect(() => {
    const mode = settings?.theme ?? "oled";
    const root = document.documentElement;
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");

    const applyTheme = () => {
      const shouldBeDark =
        mode === "oled" || (mode === "system" && mediaQuery.matches);
      root.classList.toggle("dark", shouldBeDark);
      const themeMeta = document.querySelector('meta[name="theme-color"]');
      if (themeMeta) {
        themeMeta.setAttribute("content", shouldBeDark ? "#000000" : "#F6F7F9");
      }
      void syncNativeStatusBar(shouldBeDark);
    };

    applyTheme();
    mediaQuery.addEventListener("change", applyTheme);
    return () => mediaQuery.removeEventListener("change", applyTheme);
  }, [settings?.theme]);

  const activeBuckets = useMemo(
    () => buckets.filter((b) => !b.archived).sort((a, b) => a.sortOrder - b.sortOrder),
    [buckets]
  );

  const currentCycleWindow = useMemo(() => {
    if (!settings) return null;
    return getCycleWindow(new Date(), settings.cycleType, settings.paydayDay);
  }, [settings?.cycleType, settings?.paydayDay]);

  const cycleWindow = useMemo(() => {
    if (!settings) return null;
    return getShiftedCycleWindow(
      new Date(),
      settings.cycleType,
      settings.paydayDay,
      cycleOffset
    );
  }, [settings?.cycleType, settings?.paydayDay, cycleOffset]);

  const prevCycleWindow = useMemo(() => {
    if (!settings) return null;
    return getShiftedCycleWindow(
      new Date(),
      settings.cycleType,
      settings.paydayDay,
      cycleOffset - 1
    );
  }, [settings?.cycleType, settings?.paydayDay, cycleOffset]);

  const cycleTransactions = useMemo(() => {
    if (!cycleWindow) return [];
    return allTransactions.filter(
      (tx) =>
        tx.cycleKey === cycleWindow.cycleKey ||
        (tx.date >= cycleWindow.startDate && tx.date <= cycleWindow.endDate)
    );
  }, [allTransactions, cycleWindow]);

  const prevCycleTransactions = useMemo(() => {
    if (!prevCycleWindow) return [];
    return allTransactions.filter(
      (tx) =>
        tx.cycleKey === prevCycleWindow.cycleKey ||
        (tx.date >= prevCycleWindow.startDate && tx.date <= prevCycleWindow.endDate)
    );
  }, [allTransactions, prevCycleWindow]);

  const summary = useMemo(() => {
    if (!settings || !cycleWindow) return null;
    return computeCycleSummary({
      settings,
      cycle: cycleWindow,
      buckets,
      subBuckets,
      fixedCosts,
      wallets,
      cycleTransactions,
      allTransactions,
    });
  }, [
    settings,
    cycleWindow,
    buckets,
    subBuckets,
    fixedCosts,
    wallets,
    cycleTransactions,
    allTransactions,
  ]);

  const dueRecurringRules = useMemo(() => {
    if (!currentCycleWindow) return [];
    return getDueRecurringRules(recurringRules, currentCycleWindow, new Date());
  }, [recurringRules, currentCycleWindow]);

  const ready = Boolean(seeded && settings && cycleWindow && summary);

  return {
    ready,
    settings: settings ?? null,
    buckets,
    activeBuckets,
    subBuckets,
    wallets,
    fixedCosts,
    templates,
    allTransactions,
    cycleTransactions,
    prevCycleTransactions,
    cycles,
    recurringRules,
    dueRecurringRules,
    savingsGoals,
    wishlistItems,
    ious,
    noSpendDays,
    merchantRules,
    currentCycleWindow,
    cycleWindow,
    summary,
  };
}
