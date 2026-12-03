import { Icon } from "@/components/ui/Icon";
import type { Bucket, SubBucket, Transaction, Wallet } from "@/db/types";
import { formatIDR } from "@/lib/currency";
import { BUCKET_COLOR_TOKENS } from "@/lib/tokens";
import { cn, formatShortDate } from "@/lib/utils";

interface TransactionRowProps {
  tx: Transaction;
  bucketMap: Map<string, Bucket>;
  subBucketMap: Map<string, SubBucket>;
  walletMap: Map<string, Wallet>;
  masked?: boolean;
  onSelect: (tx: Transaction) => void;
}

export function TransactionRow({
  tx,
  bucketMap,
  subBucketMap,
  walletMap,
  masked = false,
  onSelect,
}: TransactionRowProps) {
  const wallet = walletMap.get(tx.walletId);
  const adminFee = tx.adminFee && tx.adminFee > 0 ? Math.round(tx.adminFee) : 0;
  const parkingFee =
    tx.parkingFee && tx.parkingFee > 0 ? Math.round(tx.parkingFee) : 0;
  const extraFees = adminFee + parkingFee;

  let iconName = "receipt_long";
  let iconClass = "text-muted";
  let iconBg = "bg-surface-high";
  let primaryLabel = tx.note || "Transaction";
  let metaParts: string[] = [];
  let amountClass = "text-foreground";
  let amountText = formatIDR(tx.amount, { masked });

  if (tx.type === "expense") {
    amountText = `-${formatIDR(tx.amount + extraFees, { masked })}`;
    if (tx.splits && tx.splits.length > 0) {
      iconName = "call_split";
      iconClass = "text-info";
      iconBg = "bg-info/12";
      primaryLabel = tx.note || "Split Expense";
      const splitNames = tx.splits
        .map((s) => bucketMap.get(s.bucketId)?.name ?? "Bucket")
        .join(" + ");
      metaParts = [splitNames, wallet?.name ?? "Wallet"];
    } else {
      const bucket = tx.bucketId ? bucketMap.get(tx.bucketId) : undefined;
      const sub = tx.subBucketId ? subBucketMap.get(tx.subBucketId) : undefined;
      const color = bucket ? BUCKET_COLOR_TOKENS[bucket.color] : undefined;
      iconName = sub?.icon ?? bucket?.icon ?? "receipt_long";
      iconClass = color?.text ?? "text-muted";
      iconBg = color?.bgSoft ?? "bg-surface-high";
      primaryLabel = tx.note || sub?.name || bucket?.name || "Expense";
      metaParts = [
        sub ? `${bucket?.name ?? ""} · ${sub.name}` : bucket?.name ?? "Uncategorized",
        wallet?.name ?? "Wallet",
      ];
    }
    if (adminFee > 0) {
      metaParts.push(`+Admin ${formatIDR(adminFee, { compact: true, masked })}`);
    }
    if (parkingFee > 0) {
      metaParts.push(`+Parkir ${formatIDR(parkingFee, { compact: true, masked })}`);
    }
  } else if (tx.type === "extra_income") {
    iconName = "add_card";
    iconClass = "text-primary";
    iconBg = "bg-primary/15";
    amountClass = "text-primary";
    amountText = formatIDR(tx.amount, { signed: true, masked });
    const targetBucket = tx.bucketId ? bucketMap.get(tx.bucketId)?.name : undefined;
    primaryLabel = tx.note || "Extra Income";
    metaParts = [
      tx.autoSplitIncome ? "Auto-split by %" : targetBucket ?? "Income",
      wallet?.name ?? "Wallet",
    ];
  } else if (tx.type === "bucket_transfer") {
    iconName = "swap_horiz";
    iconClass = "text-info";
    iconBg = "bg-info/12";
    const fromName = bucketMap.get(tx.fromBucketId ?? "")?.name ?? "Bucket";
    const toName = bucketMap.get(tx.toBucketId ?? "")?.name ?? "Bucket";
    primaryLabel = tx.note || `${fromName} to ${toName}`;
    metaParts = ["Bucket Reallocation", formatShortDate(tx.date)];
  } else if (tx.type === "wallet_transfer") {
    iconName = "sync_alt";
    iconClass = "text-muted";
    iconBg = "bg-surface-high";
    const fromW = wallet?.name ?? "Wallet";
    const toW = walletMap.get(tx.toWalletId ?? "")?.name ?? "Wallet";
    primaryLabel = tx.note || `${fromW} to ${toW}`;
    metaParts = ["Wallet Transfer", formatShortDate(tx.date)];
    if (adminFee > 0) {
      metaParts.push(`+Admin ${formatIDR(adminFee, { compact: true, masked })}`);
    }
  }

  return (
    <button
      type="button"
      onClick={() => onSelect(tx)}
      className="flex w-full items-center justify-between gap-3 rounded-2xl px-3 py-2.5 text-left transition-colors duration-150 hover:bg-surface-high active:scale-[0.99] cursor-pointer"
    >
      <div className="flex min-w-0 items-center gap-3">
        <div
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-2xl",
            iconBg
          )}
        >
          <Icon name={iconName} size={20} className={iconClass} />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <p className="truncate text-sm font-medium text-foreground">{primaryLabel}</p>
            {tx.receiptImage && (
              <Icon
                name="receipt"
                size={13}
                className="shrink-0 text-primary"
              />
            )}
          </div>
          <p className="truncate text-xs text-muted">
            {metaParts.filter(Boolean).join(" · ")}
          </p>
        </div>
      </div>

      <div className="shrink-0 text-right">
        <p className={cn("text-sm font-semibold tabular-nums", amountClass)}>
          {amountText}
        </p>
        <p className="text-[11px] text-muted tabular-nums">{formatShortDate(tx.date)}</p>
      </div>
    </button>
  );
}
