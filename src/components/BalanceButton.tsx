import { useCallback, useEffect } from "react";
import { RefreshCw, Scale } from "lucide-react";
import { useSessionStore } from "@store/sessionStore";
import { balanceTeams } from "@engine/balancer";
import { getModeConfig } from "@engine/modeConfig";
import { Button } from "@/components/ui/button";
import { Kbd, KbdGroup } from "@/components/ui/kbd";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { hasOpenModal, isEditableTarget, MOD_KEY_LABEL } from "@utils/shortcuts";

// =============================================================================
// BalanceButton - Triggers the balancing algorithm
// =============================================================================

interface BalanceButtonProps {
  compact?: boolean;
}

export function BalanceButton({ compact = false }: BalanceButtonProps) {
  const getLobbyPlayers = useSessionStore((state) => state.getLobbyPlayers);
  const setLastResult = useSessionStore((state) => state.setLastResult);
  const lastResult = useSessionStore((state) => state.lastResult);
  const lobbyCount = useSessionStore((state) => state.lobbyBattletags.length);
  const softConstraints = useSessionStore((state) => state.softConstraints);
  const gameMode = useSessionStore((state) => state.gameMode);

  const modeConfig = getModeConfig(gameMode);
  const requiredPlayers = modeConfig.teamSize * 2;

  const handleBalance = useCallback(() => {
    try {
      const lobbyPlayers = getLobbyPlayers();
      const result = balanceTeams(lobbyPlayers, softConstraints, gameMode);
      setLastResult(result);
    } catch (error) {
      console.error("Balance failed:", error);
    }
  }, [getLobbyPlayers, setLastResult, softConstraints, gameMode]);

  const canBalance = lobbyCount >= requiredPlayers;
  const hasResult = lastResult && lastResult.team1.length > 0;

  useEffect(() => {
    if (!canBalance) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey) return;
      if (e.key.toLowerCase() !== "b") return;
      if (isEditableTarget(e.target) || hasOpenModal()) return;
      e.preventDefault();
      handleBalance();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [canBalance, handleBalance]);

  const button = (
    <Button
      variant="primary"
      shape={compact ? "well" : "card"}
      onClick={handleBalance}
      disabled={!canBalance}
      className={cn(
        "font-bold leading-snug",
        compact
          ? "w-full sm:w-auto gap-2 px-4 py-2 text-sm"
          : "w-full gap-2.5 py-3.5 px-6 text-lg"
      )}
    >
      {canBalance ? (
        <>
          <span
            className="t-icon-swap size-4 shrink-0"
            data-state={hasResult ? "b" : "a"}
            aria-hidden="true"
          >
            <span className="t-icon" data-icon="a">
              <Scale className="size-4" />
            </span>
            <span className="t-icon" data-icon="b">
              <RefreshCw className="size-4" />
            </span>
          </span>
          <span>{hasResult ? "Reshuffle Teams" : "Balance Teams"}</span>
        </>
      ) : (
        `Need ${requiredPlayers - lobbyCount} more players`
      )}
    </Button>
  );

  return (
    <div className={cn(compact ? "w-full sm:w-auto shrink-0" : "w-full")}>
      {canBalance ? (
        <Tooltip>
          <TooltipTrigger render={button} />
          <TooltipContent side="bottom" className="inline-flex items-center gap-2">
            <span>{hasResult ? "Reshuffle teams" : "Balance teams"}</span>
            <KbdGroup>
              <Kbd>{MOD_KEY_LABEL}</Kbd>
              <Kbd>B</Kbd>
            </KbdGroup>
          </TooltipContent>
        </Tooltip>
      ) : (
        button
      )}
    </div>
  );
}
