import { render, screen, fireEvent } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { Leaderboard } from "./Leaderboard";
import { usePlayerStore } from "@store/playerStore";
import { useSessionStore } from "@store/sessionStore";
import { TooltipProvider } from "@/components/ui/tooltip";
import type { Player } from "@engine/types";

function makePlayer(overrides: Partial<Player> = {}): Player {
  return {
    battletag: "Swoo#1234",
    tankRank: "Pro 3",
    dpsRank: null,
    supportRank: null,
    tankCompRank: null,
    dpsCompRank: null,
    supportCompRank: null,
    rolesWilling: ["Tank"],
    rolePreference: ["Tank"],
    heroPool: ["Reinhardt"],
    isOneTrick: false,
    oneTrickHero: null,
    tankOneTrick: null,
    dpsOneTrick: null,
    supportOneTrick: null,
    regularCompRank: null,
    weightModifier: 0,
    notes: null,
    stadiumWins: 0,
    regular5v5Wins: 0,
    regular6v6Wins: 0,
    allTimeWins: 0,
    ...overrides,
  };
}

describe("Leaderboard clear option", () => {
  beforeEach(() => {
    usePlayerStore.setState(usePlayerStore.getInitialState());
    useSessionStore.setState(useSessionStore.getInitialState());
  });

  it("clears both baseline and session wins for the active mode only when confirmed", () => {
    const swoo = makePlayer({
      battletag: "Swoo#1234",
      stadiumWins: 5,
      regular5v5Wins: 3,
      allTimeWins: 5,
    });
    usePlayerStore.getState().upsertPlayer(swoo);
    useSessionStore.setState((state) => ({
      gameMode: "stadium_5v5",
      totalWins: {
        ...state.totalWins,
        stadium_5v5: new Map([["Swoo#1234", 2]]),
        regular_5v5: new Map([["Swoo#1234", 1]]),
      },
    }));

    render(
      <TooltipProvider>
        <Leaderboard />
      </TooltipProvider>
    );

    expect(screen.getByText("Stadium Leaderboard")).toBeInTheDocument();
    expect(screen.getByText("Swoo")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByText("Clear Stadium Leaderboard?")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Clear Leaderboard" }));

    expect(screen.getByText("No wins recorded yet.")).toBeInTheDocument();
    expect(usePlayerStore.getState().getPlayer("Swoo#1234")?.stadiumWins).toBe(0);
    expect(usePlayerStore.getState().getPlayer("Swoo#1234")?.regular5v5Wins).toBe(3);
    expect(useSessionStore.getState().totalWins.stadium_5v5.size).toBe(0);
    expect(useSessionStore.getState().totalWins.regular_5v5.get("Swoo#1234")).toBe(1);
  });
});
