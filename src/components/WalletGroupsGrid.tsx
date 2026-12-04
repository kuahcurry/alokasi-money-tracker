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
import {
  groupWalletStats,
  inferWalletCategory,
} from "@/lib/walletGroups";

interface WalletGroupsGridProps {
  walletStats: WalletStat[];
  lowBalanceThreshold?: number;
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
    t(language, `wallets.${cat}` as "wallets.cash" | "wallets.bank" | "wallets.ewallet" | "wallets.paylater");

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

  return (
    <>
      <div className="grid grid-cols-2 gap-2.5">
        {groups.map((group) => {
          const isGroupFiltered = activeCategory === group.category;
          const label = getGroupLabel(group.category);

          return (
            <button
              key={group.category}
              type="button"
              onClick={() => {
                void triggerHaptic("light");
                setSelectedCategory(group.category);
              }}
              className={cn(
                "surface-card flex flex-col justify-between rounded-2xl border p-3.5 text-left transition-[transform,border-color,background-color] duration-150 active:scale-[0.98] cursor-pointer",
                isGroupFiltered
                  ? "border-primary bg-primary/10"
                  : group.hasLowBalance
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

                {group.hasLowBalance ? (
                  <span className="shrink-0 rounded-full bg-warning/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-warning">
                    {t(language, "alerts.low")}
                  </span>
                ) : (
                  <span className="shrink-0 text-[11px] font-medium text-muted tabular-nums">
                    {group.count}
                  </span>
                )}
              </div>

              <div className="mt-2.5 flex items-baseline justify-between gap-1">
                <p
                  className={cn(
                    "truncate text-sm font-bold tabular-nums",
                    group.count === 0
                      ? "text-muted"
                      : group.hasLowBalance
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

      {/* Category Accounts Detail Sheet */}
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
          <div className="space-y-3">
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
              <div className="space-y-2.5">
                {activeGroup.accounts.map(({ wallet, balance }) => {
                  const isLow =
                    lowBalanceThreshold > 0 && balance < lowBalanceThreshold;
                  const isFiltered = activeWalletFilter === wallet.id;
                  const acctNum = wallet.accountNumber?.trim();

                  return (
                    <div
                      key={wallet.id}
                      className={cn(
                        "space-y-2 rounded-2xl border p-3.5",
                        isFiltered
                          ? "border-primary bg-primary/10"
                          : isLow
                            ? "border-warning/45 bg-warning/8"
                            : "border-border bg-surface-high"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2.5">
                          <div
                            className={cn(
                              "flex size-9 shrink-0 items-center justify-center rounded-xl",
                              activeGroup.meta.accentBg
                            )}
                          >
                            <Icon
                              name={wallet.icon}
                              size={18}
                              className={activeGroup.meta.accentText}
                            />
                          </div>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-foreground">
                              {wallet.name}
                            </p>
                            {isLow && (
                              <p className="text-[10px] font-semibold uppercase text-warning">
                                {t(language, "alerts.low")}
                              </p>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0 text-right">
                          <p
                            className={cn(
                              "text-sm font-bold tabular-nums",
                              isLow ? "text-warning" : "text-foreground"
                            )}
                          >
                            {formatIDR(balance, { compact: false, masked })}
                          </p>
                          {onFilterWallet && (
                            <button
                              type="button"
                              onClick={() => {
                                void triggerHaptic("light");
                                onFilterWallet(wallet.id);
                                setSelectedCategory(null);
                              }}
                              className={cn(
                                "mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold cursor-pointer",
                                isFiltered
                                  ? "border-primary bg-primary text-on-primary"
                                  : "border-border bg-surface text-muted hover:text-foreground"
                              )}
                            >
                              <Icon name="filter_list" size={11} />
                              <span>
                                {isFiltered
                                  ? t(language, "activity.clearFilters")
                                  : t(language, "wallets.filterByAccount")}
                              </span>
                            </button>
                          )}
                        </div>
                      </div>

                      {acctNum ? (
                        <div className="flex items-center justify-between gap-2 rounded-xl border border-border bg-surface px-3 py-2">
                          <span className="min-w-0 truncate font-mono text-xs font-medium tracking-wide text-foreground select-all">
                            {acctNum}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              void handleCopyAccountNumber(wallet.id, acctNum)
                            }
                            className={cn(
                              "inline-flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer",
                              copiedId === wallet.id
                                ? "bg-primary/15 text-primary"
                                : "bg-surface-high text-foreground hover:text-primary"
                            )}
                          >
                            <Icon
                              name={copiedId === wallet.id ? "check" : "content_copy"}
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
                          <p className="text-[11px] text-muted">
                            {t(language, "wallets.noNumber")}
                          </p>
                        )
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
