import * as React from "react";
import { triggerHaptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

interface MagnifierCarouselProps<T> {
  items: T[];
  getKey: (item: T) => string;
  renderItem: (
    item: T,
    opts: { index: number; isFocused: boolean; focusMe: () => void }
  ) => React.ReactNode;
  itemWidthClass?: string;
  alignClass?: string;
  trailingSpacerClass?: string;
  className?: string;
}

/**
 * Left-anchored Hero / Magnifier horizontal carousel.
 * Cards aligned at the left focal lens render at 100% scale and full opacity;
 * cards scrolling away to the right or off the left smoothly shrink down at 120fps.
 */
export function MagnifierCarousel<T>({
  items,
  getKey,
  renderItem,
  itemWidthClass = "w-[172px]",
  alignClass = "items-stretch",
  trailingSpacerClass = "w-[38%] shrink-0",
  className,
}: MagnifierCarouselProps<T>) {
  const scrollerRef = React.useRef<HTMLDivElement>(null);
  const [focusedIndex, setFocusedIndex] = React.useState(0);
  const lastFocusedRef = React.useRef(0);
  const hasInteractedRef = React.useRef(false);
  const itemCountRef = React.useRef(items.length);
  itemCountRef.current = items.length;

  const updateMagnifier = React.useCallback((triggerDetent: boolean) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const cardCount = Math.min(scroller.children.length, itemCountRef.current);
    if (cardCount === 0) return;

    const cards = Array.from(scroller.children).slice(0, cardCount) as HTMLElement[];
    const scrollLeft = scroller.scrollLeft;
    const baseOffset = cards[0].offsetLeft;
    const firstWidth = Math.max(64, cards[0].offsetWidth);
    const falloffPx = Math.max(92, firstWidth * 1.15);

    // Read all offsets first to avoid layout thrashing
    const distances = cards.map(
      (child) => child.offsetLeft - baseOffset - scrollLeft
    );

    let closestIdx = 0;
    let closestDist = Infinity;

    for (let i = 0; i < cards.length; i++) {
      const dist = distances[i];
      const absDist = Math.abs(dist);
      if (absDist < closestDist) {
        closestDist = absDist;
        closestIdx = i;
      }

      const ratio = Math.min(1, absDist / falloffPx);
      const scale = 1 - ratio * 0.14;
      const opacity = 1 - ratio * 0.34;
      const child = cards[i];
      child.style.transformOrigin = "left center";
      child.style.transform = `scale(${scale.toFixed(3)})`;
      child.style.opacity = opacity.toFixed(3);
    }

    if (closestIdx !== lastFocusedRef.current) {
      lastFocusedRef.current = closestIdx;
      setFocusedIndex(closestIdx);
      if (triggerDetent) {
        void triggerHaptic("light");
      }
    }
  }, []);

  React.useEffect(() => {
    updateMagnifier(false);
  }, [items.length, updateMagnifier]);

  React.useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    const onTouchOrPointer = () => {
      hasInteractedRef.current = true;
    };

    const onScroll = () => {
      updateMagnifier(hasInteractedRef.current);
    };

    scroller.addEventListener("touchstart", onTouchOrPointer, { passive: true });
    scroller.addEventListener("pointerdown", onTouchOrPointer, { passive: true });
    scroller.addEventListener("scroll", onScroll, { passive: true });

    return () => {
      scroller.removeEventListener("touchstart", onTouchOrPointer);
      scroller.removeEventListener("pointerdown", onTouchOrPointer);
      scroller.removeEventListener("scroll", onScroll);
    };
  }, [updateMagnifier]);

  const scrollToIndex = (index: number) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const children = Array.from(scroller.children) as HTMLElement[];
    const target = children[index];
    if (!target || children.length === 0) return;
    const baseOffset = children[0].offsetLeft;
    hasInteractedRef.current = true;
    scroller.scrollTo({
      left: Math.max(0, target.offsetLeft - baseOffset),
      behavior: "smooth",
    });
  };

  return (
    <div
      ref={scrollerRef}
      className={cn(
        "flex gap-2 overflow-x-auto no-scrollbar snap-x snap-mandatory py-1",
        alignClass,
        className
      )}
    >
      {items.map((item, idx) => (
        <div
          key={getKey(item)}
          className={cn(
            "shrink-0 snap-start will-change-transform",
            itemWidthClass
          )}
        >
          {renderItem(item, {
            index: idx,
            isFocused: idx === focusedIndex,
            focusMe: () => scrollToIndex(idx),
          })}
        </div>
      ))}
      <div aria-hidden="true" className={trailingSpacerClass} />
    </div>
  );
}
