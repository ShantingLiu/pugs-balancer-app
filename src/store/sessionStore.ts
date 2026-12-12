import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { GameMode, LobbyPlayer, Role, RoleAssignment, SoftConstraint, TeamAssignment } from "@engine/types";
import { usePlayerStore } from "./playerStore";
import { balanceTeams } from "@engine/balancer";
import { getEffectiveSR } from "@utils/rankMapper";
import { calculateTeamScore } from "@engine/scoring";
import { getModeConfig } from "@engine/modeConfig";

// =============================================================================
// Session Store - Manages current balancing session state
// =============================================================================

export type LayoutMode = "sidebar-left" | "teams-left" | "wide-teams" | "three-col";
export type ColorMode = "light" | "dark";
export type CursorSize = "normal" | "large" | "x-large" | "comical";
export type SecretTheme = "aurora" | null;

interface SessionState {
  /** Current game mode */
  gameMode: GameMode;

  /** Battletags of players in current lobby */
  lobbyBattletags: string[];

  /** Battletags of players that MUST play */
  mustPlay: Set<string>;

  /** Priority level for must-play (2 = sat out waiting, 1 = joined mid-match) */
  mustPlayPriority: Map<string, number>;

  /** Battletags locked to team 1 */
  lockedTeam1: Set<string>;

  /** Battletags locked to team 2 */
  lockedTeam2: Set<string>;

  /** Battletags locked to a specific role (battletag -> role) */
  lockedRoles: Map<string, Role>;

  /** Battletags restricted to multiple roles (battletag -> roles) */
  lockedRolePools: Map<string, Role[]>;

  /** Temporary weight overrides (battletag -> modifier) */
  tempWeightOverrides: Map<string, number>;

  /** Currently AFK players */
  afkPlayers: Set<string>;

  /** Soft constraints for this session */
  softConstraints: SoftConstraint[];

  /** Last generated result */
  lastResult: TeamAssignment | null;

  /** Timestamp when current balanced teams were generated */
  lastBalancedAt: number | null;

  /** Previous result for visual diff on reshuffle */
  previousResult: TeamAssignment | null;

  /** Battletags of players who played last game (for sat-out tracking) */
  lastGamePlayers: Set<string>;

  /** Consecutive losses per player (battletag -> count) */
  playerLossStreaks: Map<string, number>;

  /** Consecutive games sat out per player (battletag -> count) */
  satOutStreaks: Map<string, number>;

  /** Total wins per player this session by mode (mode -> battletag -> count) */
  totalWins: Record<GameMode, Map<string, number>>;

  /** Total losses per player this session by mode (mode -> battletag -> count) */
  totalLosses: Record<GameMode, Map<string, number>>;

  /** Total games sat out per player this session (battletag -> count) */
  totalSatOut: Map<string, number>;

  /** Adaptive weight adjustments from match scores (battletag -> SR modifier) */
  adaptiveWeights: Map<string, number>;

  /** Pending match result - team that won, waiting for score input */
  pendingMatchResult: { winningTeam: 1 | 2 } | null;

  /** Last match final cash scores (for analysis) */
  lastMatchCashScores: { team1: number; team2: number } | null;

  /** Whether to show weight modifiers in team display (hide from players) */
  showWeightModifiers: boolean;

  /** Font scale for accessibility */
  fontScale: "normal" | "large" | "x-large";

  /** Preferred workspace layout */
  layoutMode: LayoutMode;

  /** Color mode preference */
  colorMode: ColorMode;

  /** Accessibility preference: disable moving background and reduce motion */
  reducedMotion: boolean;

  /** Accessibility preference: scaled mouse pointer cursor */
  cursorSize: CursorSize;

  /** Secret cheat-code theme override (null = default theme) */
  secretTheme: SecretTheme;

  /** Whether draft mode is active (captain pick flow) */
  draftMode: boolean;
}

interface SessionActions {
  // Lobby management
  setLobby: (battletags: string[]) => void;
  addToLobby: (battletag: string) => void;
  removeFromLobby: (battletag: string) => void;
  clearLobby: () => void;

  // Must-play management
  toggleMustPlay: (battletag: string) => void;
  setMustPlay: (battletags: string[]) => void;
  clearMustPlay: () => void;

  // Team lock management
  lockToTeam: (battletag: string, team: 1 | 2 | null) => void;
  clearTeamLocks: () => void;

  // Role lock management
  lockToRole: (battletag: string, role: Role | null) => void;
  toggleRoleLock: (battletag: string, role: Role, willingRoles?: Role[]) => void;
  clearRoleLocks: () => void;

  // Draft mode
  setDraftMode: (enabled: boolean) => void;
  clearTeams: () => void;
  assignToTeam: (battletag: string, team: 1 | 2, role?: Role) => void;
  unassignFromTeam: (battletag: string) => void;
  cycleRole: (battletag: string) => void;
  getDraftState: () => { team1: LobbyPlayer[]; team2: LobbyPlayer[]; unassigned: LobbyPlayer[] };
  fillRemaining: () => { error?: string };

  // AFK management
  toggleAfk: (battletag: string) => void;
  setAfk: (battletag: string, isAfk: boolean) => void;
  clearAfk: () => void;

  // Temp weight management
  setTempWeight: (battletag: string, weight: number | null) => void;
  clearTempWeights: () => void;

  // Soft constraints
  addSoftConstraint: (constraint: SoftConstraint) => void;
  removeSoftConstraint: (players: [string, string]) => void;
  clearSoftConstraints: () => void;

  // Results management
  setLastResult: (result: TeamAssignment | null) => void;
  
  // Swap roles of two players on the same team
  swapPlayerRoles: (battletag1: string, battletag2: string) => void;
  
  // Substitute a player on a team with someone from lobby
  substitutePlayer: (outBattletag: string, inBattletag: string, lockSubstitute: boolean) => void;
  
  // End game - move current players to lastGamePlayers
  endGame: () => void;

  // Loss streak management
  recordMatchResult: (winningTeam: 1 | 2) => void;
  clearLossStreaks: () => void;
  clearSessionStats: () => void;

  // Win consolidation for sync
  clearSessionWins: () => void;
  clearModeWins: (mode: GameMode) => void;

  // Adaptive weight management
  setPendingMatchResult: (winningTeam: 1 | 2) => void;
  confirmMatchScore: (winnerScore: number, loserScore: number, team1Cash?: number, team2Cash?: number, winnerAdj?: number, loserAdj?: number) => void;
  cancelPendingMatch: () => void;
  getAdaptiveWeight: (battletag: string) => number;
  clearAdaptiveWeights: () => void;
  
  // Auto-balance after match ends
  autoBalanceAfterMatch: () => void;

  // Balance only the drafted players (lockedTeam1 + lockedTeam2)
  balanceDraftedPlayers: () => { error?: string };

  // Reset session
  resetSession: () => void;

  // Game mode management
  setGameMode: (mode: GameMode) => void;

  // Toggle weight modifier visibility
  toggleShowWeightModifiers: () => void;

  // Font scale for accessibility
  cycleFontScale: () => void;
  setFontScale: (scale: "normal" | "large" | "x-large") => void;

  // Layout & color mode preferences
  setLayoutMode: (mode: LayoutMode) => void;
  toggleColorMode: () => void;
  setColorMode: (mode: ColorMode) => void;
  setReducedMotion: (reduced: boolean) => void;
  setCursorSize: (size: CursorSize) => void;
  setSecretTheme: (theme: SecretTheme) => void;

  // Update all references when a player is renamed
  renamePlayerInSession: (oldBattletag: string, newBattletag: string) => void;

  // Get lobby players with session state applied
  getLobbyPlayers: () => LobbyPlayer[];
}

