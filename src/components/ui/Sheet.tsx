import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { triggerHaptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { Icon } from "./Icon";

interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: React.ReactNode;
  headerRight?: React.ReactNode;
  className?: string;
}

export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  headerRight,
  className,
}: SheetProps) {
  const [dragY, setDragY] = React.useState(0);
  const [dragging, setDragging] = React.useState(false);
  const startYRef = React.useRef<number | null>(null);
  const startTimeRef = React.useRef(0);

  React.useEffect(() => {
    if (!open) {
      setDragY(0);
      setDragging(false);
      startYRef.current = null;
    }
  }, [open]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length !== 1) return;
    startYRef.current = e.touches[0].clientY;
    startTimeRef.current = Date.now();
    setDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (startYRef.current === null || e.touches.length !== 1) return;
    const delta = e.touches[0].clientY - startYRef.current;
    if (delta > 0) {
      setDragY(delta);
    } else {
      // Subtle upward rubber-band resistance
      setDragY(Math.max(-16, delta * 0.18));
    }
  };

  const finishDrag = () => {
    if (startYRef.current === null) return;
    const elapsed = Math.max(1, Date.now() - startTimeRef.current);
    const velocity = dragY / elapsed;
    const shouldClose = dragY > 85 || (dragY > 28 && velocity > 0.45);
    startYRef.current = null;
    setDragging(false);

    if (shouldClose) {
      void triggerHaptic("light");
      setDragY(0);
      onOpenChange(false);
    } else {
      setDragY(0);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="sheet-overlay fixed inset-0 z-50 bg-black/75 backdrop-blur-xs" />
        <Dialog.Content
          style={
            dragY !== 0 || dragging
              ? {
                  transform: `translateY(${dragY}px)`,
                  transition: dragging
                    ? "none"
                    : "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
                }
              : undefined
          }
          className={cn(
            "sheet-content glass-sheet fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-[28px] text-foreground outline-none",
            className
          )}
        >
          {/* Draggable Grab Handle + Header */}
          <div
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={finishDrag}
            onTouchCancel={finishDrag}
            className="touch-none select-none cursor-grab active:cursor-grabbing"
          >
            <div className="flex justify-center pt-3 pb-1.5">
              <div className="h-1.5 w-11 rounded-full bg-foreground/25" />
            </div>

            <div className="flex items-center justify-between gap-3 border-b border-border px-5 pb-3 pt-1">
              <div className="min-w-0">
                <Dialog.Title className="truncate text-base font-semibold tracking-tight text-foreground">
                  {title}
                </Dialog.Title>
                <Dialog.Description className={description ? "text-xs text-muted" : "sr-only"}>
                  {description ?? `${title} sheet`}
                </Dialog.Description>
              </div>
              <div
                className="flex items-center gap-1.5"
                onTouchStart={(e) => e.stopPropagation()}
              >
                {headerRight}
                <Dialog.Close asChild>
                  <button
                    type="button"
                    aria-label="Close"
                    className="inline-flex size-9 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-high hover:text-foreground cursor-pointer"
                  >
                    <Icon name="close" size={20} />
                  </button>
                </Dialog.Close>
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4">
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
