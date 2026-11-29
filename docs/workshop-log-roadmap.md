# Workshop Match Log Integration & Auto-Result Notes

Design notes for turning Overwatch Workshop / ScrimTime-style logs into automated post-match tracking and win detection in **Swoo's PUGs Balancer**.

---

## Already Implemented

- **Parser** (`src/utils/matchLogParser.ts`):
  - Parses `[HH:MM:SS] ,event_type,...` lines including `match_start`, `pug_config`, `player_join`, `round_start`, `setup_complete`, `hero_spawn` / `hero_swap`, `ultimate_charged`, `ultimate_start`, `ultimate_end`, `round_end`, `match_end`, `player_stat`, and `pug_player_extra`.
  - Decodes Overwatch Inspector's censored kill event name (`****` → `kill` with attacker, hero, victim, victim hero, ability, damage, and crit flag).
  - Pairs `ultimate_start` / `ultimate_end` to compute ult duration, detects mid-round hero swaps, clusters combat events (`<= 14s` gap) into **Team Fights**, and joins `pug_player_extra` (`role`, custom metric) onto `player_stat` rows.
- **UI** (`src/components/MatchTimelinePanel.tsx`, wired to the `Timeline` tab in `src/App.tsx`):
  - Supports pasting logs, uploading/dropping `.txt` / `.csv` / `.log` files, clicking Fight cards to filter events, filtering by category/team/player, and inspecting a per-team **Scoreboard**.

---

## Next Feature Idea: Auto-Detect Who Won from `Documents` Logs

**Problem:** After balancing teams in the app and playing in Overwatch, people often forget to click back into the app to record which team won (Team 1 vs Team 2). Meanwhile, Overwatch Workshop writes a log file automatically when the match runs.

**Proposed Flow:**
1. Host clicks **Balance** (`sessionStore.lastResult` is active) and plays the match in Overwatch.
2. When the match finishes, Overwatch writes the `.txt` log under the user's `Documents` folder (typically `Documents/Overwatch/Workshop`, with an optional custom folder path setting).
3. A Tauri backend command (mirroring `app.path().document_dir()` in `src-tauri/src/export_files.rs`) checks/watches for newly updated `.txt` logs on window focus or a lightweight poll while `lastResult` is active.
4. Frontend runs `parseMatchLog` on the candidate log, verifies it matches the balanced lobby, and either prompts with a 1-click confirmation or auto-records via `confirmMatchScore` (`src/store/sessionStore.ts`) and loads the match into the **Timeline** tab.

---

## Key Business Logic & Guardrails

### 1. Roster-Based Team Matching (Don't Trust `Team 1` / `Team 2` Strings Blindly)
- Players in Overwatch custom games sometimes join the opposite team slot compared to the app's balanced assignment, or swap teams before starting.
- Workshop logs emit short display names (e.g. `Swoo`, `Doppelgänger`) whereas the app stores full BattleTags (`Swoo#1234`, `Doppelgänger#5678`).
- **Rule:**
  1. Strip `#tag` from `lastResult.team1` and `lastResult.team2` (`parseBattletag` in `src/utils/heroUtils.ts`).
  2. Compare overlap against log players in **normal** orientation (`Log Team 1 ↔ App Team 1`, `Log Team 2 ↔ App Team 2`) vs **flipped** orientation (`Log Team 1 ↔ App Team 2`, `Log Team 2 ↔ App Team 1`).
  3. Map the log's `winner` back to the **app's** Team 1 or Team 2 using whichever orientation matches better.

### 2. Prevent False Triggers, Warmups & Double-Counting
Recording a bot game, skirmish, or duplicate log would corrupt win counts, loss streaks, `adaptiveWeights`, and Google Sheets sync totals. Require all of:
- **Completed match:** Must contain `match_end` (or `round_end` with a winner) so in-progress / crashed games are ignored.
- **Created/modified after `lastResult`:** Only inspect log files modified after the current teams were balanced (or after the previous recorded match).
- **Minimum roster confidence:** Require at least e.g. `>= 4` (or `>= 50%`) of players in `lastResult` to match names in the log — filters out solo/duo Workshop bot tests (like 2 humans + 8 bots) and unrelated lobbies.
- **Deduplication:** Store processed log signatures (e.g. `filename + mtime` or hash of `match_start` + `match_end` + map + players) so revisiting the app never scores the same log twice.

### 3. Confirmation UX Options
- **Option A — 1-Click Confirmation Banner / Toast (Safest Default):**
  - *"Detected finished Colosseo Push match — Team 2 (Doppelgänger, Swoo, ...) won (`3:24`). Record result & open Timeline?"* → **[Confirm & Record]** / **[Dismiss]**.
- **Option B — Full Auto-Record + Undo Toast:**
  - Automatically call `confirmMatchScore(...)` when roster confidence is high (e.g. `>= 80%` matched), auto-populate the **Timeline** tab, and show a toast with an **Undo** action in case of remakes or custom house rules.

---

## Additional Business Logic Ideas Using These Logs

- **Score & Margin Extraction:** Extract `team1Score` / `team2Score` from `round_end` / `match_end` (for Control, Escort, Hybrid, etc.) to pass into `confirmMatchScore(winnerScore, loserScore, ...)` for score-margin and adaptive SR logic.
- **Role Verification (`pug_player_extra`):** Verify whether players played the role (`Tank`, `Damage`, `Support`) the balancer assigned or swapped mid-game.
- **Auto-Discover Hero Pool Additions:** If `player_stat` / `hero_spawn` shows a player played a hero not currently in their `heroPool`, offer a quick *"Add newly played heroes?"* prompt to keep hero-overlap and one-trick data fresh.
- **Session Match History Archive:** Attach parsed `ParsedMatchLog` summaries to `sessionHistory` so hosts can browse *Game 1*, *Game 2*, *Game 3* timelines across an entire PUG night.
- **BattleGrid-Style Career / Multi-Game Aggregation:** Every BattleGrid statbook column (`Elims`, `Final Blows`, `Deaths`, `K/D`, `KA/D`, `/10m` scaling, `Barrier/Hero/All Damage`, `Healing`, `Damage Blocked`, `Defensive/Offensive Assists`, `Ults Charged/Used`, `Crit/Scoped Accuracy & Shots`, `Hero Playtime`, `Maps`, `Killfeed`, `Nemesis`) comes directly from saving & aggregating these same Workshop log rows across games (plus app-side match winner tracking for `Win %` and composite scores like `Momentum`).
- **Single-Game Lobby Overview & Superlatives (Implemented in `MatchTimelinePanel`):** First Blood + First-Blood fight win indicator, Fastest Wipe, Match Nemesis, Dynamic Duo (`assist <= 0.6s` after kill), Held Ultimates (`ultimate_charged` never popped), Deadliest Ability, Lobby Totals, and Match Superlatives (`Match MVP`, `Cleanup Crew`, `Headhunter`, `Secret Carry`, `Shield Shredder`, `Unkillable`, `Target Dummy`).

---

## Open Decisions Before Building
1. Confirm exact local Workshop log path on Windows/macOS (`Documents/Overwatch/Workshop` vs custom path picker).
2. Decide default mode: **1-click confirmation banner** vs **auto-record with Undo**.
3. Decide whether partial/unbalanced matches (when a host forgot to click Balance or subbed mid-game) can still be reviewed in the watcher list without auto-scoring.
