# Living garden: heatmap, streaks, wilting, pests, seasons

Status: proposed · 2026-12-24

## Why

Once an agent has worked in a repo for a while, its bed is full and ripe for good: 5 plants, each stuck at
"ripe" until harvested, and harvesting only sends a plant back to a bud. The game shows the same scenery every
run, the "blooms" number only ever goes up, and nectar has one use (3 colours per guardian, 380 in all), so a
player with 681 nectar has nothing left to want.

The owner wants the pull of GitHub's contribution graph: you can see your consistency at a glance, and what
you built slowly fades when you stop, so you keep coming back. Loss you can see is the motivation. It should
pull, not punish.

## Goals

- A GitHub-style **activity heatmap** and a **streak** on the garden screen: consistency is visible.
- **Wilting:** a bed with no agent work fades, day by day, to bare soil. Coming back revives growth.
- **Pests** in neglected beds, cleared by your agent's passing tests or by catching them in a run, so the game
  finally does something for the garden.
- **Seasons** from the real calendar, changing how the garden and the game's first area look.
- **Nectar sinks** worth saving for: reviving plants, extra plant slots, plant varieties, streak freezes.
- Nothing you **earned** is ever lost: lifetime counts, trophies, colours, nectar and the record of past beds.

## Non-goals

- No nagging: no notifications or reminders about the streak or wilting (the existing dawn reminder stays as it is).
- No online leaderboard or sharing.
- No change to how agent events are read (sensors, hooks) or what counts as an event.
- No change to the core run mechanics beyond the pest catchable and the first area's look.

## Anti-goals (would make this a failure even if it works)

- A holiday wipes out everything or feels like a punishment. Decay must be slow, visible in advance, and
  recoverable; lifetime progress never decreases.
- Upgrading makes the garden wilt instantly because the history import is "old". Decay counts only days after
  this version is first run.
- Laptop sleep, timezones or a stopped clock cause sudden jumps. Everything is by local calendar day, computed
  from timestamps, never from timers.
- A finished project haunts the screen as dead soil forever.

## Constraints

- Node ≥ 18, ESM, zero dependencies; `src/game/` stays browser-safe (no `node:` imports); `src/world.mjs` stays
  pure (no I/O).
- The save gains fields and a `SAVE_VERSION` bump to 3 with an upgrade path; older saves keep plants, fruit,
  nectar, colours and trophies.
- Both front ends (terminal and browser) show the same state; the browser gets the same actions.
- Tests first (`node:test`), as the project does.

## Approaches considered

- **A. Heatmap and streak only** (streak multiplies growth and nectar; plants never decay). Simple and never
  unfair, but nothing fades, so the full-garden problem stays.
- **B. Living garden only** (wilting, pests, seasons, nectar sinks). Richest and fixes the scenery, but without
  a visible calendar the "keep going" pull is weaker and decay can feel arbitrary.
- **C. Both, with the calendar as the motivator. Chosen by the owner.** The heatmap and streak are the pull;
  wilting, pests and seasons make neglect visible and the garden change; nectar gets real uses; a permanent
  record keeps what was earned.

## Design

All numbers below are my calls, chosen to be gentle; they live as named constants so they can be tuned.

### Activity days and the heatmap

- An **active day** is a local calendar day with at least one counted event (prompt, edit, test pass or fail,
  commit; after the hourly caps) from any agent. Each bed also tracks its own last active day.
- **Only agent work counts** (decided by the owner): playing a run, harvesting or buying never marks a day or a
  bed active, so the heatmap and streak measure real coding consistency. The game helps indirectly: catching
  pests clears them, and nectar revives beds.
- The save keeps a **daily count** of counted events per day (`days: { "2026-12-24": 37 }`), kept for 371 days
  (53 weeks), older days dropped.
