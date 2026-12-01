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

function elasticUp(dist: number, cap = 42): number {
  const abs = Math.abs(dist);
  return -((abs * cap) / (abs + cap));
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
  const contentRef = React.useRef<HTMLDivElement>(null);
  const overlayRef = React.useRef<HTMLDivElement>(null);
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const rafRef = React.useRef<number | null>(null);
  const closeTimerRef = React.useRef<number | null>(null);
  const springTimerRef = React.useRef<number | null>(null);

  const dragStateRef = React.useRef<{
    active: boolean;
    pointerId: number | null;
    startY: number;
    startTime: number;
    currentY: number;
    source: "handle" | "body";
  }>({
    active: false,
    pointerId: null,
    startY: 0,
    startTime: 0,
    currentY: 0,
    source: "handle",
  });

  const cancelPendingRaf = React.useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const clearTimers = React.useCallback(() => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    if (springTimerRef.current !== null) {
      window.clearTimeout(springTimerRef.current);
      springTimerRef.current = null;
    }
  }, []);

  const resetTransformsForOpen = React.useCallback(() => {
    cancelPendingRaf();
    clearTimers();
    const content = contentRef.current;
    const overlay = overlayRef.current;
    if (content) {
      content.removeAttribute("data-dismissed");
      content.style.visibility = "";
      content.style.animation = "";
      content.style.transition = "";
      content.style.transform = "";
    }
    if (overlay) {
      overlay.removeAttribute("data-dismissed");
      overlay.style.visibility = "";
      overlay.style.transition = "";
      overlay.style.opacity = "";
    }
  }, [cancelPendingRaf, clearTimers]);

  React.useEffect(() => {
    if (open) {
      dragStateRef.current.active = false;
      resetTransformsForOpen();
    }
  }, [open, resetTransformsForOpen]);

  React.useEffect(() => {
    return () => {
      cancelPendingRaf();
      clearTimers();
    };
  }, [cancelPendingRaf, clearTimers]);

  const scheduleDragRender = React.useCallback((dy: number) => {
    cancelPendingRaf();
    rafRef.current = window.requestAnimationFrame(() => {
      rafRef.current = null;
      const content = contentRef.current;
      const overlay = overlayRef.current;
      if (!content) return;

      if (dy >= 0) {
        content.style.transform = `translate3d(0, ${dy.toFixed(1)}px, 0)`;
        if (overlay) {
          const fade = Math.max(0.12, 1 - dy / 340);
          overlay.style.opacity = fade.toFixed(3);
        }
      } else {
        const stretch = elasticUp(dy, 42);
        content.style.transform = `translate3d(0, ${stretch.toFixed(1)}px, 0)`;
        if (overlay) {
          overlay.style.opacity = "1";
        }
      }
    });
  }, [cancelPendingRaf]);

  const finishDrag = (cancelled = false) => {
    const state = dragStateRef.current;
    if (!state.active) return;
    state.active = false;
    state.pointerId = null;
    cancelPendingRaf();
    clearTimers();

    const dy = state.currentY;
    const elapsed = Math.max(1, Date.now() - state.startTime);
    const velocity = dy / elapsed;
    const shouldClose = !cancelled && (dy > 85 || (dy > 24 && velocity > 0.42));

    const content = contentRef.current;
    const overlay = overlayRef.current;
    state.currentY = 0;

    if (shouldClose && content) {
      void triggerHaptic("light");
      content.style.animation = "none";
      content.style.transition = "transform 160ms cubic-bezier(0.32, 0.72, 0, 1)";
      content.style.transform = "translate3d(0, 105%, 0)";
      if (overlay) {
        overlay.style.animation = "none";
        overlay.style.transition = "opacity 160ms ease-out";
        overlay.style.opacity = "0";
      }
      closeTimerRef.current = window.setTimeout(() => {
        closeTimerRef.current = null;
        content.setAttribute("data-dismissed", "true");
        content.style.visibility = "hidden";
        if (overlay) {
          overlay.setAttribute("data-dismissed", "true");
          overlay.style.visibility = "hidden";
        }
        onOpenChange(false);
      }, 162);
      return;
    }

    if (content) {
      content.style.transition =
        "transform 340ms cubic-bezier(0.22, 1.28, 0.36, 1)";
      content.style.transform = "translate3d(0, 0, 0)";
      if (overlay) {
        overlay.style.transition = "opacity 200ms ease-out";
        overlay.style.opacity = "1";
      }
      springTimerRef.current = window.setTimeout(() => {
        springTimerRef.current = null;
        if (!dragStateRef.current.active && contentRef.current) {
          contentRef.current.style.transition = "";
          contentRef.current.style.transform = "";
          if (overlayRef.current) {
            overlayRef.current.style.transition = "";
            overlayRef.current.style.opacity = "";
          }
        }
      }, 350);
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const content = contentRef.current;
    if (!content) return;

    clearTimers();
    e.currentTarget.setPointerCapture(e.pointerId);
    content.style.animation = "none";
    content.style.transition = "none";
    if (overlayRef.current) {
      overlayRef.current.style.animation = "none";
      overlayRef.current.style.transition = "none";
    }

    dragStateRef.current = {
      active: true,
      pointerId: e.pointerId,
      startY: e.clientY,
      startTime: Date.now(),
      currentY: 0,
      source: "handle",
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.active || state.pointerId !== e.pointerId) return;
    const dy = e.clientY - state.startY;
    state.currentY = dy;
    scheduleDragRender(dy);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current.pointerId !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture already released
    }
    finishDrag(false);
  };

  const handleBodyTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    if ((bodyRef.current?.scrollTop ?? 0) > 2) return;
    dragStateRef.current = {
      active: false,
      pointerId: null,
      startY: e.touches[0].clientY,
      startTime: Date.now(),
      currentY: 0,
      source: "body",
    };
  };

  const handleBodyTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (state.source !== "body" || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - state.startY;
    if (!state.active) {
      if ((bodyRef.current?.scrollTop ?? 0) <= 0 && dy > 8) {
        clearTimers();
        state.active = true;
        if (contentRef.current) {
          contentRef.current.style.animation = "none";
          contentRef.current.style.transition = "none";
        }
        if (overlayRef.current) {
          overlayRef.current.style.animation = "none";
          overlayRef.current.style.transition = "none";
        }
      } else {
        return;
      }
    }
    state.currentY = Math.max(0, dy);
    scheduleDragRender(state.currentY);
  };

  const handleBodyTouchEnd = () => {
    if (dragStateRef.current.source === "body" && dragStateRef.current.active) {
      finishDrag(false);
    }
  };

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay
          ref={overlayRef}
          className="sheet-overlay fixed inset-0 z-50 bg-black/72"
        />
        <Dialog.Content
          ref={contentRef}
          className={cn(
            "sheet-content glass-sheet fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-[28px] text-foreground outline-none will-change-transform",
            className
          )}
        >
          {/* Interactive Grab Handle + Header */}
          <div
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={() => finishDrag(true)}
            className="touch-none select-none cursor-grab active:cursor-grabbing"
          >
            <div className="flex flex-col items-center pt-3 pb-2">
              <div className="h-1.5 w-12 rounded-full bg-foreground/30 transition-colors" />
            </div>

            <div className="flex items-center justify-between gap-3 border-b border-border px-5 pb-3 pt-0.5">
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
                onPointerDown={(e) => e.stopPropagation()}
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

          <div
            ref={bodyRef}
            onTouchStart={handleBodyTouchStart}
            onTouchMove={handleBodyTouchMove}
            onTouchEnd={handleBodyTouchEnd}
            onTouchCancel={handleBodyTouchEnd}
            className="flex-1 overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4"
          >
            {children}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
