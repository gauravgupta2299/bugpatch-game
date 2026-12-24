# Adapters: how agents feed the garden

Every source turns into the same **Event**:

```js
{ t: 1766400000000,          // epoch ms
  agent: "claude",           // any short name
  project: "my-app",         // a folder / repo name (never a full path)
  kind: "edit",              // see below
  until: 1766418000000,      // only for rate_limited: when tokens come back
  term: "ghostty",           // optional: the terminal the agent runs in ($TERM_PROGRAM)
  app: "com.mitchellh.ghostty" } // optional, macOS: that terminal's app ($__CFBundleIdentifier)
```

`bugpatch emit` and Codex's `notify` fill in `term` and `app` from the agent's environment. The browser uses them, on macOS, to bring that agent's terminal back to the front when it finishes; elsewhere they're ignored.

| kind | Garden effect | In a run |
|---|---|---|
| `prompt` | plants a seed (up to 5 per bed, 7 with bought slots, then banks seeds) | — |
| `edit` | water: a plant grows | drops a pollen trail |
| `test_pass` | sun: every plant grows, and one pest leaves | drops a dandelion boost |
| `test_fail` | compost: a little growth | — |
| `commit` | a plant blooms | +250 and a golden seed |
| `turn_end` | — | pauses: "finished" |
| `needs_input` | — | pauses: "needs your input" |
| `rate_limited` | night falls until `until` | the world turns to night |

`prompt`, `edit`, `test_pass`, `test_fail` and `commit` also mark the day as active on the heatmap and keep the bed from wilting.

Built-in adapters also produce `ok` (the agent is responding again, which ends night early) and `usage` (Codex usage %).

## Built in

- **Claude Code**: `projects/*/*.jsonl` in every Claude Code folder: `CLAUDE_CONFIG_DIR`, `~/.claude`, each `~/.claude-*` that holds Claude Code's files (one per account), and any folder added in `bugpatch setup`. Each real folder is read once, so a link like `~/.claude → ~/.claude-personal` doesn't count anything twice, and a session log found again in another folder (a backup copy) is skipped. Hooks go only into folders you confirmed: the one `CLAUDE_CONFIG_DIR` names, `~/.claude`, and those you said yes to in `bugpatch setup` (a `~/.claude-*` it merely found could be a backup). A `CLAUDE_CONFIG_DIR` / `CODEX_HOME` set only inside the agent is remembered, so every bugpatch window reads it. Tool calls named Edit/Write/MultiEdit/NotebookEdit count as edits. Bash commands matching common test runners (npm/pnpm/yarn/bun test, pytest, go test, cargo test, jest, vitest, …) count as tests, and their result decides pass or fail. `git commit` counts as a commit when it succeeds. The synthetic `rate_limit` message gives the reset time.
- **Codex**: `sessions/YYYY/MM/DD/rollout-*.jsonl` in every Codex folder: `CODEX_HOME`, `~/.codex`, each `~/.codex-*` that holds Codex's files, and any added in `bugpatch setup`. `apply_patch` counts as an edit. Shell calls are matched the same way, using the exit code from the output. `token_count` events give `rate_limits` (used %, `resets_at`).

## Anything else: `bugpatch emit`

```sh
bugpatch emit <kind> [--agent name] [--project name] [--minutes n]
```

It appends one line to `<state>/events.jsonl` and exits 0 silently, even on errors, so it is safe in hooks. `--project` defaults to the current git repo's name. `--minutes` sets how long a `rate_limited` night lasts (default 120).

## Through the agent's own hooks (`bugpatch hooks install`)

These agents don't get a log reader; their hook settings tell bugpatch instead. `hooks install` (and `setup`) adds each one only if that agent's config exists, shows the diff, keeps a backup, and `hooks remove` puts the original bytes back.

| Agent | File | What bugpatch adds | Events |
|---|---|---|---|
| **Claude Code** | `~/.claude/settings.json` | `UserPromptSubmit`, `Stop`, `Notification`, `SessionStart` (the "garden grew" greeting) | prompt, turn end, needs you |
| **Codex** | `~/.codex/config.toml` | `notify = [node, codex-notify.mjs]`, which calls your previous `notify` too | turn end |
| **Antigravity** (Gemini CLI's successor) | `~/.gemini/config/hooks.json` | a hook named `bugpatch`: `PostToolUse` on `write_file\|edit_file`, `Stop`, and `PreInvocation` | edit, turn end, turn start |
| **Aider** | `~/.aider.conf.yml` | `notifications: true` and `notifications_command` | turn end (reply ready) |
| **OpenCode** | `~/.config/opencode/plugins/bugpatch.js` | a plugin listening for `session.idle`, `file.edited` and permission events | turn end, edit, needs you |
| **tmux** (`setup` only) | `~/.tmux.conf` | `bind-key B split-window … bugpatch` | prefix + B opens a pane |
| **iTerm2** (`setup` only) | `~/Library/Application Support/iTerm2/DynamicProfiles/bugpatch.json` (a file of bugpatch's own; iTerm2's preferences are never edited) | a "bugpatch" profile that runs the game and closes when it quits | bind it once: Settings → Keys → Key Bindings → + → "Split Vertically with Profile" → bugpatch |

Notes:

- **Antigravity** hooks print `{}` (`emit … --json`), since Antigravity reads hook output as JSON. It has no "prompt submitted" or "needs input" event, so `PreInvocation` (before every model call) is used: `emit invoke` compares the latest prompt with the last one it saw in that conversation (a 16-character hash, never the text). A new prompt starts a turn; the same one again keeps it live. With `bugpatch setup`, the Antigravity CLI's statusline (`~/.gemini/antigravity-cli/settings.json`, `statusLine` with `stack_with_default`) shows the garden and ▶ Play below its own line.
- **Aider**: if your config already sets `notifications_command`, bugpatch leaves it alone and tells you; add `bugpatch emit turn_end --agent aider` to your own command instead.
- **OpenCode** event names come from its plugin docs; if a release renames them, `bugpatch hooks install` again after updating bugpatch.
- **Cursor CLI** and **Amp**: not built in. Cursor's hooks (`~/.cursor/hooks.json`) can call `bugpatch emit turn_end --agent cursor` from a `stop` hook. Amp has no hook setting yet; use the wrapper below.

### Recipes

**Any CLI agent**: wrap the command:

```sh
alias aider='bugpatch emit prompt --agent aider; command aider; bugpatch emit turn_end --agent aider'
```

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
