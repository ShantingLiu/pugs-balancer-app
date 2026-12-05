import { useCallback, useEffect, useRef } from "react";
import { isTauri } from "@tauri-apps/api/core";
import { toast } from "sonner";
import { scanLatestWorkshopLog } from "@services/workshopLogs";
import { parseMatchLog } from "@utils/matchLogParser";
import {
  isFinishedWorkshopLog,
  matchLogToActiveTeams,
} from "@utils/workshopMatcher";
import { useMatchLogStore, type DetectedMatchBanner } from "@store/matchLogStore";
import { useSessionStore } from "@store/sessionStore";

const POLL_INTERVAL_MS = 4000;

/**
 * Shared standalone scan function so UI controls ("Check Now") and the background
 * watcher hook share the exact same detection + auto-record logic.
 */
export async function checkWorkshopLogsOnce(appLaunchedAt: number): Promise<{
  status: "loaded" | "no-file" | "in-progress" | "already-processed" | "error";
  filename?: string;
}> {
  if (useSessionStore.getState().gameMode === "stadium_5v5") {
    return { status: "no-file" };
  }

  const logStore = useMatchLogStore.getState();
  const customDir = logStore.customWorkshopDir || null;

  try {
    const latest = await scanLatestWorkshopLog(customDir);
    logStore.setLastCheckedAt(Date.now());

    if (!latest) {
      return { status: "no-file" };
    }

    const signature = `${latest.filename}:${latest.modifiedMs}`;
    if (logStore.hasProcessedSignature(signature)) {
      return { status: "already-processed", filename: latest.filename };
    }

    // Wait until Overwatch writes match_end/round_end before consuming the file
    if (!isFinishedWorkshopLog(latest.content)) {
      return { status: "in-progress", filename: latest.filename };
    }

    const parsed = parseMatchLog(latest.content);
    if (parsed.timeline.length === 0 && parsed.playerStats.length === 0) {
      logStore.markSignatureProcessed(signature);
      return { status: "no-file" };
    }

    const session = useSessionStore.getState();
    let team1Bts: string[] = [];
    let team2Bts: string[] = [];
    if (session.lastResult) {
      team1Bts = session.lastResult.team1.map((a) => a.player.battletag);
      team2Bts = session.lastResult.team2.map((a) => a.player.battletag);
    } else if (session.lockedTeam1.size > 0 || session.lockedTeam2.size > 0) {
      team1Bts = [...session.lockedTeam1];
      team2Bts = [...session.lockedTeam2];
    }

    const isWorkshopMode = session.gameMode !== "stadium_5v5";
    const normalizedFormat = parsed.format?.toLowerCase() ?? "";
    const formatMatchesMode =
      !normalizedFormat ||
      (session.gameMode === "regular_5v5" && normalizedFormat.includes("5v5")) ||
      (session.gameMode === "regular_6v6" && normalizedFormat.includes("6v6"));
    const hasActiveTeams = team1Bts.length > 0 && team2Bts.length > 0;
    const isFreshSinceLaunch = latest.modifiedMs >= appLaunchedAt - 5000;
    const isFreshSinceBalance =
      session.lastBalancedAt === null || latest.modifiedMs >= session.lastBalancedAt - 2000;

    let banner: DetectedMatchBanner | null = null;

    if (
      isWorkshopMode &&
      formatMatchesMode &&
      hasActiveTeams &&
      isFreshSinceLaunch &&
      isFreshSinceBalance
    ) {
      const assessment = matchLogToActiveTeams(parsed, team1Bts, team2Bts);
      const winnerLabel =
        assessment.mappedWinningTeam === 1
          ? "Team 1"
          : assessment.mappedWinningTeam === 2
          ? "Team 2"
          : parsed.winner ?? "Unknown";

      if (
        logStore.autoRecordWins &&
        assessment.isConfidentMatch &&
        assessment.mappedWinningTeam
      ) {
        session.recordMatchResult(assessment.mappedWinningTeam);
        banner = {
          filename: latest.filename,
          map: parsed.map,
          mode: parsed.mode,
          mappedWinningTeam: assessment.mappedWinningTeam,
          winnerLabel,
          matchedCount: assessment.matchedCount,
          totalAppPlayers: assessment.totalAppPlayers,
          orientation: assessment.orientation,
          recorded: true,
        };
        toast.success(
          `${parsed.map} finished — ${winnerLabel} win recorded & Timeline loaded`
        );
      } else if (assessment.mappedWinningTeam) {
        banner = {
          filename: latest.filename,
          map: parsed.map,
          mode: parsed.mode,
          mappedWinningTeam: assessment.mappedWinningTeam,
          winnerLabel,
          matchedCount: assessment.matchedCount,
          totalAppPlayers: assessment.totalAppPlayers,
          orientation: assessment.orientation,
          recorded: false,
        };
        toast.info(
          `Loaded ${parsed.map} log (${winnerLabel} won) in Timeline tab`
        );
      }
    } else if (isFreshSinceLaunch) {
      toast.info(`Loaded new match log (${parsed.map}) in Timeline tab`);
    }

    logStore.applyDetectedLog({
      signature,
      rawLog: latest.content,
      parsed,
      filename: latest.filename,
      banner,
    });

    return { status: "loaded", filename: latest.filename };
  } catch {
    return { status: "error" };
  }
}

/** Watches Documents/Overwatch/Workshop in Tauri for finished match logs (Regular 5v5 / 6v6 only). */
export function useWorkshopWatcher(): { checkNow: () => Promise<void> } {
  const gameMode = useSessionStore((s) => s.gameMode);
  const appLaunchedAtRef = useRef(0);
  if (appLaunchedAtRef.current === 0) {
    appLaunchedAtRef.current = Date.now();
  }
  const scanningRef = useRef(false);

  const checkNow = useCallback(async () => {
    if (!isTauri() || scanningRef.current) return;
    scanningRef.current = true;
    try {
      await checkWorkshopLogsOnce(appLaunchedAtRef.current);
    } finally {
      scanningRef.current = false;
    }
  }, []);

  useEffect(() => {
    if (!isTauri() || gameMode === "stadium_5v5") return;

    void checkNow();
    const interval = window.setInterval(() => {
      void checkNow();
    }, POLL_INTERVAL_MS);

    const onFocus = () => {
      void checkNow();
    };
    window.addEventListener("focus", onFocus);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [gameMode, checkNow]);

  return { checkNow };
}
