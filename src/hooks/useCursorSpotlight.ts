import { useEffect, type RefObject } from "react";

const CARD_SELECTOR = '[data-slot="card"]';

/**
 * Tracks mouse pointer coordinates with requestAnimationFrame throttling to drive
 * a viewport ambient cursor halo on `stageRef` (--world-x / --world-y) and a local
 * radial surface spotlight on the currently hovered card (--spot-x / --spot-y).
 */
export function useCursorSpotlight(stageRef: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    const reducedMotionQuery = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (reducedMotionQuery?.matches) {
      return;
    }

    let rafId: number | null = null;
    let isScheduled = false;
    let activeCard: HTMLElement | null = null;
    let latestClientX = 0;
    let latestClientY = 0;
    let latestTarget: Element | null = null;

    const clearHoveredCard = () => {
      if (activeCard) {
        activeCard.removeAttribute("data-spot-hover");
        activeCard = null;
      }
    };

    const clearAll = () => {
      if (isScheduled && rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      isScheduled = false;
      rafId = null;
      stageRef.current?.removeAttribute("data-spotlight-active");
      clearHoveredCard();
    };

    const flushFrame = () => {
      isScheduled = false;
      rafId = null;

      const stageEl = stageRef.current;
      if (stageEl && window.innerWidth > 0 && window.innerHeight > 0) {
        const worldX = ((latestClientX / window.innerWidth) * 100).toFixed(2);
        const worldY = ((latestClientY / window.innerHeight) * 100).toFixed(2);
        stageEl.style.setProperty("--world-x", `${worldX}%`);
        stageEl.style.setProperty("--world-y", `${worldY}%`);
        stageEl.setAttribute("data-spotlight-active", "true");
      }

      const nextCard = latestTarget?.closest<HTMLElement>(CARD_SELECTOR) ?? null;
      if (activeCard && activeCard !== nextCard) {
        activeCard.removeAttribute("data-spot-hover");
      }

      if (nextCard) {
        const rect = nextCard.getBoundingClientRect();
        nextCard.style.setProperty("--spot-x", `${(latestClientX - rect.left).toFixed(1)}px`);
        nextCard.style.setProperty("--spot-y", `${(latestClientY - rect.top).toFixed(1)}px`);
        nextCard.setAttribute("data-spot-hover", "true");
        activeCard = nextCard;
      } else {
        activeCard = null;
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== "mouse") {
        return;
      }
      latestClientX = e.clientX;
      latestClientY = e.clientY;
      latestTarget = e.target instanceof Element ? e.target : null;

      if (!isScheduled) {
        isScheduled = true;
        rafId = window.requestAnimationFrame(flushFrame);
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        clearAll();
      }
    };

    document.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.addEventListener("pointerleave", clearAll);
    window.addEventListener("blur", clearAll);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearAll();
      document.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("pointerleave", clearAll);
      window.removeEventListener("blur", clearAll);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [stageRef]);
}
