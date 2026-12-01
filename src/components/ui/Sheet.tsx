import * as React from "react";
import { createPortal } from "react-dom";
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

const openSheetStack: Array<() => void> = [];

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
  const titleId = React.useId();
  const descId = React.useId();

  const contentRef = React.useRef<HTMLDivElement>(null);
  const overlayRef = React.useRef<HTMLDivElement>(null);

  const [handleEl, setHandleEl] = React.useState<HTMLDivElement | null>(null);
  const [bodyEl, setBodyEl] = React.useState<HTMLDivElement | null>(null);

  const lastOverlayOpacityRef = React.useRef("");
  const closeTimerRef = React.useRef<number | null>(null);
  const springTimerRef = React.useRef<number | null>(null);
  const closingRef = React.useRef(false);

  const dragStateRef = React.useRef<{
    active: boolean;
    pointerId: number | null;
    startY: number;
    startTime: number;
    currentY: number;
    maxScroll: number;
    source: "idle" | "handle" | "body" | "scroll";
    canPullDown: boolean;
    canStretchUp: boolean;
  }>({
    active: false,
    pointerId: null,
    startY: 0,
    startTime: 0,
    currentY: 0,
    maxScroll: 0,
    source: "idle",
    canPullDown: false,
    canStretchUp: false,
  });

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
    clearTimers();
    closingRef.current = false;
    lastOverlayOpacityRef.current = "";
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
      overlay.style.animation = "";
      overlay.style.transition = "";
      overlay.style.opacity = "";
    }
  }, [clearTimers]);

  React.useEffect(() => {
    if (open) {
      dragStateRef.current.active = false;
      dragStateRef.current.source = "idle";
      resetTransformsForOpen();
    } else {
      clearTimers();
    }
  }, [open, clearTimers, resetTransformsForOpen]);

  React.useEffect(() => {
    return () => {
      clearTimers();
    };
  }, [clearTimers]);

  const dismissWithSlide = React.useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    dragStateRef.current.active = false;
    dragStateRef.current.source = "idle";
    clearTimers();

    const content = contentRef.current;
    const overlay = overlayRef.current;
    if (!content) {
      onOpenChange(false);
      return;
    }

    content.style.animation = "none";
    content.style.transition = "transform 150ms cubic-bezier(0.32, 0.72, 0, 1)";
    content.style.transform = "translate3d(0, 105%, 0)";
    if (overlay) {
      overlay.style.animation = "none";
      overlay.style.transition = "opacity 140ms ease-out";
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
    }, 152);
  }, [clearTimers, onOpenChange]);

  const dismissRef = React.useRef(dismissWithSlide);
  dismissRef.current = dismissWithSlide;

  React.useEffect(() => {
    if (!open) return;

    const closeHandler = () => dismissRef.current();
    openSheetStack.push(closeHandler);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (openSheetStack[openSheetStack.length - 1] !== closeHandler) return;
      const openDialogs = document.querySelectorAll(
        '[role="dialog"][data-state="open"]'
      );
      const topDialog = openDialogs[openDialogs.length - 1];
      if (topDialog && topDialog !== contentRef.current) return;
      e.preventDefault();
      closeHandler();
    };

    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      const idx = openSheetStack.lastIndexOf(closeHandler);
      if (idx !== -1) openSheetStack.splice(idx, 1);
    };
  }, [open]);

  const applyDragTransform = React.useCallback((dy: number) => {
    const content = contentRef.current;
    const overlay = overlayRef.current;
    if (!content) return;

    const y = dy >= 0 ? dy : elasticUp(dy, 42);
    content.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)`;

    if (overlay) {
      const nextOpacity =
        dy >= 0 ? Math.max(0.12, 1 - dy / 340).toFixed(3) : "1";
      if (nextOpacity !== lastOverlayOpacityRef.current) {
        lastOverlayOpacityRef.current = nextOpacity;
        overlay.style.opacity = nextOpacity;
      }
    }
  }, []);

  const finishDrag = React.useCallback(
    (cancelled = false) => {
      const state = dragStateRef.current;
      if (!state.active) return;
      state.active = false;
      state.pointerId = null;
      state.source = "idle";
      clearTimers();

      const dy = state.currentY;
      const elapsed = Math.max(1, Date.now() - state.startTime);
      const velocity = dy / elapsed;
      const shouldClose = !cancelled && (dy > 85 || (dy > 24 && velocity > 0.42));

      const content = contentRef.current;
      const overlay = overlayRef.current;
      state.currentY = 0;
      lastOverlayOpacityRef.current = "";

      if (shouldClose && content) {
        closingRef.current = true;
        void triggerHaptic("light");
        content.style.animation = "none";
        content.style.transition =
          "transform 160ms cubic-bezier(0.32, 0.72, 0, 1)";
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
    },
    [clearTimers, onOpenChange]
  );

  const finishDragRef = React.useRef(finishDrag);
  finishDragRef.current = finishDrag;

  // Desktop mouse drag on grab handle (touch handled via passive native listeners below)
  const handleMousePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse" || e.button !== 0 || closingRef.current) return;
    const content = contentRef.current;
    if (!content) return;

    clearTimers();
    lastOverlayOpacityRef.current = "";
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
      maxScroll: 0,
      source: "handle",
      canPullDown: true,
      canStretchUp: true,
    };
  };

  const handleMousePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.active || state.pointerId !== e.pointerId) return;
    const dy = e.clientY - state.startY;
    state.currentY = dy;
    applyDragTransform(dy);
  };

  const handleMousePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragStateRef.current.pointerId !== e.pointerId) return;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture already released
    }
    finishDrag(false);
  };

  // Passive native touch drag on grab handle + header (CSS touch-none prevents scroll)
  React.useEffect(() => {
    if (!handleEl) return;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || closingRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest?.("button, a, input, select, [role='button']")) {
        return;
      }

      const content = contentRef.current;
      if (!content) return;

      clearTimers();
      lastOverlayOpacityRef.current = "";
      content.style.animation = "none";
      content.style.transition = "none";
      if (overlayRef.current) {
        overlayRef.current.style.animation = "none";
        overlayRef.current.style.transition = "none";
      }

      dragStateRef.current = {
        active: true,
        pointerId: null,
        startY: e.touches[0].clientY,
        startTime: Date.now(),
        currentY: 0,
        maxScroll: 0,
        source: "handle",
        canPullDown: true,
        canStretchUp: true,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const state = dragStateRef.current;
      if (state.source !== "handle" || !state.active || e.touches.length !== 1) {
        return;
      }
      const dy = e.touches[0].clientY - state.startY;
      state.currentY = dy;
      applyDragTransform(dy);
    };

    const onTouchEnd = (e: TouchEvent) => {
      const state = dragStateRef.current;
      if (state.source === "handle" && state.active) {
        finishDragRef.current(e.type === "touchcancel");
      }
    };

    handleEl.addEventListener("touchstart", onTouchStart, { passive: true });
    handleEl.addEventListener("touchmove", onTouchMove, { passive: true });
    handleEl.addEventListener("touchend", onTouchEnd, { passive: true });
    handleEl.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      handleEl.removeEventListener("touchstart", onTouchStart);
      handleEl.removeEventListener("touchmove", onTouchMove);
      handleEl.removeEventListener("touchend", onTouchEnd);
      handleEl.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [handleEl, clearTimers, applyDragTransform]);

  // Passive native touch drag on scrollable sheet body (measures once on touchstart)
  React.useEffect(() => {
    if (!bodyEl) return;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1 || closingRef.current) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('input, textarea, select, [role="slider"]')) {
        dragStateRef.current.source = "scroll";
        return;
      }

      const startScrollTop = bodyEl.scrollTop;
      const maxScroll = Math.max(0, bodyEl.scrollHeight - bodyEl.clientHeight);
      const canPullDown = startScrollTop <= 2;
      const canStretchUp = maxScroll <= 2 || startScrollTop >= maxScroll - 2;

      if (!canPullDown && !canStretchUp) {
        dragStateRef.current.source = "scroll";
        return;
      }

      dragStateRef.current = {
        active: false,
        pointerId: null,
        startY: e.touches[0].clientY,
        startTime: Date.now(),
        currentY: 0,
        maxScroll,
        source: "body",
        canPullDown,
        canStretchUp,
      };
    };

    const onTouchMove = (e: TouchEvent) => {
      const state = dragStateRef.current;
      if (state.source !== "body" || e.touches.length !== 1) return;

      const touchY = e.touches[0].clientY;
      const dy = touchY - state.startY;

      if (!state.active) {
        if (Math.abs(dy) <= 6) return;

        const scrollTop = bodyEl.scrollTop;
        const pullDownEngage = state.canPullDown && dy > 6 && scrollTop <= 1;
        const stretchUpEngage =
          state.canStretchUp &&
          dy < -6 &&
          (state.maxScroll <= 2 || scrollTop >= state.maxScroll - 1);

        if (pullDownEngage || stretchUpEngage) {
          clearTimers();
          lastOverlayOpacityRef.current = "";
          state.active = true;
          state.startY = touchY;
          state.startTime = Date.now();
          state.currentY = 0;
          if (contentRef.current) {
            contentRef.current.style.animation = "none";
            contentRef.current.style.transition = "none";
          }
          if (overlayRef.current) {
            overlayRef.current.style.animation = "none";
            overlayRef.current.style.transition = "none";
          }
        } else {
          state.source = "scroll";
        }
        return;
      }

      state.currentY = dy;
      applyDragTransform(dy);
    };

    const onTouchEnd = (e: TouchEvent) => {
      const state = dragStateRef.current;
      if (state.source === "body" && state.active) {
        finishDragRef.current(e.type === "touchcancel");
      }
      if (state.source === "body" || state.source === "scroll") {
        state.source = "idle";
      }
    };

    bodyEl.addEventListener("touchstart", onTouchStart, { passive: true });
    bodyEl.addEventListener("touchmove", onTouchMove, { passive: true });
    bodyEl.addEventListener("touchend", onTouchEnd, { passive: true });
    bodyEl.addEventListener("touchcancel", onTouchEnd, { passive: true });

    return () => {
      bodyEl.removeEventListener("touchstart", onTouchStart);
      bodyEl.removeEventListener("touchmove", onTouchMove);
      bodyEl.removeEventListener("touchend", onTouchEnd);
      bodyEl.removeEventListener("touchcancel", onTouchEnd);
    };
  }, [bodyEl, clearTimers, applyDragTransform]);

  if (!open || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <>
      <div
        ref={overlayRef}
        data-state="open"
        onClick={dismissWithSlide}
        className="sheet-overlay fixed inset-0 z-50 bg-black/72"
      />
      <div
        ref={contentRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        data-state="open"
        className={cn(
          "sheet-content glass-sheet fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-[28px] text-foreground outline-none will-change-transform",
          className
        )}
      >
        {/* Interactive Grab Handle + Header */}
        <div
          ref={setHandleEl}
          onPointerDown={handleMousePointerDown}
          onPointerMove={handleMousePointerMove}
          onPointerUp={handleMousePointerUp}
          onPointerCancel={() => finishDrag(true)}
          className="touch-none select-none cursor-grab active:cursor-grabbing"
        >
          <div className="flex flex-col items-center pt-3 pb-2">
            <div className="h-1.5 w-12 rounded-full bg-foreground/30 transition-colors" />
          </div>

          <div className="flex items-center justify-between gap-3 border-b border-border px-5 pb-3 pt-0.5">
            <div className="min-w-0">
              <h2
                id={titleId}
                className="truncate text-base font-semibold tracking-tight text-foreground"
              >
                {title}
              </h2>
              <p
                id={descId}
                className={description ? "text-xs text-muted" : "sr-only"}
              >
                {description ?? `${title} sheet`}
              </p>
            </div>
            <div
              className="flex items-center gap-1.5"
              onTouchStart={(e) => e.stopPropagation()}
              onPointerDown={(e) => e.stopPropagation()}
            >
              {headerRight}
              <button
                type="button"
                aria-label="Close"
                onClick={dismissWithSlide}
                className="inline-flex size-9 items-center justify-center rounded-full text-muted transition-colors duration-150 hover:bg-surface-high hover:text-foreground cursor-pointer"
              >
                <Icon name="close" size={20} />
              </button>
            </div>
          </div>
        </div>

        <div
          ref={setBodyEl}
          className="flex-1 overflow-y-auto overscroll-y-none px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4"
        >
          {children}
        </div>
      </div>
    </>,
    document.body
  );
}