export type SessionStore = SessionState & SessionActions;

/**
 * Custom serialization for Sets and Maps to work with persist middleware
 */
const sessionStorage = {
  getItem: (name: string) => {
    try {
      const str = localStorage.getItem(name);
      if (!str) return null;
      const parsed = JSON.parse(str);
      if (parsed.state) {
        // Convert arrays back to Sets/Maps
        parsed.state.mustPlay = new Set(parsed.state.mustPlay || []);
        parsed.state.mustPlayPriority = new Map(parsed.state.mustPlayPriority || []);
        parsed.state.lockedTeam1 = new Set(parsed.state.lockedTeam1 || []);
        parsed.state.lockedTeam2 = new Set(parsed.state.lockedTeam2 || []);
        parsed.state.lockedRoles = new Map(parsed.state.lockedRoles || []);
        parsed.state.lockedRolePools = new Map(parsed.state.lockedRolePools || []);
        parsed.state.afkPlayers = new Set(parsed.state.afkPlayers || []);
        parsed.state.lastGamePlayers = new Set(parsed.state.lastGamePlayers || []);
        parsed.state.tempWeightOverrides = new Map(parsed.state.tempWeightOverrides || []);
        parsed.state.playerLossStreaks = new Map(parsed.state.playerLossStreaks || []);
        parsed.state.satOutStreaks = new Map(parsed.state.satOutStreaks || []);
        // Handle migration from old flat totalWins/totalLosses to mode-keyed structure
        if (parsed.state.totalWins instanceof Array || parsed.state.totalWins === undefined) {
          // Old format was [["battletag", wins], ...] - migrate to stadium_5v5
          const oldWins = new Map(parsed.state.totalWins || []);
          parsed.state.totalWins = {
            stadium_5v5: oldWins,
            regular_5v5: new Map(),
            regular_6v6: new Map(),
          };
        } else {
          // New format - deserialize nested Maps
          parsed.state.totalWins = {
            stadium_5v5: new Map(parsed.state.totalWins.stadium_5v5 || []),
            regular_5v5: new Map(parsed.state.totalWins.regular_5v5 || []),
            regular_6v6: new Map(parsed.state.totalWins.regular_6v6 || []),
          };
        }
        if (parsed.state.totalLosses instanceof Array || parsed.state.totalLosses === undefined) {
          const oldLosses = new Map(parsed.state.totalLosses || []);
          parsed.state.totalLosses = {
            stadium_5v5: oldLosses,
            regular_5v5: new Map(),
            regular_6v6: new Map(),
          };
        } else {
          parsed.state.totalLosses = {
            stadium_5v5: new Map(parsed.state.totalLosses.stadium_5v5 || []),
            regular_5v5: new Map(parsed.state.totalLosses.regular_5v5 || []),
            regular_6v6: new Map(parsed.state.totalLosses.regular_6v6 || []),
          };
        }
        parsed.state.totalSatOut = new Map(parsed.state.totalSatOut || []);
        parsed.state.adaptiveWeights = new Map(parsed.state.adaptiveWeights || []);
        // Ensure softConstraints array exists
        parsed.state.softConstraints = parsed.state.softConstraints || [];
        parsed.state.lobbyBattletags = parsed.state.lobbyBattletags || [];
        parsed.state.pendingMatchResult = parsed.state.pendingMatchResult || null;
        parsed.state.lastMatchCashScores = parsed.state.lastMatchCashScores || null;
        // Default gameMode for existing sessions
        parsed.state.gameMode = parsed.state.gameMode || "stadium_5v5";
        // Default draftMode for existing sessions
        parsed.state.draftMode = parsed.state.draftMode ?? false;
        // Default layoutMode, colorMode, and reducedMotion for existing sessions
        parsed.state.layoutMode = parsed.state.layoutMode || "sidebar-left";
        parsed.state.colorMode = parsed.state.colorMode || "dark";
        parsed.state.reducedMotion = parsed.state.reducedMotion ?? false;
        parsed.state.cursorSize =
          parsed.state.cursorSize === "large" ||
          parsed.state.cursorSize === "x-large" ||
          parsed.state.cursorSize === "comical"
            ? parsed.state.cursorSize
            : "normal";
        parsed.state.secretTheme = parsed.state.secretTheme === "aurora" ? "aurora" : null;
      }
      return parsed;
    } catch (e) {
      console.error("Failed to parse session storage:", e);
      
      // Backup corrupted data before clearing
      try {
        const rawStr = localStorage.getItem(name);
        if (rawStr) {
          const backupKey = `${name}_backup_${Date.now()}`;
          localStorage.setItem(backupKey, rawStr);
          console.warn(`Corrupted session data backed up to: ${backupKey}`);
        }
      } catch {
        // Backup failed, proceed with reset
      }
      
      localStorage.removeItem(name);
      return null;
    }
  },
  setItem: (name: string, value: unknown) => {
    const toStore = value as { state: SessionState };
    // Convert Sets/Maps to arrays for JSON serialization
    const serializable = {
      ...toStore,
      state: {
        ...toStore.state,
        mustPlay: Array.from(toStore.state.mustPlay),
        mustPlayPriority: Array.from(toStore.state.mustPlayPriority.entries()),
        lockedTeam1: Array.from(toStore.state.lockedTeam1),
        lockedTeam2: Array.from(toStore.state.lockedTeam2),
        lockedRoles: Array.from(toStore.state.lockedRoles.entries()),
        lockedRolePools: Array.from(toStore.state.lockedRolePools.entries()),
        afkPlayers: Array.from(toStore.state.afkPlayers),
        lastGamePlayers: Array.from(toStore.state.lastGamePlayers),
        tempWeightOverrides: Array.from(toStore.state.tempWeightOverrides.entries()),
        playerLossStreaks: Array.from(toStore.state.playerLossStreaks.entries()),
        satOutStreaks: Array.from(toStore.state.satOutStreaks.entries()),
        totalWins: {
          stadium_5v5: Array.from(toStore.state.totalWins.stadium_5v5.entries()),
          regular_5v5: Array.from(toStore.state.totalWins.regular_5v5.entries()),
          regular_6v6: Array.from(toStore.state.totalWins.regular_6v6.entries()),
        },
        totalLosses: {
          stadium_5v5: Array.from(toStore.state.totalLosses.stadium_5v5.entries()),
          regular_5v5: Array.from(toStore.state.totalLosses.regular_5v5.entries()),
          regular_6v6: Array.from(toStore.state.totalLosses.regular_6v6.entries()),
        },
        totalSatOut: Array.from(toStore.state.totalSatOut.entries()),
        adaptiveWeights: Array.from(toStore.state.adaptiveWeights.entries()),
      },
    };
    localStorage.setItem(name, JSON.stringify(serializable));
  },
  removeItem: (name: string) => localStorage.removeItem(name),
};

/** Helper to create empty mode-keyed wins/losses structure */
function createEmptyModeWins(): Record<GameMode, Map<string, number>> {
  return {
    stadium_5v5: new Map(),
    regular_5v5: new Map(),
    regular_6v6: new Map(),
  };
}

const initialState: SessionState = {
  gameMode: "stadium_5v5",
  lobbyBattletags: [],
  mustPlay: new Set(),
  mustPlayPriority: new Map(),
  lockedTeam1: new Set(),
  lockedTeam2: new Set(),
  lockedRoles: new Map(),
  lockedRolePools: new Map(),
  tempWeightOverrides: new Map(),
  afkPlayers: new Set(),
  softConstraints: [],
  lastResult: null,
  lastBalancedAt: null,
  previousResult: null,
  lastGamePlayers: new Set(),
  playerLossStreaks: new Map(),
  satOutStreaks: new Map(),
  totalWins: createEmptyModeWins(),
  totalLosses: createEmptyModeWins(),
  totalSatOut: new Map(),
  adaptiveWeights: new Map(),
  pendingMatchResult: null,
  lastMatchCashScores: null,
  showWeightModifiers: true,
  fontScale: "normal" as const,
  layoutMode: "sidebar-left" as const,
  colorMode: "dark" as const,
  reducedMotion: false,
  cursorSize: "normal" as CursorSize,
  secretTheme: null as SecretTheme,
  draftMode: false,
};

