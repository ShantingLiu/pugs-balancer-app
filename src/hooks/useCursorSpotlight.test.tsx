import { createRef } from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render } from "@testing-library/react";
import { useCursorSpotlight } from "./useCursorSpotlight";

function TestHarness({ stageRef }: { stageRef: React.RefObject<HTMLDivElement | null> }) {
  useCursorSpotlight(stageRef);
  return (
    <div>
      <div ref={stageRef} className="app-cursor-stage" />
      <div data-slot="card" data-testid="card-1" className="app-surface">
        <span data-testid="card-1-child">Card 1</span>
      </div>
      <div data-slot="card" data-testid="card-2" className="app-surface">
        Card 2
      </div>
    </div>
  );
}

describe("useCursorSpotlight", () => {
  beforeEach(() => {
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    Object.defineProperty(window, "innerWidth", { value: 1000, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("updates stage percentage variables and hovered card spotlight offsets", () => {
    const stageRef = createRef<HTMLDivElement | null>();
    const { getByTestId } = render(<TestHarness stageRef={stageRef} />);

    const card1 = getByTestId("card-1");
    const card1Child = getByTestId("card-1-child");
    const card2 = getByTestId("card-2");

    vi.spyOn(card1, "getBoundingClientRect").mockReturnValue({
      left: 100,
      top: 50,
      right: 500,
      bottom: 450,
      width: 400,
      height: 400,
      x: 100,
      y: 50,
      toJSON: () => ({}),
    });

    const moveEvent = new Event("pointermove", { bubbles: true }) as PointerEvent;
    Object.defineProperties(moveEvent, {
      pointerType: { value: "mouse" },
      clientX: { value: 250 },
      clientY: { value: 200 },
    });
    card1Child.dispatchEvent(moveEvent);

    expect(stageRef.current?.getAttribute("data-spotlight-active")).toBe("true");
    expect(stageRef.current?.style.getPropertyValue("--world-x")).toBe("25.00%");
    expect(stageRef.current?.style.getPropertyValue("--world-y")).toBe("25.00%");

    expect(card1.getAttribute("data-spot-hover")).toBe("true");
    expect(card1.style.getPropertyValue("--spot-x")).toBe("150.0px");
    expect(card1.style.getPropertyValue("--spot-y")).toBe("150.0px");

    // Moving to card2 clears card1 hover state
    vi.spyOn(card2, "getBoundingClientRect").mockReturnValue({
      left: 520,
      top: 100,
      right: 920,
      bottom: 500,
      width: 400,
      height: 400,
      x: 520,
      y: 100,
      toJSON: () => ({}),
    });
    const moveEvent2 = new Event("pointermove", { bubbles: true }) as PointerEvent;
    Object.defineProperties(moveEvent2, {
      pointerType: { value: "mouse" },
      clientX: { value: 620 },
      clientY: { value: 300 },
    });
    card2.dispatchEvent(moveEvent2);

    expect(card1.hasAttribute("data-spot-hover")).toBe(false);
    expect(card2.getAttribute("data-spot-hover")).toBe("true");
    expect(card2.style.getPropertyValue("--spot-x")).toBe("100.0px");
    expect(card2.style.getPropertyValue("--spot-y")).toBe("200.0px");

    // Leaving clears both stage active flag and card hover attribute
    document.dispatchEvent(new Event("pointerleave"));
    expect(stageRef.current?.hasAttribute("data-spotlight-active")).toBe(false);
    expect(card2.hasAttribute("data-spot-hover")).toBe(false);
  });

  it("ignores non-mouse pointer events (touch)", () => {
    const stageRef = createRef<HTMLDivElement | null>();
    const { getByTestId } = render(<TestHarness stageRef={stageRef} />);
    const card1 = getByTestId("card-1");

    const touchEvent = new Event("pointermove", { bubbles: true }) as PointerEvent;
    Object.defineProperties(touchEvent, {
      pointerType: { value: "touch" },
      clientX: { value: 250 },
      clientY: { value: 200 },
    });
    card1.dispatchEvent(touchEvent);

    expect(stageRef.current?.hasAttribute("data-spotlight-active")).toBe(false);
    expect(card1.hasAttribute("data-spot-hover")).toBe(false);
  });
});
