import { useEffect, useMemo, useRef, useState } from "react";
import { App as CapApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { WhatsNewSheet } from "@/components/WhatsNewSheet";
import { AlokasiLogo } from "@/components/ui/AlokasiLogo";
import { CelebrationBurst } from "@/components/ui/CelebrationBurst";
import { ElasticScrollContainer } from "@/components/ui/ElasticScrollContainer";
import { Icon } from "@/components/ui/Icon";
import { togglePrivacyBlur, updateSettings } from "@/db/actions";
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
import {
  pullLatestFromGistIfNewer,
  runGistAutoSyncNow,
  subscribeSyncStatus,
  type SyncStatusState,
} from "@/lib/autoSync";
import {
  desktopWindowClose,
  desktopWindowMinimize,
  desktopWindowStartDragging,
  desktopWindowToggleMaximize,
  isTauriDesktop,
  setDesktopAlwaysOnTop,
  setDesktopCustomTitlebar,
  setDesktopMinimizeToTray,
} from "@/lib/desktop";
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
  const [syncStatus, setSyncStatus] = useState<SyncStatusState>("idle");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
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
  const desktopSidebarInitRef = useRef(false);
  const prevGistTokenRef = useRef<string | undefined>(undefined);
  const inTauri = isTauriDesktop();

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
    return subscribeSyncStatus(setSyncStatus);
  }, []);

  useEffect(() => {
    if (!ready || !settings) return;
    if (!desktopSidebarInitRef.current) {
      desktopSidebarInitRef.current = true;
      if (settings.desktopStartSidebarCollapsed) {
        setSidebarCollapsed(true);
      }
    }
    if (inTauri) {
      void setDesktopCustomTitlebar(settings.desktopCustomTitlebar ?? true);
      void setDesktopMinimizeToTray(settings.desktopMinimizeToTray ?? true);
      void setDesktopAlwaysOnTop(settings.desktopAlwaysOnTop ?? false);
    }
  }, [
    ready,
    inTauri,
    settings,
    settings?.desktopCustomTitlebar,
    settings?.desktopMinimizeToTray,
    settings?.desktopAlwaysOnTop,
    settings?.desktopStartSidebarCollapsed,
  ]);

  useEffect(() => {
    if (!ready) return;
    void runGistAutoSyncNow(false, "two_way");

    const onWindowFocus = () => {
      void pullLatestFromGistIfNewer(false);
    };
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void pullLatestFromGistIfNewer(false);
      }
    }, 30_000);
    window.addEventListener("focus", onWindowFocus);
    return () => {
      window.removeEventListener("focus", onWindowFocus);
      window.clearInterval(interval);
    };
  }, [ready]);

  useEffect(() => {
    const token = settings?.githubGistToken;
    const prev = prevGistTokenRef.current;
    prevGistTokenRef.current = token;
    if (ready && token && !prev) {
      void pullLatestFromGistIfNewer(false);
    }
  }, [ready, settings?.githubGistToken]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable);

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openQuickAdd({ tab: "expense" });
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
        e.preventDefault();
        setSidebarCollapsed((v) => !v);
        return;
      }

      if (isTyping || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[role="dialog"][data-state="open"]')) return;

      const key = e.key.toLowerCase();
      if (key === "n") {
        e.preventDefault();
        openQuickAdd({ tab: "expense" });
      } else if (key === "1") {
        navigateTab("home");
      } else if (key === "2") {
        navigateTab("activity");
      } else if (key === "3") {
        navigateTab("insights");
      } else if (key === "4") {
        navigateTab("plan");
      } else if (key === "5") {
        navigateTab("buckets");
      } else if (key === "6") {
        navigateTab("settings");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
  const activePageTitle = t(
    settings.language,
    activeTab === "home"
      ? "nav.home"
      : activeTab === "activity"
        ? "nav.activity"
        : activeTab === "insights"
          ? "nav.insights"
          : activeTab === "plan"
            ? "nav.plan"
            : activeTab === "buckets"
              ? "nav.buckets"
              : "nav.settings"
  );

  const handleDesktopManualSync = async () => {
    const ok = await runGistAutoSyncNow(true, "two_way");
    setToast(
      ok
        ? settings.language === "id"
          ? "Sinkronisasi cloud selesai"
          : "Cloud sync completed"
        : settings.language === "id"
          ? "Gagal sinkronisasi cloud"
          : "Cloud sync failed"
    );
  };

  return (
    <div className="relative mx-auto h-dvh w-full max-w-md overflow-hidden bg-canvas text-foreground lg:max-w-none lg:flex lg:flex-row">
      {/* Notion-Style Collapsible Left Sidebar (Desktop) */}
      <aside
        className={cn(
          "hidden lg:flex lg:shrink-0 lg:flex-col lg:justify-between lg:border-r lg:border-border/80 lg:bg-surface-low transition-[width,opacity] duration-200 ease-out overflow-hidden",
          sidebarCollapsed ? "lg:w-0 lg:border-r-0 lg:opacity-0" : "lg:w-60 lg:opacity-100"
        )}
      >
        <div className="flex flex-col gap-3 p-3">
          {/* Workspace Switcher Row */}
          <div className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5">
            <div className="flex min-w-0 items-center gap-2">
              <AlokasiLogo size={22} />
              <span className="truncate text-sm font-semibold tracking-tight text-foreground">
                Alokasi
              </span>
              <span className="rounded bg-surface-high px-1.5 py-0.5 text-[10px] font-medium text-muted tabular-nums">
                v{APP_VERSION}
              </span>
            </div>
            <button
              type="button"
              title="Toggle sidebar (Ctrl+\)"
              aria-label="Collapse sidebar"
              onClick={() => setSidebarCollapsed(true)}
              className="inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-high hover:text-foreground cursor-pointer"
            >
              <Icon name="keyboard_double_arrow_left" size={17} />
            </button>
          </div>

          {/* Notion-Style Quick Command / Quick Log Bar */}
          <button
            type="button"
            onClick={() => {
              void triggerHaptic("medium");
              openQuickAdd({ tab: "expense" });
            }}
            className="flex w-full items-center justify-between rounded-lg border border-border/80 bg-surface px-2.5 py-1.5 text-xs text-muted transition-colors hover:border-foreground/20 hover:text-foreground cursor-pointer"
          >
            <span className="inline-flex items-center gap-2">
              <Icon name="add_circle" size={16} className="text-primary" />
              <span className="font-medium text-foreground">
                {t(settings.language, "quickAdd.title")}
              </span>
            </span>
            <kbd className="rounded border border-border bg-surface-high px-1.5 py-0.5 text-[10px] font-medium text-muted">
              Ctrl K
            </kbd>
          </button>

          {/* Grouped Notion Workspace Navigation */}
          <nav aria-label="Desktop workspace navigation" className="space-y-4 pt-1">
            <div className="space-y-0.5">
              <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted/75">
                {settings.language === "id" ? "Ruang Kerja" : "Workspace"}
              </p>
              {(
                [
                  { id: "home", labelKey: "nav.home", icon: "home", shortcut: "1" },
                  { id: "activity", labelKey: "nav.activity", icon: "receipt_long", shortcut: "2" },
                  { id: "insights", labelKey: "nav.insights", icon: "insights", shortcut: "3" },
                  { id: "plan", labelKey: "nav.plan", icon: "flag", shortcut: "4" },
                ] as const
              ).map((item) => {
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTab(item.id)}
                    className={cn(
                      "group flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-[13px] transition-colors cursor-pointer",
                      active
                        ? "bg-surface-high font-semibold text-foreground"
                        : "font-medium text-muted hover:bg-surface-high/60 hover:text-foreground"
                    )}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon
                        name={item.icon}
                        size={17}
                        filled={active}
                        className={active ? "text-primary" : "text-muted group-hover:text-foreground"}
                      />
                      <span>{t(settings.language, item.labelKey)}</span>
                      {item.id === "plan" && showPlanBadge && (
                        <span className="size-1.5 rounded-full bg-warning" />
                      )}
                    </span>
                    <span className="text-[10px] text-muted/50 opacity-0 transition-opacity group-hover:opacity-100 tabular-nums">
                      {item.shortcut}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="space-y-0.5">
              <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted/75">
                {settings.language === "id" ? "Keuangan & Alat" : "Finance & Tools"}
              </p>
              <button
                type="button"
                onClick={() => navigateTab("buckets")}
                className={cn(
                  "group flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-[13px] transition-colors cursor-pointer",
                  activeTab === "buckets"
                    ? "bg-surface-high font-semibold text-foreground"
                    : "font-medium text-muted hover:bg-surface-high/60 hover:text-foreground"
                )}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon
                    name="pie_chart"
                    size={17}
                    filled={activeTab === "buckets"}
                    className={activeTab === "buckets" ? "text-primary" : "text-muted group-hover:text-foreground"}
                  />
                  <span>{t(settings.language, "nav.buckets")}</span>
                </span>
                <span className="text-[10px] text-muted/50 opacity-0 transition-opacity group-hover:opacity-100 tabular-nums">
                  5
                </span>
              </button>

              <button
                type="button"
                onClick={() => setCalcOpen(true)}
                className="group flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] font-medium text-muted transition-colors hover:bg-surface-high/60 hover:text-foreground cursor-pointer"
              >
                <Icon name="calculate" size={17} className="text-muted group-hover:text-foreground" />
                <span>{t(settings.language, "tools.calculator")}</span>
              </button>

              <button
                type="button"
                onClick={() => setAffordOpen(true)}
                className="group flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] font-medium text-muted transition-colors hover:bg-surface-high/60 hover:text-foreground cursor-pointer"
              >
                <Icon name="shopping_bag" size={17} className="text-muted group-hover:text-foreground" />
                <span>{t(settings.language, "tools.affordCheck")}</span>
              </button>
            </div>

            <div className="space-y-0.5">
              <p className="px-2 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted/75">
                {settings.language === "id" ? "Sistem" : "System"}
              </p>
              <button
                type="button"
                onClick={() => navigateTab("settings")}
                className={cn(
                  "group flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-[13px] transition-colors cursor-pointer",
                  activeTab === "settings"
                    ? "bg-surface-high font-semibold text-foreground"
                    : "font-medium text-muted hover:bg-surface-high/60 hover:text-foreground"
                )}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon
                    name="settings"
                    size={17}
                    filled={activeTab === "settings"}
                    className={activeTab === "settings" ? "text-primary" : "text-muted group-hover:text-foreground"}
                  />
                  <span>{t(settings.language, "nav.settings")}</span>
                </span>
                <span className="text-[10px] text-muted/50 opacity-0 transition-opacity group-hover:opacity-100 tabular-nums">
                  6
                </span>
              </button>

              <button
                type="button"
                onClick={() => setWhatsNewOpen(true)}
                className="group flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-[13px] font-medium text-muted transition-colors hover:bg-surface-high/60 hover:text-foreground cursor-pointer"
              >
                <Icon name="new_releases" size={17} className="text-muted group-hover:text-foreground" />
                <span>{t(settings.language, "settings.whatsNew")}</span>
              </button>
            </div>
          </nav>
        </div>

        {/* Sidebar Bottom Status */}
        <div className="border-t border-border/70 p-3">
          {settings.githubGistToken ? (
            <button
              type="button"
              disabled={syncStatus === "syncing"}
              onClick={handleDesktopManualSync}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs text-muted transition-colors hover:bg-surface-high hover:text-foreground disabled:opacity-60 cursor-pointer"
            >
              <span className="inline-flex items-center gap-2 font-medium">
                <Icon
                  name={syncStatus === "syncing" ? "sync" : "cloud_done"}
                  size={15}
                  className={cn(
                    syncStatus === "syncing"
                      ? "animate-spin text-primary"
                      : syncStatus === "error"
                        ? "text-danger"
                        : "text-primary"
                  )}
                />
                <span>
                  {syncStatus === "syncing"
                    ? settings.language === "id"
                      ? "Menyinkronkan..."
                      : "Syncing..."
                    : settings.language === "id"
                      ? "Tersinkron"
                      : "Synced"}
                </span>
              </span>
              <span className="text-[10px] text-muted tabular-nums">
                {settings.lastGistSyncedAt
                  ? new Date(settings.lastGistSyncedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : "Now"}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => navigateTab("settings")}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-surface-high hover:text-foreground cursor-pointer"
            >
              <Icon name="cloud_off" size={15} />
              <span>
                {settings.language === "id"
                  ? "Hubungkan Sync HP"
                  : "Connect Mobile Sync"}
              </span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content Workspace Column */}
      <div className="flex h-full flex-1 min-w-0 flex-col overflow-hidden">
        {/* Notion-Style Sticky Top Breadcrumb Bar / Custom Windows Title Bar (Desktop) */}
        <header
          onMouseDown={(e) => {
            if (!inTauri || !(settings.desktopCustomTitlebar ?? true)) return;
            if (e.button === 0 && !(e.target as HTMLElement).closest("button, a, input")) {
              void desktopWindowStartDragging();
            }
          }}
          onDoubleClick={(e) => {
            if (!inTauri || !(settings.desktopCustomTitlebar ?? true)) return;
            if (!(e.target as HTMLElement).closest("button, a, input")) {
              void desktopWindowToggleMaximize();
            }
          }}
          className={cn(
            "hidden lg:flex lg:h-12 lg:shrink-0 lg:items-center lg:justify-between lg:border-b lg:border-border/70 lg:bg-canvas/90 lg:backdrop-blur-md lg:select-none",
            inTauri && (settings.desktopCustomTitlebar ?? true) ? "lg:pl-6 lg:pr-0" : "lg:px-6"
          )}
        >
          <div className="flex min-w-0 items-center gap-2 text-xs">
            {sidebarCollapsed && (
              <button
                type="button"
                title="Open sidebar (Ctrl+\)"
                aria-label="Open sidebar"
                onClick={() => setSidebarCollapsed(false)}
                className="inline-flex size-7 items-center justify-center rounded-md text-muted transition-colors hover:bg-surface-high hover:text-foreground cursor-pointer"
              >
                <Icon name="menu" size={18} />
              </button>
            )}
            <span className="text-muted">Alokasi</span>
            <span className="text-muted/50">/</span>
            <span className="font-semibold text-foreground">{activePageTitle}</span>
            <span className="ml-1 rounded-md border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-muted tabular-nums">
              {summary.cycle.label}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {settings.githubGistToken && (
              <button
                type="button"
                disabled={syncStatus === "syncing"}
                onClick={handleDesktopManualSync}
                title="Sync now"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-muted transition-colors hover:bg-surface-high hover:text-foreground cursor-pointer"
              >
                <Icon
                  name={syncStatus === "syncing" ? "sync" : "cloud_done"}
                  size={15}
                  className={cn(
                    syncStatus === "syncing"
                      ? "animate-spin text-primary"
                      : syncStatus === "error"
                        ? "text-danger"
                        : "text-primary"
                  )}
                />
                <span>
                  {syncStatus === "syncing"
                    ? settings.language === "id"
                      ? "Sync..."
                      : "Syncing..."
                    : settings.language === "id"
                      ? "Sync"
                      : "Sync"}
                </span>
              </button>
            )}

            <button
              type="button"
              title={settings.privacyBlur ? "Show balances" : "Hide balances"}
              onClick={() => void togglePrivacyBlur()}
              className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-high hover:text-foreground cursor-pointer"
            >
              <Icon
                name={settings.privacyBlur ? "visibility_off" : "visibility"}
                size={17}
              />
            </button>

            <button
              type="button"
              title="Toggle theme"
              onClick={() =>
                void updateSettings({
                  theme: settings.theme === "light" ? "oled" : "light",
                })
              }
              className="inline-flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-high hover:text-foreground cursor-pointer"
            >
              <Icon
                name={settings.theme === "light" ? "dark_mode" : "light_mode"}
                size={17}
              />
            </button>

            <button
              type="button"
              onClick={() => openQuickAdd({ tab: "expense" })}
              className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-on-primary transition-opacity hover:opacity-90 cursor-pointer"
            >
              <Icon name="add" size={16} />
              <span>{settings.language === "id" ? "Catat Baru" : "New Entry"}</span>
            </button>

            {inTauri && (settings.desktopCustomTitlebar ?? true) && (
              <div className="ml-2 flex h-12 items-center border-l border-border/70">
                <button
                  type="button"
                  title="Minimize"
                  aria-label="Minimize window"
                  onClick={() => void desktopWindowMinimize()}
                  className="inline-flex h-12 w-11 items-center justify-center text-muted transition-colors hover:bg-surface-high hover:text-foreground cursor-pointer"
                >
                  <Icon name="remove" size={16} />
                </button>
                <button
                  type="button"
                  title="Maximize / Restore"
                  aria-label="Toggle maximize window"
                  onClick={() => void desktopWindowToggleMaximize()}
                  className="inline-flex h-12 w-11 items-center justify-center text-muted transition-colors hover:bg-surface-high hover:text-foreground cursor-pointer"
                >
                  <Icon name="crop_square" size={14} />
                </button>
                <button
                  type="button"
                  title={
                    settings.desktopMinimizeToTray ?? true
                      ? "Hide to system tray"
                      : "Close"
                  }
                  aria-label="Close window"
                  onClick={() => void desktopWindowClose()}
                  className="inline-flex h-12 w-11 items-center justify-center text-muted transition-colors hover:bg-danger hover:text-white cursor-pointer"
                >
                  <Icon name="close" size={16} />
                </button>
              </div>
            )}
          </div>
        </header>

        <ElasticScrollContainer
          scrollRef={scrollShellRef}
          className="app-scroll-shell flex-1 min-w-0 lg:h-auto"
        >
          <main className="safe-top-pad mx-auto w-full max-w-md px-4 pb-36 lg:max-w-5xl xl:max-w-6xl lg:px-10 lg:pt-6 lg:pb-14">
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
      </div>

      <CelebrationBurst burstKey={celebrationKey} />

      {/* Toast Feedback */}
      {toast && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(5.9rem+env(safe-area-inset-bottom))] z-40 mx-auto flex justify-center px-4 animate-fade-in lg:inset-x-auto lg:bottom-6 lg:right-6 lg:justify-end">
          <div className="glass-pill rounded-full px-4 py-2 text-xs font-medium text-foreground">
            {toast}
          </div>
        </div>
      )}

      {/* M3 Floating Glassmorphism Dock with Center + Quick Log (Mobile) */}
      <nav
        aria-label="Primary navigation"
        className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-30 mx-auto max-w-[calc(28rem-1.5rem)] rounded-[28px] glass-dock px-1.5 py-1.5 lg:hidden"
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