export const useSessionStore = create<SessionStore>()(
  persist(
    (set, get) => ({
      // Initial state
      ...initialState,

      // Lobby management
      setLobby: (battletags: string[]) => {
        // Bug #9 fix: Deduplicate battletags to prevent duplicate entries
        const uniqueBattletags = [...new Set(battletags)];
        
        // When setting lobby, clear must-play for players no longer in lobby
        // and reset must-play entirely if lobby is being cleared
        if (uniqueBattletags.length === 0) {
          set({ 
            lobbyBattletags: uniqueBattletags,
            mustPlay: new Set(),
            lastResult: null,
          });
        } else {
          const newBattletagSet = new Set(uniqueBattletags);
          set((state) => {
            // Keep only must-play for players still in lobby
            const newMustPlay = new Set<string>();
            for (const bt of state.mustPlay) {
              if (newBattletagSet.has(bt)) {
                newMustPlay.add(bt);
              }
            }
            return { 
              lobbyBattletags: uniqueBattletags,
              mustPlay: newMustPlay,
            };
          });
        }
      },

      addToLobby: (battletag: string) => {
        set((state) => {
          if (state.lobbyBattletags.includes(battletag)) {
            return state; // Already in lobby
          }

          // Check if a game is in progress (teams have been generated)
          const gameInProgress = state.lastResult && 
            state.lastResult.team1.length > 0 && 
            state.lastResult.team2.length > 0;

          const newMustPlay = new Set(state.mustPlay);
          const newMustPlayPriority = new Map(state.mustPlayPriority);

          if (gameInProgress) {
            // Auto-set must-play with lower priority (1 = joined mid-match)
            newMustPlay.add(battletag);
            newMustPlayPriority.set(battletag, 1);
          }

          return {
            lobbyBattletags: [...state.lobbyBattletags, battletag],
            mustPlay: newMustPlay,
            mustPlayPriority: newMustPlayPriority,
          };
        });
      },

      removeFromLobby: (battletag: string) => {
        set((state) => ({
          lobbyBattletags: state.lobbyBattletags.filter((bt) => bt !== battletag),
          // Also clean up related state
          mustPlay: (() => {
            const newSet = new Set(state.mustPlay);
            newSet.delete(battletag);
            return newSet;
          })(),
          lockedTeam1: (() => {
            const newSet = new Set(state.lockedTeam1);
            newSet.delete(battletag);
            return newSet;
          })(),
          lockedTeam2: (() => {
            const newSet = new Set(state.lockedTeam2);
            newSet.delete(battletag);
            return newSet;
          })(),
          lockedRoles: (() => {
            const newMap = new Map(state.lockedRoles);
            newMap.delete(battletag);
            return newMap;
          })(),
          lockedRolePools: (() => {
            const newMap = new Map(state.lockedRolePools);
            newMap.delete(battletag);
            return newMap;
          })(),
          afkPlayers: (() => {
            const newSet = new Set(state.afkPlayers);
            newSet.delete(battletag);
            return newSet;
          })(),
          tempWeightOverrides: (() => {
            const newMap = new Map(state.tempWeightOverrides);
            newMap.delete(battletag);
            return newMap;
          })(),
        }));
      },

      clearLobby: () => {
        set({
          lobbyBattletags: [],
          mustPlay: new Set(),
          lockedTeam1: new Set(),
          lockedTeam2: new Set(),
          lockedRoles: new Map(),
  lockedRolePools: new Map(),
          afkPlayers: new Set(),
          tempWeightOverrides: new Map(),
          softConstraints: [],
        });
      },

      // Must-play management
      toggleMustPlay: (battletag: string) => {
        set((state) => {
          const newSet = new Set(state.mustPlay);
          const newPriority = new Map(state.mustPlayPriority);
          if (newSet.has(battletag)) {
            newSet.delete(battletag);
            newPriority.delete(battletag);
          } else {
            newSet.add(battletag);
            // Manual must-play players get priority 2.
            // Note: mustPlayPriority levels are sorted 2 > 1 > 0:
            //   2 = sat out waiting / manual must-play (highest priority)
            //   1 = joined mid-match / returned from AFK (medium priority)
            //   0 = normal / played last game (lowest priority)
            newPriority.set(battletag, 2);
          }
          return { mustPlay: newSet, mustPlayPriority: newPriority };
        });
      },

      setMustPlay: (battletags: string[]) => {
        set({ mustPlay: new Set(battletags) });
      },

      clearMustPlay: () => {
        set({ mustPlay: new Set() });
      },

      // Team lock management
      lockToTeam: (battletag: string, team: 1 | 2 | null) => {
        set((state) => {
          const newTeam1 = new Set(state.lockedTeam1);
          const newTeam2 = new Set(state.lockedTeam2);

          // Remove from both teams first
          newTeam1.delete(battletag);
          newTeam2.delete(battletag);

          // Add to new team if specified
          if (team === 1) {
            newTeam1.add(battletag);
          } else if (team === 2) {
            newTeam2.add(battletag);
          }

          return { lockedTeam1: newTeam1, lockedTeam2: newTeam2 };
        });
      },

      clearTeamLocks: () => {
        set({ lockedTeam1: new Set(), lockedTeam2: new Set() });
      },

      // Role lock management
      lockToRole: (battletag: string, role: Role | null) => {
        set((state) => {
          const newLockedRoles = new Map(state.lockedRoles);
          const newLockedPools = new Map(state.lockedRolePools);
          newLockedPools.delete(battletag);
          if (role === null) {
            newLockedRoles.delete(battletag);
          } else {
            newLockedRoles.set(battletag, role);
          }
          return { lockedRoles: newLockedRoles, lockedRolePools: newLockedPools };
        });
      },

      toggleRoleLock: (battletag: string, role: Role, willingRoles?: Role[]) => {
        set((state) => {
          const newLockedRoles = new Map(state.lockedRoles);
          const newLockedPools = new Map(state.lockedRolePools);

          const pool = newLockedPools.get(battletag);
          const single = newLockedRoles.get(battletag);
          const current: Role[] = pool && pool.length > 0 ? pool : single ? [single] : [];

          let next: Role[] = current.includes(role)
            ? current.filter((r) => r !== role)
            : [...current, role];

          if (willingRoles && willingRoles.length > 0) {
            next = willingRoles.filter((r) => next.includes(r));
          }

          newLockedRoles.delete(battletag);
          newLockedPools.delete(battletag);

          const coversAllWilling =
            willingRoles !== undefined &&
            willingRoles.length > 0 &&
            willingRoles.every((r) => next.includes(r));

          if (next.length === 1 && !coversAllWilling) {
            newLockedRoles.set(battletag, next[0]);
          } else if (next.length >= 2 && !coversAllWilling) {
            newLockedPools.set(battletag, next);
          }

          return { lockedRoles: newLockedRoles, lockedRolePools: newLockedPools };
        });
      },

      clearRoleLocks: () => {
        set({ lockedRoles: new Map(), lockedRolePools: new Map() });
      },

      // Draft mode
      setDraftMode: (enabled: boolean) => {
        set({ draftMode: enabled });
      },

      clearTeams: () => {
        set({
          lastResult: null,
          previousResult: null,
          lockedTeam1: new Set(),
          lockedTeam2: new Set(),
          lockedRoles: new Map(),
  lockedRolePools: new Map(),
          pendingMatchResult: null,
        });
      },

      assignToTeam: (battletag: string, team: 1 | 2, role?: Role) => {
        const state = get();
        if (!state.lobbyBattletags.includes(battletag)) return;

        const newTeam1 = new Set(state.lockedTeam1);
        const newTeam2 = new Set(state.lockedTeam2);

        // Remove from both teams first
        newTeam1.delete(battletag);
        newTeam2.delete(battletag);

        // Add to specified team
        if (team === 1) {
          newTeam1.add(battletag);
        } else {
          newTeam2.add(battletag);
        }

        // Use provided role, or auto-assign from preference if not already locked
        const newLockedRoles = new Map(state.lockedRoles);
        const newLockedPools = new Map(state.lockedRolePools);
        newLockedPools.delete(battletag);
        if (role) {
          newLockedRoles.set(battletag, role);
        } else if (!newLockedRoles.has(battletag)) {
          const playerStore = usePlayerStore.getState();
          const player = playerStore.getPlayer(battletag);
          if (player && player.rolePreference.length > 0) {
            newLockedRoles.set(battletag, player.rolePreference[0]);
          }
        }

        set({
          lockedTeam1: newTeam1,
          lockedTeam2: newTeam2,
          lockedRoles: newLockedRoles,
          lockedRolePools: newLockedPools,
        });
      },

      unassignFromTeam: (battletag: string) => {
        set((state) => {
          const newTeam1 = new Set(state.lockedTeam1);
          const newTeam2 = new Set(state.lockedTeam2);
          const newLockedRoles = new Map(state.lockedRoles);
          const newLockedPools = new Map(state.lockedRolePools);

          newTeam1.delete(battletag);
          newTeam2.delete(battletag);
          newLockedRoles.delete(battletag);
          newLockedPools.delete(battletag);

          return {
            lockedTeam1: newTeam1,
            lockedTeam2: newTeam2,
            lockedRoles: newLockedRoles,
            lockedRolePools: newLockedPools,
          };
        });
      },

      cycleRole: (battletag: string) => {
        const state = get();
        const playerStore = usePlayerStore.getState();
        const player = playerStore.getPlayer(battletag);
        if (!player || player.rolesWilling.length <= 1) return;

        const currentRole = state.lockedRoles.get(battletag);
        const currentIndex = currentRole ? player.rolesWilling.indexOf(currentRole) : -1;
        const nextIndex = (currentIndex + 1) % player.rolesWilling.length;

        const newLockedRoles = new Map(state.lockedRoles);
        const newLockedPools = new Map(state.lockedRolePools);
        newLockedPools.delete(battletag);
        newLockedRoles.set(battletag, player.rolesWilling[nextIndex]);
        set({ lockedRoles: newLockedRoles, lockedRolePools: newLockedPools });
      },

      getDraftState: () => {
        const lobbyPlayers = get().getLobbyPlayers();

        const team1: LobbyPlayer[] = [];
        const team2: LobbyPlayer[] = [];
        const unassigned: LobbyPlayer[] = [];

        for (const player of lobbyPlayers) {
          if (player.lockedToTeam === 1) {
            team1.push(player);
          } else if (player.lockedToTeam === 2) {
            team2.push(player);
          } else if (!player.isAfk) {
            unassigned.push(player);
          }
        }

        return { team1, team2, unassigned };
      },

      // AFK management
      toggleAfk: (battletag: string) => {
        const state = get();
        const newAfkPlayers = new Set(state.afkPlayers);
        const newMustPlay = new Set(state.mustPlay);
        const newMustPlayPriority = new Map(state.mustPlayPriority);
        const isBecomingAfk = !newAfkPlayers.has(battletag);
        
        if (isBecomingAfk) {
          // Marking as AFK - remove must-play and priority
          newAfkPlayers.add(battletag);
          newMustPlay.delete(battletag);
          newMustPlayPriority.delete(battletag);
        } else {
          // Unmarking as AFK - auto-set must-play and set priority to 1.
          // Note: mustPlayPriority levels are sorted 2 > 1 > 0:
          //   2 = sat out waiting / manual must-play (highest priority)
          //   1 = joined mid-match / returned from AFK (medium priority)
          //   0 = normal / played last game (lowest priority)
          newAfkPlayers.delete(battletag);
          newMustPlay.add(battletag);
          newMustPlayPriority.set(battletag, 1);
        }

        // Check if this player is in the current result
        const isInResult = state.lastResult && (
          state.lastResult.team1.some((ra) => ra.player.battletag === battletag) ||
          state.lastResult.team2.some((ra) => ra.player.battletag === battletag)
        );

        // Update AFK/must-play/priority state first
        set({ afkPlayers: newAfkPlayers, mustPlay: newMustPlay, mustPlayPriority: newMustPlayPriority });

        // If player was in result and is becoming AFK, auto-reshuffle
        if (isBecomingAfk && isInResult) {
          // Small delay to allow state to settle
          setTimeout(() => {
            try {
              const updatedState = get();
              const lobbyPlayers = updatedState.getLobbyPlayers();
              const modeConfig = getModeConfig(updatedState.gameMode);
              const requiredPlayers = modeConfig.teamSize * 2;
              if (lobbyPlayers.length >= requiredPlayers) {
                // Clear must-play for reshuffle - those are for next match only
                const playersForBalance = lobbyPlayers.map((p) => ({ ...p, mustPlay: false }));
                const result = balanceTeams(playersForBalance, updatedState.softConstraints, updatedState.gameMode);
                // Use the setLastResult action to properly handle lock cleanup
                get().setLastResult(result);
              }
            } catch (error) {
              console.error("Auto-reshuffle after AFK failed:", error);
            }
          }, 0);
        }
      },

      setAfk: (battletag: string, isAfk: boolean) => {
        set((state) => {
          const newSet = new Set(state.afkPlayers);
          if (isAfk) {
            newSet.add(battletag);
          } else {
            newSet.delete(battletag);
          }
          return { afkPlayers: newSet };
        });
      },

      clearAfk: () => {
        set({ afkPlayers: new Set() });
      },

      // Temp weight management
      setTempWeight: (battletag: string, weight: number | null) => {
        set((state) => {
          const newMap = new Map(state.tempWeightOverrides);
          if (weight === null) {
            newMap.delete(battletag);
          } else {
            newMap.set(battletag, weight);
          }
          return { tempWeightOverrides: newMap };
        });
      },

      clearTempWeights: () => {
        set({ tempWeightOverrides: new Map() });
      },

      // Soft constraints
      addSoftConstraint: (constraint: SoftConstraint) => {
        set((state) => ({
          softConstraints: [...state.softConstraints, constraint],
        }));
      },

      removeSoftConstraint: (players: [string, string]) => {
        set((state) => ({
          softConstraints: state.softConstraints.filter(
            (c) =>
              !(
                (c.players[0] === players[0] && c.players[1] === players[1]) ||
                (c.players[0] === players[1] && c.players[1] === players[0])
              )
          ),
        }));
      },

      clearSoftConstraints: () => {
        set({ softConstraints: [] });
      },

      // Results management
      setLastResult: (result: TeamAssignment | null) => {
        const state = get();
        
        // Save current result as previous (for visual diff on reshuffle)
        const previousResult = state.lastResult;
        
        if (!result) {
          set({ lastResult: null, lastBalancedAt: null, previousResult });
          return;
        }

        // If result has no valid teams, just store it without modifying locks/must-play
        if (result.team1.length === 0 || result.team2.length === 0) {
          set({ lastResult: result, lastBalancedAt: null, previousResult });
          return;
        }

        // Clear locks for players who ended up on a different team
        // This handles cases where the balancer couldn't honor a lock
        
        const team1Battletags = new Set(result.team1.map((ra) => ra.player.battletag));
        const team2Battletags = new Set(result.team2.map((ra) => ra.player.battletag));

        // Only keep locks for players who actually ended up on their locked team.
        // Drop locks for players who sat out or ended up on the wrong team.
        const newLockedTeam1 = new Set<string>();
        const newLockedTeam2 = new Set<string>();

        for (const bt of state.lockedTeam1) {
          if (team1Battletags.has(bt)) {
            newLockedTeam1.add(bt);
          }
        }

        for (const bt of state.lockedTeam2) {
          if (team2Battletags.has(bt)) {
            newLockedTeam2.add(bt);
          }
        }

        // Only preserve role locks for players who are playing in their allowed locked role(s)
        const allAssignments = [...result.team1, ...result.team2];
        const newLockedRoles = new Map<string, Role>();
        for (const [bt, role] of state.lockedRoles.entries()) {
          const assignment = allAssignments.find((a) => a.player.battletag === bt);
          if (assignment && assignment.assignedRole === role) {
            newLockedRoles.set(bt, role);
          }
        }
        const newLockedRolePools = new Map<string, Role[]>();
        for (const [bt, roles] of state.lockedRolePools.entries()) {
          const assignment = allAssignments.find((a) => a.player.battletag === bt);
          if (assignment && roles.includes(assignment.assignedRole)) {
            newLockedRolePools.set(bt, roles);
          }
        }

        // Note: mustPlay is NOT modified here. It should only be updated by:
        // - recordMatchResult (after a match is confirmed)
        // - addToLobby (for mid-match joins)
        // - toggleMustPlay (manual toggle)
        // This ensures sat-out players keep their must-play status across reshuffles.

        set({
          lastResult: result,
          lastBalancedAt: Date.now(),
          previousResult,
          lockedTeam1: newLockedTeam1,
          lockedTeam2: newLockedTeam2,
          lockedRoles: newLockedRoles,
          lockedRolePools: newLockedRolePools,
        });
      },

      // Swap two players (same team = swap roles, different teams = swap positions)
      swapPlayerRoles: (battletag1: string, battletag2: string) => {
        const state = get();
        if (!state.lastResult) return;

        // Find both players in the result
        let team1Array = [...state.lastResult.team1];
        let team2Array = [...state.lastResult.team2];

        // Find player 1
        let player1Index = team1Array.findIndex((ra) => ra.player.battletag === battletag1);
        let player1Team: 1 | 2 = 1;
        if (player1Index === -1) {
          player1Index = team2Array.findIndex((ra) => ra.player.battletag === battletag1);
          player1Team = 2;
        }

        // Find player 2
        let player2Index = team1Array.findIndex((ra) => ra.player.battletag === battletag2);
        let player2Team: 1 | 2 = 1;
        if (player2Index === -1) {
          player2Index = team2Array.findIndex((ra) => ra.player.battletag === battletag2);
          player2Team = 2;
        }

        // Both players must be found
        if (player1Index === -1 || player2Index === -1) {
          console.warn("Cannot swap: one or both players not found");
          return;
        }

        // Cross-team swap: swap players between teams, keeping their roles
        if (player1Team !== player2Team) {
          const player1Assignment = player1Team === 1 ? team1Array[player1Index] : team2Array[player1Index];
          const player2Assignment = player2Team === 1 ? team1Array[player2Index] : team2Array[player2Index];
          
          // Get lobby players for effectiveSR recalculation
          const lobbyPlayers = state.getLobbyPlayers();
          const lp1 = lobbyPlayers.find((p) => p.battletag === battletag1);
          const lp2 = lobbyPlayers.find((p) => p.battletag === battletag2);
          
          // Create new assignments: player1 takes player2's role on player2's team, and vice versa
          const newPlayer1Assignment: RoleAssignment = {
            player: player1Assignment.player,
            assignedRole: player2Assignment.assignedRole,
            effectiveSR: lp1 ? getEffectiveSR(lp1, player2Assignment.assignedRole, state.gameMode) : player1Assignment.effectiveSR,
          };
          const newPlayer2Assignment: RoleAssignment = {
            player: player2Assignment.player,
            assignedRole: player1Assignment.assignedRole,
            effectiveSR: lp2 ? getEffectiveSR(lp2, player1Assignment.assignedRole, state.gameMode) : player2Assignment.effectiveSR,
          };
          
          // Place each player on the other's team
          if (player1Team === 1) {
            team1Array[player1Index] = newPlayer2Assignment;
            team2Array[player2Index] = newPlayer1Assignment;
          } else {
            team2Array[player1Index] = newPlayer2Assignment;
            team1Array[player2Index] = newPlayer1Assignment;
          }
          
          // Update locked teams if either player was team-locked
          const newLockedTeam1 = new Set(state.lockedTeam1);
          const newLockedTeam2 = new Set(state.lockedTeam2);
          const newLockedRoles = new Map(state.lockedRoles);
          
          // Swap team locks
          const p1WasLocked1 = newLockedTeam1.has(battletag1);
          const p1WasLocked2 = newLockedTeam2.has(battletag1);
          const p2WasLocked1 = newLockedTeam1.has(battletag2);
          const p2WasLocked2 = newLockedTeam2.has(battletag2);
          
          newLockedTeam1.delete(battletag1);
          newLockedTeam2.delete(battletag1);
          newLockedTeam1.delete(battletag2);
          newLockedTeam2.delete(battletag2);
          
          if (p1WasLocked1 || p1WasLocked2) {
            // Player 1 was locked, lock them to their new team
            if (player2Team === 1) newLockedTeam1.add(battletag1);
            else newLockedTeam2.add(battletag1);
          }
          if (p2WasLocked1 || p2WasLocked2) {
            // Player 2 was locked, lock them to their new team
            if (player1Team === 1) newLockedTeam1.add(battletag2);
            else newLockedTeam2.add(battletag2);
          }
          
          // Update role locks to new roles
          if (newLockedRoles.has(battletag1)) {
            newLockedRoles.set(battletag1, player2Assignment.assignedRole);
          }
          if (newLockedRoles.has(battletag2)) {
            newLockedRoles.set(battletag2, player1Assignment.assignedRole);
          }
          
          // Recalculate team scores
          const score = calculateTeamScore(team1Array, team2Array, state.gameMode);
          
          set({
            lastResult: {
              team1: team1Array,
              team2: team2Array,
              warnings: state.lastResult.warnings,
              score,
            },
            lockedTeam1: newLockedTeam1,
            lockedTeam2: newLockedTeam2,
            lockedRoles: newLockedRoles,
          });
          return;
        }

        // Swap their roles and recalculate effectiveSR for the new role
        const teamArray = player1Team === 1 ? team1Array : team2Array;
        const role1 = teamArray[player1Index].assignedRole;
        const role2 = teamArray[player2Index].assignedRole;

        const lobbyPlayers = state.getLobbyPlayers();
        const lp1 = lobbyPlayers.find((p) => p.battletag === battletag1);
        const lp2 = lobbyPlayers.find((p) => p.battletag === battletag2);

        if (lp1 && lp2) {
          teamArray[player1Index] = {
            ...teamArray[player1Index],
            assignedRole: role2,
            effectiveSR: getEffectiveSR(lp1, role2, state.gameMode),
          };
          teamArray[player2Index] = {
            ...teamArray[player2Index],
            assignedRole: role1,
            effectiveSR: getEffectiveSR(lp2, role1, state.gameMode),
          };
        } else {
          teamArray[player1Index] = { ...teamArray[player1Index], assignedRole: role2 };
          teamArray[player2Index] = { ...teamArray[player2Index], assignedRole: role1 };
        }

        // Update locked roles if either player was role-locked
        const newLockedRoles = new Map(state.lockedRoles);
        if (newLockedRoles.has(battletag1)) {
          newLockedRoles.set(battletag1, role2);
        }
        if (newLockedRoles.has(battletag2)) {
          newLockedRoles.set(battletag2, role1);
        }

        // Recalculate team scores
        const finalTeam1 = player1Team === 1 ? teamArray : team1Array;
        const finalTeam2 = player1Team === 2 ? teamArray : team2Array;
        const score = calculateTeamScore(finalTeam1, finalTeam2, state.gameMode);

        set({
          lastResult: {
            team1: finalTeam1,
            team2: finalTeam2,
            warnings: state.lastResult.warnings,
            score,
          },
          lockedRoles: newLockedRoles,
        });
      },

      // Substitute a player on a team with someone from lobby
      substitutePlayer: (outBattletag: string, inBattletag: string, lockSubstitute: boolean) => {
        const state = get();
        if (!state.lastResult) return;

        const playerStore = usePlayerStore.getState();
        const inPlayer = playerStore.getPlayer(inBattletag);
        if (!inPlayer) return;

        // Find which team and role the outgoing player is in
        let teamNum: 1 | 2 | null = null;
        let role: Role | null = null;
        let effectiveSR = 0;

        for (const ra of state.lastResult.team1) {
          if (ra.player.battletag === outBattletag) {
            teamNum = 1;
            role = ra.assignedRole;
            break;
          }
        }
        if (!teamNum) {
          for (const ra of state.lastResult.team2) {
            if (ra.player.battletag === outBattletag) {
              teamNum = 2;
              role = ra.assignedRole;
              break;
            }
          }
        }

        if (!teamNum || !role) return;

        // Calculate effective SR for the incoming player in this role
        effectiveSR = getEffectiveSR(inPlayer as LobbyPlayer, role);

        // Create the new assignment for the incoming player
        const newAssignment: RoleAssignment = {
          player: inPlayer,
          assignedRole: role,
          effectiveSR,
        };

        // Replace in the appropriate team
        const newTeam1 = state.lastResult.team1.map((ra) =>
          ra.player.battletag === outBattletag ? newAssignment : ra
        );
        const newTeam2 = state.lastResult.team2.map((ra) =>
          ra.player.battletag === outBattletag ? newAssignment : ra
        );

        // Update locks
        const newLockedTeam1 = new Set(state.lockedTeam1);
        const newLockedTeam2 = new Set(state.lockedTeam2);
        const newLockedRoles = new Map(state.lockedRoles);
        const newLockedPools = new Map(state.lockedRolePools);

        // Remove locks from outgoing player
        newLockedTeam1.delete(outBattletag);
        newLockedTeam2.delete(outBattletag);
        newLockedRoles.delete(outBattletag);
        newLockedPools.delete(outBattletag);

        // Add locks for incoming player if requested
        if (lockSubstitute) {
          if (teamNum === 1) {
            newLockedTeam1.add(inBattletag);
          } else {
            newLockedTeam2.add(inBattletag);
          }
          newLockedPools.delete(inBattletag);
          newLockedRoles.set(inBattletag, role);
        }

        // Recalculate team scores
        const score = calculateTeamScore(newTeam1, newTeam2);

        set({
          lastResult: {
            team1: newTeam1,
            team2: newTeam2,
            warnings: state.lastResult.warnings,
            score,
          },
          lockedTeam1: newLockedTeam1,
          lockedTeam2: newLockedTeam2,
          lockedRoles: newLockedRoles,
          lockedRolePools: newLockedPools,
        });
      },

      // End game - track who played for sat-out logic
      endGame: () => {
        const state = get();
        if (state.lastResult) {
          const playedBattletags = new Set<string>([
            ...state.lastResult.team1.map((ra) => ra.player.battletag),
            ...state.lastResult.team2.map((ra) => ra.player.battletag),
          ]);
          
          // Track sat-out streaks and priority
          const newSatOutStreaks = new Map(state.satOutStreaks);
          const newMustPlayPriority = new Map(state.mustPlayPriority);
          
          // Players who played have their sat-out streak reset and priority cleared
          for (const bt of playedBattletags) {
            newSatOutStreaks.delete(bt);
            newMustPlayPriority.delete(bt);
          }
          
          // Players in lobby but not in last game get their streak incremented and priority set to 2
          const satOutPlayers: string[] = [];
          for (const bt of state.lobbyBattletags) {
            if (!state.afkPlayers.has(bt) && !playedBattletags.has(bt)) {
              satOutPlayers.push(bt);
              const currentStreak = newSatOutStreaks.get(bt) ?? 0;
              newSatOutStreaks.set(bt, currentStreak + 1);
              newMustPlayPriority.set(bt, 2);
            }
          }

          set({
            lastGamePlayers: playedBattletags,
            mustPlay: new Set(satOutPlayers),
            mustPlayPriority: newMustPlayPriority,
            satOutStreaks: newSatOutStreaks,
            lastResult: null,
          });
        }
      },

      // Loss streak management AND sat-out tracking
      recordMatchResult: (winningTeam: 1 | 2) => {
        const state = get();
        
        // Get battletags for each team — from lastResult or from draft locks
        let team1Bts: string[];
        let team2Bts: string[];
        if (state.lastResult) {
          team1Bts = state.lastResult.team1.map((ra) => ra.player.battletag);
          team2Bts = state.lastResult.team2.map((ra) => ra.player.battletag);
        } else if (state.lockedTeam1.size > 0 || state.lockedTeam2.size > 0) {
          team1Bts = [...state.lockedTeam1];
          team2Bts = [...state.lockedTeam2];
        } else {
          return;
        }

        const playedBattletags = new Set<string>([...team1Bts, ...team2Bts]);

        // Update loss streaks
        const newLossStreaks = new Map(state.playerLossStreaks);
        const winnerBts = winningTeam === 1 ? team1Bts : team2Bts;
        const loserBts = winningTeam === 1 ? team2Bts : team1Bts;

        // Track total wins/losses for current mode
        const currentMode = state.gameMode;
        const newModeWins = new Map(state.totalWins[currentMode]);
        const newModeLosses = new Map(state.totalLosses[currentMode]);

        // Reset winners' loss streaks and increment total wins for current mode
        for (const bt of winnerBts) {
          newLossStreaks.delete(bt);
          const currentWins = newModeWins.get(bt) || 0;
          newModeWins.set(bt, currentWins + 1);
        }

        // Note: mode-specific wins in playerStore stays immutable (CSV baseline)
        // Session wins are tracked in totalWins[mode] Map
        // Leaderboard shows: playerModeWins + totalWins[mode]

        // Increment losers' loss streaks and total losses for current mode
        for (const bt of loserBts) {
          const current = newLossStreaks.get(bt) || 0;
          newLossStreaks.set(bt, current + 1);
          const currentLosses = newModeLosses.get(bt) || 0;
          newModeLosses.set(bt, currentLosses + 1);
        }

        // Build updated mode wins/losses objects
        const newTotalWins = {
          ...state.totalWins,
          [currentMode]: newModeWins,
        };
        const newTotalLosses = {
          ...state.totalLosses,
          [currentMode]: newModeLosses,
        };

        // Track sat-out streaks, totals, and priority
        const newSatOutStreaks = new Map(state.satOutStreaks);
        const newTotalSatOut = new Map(state.totalSatOut);
        const newMustPlayPriority = new Map(state.mustPlayPriority);
        
        // Players who played have their sat-out streak reset and priority cleared
        for (const bt of playedBattletags) {
          newSatOutStreaks.delete(bt);
          newMustPlayPriority.delete(bt);
        }
        
        // Players in lobby but not in last game get their streak incremented, become must-play, and get priority 2
        const satOutPlayers: string[] = [];
        for (const bt of state.lobbyBattletags) {
          if (!state.afkPlayers.has(bt) && !playedBattletags.has(bt)) {
            satOutPlayers.push(bt);
            const currentStreak = newSatOutStreaks.get(bt) ?? 0;
            newSatOutStreaks.set(bt, currentStreak + 1);
            const currentTotal = newTotalSatOut.get(bt) || 0;
            newTotalSatOut.set(bt, currentTotal + 1);
            newMustPlayPriority.set(bt, 2);
          }
        }

        set({ 
          playerLossStreaks: newLossStreaks,
          satOutStreaks: newSatOutStreaks,
          totalWins: newTotalWins,
          totalLosses: newTotalLosses,
          totalSatOut: newTotalSatOut,
          mustPlay: new Set(satOutPlayers),
          mustPlayPriority: newMustPlayPriority,
          lastGamePlayers: playedBattletags,
          lastResult: null, // Clear result so UI shows lobby
          lastBalancedAt: null,
          lockedTeam1: new Set(), // Clear all locks after match
          lockedTeam2: new Set(),
          lockedRoles: new Map(),
  lockedRolePools: new Map(),
        });
      },

      clearLossStreaks: () => {
        set({ playerLossStreaks: new Map() });
      },

      clearSessionStats: () => {
        set({
          totalWins: createEmptyModeWins(),
          totalLosses: createEmptyModeWins(),
          totalSatOut: new Map(),
          playerLossStreaks: new Map(),
          satOutStreaks: new Map(),
          adaptiveWeights: new Map(),
        });
      },

      clearSessionWins: () => {
        set({ totalWins: createEmptyModeWins() });
      },

      clearModeWins: (mode: GameMode) => {
        set((state) => ({
          totalWins: {
            ...state.totalWins,
            [mode]: new Map(),
          },
        }));
      },

      // Adaptive weight management
      clearAdaptiveWeights: () => {
        set({ adaptiveWeights: new Map() });
      },

      setPendingMatchResult: (winningTeam: 1 | 2) => {
        set({ pendingMatchResult: { winningTeam } });
      },

      confirmMatchScore: (winnerScore: number, loserScore: number, team1Cash?: number, team2Cash?: number, winnerAdj?: number, loserAdj?: number) => {
        const state = get();
        if (!state.pendingMatchResult) {
          set({ pendingMatchResult: null });
          return;
        }

        // Get battletags for each team — from lastResult or from draft locks
        let team1Bts: string[];
        let team2Bts: string[];
        if (state.lastResult) {
          team1Bts = state.lastResult.team1.map((ra) => ra.player.battletag);
          team2Bts = state.lastResult.team2.map((ra) => ra.player.battletag);
        } else if (state.lockedTeam1.size > 0 || state.lockedTeam2.size > 0) {
          team1Bts = [...state.lockedTeam1];
          team2Bts = [...state.lockedTeam2];
        } else {
          set({ pendingMatchResult: null });
          return;
        }

        const { winningTeam } = state.pendingMatchResult;
        const losingTeam = winningTeam === 1 ? 2 : 1;

        // Store cash scores if provided
        const lastMatchCashScores = (team1Cash !== undefined && team2Cash !== undefined)
          ? { team1: team1Cash, team2: team2Cash }
          : null;

        // Calculate roll factor: how dominant was the win?
        const scoreDiff = winnerScore - loserScore;
        const maxPossibleDiff = winnerScore;
        const rollFactor = maxPossibleDiff > 0 ? scoreDiff / maxPossibleDiff : 0;

        const autoAdjustment = Math.round(50 * rollFactor);
        const winnerAdjustment = winnerAdj ?? autoAdjustment;
        const loserAdjustment = loserAdj ?? autoAdjustment;

        const winnerBts = winningTeam === 1 ? team1Bts : team2Bts;
        const loserBts = losingTeam === 1 ? team1Bts : team2Bts;

        // First, decay existing adaptive weights by 50%
        const newAdaptiveWeights = new Map<string, number>();
        for (const [bt, weight] of state.adaptiveWeights) {
          const decayed = Math.round(weight / 2);
          if (Math.abs(decayed) >= 5) {
            newAdaptiveWeights.set(bt, decayed);
          }
        }

        // Apply new adjustment to winners (increase SR = harder matchmaking)
        for (const bt of winnerBts) {
          const current = newAdaptiveWeights.get(bt) ?? 0;
          const newWeight = Math.max(-200, Math.min(200, current + winnerAdjustment));
          newAdaptiveWeights.set(bt, newWeight);
        }

        // Apply new adjustment to losers (decrease SR = easier matchmaking)
        for (const bt of loserBts) {
          const current = newAdaptiveWeights.get(bt) ?? 0;
          const newWeight = Math.max(-200, Math.min(200, current - loserAdjustment));
          newAdaptiveWeights.set(bt, newWeight);
        }

        // Now call the original recordMatchResult logic
        set({ 
          adaptiveWeights: newAdaptiveWeights,
          pendingMatchResult: null,
          lastMatchCashScores,
        });

        // Trigger the rest of matchResult handling
        get().recordMatchResult(winningTeam);
      },

      cancelPendingMatch: () => {
        set({ pendingMatchResult: null });
      },

      getAdaptiveWeight: (battletag: string) => {
        return get().adaptiveWeights.get(battletag) ?? 0;
      },

      autoBalanceAfterMatch: () => {
        const state = get();
        const lobbyPlayers = state.getLobbyPlayers();
        const modeConfig = getModeConfig(state.gameMode);
        const requiredPlayers = modeConfig.teamSize * 2;
        
        if (lobbyPlayers.length >= requiredPlayers) {
          const newResult = balanceTeams(lobbyPlayers, state.softConstraints, state.gameMode);
          set({ lastResult: newResult, lastBalancedAt: Date.now() });
        }
      },

      balanceDraftedPlayers: () => {
        const state = get();
        const modeConfig = getModeConfig(state.gameMode);
        const requiredPlayers = modeConfig.teamSize * 2;
        const draftedBattletags = new Set([...state.lockedTeam1, ...state.lockedTeam2]);

        if (draftedBattletags.size < requiredPlayers) {
          return { error: `Need ${requiredPlayers} drafted players, have ${draftedBattletags.size}` };
        }

        // Get lobby players for only the drafted subset, with locks cleared so balancer can freely assign
        const lobbyPlayers = state.getLobbyPlayers()
          .filter((p) => draftedBattletags.has(p.battletag))
          .map((p) => ({ ...p, lockedToTeam: null as (1 | 2 | null) }));

        const newResult = balanceTeams(lobbyPlayers, state.softConstraints, state.gameMode);

        // Re-assign drafted players to their balanced teams, staying in draft mode
        const newLockedTeam1 = new Set<string>();
        const newLockedTeam2 = new Set<string>();
        const newLockedRoles = new Map<string, Role>();

        for (const assignment of newResult.team1) {
          newLockedTeam1.add(assignment.player.battletag);
          newLockedRoles.set(assignment.player.battletag, assignment.assignedRole);
        }
        for (const assignment of newResult.team2) {
          newLockedTeam2.add(assignment.player.battletag);
          newLockedRoles.set(assignment.player.battletag, assignment.assignedRole);
        }

        set({
          lockedTeam1: newLockedTeam1,
          lockedTeam2: newLockedTeam2,
          lockedRoles: newLockedRoles,
          lockedRolePools: new Map(),
        });

        return {};
      },

      fillRemaining: () => {
        const state = get();
        const lobbyPlayers = state.getLobbyPlayers();
        const modeConfig = getModeConfig(state.gameMode);
        const requiredPlayers = modeConfig.teamSize * 2;

        // Count non-AFK available players
        const availablePlayers = lobbyPlayers.filter((p) => !p.isAfk);
        if (availablePlayers.length < requiredPlayers) {
          return { error: `Need ${requiredPlayers} players but only ${availablePlayers.length} available (${lobbyPlayers.length - availablePlayers.length} AFK)` };
        }

        // Run balancer — assigned players already have lockedToTeam/lockedToRole set,
        // so the balancer respects them natively
        const result = balanceTeams(lobbyPlayers, state.softConstraints, state.gameMode);

        if (result.team1.length === 0 || result.team2.length === 0) {
          return { error: "Could not form valid teams. Check role composition — assigned players may conflict with available roles." };
        }

        // Store result and switch to balance view
        get().setLastResult(result);
        set({ draftMode: false });
        return {};
      },

      // Reset session
      resetSession: () => {
        set({ ...initialState });
      },

      // Game mode management
      setGameMode: (mode: GameMode) => {
        // Switching modes preserves session stats (mode-specific wins/losses are separate)
        // but resets balancing state (result, locks, etc.)
        set((state) => ({
          gameMode: mode,
          // Reset balancing state
          lastResult: null,
          previousResult: null,
          lastGamePlayers: new Set<string>(),
          playerLossStreaks: new Map<string, number>(),
          satOutStreaks: new Map<string, number>(),
          // Preserve mode-specific wins/losses
          totalWins: state.totalWins,
          totalLosses: state.totalLosses,
          totalSatOut: new Map<string, number>(),
          adaptiveWeights: new Map<string, number>(),
          pendingMatchResult: null,
          lastMatchCashScores: null,
          // Preserve lobby and constraints, but clear team/role locks
          // (slot counts differ between modes so stale locks would be invalid)
          lobbyBattletags: state.lobbyBattletags,
          mustPlay: state.mustPlay,
          mustPlayPriority: state.mustPlayPriority,
          lockedTeam1: new Set<string>(),
          lockedTeam2: new Set<string>(),
          lockedRoles: new Map<string, Role>(),
          lockedRolePools: new Map<string, Role[]>(),
          tempWeightOverrides: state.tempWeightOverrides,
          afkPlayers: state.afkPlayers,
          softConstraints: state.softConstraints,
        }));
      },

      // Toggle weight modifier visibility
      toggleShowWeightModifiers: () => {
        set((state) => ({ showWeightModifiers: !state.showWeightModifiers }));
      },

      // Cycle font scale for accessibility
      cycleFontScale: () => {
        set((state) => {
          const order = ["normal", "large", "x-large"] as const;
          const idx = order.indexOf(state.fontScale);
          return { fontScale: order[(idx + 1) % order.length] };
        });
      },

      setFontScale: (fontScale: "normal" | "large" | "x-large") => {
        set({ fontScale });
      },

      setLayoutMode: (mode: LayoutMode) => {
        set({ layoutMode: mode });
      },

      toggleColorMode: () => {
        set((state) => ({
          colorMode: state.colorMode === "dark" ? "light" : "dark",
        }));
      },

      setColorMode: (mode: ColorMode) => {
        set({ colorMode: mode });
      },

      setReducedMotion: (reducedMotion: boolean) => {
        set({ reducedMotion });
      },

      setCursorSize: (cursorSize: CursorSize) => {
        set({ cursorSize });
      },

      setSecretTheme: (secretTheme: SecretTheme) => {
        set({ secretTheme });
      },

      // Update all references when a player is renamed
      renamePlayerInSession: (oldBattletag: string, newBattletag: string) => {
        set((state) => {
          // Helper to rename in a Set
          const renameInSet = (s: Set<string>): Set<string> => {
            if (!s.has(oldBattletag)) return s;
            const newSet = new Set(s);
            newSet.delete(oldBattletag);
            newSet.add(newBattletag);
            return newSet;
          };

          // Helper to rename key in a Map
          const renameInMap = <T>(m: Map<string, T>): Map<string, T> => {
            if (!m.has(oldBattletag)) return m;
            const newMap = new Map(m);
            const value = newMap.get(oldBattletag)!;
            newMap.delete(oldBattletag);
            newMap.set(newBattletag, value);
            return newMap;
          };

          // Helper to rename in mode-keyed wins/losses structure
          const renameInModeWins = (record: Record<GameMode, Map<string, number>>): Record<GameMode, Map<string, number>> => ({
            stadium_5v5: renameInMap(record.stadium_5v5),
            regular_5v5: renameInMap(record.regular_5v5),
            regular_6v6: renameInMap(record.regular_6v6),
          });

          // Update lobbyBattletags array
          const newLobbyBattletags = state.lobbyBattletags.map((bt) =>
            bt === oldBattletag ? newBattletag : bt
          );

          // Update soft constraints
          const newSoftConstraints = state.softConstraints.map((constraint) => ({
            players: [
              constraint.players[0] === oldBattletag ? newBattletag : constraint.players[0],
              constraint.players[1] === oldBattletag ? newBattletag : constraint.players[1],
            ] as [string, string],
            type: constraint.type,
          }));

          return {
            lobbyBattletags: newLobbyBattletags,
            mustPlay: renameInSet(state.mustPlay),
            mustPlayPriority: renameInMap(state.mustPlayPriority),
            lockedTeam1: renameInSet(state.lockedTeam1),
            lockedTeam2: renameInSet(state.lockedTeam2),
            lockedRoles: renameInMap(state.lockedRoles),
            lockedRolePools: renameInMap(state.lockedRolePools),
            afkPlayers: renameInSet(state.afkPlayers),
            tempWeightOverrides: renameInMap(state.tempWeightOverrides),
            softConstraints: newSoftConstraints,
            lastGamePlayers: renameInSet(state.lastGamePlayers),
            playerLossStreaks: renameInMap(state.playerLossStreaks),
            satOutStreaks: renameInMap(state.satOutStreaks),
            totalWins: renameInModeWins(state.totalWins),
            totalLosses: renameInModeWins(state.totalLosses),
            totalSatOut: renameInMap(state.totalSatOut),
            adaptiveWeights: renameInMap(state.adaptiveWeights),
          };
        });
      },

      // Get lobby players with session state applied
      getLobbyPlayers: (): LobbyPlayer[] => {
        const state = get();
        const playerStore = usePlayerStore.getState();
        
        return state.lobbyBattletags
          .map((battletag): LobbyPlayer | null => {
            const player = playerStore.getPlayer(battletag);
            if (!player) return null;

            const lockedToTeam = state.lockedTeam1.has(battletag)
              ? 1
              : state.lockedTeam2.has(battletag)
              ? 2
              : null;

            return {
              ...player,
              mustPlay: state.mustPlay.has(battletag),
              mustPlayPriority: state.mustPlayPriority.get(battletag) ?? 0,
              consecutiveSatOut: state.satOutStreaks.get(battletag) ?? 0,
              lockedToTeam,
              lockedToRole: state.lockedRoles.get(battletag) ?? null,
              lockedToRoles: state.lockedRolePools.get(battletag),
              tempWeightOverride: state.tempWeightOverrides.get(battletag) ?? null,
              adaptiveWeight: state.adaptiveWeights.get(battletag) ?? 0,
              isAfk: state.afkPlayers.has(battletag),
              consecutiveLosses: state.playerLossStreaks.get(battletag) ?? 0,
            };
          })
          .filter((p): p is LobbyPlayer => p !== null);
      },
    }),
    {
      name: "pugs-balancer-session",
      storage: sessionStorage,
    }
  )
);
