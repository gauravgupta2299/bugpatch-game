# Living Garden Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A garden that fades without agent work and rewards consistency: activity heatmap, streaks with dew drops, wilting, pests, seasons, a nectar shop and a permanent record.

**Architecture:** A new pure module `src/living.mjs` owns calendar days, streaks, the daily wilt/pest step, the shop and the record; `src/world.mjs` calls it from `applyEvents` (activity) and `tick` (one step per finished calendar day). Seasons live in browser-safe `src/game/season.mjs`. `src/glue.mjs` exposes everything to both front ends through `gardenView` and the run setup; drawing stays in `src/game/screens.mjs` / `world-draw.mjs`.

**Tech Stack:** Node ≥ 18 ESM, zero dependencies, `node:test`.

**Spec:** `docs/superpowers/specs/2026-12-24-living-garden-design.md`

## Global Constraints

- Zero dependencies; `src/game/` browser-safe (no `node:` imports); `src/world.mjs` and `src/living.mjs` pure (no I/O).
- Save `SAVE_VERSION` 2 → 3, upgrade keeps plants, fruit, nectar, colours, trophies.
- Only agent work counts as activity: counted events (prompt, edit, test_pass, test_fail, commit; after the hourly caps; never `echo` or `busy`). Runs, harvests and purchases never mark a day or bed active.
- All calendar logic by **local** calendar day (`YYYY-MM-DD`), from timestamps, never timers.
- Named constants (in `src/living.mjs`): `GRACE_DAYS = 2`, `WILT_PER_DAY = 0.5`, `PEST_AFTER = 5`, `FALLOW_DAYS = 30`, `DAYS_KEPT = 371`, `HEATMAP_WEEKS = 16`, `STREAK_CAP = 30` (mult `1 + min(streak,30)/30`), `DEW_EVERY = 7`, `DEW_MAX = 2`, prices `REVIVE = 15` per plant, `SLOT = [150, 300]` (6th, 7th), `VARIETY = 100`, `DEW = 40`, `MAX_SLOTS = 7`.
- Seasons (north): spring Mar–May, summer Jun–Aug, autumn Sep–Nov, winter Dec–Feb; time growth ×1.25 / ×1 / ×1 / ×0.75; `bugpatch config hemisphere south` flips.
- Tests first; every test that touches time sets `process.env.TZ = 'UTC'` at the top of its file.

## Review Focus

