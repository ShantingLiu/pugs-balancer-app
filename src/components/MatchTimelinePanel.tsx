import { useMemo, useState } from "react";
import { isTauri } from "@tauri-apps/api/core";
import {
  Award,
  Check,
  Clock,
  Copy,
  Crosshair,
  FileText,
  Flame,
  Flag,
  FolderOpen,
  RefreshCw,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  Trophy,
  Users,
  Zap,
} from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Separator } from "@/components/ui/separator";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { AppSelect, type SelectOption } from "./AppSelect";
import { MODE_CONFIGS } from "@engine/modeConfig";
import { openWorkshopFolder } from "@services/workshopLogs";
import { checkWorkshopLogsOnce } from "@hooks/useWorkshopWatcher";
import { useMatchLogStore } from "@store/matchLogStore";
import { useSessionStore } from "@store/sessionStore";
import {
  formatMatchClock,
  type MatchAward,
  type MatchLogEventCategory,
  type MatchTimelineEvent,
  type ParsedMatchLog,
  type PlayerMatchStat,
  type TeamFightSummary,
} from "@utils/matchLogParser";

type CategoryFilter = "all" | MatchLogEventCategory;

const SAMPLE_WORKSHOP_LOG = `[00:00:00] ,match_start,0,Colosseo,Push,Team 1,Team 2
[00:00:00] ,pug_config,5v5
[00:00:00] ,player_join,0,Team 2,Swoo
[00:00:01] ,player_join,0,Team 2,Doppelgänger
[00:00:43] ,round_start,0,1,Team 2,0,0,0
[00:01:08] ,setup_complete,0,1,599.99
[00:01:42] ,****,33.90,Team 2,Doppelgänger,Cassidy,Team 1,Junkrat,Junkrat,Primary Fire,51.27,0,0
[00:01:43] ,****,35.55,Team 2,Doppelgänger,Cassidy,Team 1,Winston,Winston,Primary Fire,27.55,True,0
[00:01:50] ,****,42.10,Team 2,Swoo,Kiriko,Team 1,Torbjörn,Torbjörn,Secondary Fire,9.15,True,0
[00:03:07] ,ultimate_charged,118.97,Team 2,Doppelgänger,Cassidy,0,1
[00:03:07] ,ultimate_charged,119.66,Team 2,Swoo,Kiriko,0,1
[00:03:10] ,ultimate_start,122.78,Team 2,Swoo,Kiriko,0,1
[00:03:18] ,****,130.06,Team 2,Swoo,Kiriko,Team 1,Torbjörn,Torbjörn,Secondary Fire,48.11,True,0
[00:03:20] ,****,131.87,Team 2,Doppelgänger,Cassidy,Team 1,Kiriko,Kiriko,Primary Fire,132.44,True,0
[00:03:20] ,offensive_assist,132.11,Team 2,Swoo,Kiriko,0
[00:03:22] ,ultimate_end,133.95,Team 2,Swoo,Kiriko,0,1
[00:04:19] ,****,191.62,Team 2,Doppelgänger,Cassidy,Team 1,Winston,Winston,Secondary Fire,36.47,0,0
[00:04:19] ,defensive_assist,191.79,Team 2,Swoo,Kiriko,0
[00:04:32] ,round_end,204.07,1,Team 2,0,0,0,0,0,395.96
[00:04:32] ,player_stat,204.07,1,Team 2,Doppelgänger,Cassidy,17,12,0,5275.12,1072.20,3716.44,0,84.55,0,96.16,0,0,0,1,0,4,4,1,17,0,0,5,0.07,0,0,0,143,73,49,0,0,0.60,204.07
[00:04:32] ,pug_player_extra,204.07,1,Team 2,Doppelgänger,Cassidy,Damage,0
[00:04:32] ,player_stat,204.07,1,Team 2,Swoo,Kiriko,19,11,0,6782.68,1860,4862.68,554.54,128.03,0,257.70,0,12,2,1,2,4,4,2,17,0,0,17,0.22,0,0,0,187,79,75,0,0,0.51,204.07
[00:04:32] ,pug_player_extra,204.07,1,Team 2,Swoo,Kiriko,Support,426.51
[00:04:32] ,match_end,204.07,1,0,0`;

function getTeamBadgeVariant(
  team: string | undefined,
  team1Name: string,
  team2Name: string
): "pink" | "sky" | "default" {
  if (team === team1Name) return "pink";
  if (team === team2Name) return "sky";
  return "default";
}

