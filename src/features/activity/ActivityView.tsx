import { useMemo, useState } from "react";
import { TransactionRow } from "@/components/TransactionRow";
import { Card } from "@/components/ui/Card";
import { Icon } from "@/components/ui/Icon";
import { PageHelpButton } from "@/components/ui/PageHelpButton";
import type {
  AppSettings,
  Bucket,
  SubBucket,
  Transaction,
  TransactionType,
  Wallet,
} from "@/db/types";
import type { CycleSummary } from "@/lib/allocator";
import { formatIDR } from "@/lib/currency";
import { cn, getRelativeDateLabel } from "@/lib/utils";

interface ActivityViewProps {
  settings: AppSettings;
  summary: CycleSummary;
  buckets: Bucket[];
  subBuckets: SubBucket[];
  wallets: Wallet[];
  allTransactions: Transaction[];
  onEditTransaction: (tx: Transaction) => void;
}

export function ActivityView({
  settings,
  summary,
  buckets,
  subBuckets,
  wallets,
  allTransactions,
  onEditTransaction,
}: ActivityViewProps) {
  const masked = settings.privacyBlur;
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<"all" | TransactionType>("all");
  const [bucketFilter, setBucketFilter] = useState<string>("all");
  const [walletFilter, setWalletFilter] = useState<string>("all");
  const [tagFilter, setTagFilter] = useState<string>("all");

  const bucketMap = useMemo(() => new Map(buckets.map((b) => [b.id, b])), [buckets]);
  const subBucketMap = useMemo(
    () => new Map(subBuckets.map((s) => [s.id, s])),
    [subBuckets]
  );
  const walletMap = useMemo(() => new Map(wallets.map((w) => [w.id, w])), [wallets]);

  const availableTags = useMemo(() => {
    const set = new Set<string>();
    for (const tx of allTransactions) {
      for (const t of tx.tags ?? []) set.add(t.toLowerCase());
    }
    return [...set].sort();
  }, [allTransactions]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allTransactions.filter((tx) => {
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
        !tx.tags?.some((t) => t.toLowerCase() === tagFilter)
      ) {
        return false;
      }
      if (q) {
        const bName = tx.bucketId ? bucketMap.get(tx.bucketId)?.name ?? "" : "";
        const wName = walletMap.get(tx.walletId)?.name ?? "";
        const tagText = (tx.tags ?? []).map((t) => `#${t}`).join(" ");
        const haystack = `${tx.note} ${bName} ${wName} ${tagText}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [
    allTransactions,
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

  return (
    <div className="space-y-4 pb-4">
      <header className="flex items-center justify-between gap-2 pt-1">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground">Activity</h1>
          <p className="text-xs text-muted">
            Wallets &amp; full transaction history
          </p>
        </div>
        <PageHelpButton page="activity" />
      </header>

      {/* Wallet Strip */}
      <div className="flex items-stretch gap-2.5 overflow-x-auto no-scrollbar pb-0.5">
        {summary.walletStats.map(({ wallet, balance }) => (
          <button
            key={wallet.id}
            type="button"
            onClick={() =>
              setWalletFilter((prev) => (prev === wallet.id ? "all" : wallet.id))
            }
            className={cn(
              "min-w-[140px] shrink-0 rounded-2xl border p-3 text-left transition-colors cursor-pointer",
              walletFilter === wallet.id
                ? "border-primary bg-primary/10"
                : "border-border bg-surface"
            )}
          >
            <div className="flex items-center gap-1.5 text-xs text-muted">
              <Icon name={wallet.icon} size={15} />
              <span className="truncate font-medium">{wallet.name}</span>
            </div>
            <p className="mt-1.5 text-sm font-bold text-foreground tabular-nums">
              {formatIDR(balance, { compact: true, masked })}
            </p>
          </button>
        ))}
      </div>

      {/* Search & Filters */}
      <div className="space-y-2.5">
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-surface px-3.5 py-2.5 focus-within:border-primary">
          <Icon name="search" size={18} className="text-muted" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search notes, buckets, wallets..."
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

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: "all", label: "All" },
              { id: "expense", label: "Expenses" },
              { id: "extra_income", label: "Income" },
              { id: "bucket_transfer", label: "Bucket Moves" },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setTypeFilter(f.id)}
              className={cn(
                "shrink-0 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer",
                typeFilter === f.id
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-border bg-surface text-muted"
              )}
            >
              {f.label}
            </button>
          ))}

          {buckets
            .filter((b) => !b.archived)
            .map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() =>
                  setBucketFilter((prev) => (prev === b.id ? "all" : b.id))
                }
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer",
                  bucketFilter === b.id
                    ? "border-primary bg-primary/15 text-primary"
                    : "border-border bg-surface text-muted"
                )}
              >
                {b.name}
              </button>
            ))}

          {availableTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() =>
                setTagFilter((prev) => (prev === tag ? "all" : tag))
              }
              className={cn(
                "shrink-0 rounded-full border px-3 py-1 text-xs font-medium cursor-pointer",
                tagFilter === tag
                  ? "border-primary bg-primary/15 text-primary"
                  : "border-border bg-surface text-muted"
              )}
            >
              #{tag}
            </button>
          ))}
        </div>
      </div>

      {/* Grouped Ledger */}
      {grouped.length === 0 ? (
        <Card className="flex flex-col items-center justify-center gap-2 py-12 text-center">
          <Icon name="filter_list_off" size={28} className="text-muted" />
          <p className="text-sm font-medium text-foreground">No matching transactions</p>
          <p className="text-xs text-muted">
            Try clearing your search or filter chips.
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {grouped.map((group) => (
            <section key={group.date} className="space-y-1.5">
              <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-muted">
                {group.label}
              </h2>
              <Card className="divide-y divide-border/50 p-1">
                {group.items.map((tx) => (
                  <TransactionRow
                    key={tx.id}
                    tx={tx}
                    bucketMap={bucketMap}
                    subBucketMap={subBucketMap}
                    walletMap={walletMap}
                    masked={masked}
                    onSelect={onEditTransaction}
                  />
                ))}
              </Card>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
