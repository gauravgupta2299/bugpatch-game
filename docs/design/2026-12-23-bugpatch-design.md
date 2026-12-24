# Bugpatch — design

*A terminal garden that your coding agent grows. Status: approved for v1 build, 2026-12-23. Name: **bugpatch** (free on npm as of 2026-12-23). License: Apache-2.0 (changed from MIT on 2026-12-23, open source).*

## 1. Intent

Chrome has the dino game for when the internet drops. People who code with agents (Claude Code, Codex, Gemini CLI, Aider, …) have two kinds of dead time:

| Wait | Typical length | What fits |
|---|---|---|
| Agent is working | 30 s – 10 min | A short round you can drop instantly when the agent needs you |
| Out of tokens / rate-limited | 1 – 5 h (sometimes days) | Nothing you *play* for hours. A countdown, a reason to come back, and a ping when you can code again |

Plenty of "play a game while Claude thinks" projects exist (claude-games, Agent Arcade, Flappy Claude, claudemon, cc-arcade, idle-arcade, …). Nearly all of them copy an existing arcade game, support only one agent, or need a particular terminal. None of them treat the rate-limit wait as part of the design.

**What makes Bugpatch different:** your agent's real work is what grows the game.
- Each repo you work in is a **garden bed**. Agent activity (prompts, edits, test runs, commits) turns into seeds, water, sunlight and blooms.
- **Short waits:** play *Bug Catch*, a 60–90 second round defending your plants from bugs. It pauses the moment the agent finishes or asks you something.
- **Long waits:** a rate limit turns the garden to **night**, with a moon and a countdown to dawn (when the limit resets). Plants keep growing while you're away. At dawn you get a ping: *tokens are back*.

## 2. Goals, non-goals, anti-goals

**Goals**
1. Works with no setup: `npx bugpatch` in any second pane shows your garden from activity already on disk.
2. Works with several agents: Claude Code and Codex at launch, with a simple adapter model for Gemini CLI, Aider and anything else (`bugpatch emit`).
3. Runs anywhere a terminal runs: macOS, Linux, Windows (Windows Terminal), SSH, tmux, screen, Zellij, VS Code or JetBrains terminals. Looks best in truecolor and still works in 16 colors or plain ASCII.
4. Rounds you can drop instantly. One key (q or Esc) quits and the terminal always comes back clean.
5. Handles laptop sleep: no background process is required. Progress is computed from timestamps when you open it.

**Non-goals (v1)**
- Accounts, leaderboards, multiplayer, any network traffic.
- Running *inside* the agent's own screen (agents own their terminal; we use a second pane).
- Many mini-games. Ship one good round (Bug Catch) and the garden, then expand.

**Anti-goals (failure even if it "works")**
- **Slowing the agent down.** Hooks must finish in under 20 ms, never block, and always exit 0.
- **Rewarding people for burning tokens.** Rewards follow *outcomes* (passing tests, commits), with diminishing returns and caps per hour. Spamming prompts must not pay.
- **Nagging.** No auto-popups by default and no sounds by default.
- **Leaking code.** Bugpatch never sends anything anywhere, and only stores derived counts (see §8).
- **Breaking the terminal.** Raw mode and the alternate screen are always restored, even on crash or kill.
- **Requiring a particular shell, prompt theme or terminal app.** Oh My Zsh, Powerlevel10k, iTerm2 and Ghostty are all irrelevant. It needs only a terminal that runs Node.

## 3. Approaches considered

| | Approach | Trade-off | Verdict |
|---|---|---|---|
| A | **Node.js CLI, zero runtime dependencies**, run with `npx`/`npm i -g`; later a single binary (Node SEA) for `brew`/`winget` | Node is already present for almost every user of these agents. Our own small renderer means no native modules, so it works on every OS and over SSH. Startup is about 50 ms. | **Chosen** |
| B | Go/Rust static binary (bubbletea/ratatui) | Best distribution story, but needs a toolchain and release pipeline from day one. The result in the terminal looks the same. | Revisit if Node startup or install ever becomes the bottleneck |
| C | Local browser game plus terminal launcher | Richer graphics, but breaks over SSH and in containers, and takes people out of the terminal they're in. | Rejected |

Chosen by Claude (the user delegated "your pick").

## 4. Architecture

