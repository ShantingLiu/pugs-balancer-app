import { parseBattletag } from "@utils/heroUtils";
import { extractLatestMatchLog, type ParsedMatchLog } from "@utils/matchLogParser";

export interface LogMatchAssessment {
  orientation: "normal" | "flipped";
  matchedCount: number;
  totalAppPlayers: number;
  mappedWinningTeam: 1 | 2 | null;
  isConfidentMatch: boolean;
}

/** Check whether the latest match in a Workshop log has finished (`match_end` / `round_end`). */
export function isFinishedWorkshopLog(rawLog: string): boolean {
  const latest = extractLatestMatchLog(rawLog);
  if (!latest.trim()) return false;
  return /(?:^|\n)(?:\[[^\]]+\]\s*,?\s*)?(?:match_end|round_end),/i.test(latest);
}

function extractShortNamesByTeam(
  parsed: ParsedMatchLog
): { team1: Set<string>; team2: Set<string> } {
  const team1 = new Set<string>();
  const team2 = new Set<string>();

  const addForTeam = (team: string | undefined, player: string | undefined) => {
    if (!team || !player || player === "Unknown" || player.startsWith("Entity ")) {
      return;
    }
    const clean = parseBattletag(player).name.toLowerCase();
    if (!clean) return;
    if (team === parsed.team1Name) team1.add(clean);
    else if (team === parsed.team2Name) team2.add(clean);
  };

  for (const stat of parsed.playerStats) {
    addForTeam(stat.team, stat.player);
  }
  for (const event of parsed.timeline) {
    addForTeam(event.team, event.player);
    addForTeam(event.victimTeam, event.victim);
  }

  return { team1, team2 };
}

function countOverlap(a: Set<string>, b: Set<string>): number {
  let count = 0;
  for (const item of a) {
    if (b.has(item)) count++;
  }
  return count;
}

/**
 * Cross-match players in a parsed Workshop log against the app's Team 1 and Team 2
 * rosters (stripping `#1234` discriminators and detecting flipped lobby slots).
 */
export function matchLogToActiveTeams(
  parsed: ParsedMatchLog,
  team1Battletags: string[],
  team2Battletags: string[]
): LogMatchAssessment {
  const appTeam1 = new Set(
    team1Battletags.map((bt) => parseBattletag(bt).name.toLowerCase()).filter(Boolean)
  );
  const appTeam2 = new Set(
    team2Battletags.map((bt) => parseBattletag(bt).name.toLowerCase()).filter(Boolean)
  );

  const totalAppPlayers = appTeam1.size + appTeam2.size;
  if (totalAppPlayers === 0) {
    return {
      orientation: "normal",
      matchedCount: 0,
      totalAppPlayers: 0,
      mappedWinningTeam: null,
      isConfidentMatch: false,
    };
  }

  const logTeams = extractShortNamesByTeam(parsed);
  const normalScore =
    countOverlap(logTeams.team1, appTeam1) + countOverlap(logTeams.team2, appTeam2);
  const flippedScore =
    countOverlap(logTeams.team1, appTeam2) + countOverlap(logTeams.team2, appTeam1);

  const orientation: "normal" | "flipped" =
    flippedScore > normalScore ? "flipped" : "normal";
  const matchedCount = Math.max(normalScore, flippedScore);

  let mappedWinningTeam: 1 | 2 | null = null;
  if (parsed.winner === parsed.team1Name) {
    mappedWinningTeam = orientation === "normal" ? 1 : 2;
  } else if (parsed.winner === parsed.team2Name) {
    mappedWinningTeam = orientation === "normal" ? 2 : 1;
  }

  const minRequired = Math.min(totalAppPlayers, Math.max(4, Math.ceil(totalAppPlayers * 0.5)));
  const isConfidentMatch =
    totalAppPlayers >= 2 &&
    matchedCount >= minRequired &&
    mappedWinningTeam !== null;

  return {
    orientation,
    matchedCount,
    totalAppPlayers,
    mappedWinningTeam,
    isConfidentMatch,
  };
}
