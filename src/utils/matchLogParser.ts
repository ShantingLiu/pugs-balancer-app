export type MatchLogEventCategory =
  | "kill"
  | "ultimate"
  | "swap"
  | "round";

export type MatchLogEventType =
  | "match_start"
  | "round_start"
  | "setup_complete"
  | "kill"
  | "ultimate_charged"
  | "ultimate_start"
  | "ultimate_end"
  | "hero_swap"
  | "round_end"
  | "match_end";

export interface MatchTimelineEvent {
  id: string;
  matchTime: number;
  wallTime: string | null;
  type: MatchLogEventType;
  category: MatchLogEventCategory;
  round: number;
  team?: string;
  player?: string;
  hero?: string;
  previousHero?: string;
  victimTeam?: string;
  victim?: string;
  victimHero?: string;
  ability?: string;
  damage?: number;
  isCritical?: boolean;
  isEnvironmental?: boolean;
  ultDuration?: number;
  summary: string;
}

export interface TeamFightSummary {
  id: string;
  index: number;
  round: number;
  startTime: number;
  endTime: number;
  duration: number;
  team1Kills: number;
  team2Kills: number;
  winner: string | null;
  firstBlood: MatchTimelineEvent | null;
  ultimates: MatchTimelineEvent[];
  events: MatchTimelineEvent[];
}

export interface PlayerMatchStat {
  round: number;
  team: string;
  player: string;
  hero: string;
  role: string | null;
  extraMetric: number | null;
  eliminations: number;
  finalBlows: number;
  deaths: number;
  allDamage: number;
  barrierDamage: number;
  heroDamage: number;
  healingDealt: number;
  healingReceived: number;
  selfHealing: number;
  damageTaken: number;
  damageBlocked: number;
  defensiveAssists: number;
  offensiveAssists: number;
  ultimatesEarned: number;
  ultimatesUsed: number;
  multikillBest: number;
  multikills: number;
  soloKills: number;
  objectiveKills: number;
  criticalHits: number;
  criticalAccuracy: number;
  scopedAccuracy: number;
  scopedCritAccuracy: number;
  scopedCritKills: number;
  shotsFired: number;
  shotsHit: number;
  shotsMissed: number;
  scopedShotsFired: number;
  scopedShotsHit: number;
  weaponAccuracy: number;
  timePlayed: number;
}

export interface MatchNemesis {
  attacker: string;
  attackerHero: string;
  attackerTeam?: string;
  victim: string;
  victimHero: string;
  victimTeam?: string;
  kills: number;
}

export interface DynamicDuo {
  attacker: string;
  assister: string;
  team?: string;
  syncedKills: number;
}

export interface HeldUltimate {
  player: string;
  hero: string;
  team?: string;
  chargedAt: number;
}

export interface LobbyOverviewStats {
  totalHeroDamage: number;
  totalBarrierDamage: number;
  totalHealingDealt: number;
  totalDamageBlocked: number;
  totalCritHits: number;
  totalSwaps: number;
  team1Swaps: number;
  team2Swaps: number;
  firstBlood: MatchTimelineEvent | null;
  firstBloodFightWon: boolean | null;
  fastestWipe: TeamFightSummary | null;
  deadliestAbility: { ability: string; kills: number } | null;
  nemesis: MatchNemesis | null;
  dynamicDuo: DynamicDuo | null;
  heldUltimates: HeldUltimate[];
}

export interface MatchAward {
  id: string;
  title: string;
  subtitle: string;
  player: string;
  team: string;
  heroes: string[];
  valueLabel: string;
  tone: "pink" | "sky" | "amber" | "emerald" | "purple" | "bad";
}

export interface ParsedMatchLog {
  map: string;
  mode: string;
  format: string | null;
  team1Name: string;
  team2Name: string;
  winner: string | null;
  durationSeconds: number;
  rounds: number;
  totalKills: number;
  team1Kills: number;
  team2Kills: number;
  totalUltsUsed: number;
  players: string[];
  timeline: MatchTimelineEvent[];
  fights: TeamFightSummary[];
  playerStats: PlayerMatchStat[];
  lobbyStats: LobbyOverviewStats;
  awards: MatchAward[];
}