```
 agent session logs ─┐                          ┌─> renderer (half-blocks, color tiers)
 (Claude, Codex, …)  ├─> sensors ─> event log ─>│
 hooks / notify ─────┤   (adapters)  (jsonl)    ├─> world sim (pure, time-based)
 `bugpatch emit` ────┘                          └─> round engine (Bug Catch)
                                   state dir: counters, cursors, garden save
```

Three parts with clear boundaries:

1. **Sensors (adapters).** Each agent gets an adapter that turns *its* artifacts into normalized events:
   `{t, agent, project, kind}` where `kind ∈ {prompt, edit, test_pass, test_fail, commit, turn_end, needs_input, rate_limited(resets_at), usage(pct, resets_at)}`.
   - **Log scanning (zero-setup, always on).** Read new bytes only, using byte-offset cursors per file.
   - **Live signals (optional, `bugpatch hooks install`).** The agent's hook or notify mechanism appends one line to `events.jsonl`. This makes it instant: the round pauses when the agent finishes.
   - **Manual:** `bugpatch emit turn_end --agent aider`, for agents without hooks or for scripts (`aider …; bugpatch emit turn_end`).
2. **World sim.** A pure function: `(save, events since last tick, now) → save'`. Growth is computed from elapsed wall-clock time, so nothing needs to run while the laptop sleeps.
3. **Front end.** Renderer, input, the garden screen and the Bug Catch screen.

### 4.1 Adapters: what's verified vs. to verify

| Agent | Source | Verified locally (2026-12-23) | Notes |
|---|---|---|---|
| Claude Code | `$CLAUDE_CONFIG_DIR/projects/*/*.jsonl`, default `~/.claude` | Yes | `tool_use` blocks (`Edit`, `Write`, `Bash`, …). Rate limit: synthetic assistant message with `"error":"rate_limit"`, `isApiErrorMessage:true`, text like *"You've hit your 5-hour limit · resets 8:10pm (Asia/Calcutta)"*. Parse time and IANA zone, and handle date rollover. **Must honor `CLAUDE_CONFIG_DIR`** (this machine uses `~/.claude-personal`). |
| Claude Code hooks | `settings.json` → `hooks` | To verify against current docs | `UserPromptSubmit` → prompt; `Stop` → turn_end; `Notification` → needs_input. Merge into the existing hooks array; never overwrite. |
| Codex | `$CODEX_HOME/sessions/YYYY/MM/DD/rollout-*.jsonl`, default `~/.codex` | Yes | `function_call`, `patch_apply_end` (edits), `token_count` events carrying `rate_limits.primary.{used_percent, window_minutes, resets_at}` (epoch seconds) → gives usage % **before** the limit hits, which drives the weather. |
| Codex notify | `config.toml` `notify = [...]` | Yes (format) | Takes **one** command. This machine already uses it for another tool, so `hooks install` must wrap and chain the existing command (call the original with the same args), and uninstall must restore it exactly. |
| Gemini CLI | `~/.gemini/…` | To verify | Hooks and log format to confirm before v1 (v1.1 if unclear). |
| Others | — | — | `bugpatch emit`, and a documented adapter interface so others can contribute. |

Test and commit detection from Bash/exec tool calls: match the command against a small regex list (`npm test`, `pnpm test`, `pytest`, `go test`, `cargo test`, `jest`, `vitest`, `mvn test`, `git commit`, …). Pass or fail comes from the tool result error flag or exit code. Only the matched *category* is stored, never the command.

### 4.2 State and files

| Platform | State dir |
|---|---|
| Linux / macOS / WSL | `$XDG_STATE_HOME/bugpatch`, else `~/.local/state/bugpatch` |
| Windows | `%LOCALAPPDATA%\bugpatch` |
| Override | `BUGPATCH_HOME` |

