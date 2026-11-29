import { describe, it, expect } from "vitest";
import { formatMatchClock, parseMatchLog } from "@utils/matchLogParser";

const COLOSSEO_SAMPLE = `[00:00:00] ,match_start,0,Colosseo,Push,Team 1,Team 2
[00:00:00] ,pug_config,5v5
[00:00:00] ,player_join,0,Team 2,Swoo
[00:00:01] ,player_join,0,Team 2,Doppelgänger
[00:00:00] ,hero_spawn,0,Team 1,Mercy,Baptiste,0,0
[00:00:43] ,round_start,0,1,Team 2,0,0,0
[00:01:08] ,setup_complete,0,1,599.99
[00:01:42] ,****,33.90,Team 2,Doppelgänger,Cassidy,Team 1,Junkrat,Junkrat,Primary Fire,51.27,0,0
[00:01:43] ,****,35.55,Team 2,Doppelgänger,Cassidy,Team 1,Winston,Winston,Primary Fire,27.55,True,0
[00:01:50] ,****,42.10,Team 2,Swoo,Kiriko,Team 1,Torbjörn,Torbjörn,Secondary Fire,9.15,True,0
[00:02:10] ,hero_spawn,80.00,Team 1,Mercy,Mercy,0,0
[00:03:07] ,ultimate_charged,119.66,Team 2,Swoo,Kiriko,0,1
[00:03:10] ,ultimate_start,122.78,Team 2,Swoo,Kiriko,0,1
[00:03:18] ,****,130.06,Team 2,Swoo,Kiriko,Team 1,Torbjörn,Torbjörn,Secondary Fire,48.11,True,0
[00:03:20] ,****,131.87,Team 2,Doppelgänger,Cassidy,Team 1,Kiriko,Kiriko,Primary Fire,132.44,True,0
[00:03:22] ,ultimate_end,133.95,Team 2,Swoo,Kiriko,0,1
[00:04:32] ,round_end,204.07,1,Team 2,0,0,0,0,0,395.96
[00:04:32] ,player_stat,204.07,1,Team 2,Doppelgänger,Cassidy,17,12,0,5275.12,1072.20,3716.44,0,84.55,0,96.16,0,0,0,1,0,4,4,1,17,0,0,5,0.07,0,0,0,143,73,49,0,0,0.60,204.07
[00:04:32] ,pug_player_extra,204.07,1,Team 2,Doppelgänger,Cassidy,Damage,0
[00:04:32] ,player_stat,204.07,1,Team 2,Swoo,Kiriko,19,11,0,6782.68,1860,4862.68,554.54,128.03,0,257.70,0,12,2,1,2,4,4,2,17,0,0,17,0.22,0,0,0,187,79,75,0,0,0.51,204.07
[00:04:32] ,pug_player_extra,204.07,1,Team 2,Swoo,Kiriko,Support,426.51
[00:04:32] ,match_end,204.07,1,0,0`;

