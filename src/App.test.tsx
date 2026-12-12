import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import App from "./App";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useSessionStore } from "@store/sessionStore";
import { usePlayerStore } from "@store/playerStore";

vi.mock("@services/googleAuth", () => ({
  initAuth: vi.fn().mockResolvedValue(undefined),
}));

describe("App header lobby code", () => {
  beforeEach(() => {
    usePlayerStore.setState(usePlayerStore.getInitialState());
    useSessionStore.setState(useSessionStore.getInitialState());
  });

  it("shows KS6KEJ for Regular 5v5, NQ4XK for Regular 6v6, explains usage in tooltip, and copies on click", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, {
      clipboard: { writeText },
    });

    useSessionStore.setState({ gameMode: "regular_5v5" });
    const { rerender } = render(
      <TooltipProvider delay={0}>
        <App />
      </TooltipProvider>
    );

    const btn5v5 = screen.getByRole("button", {
      name: /Copy Regular 5v5 lobby code KS6KEJ/i,
    });
    expect(btn5v5).toBeInTheDocument();
    fireEvent.focus(btn5v5);
    await waitFor(() => {
      expect(screen.getByText("Regular 5v5 Custom Game Code")).toBeInTheDocument();
      expect(screen.getByText(/Import Code/i)).toBeInTheDocument();
      expect(screen.getByText(/Enable Workshop Inspector Log File/i)).toBeInTheDocument();
    });

    fireEvent.click(btn5v5);
    expect(writeText).toHaveBeenCalledWith("KS6KEJ");

    useSessionStore.setState({ gameMode: "regular_6v6" });
    rerender(
      <TooltipProvider>
        <App />
      </TooltipProvider>
    );
    expect(
      screen.getByRole("button", { name: /Copy Regular 6v6 lobby code NQ4XK/i })
    ).toBeInTheDocument();

    useSessionStore.setState({ gameMode: "stadium_5v5" });
    rerender(
      <TooltipProvider>
        <App />
      </TooltipProvider>
    );
    expect(screen.queryByRole("button", { name: /lobby code/i })).not.toBeInTheDocument();
  });

  it("hides the Timeline tab in Stadium 5v5 and falls back from Timeline when switching to Stadium", () => {
    useSessionStore.setState({ gameMode: "regular_5v5" });
    const { rerender } = render(
      <TooltipProvider>
        <App />
      </TooltipProvider>
    );

    const timelineTab = screen.getByRole("tab", { name: "Timeline" });
    expect(timelineTab).toBeInTheDocument();
    fireEvent.click(timelineTab);
    expect(screen.getByText("Post-Match Timeline")).toBeInTheDocument();

    // Switching to Stadium 5v5 removes Timeline and returns to Balance/Draft
    useSessionStore.setState({ gameMode: "stadium_5v5" });
    rerender(
      <TooltipProvider>
        <App />
      </TooltipProvider>
    );

    expect(screen.queryByRole("tab", { name: "Timeline" })).not.toBeInTheDocument();
    expect(screen.queryByText("Post-Match Timeline")).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Balance" })).toHaveAttribute("aria-selected", "true");

    // Switching back to Regular 6v6 restores the Timeline tab without re-opening it
    useSessionStore.setState({ gameMode: "regular_6v6" });
    rerender(
      <TooltipProvider>
        <App />
      </TooltipProvider>
    );
    expect(screen.getByRole("tab", { name: "Timeline" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Balance" })).toHaveAttribute("aria-selected", "true");
  });

  it("toggles comically large cursor via the secret rzurzurzu cheat code", () => {
    render(
      <TooltipProvider>
        <App />
      </TooltipProvider>
    );

    const typeCode = (code: string) => {
      for (const ch of code) {
        fireEvent.keyDown(document.body, { key: ch });
      }
    };

    expect(useSessionStore.getState().cursorSize).toBe("normal");
    typeCode("rzurzurzu");
    expect(useSessionStore.getState().cursorSize).toBe("comical");
    expect(document.documentElement.dataset.cursorSize).toBe("comical");

    typeCode("rzurzurzu");
    expect(useSessionStore.getState().cursorSize).toBe("normal");
    expect(document.documentElement.dataset.cursorSize).toBe("normal");
  });
});