1. Upgrading an existing save (last activity weeks ago) must not wilt anything on day one → test in Task 3 (`decayFrom`).
2. Laptop closed for 10 days, then opened → exactly 10 day-steps applied once, not repeated on the next tick → test in Task 3.
3. Two front ends open (terminal + browser) both ticking → a day-step applied once (it's keyed by `save.dayDone`, saved by the writer only) → test in Task 3 (tick twice, same result).
4. Project names like `__proto__` in record/fallow → own-property handling like `bed()` → test in Task 5.
5. Narrow panes (< 40 cols) → heatmap hidden, garden still draws → test in Task 7.

---

### Task 1: Calendar days and the activity record

**Files:**
- Create: `src/living.mjs`
- Modify: `src/world.mjs` (`applyEvents`: call `markActive` for counted events)
- Test: `test/living.test.mjs`

**Interfaces:**
- Produces: `localDay(t: number): string` ('YYYY-MM-DD', local), `dayAdd(day: string, n: number): string`, `dayDiff(a: string, b: string): number` (b − a in days), `markActive(save, e)` (increments `save.days[day]`, sets `bed.lastDay` via `save.beds[e.project]`, prunes days older than `DAYS_KEPT`), `heatmap(save, today: string, weeks = HEATMAP_WEEKS): { days: {day, n, level}[], max: number }` (level 0–4 by quartiles of the non-zero counts in the window).

- [ ] **Step 1: tests** — `markActive counts one per counted event and sets the bed's lastDay`; `busy, echo and capped events never count` (via `applyEvents`); `heatmap: 16 weeks = 112 days ending today, levels 0..4, empty days level 0`; `days older than 371 are dropped`; `dayDiff/dayAdd across a month and a DST change`.
- [ ] **Step 2: run** `node --test test/living.test.mjs` → FAIL (module missing).
- [ ] **Step 3: implement** in `src/living.mjs`; in `applyEvents` call `markActive(save, e)` right after the `capOk` / `echo` check for kinds in `CAPS` (not in recount mode: recount marks days too, it's history).
- [ ] **Step 4: run** `npm test` → all pass.
- [ ] **Step 5: commit** `feat(garden): activity days and heatmap data`.

### Task 2: Streak, multiplier and dew drops

**Files:** Modify `src/living.mjs`, `src/world.mjs` (growth increments ×mult), `src/glue.mjs` (`payout` nectar ×mult), `src/world.mjs` `harvest` (nectar ×mult); Test `test/living.test.mjs`, `test/world.test.mjs`.

**Interfaces:**
- Produces: `streakOf(save, today): number` (consecutive days active or in `save.frozen`, ending today, or yesterday when today isn't active yet), `streakMult(save, today): number`, `closeDay(save, day)` (called once per finished day by Task 3's stepper: if `day` inactive and the streak through `dayAdd(day,-1)` is > 0 and `save.dew > 0` → `save.dew--`, push `day` to `save.frozen`; if the streak through `day` is a positive multiple of `DEW_EVERY` → `save.dew = min(DEW_MAX, dew+1)`; updates `save.record.bestStreak`).
- Save fields: `dew: 0`, `frozen: []` (pruned with days), `record: { bestStreak: 0, … }` (Task 5 adds the rest).

- [ ] **Step 1: tests** — `streak: today inactive doesn't break it until the day closes`; `a missed day with a dew drop keeps the streak and uses the drop`; `a dew drop is earned at 7 and 14 days, max 2`; `mult is 1 at 0 days, 1.5 at 15, 2 at 30 and beyond`; `edits grow 0.25 × mult; run nectar and harvest nectar × mult (floored)`.
- [ ] **Step 2: run** → FAIL.
- [ ] **Step 3: implement.** Growth multiplier applies to edit (+0.25), test_pass (+0.3), test_fail (+0.08) increments only; commit jump-to-bloom unchanged.
- [ ] **Step 4: run** `npm test` → pass.
- [ ] **Step 5: commit** `feat(garden): streaks, dew drops, streak bonus`.

### Task 3: The daily step — wilting, rot, pests, fallow

**Files:** Modify `src/living.mjs`, `src/world.mjs` (`tick` calls `stepDays`; time growth skips wilting beds and infested plants); Test `test/living.test.mjs`.

**Interfaces:**
- Produces: `stepDays(save, now)`: for every finished local day `d` from `dayAdd(save.dayDone,1)` to yesterday: `closeDay(save,d)`, then for each bed `wiltDay(save, name, d)`; sets `save.dayDone = yesterday`. First run (no `dayDone`): `dayDone = yesterday`, `decayFrom = today` (nothing applied).
- `idleDays(save, bed, d) = dayDiff(max(bed.lastDay, bed.revivedDay, save.decayFrom), d)` (`revivedDay` from Task 5).
- `wiltDay`: if bed active on `d` → `pests = max(0, pests-1)`, clear `wiltFrom`; else if idle > `GRACE_DAYS`: on first wilting day store `bed.wiltFrom = plants.map(p => p.g)` (length = slots, bare = null); each plant `g -= WILT_PER_DAY × (infested ? 2 : 1)`; a plant crossing below `RIPE` while ripe → `bed.compost++` (rot); `g < 0` → plant removed (slot bare). Idle ≥ `PEST_AFTER` → `pests = min(slotsOf(bed), pests+1)`. Bare and idle ≥ `FALLOW_DAYS` → `foldToRecord(save, name)` (Task 5) and delete the bed.
- `isInfested(bed, i) = i < bed.pests`; `slotsOf(bed) = bed.slots || 5`.
- In `world.mjs`: `bed()` defaults gain `pests: 0, slots: 5, lastDay: ''`; `tick` skips time growth for a bed with `idleDays > GRACE_DAYS` and for infested plants; agent-event growth skips infested plants; `test_pass` in a bed with pests → `pests--`.

- [ ] **Step 1: tests** — `upgrade day: old beds don't wilt (decayFrom)`; `grace: 2 idle days change nothing`; `day 3: every plant −0.5, ripe → rots (compost +1)`; `a ripe bed is bare after 10 idle days`; `pests arrive on idle day 5, +1/day, capped at slots`; `an infested plant doesn't grow and wilts ×2`; `an active day removes one pest and stops wilting`; `test_pass removes a pest`; `laptop closed 10 days: one tick applies 10 steps; a second tick applies none`; `two ticks at the same time give identical saves`; `bare for 30 idle days → folded into the record`.
- [ ] **Step 2: run** → FAIL.
- [ ] **Step 3: implement.**
- [ ] **Step 4: run** `npm test` → pass (existing world tests: tick growth for beds active today unchanged).
- [ ] **Step 5: commit** `feat(garden): wilting, rot, pests and fallow beds`.

### Task 4: Seasons

**Files:** Create `src/game/season.mjs`; Modify `src/world.mjs` (`tick(save, now, demoAt, { south = false } = {})` time growth × season factor), `src/store.mjs` (config `hemisphere: 'north'`), `src/cli/commands.mjs` (`config hemisphere north|south`; pass `south` to `tick` in `refreshedSave`), `src/term/app.mjs`, `src/web/server.mjs`, `src/remind.mjs` (pass `south`); Test `test/season.test.mjs`, `test/cli.test.mjs`.

**Interfaces:**
- Produces: `seasonOf(t: number, south = false): 'spring'|'summer'|'autumn'|'winter'`, `SEASON_GROWTH = { spring: 1.25, summer: 1, autumn: 1, winter: 0.75 }`, `SEASON_LOOK[season]` (palette tweaks + particle kind: `'petal'|null|'leaf'|'snow'`).

- [ ] **Step 1: tests** — `24 Dec is winter in the north, summer in the south`; `month boundaries (1 Mar spring, 31 May spring, 1 Jun summer)`; `time growth in winter is 0.75× summer`; `config hemisphere south is accepted; bogus is a usage error`.
- [ ] **Step 2: run** → FAIL. **Step 3: implement.** **Step 4:** `npm test` → pass.
- [ ] **Step 5: commit** `feat(garden): seasons from the calendar`.

### Task 5: Shop, revive, slots, varieties, the record

**Files:** Modify `src/living.mjs`, `src/world.mjs` (`plant()`/`variety()` choose among owned varieties; `prompt` caps at `slotsOf(bed)`; `harvest` updates the record), `src/game/art.mjs` (`VARIETIES` gains 3 new original flowers marked `shop: true`; `MAX_PLANTS` stays 5 as the default slot count, add `MAX_SLOTS = 7`), `src/glue.mjs` (`plantView` slices to `slotsOf`); Test `test/living.test.mjs`.

**Interfaces:**
- Produces: `SHOP` (ids `revive`, `slot`, `variety`, `dew`), `shopOffers(save, bedName): {id, label, cost, ok: boolean, why?: string}[]`, `buy(save, id, bedName): string` (message; never throws; never goes below 0 nectar).
  - `revive`: only if the bed is wilting or has pests; cost `REVIVE × slotsWithWiltFrom`; restores `g` from `wiltFrom` (re-creating bare slots), `pests = 0`, `bed.revivedDay = today` (counts as `lastDay` for idle days only — not for the heatmap or streak).
  - `slot`: `slots` 5→6 (150), 6→7 (300).
  - `variety`: unlocks the next `shop` variety (`save.varieties` list).
  - `dew`: +1 up to `DEW_MAX`.
- `foldToRecord(save, name)`, `save.record = { bestStreak, activeDays, harvested, blooms, pestsCaught, beds: { [name]: { first, last, blooms, harvested } } }` (own-property safe); `recordView(save)` for the screen.

- [ ] **Step 1: tests** — `revive restores pre-wilt stages incl. bare slots, clears pests, costs 15/plant, restarts grace`; `revive is refused on a healthy bed`; `slots 6 and 7 cost 150 and 300, then refused`; `a 6th slot takes a 6th plant from a prompt`; `variety unlock adds to save.varieties and new sprouts can use it`; `not enough nectar → message, nothing changes`; `record never decreases across harvest, fallow and buy`; `record handles a project named __proto__`.
- [ ] **Step 2: run** → FAIL. **Step 3: implement.** **Step 4:** `npm test` → pass.
- [ ] **Step 5: commit** `feat(garden): nectar shop, revive, extra slots, varieties, record`.

### Task 6: Save v3 and the heatmap backfill

**Files:** Modify `src/store.mjs` (`SAVE_VERSION = 3`; upgrade sets `backfill: true`, new fields' defaults), `src/sensors/scan.mjs` (`backfillDays(save, P)`, run from `scanAll` when `save.backfill`); Test `test/store.test.mjs`, `test/sensors.test.mjs`.

**Interfaces:**
- Produces: `backfillDays(save, P)`: reads the last `HISTORY_DAYS` of every log (Claude, Codex, inbox) with a **fresh** `Map` of positions (never touching `save.cursors`), a temporary caps map, the same echo filtering; adds counted events to `save.days` only (never beds, plants or counters); clears `save.backfill`.

- [ ] **Step 1: tests** — `a v2 save upgrades to v3 keeping plants, fruit, nectar, colours, achievements`; `backfill fills days from 30 days of logs, once`; `backfill leaves beds, counters and cursors untouched`; `backfill honours hourly caps and skips echoed hook prompts`.
- [ ] **Step 2: run** → FAIL. **Step 3: implement.** **Step 4:** `npm test` → pass.
- [ ] **Step 5: commit** `feat(garden): save v3 and heatmap backfill`.

### Task 7: Garden screen — heatmap, streak, season, wilt and pests, shop and record pages

**Files:** Modify `src/glue.mjs` (`gardenView` adds `heatmap`, `streak: {n, mult, dew}`, `season`, and per bed `wilting: idleDays|0`, `pests`, `slots`), `src/game/screens.mjs` (`drawGarden` header heatmap + `🔥 n · ×m · 💧d` + season name; bed label `wilting · N days quiet` / `N pests`; season palette/particles; wilted plants drawn drooping/brown, aphids on infested plants; `drawShop(cv, offers, sel, nectar)`, record as page 2 of `drawTrophies`), `src/game/art.mjs` (sprites: wilted plant variant, aphid, petal, leaf, snowflake; original), `src/term/app.mjs` (garden key `$` opens the shop: ←→ choose, Enter buy, q back; shop acts on the bed under the cursor/most-recent), `src/cli/commands.mjs` (`snapshot --screen=shop`); Test `test/screens.test.mjs`, `test/term.test.mjs`.

- [ ] **Step 1: tests** — `garden 100×30 shows 16 weeks of heatmap and the streak`; `under 40 columns no heatmap, beds still drawn`; `a wilting bed's label says "wilting · 4 days quiet"`; `winter draws snow particles in the sky`; `shop screen lists revive/slot/variety/dew with costs and greys what you can't afford`; `$ in the garden opens the shop; Enter buys; q returns`.
- [ ] **Step 2: run** → FAIL. **Step 3: implement.** **Step 4:** `npm test` → pass; render `node bin/bugpatch.mjs snapshot --screen=garden --size=120x30` and `--screen=shop` against a temp copy of a save and look at the PNGs.
- [ ] **Step 5: commit** `feat(garden): heatmap, streak, seasons, wilting and pests on screen; shop`.

### Task 8: Runs — choosing the bed, aphids, the season in the first area

**Files:** Modify `src/glue.mjs` (`targetBed(save, choice?)`: the bed with the most pests, else most recent with plants; `gameFor(..., { bed })`; `payout` uses `g.bedName`'s bed and applies `caught aphids` → `pests -= aphids`, `record.pestsCaught += aphids`), `src/game/runner.mjs` (`newGame(..., { pests, season, slots })`: `aphid` good entity spawned in the first area while `pests > 0`, `g.aphids` counter; `garden` slices to slots), `src/game/world-draw.mjs` (first area: season palette/particles, wilted plants, aphids on infested plants), `src/game/screens.mjs` (`drawSelect` shows bed name and `N pests in <bed>: catch them in flight`; key hint `b bed`), `src/term/app.mjs` (select: `b` cycles beds), `src/web/server.mjs` (`/state` adds `beds` list with pests; `/result` takes `bed` and `aphids`); Test `test/runner.test.mjs`, `test/glue.test.mjs`.

- [ ] **Step 1: tests** — `the default run bed is the one with the most pests`; `b on the select screen cycles beds`; `a run over a bed with 3 pests spawns aphids; catching 2 leaves 1 pest after payout`; `no pests → no aphids`; `the first area draws the winter palette in December`; `7 slots draw 7 plants in the first area`.
- [ ] **Step 2: run** → FAIL. **Step 3: implement.** **Step 4:** `npm test` → pass.
- [ ] **Step 5: commit** `feat(game): run over any bed, catch its pests, seasons in the first area`.

### Task 9: Browser

**Files:** Modify `src/web/server.mjs` (`POST /shop {id, bed}` → `buy`, writer-only like `/result`; `/state` adds `heatmap`, `streak`, `season`, `shop` offers), `src/web/index.html` (side panel: heatmap grid + streak; shop list with buy buttons; select screen `b` cycles beds and sends `bed`; aphids counted in `/result`); Test `test/web.test.mjs`.

- [ ] **Step 1: tests** — `POST /shop buys a dew drop and returns the new nectar`; `POST /shop without the token is refused`; `/state carries heatmap, streak, season and offers`; `/result with bed + aphids clears that bed's pests`.
- [ ] **Step 2: run** → FAIL. **Step 3: implement.** **Step 4:** `npm test` → pass; load the page in headless Edge against a temp server (as for the one-tab fix) and check the shop buys.
- [ ] **Step 5: commit** `feat(web): heatmap, streak, shop and bed choice in the browser`.

### Task 10: Statusline, trophies, docs

**Files:** Modify `src/world.mjs` (`statusLine`: `🌱 bugpatch · 🔥 9 · 72 blooms · …`, streak segment only when ≥ 1), `src/game/progress.mjs` (trophies `streak30` "Evergreen: a 30-day streak", `pests25` "Pest control: catch 25 pests"), `README.md` (The garden section: heatmap, streak, wilting, pests, seasons, shop, record; numbers), `src/cli/help.mjs`, `man/bugpatch.1` (`config hemisphere`, `$` shop key), `CHANGELOG.md`, `docs/TODO.md`; Test `test/world.test.mjs`, `test/docs.test.mjs`.

- [ ] **Step 1: tests** — `statusline shows 🔥 9 with a 9-day streak and nothing at 0`; `the new trophies unlock`; docs test passes for new keys.
- [ ] **Step 2: run** → FAIL. **Step 3: implement.** **Step 4:** `npm test` → pass.
- [ ] **Step 5: commit** `feat: streak in the statusline, new trophies, docs`.
