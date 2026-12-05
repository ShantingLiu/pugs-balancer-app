import { describe, it, expect, vi, afterEach } from "vitest";
import { render } from "@testing-library/react";
import { BottomSnow } from "./BottomSnow";

describe("BottomSnow", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders a pointer-safe aria-hidden canvas anchored to app-snow-stage", () => {
    const { getByTestId } = render(<BottomSnow />);
    const canvas = getByTestId("bottom-snow");
    expect(canvas.tagName).toBe("CANVAS");
    expect(canvas).toHaveClass("app-snow-stage");
    expect(canvas).toHaveAttribute("aria-hidden", "true");
  });

  it("skips starting animation frames when prefers-reduced-motion matches", () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn().mockImplementation((query: string) => ({
      matches: query === "(prefers-reduced-motion: reduce)",
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    const rafSpy = vi.spyOn(window, "requestAnimationFrame");

    try {
      render(<BottomSnow />);
      expect(rafSpy).not.toHaveBeenCalled();
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });
});
