import * as React from "react";
import { TransactionRow } from "@/components/TransactionRow";
import { Icon } from "@/components/ui/Icon";
import type { Bucket, SubBucket, Transaction, Wallet } from "@/db/types";
import { triggerHaptic } from "@/lib/haptics";

interface SwipeableTransactionRowProps {
  tx: Transaction;
  bucketMap: Map<string, Bucket>;
  subBucketMap: Map<string, SubBucket>;
  walletMap: Map<string, Wallet>;
  masked?: boolean;
  duplicateLabel?: string;
  deleteLabel?: string;
  onSelect: (tx: Transaction) => void;
  onDuplicate: (tx: Transaction) => void;
  onRequestDelete: (tx: Transaction) => void;
}

/**
 * Wraps TransactionRow with a passive horizontal swipe gesture:
 * swipe right to Log Again in 1 tap, swipe left to Delete.
 */
export function SwipeableTransactionRow({
  tx,
  bucketMap,
  subBucketMap,
  walletMap,
  masked = false,
  duplicateLabel = "Again",
  deleteLabel = "Delete",
  onSelect,
  onDuplicate,
  onRequestDelete,
}: SwipeableTransactionRowProps) {
  const rowRef = React.useRef<HTMLDivElement>(null);
  const openOffsetRef = React.useRef(0);
  const onDuplicateRef = React.useRef(onDuplicate);
  const onDeleteRef = React.useRef(onRequestDelete);
  const txRef = React.useRef(tx);

  onDuplicateRef.current = onDuplicate;
  onDeleteRef.current = onRequestDelete;
  txRef.current = tx;

  const closeRow = React.useCallback(() => {
    const row = rowRef.current;
    openOffsetRef.current = 0;
    if (row) {
      row.style.transition = "transform 180ms cubic-bezier(0.22, 1, 0.36, 1)";
      row.style.transform = "translate3d(0, 0, 0)";
    }
  }, []);

  React.useEffect(() => {
    const row = rowRef.current;
    if (!row) return;

    let tracking = false;
    let startX = 0;
    let startY = 0;
    let baseOffset = 0;
    let currentX = 0;
    let lockedAxis: "x" | "y" | null = null;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      tracking = true;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      baseOffset = openOffsetRef.current;
      currentX = baseOffset;
      lockedAxis = null;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;

      if (lockedAxis === null) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (Math.abs(dy) > Math.abs(dx)) {
          lockedAxis = "y";
          tracking = false;
          return;
        }
        lockedAxis = "x";
        row.style.transition = "none";
      }

      if (lockedAxis === "x") {
        currentX = Math.max(-96, Math.min(96, baseOffset + dx));
        row.style.transform = `translate3d(${currentX.toFixed(1)}px, 0, 0)`;
      }
    };

    const onTouchEnd = () => {
      if (!tracking && lockedAxis !== "x") return;
      tracking = false;
      if (lockedAxis !== "x") return;

      row.style.transition = "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)";

      if (currentX >= 68) {
        openOffsetRef.current = 0;
        row.style.transform = "translate3d(0, 0, 0)";
        void triggerHaptic("light");
        onDuplicateRef.current(txRef.current);
      } else if (currentX <= -68) {
        openOffsetRef.current = 0;
        row.style.transform = "translate3d(0, 0, 0)";
        void triggerHaptic("warning");
        onDeleteRef.current(txRef.current);
      } else if (currentX >= 36) {
        openOffsetRef.current = 80;
        row.style.transform = "translate3d(80px, 0, 0)";
      } else if (currentX <= -36) {
        openOffsetRef.current = -80;
        row.style.transform = "translate3d(-80px, 0, 0)";
      } else {
        openOffsetRef.current = 0;
        row.style.transform = "translate3d(0, 0, 0)";
      }
    };

    row.addEventListener("touchstart", onTouchStart, { passive: true });
    row.addEventListener("touchmove", onTouchMove, { passive: true });
    row.addEventListener("touchend", onTouchEnd, { passive: true });
    row.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      row.removeEventListener("touchstart", onTouchStart);
      row.removeEventListener("touchmove", onTouchMove);
      row.removeEventListener("touchend", onTouchEnd);
      row.removeEventListener("touchcancel", onTouchEnd);
    };
  }, []);

  return (
    <div className="relative overflow-hidden rounded-2xl">
      {/* Swipe Right Action: Duplicate / Log Again */}
      <button
        type="button"
        onClick={() => {
          closeRow();
          onDuplicate(tx);
        }}
        className="absolute inset-y-0 left-0 flex w-20 flex-col items-center justify-center gap-0.5 bg-primary/15 text-primary cursor-pointer"
      >
        <Icon name="replay" size={18} />
        <span className="text-[10px] font-semibold">{duplicateLabel}</span>
      </button>

      {/* Swipe Left Action: Delete */}
      <button
        type="button"
        onClick={() => {
          closeRow();
          onRequestDelete(tx);
        }}
        className="absolute inset-y-0 right-0 flex w-20 flex-col items-center justify-center gap-0.5 bg-danger/15 text-danger cursor-pointer"
      >
        <Icon name="delete" size={18} />
        <span className="text-[10px] font-semibold">{deleteLabel}</span>
      </button>

      <div ref={rowRef} className="relative z-10 bg-surface will-change-transform">
        <TransactionRow
          tx={tx}
          bucketMap={bucketMap}
          subBucketMap={subBucketMap}
          walletMap={walletMap}
          masked={masked}
          onSelect={(item) => {
            if (Math.abs(openOffsetRef.current) > 4) {
              closeRow();
              return;
            }
            onSelect(item);
          }}
        />
      </div>
    </div>
  );
}
