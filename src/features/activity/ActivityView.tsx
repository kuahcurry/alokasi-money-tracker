import { useMemo, useState } from "react";
import { TransactionRow } from "@/components/TransactionRow";
import { SwipeableTransactionRow } from "@/components/SwipeableTransactionRow";
import { WalletGroupsGrid } from "@/components/WalletGroupsGrid";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { HeaderSettingsButton } from "@/components/ui/HeaderSettingsButton";
import { Icon } from "@/components/ui/Icon";
import { PageHelpButton } from "@/components/ui/PageHelpButton";
import { Sheet } from "@/components/ui/Sheet";
import { deleteTransaction, saveTransaction } from "@/db/actions";
import type {
  AppSettings,
  Bucket,
  IOURecord,
  SubBucket,
  Transaction,
  TransactionType,
  Wallet,
} from "@/db/types";
import type { CycleSummary } from "@/lib/allocator";
import { computeNetLiquidSummary } from "@/lib/analytics";
import { scheduleGistAutoSync } from "@/lib/autoSync";
import { formatIDR } from "@/lib/currency";
import { triggerHaptic } from "@/lib/haptics";
import { t } from "@/lib/i18n";
import { BUCKET_COLOR_TOKENS } from "@/lib/tokens";
import { cn, formatShortDate, getRelativeDateLabel, getTodayISO } from "@/lib/utils";

interface ActivityViewProps {
  settings: AppSettings;
  summary: CycleSummary;
  buckets: Bucket[];
  subBuckets: SubBucket[];
  wallets: Wallet[];
  ious: IOURecord[];
  allTransactions: Transaction[];
  dateFilter?: string | null;
  onClearDateFilter?: () => void;
  onEditTransaction: (tx: Transaction) => void;
  onOpenSettings?: () => void;
  onManageWallets?: () => void;
  onNotify?: (msg: string) => void;
  onCelebrate?: () => void;
}

