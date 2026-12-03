import type * as React from "react";
import { useEffect, useRef, type ReactNode } from "react";

interface ElasticScrollContainerProps {
  children: ReactNode;
  className?: string;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
}

function rubberBand(distance: number, maxStretch = 84): number {
  const abs = Math.abs(distance);
  const damped = (abs * maxStretch) / (abs + maxStretch);
  return distance < 0 ? -damped : damped;
}

export function ElasticScrollContainer({
  children,
  className,
  scrollRef,
}: ElasticScrollContainerProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  const setScrollerNode = (node: HTMLDivElement | null) => {
    scrollerRef.current = node;
    if (scrollRef) {
      scrollRef.current = node;
    }
  };

  useEffect(() => {
    const scroller = scrollerRef.current;
    const inner = innerRef.current;
    if (!scroller || !inner) return;

    let tracking = false;
    let startY = 0;
    let pullOffset = 0;
    let resetTimer: number | null = null;

    const clearResetTimer = () => {
      if (resetTimer !== null) {
        window.clearTimeout(resetTimer);
        resetTimer = null;
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      clearResetTimer();
      tracking = true;
      startY = e.touches[0].clientY;
      pullOffset = 0;
      inner.style.transition = "none";
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - startY;
      const scrollTop = scroller.scrollTop;
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const atTop = scrollTop <= 1;
      const atBottom = scrollTop >= maxScroll - 1;

      if (atTop && dy > 0) {
        pullOffset = rubberBand(dy * 0.65, 84);
        inner.style.transform = `translate3d(0, ${pullOffset.toFixed(1)}px, 0)`;
      } else if (atBottom && dy < 0) {
        pullOffset = rubberBand(dy * 0.65, 84);
        inner.style.transform = `translate3d(0, ${pullOffset.toFixed(1)}px, 0)`;
      } else if (pullOffset !== 0) {
        pullOffset = 0;
        inner.style.transform = "translate3d(0, 0, 0)";
      }
    };

    const releaseBounce = () => {
      if (!tracking) return;
      tracking = false;
      if (Math.abs(pullOffset) < 0.5) {
        inner.style.transform = "";
        inner.style.transition = "";
        pullOffset = 0;
        return;
      }
      pullOffset = 0;
      inner.style.transition =
        "transform 420ms cubic-bezier(0.22, 1.28, 0.36, 1)";
      inner.style.transform = "translate3d(0, 0, 0)";
      clearResetTimer();
      resetTimer = window.setTimeout(() => {
        inner.style.transition = "";
        inner.style.transform = "";
      }, 440);
    };

    scroller.addEventListener("touchstart", onTouchStart, { passive: true });
    scroller.addEventListener("touchmove", onTouchMove, { passive: true });
    scroller.addEventListener("touchend", releaseBounce, { passive: true });
    scroller.addEventListener("touchcancel", releaseBounce, { passive: true });

    return () => {
      clearResetTimer();
      scroller.removeEventListener("touchstart", onTouchStart);
      scroller.removeEventListener("touchmove", onTouchMove);
      scroller.removeEventListener("touchend", releaseBounce);
      scroller.removeEventListener("touchcancel", releaseBounce);
    };
  }, []);

  return (
    <div ref={setScrollerNode} className={className}>
      <div ref={innerRef} className="will-change-transform">
        {children}
      </div>
    </div>
  );
}