describe("matchLogParser", () => {
  it("formats match clock timestamps cleanly", () => {
    expect(formatMatchClock(0)).toBe("0:00");
    expect(formatMatchClock(33.9)).toBe("0:33");
    expect(formatMatchClock(204.07)).toBe("3:24");
  });

  it("decodes match metadata, masked kills (****), hero swaps, and ult durations", () => {
    const parsed = parseMatchLog(COLOSSEO_SAMPLE);

    expect(parsed.map).toBe("Colosseo");
    expect(parsed.mode).toBe("Push");
    expect(parsed.format).toBe("5v5");
    expect(parsed.winner).toBe("Team 2");
    expect(parsed.durationSeconds).toBeCloseTo(204.07);
    expect(parsed.totalKills).toBe(5);
    expect(parsed.team2Kills).toBe(5);
    expect(parsed.team1Kills).toBe(0);
    expect(parsed.totalUltsUsed).toBe(1);

    const ultStart = parsed.timeline.find((e) => e.type === "ultimate_start");
    expect(ultStart?.player).toBe("Swoo");
    expect(ultStart?.ultDuration).toBeCloseTo(11.17, 2);

    const swap = parsed.timeline.find((e) => e.type === "hero_swap");
    expect(swap).toBeDefined();
    expect(swap?.player).toBe("Mercy");
    expect(swap?.previousHero).toBe("Baptiste");
    expect(swap?.hero).toBe("Mercy");

    const critKill = parsed.timeline.find(
      (e) => e.type === "kill" && e.victim === "Winston"
    );
    expect(critKill?.isCritical).toBe(true);
    expect(critKill?.ability).toBe("Primary Fire");
  });

  it("clusters combat events into team fights and pairs pug_player_extra stats", () => {
    const parsed = parseMatchLog(COLOSSEO_SAMPLE);

    expect(parsed.fights).toHaveLength(2);
    expect(parsed.fights[0].team2Kills).toBe(3);
    expect(parsed.fights[0].winner).toBe("Team 2");
    expect(parsed.fights[0].firstBlood?.player).toBe("Doppelgänger");

    expect(parsed.fights[1].team2Kills).toBe(2);
    expect(parsed.fights[1].ultimates).toHaveLength(1);
    expect(parsed.fights[1].ultimates[0].player).toBe("Swoo");

    expect(parsed.playerStats).toHaveLength(2);
    const swoo = parsed.playerStats.find((s) => s.player === "Swoo");
    expect(swoo?.role).toBe("Support");
    expect(swoo?.extraMetric).toBeCloseTo(426.51);
    expect(swoo?.heroDamage).toBeCloseTo(4862.68);
    expect(swoo?.healingDealt).toBeCloseTo(554.54);
  });

  it("computes lobby overview stats, held ultimates, dynamic duos, and match awards", () => {
    const richLog = `${COLOSSEO_SAMPLE.replace(
      "[00:03:07] ,ultimate_charged,119.66,Team 2,Swoo,Kiriko,0,1",
      "[00:03:06] ,ultimate_charged,118.97,Team 2,Doppelgänger,Cassidy,0,1\n[00:03:07] ,ultimate_charged,119.66,Team 2,Swoo,Kiriko,0,1"
    )}
[00:03:20] ,offensive_assist,132.11,Team 2,Swoo,Kiriko,0
[00:03:21] ,****,132.50,Team 2,Doppelgänger,Cassidy,Team 1,Winston,Winston,Primary Fire,50,0,0
[00:03:21] ,defensive_assist,132.70,Team 2,Swoo,Kiriko,0`;

    const parsed = parseMatchLog(richLog);

    expect(parsed.lobbyStats.firstBlood?.player).toBe("Doppelgänger");
    expect(parsed.lobbyStats.firstBloodFightWon).toBe(true);
    expect(parsed.lobbyStats.fastestWipe?.index).toBe(1);
    expect(parsed.lobbyStats.heldUltimates).toHaveLength(1);
    expect(parsed.lobbyStats.heldUltimates[0].player).toBe("Doppelgänger");
    expect(parsed.lobbyStats.nemesis?.attacker).toBe("Doppelgänger");
    expect(parsed.lobbyStats.nemesis?.victim).toBe("Winston");
    expect(parsed.lobbyStats.nemesis?.kills).toBe(2);
    expect(parsed.lobbyStats.dynamicDuo?.attacker).toBe("Doppelgänger");
    expect(parsed.lobbyStats.dynamicDuo?.assister).toBe("Swoo");
    expect(parsed.lobbyStats.dynamicDuo?.syncedKills).toBe(2);

    const awardTitles = parsed.awards.map((a) => a.title);
    expect(awardTitles).toContain("Match MVP");
    expect(awardTitles).toContain("Cleanup Crew");
    expect(awardTitles).toContain("Headhunter");
    expect(awardTitles).toContain("Shield Shredder");
    expect(awardTitles).toContain("Secret Carry");
  });

  it("extracts only the latest match when Overwatch appends a second 6v6 Open Queue game", () => {
    const game2OpenQueue = `[00:10:00] ,match_start,0,King's Row,Hybrid,Team 1,Team 2
[00:10:00] ,pug_config,6v6,open
[00:10:05] ,hero_spawn,0,Team 2,Swoo,Reinhardt,0,0
[00:11:00] ,hero_spawn,55.00,Team 2,Swoo,Kiriko,0,0
[00:12:00] ,****,115.00,Team 2,Swoo,Kiriko,Team 1,Alpha,Mercy,Secondary Fire,90,True,0
[00:13:00] ,round_end,180.00,1,Team 2,0,0,0,0,0,0
[00:13:00] ,player_stat,180.00,1,Team 2,Swoo,Reinhardt,4,1,1,1200,200,900,0,50,0,800,1400,0,0,1,1,0,0,0,1,0,0,0,0,0,0,0,10,5,5,0,0,0.40,55.00
[00:13:00] ,pug_player_extra,180.00,1,Team 2,Swoo,Reinhardt,Tank,0
[00:13:00] ,player_stat,180.00,1,Team 2,Swoo,Kiriko,10,5,0,3000,400,2400,1800,40,0,200,0,8,4,1,1,3,3,1,6,0,0,9,0.30,0,0,0,90,40,50,0,0,0.45,125.00
[00:13:00] ,pug_player_extra,180.00,1,Team 2,Swoo,Kiriko,Support,1650
[00:13:00] ,match_end,180.00,1,0,0`;

    const appendedLog = `${COLOSSEO_SAMPLE}\n${game2OpenQueue}`;
    const parsed = parseMatchLog(appendedLog);

    expect(parsed.map).toBe("King's Row");
    expect(parsed.format).toBe("6v6 · open");
    expect(parsed.totalKills).toBe(1);
    expect(parsed.playerStats).toHaveLength(2);
    expect(parsed.timeline.some((e) => e.type === "hero_swap" && e.hero === "Kiriko")).toBe(true);
    // MVP aggregates across both Tank (Reinhardt) and Support (Kiriko) swaps for Swoo
    const mvp = parsed.awards.find((a) => a.title === "Match MVP");
    expect(mvp?.player).toBe("Swoo");
    expect(mvp?.heroes).toEqual(["Reinhardt", "Kiriko"]);
  });
});
