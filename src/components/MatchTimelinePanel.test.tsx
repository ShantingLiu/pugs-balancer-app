import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { MatchTimelinePanel } from "./MatchTimelinePanel";
import { useMatchLogStore } from "@store/matchLogStore";
import { useSessionStore } from "@store/sessionStore";

describe("MatchTimelinePanel", () => {
  beforeEach(() => {
    useMatchLogStore.setState(useMatchLogStore.getInitialState());
    useSessionStore.setState(useSessionStore.getInitialState());
  });

  it("shows step-by-step Workshop Inspector and preset setup guide when no log is loaded", () => {
    useSessionStore.setState({ gameMode: "regular_6v6" });
    render(<MatchTimelinePanel />);

    expect(
      screen.getByText(/How to Get Started with Automatic Match Logs/i)
    ).toBeInTheDocument();
    expect(screen.getByText("Enable Workshop Inspector")).toBeInTheDocument();
    expect(
      screen.getByText("Enable Workshop Inspector Log File")
    ).toBeInTheDocument();
    expect(screen.getByText("KS6KEJ")).toBeInTheDocument();
    expect(screen.getAllByText("NQ4XK").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Role Lock is/i)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Upload Log/i })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByLabelText("Workshop match log input")
    ).not.toBeInTheDocument();
  });

  it("shows Stadium notice in empty state when active gameMode is stadium_5v5", () => {
    useSessionStore.setState({ gameMode: "stadium_5v5" });
    render(<MatchTimelinePanel />);

    expect(
      screen.getByText(/Stadium 5v5 does not generate Workshop logs/i)
    ).toBeInTheDocument();
  });

  it("loads sample log into Lobby Overview, Superlatives, Fights, Timeline filters, and Scoreboard", () => {
    render(<MatchTimelinePanel />);

    fireEvent.click(screen.getByRole("button", { name: /Load Sample/i }));

    expect(screen.getByText("Colosseo")).toBeInTheDocument();
    expect(screen.getAllByText("Team 2 Won").length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/Lobby Overview/i)).toBeInTheDocument();
    expect(screen.getByText(/Match Superlatives/i)).toBeInTheDocument();
    expect(screen.getByText("Dynamic Duo")).toBeInTheDocument();
    expect(screen.getByText("Held Ult")).toBeInTheDocument();

    // Filter to Ultimates only
    fireEvent.click(screen.getByRole("button", { name: "Ultimates" }));
    expect(screen.queryByText("Junkrat (Junkrat)")).not.toBeInTheDocument();
    expect(screen.getByText(/Swoo \(Kiriko\) used Ultimate/)).toBeInTheDocument();

    // Switch to Scoreboard tab
    fireEvent.click(screen.getByRole("tab", { name: /Scoreboard/i }));
    expect(screen.getByText("8,579")).toBeInTheDocument();
    expect(screen.getByText("4,863")).toBeInTheDocument();
  });

  it("filters events to a specific fight when a Fight card is clicked", () => {
    render(<MatchTimelinePanel />);

    fireEvent.click(screen.getByRole("button", { name: /Load Sample/i }));
    fireEvent.click(screen.getByRole("button", { name: /Fight 2/i }));

    expect(screen.getByText(/Showing Fight 2/)).toBeInTheDocument();
    expect(screen.queryByText("Junkrat (Junkrat)")).not.toBeInTheDocument();
    expect(screen.getByText("Kiriko (Kiriko)")).toBeInTheDocument();
  });
});