Files: `save.json` (garden), `cursors.json` (per-log offsets), `events.jsonl` (hook inbox, trimmed after it's read). All writes are atomic (write a temp file, then rename). Several instances in different panes must be safe: a lock file with a stale-PID check, so that only one instance at a time *writes*. Others read only and refresh.

## 5. Environments (the "everyone's setup is different" section)

| Situation | Behavior |
|---|---|
| **Color** | `NO_COLOR` → monochrome. `COLORTERM=truecolor/24bit` → 24-bit. `TERM=*256color*` → 256-color palette mapping. Otherwise 16 colors. `--color=` overrides. |
| **Unicode** | UTF-8 locale or Windows Terminal (`WT_SESSION`) → half-block sprites (`▀▄█`, 2 pixels per cell). Otherwise ASCII sprites (`@ * o`). `--ascii` forces it. |
| **Size** | Needs at least 40×14 for Bug Catch. Smaller → a compact one-line garden view. Resizing (SIGWINCH) re-lays out live. |
| **tmux / screen / Zellij** | Works in any pane. `bugpatch pane` opens a split pane (`tmux split-window` / `zellij run`) if inside one. Desktop notifications use tmux passthrough (`\ePtmux;…\e\\`) when `$TMUX` is set. |
| **SSH** | Everything is terminal-only, so it works. Run Bugpatch **on the machine where the agent runs** (that's where the logs are). Notifications go out as terminal escape codes, so they reach the local terminal. |
| **Notifications** | Layered, each opt-out: (1) in-game banner; (2) terminal bell `\a` (off by default); (3) OSC 9 / OSC 777 desktop notification (iTerm2, Ghostty, WezTerm, kitty, Windows Terminal); (4) a native notifier only when local (`osascript`, `notify-send`, PowerShell toast). Never fails if one is missing. |
| **Sleep / lid close / caffeinate** | Bugpatch never keeps the machine awake and never uses `caffeinate`. Offline growth is computed from timestamps on resume (capped at 12 h; a clock that goes backwards counts as zero time). Night ends based on wall-clock `resets_at`, so a laptop that slept through dawn shows dawn when it wakes. |
| **Dawn ping when Bugpatch is closed** | Without a background process, there's nobody to notify. Options: (a) keep a pane open; (b) opt-in `bugpatch remind`, a small detached process that checks the **wall clock** every 30 s (not one long `sleep`, which drifts across system sleep) and exits after one notification; (c) the Claude Code `SessionStart` hook prints *"your garden grew 3 blooms while you were away"*. |
| **Windows** | Node raw mode works in Windows Terminal and ConPTY. Legacy conhost gets 16 colors and ASCII. Paths via `%LOCALAPPDATA%`. |
| **Containers / devcontainers / Codespaces** | Same as SSH. If no logs are visible, the garden runs on `emit` events only and says so. |
| **Sound** | Terminals can't play audio themselves, so Bugpatch writes tiny synthesized WAV effects to its state dir and plays them with the OS player: `afplay` (macOS), `paplay`/`pw-play`/`aplay` (Linux), PowerShell `SoundPlayer` (Windows). On by default when local; off over SSH (the audio would play on the remote machine). Falls back to silence if no player exists. Toggle with `m` in game, `--mute`, or `bugpatch config sound off`. At most 3 sounds playing at once; rapid repeats are dropped. |
| **CPU / battery** | The garden screen redraws at 2 fps and only when something changes. Bug Catch runs at 20–30 fps. Rendering sends only the cells that changed (diff). Target: under 2% of one core while idle. |
| **Prompt themes (p10k, starship, …)** | Not required. As a bonus, `bugpatch status --line` prints `🌱 bugpatch ·  3 blooms · ☾ dawn 20:10`, for a Claude Code statusline, tmux status bar or p10k custom segment. |

## 6. Game design

### 6.1 Resources (from agent activity)

| Event | Becomes | Why |
|---|---|---|
| prompt | 1 seed | Starting work plants something |
| edit | water | The agent tends the bed |
| test_pass | sunlight | Green tests make things grow |
| test_fail | compost | Failures aren't wasted. Later they make growth faster |
| commit | bloom (a plant matures) | Shipping is the big moment |
| rate_limited | night begins | |
| usage % (Codex) | weather: clear → cloudy → overcast as you near the limit | A gentle heads-up before you run out |

Caps: per bed per hour, edits beyond 30 add no more water, and prompts beyond 10 give no more seeds. This keeps the game from rewarding token burning.

### 6.2 The garden (main screen)

```
 ☀ bugpatch            🌰 4  💧 37  ☀ 12  🍂 5   nectar 120
 ┌─ terminal-game ────────┐ ┌─ knowledge-enc… ─────┐
 │   ▄▄       ▄█▄    .    │ │  ▄█▄   ▄█▄   ▄█▄     │
 │  ▐██▌  ,  ▀█▀   ,      │ │  ▀█▀   ▀█▀   ▀█▀     │
 │▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀│ │▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀▀│
 └ claude · working… ─────┘ └ codex · idle ────────┘
 [b] bug catch   [space] plant   [tab] next bed   [q] quit
```

- A bed for each project, named after the repo's directory. Up to 4 visible; tab cycles through them.
- Plants grow seed → sprout → bud → bloom → fruit. Pixel-art sprites, about 4–8 sprite pixels wide.
- Agent status per bed: working / idle / needs you / rate-limited.
- Spend seeds to plant varieties; fruit sells for **nectar**, the currency you earn by playing.

### 6.3 The arcade game (short waits): endless flyer

Revision 2 (2026-12-23, after playtest). Feedback was: too slow, the scene never changes, touching bugs always gave points (danger and reward looked the same), and the pixel art was weak. Redesigned as an **endless side-scrolling flyer**, the genre of the dino and surf games, with original characters, art and world.

- **Core loop:** the world scrolls and speeds up (~34 → 92 px/s). You fly freely in the left half of the screen. Runs last about 2–3 minutes (bot average), which fits an agent turn.
- **Clear visual rules:** *good* things glow or sparkle (pollen, nectar, star-flowers, power-up bubbles). *Bad* things have dark outlines, red eyes or thorns (wasps, spiders, brambles, frogs, moths). Hits flash the screen red with "OUCH!" and cost a heart.
- **Scoring:** distance, plus pickups (10/25/100), a streak multiplier up to x5, near-miss "CLOSE!" +15, smashes +50 and +200 per new area. Best score per guardian.
- **Guardians:** DART (DASH smashes through), HUM (ZIP hop with brief invulnerability), NOX (SONAR blast + magnet, 4 hearts).
- **World:** five areas of ~325 m each: your garden (your real plants, fence, sunflowers) → meadow → orchard → lily pond (water, frogs) → night garden (glowing mushrooms, moths, fireflies). Then it loops faster. Sky, hills and props change with each area. Parallax layers: clouds, far hills, near hills, props, ground.
- **Power-ups:** heart, shield, magnet, golden seed (x2), dandelion boost.
- **Agent assist:** edit → pollen trail, passing tests → dandelion boost, commit → +250 and a golden seed.
- **Art:** 15×7–8 outlined, shaded 2-frame sprites for the guardians. Shaded hazards and scenery.

### 6.4 Night (the long wait)

- Starts on `rate_limited`. The sky goes dark, the moon rises, fireflies appear, and a big countdown shows *"dawn in 1h 52m (20:10)"*.
- Plants grow on their own overnight (paced by the reset time, so a 5 h night gives one full growth stage, but no more).
- One **night task** that takes under 5 minutes, repeatable once a night (v1.1: e.g. arrange the next day's planting, a small puzzle). Night must *not* demand hours of play.
- Dawn: notification layers fire, the sky brightens, and you get a "morning harvest" summary.

### 6.5 Browser mode (opt-in, user-requested 2026-12-23)

Terminal is the default because it works everywhere. `bugpatch web` adds a richer option; users pick whichever they like (setting: `ui = terminal | web | ask`).

- **Same core, second renderer.** The game logic and pixel art (`game.mjs`) draw into a pixel buffer. The terminal shows it with half-block characters; the browser draws the same buffer on a `<canvas>` (scaled, crisp pixels) and can add sound, mouse, real key-up events and smooth movement.
- **Local only.** A tiny HTTP server on `127.0.0.1` (random port + one-time token in the URL), serving the page plus a server-sent events stream of agent events from the same sensors. No internet needed and nothing leaves the machine.
- **Agent progress panel:** per-project status (working / idle / needs you / rate-limited), recent activity (edits, tests, commits), and the dawn countdown.
- **Getting you back:** when the agent finishes or needs input, the game pauses, the tab title flashes, an optional sound plays and a desktop notification appears (Notification API). Locally, the CLI can also bring the terminal app to the front (macOS `osascript`, Linux `wmctrl` when available).
- **SSH / remote:** run `bugpatch web` on the remote host and forward the port (`ssh -L 7777:127.0.0.1:7777 host`). `bugpatch web` prints the exact command.
- **Launch:** `bugpatch web` opens the default browser (`open` / `xdg-open` / `start`). Optionally a Claude Code hook can open it when a long turn starts (off by default).
- **Non-goal:** hosting it on a public website. It stays a local page.

## 7. Commands

```
bugpatch                 open the garden (default)
bugpatch play            jump straight into Bug Catch
bugpatch pane            open in a split pane (tmux/Zellij) if possible
bugpatch status --line   one-line status for statuslines and prompts
bugpatch emit <kind>     record an event (for agents without adapters / scripts)
bugpatch hooks install   add optional live hooks (Claude Code, Codex), with backup and diff preview
bugpatch hooks remove    restore exactly what was there
bugpatch remind          opt-in: wait for dawn and notify, then exit
bugpatch doctor          report detected terminal, color, unicode, agents, logs and hooks
bugpatch web             open the browser version (local server, same save)
```

## 8. Privacy and safety

- Reads agent logs **locally**, read-only. Extracts only: timestamp, agent, project directory name, tool *category*, success flag, rate-limit reset time and usage %. Never stores prompts, code, file contents or full commands.
- No network access at all (checked in CI by running tests with networking disabled).
- `hooks install` shows a diff, backs up the original file, merges instead of replacing, and keeps anything already there (e.g. an existing Codex `notify` command).
- Hook scripts: append one line, exit 0, finish in under 20 ms, and never write to stdout (Claude Code hook stdout can be shown to the model).

## 9. Left to the builder

- Exact sprite art, palette and animation timings.
- Growth curve numbers and caps (start with the values above and tune by playtesting).
- Precise regexes for test and commit detection.
- Timezone parsing for Claude's reset text: use `Intl` with the IANA zone. If parsing fails, fall back to "night until next activity" (any newer successful assistant message ends night).
- Lock implementation details.

## 10. Decisions (formerly open questions)

1. Name: **bugpatch**. CLI `bugpatch`, npm package `bugpatch`.
2. Hooks: `bugpatch` offers `bugpatch hooks install` once, on first launch, as a one-line hint. It never installs anything without the command being run.
3. License: Apache-2.0 (changed from MIT on 2026-12-23, open source). Open source from day one.
4. Settings live in `<state dir>/config.json`: `sound` (on/off), `bell` (off), `autoFocus` (on), `ui` (`terminal` | `web`). Edit with `bugpatch config <key> <value>`.

## 11. Prototype (spike) scope

> **v1 shipped (0.1.0, 2026-12-23).** The prototype in `prototype/` is superseded by `bin/bugpatch.mjs` + `src/`. (The prototype was later removed from the tree; `git checkout prototype-final` brings it back.) Deviations from this spec made during the build: the run needs a 50×18 pane (not 40×14), because the guardian cards and HUD need it; the Claude Code `SessionStart` "your garden grew" message is not built yet.


A throwaway single-file prototype at `prototype/bugpatch.mjs` to test whether it feels right. It isn't the v1 codebase:
- Reads real Claude Code and Codex logs and shows beds and resources.
- Detects a current rate limit and shows night with a countdown.
- Half-block truecolor sprites, with 256/16-color and ASCII fallback.
- A playable Bug Catch round that pauses on an `emit turn_end` event.
- Clean terminal restore on q, Esc, Ctrl-C and crashes.

**What the prototype showed (2026-12-23)**
- Reading logs with no setup works. On this machine it found 8 beds from 30 days of Claude Code history in about 0.4 s on first run. Later launches read only new bytes.
- Claude's rate-limit reset parsing is correct for same-day, next-day and dated resets, across time zones.
- Half-block truecolor sprites look good. The ASCII fallback is readable but squashed (it halves vertical resolution). It needs its own sprite set in v1.
- Pausing on an agent event works through `emit`, with about 1.5 s latency from polling. Hooks plus a file watch would make it close to instant.
- Balance: history import leaves busy beds full of fruit and quiet beds stuck at seeds. Growth needs a floor (e.g. seeds sprout on their own after N hours).
- Not yet exercised: Windows, tmux passthrough notifications, multiple instances writing at once (no lock in the prototype), the Codex rate-limit path with live data (only `usage` was present locally).