/** Format match seconds as m:ss (e.g. 204.07 -> "3:24"). */
export function formatMatchClock(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function toNumber(value: string | undefined, fallback = 0): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toBooleanFlag(value: string | undefined): boolean {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return normalized === "true" || normalized === "1" || normalized === "yes";
}

function stripWallTimestamp(line: string): {
  wallTime: string | null;
  payload: string;
} {
  const match = line.trim().match(/^\[([^\]]+)\]\s*,?\s*(.*)$/);
  if (!match) {
    return { wallTime: null, payload: line.trim() };
  }
  return { wallTime: match[1], payload: match[2].trim() };
}

function splitRowFields(payload: string): string[] {
  return payload.split(",").map((part) => part.trim());
}

/** Group kill and ultimate_start bursts separated by <= gapSeconds into team fights. */
function detectTeamFights(
  events: MatchTimelineEvent[],
  team1Name: string,
  team2Name: string,
  gapSeconds = 14
): TeamFightSummary[] {
  const combatEvents = events.filter(
    (e) => e.type === "kill" || e.type === "ultimate_start"
  );
  if (combatEvents.length === 0) return [];

  const fights: TeamFightSummary[] = [];
  let currentEvents: MatchTimelineEvent[] = [];
  let currentRound = combatEvents[0].round;

  const flushFight = () => {
    if (currentEvents.length === 0) return;
    const kills = currentEvents.filter((e) => e.type === "kill");
    const ultimates = currentEvents.filter((e) => e.type === "ultimate_start");
    // Require at least 2 combat interactions or 1 kill+ult to treat as a team fight;
    // still surface isolated single kills when they are the only action in that window.
    const startTime = currentEvents[0].matchTime;
    const endTime = currentEvents[currentEvents.length - 1].matchTime;
    const team1Kills = kills.filter((k) => k.team === team1Name).length;
    const team2Kills = kills.filter((k) => k.team === team2Name).length;

    let winner: string | null = null;
    if (team1Kills > team2Kills) winner = team1Name;
    else if (team2Kills > team1Kills) winner = team2Name;
    else if (kills.length > 0) winner = "Even";

    fights.push({
      id: `fight-${fights.length + 1}`,
      index: fights.length + 1,
      round: currentRound,
      startTime,
      endTime,
      duration: Math.max(0, endTime - startTime),
      team1Kills,
      team2Kills,
      winner,
      firstBlood: kills[0] ?? null,
      ultimates,
      events: currentEvents,
    });
    currentEvents = [];
  };

  for (const event of combatEvents) {
    const prev = currentEvents[currentEvents.length - 1];
    if (
      prev &&
      (event.round !== currentRound || event.matchTime - prev.matchTime > gapSeconds)
    ) {
      flushFight();
      currentRound = event.round;
    }
    currentEvents.push(event);
  }
  flushFight();

  return fights;
}

