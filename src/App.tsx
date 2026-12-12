import { useState, useEffect, useCallback, useRef } from "react";
import { Check, Copy, Moon, Sun } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Kbd } from "@/components/ui/kbd";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { CsvImporter } from "@components/CsvImporter";
import { LobbySelector } from "@components/LobbySelector";
import { TeamDisplay } from "@components/TeamDisplay";
import { BalanceButton } from "@components/BalanceButton";
import { ConstraintsPanel } from "@components/ConstraintsPanel";
import { StatsPanel } from "@components/StatsPanel";
import { Leaderboard } from "@components/Leaderboard";
import { SpectatorsList } from "@components/SpectatorsList";
import { HeaderMenu } from "@components/HeaderMenu";
import { WindowControls } from "@components/WindowControls";
import { AtmosphericBackground } from "@components/AtmosphericBackground";
import { KeyboardShortcutsModal } from "@components/KeyboardShortcutsModal";
import { hasOpenModal, isEditableTarget } from "@utils/shortcuts";
import { SyncDiffModal } from "@components/SyncDiffModal";
import { SheetSetupModal } from "@components/SheetSetupModal";
import { DraftView } from "@components/DraftView";
import { MatchTimelinePanel } from "@components/MatchTimelinePanel";
import { UpdateBanner } from "@components/UpdateBanner";
import { BottomSnow } from "@components/BottomSnow";
import { CustomCursor } from "@components/CustomCursor";
import { useSessionStore } from "@store/sessionStore";
import { useSheetStore } from "@store/sheetStore";
import { useTheme } from "@hooks/useTheme";
import { useWorkshopWatcher } from "@hooks/useWorkshopWatcher";
import { useCursorSpotlight } from "@hooks/useCursorSpotlight";
import { MODE_CONFIGS } from "@engine/modeConfig";
import { APP_VERSION } from "@config/appInfo";
import { performSync, applySyncResult } from "@services/sheetSync";
import type { Update } from "@services/updater";
import { initAuth } from "@services/googleAuth";
import { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } from "@config/google";
import { handleSyncError } from "@utils/handleSyncError";
import type { SyncDiff } from "@services/diffEngine";

