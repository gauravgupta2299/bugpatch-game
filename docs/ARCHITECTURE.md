# Architecture

bugpatch is plain Node.js (≥ 18, ES modules, no dependencies). One codebase drives two front ends, the terminal and the browser, from the same game code.

## Event flow

```
 agent logs (read-only)                     bugpatch emit / hooks
 ~/.claude/projects/*/*.jsonl   ─┐          <state>/events.jsonl ─┐
 ~/.codex/sessions/**/*.jsonl   ─┤                                │
                                 ▼                                ▼
                   sensors/  (byte-offset cursors, adapters → Event)
                                 │  Event { t, agent, project, kind, ... }
                                 ▼
                   world.mjs  (garden sim: beds, plants, limits, caps) + living.mjs (days, streak, wilting, shop)
                                 │                 │
                 ┌───────────────┘                 └──────────────┐
                 ▼                                                ▼
   term/app.mjs (terminal UI)                        web/server.mjs (SSE + page)
     render.mjs  canvas → ANSI diff                    index.html  canvas → <canvas>
     sound.mjs   WAV + OS player (effects, music)       sfx.mjs     WebAudio
                 └──────────────┬─────────────────────────────────┘
                                ▼
                 game/  (browser-safe: canvas, art, world-draw, runner, screens, sfx, music)
```

## Modules

| Path | Responsibility |
|---|---|
| `bin/bugpatch.mjs` | CLI entry: parses args, dispatches commands, prints usage |
| `src/paths.mjs` | State dir and agent log dirs (`BUGPATCH_HOME`, `XDG_STATE_HOME`, `LOCALAPPDATA`, `CLAUDE_CONFIG_DIR`, `CODEX_HOME`) |
| `src/args.mjs` | Tiny argv parser |
| `src/store.mjs` | Save + config (atomic writes) and the single-writer lock |
| `src/sensors/scan.mjs` | Lists log files, reads only new complete lines (cursor per file), merges sources |
| `src/sensors/claude.mjs`, `codex.mjs`, `manual.mjs` | Log line → Event adapters |
| `src/sensors/project.mjs` | Project name = git root folder name |
| `src/reset-time.mjs` | Parses "resets 8:10pm (Asia/Calcutta)" into a timestamp |
| `src/world.mjs` | Garden simulation: pure functions over the save |
| `src/living.mjs` | The living garden: calendar days, heatmap, streak and dew drops, wilting and pests (one step per finished day), the nectar shop, the record |
| `src/game/season.mjs` | Seasons from the calendar and how each looks (browser-safe) |
| `src/game/sfx.mjs`, `src/game/music.mjs` | Sound recipes and the one renderer both front ends use; the six music loops (note text) and which plays where |
| `src/agents.mjs` | Where each agent keeps its files (every Claude Code and Codex folder, one per account) |
| `src/play-link.mjs` | The statusline's ▶ Play link and the background server it opens |
| `src/update.mjs` | The daily "a new version is out" check (bugpatch's one network request) and `upgrade` |
| `src/glue.mjs` | Between the garden and a run: which bed you fly over, payouts, the garden view |
| `src/game/*` | Everything visual and the game itself. **No Node APIs** (served to the browser as-is) |
| `src/game/progress.mjs` | Trophies, the daily seeded run, guardian colours: pure functions over the save, shared by both front ends |
| `src/game/pad.mjs`, `keys.mjs`, `tabs.mjs` | The browser's gamepad, shared keys, and one bugpatch tab at a time |
| `src/term/*` | Terminal only: capabilities, renderer, keys, sound, notifications, the app loop |
| `src/web/*` | Local server and the browser page |
| `src/hooks/install.mjs`, `setup.mjs` | `hooks install/remove/status` and the guided `setup`: backups, the diff preview, confirmation |
| `src/hooks/adapters.mjs` | One adapter per agent (Claude Code, Codex, Antigravity, Aider, OpenCode, the tmux key): plan, strip, detect, plus the recorded originals |
| `src/proc.mjs` | `onPath` and `spawnDetached`, shared by sound, notifications, the reminder and the Codex wrapper |
| `src/hooks/codex-notify.mjs` | Codex notify wrapper (chains your previous notifier) |
| `src/cli/emit.mjs` | `bugpatch emit`, kept tiny: it imports only what it needs |
| `src/remind.mjs`, `src/pane.mjs` | Dawn reminder, split-pane launcher |

## Key decisions

- **Pixels, not characters.** Screens draw into a `Canvas` of RGB pixels (plus a text overlay). The terminal packs two vertical pixels into each cell with `▀` (foreground = top, background = bottom) and rewrites only cells that changed. The browser draws the same buffer onto a `<canvas>`.
- **Time, not background processes.** Growth, offline catch-up and night all come from timestamps. Nothing runs while bugpatch is closed (except `remind`, which you opt into and which exits after one notification).
- **Read-only sensing.** Logs are read from a stored byte offset, keyed by a hash of the path (the save holds no paths) together with the file's inode. Partial last lines wait for the next read; a truncated or replaced file is re-read from the start; positions for deleted files are dropped. Files older than 30 days are skipped on first sight. The `bugpatch emit` inbox is rotated once it is read and grows past 256 KB.
- **One writer.** The first window takes `<state>/writer.lock` (a pid file). Other windows read the save every 5 s and never write it; they take over when the writer exits.
- **Deterministic game.** All randomness in a run goes through `g.rng` (seeded `mulberry32` in tests and the soak script), so a seed plus inputs replays exactly.
- **Rate-limit caps.** Per project and hour: 10 prompts, 30 edits, 12 test results, 6 commits count toward the garden, so a runaway loop can't flood it.

## Testing

- `npm test`: unit and integration tests (`node:test`), including CLI runs against temp dirs, the web server over real HTTP, hooks against temp config files, the WAV format and the music loops.
- `npm run soak`: a bot plays 30 seeded runs per guardian and fails on any exception.
- `node scripts/screenshot.mjs` and `node scripts/demo.mjs`: regenerate `docs/img/` (PNGs, the logo and the demo GIF) from sample data.
- CI also runs the whole suite inside a network namespace with only loopback (the `offline` job).