function getEventVisuals(event: MatchTimelineEvent): {
  dotClass: string;
  label: string;
  badgeVariant: "bad" | "lock" | "amber" | "sky" | "ok" | "default";
  icon: typeof Swords;
} {
  switch (event.type) {
    case "kill":
      return {
        dotClass: "bg-bad border-bad-edge",
        label: "Elimination",
        badgeVariant: "bad",
        icon: Swords,
      };
    case "ultimate_start":
      return {
        dotClass: "bg-lock border-lock-edge",
        label: "Ult Used",
        badgeVariant: "lock",
        icon: Zap,
      };
    case "ultimate_charged":
      return {
        dotClass: "bg-warn border-warn-edge",
        label: "Ult Ready",
        badgeVariant: "amber",
        icon: Sparkles,
      };
    case "ultimate_end":
      return {
        dotClass: "bg-paper-3 border-rule",
        label: "Ult Ended",
        badgeVariant: "default",
        icon: Clock,
      };
    case "hero_swap":
      return {
        dotClass: "bg-sky-ink border-sky-edge",
        label: "Hero Swap",
        badgeVariant: "sky",
        icon: RefreshCw,
      };
    case "round_end":
    case "match_end":
      return {
        dotClass: "bg-ok border-ok-edge",
        label: event.type === "match_end" ? "Match End" : "Round End",
        badgeVariant: "ok",
        icon: Trophy,
      };
    default:
      return {
        dotClass: "bg-accent border-pink-edge",
        label: event.type === "setup_complete" ? "Doors Open" : "Phase",
        badgeVariant: "default",
        icon: Flag,
      };
  }
}

