import { useMemo, useState } from "react";
import { Button } from "@/components/ui/Button";
import { Icon } from "@/components/ui/Icon";
import { Sheet } from "@/components/ui/Sheet";
import type { WalletCategory } from "@/db/types";
import type { WalletStat } from "@/lib/allocator";
import { formatIDR } from "@/lib/currency";
import { triggerHaptic } from "@/lib/haptics";
import { t, type AppLanguage } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { resolveWalletCardTheme } from "@/lib/walletCardThemes";
import {
  groupWalletStats,
  inferWalletCategory,
} from "@/lib/walletGroups";

interface WalletGroupsGridProps {
  walletStats: WalletStat[];
  lowBalanceThreshold?: number;
  includeEwalletInLowAlerts?: boolean;
  desktopFourCols?: boolean;
  compact: boolean;
  masked: boolean;
  language?: AppLanguage;
  activeWalletFilter?: string;
  onFilterWallet?: (walletId: string) => void;
  onManageWallets?: () => void;
  onNotify?: (msg: string) => void;
}

async function copyTextSafe(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function WalletGroupsGrid({
  walletStats,
  lowBalanceThreshold = 0,
  includeEwalletInLowAlerts = false,
  desktopFourCols = false,
  compact,
  masked,
  language,
  activeWalletFilter = "all",
  onFilterWallet,
  onManageWallets,
  onNotify,
}: WalletGroupsGridProps) {
  const [selectedCategory, setSelectedCategory] = useState<WalletCategory | null>(
    null
  );
  const [expandedWalletId, setExpandedWalletId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const groups = useMemo(
    () => groupWalletStats(walletStats, lowBalanceThreshold),
    [walletStats, lowBalanceThreshold]
  );

  const activeCategory = useMemo(() => {
    if (!activeWalletFilter || activeWalletFilter === "all") return null;
    const found = walletStats.find((w) => w.wallet.id === activeWalletFilter);
    return found ? inferWalletCategory(found.wallet) : null;
  }, [activeWalletFilter, walletStats]);

  const activeGroup = useMemo(
    () => groups.find((g) => g.category === selectedCategory) ?? null,
    [groups, selectedCategory]
  );

  const getGroupLabel = (cat: WalletCategory): string =>
    t(
      language,
      `wallets.${cat}` as
        | "wallets.cash"
        | "wallets.bank"
        | "wallets.ewallet"
        | "wallets.paylater"
    );

  const handleCopyAccountNumber = async (walletId: string, accountNumber: string) => {
    const ok = await copyTextSafe(accountNumber);
    if (ok) {
      void triggerHaptic("success");
      setCopiedId(walletId);
      onNotify?.(`${t(language, "wallets.copied")}: ${accountNumber}`);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === walletId ? null : prev));
      }, 1800);
    }
  };

  const openCategoryDeck = (cat: WalletCategory) => {
    void triggerHaptic("light");
    const grp = groups.find((g) => g.category === cat);
    const lastAccountId =
      grp && grp.accounts.length > 0
        ? grp.accounts[grp.accounts.length - 1].wallet.id
        : null;
    setExpandedWalletId(lastAccountId);
    setSelectedCategory(cat);
  };

  return (
    <>
      <div
        className={cn(
          "grid grid-cols-2 gap-2.5",
          desktopFourCols && "lg:grid-cols-4 lg:gap-3"
        )}
      >
        {groups.map((group) => {
          const isGroupFiltered = activeCategory === group.category;
          const label = getGroupLabel(group.category);
          const showLowBadge =
            group.hasLowBalance &&
            (group.category !== "ewallet" || includeEwalletInLowAlerts);

          return (
            <button
              key={group.category}
              type="button"
              onClick={() => openCategoryDeck(group.category)}
              className={cn(
                "surface-card flex flex-col justify-between rounded-2xl border p-3.5 text-left transition-[transform,border-color,background-color] duration-150 active:scale-[0.98] cursor-pointer",
                isGroupFiltered
                  ? "border-primary bg-primary/10"
                  : showLowBadge
                    ? "border-warning/45 bg-warning/8"
                    : "border-border bg-surface hover:border-foreground/20"
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <div
                    className={cn(
                      "flex size-7 shrink-0 items-center justify-center rounded-xl",
                      group.meta.accentBg
                    )}
                  >
                    <Icon
                      name={group.meta.icon}
                      size={16}
                      className={group.meta.accentText}
                    />
                  </div>
                  <span className="truncate text-xs font-semibold text-foreground">
                    {label}
                  </span>
                </div>

                {showLowBadge ? (
                  <span className="shrink-0 rounded-full bg-warning/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-warning">
                    {t(language, "alerts.low")}
                  </span>
                ) : (
                  <span className="shrink-0 text-[11px] font-medium text-muted tabular-nums">
                    {group.count}
                  </span>
                )}
              </div>

              {/* Miniature Stacked Card Preview */}
              {group.accounts.length > 0 && (
                <div className="mt-2 flex items-center">
                  {group.accounts.slice(0, 4).map(({ wallet }, idx) => {
                    const cardTheme = resolveWalletCardTheme(
                      wallet.name,
                      group.category,
                      idx
                    );
                    return (
                      <span
                        key={wallet.id}
                        title={wallet.name}
                        style={{ background: cardTheme.gradient }}
                        className={cn(
                          "h-2.5 w-6 rounded-[4px] border border-white/25 shadow-xs",
                          idx > 0 && "-ml-1.5"
                        )}
                      />
                    );
                  })}
                  {group.accounts.length > 4 && (
                    <span className="ml-1 text-[10px] font-medium text-muted tabular-nums">
                      +{group.accounts.length - 4}
                    </span>
                  )}
                </div>
              )}

              <div className="mt-2 flex items-baseline justify-between gap-1">
                <p
                  className={cn(
                    "truncate text-sm font-bold tabular-nums",
                    group.count === 0
                      ? "text-muted"
                      : showLowBadge
                        ? "text-warning"
                        : "text-foreground"
                  )}
                >
                  {formatIDR(group.totalBalance, { compact, masked })}
                </p>
                <Icon
                  name="chevron_right"
                  size={15}
                  className="shrink-0 text-muted"
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Category Accounts Stacked Card Deck Sheet */}
      <Sheet
        open={Boolean(activeGroup)}
        onOpenChange={(open) => {
          if (!open) setSelectedCategory(null);
        }}
        title={activeGroup ? getGroupLabel(activeGroup.category) : ""}
        description={
          activeGroup
            ? `${activeGroup.count} ${t(language, "wallets.accountsCount")} · ${formatIDR(
                activeGroup.totalBalance,
                { compact, masked }
              )}`
            : undefined
        }
      >
        {activeGroup && (
          <div className="space-y-4">
            {activeGroup.accounts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-border px-5 py-8 text-center">
                <Icon
                  name={activeGroup.meta.icon}
                  size={28}
                  className="mx-auto text-muted"
                />
                <p className="mt-2 text-xs text-muted text-pretty">
                  {t(language, "wallets.emptyCategory")}
                </p>
              </div>
            ) : (
              <div className="pt-1">
                {activeGroup.accounts.map(({ wallet, balance }, idx) => {
                  const isLow =
                    lowBalanceThreshold > 0 &&
                    balance < lowBalanceThreshold &&
                    (activeGroup.category !== "ewallet" ||
                      includeEwalletInLowAlerts);
                  const isFiltered = activeWalletFilter === wallet.id;
                  const acctNum = wallet.accountNumber?.trim();
                  const cardTheme = resolveWalletCardTheme(
                    wallet.name,
                    activeGroup.category,
                    idx
                  );
                  const isExpanded =
                    expandedWalletId === wallet.id ||
                    activeGroup.accounts.length === 1;
                  const isFrontCard = idx === activeGroup.accounts.length - 1;

                  return (
                    <div
                      key={wallet.id}
                      onClick={() => {
                        void triggerHaptic("light");
                        setExpandedWalletId(wallet.id);
                      }}
                      style={{
                        background: cardTheme.gradient,
                        zIndex: idx + 1,
                      }}
                      className={cn(
                        "relative overflow-hidden rounded-[22px] border border-white/15 px-4 pt-3.5 text-left shadow-[0_-6px_18px_rgba(0,0,0,0.22)] transition-all duration-200 cursor-pointer select-none",
                        idx > 0 && "-mt-8",
                        isExpanded || isFrontCard ? "pb-4" : "pb-11",
                        isFiltered && "ring-2 ring-primary ring-offset-2 ring-offset-surface"
                      )}
                    >
                      {/* Subtle decorative gloss arc */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -right-10 -top-10 size-36 rounded-full bg-white/12 blur-[1px]"
                      />
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute -bottom-12 right-6 size-28 rounded-full bg-white/8"
                      />

                      {/* Card Header Row (always visible in stacked deck) */}
                      <div className="relative z-10 flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div
                            className={cn(
                              "flex size-8 shrink-0 items-center justify-center rounded-xl backdrop-blur-xs",
                              cardTheme.chipBgClass
                            )}
                          >
                            <Icon name={wallet.icon} size={17} />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <p
                                className={cn(
                                  "truncate text-sm font-bold tracking-tight",
                                  cardTheme.textClass
                                )}
                              >
                                {wallet.name}
                              </p>
                              {wallet.isSavingsWallet && (
                                <span
                                  className={cn(
                                    "inline-flex shrink-0 items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase",
                                    cardTheme.chipBgClass
                                  )}
                                >
                                  <Icon name="savings" size={10} />
                                  <span>{t(language, "wallets.savingsBadge")}</span>
                                </span>
                              )}
                            </div>
                            {cardTheme.subtitle && (
                              <p
                                className={cn(
                                  "truncate text-[10px] font-medium",
                                  cardTheme.mutedTextClass
                                )}
                              >
                                {cardTheme.subtitle}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <p
                            className={cn(
                              "text-sm font-bold tabular-nums",
                              cardTheme.textClass
                            )}
                          >
                            {formatIDR(balance, {
                              compact: !isExpanded,
                              masked,
                            })}
                          </p>
                          {isLow && (
                            <span className="inline-block rounded-full bg-black/30 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-200">
                              {t(language, "alerts.low")}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Expanded Card Details (Account Number, Copy & Filter) */}
                      {isExpanded && (
                        <div
                          className="relative z-10 mt-4 space-y-2.5"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-1.5 opacity-80">
                              <Icon
                                name="contactless"
                                size={16}
                                className={cardTheme.textClass}
                              />
                              <span
                                className={cn(
                                  "text-[10px] font-semibold uppercase tracking-widest",
                                  cardTheme.mutedTextClass
                                )}
                              >
                                {getGroupLabel(activeGroup.category)}
                              </span>
                            </div>

                            {onFilterWallet && (
                              <button
                                type="button"
                                onClick={() => {
                                  void triggerHaptic("light");
                                  onFilterWallet(wallet.id);
                                  setSelectedCategory(null);
                                }}
                                className={cn(
                                  "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold transition-opacity hover:opacity-90 cursor-pointer",
                                  cardTheme.chipBgClass
                                )}
                              >
                                <Icon name="filter_list" size={12} />
                                <span>
                                  {isFiltered
                                    ? t(language, "activity.clearFilters")
                                    : t(language, "wallets.filterByAccount")}
                                </span>
                              </button>
                            )}
                          </div>

                          {acctNum ? (
                            <div className="flex items-center justify-between gap-2 rounded-xl bg-black/20 px-3 py-2 backdrop-blur-xs">
                              <span className="min-w-0 truncate font-mono text-xs font-semibold tracking-wider text-white select-all">
                                {acctNum}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  void handleCopyAccountNumber(wallet.id, acctNum)
                                }
                                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-white/20 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-white/30 cursor-pointer"
                              >
                                <Icon
                                  name={
                                    copiedId === wallet.id ? "check" : "content_copy"
                                  }
                                  size={13}
                                />
                                <span>
                                  {copiedId === wallet.id
                                    ? t(language, "wallets.copied")
                                    : t(language, "wallets.copyNumber")}
                                </span>
                              </button>
                            </div>
                          ) : (
                            onManageWallets && (
                              <p
                                className={cn(
                                  "text-[11px]",
                                  cardTheme.mutedTextClass
                                )}
                              >
                                {t(language, "wallets.noNumber")}
                              </p>
                            )
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {onManageWallets && (
              <Button
                variant="tonal"
                size="sm"
                className="w-full"
                onClick={() => {
                  setSelectedCategory(null);
                  onManageWallets();
                }}
              >
                <Icon name="edit" size={16} />
                <span>{t(language, "wallets.manageAccounts")}</span>
              </Button>
            )}
          </div>
        )}
      </Sheet>
    </>
  );
}
