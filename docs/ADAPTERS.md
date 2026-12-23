# Adapters: how agents feed the garden

Every source turns into the same **Event**:

```js
{ t: 1766400000000,          // epoch ms
  agent: "claude",           // any short name
  project: "my-app",         // a folder / repo name (never a full path)
  kind: "edit",              // see below
  until: 1766418000000 }     // only for rate_limited: when tokens come back
```

| kind | Garden effect | In a run |
|---|---|---|
| `prompt` | plants a seed (up to 5 per bed, then banks seeds) | — |
| `edit` | water: a plant grows | drops a pollen trail |
| `test_pass` | sun: every plant grows | drops a dandelion boost |
| `test_fail` | compost: a little growth | — |
| `commit` | a plant blooms | +250 and a golden seed |
| `turn_end` | — | pauses: "finished" |
| `needs_input` | — | pauses: "needs your input" |
| `rate_limited` | night falls until `until` | the world turns to night |

Built-in adapters also produce `ok` (the agent is responding again, which ends night early) and `usage` (Codex usage %).

## Built in

- **Claude Code**: `$CLAUDE_CONFIG_DIR/projects/*/*.jsonl` (default `~/.claude`). Tool calls named Edit/Write/MultiEdit/NotebookEdit count as edits. Bash commands matching common test runners (npm/pnpm/yarn/bun test, pytest, go test, cargo test, jest, vitest, …) count as tests, and their result decides pass or fail. `git commit` counts as a commit when it succeeds. The synthetic `rate_limit` message gives the reset time.
- **Codex**: `$CODEX_HOME/sessions/YYYY/MM/DD/rollout-*.jsonl` (default `~/.codex`). `apply_patch` counts as an edit. Shell calls are matched the same way, using the exit code from the output. `token_count` events give `rate_limits` (used %, `resets_at`).

## Anything else: `bugpatch emit`

```sh
bugpatch emit <kind> [--agent name] [--project name] [--minutes n]
```

It appends one line to `<state>/events.jsonl` and exits 0 silently, even on errors, so it is safe in hooks. `--project` defaults to the current git repo's name. `--minutes` sets how long a `rate_limited` night lasts (default 120).

### Recipes

**Aider**: wrap the command, or use its notifications:

```sh
alias aider='bugpatch emit prompt --agent aider; command aider; bugpatch emit turn_end --agent aider'
```

**Gemini CLI**: hooks in `~/.gemini/settings.json` (if your version supports hooks), or the same wrapper alias as above.

**Your own scripts and CI**:

```sh
npm test && bugpatch emit test_pass --agent ci || bugpatch emit test_fail --agent ci
git commit -m "…" && bugpatch emit commit
```

**Codex by hand** (if `hooks install` refused because your `notify` spans several lines): set `notify = ["node", "/path/to/bugpatch/src/hooks/codex-notify.mjs"]`, and save your previous notifier argv as JSON in `<state>/codex-notify-original.json` as `{"line": null, "argv": [...]}` so it keeps running.

## Writing a new built-in adapter

1. Add `src/sensors/<agent>.mjs` exporting `<agent>Events(file, lines, mem) → Event[]`. `mem` is a `Map` you can use for per-file state (pending tool calls, cwd).
2. Never put prompt text, file paths or commands into an Event. Only the fields above.
3. Wire it into `scanAll` in `src/sensors/scan.mjs` with the log root and directory depth.
4. Add a fixture under `test/fixtures/<agent>/` and tests like `test/sensors.test.mjs`, including a check that no secret strings leak.