function buildLobbyOverviewStats(
  timeline: MatchTimelineEvent[],
  fights: TeamFightSummary[],
  playerStats: PlayerMatchStat[],
  assistEvents: Array<{ matchTime: number; round: number; team?: string; player: string }>,
  team1Name: string,
  team2Name: string
): LobbyOverviewStats {
  const killEvents = timeline.filter((e) => e.type === "kill");
  const swapEvents = timeline.filter((e) => e.type === "hero_swap");

  const firstBlood = killEvents[0] ?? null;
  const firstFight = fights[0] ?? null;
  const firstBloodFightWon =
    firstBlood && firstFight && firstFight.winner && firstFight.winner !== "Even"
      ? firstBlood.team === firstFight.winner
      : null;

  const decisiveFights = fights.filter(
    (f) => f.team1Kills + f.team2Kills >= 3 && f.duration > 0
  );
  const fastestWipe =
    decisiveFights.length > 0
      ? [...decisiveFights].sort((a, b) => a.duration - b.duration)[0]
      : null;

  // Most frequent kill ability
  const abilityCounts = new Map<string, number>();
  for (const k of killEvents) {
    if (!k.ability) continue;
    abilityCounts.set(k.ability, (abilityCounts.get(k.ability) ?? 0) + 1);
  }
  let deadliestAbility: { ability: string; kills: number } | null = null;
  for (const [ability, kills] of abilityCounts.entries()) {
    if (!deadliestAbility || kills > deadliestAbility.kills) {
      deadliestAbility = { ability, kills };
    }
  }

  // Match Nemesis (1v1 most eliminations)
  const nemesisCounts = new Map<string, MatchNemesis>();
  for (const k of killEvents) {
    if (!k.player || !k.victim) continue;
    const key = `${k.team ?? ""}:${k.player}->${k.victimTeam ?? ""}:${k.victim}`;
    const existing = nemesisCounts.get(key);
    if (existing) {
      existing.kills += 1;
    } else {
      nemesisCounts.set(key, {
        attacker: k.player,
        attackerHero: k.hero ?? "",
        attackerTeam: k.team,
        victim: k.victim,
        victimHero: k.victimHero ?? "",
        victimTeam: k.victimTeam,
        kills: 1,
      });
    }
  }
  const topNemesis = [...nemesisCounts.values()].sort((a, b) => b.kills - a.kills)[0];
  const nemesis = topNemesis && topNemesis.kills >= 2 ? topNemesis : null;

  // Dynamic Duo: assists firing <= 0.6s after a teammate's kill
  const duoCounts = new Map<string, DynamicDuo>();
  for (const k of killEvents) {
    if (!k.player || !k.team) continue;
    const seenAssisters = new Set<string>();
    for (const a of assistEvents) {
      if (
        a.round === k.round &&
        a.team === k.team &&
        a.player !== k.player &&
        a.matchTime >= k.matchTime - 0.1 &&
        a.matchTime - k.matchTime <= 0.6 &&
        !seenAssisters.has(a.player)
      ) {
        seenAssisters.add(a.player);
        const key = `${k.team}:${k.player}+${a.player}`;
        const existing = duoCounts.get(key);
        if (existing) {
          existing.syncedKills += 1;
        } else {
          duoCounts.set(key, {
            attacker: k.player,
            assister: a.player,
            team: k.team,
            syncedKills: 1,
          });
        }
      }
    }
  }
  const topDuo = [...duoCounts.values()].sort(
    (a, b) => b.syncedKills - a.syncedKills
  )[0];
  const dynamicDuo = topDuo && topDuo.syncedKills >= 2 ? topDuo : null;

  // Un-used charged ultimates ("Saving Q for next game")
  const pendingUltByKey = new Map<string, HeldUltimate>();
  for (const event of timeline) {
    if (!event.player) continue;
    const key = `${event.round}:${event.team ?? ""}:${event.player}`;
    if (event.type === "ultimate_charged") {
      pendingUltByKey.set(key, {
        player: event.player,
        hero: event.hero ?? "",
        team: event.team,
        chargedAt: event.matchTime,
      });
    } else if (event.type === "ultimate_start") {
      pendingUltByKey.delete(key);
    }
  }

  return {
    totalHeroDamage: playerStats.reduce((sum, s) => sum + s.heroDamage, 0),
    totalBarrierDamage: playerStats.reduce((sum, s) => sum + s.barrierDamage, 0),
    totalHealingDealt: playerStats.reduce((sum, s) => sum + s.healingDealt, 0),
    totalDamageBlocked: playerStats.reduce((sum, s) => sum + s.damageBlocked, 0),
    totalCritHits: playerStats.reduce((sum, s) => sum + s.criticalHits, 0),
    totalSwaps: swapEvents.length,
    team1Swaps: swapEvents.filter((s) => s.team === team1Name).length,
    team2Swaps: swapEvents.filter((s) => s.team === team2Name).length,
    firstBlood,
    firstBloodFightWon,
    fastestWipe,
    deadliestAbility,
    nemesis,
    dynamicDuo,
    heldUltimates: Array.from(pendingUltByKey.values()),
  };
}

