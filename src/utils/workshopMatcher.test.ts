import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  isFinishedWorkshopLog,
  matchLogToActiveTeams,
} from "@utils/workshopMatcher";
import { parseMatchLog } from "@utils/matchLogParser";
import { checkWorkshopLogsOnce } from "@hooks/useWorkshopWatcher";
import { useMatchLogStore } from "@store/matchLogStore";
import { useSessionStore } from "@store/sessionStore";
import { usePlayerStore } from "@store/playerStore";
import type { Player, TeamAssignment } from "@engine/types";

const mockScanLatestWorkshopLog = vi.fn();
vi.mock("@services/workshopLogs", () => ({
  scanLatestWorkshopLog: (...args: unknown[]) =>
    mockScanLatestWorkshopLog(...args),
  openWorkshopFolder: vi.fn(),
}));

function makePlayer(battletag: string): Player {
  return {
    battletag,
    tankRank: "Pro 3",
    dpsRank: "Pro 3",
    supportRank: "Pro 3",
    tankCompRank: null,
    dpsCompRank: null,
    supportCompRank: null,
    rolesWilling: ["Tank", "DPS", "Support"],
    rolePreference: ["Tank", "DPS", "Support"],
    heroPool: ["Reinhardt", "Tracer", "Ana"],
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
  };
}

const FINISHED_LOG = `[00:00:00] ,match_start,0,Colosseo,Push,Team 1,Team 2
[00:00:00] ,pug_config,5v5
[00:04:32] ,round_end,204.07,1,Team 2,0,0,0,0,0,395.96
[00:04:32] ,player_stat,204.07,1,Team 1,Alpha,Reinhardt,5,2,5,2000,0,1800,0,0,0,1000,1500,0,0,1,1,0,0,0,0,0,0,0,0,0,0,0,0,10,5,5,0,0,0.50,204.07
[00:04:32] ,player_stat,204.07,1,Team 1,Bravo,Tracer,4,3,5,1900,0,1700,0,0,0,800,0,0,0,1,1,0,0,0,0,0,0,0,0,0,0,0,0,10,5,5,0,0,0.50,204.07
[00:04:32] ,player_stat,204.07,1,Team 2,Charlie,Cassidy,15,10,1,4000,500,3500,0,0,0,500,0,0,0,1,1,0,0,0,0,0,0,0,0,0,0,0,0,10,5,5,0,0,0.50,204.07
[00:04:32] ,player_stat,204.07,1,Team 2,Delta,Kiriko,12,6,1,3000,500,2500,1500,0,0,400,0,5,2,1,1,0,0,0,0,0,0,0,0,0,0,0,0,10,5,5,0,0,0.50,204.07
[00:04:32] ,match_end,204.07,1,0,0`;