function App() {
  const lastResult = useSessionStore((state) => state.lastResult);
  const draftMode = useSessionStore((state) => state.draftMode);
  const setDraftMode = useSessionStore((state) => state.setDraftMode);
  const fontScale = useSessionStore((state) => state.fontScale);
  const layoutMode = useSessionStore((state) => state.layoutMode);
  const colorMode = useSessionStore((state) => state.colorMode);
  const setColorMode = useSessionStore((state) => state.setColorMode);
  const reducedMotion = useSessionStore((state) => state.reducedMotion);
  const cursorSize = useSessionStore((state) => state.cursorSize);
  const setCursorSize = useSessionStore((state) => state.setCursorSize);
  const secretTheme = useSessionStore((state) => state.secretTheme);
  const setSecretTheme = useSessionStore((state) => state.setSecretTheme);
  const gameMode = useSessionStore((state) => state.gameMode);
  const theme = useTheme();
  const spreadsheetId = useSheetStore((s) => s.spreadsheetId);

  const [syncDiff, setSyncDiff] = useState<SyncDiff | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [showSheetSetup, setShowSheetSetup] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [pendingUpdate, setPendingUpdate] = useState<Update | null>(null);
  const [showTimeline, setShowTimeline] = useState(false);
  const [prevGameMode, setPrevGameMode] = useState(gameMode);
  const [copiedCode, setCopiedCode] = useState(false);
  const spotlightStageRef = useRef<HTMLDivElement>(null);

  if (gameMode !== prevGameMode) {
    setPrevGameMode(gameMode);
    if (gameMode === "stadium_5v5" && showTimeline) {
      setShowTimeline(false);
    }
  }

  const supportsTimeline = gameMode !== "stadium_5v5";
  const effectiveShowTimeline = supportsTimeline && showTimeline;

  useWorkshopWatcher();
  useCursorSpotlight(spotlightStageRef);

  const handleUpdateFound = useCallback((found: Update) => {
    setPendingUpdate((prev) => {
      if (prev && prev !== found) {
        void prev.close().catch(() => {});
      }
      return found;
    });
  }, []);

  const notifySyncStatus = useCallback((message: string) => {
    if (message === "Everything is up to date.") {
      toast.success(message);
      return;
    }
    if (message.toLowerCase().includes("sign in")) {
      toast.error(message, {
        action: {
          label: "Sign in with Google",
          onClick: () => setShowSheetSetup(true),
        },
      });
      return;
    }
    toast.error(message);
  }, []);

  // P1-042: Restore auth state silently on app launch
  useEffect(() => {
    initAuth(GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET).catch(() => {});
  }, []);

  // P1-041: Sync button click handler
  const handleSync = useCallback(async () => {
    if (!spreadsheetId || syncing) return;
    setSyncing(true);
    try {
      const diff = await performSync(spreadsheetId);
      if (!diff.hasChanges) {
        notifySyncStatus("Everything is up to date.");
      } else {
        setSyncDiff(diff);
      }
    } catch (err: unknown) {
      notifySyncStatus(handleSyncError(err));
    } finally {
      setSyncing(false);
    }
  }, [spreadsheetId, syncing, notifySyncStatus]);

  // Auto-sync when a sheet is first connected
  const prevSpreadsheetId = useRef<string | null>(null);
  useEffect(() => {
    if (spreadsheetId && !prevSpreadsheetId.current) {
      handleSync();
    }
    prevSpreadsheetId.current = spreadsheetId;
  }, [spreadsheetId, handleSync]);

  const handleApplySync = useCallback(
    async (resolved: SyncDiff) => {
      if (!spreadsheetId) return;
      setSyncDiff(null);
      try {
        await applySyncResult(spreadsheetId, resolved);
      } catch (err: unknown) {
        notifySyncStatus(handleSyncError(err));
      }
    },
    [spreadsheetId, notifySyncStatus],
  );

  // Scale root font size so ALL rem-based Tailwind classes scale up cleanly
  useEffect(() => {
    const sizes = { normal: "16px", large: "20px", "x-large": "24px" };
    document.documentElement.style.fontSize = sizes[fontScale];
    return () => {
      document.documentElement.style.fontSize = "";
    };
  }, [fontScale]);

  // Sync light/dark color mode and reduced motion to root dataset
  useEffect(() => {
    document.documentElement.dataset.mode = colorMode;
  }, [colorMode]);

  useEffect(() => {
    document.documentElement.dataset.reducedMotion = reducedMotion ? "true" : "false";
  }, [reducedMotion]);

  useEffect(() => {
    document.documentElement.dataset.cursorSize = cursorSize;
  }, [cursorSize]);

  useEffect(() => {
    if (secretTheme) {
      document.documentElement.dataset.secretTheme = secretTheme;
    } else {
      delete document.documentElement.dataset.secretTheme;
    }
  }, [secretTheme]);

  const currentModeConfig = MODE_CONFIGS[gameMode];
  const currentModeLabel = currentModeConfig.label;
  const currentLobbyCode = currentModeConfig.lobbyCode;

  const handleCopyLobbyCode = useCallback(async () => {
    if (!currentLobbyCode) return;
    try {
      await navigator.clipboard.writeText(currentLobbyCode);
      setCopiedCode(true);
      toast.success(`Copied ${currentModeLabel} lobby code: ${currentLobbyCode}`);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      toast.error(`Lobby code: ${currentLobbyCode}`);
    }
  }, [currentLobbyCode, currentModeLabel]);

  // Secret cheat-code listener:
  // - "aurora": toggle the TEAM AURA theme
  // - "rzurzurzu": toggle the comically large (128px) cursor
  const cheatBufferRef = useRef("");
  const cheatTimerRef = useRef<number | null>(null);
  useEffect(() => {
    const AURORA_CODE = "aurora";
    const COMICAL_CURSOR_CODE = "rzurzurzu";
    const MAX_CODE_LENGTH = Math.max(AURORA_CODE.length, COMICAL_CURSOR_CODE.length);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target) || hasOpenModal()) return;
      if (e.key.length !== 1 || !/[a-z]/i.test(e.key)) return;

      const next = (cheatBufferRef.current + e.key.toLowerCase()).slice(-MAX_CODE_LENGTH);
      cheatBufferRef.current = next;

      if (cheatTimerRef.current !== null) {
        window.clearTimeout(cheatTimerRef.current);
      }
      cheatTimerRef.current = window.setTimeout(() => {
        cheatBufferRef.current = "";
      }, 2000);

      if (next.endsWith(AURORA_CODE)) {
        cheatBufferRef.current = "";
        const activating = secretTheme !== "aurora";
        setSecretTheme(activating ? "aurora" : null);
        if (activating) {
          toast.success("Aurora theme unlocked", {
            description: "Type 'aurora' again anytime to return to default.",
          });
        } else {
          toast("Returned to default theme");
        }
      } else if (next.endsWith(COMICAL_CURSOR_CODE)) {
        cheatBufferRef.current = "";
        const activating = cursorSize !== "comical";
        setCursorSize(activating ? "comical" : "normal");
        if (activating) {
          toast.success("Rzu Mode activated", {
            description: "For when you still can't find the cursor. Type 'rzurzurzu' again to spare your screen.",
          });
        } else {
          toast("Rzu Mode deactivated — back to normal-sized pointers");
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (cheatTimerRef.current !== null) {
        window.clearTimeout(cheatTimerRef.current);
      }
    };
  }, [secretTheme, setSecretTheme, cursorSize, setCursorSize]);

  // Global keyboard shortcuts (1/2/3 tabs, C copy code, Ctrl+Shift+L theme, ? help)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        setColorMode(colorMode === "dark" ? "light" : "dark");
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isEditableTarget(e.target) || hasOpenModal()) return;

      if (e.key === "?") {
        e.preventDefault();
        setShowShortcuts(true);
      } else if (e.key === "1") {
        e.preventDefault();
        setShowTimeline(false);
        setDraftMode(false);
      } else if (e.key === "2") {
        e.preventDefault();
        setShowTimeline(false);
        setDraftMode(true);
      } else if (e.key === "3" && supportsTimeline) {
        e.preventDefault();
        setShowTimeline(true);
      } else if (e.key.toLowerCase() === "c" && currentLobbyCode) {
        e.preventDefault();
        void handleCopyLobbyCode();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [colorMode, setColorMode, setDraftMode, supportsTimeline, currentLobbyCode, handleCopyLobbyCode]);

  const importerSection = (
    <Card variant="surface">
      <CardContent className="py-3.5 px-4">
        <CsvImporter />
      </CardContent>
    </Card>
  );

  const lobbySection = (
    <Card variant="surface">
      <CardContent className="pt-5 pb-4">
        <LobbySelector />
      </CardContent>
      <CardFooter className="flex-col gap-3">
        <Separator />
        <p className="text-xs text-footer-note text-center">
          © {new Date().getFullYear()} Swoo • PUGs Match Engine
        </p>
      </CardFooter>
    </Card>
  );

  const activeWorkspaceTab = effectiveShowTimeline
    ? "timeline"
    : draftMode
    ? "draft"
    : "balance";

  const workspaceSection = (
    <>
      <Tabs
        value={activeWorkspaceTab}
        onValueChange={(value) => {
          if (value === "timeline" && supportsTimeline) {
            setShowTimeline(true);
            return;
          }
          setShowTimeline(false);
          setDraftMode(value === "draft");
        }}
        className="gap-5"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <TabsList
            aria-label="Team planning mode"
            className="app-segmented-track w-full sm:w-auto rounded-well p-1 gap-1"
          >
            <TabsTrigger
              value="balance"
              activeVariant="primary"
              className="rounded-[calc(var(--radius-well)-2px)] px-4 py-1.5 text-sm sm:flex-none"
            >
              Balance
            </TabsTrigger>
            <TabsTrigger
              value="draft"
              activeVariant="sky"
              className="rounded-[calc(var(--radius-well)-2px)] px-4 py-1.5 text-sm sm:flex-none"
            >
              Draft
            </TabsTrigger>
            {supportsTimeline && (
              <TabsTrigger
                value="timeline"
                activeVariant="primary"
                className="rounded-[calc(var(--radius-well)-2px)] px-4 py-1.5 text-sm sm:flex-none"
              >
                Timeline
              </TabsTrigger>
            )}
          </TabsList>

          {activeWorkspaceTab === "balance" && <BalanceButton compact />}
        </div>

        <TabsContent value="draft" className="t-panel-enter">
          <Card variant="surface">
            <CardContent className="pt-5">
              <DraftView />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="balance" className="t-panel-enter flex flex-col gap-5">
          <TeamDisplay result={lastResult} />
        </TabsContent>

        {supportsTimeline && (
          <TabsContent value="timeline" className="t-panel-enter">
            <Card variant="surface">
              <CardContent className="pt-5">
                <MatchTimelinePanel />
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>

      {!effectiveShowTimeline && <SpectatorsList />}
    </>
  );

  const constraintsSection = (
    <Card variant="surface">
      <CardContent className="pt-5">
        <ConstraintsPanel />
      </CardContent>
    </Card>
  );

  const statsSection = (
    <Card variant="surface">
      <CardContent className="pt-5">
        <StatsPanel />
      </CardContent>
    </Card>
  );

  const leaderboardSection = (
    <Card variant="surface">
      <CardContent className="pt-5">
        <Leaderboard />
      </CardContent>
    </Card>
  );

  return (
    <div className="app-shell relative h-dvh overflow-hidden bg-paper text-ink flex flex-col">
      <AtmosphericBackground />
      <div
        ref={spotlightStageRef}
        className="app-cursor-stage"
        aria-hidden="true"
      />
      {!reducedMotion && <BottomSnow />}
      <CustomCursor />
      <header
        data-tauri-drag-region
        className="app-toolbar relative z-10 shrink-0 select-none flex items-center"
      >
        <div
          data-tauri-drag-region
          className="container flex-1 min-w-0 flex items-center justify-between gap-2 sm:gap-4 py-2 has-[+[data-window-controls]]:pr-3"
        >
          <div
            data-tauri-drag-region
            className="flex items-center gap-2.5 sm:gap-3 min-w-0"
          >
            <span
              data-tauri-drag-region
              className="app-brand-badge inline-flex items-center justify-center size-9 sm:size-10 rounded-well shrink-0 transform hover:rotate-6 transition-transform"
              aria-hidden="true"
            >
              {secretTheme === "aurora" ? (
                <svg
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  className="pointer-events-none"
                >
                  <defs>
                    <linearGradient id="auroraRibbonGrad" x1="12" y1="2" x2="12" y2="22" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#a7f3d0" stopOpacity="0.2" />
                      <stop offset="45%" stopColor="#5dffac" />
                      <stop offset="100%" stopColor="#10b981" />
                    </linearGradient>
                  </defs>
                  <circle cx="13.5" cy="4.2" r="0.8" fill="#d1fae5" opacity="0.9" />
                  <circle cx="7.2" cy="8.5" r="0.6" fill="#a7f3d0" opacity="0.7" />
                  <circle cx="17.8" cy="11.2" r="0.65" fill="#6ee7b7" opacity="0.75" />
                  <path
                    d="M12.2 4.5C12.2 8.2 15.8 9.2 15.8 12.6C15.8 15.4 10.6 15.2 10.6 18.2C10.6 19.6 11.7 20.4 13.1 20.8C9.8 20.6 8 18.9 8 16.5C8 13.4 12.6 13.2 12.6 10.2C12.6 8 10.8 6.8 12.2 4.5Z"
                    fill="url(#auroraRibbonGrad)"
                  />
                  <path
                    d="M9.6 10.5C9.6 12.8 13.8 13.2 13.8 15.8C13.8 17.5 11.6 18.4 10.1 19.2C11.9 18.7 15.4 17.4 15.4 14.8C15.4 12 11.1 11.7 11.1 9.2L9.6 10.5Z"
                    fill="#d1fae5"
                    opacity="0.55"
                  />
                </svg>
              ) : (
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  aria-hidden="true"
                  className="pointer-events-none"
                >
                  <path
                    d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
                    fill="var(--color-brand-heart)"
                  />
                </svg>
              )}
            </span>
            <h1
              data-tauri-drag-region
              className="text-base sm:text-xl lg:text-2xl font-bold app-display text-wordmark truncate"
            >
              Swoo’s PUGs Balancer
            </h1>
            <Badge
              variant="muted"
              data-tauri-drag-region
              className="hidden sm:inline-flex px-2 py-0.5 text-[11px] font-semibold app-measured shrink-0"
            >
              v{APP_VERSION}
            </Badge>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            {currentLobbyCode && (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={handleCopyLobbyCode}
                      aria-label={`Copy ${currentModeLabel} lobby code ${currentLobbyCode}`}
                      className="hidden sm:inline-flex items-center px-3 py-1.5 text-xs leading-none gap-1.5"
                    />
                  }
                >
                  <span className="inline-flex items-baseline gap-1.5 leading-none">
                    <span className="text-muted font-sans font-semibold">Code</span>
                    <span className="font-mono font-bold tracking-wider text-ink">{currentLobbyCode}</span>
                  </span>
                  <span
                    className="t-icon-swap size-3.5 shrink-0"
                    data-state={copiedCode ? "b" : "a"}
                    aria-hidden="true"
                  >
                    <span className="t-icon" data-icon="a">
                      <Copy className="size-3.5 text-muted" />
                    </span>
                    <span className="t-icon" data-icon="b">
                      <Check className="size-3.5 text-ok" />
                    </span>
                  </span>
                </TooltipTrigger>
                <TooltipContent
                  side="bottom"
                  className="max-w-80 whitespace-normal rounded-well px-3 py-2.5 text-left font-normal leading-relaxed space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 font-semibold text-ink">
                    <span>{currentModeLabel} Custom Game Code</span>
                    <Kbd>C</Kbd>
                  </div>
                  <div className="text-muted">
                    <span className="font-semibold text-ink-2">1. Load preset:</span> Click to copy{" "}
                    <span className="font-mono font-semibold text-ink">{currentLobbyCode}</span>, then in Overwatch go to{" "}
                    <span className="text-ink-2">Play → Custom Games → Create → Settings → Import Code</span>{" "}
                    (switch presets if you change between 5v5 and 6v6
                    {gameMode === "regular_6v6"
                      ? "; Role Lock is Off by default, or turn it On anytime"
                      : ""}
                    ).
                  </div>
                  <div className="text-muted">
                    <span className="font-semibold text-ink-2">2. Record logs:</span> In{" "}
                    <span className="text-ink-2">Options → Gameplay → Custom Games - Workshop</span>, set{" "}
                    <span className="font-semibold text-ink">On</span> for{" "}
                    <span className="text-ink-2">Enable Workshop Inspector</span> and{" "}
                    <span className="text-ink-2">Enable Workshop Inspector Log File</span>{" "}
                    — the Timeline tab loads them automatically.
                  </div>
                </TooltipContent>
              </Tooltip>
            )}
            <Tooltip>
              <TooltipTrigger
                render={
                  <Badge
                    className={cn(
                      "hidden sm:inline-flex px-3.5 py-1.5 font-bold gap-2 cursor-default",
                      theme.badge.bg,
                      theme.badge.text,
                    )}
                  />
                }
              >
                <span
                className={cn(
                  "size-2 rounded-pill bg-current",
                  !reducedMotion && "animate-pulse"
                )}
                aria-hidden="true"
              />
                {currentModeLabel}
              </TooltipTrigger>
              <TooltipContent
                side="bottom"
                className="max-w-64 whitespace-normal rounded-well px-3 py-2 text-left font-normal leading-relaxed"
              >
                <div className="font-semibold text-ink">Active Balance Mode</div>
                <div className="text-muted mt-0.5">
                  Switch between Regular 5v5, Regular 6v6, and Stadium 5v5 in Menu → Game Mode.
                </div>
              </TooltipContent>
            </Tooltip>
            <ToggleGroup
              value={[colorMode]}
              onValueChange={(vals) => {
                const next = vals[0];
                if (next === "light" || next === "dark") {
                  if (secretTheme) setSecretTheme(null);
                  setColorMode(next);
                }
              }}
              aria-label="Color theme"
              size="sm"
            >
              <ToggleGroupItem
                value="light"
                activeVariant="primary"
                aria-label="Light mode"
                title="Light mode"
                className="px-2 lg:px-2.5 py-1.5"
              >
                <Sun data-icon="inline-start" aria-hidden="true" />
                <span className="hidden lg:inline">Light</span>
              </ToggleGroupItem>
              <ToggleGroupItem
                value="dark"
                activeVariant="sky"
                aria-label="Dark mode"
                title="Dark mode"
                className="px-2 lg:px-2.5 py-1.5"
              >
                <Moon data-icon="inline-start" aria-hidden="true" />
                <span className="hidden lg:inline">Dark</span>
              </ToggleGroupItem>
            </ToggleGroup>
            <HeaderMenu
              onOpenSheets={() => setShowSheetSetup(true)}
              onSync={handleSync}
              onUpdateFound={handleUpdateFound}
              onOpenShortcuts={() => setShowShortcuts(true)}
            />
          </div>
        </div>
        <WindowControls />
      </header>

      {/* Sheet setup modal */}
      <SheetSetupModal
        isOpen={showSheetSetup}
        onClose={() => setShowSheetSetup(false)}
      />

      {/* Sync diff modal */}
      <SyncDiffModal
        diff={syncDiff}
        onApply={handleApplySync}
        onCancel={() => setSyncDiff(null)}
      />

      {/* Keyboard shortcuts guide */}
      <KeyboardShortcutsModal
        isOpen={showShortcuts}
        onClose={() => setShowShortcuts(false)}
      />

      <div className="app-scroll-viewport relative z-10 flex-1 min-h-0 overflow-y-auto overflow-x-clip flex flex-col justify-between">
        <div>
          <UpdateBanner
            externalUpdate={pendingUpdate}
            onClearExternalUpdate={() => setPendingUpdate(null)}
          />

          {/* Main workbench */}
      <main className="container py-6">
        {layoutMode === "wide-teams" ? (
          <div className="flex flex-col gap-6">
            <div className="flex flex-col gap-5">{workspaceSection}</div>
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-5 flex flex-col gap-5">
                {importerSection}
                {lobbySection}
              </div>
              <div className="lg:col-span-7 flex flex-col gap-5">
                {constraintsSection}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                  {statsSection}
                  {leaderboardSection}
                </div>
              </div>
            </div>
          </div>
        ) : layoutMode === "three-col" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4 xl:col-span-3 flex flex-col gap-5">
              {importerSection}
              {lobbySection}
            </div>
            <div className="lg:col-span-8 xl:col-span-6 flex flex-col gap-5">
              {workspaceSection}
            </div>
            <div className="lg:col-span-12 xl:col-span-3 grid grid-cols-1 md:grid-cols-3 xl:grid-cols-1 gap-5">
              {constraintsSection}
              {statsSection}
              {leaderboardSection}
            </div>
          </div>
        ) : layoutMode === "teams-left" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 flex flex-col gap-5">
              {workspaceSection}
              {constraintsSection}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {statsSection}
                {leaderboardSection}
              </div>
            </div>
            <div className="lg:col-span-4 flex flex-col gap-5">
              {importerSection}
              {lobbySection}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-4 flex flex-col gap-5">
              {importerSection}
              {lobbySection}
            </div>
            <div className="lg:col-span-8 flex flex-col gap-5">
              {workspaceSection}
              {constraintsSection}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {statsSection}
                {leaderboardSection}
              </div>
            </div>
          </div>
        )}
      </main>
        </div>

        <footer className="container pb-6 pt-2 text-center text-xs text-footer-note font-medium">
          <p>
            Crafted with love for sweet cozy gaming nights • {currentModeLabel} Match Engine • v{APP_VERSION}
          </p>
        </footer>
      </div>
    </div>
  );
}

export default App;