function buildMatchAwards(playerStats: PlayerMatchStat[]): MatchAward[] {
  if (playerStats.length === 0) return [];

  interface AggregatedPlayer {
    player: string;
    team: string;
    heroes: string[];
    eliminations: number;
    finalBlows: number;
    deaths: number;
    heroDamage: number;
    barrierDamage: number;
    healingDealt: number;
    damageTaken: number;
    damageBlocked: number;
    assists: number;
    criticalHits: number;
    soloKills: number;
  }

  const byPlayer = new Map<string, AggregatedPlayer>();
  for (const s of playerStats) {
    const key = `${s.team}:${s.player}`;
    const existing = byPlayer.get(key);
    if (existing) {
      if (!existing.heroes.includes(s.hero)) existing.heroes.push(s.hero);
      existing.eliminations += s.eliminations;
      existing.finalBlows += s.finalBlows;
      existing.deaths += s.deaths;
      existing.heroDamage += s.heroDamage;
      existing.barrierDamage += s.barrierDamage;
      existing.healingDealt += s.healingDealt;
      existing.damageTaken += s.damageTaken;
      existing.damageBlocked += s.damageBlocked;
      existing.assists += s.defensiveAssists + s.offensiveAssists;
      existing.criticalHits += s.criticalHits;
      existing.soloKills += s.soloKills;
    } else {
      byPlayer.set(key, {
        player: s.player,
        team: s.team,
        heroes: [s.hero],
        eliminations: s.eliminations,
        finalBlows: s.finalBlows,
        deaths: s.deaths,
        heroDamage: s.heroDamage,
        barrierDamage: s.barrierDamage,
        healingDealt: s.healingDealt,
        damageTaken: s.damageTaken,
        damageBlocked: s.damageBlocked,
        assists: s.defensiveAssists + s.offensiveAssists,
        criticalHits: s.criticalHits,
        soloKills: s.soloKills,
      });
    }
  }

  const players = Array.from(byPlayer.values());
  const awards: MatchAward[] = [];

  const mvpScore = (p: AggregatedPlayer) =>
    p.finalBlows * 120 +
    Math.max(0, p.eliminations - p.finalBlows) * 40 +
    p.assists * 35 +
    p.heroDamage * 0.08 +
    p.healingDealt * 0.1 +
    p.damageBlocked * 0.04 -
    p.deaths * 80;

  const topMvp = [...players].sort((a, b) => mvpScore(b) - mvpScore(a))[0];
  if (topMvp && mvpScore(topMvp) > 0) {
    awards.push({
      id: "mvp",
      title: "Match MVP",
      subtitle: `${topMvp.eliminations}E / ${topMvp.finalBlows}FB / ${topMvp.deaths}D`,
      player: topMvp.player,
      team: topMvp.team,
      heroes: topMvp.heroes,
      valueLabel: `${Math.round(topMvp.heroDamage).toLocaleString()} dmg`,
      tone: "amber",
    });
  }

  const topFinisher = [...players].sort((a, b) => b.finalBlows - a.finalBlows)[0];
  if (topFinisher && topFinisher.finalBlows >= 2) {
    awards.push({
      id: "finisher",
      title: "Cleanup Crew",
      subtitle: "Most final blows",
      player: topFinisher.player,
      team: topFinisher.team,
      heroes: topFinisher.heroes,
      valueLabel: `${topFinisher.finalBlows} Final Blows`,
      tone: "pink",
    });
  }

  const topHeadhunter = [...players].sort(
    (a, b) => b.criticalHits - a.criticalHits
  )[0];
  if (topHeadhunter && topHeadhunter.criticalHits >= 3) {
    awards.push({
      id: "headhunter",
      title: "Headhunter",
      subtitle: "Precision aim",
      player: topHeadhunter.player,
      team: topHeadhunter.team,
      heroes: topHeadhunter.heroes,
      valueLabel: `${topHeadhunter.criticalHits} Crits`,
      tone: "purple",
    });
  }

  const topEnabler = [...players].sort((a, b) => b.assists - a.assists)[0];
  if (topEnabler && topEnabler.assists >= 3) {
    awards.push({
      id: "enabler",
      title: "Secret Carry",
      subtitle: "Offensive + defensive assists",
      player: topEnabler.player,
      team: topEnabler.team,
      heroes: topEnabler.heroes,
      valueLabel: `${topEnabler.assists} Assists`,
      tone: "emerald",
    });
  }

  const topShredder = [...players].sort(
    (a, b) => b.barrierDamage - a.barrierDamage
  )[0];
  if (topShredder && topShredder.barrierDamage >= 200) {
    awards.push({
      id: "shredder",
      title: "Shield Shredder",
      subtitle: "Most barrier damage",
      player: topShredder.player,
      team: topShredder.team,
      heroes: topShredder.heroes,
      valueLabel: `${Math.round(topShredder.barrierDamage).toLocaleString()} barrier`,
      tone: "sky",
    });
  }

  const raidBoss = [...players]
    .filter((p) => p.eliminations >= 1 || p.damageBlocked >= 500)
    .sort((a, b) => {
      if (a.deaths !== b.deaths) return a.deaths - b.deaths;
      return b.damageBlocked + b.damageTaken - (a.damageBlocked + a.damageTaken);
    })[0];
  if (raidBoss && raidBoss.deaths <= 1) {
    awards.push({
      id: "raid-boss",
      title: "Unkillable",
      subtitle:
        raidBoss.deaths === 0 ? "Zero deaths all match" : "Hardest to bring down",
      player: raidBoss.player,
      team: raidBoss.team,
      heroes: raidBoss.heroes,
      valueLabel: `${raidBoss.deaths} Deaths`,
      tone: "emerald",
    });
  }

  const bulletMagnet = [...players].sort((a, b) => {
    if (b.deaths !== a.deaths) return b.deaths - a.deaths;
    return b.damageTaken - a.damageTaken;
  })[0];
  if (bulletMagnet && bulletMagnet.deaths >= 2) {
    awards.push({
      id: "bullet-magnet",
      title: "Target Dummy",
      subtitle: `${Math.round(bulletMagnet.damageTaken).toLocaleString()} dmg taken`,
      player: bulletMagnet.player,
      team: bulletMagnet.team,
      heroes: bulletMagnet.heroes,
      valueLabel: `${bulletMagnet.deaths} Deaths`,
      tone: "bad",
    });
  }

  return awards;
}

