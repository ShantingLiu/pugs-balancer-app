import { create } from "zustand";
import { persist } from "zustand/middleware";
import { parseMatchLog, type ParsedMatchLog } from "@utils/matchLogParser";

export interface DetectedMatchBanner {
  filename: string;
  map: string;
  mode: string;
  mappedWinningTeam: 1 | 2 | null;
  winnerLabel: string;
  matchedCount: number;
  totalAppPlayers: number;
  orientation: "normal" | "flipped";
  recorded: boolean;
}

interface MatchLogState {
  rawInput: string;
  parsed: ParsedMatchLog | null;
  sourceName: string | null;
  autoRecordWins: boolean;
  customWorkshopDir: string;
  processedSignatures: string[];
  lastAutoDetection: DetectedMatchBanner | null;
  lastCheckedAt: number | null;
}

interface MatchLogActions {
  loadSampleLog: (text: string, sourceName?: string) => boolean;
  applyDetectedLog: (args: {
    signature: string;
    rawLog: string;
    parsed: ParsedMatchLog;
    filename: string;
    banner: DetectedMatchBanner | null;
  }) => void;
  markSignatureProcessed: (signature: string) => void;
  hasProcessedSignature: (signature: string) => boolean;
  clearLog: () => void;
  dismissAutoDetection: () => void;
  setAutoRecordWins: (enabled: boolean) => void;
  setCustomWorkshopDir: (dir: string) => void;
  setLastCheckedAt: (ts: number) => void;
}

export type MatchLogStore = MatchLogState & MatchLogActions;

const MAX_SIGNATURES = 50;

export const useMatchLogStore = create<MatchLogStore>()(
  persist(
    (set, get) => ({
      rawInput: "",
      parsed: null,
      sourceName: null,
      autoRecordWins: true,
      customWorkshopDir: "",
      processedSignatures: [],
      lastAutoDetection: null,
      lastCheckedAt: null,

      loadSampleLog: (text: string, sourceName = "Sample Log") => {
        if (!text.trim()) return false;
        const parsed = parseMatchLog(text);
        if (parsed.timeline.length === 0 && parsed.playerStats.length === 0) {
          return false;
        }
        set({
          rawInput: text,
          parsed,
          sourceName,
          lastAutoDetection: null,
        });
        return true;
      },

      applyDetectedLog: ({ signature, rawLog, parsed, filename, banner }) => {
        set((state) => ({
          rawInput: rawLog,
          parsed,
          sourceName: filename,
          lastAutoDetection: banner,
          processedSignatures: [
            ...state.processedSignatures.filter((s) => s !== signature),
            signature,
          ].slice(-MAX_SIGNATURES),
        }));
      },

      markSignatureProcessed: (signature: string) => {
        set((state) => ({
          processedSignatures: [
            ...state.processedSignatures.filter((s) => s !== signature),
            signature,
          ].slice(-MAX_SIGNATURES),
        }));
      },

      hasProcessedSignature: (signature: string) => {
        return get().processedSignatures.includes(signature);
      },

      clearLog: () => {
        set({
          rawInput: "",
          parsed: null,
          sourceName: null,
          lastAutoDetection: null,
        });
      },

      dismissAutoDetection: () => {
        set({ lastAutoDetection: null });
      },

      setAutoRecordWins: (autoRecordWins: boolean) => {
        set({ autoRecordWins });
      },

      setCustomWorkshopDir: (customWorkshopDir: string) => {
        set({ customWorkshopDir });
      },

      setLastCheckedAt: (lastCheckedAt: number) => {
        set({ lastCheckedAt });
      },
    }),
    {
      name: "pugs-balancer-match-logs",
      partialize: (state) => ({
        autoRecordWins: state.autoRecordWins,
        customWorkshopDir: state.customWorkshopDir,
        processedSignatures: state.processedSignatures,
      }),
    }
  )
);