function FightCard({
  fight,
  team1Name,
  team2Name,
  selected,
  onToggle,
}: {
  fight: TeamFightSummary;
  team1Name: string;
  team2Name: string;
  selected: boolean;
  onToggle: () => void;
}) {
  const winnerVariant =
    fight.winner === team1Name
      ? "pink"
      : fight.winner === team2Name
      ? "sky"
      : "default";

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={selected}
      className={cn(
        "text-left p-3 rounded-well border transition-all flex flex-col gap-1.5 cursor-pointer",
        selected
          ? "bg-pink-soft border-pink-edge ring-2 ring-focus/30"
          : "bg-paper-2 border-rule hover:border-sky-edge hover:bg-sky-soft/40"
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-ink">
          Fight {fight.index}
        </span>
        <span className="text-[11px] font-semibold text-muted app-measured">
          {formatMatchClock(fight.startTime)}–{formatMatchClock(fight.endTime)}
        </span>
      </div>

      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold app-measured text-ink-2">
          {fight.team1Kills}–{fight.team2Kills}
        </span>
        {fight.winner && (
          <Badge variant={winnerVariant} className="text-[11px] px-2 py-0">
            {fight.winner === "Even" ? "Even" : `${fight.winner} Won`}
          </Badge>
        )}
      </div>

      {fight.firstBlood && (
        <div className="text-[11px] text-muted truncate">
          1st pick: <span className="font-semibold text-ink-2">{fight.firstBlood.player}</span> →{" "}
          {fight.firstBlood.victimHero}
        </div>
      )}

      {fight.ultimates.length > 0 && (
        <div className="flex flex-wrap gap-1 pt-0.5">
          {fight.ultimates.map((ult) => (
            <Badge key={ult.id} variant="lock" className="text-[10px] px-1.5 py-0">
              <Zap className="size-2.5" aria-hidden="true" />
              {ult.player} ({ult.hero})
              {ult.ultDuration !== undefined && ` · ${ult.ultDuration.toFixed(1)}s`}
            </Badge>
          ))}
        </div>
      )}
    </button>
  );
}

function getAwardIcon(id: string) {
  switch (id) {
    case "mvp":
      return Trophy;
    case "finisher":
      return Swords;
    case "headhunter":
      return Crosshair;
    case "enabler":
      return Sparkles;
    case "shredder":
      return Shield;
    case "raid-boss":
      return Flame;
    default:
      return Award;
  }
}

function LobbyHighlightsSection({ parsed }: { parsed: ParsedMatchLog }) {
  const { lobbyStats } = parsed;
  const chips: Array<{ id: string; label: string; detail: string; tone: "pink" | "sky" | "amber" | "purple" | "emerald" | "default" }> = [];

  if (lobbyStats.firstBlood) {
    const fb = lobbyStats.firstBlood;
    chips.push({
      id: "first-blood",
      label: "First Blood",
      detail: `${formatMatchClock(fb.matchTime)} · ${fb.player} (${fb.hero}) → ${fb.victimHero}${
        lobbyStats.firstBloodFightWon === true ? " (won fight)" : ""
      }`,
      tone: "amber",
    });
  }

  if (lobbyStats.fastestWipe) {
    const fw = lobbyStats.fastestWipe;
    chips.push({
      id: "fastest-wipe",
      label: "Fastest Fight",
      detail: `Fight ${fw.index} · ${fw.team1Kills + fw.team2Kills} kills in ${fw.duration.toFixed(1)}s`,
      tone: "pink",
    });
  }

  if (lobbyStats.nemesis) {
    const n = lobbyStats.nemesis;
    chips.push({
      id: "nemesis",
      label: "Match Nemesis",
      detail: `${n.attacker} eliminated ${n.victim} ${n.kills}×`,
      tone: "purple",
    });
  }

  if (lobbyStats.dynamicDuo) {
    const d = lobbyStats.dynamicDuo;
    chips.push({
      id: "dynamic-duo",
      label: "Dynamic Duo",
      detail: `${d.attacker} + ${d.assister} synced on ${d.syncedKills} kills`,
      tone: "emerald",
    });
  }

  if (lobbyStats.deadliestAbility) {
    chips.push({
      id: "deadliest-ability",
      label: "Top Finisher",
      detail: `${lobbyStats.deadliestAbility.ability} (${lobbyStats.deadliestAbility.kills} kills)`,
      tone: "sky",
    });
  }

  if (lobbyStats.heldUltimates.length > 0) {
    const firstHeld = lobbyStats.heldUltimates[0];
    const extraCount = lobbyStats.heldUltimates.length - 1;
    chips.push({
      id: "held-ult",
      label: "Held Ult",
      detail: `${firstHeld.player} (${firstHeld.hero}) saved ult from ${formatMatchClock(
        firstHeld.chargedAt
      )}${extraCount > 0 ? ` +${extraCount}` : ""}`,
      tone: "default",
    });
  }

  if (lobbyStats.totalSwaps > 0) {
    chips.push({
      id: "swaps",
      label: "Hero Swaps",
      detail: `${lobbyStats.totalSwaps} total (${parsed.team1Name} ${lobbyStats.team1Swaps} · ${parsed.team2Name} ${lobbyStats.team2Swaps})`,
      tone: "sky",
    });
  }

  const hasTotals =
    lobbyStats.totalHeroDamage > 0 ||
    lobbyStats.totalHealingDealt > 0 ||
    lobbyStats.totalCritHits > 0;

  if (chips.length === 0 && !hasTotals) return null;

  return (
    <div className="flex flex-col gap-2.5 p-3 app-well">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted uppercase tracking-wide flex items-center gap-1.5">
          <Users className="size-3.5 text-sky-ink" aria-hidden="true" />
          <span>Lobby Overview</span>
        </span>
        {hasTotals && (
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted app-measured">
            <span>
              Hero Dmg: <strong className="text-ink">{Math.round(lobbyStats.totalHeroDamage).toLocaleString()}</strong>
            </span>
            <span>
              Healing: <strong className="text-ink">{Math.round(lobbyStats.totalHealingDealt).toLocaleString()}</strong>
            </span>
            {lobbyStats.totalCritHits > 0 && (
              <span>
                Crits: <strong className="text-ink">{lobbyStats.totalCritHits}</strong>
              </span>
            )}
            {lobbyStats.totalDamageBlocked > 0 && (
              <span>
                Blocked: <strong className="text-ink">{Math.round(lobbyStats.totalDamageBlocked).toLocaleString()}</strong>
              </span>
            )}
          </div>
        )}
      </div>

      {chips.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
          {chips.map((chip) => (
            <div
              key={chip.id}
              className="px-2.5 py-2 rounded-well bg-paper border border-rule flex flex-col gap-0.5"
            >
              <Badge variant={chip.tone} className="text-[10px] px-1.5 py-0">
                {chip.label}
              </Badge>
              <span className="text-xs text-ink-2 font-medium leading-snug">
                {chip.detail}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MatchAwardsSection({
  awards,
  team1Name,
  team2Name,
}: {
  awards: MatchAward[];
  team1Name: string;
  team2Name: string;
}) {
  if (awards.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <span className="text-xs font-semibold text-muted uppercase tracking-wide flex items-center gap-1.5">
        <Award className="size-3.5 text-pink-ink" aria-hidden="true" />
        <span>Match Superlatives ({awards.length})</span>
      </span>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        {awards.map((award) => {
          const Icon = getAwardIcon(award.id);
          return (
            <div
              key={award.id}
              className="p-3 app-well flex flex-col gap-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <Badge variant={award.tone} className="text-[11px]">
                  <Icon className="size-3" aria-hidden="true" />
                  {award.title}
                </Badge>
                <span className="text-xs font-bold text-ink app-measured whitespace-nowrap shrink-0">
                  {award.valueLabel}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-ink truncate">
                  {award.player}
                </span>
                <Badge
                  variant={getTeamBadgeVariant(award.team, team1Name, team2Name)}
                  className="text-[10px] px-1.5 py-0"
                >
                  {award.heroes.join(" / ")}
                </Badge>
              </div>
              <span className="text-[11px] text-muted">{award.subtitle}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function TeamScoreboardCard({
  teamName,
  variant,
  rows,
}: {
  teamName: string;
  variant: "team1" | "team2";
  rows: PlayerMatchStat[];
}) {
  if (rows.length === 0) return null;

  const sorted = [...rows].sort((a, b) => {
    if (b.finalBlows !== a.finalBlows) return b.finalBlows - a.finalBlows;
    if (b.eliminations !== a.eliminations) return b.eliminations - a.eliminations;
    return b.heroDamage - a.heroDamage;
  });

  return (
    <Card variant={variant}>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm flex items-center justify-between gap-2">
          <span>{teamName}</span>
          <span className="text-xs font-normal text-muted app-measured">
            {sorted.length} hero {sorted.length === 1 ? "entry" : "entries"}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Player</TableHead>
              <TableHead>Hero</TableHead>
              <TableHead className="text-right">E / FB / D</TableHead>
              <TableHead className="text-right">Hero Dmg</TableHead>
              <TableHead className="text-right">Healing</TableHead>
              <TableHead className="text-right">Taken / Blk</TableHead>
              <TableHead className="text-right">Ults</TableHead>
              <TableHead className="text-right">Acc</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((stat, idx) => (
              <TableRow key={`${stat.round}-${stat.team}-${stat.player}-${stat.hero}-${idx}`}>
                <TableCell className="font-semibold text-ink whitespace-nowrap">
                  {stat.player}
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <span>{stat.hero}</span>
                  {stat.role && (
                    <Badge
                      variant={
                        stat.role === "Tank"
                          ? "tank"
                          : stat.role === "Support"
                          ? "support"
                          : "dps"
                      }
                      className="ml-1.5 text-[10px] px-1.5 py-0"
                    >
                      {stat.role}
                    </Badge>
                  )}
                </TableCell>
                <TableCell className="text-right app-measured whitespace-nowrap">
                  {stat.eliminations} / {stat.finalBlows} / {stat.deaths}
                </TableCell>
                <TableCell className="text-right app-measured whitespace-nowrap">
                  {Math.round(stat.heroDamage).toLocaleString()}
                </TableCell>
                <TableCell className="text-right app-measured whitespace-nowrap">
                  {Math.round(stat.healingDealt).toLocaleString()}
                </TableCell>
                <TableCell className="text-right app-measured whitespace-nowrap">
                  {Math.round(stat.damageTaken).toLocaleString()}
                  {stat.damageBlocked > 0
                    ? ` / ${Math.round(stat.damageBlocked).toLocaleString()}`
                    : ""}
                </TableCell>
                <TableCell className="text-right app-measured whitespace-nowrap">
                  {stat.ultimatesUsed}/{stat.ultimatesEarned}
                </TableCell>
                <TableCell className="text-right app-measured whitespace-nowrap">
                  {Math.round(stat.weaponAccuracy * 100)}%
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

/** Post-match Overwatch Workshop log timeline viewer (auto-loaded from Documents). */
export function MatchTimelinePanel() {
  const parsed = useMatchLogStore((s) => s.parsed);
  const sourceName = useMatchLogStore((s) => s.sourceName);
  const lastAutoDetection = useMatchLogStore((s) => s.lastAutoDetection);
  const loadSampleLog = useMatchLogStore((s) => s.loadSampleLog);
  const clearLog = useMatchLogStore((s) => s.clearLog);
  const dismissAutoDetection = useMatchLogStore((s) => s.dismissAutoDetection);
  const recordMatchResult = useSessionStore((s) => s.recordMatchResult);
  const gameMode = useSessionStore((s) => s.gameMode);

  const [checkingFolder, setCheckingFolder] = useState(false);
  const [copiedPreset, setCopiedPreset] = useState<string | null>(null);

  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [teamFilter, setTeamFilter] = useState<string>("all");
  const [playerFilter, setPlayerFilter] = useState<string>("all");
  const [selectedFightId, setSelectedFightId] = useState<string | null>(null);

  const desktopMode = isTauri();

  const handleLoadSample = () => {
    if (loadSampleLog(SAMPLE_WORKSHOP_LOG, "Sample Log")) {
      setSelectedFightId(null);
      setCategoryFilter("all");
      setTeamFilter("all");
      setPlayerFilter("all");
    }
  };

  const handleClear = () => {
    clearLog();
    setSelectedFightId(null);
  };

  const handleCopyPresetCode = async (label: string, code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedPreset(code);
      toast.success(`Copied ${label} lobby code: ${code}`);
      setTimeout(() => setCopiedPreset(null), 1800);
    } catch {
      toast.info(`${label} lobby code: ${code}`);
    }
  };

  const handleCheckFolder = async () => {
    setCheckingFolder(true);
    try {
      const result = await checkWorkshopLogsOnce(0);
      if (result.status === "no-file") {
        toast.info("No Workshop log files found in Documents\\Overwatch\\Workshop");
      } else if (result.status === "in-progress") {
        toast.info(`Waiting for ${result.filename} to finish (no match_end yet)`);
      } else if (result.status === "already-processed") {
        toast.success(`Already up to date (${result.filename})`);
      }
    } finally {
      setCheckingFolder(false);
    }
  };

  const handleOpenWorkshopFolder = async () => {
    try {
      await openWorkshopFolder();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to open Workshop folder");
    }
  };

  const selectedFight = useMemo(
    () => parsed?.fights.find((f) => f.id === selectedFightId) ?? null,
    [parsed, selectedFightId]
  );

  const teamOptions: SelectOption<string>[] = useMemo(() => {
    if (!parsed) return [{ value: "all", label: "All Teams" }];
    return [
      { value: "all", label: "All Teams" },
      { value: parsed.team1Name, label: parsed.team1Name },
      { value: parsed.team2Name, label: parsed.team2Name },
    ];
  }, [parsed]);

  const playerOptions: SelectOption<string>[] = useMemo(() => {
    if (!parsed) return [{ value: "all", label: "All Players" }];
    return [
      { value: "all", label: "All Players" },
      ...parsed.players.map((player) => ({ value: player, label: player })),
    ];
  }, [parsed]);

  const filteredEvents = useMemo(() => {
    if (!parsed) return [];
    const fightIds = selectedFight
      ? new Set(selectedFight.events.map((e) => e.id))
      : null;

    return parsed.timeline.filter((event) => {
      if (fightIds && !fightIds.has(event.id)) return false;
      if (categoryFilter !== "all" && event.category !== categoryFilter) {
        return false;
      }
      if (
        teamFilter !== "all" &&
        event.team !== teamFilter &&
        event.victimTeam !== teamFilter
      ) {
        return false;
      }
      if (
        playerFilter !== "all" &&
        event.player !== playerFilter &&
        event.victim !== playerFilter
      ) {
        return false;
      }
      return true;
    });
  }, [parsed, selectedFight, categoryFilter, teamFilter, playerFilter]);

  if (!parsed) {
    const code5v5 = MODE_CONFIGS.regular_5v5.lobbyCode ?? "KS6KEJ";
    const code6v6 = MODE_CONFIGS.regular_6v6.lobbyCode ?? "NQ4XK";

    return (
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold app-display text-heading">
              Post-Match Timeline
            </h2>
            <p className="text-xs text-muted">
              Match logs load automatically from{" "}
              <span className="font-mono text-ink-2">Documents\Overwatch\Workshop</span>{" "}
              when a Regular 5v5 or 6v6 game finishes.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {desktopMode && (
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={handleCheckFolder}
                  disabled={checkingFolder}
                >
                  <RefreshCw
                    data-icon="inline-start"
                    className={checkingFolder ? "animate-spin" : undefined}
                    aria-hidden="true"
                  />
                  <span>Check Now</span>
                </Button>
                <Button
                  variant="quiet"
                  size="sm"
                  onClick={handleOpenWorkshopFolder}
                >
                  <FolderOpen data-icon="inline-start" aria-hidden="true" />
                  <span>Open Folder</span>
                </Button>
              </>
            )}
            <Button
              variant="secondary"
              size="sm"
              onClick={handleLoadSample}
            >
              <FileText data-icon="inline-start" aria-hidden="true" />
              <span>Load Sample</span>
            </Button>
          </div>
        </div>

        {gameMode === "stadium_5v5" && (
          <Alert variant="info">
            <AlertDescription>
              Stadium 5v5 does not generate Workshop logs — switch to Regular 5v5 or Regular 6v6 to use automatic match tracking &amp; timelines.
            </AlertDescription>
          </Alert>
        )}

        <div className="p-4 app-well flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-heading">
              How to Get Started with Automatic Match Logs
            </h3>
            {!desktopMode && (
              <Badge variant="muted" className="text-[10px]">
                Auto-load runs in Desktop App
              </Badge>
            )}
          </div>

          <ol className="space-y-3 text-xs text-ink-2">
            <li className="p-3 rounded-well bg-paper border border-rule flex flex-col gap-1">
              <div className="font-semibold text-ink">
                1. Enable Workshop logging in Overwatch (one-time setup)
              </div>
              <p className="text-muted leading-relaxed">
                Open Overwatch{" "}
                <span className="text-ink-2 font-medium">
                  Options → Gameplay → Custom Games - Workshop
                </span>{" "}
                and set both{" "}
                <strong className="text-ink">Enable Workshop Inspector</strong> and{" "}
                <strong className="text-ink">Enable Workshop Inspector Log File</strong>{" "}
                to <strong className="text-ok">On</strong>.
              </p>
            </li>

            <li className="p-3 rounded-well bg-paper border border-rule flex flex-col gap-2">
              <div className="font-semibold text-ink">
                2. Load the Custom Game preset for your game mode
              </div>
              <p className="text-muted leading-relaxed">
                In Overwatch, go to{" "}
                <span className="text-ink-2 font-medium">
                  Play → Custom Games → Create → Settings → Import Code
                </span>
                . If you switch game modes (5v5 ↔ 6v6), make sure to load the matching preset for the new mode:
              </p>
              <div className="flex flex-wrap gap-2 pt-0.5">
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => handleCopyPresetCode("Regular 5v5", code5v5)}
                  className="items-center leading-none"
                >
                  <span className="inline-flex items-baseline gap-1 leading-none">
                    <span className="font-sans text-muted">5v5:</span>
                    <span className="font-mono font-bold text-ink">{code5v5}</span>
                  </span>
                  <span
                    className="t-icon-swap size-3 shrink-0"
                    data-state={copiedPreset === code5v5 ? "b" : "a"}
                    aria-hidden="true"
                  >
                    <span className="t-icon" data-icon="a">
                      <Copy className="size-3 text-muted" />
                    </span>
                    <span className="t-icon" data-icon="b">
                      <Check className="size-3 text-ok" />
                    </span>
                  </span>
                </Button>
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => handleCopyPresetCode("Regular 6v6", code6v6)}
                  className="items-center leading-none"
                >
                  <span className="inline-flex items-baseline gap-1 leading-none">
                    <span className="font-sans text-muted">6v6:</span>
                    <span className="font-mono font-bold text-ink">{code6v6}</span>
                  </span>
                  <span
                    className="t-icon-swap size-3 shrink-0"
                    data-state={copiedPreset === code6v6 ? "b" : "a"}
                    aria-hidden="true"
                  >
                    <span className="t-icon" data-icon="a">
                      <Copy className="size-3 text-muted" />
                    </span>
                    <span className="t-icon" data-icon="b">
                      <Check className="size-3 text-ok" />
                    </span>
                  </span>
                </Button>
              </div>
              <p className="text-[11px] text-muted leading-relaxed">
                In the 6v6 preset (<span className="font-mono text-ink-2">{code6v6}</span>), Role Lock is{" "}
                <strong className="text-ink">Off</strong> by default, and you can turn it{" "}
                <strong className="text-ink">On</strong> anytime in Overwatch without breaking log tracking.
              </p>
            </li>

            <li className="p-3 rounded-well bg-paper border border-rule flex flex-col gap-1">
              <div className="font-semibold text-ink">
                3. Play your match — timelines load automatically
              </div>
              <p className="text-muted leading-relaxed">
                No uploads needed. As soon as your match ends, Overwatch writes the log to{" "}
                <span className="font-mono text-ink-2">Documents\Overwatch\Workshop</span>{" "}
                and the app automatically loads your Timeline, Lobby Highlights, Superlatives, Fights, Scoreboard, and winning team.
              </p>
            </li>
          </ol>
        </div>
      </div>
    );
  }

  const team1Stats = parsed.playerStats.filter((s) => s.team === parsed.team1Name);
  const team2Stats = parsed.playerStats.filter((s) => s.team === parsed.team2Name);

  return (
    <div className="flex flex-col gap-4">
      {/* Header + Summary */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold app-display text-heading">
              {parsed.map}
            </h2>
            <Badge variant="muted">{parsed.mode}</Badge>
            {parsed.format && <Badge variant="pink">{parsed.format}</Badge>}
            <Badge variant="default" className="app-measured">
              <Clock className="size-3" aria-hidden="true" />
              {formatMatchClock(parsed.durationSeconds)}
            </Badge>
            {parsed.winner && (
              <Badge
                variant={getTeamBadgeVariant(
                  parsed.winner,
                  parsed.team1Name,
                  parsed.team2Name
                )}
              >
                <Trophy className="size-3" aria-hidden="true" />
                {parsed.winner} Won
              </Badge>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
            <span className="app-measured">
              Kills:{" "}
              <strong className="text-ink">{parsed.team1Name} {parsed.team1Kills}</strong>
              {" – "}
              <strong className="text-ink">{parsed.team2Kills} {parsed.team2Name}</strong>
            </span>
            <span className="app-measured">
              Fights: <strong className="text-ink">{parsed.fights.length}</strong>
            </span>
            <span className="app-measured">
              Ults Used: <strong className="text-ink">{parsed.totalUltsUsed}</strong>
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {sourceName && (
            <Badge variant="muted" className="text-[11px] font-mono hidden md:inline-flex">
              {sourceName}
            </Badge>
          )}
          <Button variant="quiet" size="sm" onClick={handleClear}>
            <Trash2 data-icon="inline-start" aria-hidden="true" />
            <span>Clear</span>
          </Button>
        </div>
      </div>

      {lastAutoDetection && (
        <Alert variant={lastAutoDetection.recorded ? "ok" : "info"}>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {lastAutoDetection.recorded
                ? `Auto-recorded ${lastAutoDetection.winnerLabel} win from ${lastAutoDetection.filename} (${lastAutoDetection.matchedCount}/${lastAutoDetection.totalAppPlayers} roster match${
                    lastAutoDetection.orientation === "flipped" ? ", swapped lobby slots mapped" : ""
                  }).`
                : `Detected ${lastAutoDetection.winnerLabel} win in ${lastAutoDetection.filename} (${lastAutoDetection.matchedCount}/${lastAutoDetection.totalAppPlayers} roster match).`}
            </span>
            <span className="flex items-center gap-2">
              {!lastAutoDetection.recorded && lastAutoDetection.mappedWinningTeam && (
                <Button
                  variant="primary"
                  size="xs"
                  onClick={() => {
                    if (lastAutoDetection.mappedWinningTeam) {
                      recordMatchResult(lastAutoDetection.mappedWinningTeam);
                      dismissAutoDetection();
                    }
                  }}
                >
                  Record {lastAutoDetection.winnerLabel} Win
                </Button>
              )}
              <Button variant="quiet" size="xs" onClick={dismissAutoDetection}>
                Dismiss
              </Button>
            </span>
          </AlertDescription>
        </Alert>
      )}

      {/* Lobby Highlights & Single-Match Awards */}
      <LobbyHighlightsSection parsed={parsed} />
      <MatchAwardsSection
        awards={parsed.awards}
        team1Name={parsed.team1Name}
        team2Name={parsed.team2Name}
      />

      {/* Team Fight Breakdown */}
      {parsed.fights.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-muted uppercase tracking-wide">
              Team Fights ({parsed.fights.length})
            </span>
            {selectedFight && (
              <Button
                variant="link"
                size="xs"
                onClick={() => setSelectedFightId(null)}
              >
                Showing Fight {selectedFight.index} · Show all
              </Button>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {parsed.fights.map((fight) => (
              <FightCard
                key={fight.id}
                fight={fight}
                team1Name={parsed.team1Name}
                team2Name={parsed.team2Name}
                selected={selectedFightId === fight.id}
                onToggle={() =>
                  setSelectedFightId((prev) => (prev === fight.id ? null : fight.id))
                }
              />
            ))}
          </div>
        </div>
      )}

      <Separator />

      {/* Timeline vs Scoreboard Sub-tabs */}
      <Tabs defaultValue="timeline" className="gap-4">
        <TabsList aria-label="Post-match view">
          <TabsTrigger value="timeline" activeVariant="primary" className="py-1.5 text-xs">
            Event Timeline ({filteredEvents.length})
          </TabsTrigger>
          <TabsTrigger value="scoreboard" activeVariant="sky" className="py-1.5 text-xs">
            Scoreboard ({parsed.playerStats.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="timeline" className="flex flex-col gap-3">
          {/* Timeline Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: "All Events" },
                  { id: "kill", label: "Kills" },
                  { id: "ultimate", label: "Ultimates" },
                  { id: "swap", label: "Swaps" },
                  { id: "round", label: "Phases" },
                ] as const
              ).map((cat) => (
                <Button
                  key={cat.id}
                  variant={categoryFilter === cat.id ? "primary" : "secondary"}
                  size="xs"
                  onClick={() => setCategoryFilter(cat.id)}
                >
                  {cat.label}
                </Button>
              ))}
            </div>

            <div className="flex items-center gap-2 ml-auto min-w-[230px]">
              <AppSelect
                value={teamFilter}
                onChange={setTeamFilter}
                options={teamOptions}
                ariaLabel="Filter timeline by team"
              />
              <AppSelect
                value={playerFilter}
                onChange={setPlayerFilter}
                options={playerOptions}
                ariaLabel="Filter timeline by player"
              />
            </div>
          </div>

          {filteredEvents.length === 0 ? (
            <Empty className="py-8">
              <EmptyHeader>
                <EmptyTitle>No matching events</EmptyTitle>
                <EmptyDescription>
                  Adjust the fight, category, team, or player filter to see events.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ol className="relative ml-3 border-l-2 border-rule pl-5 space-y-2.5">
              {filteredEvents.map((event) => {
                const visuals = getEventVisuals(event);
                const Icon = visuals.icon;

                return (
                  <li key={event.id} className="relative">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "absolute -left-[27px] top-2.5 size-3 rounded-pill border-2",
                        visuals.dotClass
                      )}
                    />
                    <div className="p-2.5 app-well flex flex-wrap items-center gap-2">
                      <Badge variant="muted" className="app-measured font-mono text-[11px]">
                        {formatMatchClock(event.matchTime)}
                      </Badge>
                      <Badge variant={visuals.badgeVariant} className="text-[11px]">
                        <Icon className="size-3" aria-hidden="true" />
                        {visuals.label}
                      </Badge>

                      {event.type === "kill" ? (
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink">
                          <Badge
                            variant={getTeamBadgeVariant(
                              event.team,
                              parsed.team1Name,
                              parsed.team2Name
                            )}
                          >
                            {event.player} ({event.hero})
                          </Badge>
                          <span className="text-muted">→</span>
                          <Badge
                            variant={getTeamBadgeVariant(
                              event.victimTeam,
                              parsed.team1Name,
                              parsed.team2Name
                            )}
                          >
                            {event.victim} ({event.victimHero})
                          </Badge>
                          {event.ability && (
                            <span className="text-muted">· {event.ability}</span>
                          )}
                          {event.isCritical && (
                            <Badge variant="amber" className="text-[10px] px-1.5 py-0">
                              <Crosshair className="size-2.5" aria-hidden="true" />
                              CRIT
                            </Badge>
                          )}
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink">
                          {event.team && (
                            <Badge
                              variant={getTeamBadgeVariant(
                                event.team,
                                parsed.team1Name,
                                parsed.team2Name
                              )}
                            >
                              {event.team}
                            </Badge>
                          )}
                          <span>{event.summary}</span>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </TabsContent>

        <TabsContent value="scoreboard" className="flex flex-col gap-4">
          {parsed.playerStats.length === 0 ? (
            <Empty className="py-8">
              <EmptyHeader>
                <EmptyTitle>No end-of-round player stats</EmptyTitle>
                <EmptyDescription>
                  This log did not contain <code>player_stat</code> summary rows.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <>
              <TeamScoreboardCard
                teamName={parsed.team2Name}
                variant="team2"
                rows={team2Stats}
              />
              <TeamScoreboardCard
                teamName={parsed.team1Name}
                variant="team1"
                rows={team1Stats}
              />
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