/**
 * Slice a Workshop log down to the most recent match (from the last `match_start`,
 * including an adjacent preceding `pug_config` row if present), so multiple games
 * appended into the same Overwatch log file never bleed into one another.
 */
export function extractLatestMatchLog(rawLog: string): string {
  const lines = rawLog
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let lastMatchStartIdx = -1;
  for (let i = 0; i < lines.length; i++) {
    const { payload } = stripWallTimestamp(lines[i]);
    if (payload.startsWith("match_start,") || payload === "match_start") {
      lastMatchStartIdx = i;
    }
  }

  if (lastMatchStartIdx <= 0) {
    return lines.join("\n");
  }

  // Keep a `pug_config` line if Overwatch emitted it immediately before `match_start`
  let sliceStart = lastMatchStartIdx;
  if (lastMatchStartIdx > 0) {
    const { payload: prevPayload } = stripWallTimestamp(lines[lastMatchStartIdx - 1]);
    if (prevPayload.startsWith("pug_config,") || prevPayload === "pug_config") {
      sliceStart = lastMatchStartIdx - 1;
    }
  }

  return lines.slice(sliceStart).join("\n");
}

/**
 * Parse an Overwatch Workshop / ScrimTime-style PUG match log into a structured
 * timeline, detected team fights, and post-match scoreboard.
 */
