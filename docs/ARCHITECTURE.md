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
                   world.mjs  (garden sim: beds, plants, limits, caps)
                                 │                 │
                 ┌───────────────┘                 └──────────────┐
                 ▼                                                ▼
   term/app.mjs (terminal UI)                        web/server.mjs (SSE + page)
     render.mjs  canvas → ANSI diff                    index.html  canvas → <canvas>
     sound.mjs   WAV + OS player                        sfx.mjs     WebAudio
                 └──────────────┬─────────────────────────────────┘
                                ▼
                 game/  (browser-safe: canvas, art, world-draw, runner, screens, sfx)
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
| `src/glue.mjs` | Between the garden and a run: which bed you fly over, payouts, the garden view |
| `src/game/*` | Everything visual and the game itself. **No Node APIs** (served to the browser as-is) |
| `src/term/*` | Terminal only: capabilities, renderer, keys, sound, notifications, the app loop |
| `src/web/*` | Local server and the browser page |
| `src/hooks/*` | `hooks install/remove` and the Codex notify wrapper |
| `src/remind.mjs`, `src/pane.mjs` | Dawn reminder, split-pane launcher |

## Key decisions

- **Pixels, not characters.** Screens draw into a `Canvas` of RGB pixels (plus a text overlay). The terminal packs two vertical pixels into each cell with `▀` (foreground = top, background = bottom) and rewrites only cells that changed. The browser draws the same buffer onto a `<canvas>`.
- **Time, not background processes.** Growth, offline catch-up and night all come from timestamps. Nothing runs while bugpatch is closed (except `remind`, which you opt into and which exits after one notification).
- **Read-only sensing.** Logs are read from a stored byte offset. Partial last lines wait for the next read, and a truncated (rotated) file is re-read from the start. Files older than 30 days are skipped on first sight.
- **One writer.** The first window takes `<state>/writer.lock` (a pid file). Other windows read the save every 5 s and never write it; they take over when the writer exits.
- **Deterministic game.** All randomness in a run goes through `g.rng` (seeded `mulberry32` in tests and the soak script), so a seed plus inputs replays exactly.
- **Rate-limit caps.** Per project and hour: 10 prompts, 30 edits, 12 test results, 6 commits count toward the garden, so a runaway loop can't flood it.

## Testing

- `npm test`: unit and integration tests (`node:test`), including CLI runs against temp dirs, the web server over real HTTP, hooks against temp config files, and the WAV format.
- `npm run soak`: a bot plays 30 seeded runs per guardian and fails on any exception.
- `node scripts/screenshot.mjs`: regenerates `docs/img/*.png` from sample data.