export function ActivityView({
  settings,
  summary,
  buckets,
  subBuckets,
  wallets,
  ious,
  allTransactions,
  dateFilter,
  onClearDateFilter,
  onEditTransaction,
  onOpenSettings,
  onManageWallets,
  onNotify,
  onCelebrate,
}: ActivityViewProps) {
  const masked = settings.privacyBlur;
  const compact = settings.compactNumbers ?? true;
  const swipeEnabled = settings.swipeActionsEnabled ?? true;
  const lowThresh = settings.lowBalanceThreshold ?? 50_000;
  const lang = settings.language;

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | TransactionType>("all");
  const [bucketFilter, setBucketFilter] = useState<string>("all");
  const [walletFilter, setWalletFilter] = useState<string>("all");
  const [tagFilter, setTagFilter] = useState<string>("all");
  const [periodFilter, setPeriodFilter] = useState<
    "all" | "today" | "7d" | "cycle" | "date"
  >("all");
  const [pickedDate, setPickedDate] = useState<string>("");
  const [hasReceiptOnly, setHasReceiptOnly] = useState(false);
  const [receiptViewMode, setReceiptViewMode] = useState<"list" | "gallery">("gallery");
  const [previewReceiptTx, setPreviewReceiptTx] = useState<Transaction | null>(null);
  const [openFilterMenu, setOpenFilterMenu] = useState<
    "type" | "bucket" | "tag" | "period" | null
  >(null);
  const [pendingDeleteTx, setPendingDeleteTx] = useState<Transaction | null>(null);

  const bucketMap = useMemo(() => new Map(buckets.map((b) => [b.id, b])), [buckets]);
  const subBucketMap = useMemo(
    () => new Map(subBuckets.map((s) => [s.id, s])),
    [subBuckets]
  );
  const walletMap = useMemo(() => new Map(wallets.map((w) => [w.id, w])), [wallets]);

  const activeBuckets = useMemo(
    () => buckets.filter((b) => !b.archived).sort((a, b) => a.sortOrder - b.sortOrder),
    [buckets]
  );

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    for (const tx of allTransactions) {
      for (const tag of tx.tags ?? []) set.add(tag.toLowerCase());
    }
    return [...set].sort();
  }, [allTransactions]);

  const netLiquid = useMemo(
    () => computeNetLiquidSummary(summary.walletStats, ious),
    [summary.walletStats, ious]
  );

  const typeOptions: Array<{
    id: "all" | TransactionType;
    label: string;
    icon: string;
  }> = [
    { id: "all", label: t(lang, "activity.allTypes"), icon: "list" },
    { id: "expense", label: t(lang, "activity.expenses"), icon: "arrow_upward" },
    { id: "extra_income", label: t(lang, "activity.income"), icon: "arrow_downward" },
    {
      id: "bucket_transfer",
      label: t(lang, "activity.bucketMoves"),
      icon: "swap_horiz",
    },
    {
      id: "wallet_transfer",
      label: t(lang, "activity.walletMoves"),
      icon: "account_balance_wallet",
    },
  ];

  const activeTypeOption =
    typeOptions.find((o) => o.id === typeFilter) ?? typeOptions[0];
  const selectedBucket =
    bucketFilter === "all" ? null : bucketMap.get(bucketFilter) ?? null;

  const receiptCount = useMemo(
    () => allTransactions.filter((tx) => Boolean(tx.receiptImage)).length,
    [allTransactions]
  );

  const effectiveExactDate = dateFilter || (periodFilter === "date" && pickedDate ? pickedDate : null);

  const sevenDaysAgoISO = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
      d.getDate()
    ).padStart(2, "0")}`;
  }, []);

  const todayISO = getTodayISO();

  const periodLabel = useMemo(() => {
    if (effectiveExactDate) return formatShortDate(effectiveExactDate);
    if (periodFilter === "today") return t(lang, "activity.periodToday");
    if (periodFilter === "7d") return t(lang, "activity.period7d");
    if (periodFilter === "cycle") return t(lang, "activity.periodCycle");
    return t(lang, "activity.filterPeriod");
  }, [effectiveExactDate, periodFilter, lang]);

  const hasActiveFilter =
    typeFilter !== "all" ||
    bucketFilter !== "all" ||
    walletFilter !== "all" ||
    tagFilter !== "all" ||
    periodFilter !== "all" ||
    hasReceiptOnly ||
    Boolean(dateFilter);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allTransactions.filter((tx) => {
      if (effectiveExactDate && tx.date !== effectiveExactDate) return false;
      if (!effectiveExactDate) {
        if (periodFilter === "today" && tx.date !== todayISO) return false;
        if (periodFilter === "7d" && (tx.date < sevenDaysAgoISO || tx.date > todayISO)) {
          return false;
        }
        if (
          periodFilter === "cycle" &&
          tx.cycleKey !== summary.cycle.cycleKey &&
          (tx.date < summary.cycle.startDate || tx.date > summary.cycle.endDate)
        ) {
          return false;
        }
      }
      if (hasReceiptOnly && !tx.receiptImage) return false;
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      if (
        bucketFilter !== "all" &&
        tx.bucketId !== bucketFilter &&
        tx.fromBucketId !== bucketFilter &&
        tx.toBucketId !== bucketFilter &&
        !tx.splits?.some((s) => s.bucketId === bucketFilter)
      ) {
        return false;
      }
      if (
        walletFilter !== "all" &&
        tx.walletId !== walletFilter &&
        tx.toWalletId !== walletFilter
      ) {
        return false;
      }
      if (
        tagFilter !== "all" &&
        !tx.tags?.some((tag) => tag.toLowerCase() === tagFilter)
      ) {
        return false;
      }
      if (q) {
        const bName = tx.bucketId ? bucketMap.get(tx.bucketId)?.name ?? "" : "";
        const wName = walletMap.get(tx.walletId)?.name ?? "";
        const tagText = (tx.tags ?? []).map((tag) => `#${tag}`).join(" ");
        const haystack = `${tx.note} ${bName} ${wName} ${tagText}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    allTransactions,
    effectiveExactDate,
    periodFilter,
    todayISO,
    sevenDaysAgoISO,
    summary.cycle.cycleKey,
    summary.cycle.startDate,
    summary.cycle.endDate,
    hasReceiptOnly,
    typeFilter,
    bucketFilter,
    walletFilter,
    tagFilter,
    search,
    bucketMap,
    walletMap,
  ]);

  const grouped = useMemo(() => {
    const groups: Array<{ date: string; label: string; items: Transaction[] }> = [];
    const byDate = new Map<string, Transaction[]>();

    for (const tx of filtered) {
      const list = byDate.get(tx.date) ?? [];
      list.push(tx);
      byDate.set(tx.date, list);
    }

    const sortedDates = [...byDate.keys()].sort((a, b) => b.localeCompare(a));
    for (const date of sortedDates) {
      groups.push({
        date,
        label: getRelativeDateLabel(date),
        items: byDate.get(date) ?? [],
      });
    }
    return groups;
  }, [filtered]);

  const handleDuplicateTx = async (tx: Transaction) => {
    await saveTransaction({
      cycleKey: summary.cycle.cycleKey,
      date: getTodayISO(),
      type: tx.type,
      amount: tx.amount,
      bucketId: tx.bucketId,
      subBucketId: tx.subBucketId,
      splits: tx.splits,
      autoSplitIncome: tx.autoSplitIncome,
      countsTowardAllowance: tx.countsTowardAllowance,
      fromBucketId: tx.fromBucketId,
      toBucketId: tx.toBucketId,
      walletId: tx.walletId,
      toWalletId: tx.toWalletId,
      adminFee: tx.adminFee,
      parkingFee: tx.parkingFee,
      note: tx.note,
      tags: tx.tags,
    });
    void triggerHaptic("success");
    scheduleGistAutoSync();
    onCelebrate?.();
    onNotify?.(`Logged again: ${tx.note || formatIDR(tx.amount, { compact, masked })}`);
  };

  return (
    <div className="space-y-4 pb-4 lg:space-y-5">
      <div className="space-y-3 lg:flex lg:items-end lg:justify-between lg:gap-4 lg:space-y-0 lg:border-b lg:border-border/60 lg:pb-4">
        <header className="flex items-center justify-between gap-2 pt-1 lg:pt-0">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground lg:text-2xl">
              {t(lang, "activity.title")}
            </h1>
            <p className="text-xs text-muted">{t(lang, "activity.subtitle")}</p>
          </div>
          <div className="flex items-center gap-2">
            <PageHelpButton page="activity" />
            <div className="lg:hidden">
              <HeaderSettingsButton onClick={onOpenSettings} language={lang} />
            </div>
          </div>
        </header>

        {/* Net Liquid Balance Strip */}
        <Card className="flex items-center justify-between gap-4 px-4 py-3 text-xs tabular-nums lg:min-w-[280px]">
        <div className="min-w-0">
          <p className="font-semibold text-foreground">{t(lang, "insights.netLiquid")}</p>
          <p className="truncate text-[11px] text-muted">
            {formatIDR(netLiquid.walletsTotal, { compact, masked })} +{" "}
            {formatIDR(netLiquid.owedToMeTotal, { compact, masked })} -{" "}
            {formatIDR(netLiquid.iOweTotal, { compact, masked })}
          </p>
        </div>
        <p
          className={cn(
            "shrink-0 text-sm font-bold",
            netLiquid.netLiquid < 0 ? "text-danger" : "text-primary"
          )}
        >
          {formatIDR(netLiquid.netLiquid, { compact, masked })}
        </p>
      </Card>
      </div>

      {/* 4 Payment Method Account Groups */}
      <WalletGroupsGrid
        walletStats={summary.walletStats}
        lowBalanceThreshold={lowThresh}
        includeEwalletInLowAlerts={settings.lowBalanceIncludeEwallet ?? false}
        desktopFourCols
        compact={compact}
        masked={masked}
        language={lang}
        activeWalletFilter={walletFilter}
        onFilterWallet={(id) =>
          setWalletFilter((prev) => (prev === id ? "all" : id))
        }
        onManageWallets={onManageWallets}
        onNotify={onNotify}
      />

      {dateFilter && (
        <div className="flex items-center justify-between rounded-2xl border border-primary/30 bg-primary/10 px-3.5 py-2 text-xs">
          <span className="inline-flex items-center gap-1.5 truncate font-medium text-primary">
            <Icon name="calendar_today" size={14} />
            <span>
              {t(lang, "activity.filteringDate")}: {formatShortDate(dateFilter)}
            </span>
          </span>
          <button
            type="button"
            onClick={() => {
              void triggerHaptic("light");
              onClearDateFilter?.();
            }}
            className="inline-flex shrink-0 items-center gap-1 font-semibold text-primary cursor-pointer"
          >
            <Icon name="close" size={14} />
            <span>{t(lang, "activity.clearFilters")}</span>
          </button>
        </div>
      )}

      {walletFilter !== "all" && (
        <div className="flex items-center justify-between rounded-2xl border border-primary/30 bg-primary/10 px-3.5 py-2 text-xs">
          <span className="truncate font-medium text-primary">
            {t(lang, "activity.filtering")}: {walletMap.get(walletFilter)?.name ?? "Account"}
          </span>
          <button
            type="button"
            onClick={() => setWalletFilter("all")}
            className="inline-flex shrink-0 items-center gap-1 font-semibold text-primary cursor-pointer"
          >
            <Icon name="close" size={14} />
            <span>{t(lang, "activity.clearFilters")}</span>
          </button>
        </div>
      )}

      {/* Search & Notion-Style Database Filter Toolbar */}
      <div className="space-y-2.5 lg:flex lg:items-center lg:justify-between lg:gap-3 lg:space-y-0 lg:border-b lg:border-border/60 lg:pb-3">
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-surface px-3.5 py-2.5 focus-within:border-primary lg:w-full lg:max-w-xs lg:rounded-xl lg:py-2">
          <Icon name="search" size={18} className="text-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t(lang, "activity.searchPlaceholder")}
            className="w-full bg-transparent text-sm text-foreground outline-none placeholder:text-muted"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="text-muted hover:text-foreground cursor-pointer"
            >
              <Icon name="close" size={16} />
            </button>
          )}
        </div>

        <div className="relative">
          <div className="flex flex-wrap items-center gap-2">
            {/* Type Trigger */}
            <button
              type="button"
              onClick={() =>
                setOpenFilterMenu((m) => (m === "type" ? null : "type"))
              }
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                typeFilter !== "all" || openFilterMenu === "type"
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-border bg-surface text-foreground hover:bg-surface-high"
              )}
            >
              <Icon name={activeTypeOption.icon} size={14} />
              <span>
                {typeFilter === "all"
                  ? t(lang, "activity.filterType")
                  : activeTypeOption.label}
              </span>
              <Icon name="expand_more" size={15} />
            </button>

            {/* Bucket Trigger */}
            <button
              type="button"
              onClick={() =>
                setOpenFilterMenu((m) => (m === "bucket" ? null : "bucket"))
              }
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                selectedBucket || openFilterMenu === "bucket"
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-border bg-surface text-foreground hover:bg-surface-high"
              )}
            >
              {selectedBucket ? (
                <span
                  className={cn(
                    "size-2 rounded-full",
                    BUCKET_COLOR_TOKENS[selectedBucket.color].bgSolid
                  )}
                />
              ) : (
                <Icon name="pie_chart" size={14} />
              )}
              <span>
                {selectedBucket
                  ? selectedBucket.name
                  : t(lang, "activity.filterBucket")}
              </span>
              <Icon name="expand_more" size={15} />
            </button>

            {/* Tag Trigger */}
            {availableTags.length > 0 && (
              <button
                type="button"
                onClick={() =>
                  setOpenFilterMenu((m) => (m === "tag" ? null : "tag"))
                }
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  tagFilter !== "all" || openFilterMenu === "tag"
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-surface text-foreground hover:bg-surface-high"
                )}
              >
                <Icon name="tag" size={14} />
                <span>
                  {tagFilter === "all"
                    ? t(lang, "activity.filterTag")
                    : `#${tagFilter}`}
                </span>
                <Icon name="expand_more" size={15} />
              </button>
            )}

            {/* Period / Date Trigger */}
            <button
              type="button"
              onClick={() =>
                setOpenFilterMenu((m) => (m === "period" ? null : "period"))
              }
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                periodFilter !== "all" || Boolean(effectiveExactDate) || openFilterMenu === "period"
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-border bg-surface text-foreground hover:bg-surface-high"
              )}
            >
              <Icon name="calendar_today" size={14} />
              <span>{periodLabel}</span>
              <Icon name="expand_more" size={15} />
            </button>

            {/* Has Receipt Filter Chip */}
            {receiptCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  void triggerHaptic("light");
                  setHasReceiptOnly((v) => !v);
                  setOpenFilterMenu(null);
                }}
                className={cn(
                  "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer",
                  hasReceiptOnly
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-surface text-foreground hover:bg-surface-high"
                )}
              >
                <Icon name="receipt_long" size={14} />
                <span>{t(lang, "activity.hasReceipt")}</span>
                <span className="rounded-full bg-surface-high px-1.5 py-0.2 text-[10px] tabular-nums">
                  {receiptCount}
                </span>
              </button>
            )}

            {/* Clear Filters */}
            {hasActiveFilter && (
              <button
                type="button"
                onClick={() => {
                  void triggerHaptic("light");
                  setTypeFilter("all");
                  setBucketFilter("all");
                  setWalletFilter("all");
                  setTagFilter("all");
                  setPeriodFilter("all");
                  setPickedDate("");
                  setHasReceiptOnly(false);
                  onClearDateFilter?.();
                  setOpenFilterMenu(null);
                }}
                className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-high px-2.5 py-1.5 text-xs font-medium text-muted hover:text-foreground cursor-pointer"
              >
                <Icon name="close" size={13} />
                <span>{t(lang, "activity.clearFilters")}</span>
              </button>
            )}
          </div>

          {openFilterMenu !== null && (
            <>
              <div
                aria-hidden="true"
                onClick={() => setOpenFilterMenu(null)}
                className="fixed inset-0 z-30"
              />
              <div className="animate-pop-origin absolute left-0 right-0 top-full z-40 mt-2 rounded-2xl border border-border bg-surface p-2 shadow-xl lg:left-auto lg:w-72">
                {openFilterMenu === "type" && (
                  <div className="space-y-1">
                    {typeOptions.map((opt) => {
                      const active = typeFilter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            void triggerHaptic("light");
                            setTypeFilter(opt.id);
                            setOpenFilterMenu(null);
                          }}
                          className={cn(
                            "flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer",
                            active
                              ? "bg-primary/15 text-primary"
                              : "text-foreground hover:bg-surface-high"
                          )}
                        >
                          <span className="flex items-center gap-2">
                            <Icon name={opt.icon} size={15} />
                            <span>{opt.label}</span>
                          </span>
                          {active && <Icon name="check" size={16} />}
                        </button>
                      );
                    })}
                  </div>
                )}

                {openFilterMenu === "bucket" && (
                  <div className="space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        void triggerHaptic("light");
                        setBucketFilter("all");
                        setOpenFilterMenu(null);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer",
                        bucketFilter === "all"
                          ? "bg-primary/15 text-primary"
                          : "text-foreground hover:bg-surface-high"
                      )}
                    >
                      <span className="flex items-center gap-2">
                        <Icon name="pie_chart" size={15} />
                        <span>{t(lang, "activity.allBuckets")}</span>
                      </span>
                      {bucketFilter === "all" && <Icon name="check" size={16} />}
                    </button>

                    {activeBuckets.map((b) => {
                      const token = BUCKET_COLOR_TOKENS[b.color];
                      const active = bucketFilter === b.id;
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => {
                            void triggerHaptic("light");
                            setBucketFilter(b.id);
                            setOpenFilterMenu(null);
                          }}
                          className={cn(
                            "flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer",
                            active
                              ? "bg-primary/15 text-primary"
                              : "text-foreground hover:bg-surface-high"
                          )}
                        >
                          <span className="flex items-center gap-2">
                            <span className={cn("size-2.5 rounded-full", token.bgSolid)} />
                            <Icon name={b.icon} size={15} className={token.text} />
                            <span>{b.name}</span>
                          </span>
                          {active && <Icon name="check" size={16} />}
                        </button>
                      );
                    })}
                  </div>
                )}

                {openFilterMenu === "period" && (
                  <div className="space-y-1.5 p-1">
                    {(
                      [
                        { id: "all", label: t(lang, "activity.periodAll"), icon: "all_inclusive" },
                        { id: "today", label: t(lang, "activity.periodToday"), icon: "today" },
                        { id: "7d", label: t(lang, "activity.period7d"), icon: "date_range" },
                        { id: "cycle", label: t(lang, "activity.periodCycle"), icon: "event_repeat" },
                      ] as const
                    ).map((opt) => {
                      const active = !effectiveExactDate && periodFilter === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            void triggerHaptic("light");
                            onClearDateFilter?.();
                            setPickedDate("");
                            setPeriodFilter(opt.id);
                            setOpenFilterMenu(null);
                          }}
                          className={cn(
                            "flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors cursor-pointer",
                            active
                              ? "bg-primary/15 text-primary"
                              : "text-foreground hover:bg-surface-high"
                          )}
                        >
                          <span className="flex items-center gap-2">
                            <Icon name={opt.icon} size={15} />
                            <span>{opt.label}</span>
                          </span>
                          {active && <Icon name="check" size={16} />}
                        </button>
                      );
                    })}

                    <div className="space-y-1 border-t border-border pt-2 px-1">
                      <label className="block text-[11px] font-semibold text-muted">
                        {t(lang, "activity.pickDate")}
                      </label>
                      <input
                        type="date"
                        value={pickedDate || dateFilter || ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          onClearDateFilter?.();
                          if (val) {
                            setPickedDate(val);
                            setPeriodFilter("date");
                            setOpenFilterMenu(null);
                          } else {
                            setPickedDate("");
                            setPeriodFilter("all");
                          }
                        }}
                        className="w-full rounded-xl border border-border bg-surface-high px-3 py-2 text-xs font-medium text-foreground outline-none focus:border-primary"
                      />
                    </div>
                  </div>
                )}

                {openFilterMenu === "tag" && (
                  <div className="flex flex-wrap gap-1.5 p-1">
                    <button
                      type="button"
                      onClick={() => {
                        void triggerHaptic("light");
                        setTagFilter("all");
                        setOpenFilterMenu(null);
                      }}
                      className={cn(
                        "rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer",
                        tagFilter === "all"
                          ? "border-primary bg-primary/15 text-primary"
                          : "border-border bg-surface-high text-muted"
                      )}
                    >
                      {t(lang, "activity.allTags")}
                    </button>
                    {availableTags.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => {
                          void triggerHaptic("light");
                          setTagFilter(tag);
                          setOpenFilterMenu(null);
                        }}
                        className={cn(
                          "rounded-full border px-3 py-1.5 text-xs font-medium cursor-pointer",
                          tagFilter === tag
                            ? "border-primary bg-primary/15 text-primary"
                            : "border-border bg-surface-high text-foreground"
                        )}
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Receipt Gallery View Switcher when filtering by receipts */}
      {hasReceiptOnly && filtered.length > 0 && (
        <div className="flex items-center justify-between px-1 text-xs">
          <span className="font-semibold text-muted tabular-nums">
            {filtered.length} {t(lang, "activity.receiptsFound")}
          </span>
          <div className="inline-flex rounded-full border border-border bg-surface-high p-0.5 text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => setReceiptViewMode("gallery")}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1 cursor-pointer",
                receiptViewMode === "gallery"
                  ? "bg-primary text-on-primary"
                  : "text-muted hover:text-foreground"
              )}
            >
              <Icon name="grid_view" size={13} />
              <span>{t(lang, "activity.gallery")}</span>
            </button>
            <button
              type="button"
              onClick={() => setReceiptViewMode("list")}
              className={cn(
                "inline-flex items-center gap-1 rounded-full px-2.5 py-1 cursor-pointer",
                receiptViewMode === "list"
                  ? "bg-primary text-on-primary"
                  : "text-muted hover:text-foreground"
              )}
            >
              <Icon name="view_list" size={13} />
              <span>{t(lang, "activity.list")}</span>
            </button>
          </div>
        </div>
      )}

      {/* Grouped Swipeable Ledger or Receipt Gallery */}
      {grouped.length === 0 ? (
        <Card className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
          <Icon name="filter_list_off" size={28} className="text-muted" />
          <p className="text-sm font-medium text-foreground">
            {t(lang, "activity.noMatching")}
          </p>
          <p className="max-w-xs text-xs leading-relaxed text-muted">
            {t(lang, "activity.clearHint")}
          </p>
        </Card>
      ) : hasReceiptOnly && receiptViewMode === "gallery" ? (
        <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4 lg:gap-3">
          {filtered.map((tx) => (
            <button
              key={tx.id}
              type="button"
              onClick={() => setPreviewReceiptTx(tx)}
              className="group overflow-hidden rounded-2xl border border-border bg-surface text-left transition-transform active:scale-[0.98] cursor-pointer"
            >
              <div className="aspect-[4/3] w-full overflow-hidden bg-surface-high">
                {tx.receiptImage && (
                  <img
                    src={tx.receiptImage}
                    alt={tx.note || "Receipt"}
                    className="size-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                )}
              </div>
              <div className="space-y-0.5 p-2.5">
                <p className="truncate text-xs font-semibold text-foreground">
                  {tx.note || (tx.bucketId ? bucketMap.get(tx.bucketId)?.name : "Receipt")}
                </p>
                <div className="flex items-center justify-between gap-1 text-[11px] tabular-nums">
                  <span className="text-muted">{formatShortDate(tx.date)}</span>
                  <span className="font-bold text-foreground">
                    {formatIDR(tx.amount, { compact, masked })}
                  </span>
                </div>
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="space-y-4">
          {grouped.map((group) => (
            <section key={group.date} className="space-y-1.5">
              <div className="flex items-center justify-between px-1">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
                  {group.label}
                </h2>
                {swipeEnabled && (
                  <span className="text-[10px] text-muted lg:hidden">
                    {t(lang, "activity.swipeHint")}
                  </span>
                )}
              </div>
              <Card className="divide-y divide-border/50 p-1">
                {group.items.map((tx) =>
                  swipeEnabled ? (
                    <SwipeableTransactionRow
                      key={tx.id}
                      tx={tx}
                      bucketMap={bucketMap}
                      subBucketMap={subBucketMap}
                      walletMap={walletMap}
                      masked={masked}
                      duplicateLabel={t(lang, "activity.again")}
                      deleteLabel={t(lang, "activity.delete")}
                      onSelect={onEditTransaction}
                      onDuplicate={handleDuplicateTx}
                      onRequestDelete={setPendingDeleteTx}
                    />
                  ) : (
                    <TransactionRow
                      key={tx.id}
                      tx={tx}
                      bucketMap={bucketMap}
                      subBucketMap={subBucketMap}
                      walletMap={walletMap}
                      masked={masked}
                      onSelect={onEditTransaction}
                    />
                  )
                )}
              </Card>
            </section>
          ))}
        </div>
      )}

      <Sheet
        open={Boolean(previewReceiptTx)}
        onOpenChange={(o) => {
          if (!o) setPreviewReceiptTx(null);
        }}
        title={previewReceiptTx?.note || t(lang, "activity.receiptPreview")}
        description={
          previewReceiptTx
            ? `${formatShortDate(previewReceiptTx.date)} · ${formatIDR(
                previewReceiptTx.amount,
                { masked }
              )}`
            : undefined
        }
      >
        {previewReceiptTx?.receiptImage && (
          <div className="space-y-3">
            <img
              src={previewReceiptTx.receiptImage}
              alt={previewReceiptTx.note || "Receipt"}
              className="max-h-[60dvh] w-full rounded-2xl border border-border object-contain bg-surface-high"
            />
            <Button
              variant="primary"
              className="w-full"
              onClick={() => {
                const target = previewReceiptTx;
                setPreviewReceiptTx(null);
                onEditTransaction(target);
              }}
            >
              <Icon name="edit" size={16} />
              <span>{t(lang, "quickAdd.editTitle")}</span>
            </Button>
          </div>
        )}
      </Sheet>

      <ConfirmDialog
        open={Boolean(pendingDeleteTx)}
        onOpenChange={(o) => {
          if (!o) setPendingDeleteTx(null);
        }}
        title={t(lang, "activity.deleteTitle")}
        description={`${t(lang, "activity.deleteDesc")} "${pendingDeleteTx?.note || formatIDR(pendingDeleteTx?.amount ?? 0)}"?`}
        confirmLabel={t(lang, "activity.delete")}
        tone="danger"
        onConfirm={async () => {
          if (!pendingDeleteTx) return;
          await deleteTransaction(pendingDeleteTx.id);
          scheduleGistAutoSync();
          setPendingDeleteTx(null);
          onNotify?.(t(lang, "activity.deletedToast"));
        }}
      />
    </div>
  );
}