- The garden screen shows the **last 16 weeks** as a heatmap above the beds (5 shades, empty to dark green;
  shade by the day's count relative to the player's own busy days, like GitHub's quartiles). It shrinks to
  fewer weeks in narrow panes and hides below ~40 columns.

```
  Sep        Oct        Nov        Dec
  ░░▒▓░ ▒▓█▓▒ ░░▒▓█ ▓▓▒░█ ▓█▓▒░ ...   🔥 9-day streak · ×1.3 · 💧1
```

### Streak

- **Streak** = consecutive active days, counted through today (today not yet active does not break it until
  the day is over).
- **Streak bonus**: growth from agent events and nectar from runs and harvests are multiplied by
  `1 + min(streak, 30) / 30 × 1` (×2 at 30 days). Shown next to the streak.
- **Dew drops** (streak freezes): missed days use them automatically when you come back (only if they cover the
  whole break, so a long holiday keeps them), and the streak survives. *(Changed after review.)* You earn one
  every 7 streak days, hold at most 2, and can buy one for 40 nectar.
- **Best streak** is kept forever (record).

### Wilting

- Each bed has **idle days**: full calendar days since its last active day, counted only from the day this
  version first ran (so history imported on upgrade doesn't wilt anything).
- **Grace**: 2 idle days, nothing happens (a weekend never costs anything).
- From the 3rd idle day, each idle day takes **half a stage** from every plant in the bed (ripe → bloom takes
  2 days). Time-based growth stops while a bed is wilting. A plant that reaches stage 0 and wilts further
  becomes **bare soil** (the slot empties). A fully ripe bed goes bare after about 2 + 8 = 10 idle days.
- Wilting is applied by calendar day when the garden is next computed, so a closed laptop catches up exactly.
- **Coming back**: any active day in the bed stops wilting at once; growth resumes from where the plants are.
- **Ripe fruit wilts too** (it rots, and the bed's compost counter goes up by one). Fruit is only banked once
  harvested: that is the "what you built fades" pull, and `h` is how you keep it. *(My call.)*
- Each plant remembers the stage it had when its bed started wilting (also for slots that went bare), for
  Revive.
- **Looks**: wilting plants droop and turn brown (in the garden and in the run's first area); the bed label
  says `wilting · 4 days quiet`.
- **Fallow**: a bed that is bare and idle for 30 days is folded into the **record** and leaves the garden
  screen. Agent work in that project later starts it fresh.

### Pests

- A bed idle for **5 days** gets a pest; one more each further idle day, up to 5 (one per plant slot).
- A plant with a pest **doesn't grow** (agent events and time growth skip it) and wilts twice as fast.
- Pests cap at the bed's slot count (5, or 6–7 with bought slots).
- Clearing pests:
  - when the bed is **active again**, one pest leaves per active day, even with no tests (so neglect is always
    recoverable); *(my call)*
  - your agent's **passing tests** in that bed remove 1 pest each ("sun drives them off");
  - in a **run** whose bed has pests, aphids appear among the catchables; each aphid caught removes 1 pest from
    that bed when the run ends. The run's bed defaults to the bed with the most pests (otherwise, as today, the
    most recently active one), and the select screen lets you switch bed with a key, showing
    "3 pests in terminal-game: catch them in flight". *(My call: a small change to the run flow.)*
- Looks: small aphid sprites on infested plants in the garden screen and in the run's first area.

### Seasons

- From the real calendar (northern hemisphere by default; `bugpatch config hemisphere south` flips it):
  spring Mar–May, summer Jun–Aug, autumn Sep–Nov, winter Dec–Feb.
- Effects on the **garden screen and the run's first area ("YOUR GARDEN")**: palette and particles: blossom
  petals (spring), full sun (summer), falling leaves (autumn), snow and bare ground (winter).
- Effect on growth: time-based growth ×1.25 in spring, ×1 in summer and autumn, ×0.75 in winter. Agent-driven
  growth is unaffected.
- The current season is named in the garden header (`winter`).

### Nectar: what it buys

A **shop** on the garden screen (a free key; same actions in the browser's side panel):

| Item | Cost | What it does |
|---|---|---|
| Revive a bed | 15 per plant | Each wilted plant (including slots that went bare) goes back to the stage it had when wilting started, its pests are removed, and the bed's idle clock restarts with a fresh 2-day grace. For a bed that is wilting or has pests. |
| Extra plant slot | 150 (6th), 300 (7th) | That bed can hold one more plant, everywhere: garden screen, the run's first area and the browser. Per bed, max 7. |
| Plant variety | 100 each | Unlocks a new flower variety (new sprites) that new sprouts can be. |
| Dew drop | 40 | A streak freeze (hold max 2). |
| Guardian colours | as today | Unchanged. |

### The record ("pressed flowers")

- Permanent and only ever growing: lifetime blooms, fruit harvested, active days, best streak, pests caught,
  and one line per bed ever grown (including fallow ones): name, first and last active day, blooms, harvested.
- Shown on the existing trophies screen as a second page.
- `blooms` in the statusline stays the lifetime count; the statusline gains the streak:
  `🌱 bugpatch · 🔥 9 · 72 blooms · 10 ripe fruit · 681 nectar …`. A bed wilting adds nothing to the statusline
  (no nagging).

### Upgrade (save v3)

- New fields with safe defaults; `decayFrom` = the upgrade moment, so idle days start counting then.
- Daily counts are filled once by a **separate, days-only pass** over the last 30 days of agent logs (its own
  read positions, the same hourly caps and the same echo filtering as the scan; beds, plants and counters are
  not touched), so the heatmap isn't empty on day one. The streak starts from those days. *(My call: the
  existing recount path resets bed counters and can drop beds, so it is not reused.)*
- Everything else as before.

## Left to the builder

- Exact shades, sprite art for wilted plants, aphids, blossoms and leaves (original art, house style).
- Which free key opens the shop and the record page; layout details of the heatmap at different widths.
- Where the per-plant "stage before wilting" is stored, and the exact save field names.
- How the browser shows the shop (side panel or overlay).
- Trophy additions (for example "30-day streak", "pest control") if they fit.
