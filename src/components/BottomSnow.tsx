import { useEffect, useRef } from "react";

interface SnowFlake {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  driftAmplitude: number;
  driftSpeed: number;
  phase: number;
  alpha: number;
  tint: "white" | "sky";
}

const MIN_FLAKES = 28;
const MAX_FLAKES = 64;

function createFlake(width: number, height: number, randomY: boolean): SnowFlake {
  const depth = Math.random(); // 0 = far/small, 1 = close/larger
  const radius = 0.8 + depth * 1.45;
  return {
    x: Math.random() * width,
    y: randomY ? Math.random() * height : -radius * 2,
    radius,
    speedY: 11 + depth * 20,
    driftAmplitude: 6 + depth * 14,
    driftSpeed: 0.45 + Math.random() * 0.75,
    phase: Math.random() * Math.PI * 2,
    alpha: 0.24 + depth * 0.62,
    tint: Math.random() < 0.18 ? "sky" : "white",
  };
}

/**
 * Antigravity-style subtle falling snow particles masked softly along the bottom
 * edge of the viewport. Renders via a single pointer-events-none canvas and
 * pauses cleanly on reduced motion or backgrounded tabs.
 */
export function BottomSnow() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") {
      return;
    }

    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)");
    if (reducedMotion?.matches) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) {
      return;
    }

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) {
      return;
    }

    let width = 0;
    let height = 0;
    let dpr = 1;
    let flakes: SnowFlake[] = [];
    let rafId: number | null = null;
    let lastTime = performance.now();
    let isDark = document.documentElement.dataset.mode === "dark";

    const syncDimensions = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width || window.innerWidth));
      height = Math.max(1, Math.round(rect.height || 210));
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = Math.min(
        MAX_FLAKES,
        Math.max(MIN_FLAKES, Math.round(width / 24))
      );
      if (flakes.length === 0) {
        flakes = Array.from({ length: targetCount }, () =>
          createFlake(width, height, true)
        );
      } else {
        while (flakes.length < targetCount) {
          flakes.push(createFlake(width, height, true));
        }
        if (flakes.length > targetCount) {
          flakes.length = targetCount;
        }
      }
    };

    const drawFrame = (now: number) => {
      rafId = null;
      if (document.hidden) {
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      const elapsedSec = now / 1000;

      ctx.clearRect(0, 0, width, height);

      for (const flake of flakes) {
        flake.y += flake.speedY * dt;
        const swayX =
          Math.sin(elapsedSec * flake.driftSpeed + flake.phase) * flake.driftAmplitude;
        let drawX = flake.x + swayX;

        if (drawX < -4) drawX += width + 8;
        if (drawX > width + 4) drawX -= width + 8;

        if (flake.y - flake.radius * 2 > height) {
          Object.assign(flake, createFlake(width, height, false));
          continue;
        }

        // Soft vertical fade near bottom-top edge complements the CSS linear mask
        const verticalProgress = Math.min(1, Math.max(0, flake.y / height));
        const alpha = flake.alpha * Math.pow(verticalProgress, 0.75);

        if (isDark) {
          if (flake.radius > 1.75) {
            ctx.beginPath();
            ctx.arc(drawX, flake.y, flake.radius * 2.1, 0, Math.PI * 2);
            ctx.fillStyle =
              flake.tint === "sky"
                ? `rgba(186, 230, 253, ${(alpha * 0.18).toFixed(3)})`
                : `rgba(255, 255, 255, ${(alpha * 0.16).toFixed(3)})`;
            ctx.fill();
          }
          ctx.beginPath();
          ctx.arc(drawX, flake.y, flake.radius, 0, Math.PI * 2);
          ctx.fillStyle =
            flake.tint === "sky"
              ? `rgba(186, 230, 253, ${alpha.toFixed(3)})`
              : `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
          ctx.fill();
        } else {
          // Soft sunlit frosted specks for light Sky-Milk stationery mode
          ctx.beginPath();
          ctx.arc(drawX, flake.y, flake.radius * 1.9, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(56, 189, 248, ${(alpha * 0.26).toFixed(3)})`;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(drawX, flake.y, flake.radius, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.95, alpha + 0.15).toFixed(3)})`;
          ctx.fill();
        }
      }

      rafId = window.requestAnimationFrame(drawFrame);
    };

    const startLoop = () => {
      if (rafId === null && !document.hidden) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    const stopLoop = () => {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    const themeObserver = new MutationObserver(() => {
      isDark = document.documentElement.dataset.mode === "dark";
    });
    themeObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-mode"],
    });

    syncDimensions();
    startLoop();

    window.addEventListener("resize", syncDimensions);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      stopLoop();
      themeObserver.disconnect();
      window.removeEventListener("resize", syncDimensions);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      data-testid="bottom-snow"
      className="app-snow-stage"
      aria-hidden="true"
    />
  );
}
