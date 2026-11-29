import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { MatchTimelinePanel } from "./MatchTimelinePanel";
import { useMatchLogStore } from "@store/matchLogStore";

const MINIMAL_LOG = `[00:00:00] ,match_start,0,Colosseo,Push,Team 1,Team 2
[00:00:00] ,pug_config,5v5
[00:01:42] ,****,33.90,Team 2,Doppelgänger,Cassidy,Team 1,Junkrat,Junkrat,Primary Fire,51.27,0,0
[00:03:10] ,ultimate_start,122.78,Team 2,Swoo,Kiriko,0,1
[00:03:22] ,ultimate_end,133.95,Team 2,Swoo,Kiriko,0,1
[00:04:32] ,round_end,204.07,1,Team 2,0,0,0,0,0,395.96
[00:04:32] ,player_stat,204.07,1,Team 2,Swoo,Kiriko,19,11,0,6782.68,1860,4862.68,554.54,128.03,0,257.70,0,12,2,1,2,4,4,2,17,0,0,17,0.22,0,0,0,187,79,75,0,0,0.51,204.07
[00:04:32] ,pug_player_extra,204.07,1,Team 2,Swoo,Kiriko,Support,426.51
[00:04:32] ,match_end,204.07,1,0,0`;

describe("MatchTimelinePanel", () => {
  beforeEach(() => {
    useMatchLogStore.setState(useMatchLogStore.getInitialState());
  });

  it("shows validation alert if submitted empty", () => {
    render(<MatchTimelinePanel />);

    fireEvent.click(screen.getByRole("button", { name: "Build Timeline" }));
    expect(
      screen.getByText(/Paste or upload a Workshop match log first/i)
    ).toBeInTheDocument();
  });

  it("parses pasted Workshop logs into fights, timeline events, and scoreboard", () => {
    render(<MatchTimelinePanel />);

    fireEvent.change(screen.getByLabelText("Workshop match log input"), {
      target: { value: MINIMAL_LOG },
    });
    fireEvent.click(screen.getByRole("button", { name: "Build Timeline" }));

    expect(screen.getByText("Colosseo")).toBeInTheDocument();
    expect(screen.getAllByText("Team 2 Won")).toHaveLength(2);
    expect(screen.getByText(/Fight 1/)).toBeInTheDocument();
    expect(screen.getAllByText(/Doppelgänger \(Cassidy\)/).length).toBeGreaterThanOrEqual(1);

    // Filter to Ultimates only
    fireEvent.click(screen.getByRole("button", { name: "Ultimates" }));
    expect(screen.queryByText("Junkrat (Junkrat)")).not.toBeInTheDocument();
    expect(screen.getByText(/Swoo \(Kiriko\) used Ultimate/)).toBeInTheDocument();

    // Switch to Scoreboard tab
    fireEvent.click(screen.getByRole("tab", { name: /Scoreboard/i }));
    expect(screen.getAllByText("4,863").length).toBeGreaterThanOrEqual(2);
  });

  it("filters events to a specific fight when a Fight card is clicked", () => {
    render(<MatchTimelinePanel />);

    fireEvent.click(screen.getByRole("button", { name: /Load Sample/i }));
    expect(screen.getByText(/Lobby Overview/i)).toBeInTheDocument();
    expect(screen.getByText(/Match Superlatives/i)).toBeInTheDocument();
    expect(screen.getByText("Dynamic Duo")).toBeInTheDocument();
    expect(screen.getByText("Held Ult")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Fight 2/i }));

    expect(screen.getByText(/Showing Fight 2/)).toBeInTheDocument();
    expect(screen.queryByText("Junkrat (Junkrat)")).not.toBeInTheDocument();
    expect(screen.getByText("Kiriko (Kiriko)")).toBeInTheDocument();
  });
});
