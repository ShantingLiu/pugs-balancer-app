import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useSessionStore, type CursorSize } from "@store/sessionStore";

type CursorVariant = "default" | "pointer" | "text" | "not-allowed";

const CURSOR_DIMENSIONS: Record<Exclude<CursorSize, "normal">, number> = {
  large: 40,
  "x-large": 56,
  comical: 144,
};

// Hotspot offsets in 32x32 viewBox coordinates
const HOTSPOT_VIEWBOX: Record<CursorVariant, [number, number]> = {
  default: [3, 2],
  pointer: [12, 2],
  text: [16, 16],
  "not-allowed": [16, 16],
};

const DISABLED_SELECTOR = ':disabled, [aria-disabled="true"], .cursor-not-allowed';
const TEXT_SELECTOR =
  'input[type="text"], input[type="search"], input[type="email"], input[type="url"], input[type="number"], input:not([type]), textarea, [contenteditable="true"]';
const POINTER_SELECTOR =
  'a, button:not(:disabled), [role="button"]:not([aria-disabled="true"]), [role="tab"]:not([aria-disabled="true"]), [role="option"]:not([aria-disabled="true"]), [role="menuitem"]:not([aria-disabled="true"]), summary, label, select:not(:disabled), input[type="checkbox"]:not(:disabled), input[type="radio"]:not(:disabled), input[type="range"]:not(:disabled), .cursor-pointer';

function resolveCursorVariant(target: EventTarget | null): CursorVariant {
  if (!(target instanceof Element)) return "default";
  if (target.closest(DISABLED_SELECTOR)) return "not-allowed";
  if (target.closest(TEXT_SELECTOR)) return "text";
  if (target.closest(POINTER_SELECTOR)) return "pointer";
  return "default";
}

function CursorGraphic({ variant, size }: { variant: CursorVariant; size: number }) {
  if (variant === "pointer") {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <path
          d="M12 2 C10.4 2 9.5 3.1 9.5 4.6 L9.5 14.5 L7.4 12.6 C6.3 11.6 4.6 11.8 3.8 13 C3.1 14 3.3 15.4 4.2 16.3 L10.8 24.4 C12.1 26.2 14.2 27.5 16.6 27.5 L20.5 27.5 C24.3 27.5 27 24.7 27 20.8 L27 13.8 C27 12.4 25.9 11.3 24.5 11.3 C23.8 11.3 23.2 11.6 22.8 12.1 C22.5 10.9 21.4 10 20.1 10 C19.3 10 18.6 10.4 18.1 11 C17.7 9.9 16.7 9.2 15.5 9.2 C15 9.2 14.6 9.3 14.3 9.5 L14.3 4.6 C14.3 3.1 13.6 2 12 2 Z"
          fill="#ffffff"
          stroke="#0e0c19"
          strokeWidth="2"
          strokeLinejoin="round"
        />
      </svg>
    );
  }

  if (variant === "text") {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <path
          d="M11 4 H21 M16 4 V28 M11 28 H21"
          fill="none"
          stroke="#0e0c19"
          strokeWidth="5"
          strokeLinecap="round"
        />
        <path
          d="M11 4 H21 M16 4 V28 M11 28 H21"
          fill="none"
          stroke="#ffffff"
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (variant === "not-allowed") {
    return (
      <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
        <circle cx="16" cy="16" r="11" fill="#ffffff" stroke="#0e0c19" strokeWidth="2.5" />
        <circle cx="16" cy="16" r="8.5" fill="none" stroke="#f43f5e" strokeWidth="2.6" />
        <path d="M10 10 L22 22" stroke="#f43f5e" strokeWidth="2.8" strokeLinecap="round" />
      </svg>
    );
  }

  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <path
        d="M3 2 L3 25 L9.5 19.5 L14 29 L18 27.2 L13.5 17.8 L22 17.8 Z"
        fill="#ffffff"
        stroke="#0e0c19"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Renders a GPU-composited SVG cursor overlay when Cursor Size is set to
 * "large", "x-large", or the secret "comical" mode. Avoids Chromium's
 * 32px viewport-edge fallback that reverts large CSS url() cursors near
 * the bottom/right edges of the window.
 */
export function CustomCursor() {
  const cursorSize = useSessionStore((state) => state.cursorSize);
  const cursorRef = useRef<HTMLDivElement>(null);
  const visibleRef = useRef(false);
  const variantRef = useRef<CursorVariant>("default");
  const posRef = useRef<{ x: number; y: number }>({ x: -200, y: -200 });
  const [variant, setVariant] = useState<CursorVariant>("default");

  const activeSize = cursorSize === "normal" ? null : CURSOR_DIMENSIONS[cursorSize];

  useEffect(() => {
    if (!activeSize || typeof window === "undefined" || typeof document === "undefined") {
      delete document.documentElement.dataset.customCursorActive;
      return;
    }

    const applyTransform = (x: number, y: number, currentVariant: CursorVariant) => {
      const el = cursorRef.current;
      if (!el) return;
      const [hx, hy] = HOTSPOT_VIEWBOX[currentVariant];
      const offsetX = (hx / 32) * activeSize;
      const offsetY = (hy / 32) * activeSize;
      el.style.transform = `translate3d(${(x - offsetX).toFixed(1)}px, ${(y - offsetY).toFixed(1)}px, 0)`;
    };

    const showCursor = () => {
      if (!visibleRef.current) {
        visibleRef.current = true;
        document.documentElement.dataset.customCursorActive = "true";
        if (cursorRef.current) {
          cursorRef.current.style.opacity = "1";
        }
      }
    };

    const hideCursor = () => {
      if (visibleRef.current) {
        visibleRef.current = false;
        delete document.documentElement.dataset.customCursorActive;
        if (cursorRef.current) {
          cursorRef.current.style.opacity = "0";
        }
      }
    };

    const handlePointerMove = (e: PointerEvent) => {
      if (e.pointerType && e.pointerType !== "mouse") {
        hideCursor();
        return;
      }

      posRef.current = { x: e.clientX, y: e.clientY };
      const nextVariant = resolveCursorVariant(e.target);
      if (nextVariant !== variantRef.current) {
        variantRef.current = nextVariant;
        setVariant(nextVariant);
      }

      applyTransform(e.clientX, e.clientY, nextVariant);
      showCursor();
    };

    const handlePointerLeave = () => {
      hideCursor();
    };

    const handleVisibilityChange = () => {
      if (document.hidden) hideCursor();
    };

    // Re-position immediately if cursorSize changed while pointer is already on screen
    if (visibleRef.current) {
      applyTransform(posRef.current.x, posRef.current.y, variantRef.current);
      if (cursorRef.current) {
        cursorRef.current.style.opacity = "1";
      }
    }

    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    document.addEventListener("pointerleave", handlePointerLeave);
    window.addEventListener("blur", handlePointerLeave);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      visibleRef.current = false;
      delete document.documentElement.dataset.customCursorActive;
      window.removeEventListener("pointermove", handlePointerMove);
      document.removeEventListener("pointerleave", handlePointerLeave);
      window.removeEventListener("blur", handlePointerLeave);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [activeSize]);

  if (!activeSize || typeof document === "undefined") {
    return null;
  }

  return createPortal(
    <div
      ref={cursorRef}
      aria-hidden="true"
      className="fixed top-0 left-0 z-[9999] pointer-events-none select-none will-change-transform"
      style={{
        opacity: 0,
        filter: "drop-shadow(0 2px 4px rgba(0, 0, 0, 0.35))",
      }}
    >
      <CursorGraphic variant={variant} size={activeSize} />
    </div>,
    document.body
  );
}
