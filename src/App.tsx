import { useEffect, useMemo, useRef, useState } from "react";
import { App as CapApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { WhatsNewSheet } from "@/components/WhatsNewSheet";
import { CelebrationBurst } from "@/components/ui/CelebrationBurst";
import { ElasticScrollContainer } from "@/components/ui/ElasticScrollContainer";
import { Icon } from "@/components/ui/Icon";
import { updateSettings } from "@/db/actions";
import type { Transaction } from "@/db/types";
import { ActivityView } from "@/features/activity/ActivityView";
import { BucketsView } from "@/features/buckets/BucketsView";
import { CycleRecapSheet } from "@/features/dashboard/CycleRecapSheet";
import { DashboardView } from "@/features/dashboard/DashboardView";
import { InsightsView } from "@/features/insights/InsightsView";
import { LockScreen } from "@/features/lock/LockScreen";
import { OnboardingView } from "@/features/onboarding/OnboardingView";
import { PlanView } from "@/features/plan/PlanView";
import { QuickAddSheet } from "@/features/quick-add/QuickAddSheet";
import { SettingsView } from "@/features/settings/SettingsView";
import { AffordabilitySheet } from "@/features/tools/AffordabilitySheet";
import { CalculatorSheet } from "@/features/tools/CalculatorSheet";
import { useAlokasiData } from "@/hooks/useAlokasiData";
import { computeCycleSummary } from "@/lib/allocator";
import { runGistAutoSyncNow } from "@/lib/autoSync";
import { getCycleWindow } from "@/lib/cycle";
import { fetchLiveFxRates, isFxStale } from "@/lib/fx";
import { setFeedbackPrefs, triggerHaptic } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import {
  checkForApkUpdate,
  consumePendingSharedReceipt,
  getInstalledAppVersion,
  onSharedReceipt,
  type ApkUpdateInfo,
  type SharedReceiptPayload,
} from "@/lib/updater";
import { cn } from "@/lib/utils";
import { APP_VERSION, DEFAULT_UPDATE_REPO } from "@/lib/version";

type NavTab = "home" | "buckets" | "activity" | "insights" | "plan" | "settings";
type PrimaryNavTab = "home" | "activity" | "insights" | "plan";

const DOCK_LEFT_ITEMS: Array<{
  id: PrimaryNavTab;
  labelKey: "nav.home" | "nav.activity";
  icon: string;
  slotIndex: number;
}> = [
  { id: "home", labelKey: "nav.home", icon: "home", slotIndex: 0 },
  { id: "activity", labelKey: "nav.activity", icon: "receipt_long", slotIndex: 1 },
];

const DOCK_RIGHT_ITEMS: Array<{
  id: PrimaryNavTab;
  labelKey: "nav.insights" | "nav.plan";
  icon: string;
  slotIndex: number;
}> = [
  { id: "insights", labelKey: "nav.insights", icon: "insights", slotIndex: 3 },
  { id: "plan", labelKey: "nav.plan", icon: "flag", slotIndex: 4 },
];

const DOCK_SLOT_INDEX: Record<NavTab, number> = {
  home: 0,
  activity: 1,
  insights: 3,
  plan: 4,
  buckets: -1,
  settings: -1,
};

export default function App() {
  const [cycleOffset, setCycleOffset] = useState(0);

  const {
    ready,
    settings,
    buckets,
    activeBuckets,
    subBuckets,
    wallets,
    fixedCosts,
    templates,
    allTransactions,
    cycleTransactions,
    prevCycleTransactions,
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
  } = useAlokasiData(cycleOffset);

  const [activeTab, setActiveTab] = useState<NavTab>("home");
  const [previousTab, setPreviousTab] = useState<PrimaryNavTab>("home");
  const [settingsInitialSheet, setSettingsInitialSheet] = useState<"wallets" | null>(
    null
  );
  const [planSubTab, setPlanSubTab] = useState<
    "goals" | "cooldown" | "ious" | "recurring"
  >("goals");
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddTab, setQuickAddTab] = useState<"expense" | "income" | "transfer">(
    "expense"
  );
  const [quickAddBucketId, setQuickAddBucketId] = useState<string | undefined>(
    undefined
  );
  const [quickAddAmount, setQuickAddAmount] = useState<number | undefined>(
    undefined
  );
  const [quickAddNote, setQuickAddNote] = useState<string | undefined>(undefined);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [pendingSharedReceipt, setPendingSharedReceipt] =
    useState<SharedReceiptPayload | null>(null);
  const [calcOpen, setCalcOpen] = useState(false);
  const [affordOpen, setAffordOpen] = useState(false);
  const [recapOpen, setRecapOpen] = useState(false);
  const [whatsNewOpen, setWhatsNewOpen] = useState(false);
  const [activityDateFilter, setActivityDateFilter] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [celebrationKey, setCelebrationKey] = useState(0);
  const [locked, setLocked] = useState(false);
  const [availableUpdate, setAvailableUpdate] = useState<ApkUpdateInfo | null>(null);
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const scrollShellRef = useRef<HTMLDivElement | null>(null);
  const initialLockCheckedRef = useRef(false);
  const hiddenAtRef = useRef<number | null>(null);
  const historyStackRef = useRef<NavTab[]>(["home"]);
  const activeTabRef = useRef<NavTab>("home");
  const quickAddOpenRef = useRef(false);
  const lastBackPressRef = useRef(0);
  const lastSharedReceiptAtRef = useRef<number | null>(null);
  const fxAutoRefreshTriedRef = useRef(false);
  const whatsNewCheckedRef = useRef(false);

  activeTabRef.current = activeTab;
  quickAddOpenRef.current = quickAddOpen;

  useEffect(() => {
    if (!ready || !settings) return;
    if (!initialLockCheckedRef.current) {
      initialLockCheckedRef.current = true;
      if (settings.pinHash && settings.pinSalt) {
        setLocked(true);
      }
    }
  }, [ready, settings]);

  useEffect(() => {
    if (!ready || !settings || !settings.onboardingCompleted || locked) return;
    if (whatsNewCheckedRef.current) return;
    whatsNewCheckedRef.current = true;
    if (settings.lastSeenVersion !== APP_VERSION) {
      setWhatsNewOpen(true);
    }
  }, [ready, settings, locked]);

  useEffect(() => {
    if (!settings) return;
    setFeedbackPrefs({
      haptics: settings.hapticsEnabled ?? true,
      sound: settings.soundEffects ?? true,
    });
  }, [settings?.hapticsEnabled, settings?.soundEffects, settings]);

  useEffect(() => {
    if (!ready) return;
    void runGistAutoSyncNow();
  }, [ready]);

  useEffect(() => {
    if (
      !ready ||
      !settings?.fxAutoRefresh ||
      fxAutoRefreshTriedRef.current ||
      typeof navigator === "undefined" ||
      !navigator.onLine
    ) {
      return;
    }
    if (!isFxStale(settings.fxUpdatedAt)) return;
    fxAutoRefreshTriedRef.current = true;

    void fetchLiveFxRates()
      .then((res) =>
        updateSettings({
          fxRates: { ...(settings.fxRates ?? {}), ...res.rates },
          fxUpdatedAt: res.updatedAt,
        })
      )
      .catch(() => {});
  }, [ready, settings?.fxAutoRefresh, settings?.fxUpdatedAt, settings?.fxRates]);

  useEffect(() => {
    if (!ready || !Capacitor.isNativePlatform()) return;
    getInstalledAppVersion()
      .then((installedVer) =>
        checkForApkUpdate(DEFAULT_UPDATE_REPO, installedVer)
      )
      .then((info) => {
        if (info.hasUpdate && info.apkUrl) {
          setAvailableUpdate(info);
        }
      })
      .catch(() => {});
  }, [ready]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "hidden") {
        void runGistAutoSyncNow();
      } else if (document.visibilityState === "visible") {
        void runGistAutoSyncNow();
      }

      if (!settings?.pinHash || !settings?.pinSalt) return;
      const mins = settings.autoLockMinutes ?? 5;
      if (mins < 0) return;

      if (document.visibilityState === "hidden") {
        hiddenAtRef.current = Date.now();
      } else if (document.visibilityState === "visible" && hiddenAtRef.current) {
        const elapsedMs = Date.now() - hiddenAtRef.current;
        hiddenAtRef.current = null;
        if (elapsedMs >= mins * 60_000) {
          setLocked(true);
        }
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [settings?.pinHash, settings?.pinSalt, settings?.autoLockMinutes]);

  useEffect(() => {
    const openQuickAddFromUrl = (rawUrl?: string | null) => {
      if (!rawUrl) return;
      if (
        rawUrl.startsWith("alokasi://add") ||
        rawUrl.includes("action=add")
      ) {
        setQuickAddTab("expense");
        setEditingTx(null);
        setQuickAddOpen(true);
      }
    };

    const params = new URLSearchParams(window.location.search);
    if (params.get("action") === "add") {
      openQuickAddFromUrl("?action=add");
      window.history.replaceState({}, "", window.location.pathname);
    }

    if (!Capacitor.isNativePlatform()) return;

    let urlHandle: { remove: () => Promise<void> } | null = null;
    let stateHandle: { remove: () => Promise<void> } | null = null;
    let removeShareListener: (() => void) | null = null;

    const handleIncomingSharedReceipt = (receipt: SharedReceiptPayload | null) => {
      if (!receipt || lastSharedReceiptAtRef.current === receipt.receivedAt) {
        return;
      }
      lastSharedReceiptAtRef.current = receipt.receivedAt;
      setPendingSharedReceipt(receipt);
      setEditingTx(null);
      setQuickAddTab("expense");
      setQuickAddOpen(true);
    };

    CapApp.getLaunchUrl()
      .then((res) => openQuickAddFromUrl(res?.url))
      .catch(() => {});

    void consumePendingSharedReceipt().then(handleIncomingSharedReceipt);

    void onSharedReceipt((receipt) => {
      void consumePendingSharedReceipt();
      handleIncomingSharedReceipt(receipt);
    }).then((unsub) => {
      removeShareListener = unsub;
    });

    CapApp.addListener("appUrlOpen", (event) => {
      openQuickAddFromUrl(event.url);
    }).then((h) => {
      urlHandle = h;
    });

    CapApp.addListener("appStateChange", (state) => {
      void runGistAutoSyncNow();
      if (state.isActive) {
        void consumePendingSharedReceipt().then(handleIncomingSharedReceipt);
      }
    }).then((h) => {
      stateHandle = h;
    });

    return () => {
      void urlHandle?.remove();
      void stateHandle?.remove();
      removeShareListener?.();
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const navigateTab = (
    tab: NavTab,
    opts?: {
      planSubTab?: "goals" | "cooldown" | "ious" | "recurring";
      openSettingsSheet?: "wallets";
    }
  ) => {
    if (
      (tab === "settings" || tab === "buckets") &&
      (activeTab === "home" ||
        activeTab === "activity" ||
        activeTab === "insights" ||
        activeTab === "plan")
    ) {
      setPreviousTab(activeTab);
    }
    if (opts?.openSettingsSheet) {
      setSettingsInitialSheet(opts.openSettingsSheet);
    } else if (tab !== "settings") {
      setSettingsInitialSheet(null);
    }
    if (opts?.planSubTab) {
      setPlanSubTab(opts.planSubTab);
    }
    if (tab === activeTab && !opts?.planSubTab) {
      void triggerHaptic("light");
      scrollShellRef.current?.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (tab !== activeTab) {
      void triggerHaptic("light");
      const stack = historyStackRef.current;
      if (stack[stack.length - 1] !== tab) {
        historyStackRef.current = [...stack.slice(-9), tab];
      }
      scrollShellRef.current?.scrollTo({ top: 0 });
    }
    setActiveTab(tab);
  };

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let listenerHandle: { remove: () => Promise<void> } | null = null;

    CapApp.addListener("backButton", () => {
      if (quickAddOpenRef.current) {
        setQuickAddOpen(false);
        return;
      }

      const openDialog = document.querySelector('[role="dialog"][data-state="open"]');
      if (openDialog) {
        document.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
        );
        return;
      }

      if (historyStackRef.current.length > 1) {
        const nextStack = historyStackRef.current.slice(0, -1);
        historyStackRef.current = nextStack;
        const target = nextStack[nextStack.length - 1] ?? "home";
        setActiveTab(target);
        return;
      }

      if (activeTabRef.current !== "home") {
        historyStackRef.current = ["home"];
        setActiveTab("home");
        return;
      }

      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        void CapApp.exitApp();
      } else {
        lastBackPressRef.current = now;
        setToast("Press back again to exit");
      }
    }).then((handle) => {
      listenerHandle = handle;
    });

    return () => {
      void listenerHandle?.remove();
    };
  }, []);

  const openQuickAdd = (opts?: {
    tab?: "expense" | "income" | "transfer";
    bucketId?: string;
    amount?: number;
    note?: string;
    tx?: Transaction;
  }) => {
    setQuickAddTab(opts?.tab ?? "expense");
    setQuickAddBucketId(opts?.bucketId);
    setQuickAddAmount(opts?.amount);
    setQuickAddNote(opts?.note);
    setEditingTx(opts?.tx ?? null);
    setQuickAddOpen(true);
  };

  const activeCycleWindow = currentCycleWindow ?? cycleWindow;

  const prevCycleSummary = useMemo(() => {
    if (!settings || !activeCycleWindow) return null;
    const prevDate = new Date(`${activeCycleWindow.startDate}T00:00:00`);
    prevDate.setDate(prevDate.getDate() - 1);
    const prevWindow = getCycleWindow(
      prevDate,
      settings.cycleType,
      settings.paydayDay
    );
    const prevTxs = allTransactions.filter(
      (tx) =>
        tx.cycleKey === prevWindow.cycleKey ||
        (tx.date >= prevWindow.startDate && tx.date <= prevWindow.endDate)
    );
    if (prevTxs.length === 0) return null;
    return computeCycleSummary({
      settings,
      cycle: prevWindow,
      buckets,
      subBuckets,
      fixedCosts,
      wallets,
      cycleTransactions: prevTxs,
      allTransactions,
    });
  }, [
    settings,
    cycleWindow,
    buckets,
    subBuckets,
    fixedCosts,
    wallets,
    allTransactions,
  ]);

  if (!ready || !settings || !cycleWindow || !summary) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas text-muted">
        <div className="flex items-center gap-2 text-sm font-medium">
          <Icon name="pie_chart" size={20} className="text-primary animate-pulse" />
          <span>Loading Alokasi...</span>
        </div>
      </div>
    );
  }

  if (!settings.onboardingCompleted) {
    return (
      <OnboardingView
        buckets={activeBuckets}
        wallets={wallets}
        onCompleted={() => setToast("Allowance configured")}
      />
    );
  }

  if (locked && settings.pinHash && settings.pinSalt) {
    return (
      <LockScreen
        pinHash={settings.pinHash}
        pinSalt={settings.pinSalt}
        biometricCredentialId={settings.biometricCredentialId}
        onUnlock={() => setLocked(false)}
      />
    );
  }

  const nowMs = Date.now();
  const hasUnlockedWishlist = wishlistItems.some(
    (w) => w.status === "cooling" && w.unlockAt <= nowMs
  );
  const showPlanBadge = dueRecurringRules.length > 0 || hasUnlockedWishlist;

  const visibleDueBills =
    settings.billReminderEnabled === false ? [] : dueRecurringRules;
  const showCycleRecapBanner = Boolean(
    prevCycleSummary &&
      activeCycleWindow &&
      settings.lastActiveCycleKey !== activeCycleWindow.cycleKey
  );
  const activePrimaryIndex = DOCK_SLOT_INDEX[activeTab];

  return (
    <div className="relative mx-auto h-dvh w-full max-w-md overflow-hidden bg-canvas text-foreground">
      <ElasticScrollContainer
        scrollRef={scrollShellRef}
        className="app-scroll-shell"
      >
        <main className="safe-top-pad px-4 pb-36">
          {availableUpdate?.hasUpdate &&
            !updateBannerDismissed &&
            activeTab !== "settings" && (
              <div className="glass-pill mb-3 flex items-center justify-between gap-2 rounded-2xl px-3.5 py-2.5 text-xs">
              <div className="flex min-w-0 items-center gap-2">
                <Icon name="system_update" size={16} className="shrink-0 text-primary" />
                <span className="truncate font-medium text-foreground">
                  Alokasi v{availableUpdate.latestVersion} available
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => navigateTab("settings")}
                  className="rounded-full bg-primary px-3 py-1 text-[11px] font-semibold text-on-primary cursor-pointer"
                >
                  Update
                </button>
                <button
                  type="button"
                  aria-label="Dismiss update banner"
                  onClick={() => setUpdateBannerDismissed(true)}
                  className="flex size-6 items-center justify-center rounded-full text-muted hover:text-foreground cursor-pointer"
                >
                  <Icon name="close" size={15} />
                </button>
              </div>
            </div>
          )}

        <div key={activeTab} className="animate-tab-in">
          {activeTab === "home" && (
            <DashboardView
              settings={settings}
              summary={summary}
              buckets={buckets}
              subBuckets={subBuckets}
              wallets={wallets}
              cycleTransactions={cycleTransactions}
              prevCycleTransactions={prevCycleTransactions}
              allTransactions={allTransactions}
              noSpendDays={noSpendDays}
              dueRecurringRules={visibleDueBills}
              cycleOffset={cycleOffset}
              onChangeCycleOffset={setCycleOffset}
              showCycleRecapBanner={showCycleRecapBanner}
              onOpenCycleRecap={() => setRecapOpen(true)}
              onOpenCalculator={() => setCalcOpen(true)}
              onOpenAffordability={() => setAffordOpen(true)}
              onOpenQuickAdd={openQuickAdd}
              onNavigateTab={navigateTab}
              onManageWallets={() =>
                navigateTab("settings", { openSettingsSheet: "wallets" })
              }
              onNotify={setToast}
              onCelebrate={() => setCelebrationKey((k) => k + 1)}
            />
          )}

          {activeTab === "buckets" && (
            <BucketsView
              settings={settings}
              summary={summary}
              activeBuckets={activeBuckets}
              subBuckets={subBuckets}
              fixedCosts={fixedCosts}
              wallets={wallets}
              onBack={() => {
                if (historyStackRef.current.length > 1) {
                  historyStackRef.current = historyStackRef.current.slice(0, -1);
                }
                setActiveTab(previousTab);
              }}
              onOpenSettings={() => navigateTab("settings")}
              onOpenCycleRecap={prevCycleSummary ? () => setRecapOpen(true) : undefined}
              onNotify={setToast}
            />
          )}

          {activeTab === "activity" && (
            <ActivityView
              settings={settings}
              summary={summary}
              buckets={buckets}
              subBuckets={subBuckets}
              wallets={wallets}
              ious={ious}
              allTransactions={allTransactions}
              dateFilter={activityDateFilter}
              onClearDateFilter={() => setActivityDateFilter(null)}
              onEditTransaction={(tx) => openQuickAdd({ tx })}
              onOpenSettings={() => navigateTab("settings")}
              onManageWallets={() =>
                navigateTab("settings", { openSettingsSheet: "wallets" })
              }
              onNotify={setToast}
              onCelebrate={() => setCelebrationKey((k) => k + 1)}
            />
          )}

          {activeTab === "insights" && (
            <InsightsView
              settings={settings}
              summary={summary}
              buckets={buckets}
              cycleTransactions={cycleTransactions}
              prevCycleTransactions={prevCycleTransactions}
              allTransactions={allTransactions}
              noSpendDays={noSpendDays}
              wishlistItems={wishlistItems}
              ious={ious}
              cycleOffset={cycleOffset}
              onChangeCycleOffset={setCycleOffset}
              onInspectDate={(dateISO) => {
                setActivityDateFilter(dateISO);
                navigateTab("activity");
              }}
              onOpenSettings={() => navigateTab("settings")}
            />
          )}

          {activeTab === "plan" && (
            <PlanView
              key={planSubTab}
              settings={settings}
              summary={summary}
              activeBuckets={activeBuckets}
              wallets={wallets}
              allTransactions={allTransactions}
              recurringRules={recurringRules}
              dueRecurringRules={dueRecurringRules}
              savingsGoals={savingsGoals}
              wishlistItems={wishlistItems}
              ious={ious}
              noSpendDays={noSpendDays}
              initialSubTab={planSubTab}
              onOpenAffordability={() => setAffordOpen(true)}
              onOpenSettings={() => navigateTab("settings")}
              onNotify={setToast}
            />
          )}

          {activeTab === "settings" && (
            <SettingsView
              settings={settings}
              activeBuckets={activeBuckets}
              wallets={wallets}
              walletStats={summary.walletStats}
              templates={templates}
              merchantRules={merchantRules}
              initialUpdateInfo={availableUpdate}
              initialOpenSheet={settingsInitialSheet}
              onConsumeInitialSheet={() => setSettingsInitialSheet(null)}
              onOpenBuckets={() => navigateTab("buckets")}
              onOpenWhatsNew={() => setWhatsNewOpen(true)}
              onBack={() => {
                if (historyStackRef.current.length > 1) {
                  historyStackRef.current = historyStackRef.current.slice(0, -1);
                }
                setActiveTab(previousTab);
              }}
              onNotify={setToast}
            />
          )}
        </div>
      </main>
      </ElasticScrollContainer>

      <CelebrationBurst burstKey={celebrationKey} />

      {/* Toast Feedback */}
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.9rem+env(safe-area-inset-bottom))] z-40 mx-auto flex justify-center px-4 animate-fade-in">
          <div className="glass-pill rounded-full px-4 py-2 text-xs font-medium text-foreground">
            {toast}
          </div>
        </div>
      )}

      {/* M3 Floating Glassmorphism Dock with Center + Quick Log */}
      <nav
        aria-label="Primary navigation"
        className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 mx-auto max-w-[calc(28rem-1.5rem)] rounded-[28px] glass-dock px-1.5 py-1.5"
      >
        <div className="relative grid grid-cols-5 items-center px-2 py-1">
          {activePrimaryIndex >= 0 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-y-1 left-2 right-2"
            >
              <div
                className="flex h-full w-1/5 flex-col items-center justify-center gap-0.5 transition-transform duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none will-change-transform"
                style={{
                  transform: `translate3d(${activePrimaryIndex * 100}%, 0, 0)`,
                }}
              >
                <span className="h-7 w-12 rounded-full bg-primary/18" />
                <span className="text-[11px] opacity-0 select-none">.</span>
              </div>
            </div>
          )}

          {DOCK_LEFT_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTab(item.id)}
                className="relative z-10 flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-2xl cursor-pointer"
              >
                <span
                  className={cn(
                    "relative flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-150",
                    active ? "text-primary" : "text-muted"
                  )}
                >
                  <Icon name={item.icon} size={20} filled={active} />
                </span>
                <span
                  className={cn(
                    "text-[11px] font-medium",
                    active ? "text-foreground" : "text-muted"
                  )}
                >
                  {t(settings.language, item.labelKey)}
                </span>
              </button>
            );
          })}

          <div className="relative z-10 flex items-center justify-center">
            <button
              type="button"
              aria-label="Quick add transaction"
              onClick={() => {
                void triggerHaptic("medium");
                openQuickAdd({ tab: "expense" });
              }}
              className="dock-fab-center flex size-12 items-center justify-center rounded-2xl bg-primary text-on-primary hover:opacity-95 active:scale-[0.94] cursor-pointer"
            >
              <Icon name="add" size={26} />
            </button>
          </div>

          {DOCK_RIGHT_ITEMS.map((item) => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTab(item.id)}
                className="relative z-10 flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-2xl cursor-pointer"
              >
                <span
                  className={cn(
                    "relative flex h-7 w-12 items-center justify-center rounded-full transition-colors duration-150",
                    active ? "text-primary" : "text-muted"
                  )}
                >
                  <Icon name={item.icon} size={20} filled={active} />
                  {item.id === "plan" && showPlanBadge && (
                    <span className="absolute right-2 top-1 size-1.5 rounded-full bg-warning" />
                  )}
                </span>
                <span
                  className={cn(
                    "text-[11px] font-medium",
                    active ? "text-foreground" : "text-muted"
                  )}
                >
                  {t(settings.language, item.labelKey)}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Quick-Add Sheet */}
      <QuickAddSheet
        open={quickAddOpen}
        onOpenChange={setQuickAddOpen}
        initialTab={quickAddTab}
        initialBucketId={quickAddBucketId}
        initialAmount={quickAddAmount}
        initialNote={quickAddNote}
        editingTx={editingTx}
        sharedReceipt={pendingSharedReceipt}
        onConsumeSharedReceipt={() => setPendingSharedReceipt(null)}
        cycleKey={editingTx?.cycleKey ?? (activeCycleWindow ?? cycleWindow).cycleKey}
        settings={settings}
        activeBuckets={activeBuckets}
        subBuckets={subBuckets}
        wallets={wallets}
        templates={templates}
        merchantRules={merchantRules}
        savingsGoals={savingsGoals}
        summary={summary}
        masked={settings.privacyBlur}
        onOpenCalculator={() => setCalcOpen(true)}
        onSaved={(msg) => {
          setToast(msg);
          if (
            !msg.startsWith("Removed") &&
            !msg.includes("deleted")
          ) {
            setCelebrationKey((k) => k + 1);
          }
        }}
      />

      <CalculatorSheet
        open={calcOpen}
        onOpenChange={setCalcOpen}
        summary={summary}
        language={settings.language}
        onSendToQuickLog={(amount, note) =>
          openQuickAdd({
            tab: "expense",
            bucketId: quickAddBucketId,
            amount,
            note,
          })
        }
      />

      <AffordabilitySheet
        open={affordOpen}
        onOpenChange={setAffordOpen}
        summary={summary}
        settings={settings}
        allTransactions={allTransactions}
        savingsGoalsCount={savingsGoals.length}
        masked={settings.privacyBlur}
        language={settings.language}
        onNotify={setToast}
        onBuyNow={({ bucketId, amount, note }) =>
          openQuickAdd({ tab: "expense", bucketId, amount, note })
        }
      />

      <CycleRecapSheet
        open={recapOpen}
        onOpenChange={setRecapOpen}
        prevSummary={prevCycleSummary}
        currentCycleKey={(activeCycleWindow ?? cycleWindow).cycleKey}
        savingsGoals={savingsGoals}
        masked={settings.privacyBlur}
        language={settings.language}
        onCompleted={(msg, celebrate) => {
          setToast(msg);
          if (celebrate) setCelebrationKey((k) => k + 1);
        }}
      />

      <WhatsNewSheet
        open={whatsNewOpen}
        onDismiss={() => {
          setWhatsNewOpen(false);
          if (settings.lastSeenVersion !== APP_VERSION) {
            void updateSettings({ lastSeenVersion: APP_VERSION });
          }
        }}
        language={settings.language}
      />
    </div>
  );
}