export function parseMatchLog(rawLog: string): ParsedMatchLog {
  const lines = extractLatestMatchLog(rawLog)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  let map = "Unknown Map";
  let mode = "Unknown Mode";
  let format: string | null = null;
  let team1Name = "Team 1";
  let team2Name = "Team 2";
  let winner: string | null = null;
  let maxTime = 0;
  let currentRound = 1;
  let totalRounds = 1;

  const playerSet = new Set<string>();
  const lastHeroByPlayer = new Map<string, string>();
  const activeUltStartByKey = new Map<string, MatchTimelineEvent>();
  const timeline: MatchTimelineEvent[] = [];
  const assistEvents: Array<{
    matchTime: number;
    round: number;
    team?: string;
    player: string;
  }> = [];
  const playerStats: PlayerMatchStat[] = [];
  const extraByKey = new Map<string, { role: string | null; extraMetric: number | null }>();

  let eventSeq = 0;
  const nextId = (prefix: string) => `${prefix}-${++eventSeq}`;

  for (const rawLine of lines) {
    const { wallTime, payload } = stripWallTimestamp(rawLine);
    if (!payload) continue;

    const fields = splitRowFields(payload);
    const eventType = fields[0];
    if (!eventType) continue;

    if (eventType === "pug_config") {
      const configParts = fields.slice(1).filter(Boolean);
      format = configParts.length > 0 ? configParts.join(" · ") : null;
      continue;
    }

    const matchTime = toNumber(fields[1], 0);
    if (matchTime > maxTime) maxTime = matchTime;

    switch (eventType) {
      case "match_start": {
        map = fields[2] || map;
        mode = fields[3] || mode;
        team1Name = fields[4] || team1Name;
        team2Name = fields[5] || team2Name;
        timeline.push({
          id: nextId("match-start"),
          matchTime,
          wallTime,
          type: "match_start",
          category: "round",
          round: currentRound,
          summary: `${map} (${mode}) started — ${team1Name} vs ${team2Name}`,
        });
        break;
      }

      case "player_join": {
        const player = fields[3];
        if (player && !player.startsWith("Entity ")) {
          playerSet.add(player);
        }
        break;
      }

      case "round_start": {
        currentRound = Math.max(1, Math.round(toNumber(fields[2], currentRound)));
        totalRounds = Math.max(totalRounds, currentRound);
        const startTeam = fields[3];
        timeline.push({
          id: nextId("round-start"),
          matchTime,
          wallTime,
          type: "round_start",
          category: "round",
          round: currentRound,
          team: startTeam,
          summary: `Round ${currentRound} started`,
        });
        break;
      }

      case "setup_complete": {
        const round = Math.max(1, Math.round(toNumber(fields[2], currentRound)));
        timeline.push({
          id: nextId("setup"),
          matchTime,
          wallTime,
          type: "setup_complete",
          category: "round",
          round,
          summary: `Round ${round} setup complete — doors open`,
        });
        break;
      }

      case "hero_spawn":
      case "hero_swap": {
        const team = fields[2] || undefined;
        const player = fields[3] || undefined;
        const hero = fields[4] || undefined;
        if (!player || !hero) break;

        playerSet.add(player);
        const playerKey = `${team ?? ""}:${player}`;
        const prevHero = lastHeroByPlayer.get(playerKey);
        lastHeroByPlayer.set(playerKey, hero);

        if ((eventType === "hero_swap" || (prevHero && prevHero !== hero))) {
          timeline.push({
            id: nextId("swap"),
            matchTime,
            wallTime,
            type: "hero_swap",
            category: "swap",
            round: currentRound,
            team,
            player,
            hero,
            previousHero: prevHero ?? fields[5],
            summary: prevHero
              ? `${player} swapped from ${prevHero} to ${hero}`
              : `${player} swapped to ${hero}`,
          });
        }
        break;
      }

      // Overwatch's Inspector filter masks "kill" as "****".
      case "kill":
      case "****": {
        const attackerTeam = fields[2] || undefined;
        const attacker = fields[3] || "Unknown";
        const attackerHero = fields[4] || "Unknown";
        const victimTeam = fields[5] || undefined;
        const victim = fields[6] || "Unknown";
        const victimHero = fields[7] || "Unknown";
        const ability = fields[8] || undefined;
        const damage = fields[9] !== undefined ? toNumber(fields[9], 0) : undefined;
        const isCritical = toBooleanFlag(fields[10]);
        const isEnvironmental = toBooleanFlag(fields[11]);

        if (attacker !== "Unknown") playerSet.add(attacker);
        if (victim !== "Unknown") playerSet.add(victim);

        const critSuffix = isCritical ? " (Crit)" : "";
        const abilityPart = ability ? ` via ${ability}` : "";
        timeline.push({
          id: nextId("kill"),
          matchTime,
          wallTime,
          type: "kill",
          category: "kill",
          round: currentRound,
          team: attackerTeam,
          player: attacker,
          hero: attackerHero,
          victimTeam,
          victim,
          victimHero,
          ability,
          damage,
          isCritical,
          isEnvironmental,
          summary: `${attacker} (${attackerHero}) eliminated ${victim} (${victimHero})${abilityPart}${critSuffix}`,
        });
        break;
      }

      case "offensive_assist":
      case "defensive_assist": {
        const team = fields[2] || undefined;
        const player = fields[3];
        if (player) {
          assistEvents.push({ matchTime, round: currentRound, team, player });
        }
        break;
      }

      case "ultimate_charged": {
        const team = fields[2] || undefined;
        const player = fields[3] || "Unknown";
        const hero = fields[4] || "Unknown";
        playerSet.add(player);
        timeline.push({
          id: nextId("ult-ready"),
          matchTime,
          wallTime,
          type: "ultimate_charged",
          category: "ultimate",
          round: currentRound,
          team,
          player,
          hero,
          summary: `${player} (${hero}) charged Ultimate`,
        });
        break;
      }

      case "ultimate_start": {
        const team = fields[2] || undefined;
        const player = fields[3] || "Unknown";
        const hero = fields[4] || "Unknown";
        const ultKey = `${team ?? ""}:${player}:${hero}`;
        playerSet.add(player);
        const event: MatchTimelineEvent = {
          id: nextId("ult-start"),
          matchTime,
          wallTime,
          type: "ultimate_start",
          category: "ultimate",
          round: currentRound,
          team,
          player,
          hero,
          summary: `${player} (${hero}) used Ultimate`,
        };
        activeUltStartByKey.set(ultKey, event);
        timeline.push(event);
        break;
      }

      case "ultimate_end": {
        const team = fields[2] || undefined;
        const player = fields[3] || "Unknown";
        const hero = fields[4] || "Unknown";
        const ultKey = `${team ?? ""}:${player}:${hero}`;
        const started = activeUltStartByKey.get(ultKey);
        const ultDuration = started
          ? Math.max(0, Number((matchTime - started.matchTime).toFixed(2)))
          : undefined;
        if (started && ultDuration !== undefined) {
          started.ultDuration = ultDuration;
        }
        activeUltStartByKey.delete(ultKey);
        timeline.push({
          id: nextId("ult-end"),
          matchTime,
          wallTime,
          type: "ultimate_end",
          category: "ultimate",
          round: currentRound,
          team,
          player,
          hero,
          ultDuration,
          summary:
            ultDuration !== undefined
              ? `${player} (${hero}) Ultimate ended (${ultDuration.toFixed(1)}s)`
              : `${player} (${hero}) Ultimate ended`,
        });
        break;
      }

      case "round_end": {
        const round = Math.max(1, Math.round(toNumber(fields[2], currentRound)));
        const roundWinner = fields[3] || undefined;
        if (roundWinner) winner = roundWinner;
        timeline.push({
          id: nextId("round-end"),
          matchTime,
          wallTime,
          type: "round_end",
          category: "round",
          round,
          team: roundWinner,
          summary: roundWinner
            ? `Round ${round} ended — ${roundWinner} wins`
            : `Round ${round} ended`,
        });
        break;
      }

      case "match_end": {
        const round = Math.max(1, Math.round(toNumber(fields[2], currentRound)));
        timeline.push({
          id: nextId("match-end"),
          matchTime,
          wallTime,
          type: "match_end",
          category: "round",
          round,
          team: winner ?? undefined,
          summary: winner
            ? `Match ended at ${formatMatchClock(matchTime)} — ${winner} wins`
            : `Match ended at ${formatMatchClock(matchTime)}`,
        });
        break;
      }

      case "player_stat": {
        const round = Math.max(1, Math.round(toNumber(fields[2], currentRound)));
        const team = fields[3] || "";
        const player = fields[4] || "";
        const hero = fields[5] || "";
        if (!player || !hero) break;
        playerSet.add(player);

        playerStats.push({
          round,
          team,
          player,
          hero,
          role: null,
          extraMetric: null,
          eliminations: toNumber(fields[6]),
          finalBlows: toNumber(fields[7]),
          deaths: toNumber(fields[8]),
          allDamage: toNumber(fields[9]),
          barrierDamage: toNumber(fields[10]),
          heroDamage: toNumber(fields[11]),
          healingDealt: toNumber(fields[12]),
          healingReceived: toNumber(fields[13]),
          selfHealing: toNumber(fields[14]),
          damageTaken: toNumber(fields[15]),
          damageBlocked: toNumber(fields[16]),
          defensiveAssists: toNumber(fields[17]),
          offensiveAssists: toNumber(fields[18]),
          ultimatesEarned: toNumber(fields[19]),
          ultimatesUsed: toNumber(fields[20]),
          multikillBest: toNumber(fields[21]),
          multikills: toNumber(fields[22]),
          soloKills: toNumber(fields[23]),
          objectiveKills: toNumber(fields[24]),
          criticalHits: toNumber(fields[27]),
          criticalAccuracy: toNumber(fields[28]),
          scopedAccuracy: toNumber(fields[29]),
          scopedCritAccuracy: toNumber(fields[30]),
          scopedCritKills: toNumber(fields[31]),
          shotsFired: toNumber(fields[32]),
          shotsHit: toNumber(fields[33]),
          shotsMissed: toNumber(fields[34]),
          scopedShotsFired: toNumber(fields[35]),
          scopedShotsHit: toNumber(fields[36]),
          weaponAccuracy: toNumber(fields[37]),
          timePlayed: toNumber(fields[38]),
        });
        break;
      }

      case "pug_player_extra": {
        const round = Math.max(1, Math.round(toNumber(fields[2], currentRound)));
        const team = fields[3] || "";
        const player = fields[4] || "";
        const hero = fields[5] || "";
        const role = fields[6] || null;
        const extraMetric = fields[7] !== undefined ? toNumber(fields[7], 0) : null;
        extraByKey.set(`${round}:${team}:${player}:${hero}`, {
          role,
          extraMetric,
        });
        break;
      }

      default:
        break;
    }
  }

  for (const stat of playerStats) {
    const extra = extraByKey.get(
      `${stat.round}:${stat.team}:${stat.player}:${stat.hero}`
    );
    if (extra) {
      stat.role = extra.role;
      stat.extraMetric = extra.extraMetric;
    }
  }

  timeline.sort((a, b) => a.matchTime - b.matchTime);
  const fights = detectTeamFights(timeline, team1Name, team2Name);

  const killEvents = timeline.filter((e) => e.type === "kill");
  const team1Kills = killEvents.filter((e) => e.team === team1Name).length;
  const team2Kills = killEvents.filter((e) => e.team === team2Name).length;
  const totalUltsUsed = timeline.filter((e) => e.type === "ultimate_start").length;
  const lobbyStats = buildLobbyOverviewStats(
    timeline,
    fights,
    playerStats,
    assistEvents,
    team1Name,
    team2Name
  );
  const awards = buildMatchAwards(playerStats);

  return {
    map,
    mode,
    format,
    team1Name,
    team2Name,
    winner,
    durationSeconds: maxTime,
    rounds: totalRounds,
    totalKills: killEvents.length,
    team1Kills,
    team2Kills,
    totalUltsUsed,
    players: Array.from(playerSet).sort((a, b) => a.localeCompare(b)),
    timeline,
    fights,
    playerStats,
    lobbyStats,
    awards,
  };
}
