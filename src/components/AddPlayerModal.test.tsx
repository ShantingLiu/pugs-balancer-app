import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { AddPlayerModal } from "./AddPlayerModal";
import { usePlayerStore } from "@store/playerStore";
import { useSessionStore } from "@store/sessionStore";
import { getHeroRole, getHeroesForRoleAndMode } from "@utils/heroUtils";
import type { Player } from "@engine/types";

// =============================================================================
// AddPlayerModal Tests
// =============================================================================

// Helper to create a mock player
function createMockPlayer(overrides: Partial<Player> = {}): Player {
  return {
    battletag: "TestPlayer#1234",
    tankRank: "Pro 2",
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

describe("AddPlayerModal", () => {
  const mockOnClose = vi.fn();

  beforeEach(() => {
    mockOnClose.mockClear();
    // Reset stores
    usePlayerStore.setState({ players: new Map() });
    useSessionStore.setState({ gameMode: "stadium_5v5" });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("rendering", () => {
    it("should not render when isOpen is false", () => {
      render(<AddPlayerModal isOpen={false} onClose={mockOnClose} />);
      expect(screen.queryByText("Add New Player")).not.toBeInTheDocument();
    });

    it("should render when isOpen is true", () => {
      render(<AddPlayerModal isOpen={true} onClose={mockOnClose} />);
      expect(screen.getByText("Add New Player")).toBeInTheDocument();
    });

    it("should show 'Edit Player' title when editPlayer is provided", () => {
      const player = createMockPlayer();
      render(<AddPlayerModal isOpen={true} onClose={mockOnClose} editPlayer={player} />);
      expect(screen.getByText("Edit Player")).toBeInTheDocument();
    });

    it("should render all role buttons", () => {
      render(<AddPlayerModal isOpen={true} onClose={mockOnClose} />);
      // Use queryAllByText since role names appear in multiple places (buttons and labels)
      expect(screen.queryAllByText("Tank").length).toBeGreaterThan(0);
      expect(screen.queryAllByText("DPS").length).toBeGreaterThan(0);
      expect(screen.queryAllByText("Support").length).toBeGreaterThan(0);
    });

    it("should render Cancel and Save buttons", () => {
      render(<AddPlayerModal isOpen={true} onClose={mockOnClose} />);
      expect(screen.getByText("Cancel")).toBeInTheDocument();
      expect(screen.getByText(/Save|Add Player/)).toBeInTheDocument();
    });
  });

  describe("form validation", () => {
    it("should show error when battletag is empty", () => {
      render(<AddPlayerModal isOpen={true} onClose={mockOnClose} />);
      
      fireEvent.click(screen.getByText("Add Player"));
      
      expect(screen.getByText("Battletag/name is required")).toBeInTheDocument();
    });

    it("should show error when no role is selected", () => {
      render(<AddPlayerModal isOpen={true} onClose={mockOnClose} />);
      
      const input = screen.getByPlaceholderText(/battletag|name/i);
      fireEvent.change(input, { target: { value: "NewPlayer#1234" } });
      fireEvent.click(screen.getByText("Add Player"));
      
      expect(screen.getByText("Select at least one role willing to play")).toBeInTheDocument();
    });

    it("should show error when role has no rank", async () => {
      render(<AddPlayerModal isOpen={true} onClose={mockOnClose} />);
      
      const input = screen.getByPlaceholderText(/battletag|name/i);
      fireEvent.change(input, { target: { value: "NewPlayer#1234" } });
      
      // Click Tank role (first "Tank" text is the role button)
      fireEvent.click(screen.getAllByText("Tank")[0]);
      
      fireEvent.click(screen.getByText("Add Player"));
      
      await waitFor(() => {
        expect(screen.getByText(/Tank requires a Stadium, 5v5, or 6v6 rank/)).toBeInTheDocument();
      });
    });

    it("should show error when hero pool is empty", async () => {
      render(<AddPlayerModal isOpen={true} onClose={mockOnClose} />);
      
      const input = screen.getByPlaceholderText(/battletag|name/i);
      fireEvent.change(input, { target: { value: "NewPlayer#1234" } });
      
      // Click Tank role (first "Tank" text is the role button)
      fireEvent.click(screen.getAllByText("Tank")[0]);
      
      // Select a rank - need to find the Tank Stadium Rank dropdown
      const tankRankTrigger = screen.getByRole("combobox", { name: "Tank Stadium Rank" });
      fireEvent.click(tankRankTrigger);
      const pro2Option = screen.getByRole("option", { name: "Pro 2" });
      fireEvent.pointerDown(pro2Option);
      fireEvent.click(pro2Option);
      
      fireEvent.click(screen.getByText("Add Player"));
      
      await waitFor(() => {
        expect(screen.getByText("Add at least one hero to hero pool")).toBeInTheDocument();
      });
    });

    it("should show error when duplicate battletag exists", () => {
      // Add existing player to store
      const existingPlayer = createMockPlayer({ battletag: "ExistingPlayer#1234" });
      usePlayerStore.getState().upsertPlayer(existingPlayer);
      
      render(<AddPlayerModal isOpen={true} onClose={mockOnClose} />);
      
      const input = screen.getByPlaceholderText(/battletag|name/i);
      fireEvent.change(input, { target: { value: "ExistingPlayer#1234" } });
      fireEvent.click(screen.getByText("Add Player"));
      
      expect(screen.getByText("A player with this battletag already exists")).toBeInTheDocument();
    });
  });

  describe("edit mode", () => {
    it("should populate form with player data in edit mode", () => {
      const player = createMockPlayer({
        battletag: "EditMe#9999",
        tankRank: "Legend 1",
        rolesWilling: ["Tank"],
        heroPool: ["Reinhardt", "D.Va"],
      });
      
      render(<AddPlayerModal isOpen={true} onClose={mockOnClose} editPlayer={player} />);
      
      const input = screen.getByDisplayValue("EditMe#9999");
      expect(input).toBeInTheDocument();
    });

    it("should show Delete button only in edit mode", () => {
      const { unmount } = render(<AddPlayerModal isOpen={true} onClose={mockOnClose} />);
      expect(screen.queryByText("Delete Player")).not.toBeInTheDocument();
      unmount();
      
      const player = createMockPlayer();
      render(<AddPlayerModal isOpen={true} onClose={mockOnClose} editPlayer={player} />);
      expect(screen.getByText("Delete Player")).toBeInTheDocument();
    });

    it("should show delete confirmation when Delete is clicked", () => {
      const player = createMockPlayer();
      render(<AddPlayerModal isOpen={true} onClose={mockOnClose} editPlayer={player} />);
      
      fireEvent.click(screen.getByText("Delete Player"));
      
      expect(screen.getByText(/Yes, delete/i)).toBeInTheDocument();
    });
  });

  describe("role toggle", () => {
    it("should toggle role selection", () => {
      render(<AddPlayerModal isOpen={true} onClose={mockOnClose} />);
      
      // Use getAllByText since "Tank" appears in multiple places
      const tankButtons = screen.getAllByText("Tank");
      const tankButton = tankButtons[0]; // First one is the role toggle
      
      // Click to select
      fireEvent.click(tankButton);
      // Check that it's visually selected (Tank role has yellow background when selected)
      expect(tankButton.closest("button")).toHaveClass("bg-yellow-600");
      
      // Click again to deselect
      fireEvent.click(tankButton);
      expect(tankButton.closest("button")).not.toHaveClass("bg-yellow-600");
    });
  });

  describe("cancel action", () => {
    it("should call onClose when Cancel is clicked", () => {
      render(<AddPlayerModal isOpen={true} onClose={mockOnClose} />);
      
      fireEvent.click(screen.getByText("Cancel"));
      
      expect(mockOnClose).toHaveBeenCalledTimes(1);
    });
  });

  describe("successful submission", () => {
    it("should add player to store and close modal on valid submit", async () => {
      render(<AddPlayerModal isOpen={true} onClose={mockOnClose} />);
      
      // Fill out form
      const input = screen.getByPlaceholderText(/battletag|name/i);
      fireEvent.change(input, { target: { value: "ValidPlayer#5555" } });
      
      // Select Tank role - use getAllByText since role appears in hero pool too
      const tankButtons = screen.getAllByText("Tank");
      fireEvent.click(tankButtons[0]); // First Tank button is the role toggle
      
      // Select a rank - find the Tank Stadium Rank dropdown
      const tankRankTrigger = screen.getByRole("combobox", { name: "Tank Stadium Rank" });
      fireEvent.click(tankRankTrigger);
      const pro2Option = screen.getByRole("option", { name: "Pro 2" });
      fireEvent.pointerDown(pro2Option);
      fireEvent.click(pro2Option);
      
      // Add hero to pool - click on a hero button using getAllByText
      const reinhardtButtons = screen.getAllByText("Reinhardt");
      fireEvent.click(reinhardtButtons[0]);
      
      // Submit
      fireEvent.click(screen.getByText("Add Player"));
      
      await waitFor(() => {
        expect(mockOnClose).toHaveBeenCalled();
      });
      
      // Verify player was added
      const addedPlayer = usePlayerStore.getState().getPlayer("ValidPlayer#5555");
      expect(addedPlayer).toBeDefined();
      expect(addedPlayer?.rolesWilling).toContain("Tank");
    });

    it("saves a single shared 6v6 Comp Rank across all willing roles", async () => {
      render(<AddPlayerModal isOpen={true} onClose={mockOnClose} />);

      fireEvent.change(screen.getByPlaceholderText(/battletag|name/i), {
        target: { value: "SixVeeSix#1234" },
      });

      fireEvent.click(screen.getAllByText("Tank")[0]);
      fireEvent.click(screen.getAllByText("DPS")[0]);

      const rank6v6Selects = screen.getAllByRole("combobox", { name: "6v6 Comp Rank" });
      expect(rank6v6Selects).toHaveLength(1);
      fireEvent.click(rank6v6Selects[0]);
      const diamond3Option = screen.getByRole("option", { name: "Diamond 3" });
      fireEvent.pointerDown(diamond3Option);
      fireEvent.click(diamond3Option);

      fireEvent.click(screen.getAllByText("Reinhardt")[0]);
      fireEvent.click(screen.getByText("Add Player"));

      await waitFor(() => {
        expect(mockOnClose).toHaveBeenCalled();
      });

      const saved = usePlayerStore.getState().getPlayer("SixVeeSix#1234");
      expect(saved?.regular6v6Rank).toBe("Diamond 3");
      expect(saved?.tank6v6Rank).toBeNull();
      expect(saved?.dps6v6Rank).toBeNull();
      expect(saved?.support6v6Rank).toBeNull();
    });
  });

  describe("rename functionality", () => {
    it("playerStore.renamePlayer deletes old entry correctly", () => {
      // First verify the store function works in isolation
      const player = createMockPlayer({ battletag: "OldName#1234" });
      usePlayerStore.getState().upsertPlayer(player);
      
      expect(usePlayerStore.getState().getPlayer("OldName#1234")).toBeDefined();
      
      const success = usePlayerStore.getState().renamePlayer("OldName#1234", "NewName#5678");
      
      expect(success).toBe(true);
      expect(usePlayerStore.getState().getPlayer("OldName#1234")).toBeUndefined();
      expect(usePlayerStore.getState().getPlayer("NewName#5678")).toBeDefined();
    });

    it("should prevent rename to existing battletag", async () => {
      // Set up existing players
      const player1 = createMockPlayer({ battletag: "Player1#1111" });
      const player2 = createMockPlayer({ battletag: "Player2#2222" });
      usePlayerStore.getState().upsertPlayer(player1);
      usePlayerStore.getState().upsertPlayer(player2);

      render(<AddPlayerModal isOpen={true} onClose={mockOnClose} editPlayer={player1} />);

      // Try to rename to existing battletag
      const input = screen.getByDisplayValue("Player1#1111");
      fireEvent.change(input, { target: { value: "Player2#2222" } });

      // Submit
      fireEvent.click(screen.getByText("Save Changes"));

      // Should show error
      expect(screen.getByText("A player with this battletag already exists")).toBeInTheDocument();

      // Modal should NOT close
      expect(mockOnClose).not.toHaveBeenCalled();

      // Both players should still exist (no duplicates/overwrites)
      expect(usePlayerStore.getState().getPlayer("Player1#1111")).toBeDefined();
      expect(usePlayerStore.getState().getPlayer("Player2#2222")).toBeDefined();
    });
  });

  describe("full hero roster expansion", () => {
    it("maps new and reclassified heroes to their expected roles", () => {
      expect(getHeroRole("D.Mon")).toBe("Tank");
      expect(getHeroRole("Domina")).toBe("Tank");
      expect(getHeroRole("Anran")).toBe("DPS");
      expect(getHeroRole("Emre")).toBe("DPS");
      expect(getHeroRole("Hudson")).toBe("DPS");
      expect(getHeroRole("Shion")).toBe("DPS");
      expect(getHeroRole("Sierra")).toBe("DPS");
      expect(getHeroRole("Doctrine")).toBe("Support");
      expect(getHeroRole("Mizuki")).toBe("Support");
      expect(getHeroRole("Sombra")).toBe("Support");
    });

    it("shows full hero roster including non-Stadium heroes even in stadium_5v5 mode", () => {
      useSessionStore.setState({ gameMode: "stadium_5v5" });
      expect(getHeroesForRoleAndMode("Tank", "stadium_5v5")).toEqual(
        expect.arrayContaining(["D.Mon", "Domina", "Mauga"])
      );
      expect(getHeroesForRoleAndMode("DPS", "stadium_5v5")).toEqual(
        expect.arrayContaining(["Anran", "Emre", "Hudson", "Shion", "Sierra"])
      );
      expect(getHeroesForRoleAndMode("Support", "stadium_5v5")).toEqual(
        expect.arrayContaining(["Doctrine", "Mizuki", "Sombra"])
      );

      render(<AddPlayerModal isOpen={true} onClose={mockOnClose} />);
      for (const hero of ["D.Mon", "Domina", "Anran", "Emre", "Hudson", "Shion", "Sierra", "Doctrine", "Mizuki", "Sombra"]) {
        expect(screen.getByRole("button", { name: hero })).toBeInTheDocument();
      }
    });
  });
});