describe("workshopMatcher & automatic watcher", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useMatchLogStore.setState(useMatchLogStore.getInitialState());
    useSessionStore.setState(useSessionStore.getInitialState());
    usePlayerStore.setState(usePlayerStore.getInitialState());
  });

  it("detects completed vs in-progress Workshop logs, including appended matches", () => {
    expect(isFinishedWorkshopLog("[00:00:00] ,match_start,0,Colosseo,Push")).toBe(false);
    expect(isFinishedWorkshopLog(FINISHED_LOG)).toBe(true);

    const unfinishedSecondMatch = `${FINISHED_LOG}\n[00:10:00] ,match_start,0,King's Row,Hybrid,Team 1,Team 2\n[00:10:01] ,pug_config,6v6,open`;
    expect(isFinishedWorkshopLog(unfinishedSecondMatch)).toBe(false);
  });

  it("matches regular_6v6 even when pug_config includes role lock / open queue variant tags", async () => {
    const t1 = [makePlayer("Alpha#1111"), makePlayer("Bravo#2222")];
    const t2 = [makePlayer("Charlie#3333"), makePlayer("Delta#4444")];
    const lastResult: TeamAssignment = {
      team1: [
        { player: t1[0], assignedRole: "Tank", effectiveSR: 3200 },
        { player: t1[1], assignedRole: "DPS", effectiveSR: 3200 },
      ],
      team2: [
        { player: t2[0], assignedRole: "DPS", effectiveSR: 3200 },
        { player: t2[1], assignedRole: "Support", effectiveSR: 3200 },
      ],
      score: {
        team1SR: 3200,
        team2SR: 3200,
        srDifference: 0,
        archetypeParityMet: true,
      },
      warnings: [],
    };

    const now = Date.now();
    useSessionStore.setState({
      gameMode: "regular_6v6",
      lobbyBattletags: [...t1, ...t2].map((p) => p.battletag),
      lastResult,
      lastBalancedAt: now - 1000,
    });

    const openQueue6v6Log = FINISHED_LOG.replace(
      "[00:00:00] ,pug_config,5v5",
      "[00:00:00] ,pug_config,6v6,open"
    );

    mockScanLatestWorkshopLog.mockResolvedValue({
      path: "C:\\Users\\Test\\Documents\\Overwatch\\Workshop\\Log-6v6.txt",
      filename: "Log-6v6.txt",
      modifiedMs: now + 5000,
      content: openQueue6v6Log,
    });

    const result = await checkWorkshopLogsOnce(now);
    expect(result.status).toBe("loaded");
    expect(useMatchLogStore.getState().lastAutoDetection?.recorded).toBe(true);
    expect(useSessionStore.getState().totalWins.regular_6v6.get("Charlie#3333")).toBe(1);
  });

  it("maps flipped Overwatch lobby teams back to the app Team 1 / Team 2", () => {
    const parsed = parseMatchLog(FINISHED_LOG);

    // In the app, Charlie & Delta were balanced onto Team 1, and Alpha & Bravo onto Team 2
    // In Overwatch, they joined flipped slots so Log Team 2 (Charlie, Delta) won
    const assessment = matchLogToActiveTeams(
      parsed,
      ["Charlie#1111", "Delta#2222"],
      ["Alpha#3333", "Bravo#4444"]
    );

    expect(assessment.orientation).toBe("flipped");
    expect(assessment.matchedCount).toBe(4);
    expect(assessment.mappedWinningTeam).toBe(1);
    expect(assessment.isConfidentMatch).toBe(true);
  });

  it("rejects low-confidence bot warmups against a full lobby", () => {
    const parsed = parseMatchLog(FINISHED_LOG);
    const assessment = matchLogToActiveTeams(
      parsed,
      ["Alpha#1", "UserA#2", "UserB#3", "UserC#4", "UserD#5"],
      ["UserE#6", "UserF#7", "UserG#8", "UserH#9", "UserI#10"]
    );

    expect(assessment.matchedCount).toBe(1);
    expect(assessment.isConfidentMatch).toBe(false);
  });

  it("auto-loads Timeline, records win once, and ignores duplicate scans", async () => {
    const t1 = [makePlayer("Alpha#1111"), makePlayer("Bravo#2222")];
    const t2 = [makePlayer("Charlie#3333"), makePlayer("Delta#4444")];
    const lastResult: TeamAssignment = {
      team1: [
        { player: t1[0], assignedRole: "Tank", effectiveSR: 3200 },
        { player: t1[1], assignedRole: "DPS", effectiveSR: 3200 },
      ],
      team2: [
        { player: t2[0], assignedRole: "DPS", effectiveSR: 3200 },
        { player: t2[1], assignedRole: "Support", effectiveSR: 3200 },
      ],
      score: {
        team1SR: 3200,
        team2SR: 3200,
        srDifference: 0,
        archetypeParityMet: true,
      },
      warnings: [],
    };

    const now = Date.now();
    useSessionStore.setState({
      gameMode: "regular_5v5",
      lobbyBattletags: [...t1, ...t2].map((p) => p.battletag),
      lastResult,
      lastBalancedAt: now - 1000,
    });

    mockScanLatestWorkshopLog.mockResolvedValue({
      path: "C:\\Users\\Test\\Documents\\Overwatch\\Workshop\\Log-1.txt",
      filename: "Log-1.txt",
      modifiedMs: now + 5000,
      content: FINISHED_LOG,
    });

    const first = await checkWorkshopLogsOnce(now);
    expect(first.status).toBe("loaded");
    expect(useMatchLogStore.getState().parsed?.map).toBe("Colosseo");
    expect(useMatchLogStore.getState().lastAutoDetection?.recorded).toBe(true);
    expect(useSessionStore.getState().totalWins.regular_5v5.get("Charlie#3333")).toBe(1);
    expect(useSessionStore.getState().totalWins.regular_5v5.get("Delta#4444")).toBe(1);
    expect(useSessionStore.getState().lastResult).toBeNull();

    // Second check with same file should not double-record
    const second = await checkWorkshopLogsOnce(now);
    expect(second.status).toBe("already-processed");
    expect(useSessionStore.getState().totalWins.regular_5v5.get("Charlie#3333")).toBe(1);
  });

  it("skips Workshop log scanning and never auto-records wins when active gameMode is stadium_5v5", async () => {
    const t1 = [makePlayer("Alpha#1111"), makePlayer("Bravo#2222")];
    const t2 = [makePlayer("Charlie#3333"), makePlayer("Delta#4444")];
    const lastResult: TeamAssignment = {
      team1: [
        { player: t1[0], assignedRole: "Tank", effectiveSR: 3200 },
        { player: t1[1], assignedRole: "DPS", effectiveSR: 3200 },
      ],
      team2: [
        { player: t2[0], assignedRole: "DPS", effectiveSR: 3200 },
        { player: t2[1], assignedRole: "Support", effectiveSR: 3200 },
      ],
      score: {
        team1SR: 3200,
        team2SR: 3200,
        srDifference: 0,
        archetypeParityMet: true,
      },
      warnings: [],
    };

    const now = Date.now();
    useSessionStore.setState({
      gameMode: "stadium_5v5",
      lobbyBattletags: [...t1, ...t2].map((p) => p.battletag),
      lastResult,
      lastBalancedAt: now - 1000,
    });

    mockScanLatestWorkshopLog.mockResolvedValue({
      path: "C:\\Users\\Test\\Documents\\Overwatch\\Workshop\\Log-2.txt",
      filename: "Log-2.txt",
      modifiedMs: now + 5000,
      content: FINISHED_LOG,
    });

    const result = await checkWorkshopLogsOnce(now);
    expect(result.status).toBe("no-file");
    expect(mockScanLatestWorkshopLog).not.toHaveBeenCalled();
    expect(useSessionStore.getState().totalWins.stadium_5v5.size).toBe(0);
    expect(useSessionStore.getState().lastResult).not.toBeNull();
    expect(useMatchLogStore.getState().parsed).toBeNull();
    expect(useMatchLogStore.getState().lastAutoDetection).toBeNull();
  });
});
