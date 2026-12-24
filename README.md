<div align="center">

<img src="docs/img/logo.png" width="120" alt="Patch, the bugpatch ladybug">

# bugpatch

**A tiny endless flyer for the minutes your coding agent is busy, or the hours your tokens are gone.**

[![npm](https://img.shields.io/npm/v/bugpatch?color=56d364)](https://www.npmjs.com/package/bugpatch)
[![CI](https://github.com/gauravgupta2299/bugpatch-game/actions/workflows/ci.yml/badge.svg)](https://github.com/gauravgupta2299/bugpatch-game/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-blue)](LICENSE)
![Node 18+](https://img.shields.io/badge/node-%E2%89%A518-339933)
![Zero dependencies](https://img.shields.io/badge/dependencies-0-success)

[Install](#install) · [Use it with your agent](#use-it-with-your-agent) · [How to play](#how-to-play) · [The garden](#the-garden) · [The game](#the-game) · [Commands](#commands) · [Contributing](CONTRIBUTING.md)

Read this in: **English** · [Español](docs/i18n/README.es.md) · [简体中文](docs/i18n/README.zh-CN.md) · [हिन्दी](docs/i18n/README.hi.md) · [日本語](docs/i18n/README.ja.md)

</div>

Your agent's real work grows a pixel garden: every prompt plants a seed, edits water it, passing tests bring sun, and commits make it bloom. While you wait, fly a dragonfly, hummingbird or bat through that garden in an endless side-scroller. When your agent finishes or needs you, the game pauses and tells you. When you hit your usage limit, night falls with a countdown to dawn, when your tokens come back.

It runs in your terminal (any terminal, over SSH, in tmux) or in your browser. Zero dependencies, one tiny network request (a daily "is there a new version?" check you can turn off), and it only ever *reads* your agent's logs.

![bugpatch: the garden your agent grew, then a run through it](docs/img/demo.gif)

| Flying through your garden | Pick a guardian |
|---|---|
| ![play](docs/img/play.png) | ![select](docs/img/select.png) |

| Night: out of tokens, counting down to dawn | Browser mode, with live agent activity |
|---|---|
| ![night](docs/img/night.png) | ![browser](docs/img/browser.png) |

## Install

bugpatch needs Node.js 18 or newer (`node --version`); Homebrew and apt install it for you. bugpatch itself has no dependencies.

| How | Command | Notes |
|---|---|---|
| **npx** (try it, nothing installed) | `npx bugpatch` | Hooks need a permanent install |
| **npm** (macOS, Linux, Windows) | `npm i -g bugpatch` | Also works with `pnpm add -g` and `bun add -g`. On Windows, get Node from [nodejs.org](https://nodejs.org) or `winget install OpenJS.NodeJS.LTS` |
| **Homebrew** (macOS / Linux) | `brew install gauravgupta2299/bugpatch/bugpatch` | Installs Node for you, plus `man bugpatch` |
| **Debian / Ubuntu** (apt) | see [apt repository](#apt-repository) below, then `sudo apt-get install bugpatch` | Installs your distro's Node; if that's older than 18, get one from [NodeSource](https://github.com/nodesource/distributions) |
| **Debian / Ubuntu** (.deb) | download `bugpatch_<version>_all.deb` from [Releases](https://github.com/gauravgupta2299/bugpatch-game/releases), then `sudo apt install ./bugpatch_*_all.deb` | Same, without adding a repository |
| **Nix** | `nix run github:gauravgupta2299/bugpatch-game` | `nix profile install …` to keep it |
| **From source** | `git clone https://github.com/gauravgupta2299/bugpatch-game && cd bugpatch-game && npm link` | For hacking on it |

Check it worked: `bugpatch --version`, then `bugpatch doctor`.

### apt repository

```sh
echo "deb [trusted=yes] https://gauravgupta2299.github.io/bugpatch-game/apt ./" | sudo tee /etc/apt/sources.list.d/bugpatch.list
sudo apt-get update && sudo apt-get install bugpatch
```

The repository is served over HTTPS from GitHub Pages but isn't signed yet (`trusted=yes`); signing is on the [TODO list](docs/TODO.md).

## Quick start

1. Open a second terminal pane next to your agent (or run `bugpatch pane` inside tmux / Zellij).
2. Run `bugpatch`. The first time, it offers to set up your agents: say **yes** (or run `bugpatch setup` any time). Then you'll see one garden bed per project your agents have worked on.
3. Press `b` to play. When your agent finishes a turn, a card pops up: *"claude finished · my-app"*, with **Enter** to keep playing or **b** to go back to your agent.
   In Claude Code, the statusline always has a **▶ Play** link, and while your agent works it says so: `claude is working 2m 10s · ▶ Play in the meantime`. Cmd+click (Ctrl+click on Windows/Linux) opens the game in your browser, which pauses and brings your terminal back when the agent finishes. Links work in iTerm2, Kitty, WezTerm, Ghostty and most modern terminals; inside tmux or over ssh they may be stripped. Where they can't be clicked (macOS Terminal.app), it shows the command instead: `bugpatch web`. ([What you get with each agent and terminal](#what-you-get-with-each-agent-and-terminal).) To play in the terminal instead, use a key: in tmux, `prefix + B` opens the game beside your agent; in iTerm2, `bugpatch setup` adds a "bugpatch" profile and you bind it to a key once (Settings → Keys → Key Bindings → + → e.g. ⌘⇧B → "Split Vertically with Profile" → bugpatch). Claude Code itself has no shortcut that can start another program. Turn the link off: `bugpatch config playLink off`.
### Setup (recommended for every agent)

`bugpatch setup` lists the agents it found (every Claude Code folder, Codex, Antigravity, Aider, OpenCode), asks for any folder it missed, then asks before each step: live hooks, the statusline and a key that opens the game beside your agent (tmux, iTerm2). It shows every change first, keeps a backup of each file, and `bugpatch hooks remove` undoes it. `bugpatch` offers it once, the first time it runs.

| | Without setup | With setup |
|---|---|---|
| **Claude Code**, **Codex** | the garden grows from their session logs, a few seconds behind | the run pauses the moment a turn ends; Claude Code's statusline gets the ▶ Play link |
| **Antigravity**, **Aider**, **OpenCode** | not seen: they have no logs bugpatch can read | they grow the garden and pause your run; Antigravity's statusline gets the ▶ Play link |
| **Your terminal** | start the game yourself with `bugpatch` | a key opens it beside your agent (tmux `prefix + B`, an iTerm2 profile) |

Run it again (or `bugpatch hooks install`) after upgrading if `bugpatch doctor` says a hook is out of date. Any other tool or script can join in with `bugpatch emit` (see [docs/ADAPTERS.md](docs/ADAPTERS.md)).

## Use it with your agent

bugpatch runs **beside** your agent, not inside it: agent tools like Claude Code's `!` run commands without a keyboard, so the game needs its own pane. It finds Claude Code and Codex on its own by reading their logs (read-only), so there's nothing to configure.

**1. Open a pane next to the agent**

| Where you run your agent | How to get a second pane |
|---|---|
| tmux / Zellij | `bugpatch pane` splits for you (or tmux `Ctrl-b %`) |
| iTerm2 / Ghostty (macOS) | `Cmd+D`, then run `bugpatch` |
| WezTerm | `Ctrl+Shift+Alt+%` |
| Windows Terminal | `Alt+Shift+D` |
| VS Code / Cursor / Windsurf terminal | the split-terminal button |
| No splits at all | `bugpatch web` and play in a browser tab |

**2. Optional: instant pause.** Without hooks, bugpatch notices within about 2 seconds that your agent finished. With hooks it's immediate:

```sh
bugpatch hooks install --dry-run   # see exactly what would change
bugpatch hooks install             # every agent it finds, with backups
```

**3. Optional: a status line**

```jsonc
// Claude Code: ~/.claude/settings.json
"statusLine": { "type": "command", "command": "bugpatch status --line" }
```

```sh
# tmux: ~/.tmux.conf
set -g status-right '#(bugpatch status --line)'
```

Starship / powerlevel10k: add a custom segment that runs `bugpatch status --line`.

**Agents without built-in support** (Cursor CLI, Amp) and your own scripts can feed the garden with one-line events:

```sh
bugpatch emit prompt --agent aider       # a seed
bugpatch emit commit --agent aider       # a bloom
bugpatch emit turn_end --agent aider     # pauses the run
```

Recipes for each tool are in [docs/ADAPTERS.md](docs/ADAPTERS.md).

**When you hit your usage limit,** night falls with a countdown to the reset time it read from your agent. Close bugpatch if you like: `bugpatch remind` sends one desktop notification when your tokens are back.

## What you get with each agent and terminal

Everything else (the garden, the game, `bugpatch`, `bugpatch web`) is the same everywhere. What differs is how much each agent tells bugpatch, and what your terminal can do with a link or a key.

**Agents**

| | Claude Code | Codex | Antigravity | Aider | OpenCode |
|---|---|---|---|---|---|
| How bugpatch hears from it | its logs (read-only) + hooks | its logs (read-only) + `notify` | hooks | `notifications_command` | a plugin |
| Garden grows from | prompts, edits, tests, commits | prompts, edits, tests, commits | prompts, file edits | finished turns | file edits |
| "*agent* is working" | ✓ | ✓ | ✓ | – | – |
| Run pauses when it finishes | ✓ | ✓ | ✓ | ✓ | ✓ (also when it asks for permission) |
| ▶ Play link inside the agent | ✓ its statusline, redrawn every 5 s | – Codex's status line takes only its own items (custom ones need an experimental MCP provider: on the [to-do list](docs/TODO.md)) | ✓ below Antigravity's own status line, redrawn when the agent's state changes | – no status line | – would need a TUI plugin ([to-do](docs/TODO.md)) |
| Night when it hits its usage limit | ✓ | ✓ (with % used) | – | – | – |

Every column above assumes `bugpatch setup` has run. Without it, Claude Code and Codex still grow the garden from their logs (a moment later, with no instant pause and no ▶ Play link), and Antigravity, Aider and OpenCode aren't seen at all ([setup](#setup-recommended-for-every-agent)).

**Terminals**

| | ▶ Play link (Cmd/Ctrl+click) | One key opens the game beside your agent |
|---|---|---|
| **iTerm2** | ✓ | ✓ `bugpatch setup` adds a "bugpatch" profile; bind it once: Settings → Keys → Key Bindings → + → ⌘⇧B → "Split Vertically with Profile" → bugpatch |
| **Ghostty** | ✓ | its keys can't start a program: split (⌘D / Ctrl+Shift+O) and run `bugpatch` |
| **WezTerm** | ✓ | add to `wezterm.lua` keys: `{ key = 'B', mods = 'CMD\|SHIFT', action = wezterm.action.SplitPane { direction = 'Right', command = { args = { 'bugpatch' } } } }` |
| **kitty** | ✓ | add to `kitty.conf`: `map ctrl+alt+b launch --location=vsplit bugpatch` |
| **tmux** (in any terminal) | only if tmux passes links on (tmux 3.4+: `set -as terminal-features ',*:hyperlinks'`) | ✓ `prefix + B` (`bugpatch setup` adds it) |
| **Zellij** | depends on the terminal | `bugpatch pane` |
| **Windows Terminal** | ✓ | split (Alt+Shift+D) and run `bugpatch` |
| **VS Code / Cursor** | ✓ | the terminal's split button, then `bugpatch` |
| **macOS Terminal.app** | – shows `▶ Play: run bugpatch web` instead | new tab (⌘T) and run `bugpatch` |

If the link shows but can't be clicked, the agent may not have detected link support: start Claude Code with `FORCE_HYPERLINK=1 claude`. Only iTerm2 has been tried by hand so far; the other rows follow each terminal's documentation. Over ssh the link points at the remote machine: forward the port (`ssh -L`) as `bugpatch web` prints.

## Terminal or browser?

Both share the same save, so play wherever you like.

- **Terminal** (`bugpatch`): runs anywhere, including SSH and tmux. Uses half-block pixels and truecolor when available, and falls back to 256 or 16 colours or plain ASCII.
- **Browser** (`bugpatch web`): bigger and smoother. It runs a local server bound to 127.0.0.1 with a one-time token. The side panel shows what your agents are doing live. When any agent finishes (Claude Code, Codex, Antigravity, Aider, OpenCode), your run pauses with a sound, the tab title flashes, and a browser notification shows if you allow it, on every OS. On macOS the page can also bring that agent's own terminal back to the front (with [setup](#setup-recommended-for-every-agent); it works inside tmux too): Antigravity in Ghostty brings Ghostty back, Claude Code in iTerm2 brings iTerm2. Windows and Linux have no dependable way for a page to raise another app's window (Wayland forbids it), so there you switch back yourself. To make it the default: `bugpatch config ui web`.

## How to play

bugpatch is two games that feed each other: a **garden** your agent's real work grows, and a **flight** you play while it works.

1. **Work with your agent.** Every prompt, edit, test and commit grows the bed for that project, and marks today on your **activity heatmap**. Work on consecutive days and your **🔥 streak** grows, and with it a bonus on everything (up to ×2).
2. **Play while it works.** Click **▶ Play** in your statusline (or run `bugpatch`, press `b`). Fly a guardian over your own garden: catch pollen, dodge hazards, catch the **aphids** that have got into your beds. Your agent helps mid-flight, and the run pauses when it finishes or needs you.
3. **Harvest.** Ripe fruit (`h`) and runs pay **nectar**. Pick fruit before a quiet spell: unharvested fruit rots when a bed wilts.
4. **Spend.** In the nectar shop (`$`) revive a wilted bed, give a bed a 6th or 7th plant, unlock new flowers, or buy a **dew drop** that saves your streak on a day off.
5. **Keep it alive.** Beds you stop working on **wilt** after two quiet days, and **pests** arrive after five. Come back, and they recover. The heatmap, your best streak and every bed you have grown are kept for good on the **pressed flowers** page (`t`, then `tab`).

Only your agent's work counts as activity: playing, harvesting and buying never fill in a day. The game helps in other ways (aphids, nectar), but your streak is your coding.

## The garden

Each project your agents work in is a **bed** with 5 plants (7 with bought slots), and your agent's real work grows them. Beds are per project, not per agent: when Claude Code, Codex and Antigravity all work in one repo they grow the same bed, which shows its status, then every agent that worked there, the most recent first (`working… · codex & claude & antigravity`). Names that don't fit tick slowly across, in the terminal and the browser (with reduce motion on they end in `…`).

| Your agent… | In the garden |
|---|---|
| sends a prompt | plants a seed (once a bed is full, 5 plants or 7 with bought slots, extra prompts bank spare seeds) |
| edits a file | water: one plant grows |
| passes tests | sun: every plant in the bed grows |
| fails tests | compost: a little growth |
| commits | a plant jumps to bloom |
| (time passes) | everything grows slowly, even while bugpatch is closed |

Plants go sprout → leaf → bud → **bloom** → **ripe fruit**. Ripe fruit waits for you: press **`h`** to harvest it into **nectar** (5 each, times your streak bonus). A picked plant makes way for a new sprout from a spare seed, or drops back to a bud, so the garden keeps growing. A busy agent ripens a bed within the hour, and the garden says when there's fruit to pick.

### Heatmap and streak

The top of the garden shows the last 16 weeks, a square a day, shaded by how much your agents did that day (like a GitHub contribution graph), and your streak:

```
winter · streak 9 days · ×1.3 · dew 1
```

- **Streak:** consecutive days with agent work. Today doesn't break it until the day is over.
- **Streak bonus:** growth from agent work, run nectar and harvest nectar are multiplied by 1 + streak/30, up to **×2** at 30 days.
- **Dew drops:** missed days spend them when you come back, one a day, and the streak survives. They are only spent if they cover the whole break, so a long holiday keeps them for next time. You earn one every 7 streak days (hold 2 at most), or buy one for 40 nectar.

### Wilting, pests and seasons

| When a bed is quiet for… | What happens |
|---|---|
| 1–2 days | Nothing: a weekend never costs anything. |
| 3+ days | It **wilts**: every plant loses half a stage a day, ripe fruit rots, and it stops growing by itself. The bed says `wilting · 4 days quiet`. |
| 5+ days | **Pests** arrive, one more each day. A plant with a pest doesn't grow and wilts twice as fast. |
| about 9 days | The bed is bare soil. |
| 30 days, once bare | It moves to your record (pressed flowers) and leaves the garden. Work there again and it starts fresh. |

Work in the project again and wilting stops at once. Pests leave one per active day, one per passing test, and one per **aphid** you catch in a run over that bed. Wilting counts from the day you upgraded, never from older history.

**Seasons** follow the calendar (spring Mar–May, summer Jun–Aug, autumn Sep–Nov, winter Dec–Feb; `bugpatch config hemisphere south` flips them). Petals, leaves or snow fall over the garden and your garden's first area in a run, and time-based growth is ×1.25 in spring and ×0.75 in winter.

### The nectar shop (`$`)

| Item | Nectar | What it does |
|---|---|---|
| Revive a bed | 15 a plant | Wilted plants (even bare ones) come back to where they were, pests are gone, and the bed gets a fresh 2-day grace. |
| Extra plant slot | 150, then 300 | That bed holds a 6th, then a 7th plant, in the garden and in your runs. |
| New flower | 100 | Tulip, bluebell, then sunflower: new sprouts can be one. |
| Dew drop | 40 | Saves your streak through a missed day (hold 2). |
| Guardian colours | 60–200 | On the guardian screen (`u`). |

In the shop: `↑` `↓` choose, `←` `→` pick the bed, `enter` buy, `q` back. In the browser, the shop is in the side panel.

### Pressed flowers

Your permanent record: best streak, active days, lifetime blooms, fruit harvested, pests caught, and every bed you have ever grown (with its first and last day), including beds that went fallow. It only ever grows. Press `t` in the garden, then `tab`.

## The game

An endless side-scrolling flight. The world keeps coming and speeds up; you fly through it.

| Guardian | Ability (space) | Strength |
|---|---|---|
| **DART** dragonfly | DASH: burst forward, smashing anything in the way | power |
| **HUM** hummingbird | ZIP: instant hop up/down, untouchable for a moment | speed |
| **NOX** bat | SONAR: blasts nearby danger, pulls in pollen | +1 life |

- **Grab (points):** glowing pollen +10, nectar +25, star-flowers +100, plus distance. Quick streaks multiply points up to ×5. Flying very close to danger without touching it scores **CLOSE! +15**.
- **Avoid (lose a heart):** wasps, spiders on threads, thorny brambles, frogs (in the pond), moth swarms at night, scorpions in the desert, hail in the snow and pigeons on the rooftops. Webs don't cost a heart, but they slow you down.
- **Power-ups (in bubbles):** extra heart, shield (blocks one hit), magnet, golden seed (×2 points), dandelion boost (fast and untouchable).
- **The world changes as you fly:** your garden (with your real plants) → meadow → orchard → lily pond → night garden → desert bloom → snowy garden → rooftops, then it loops. Each new area gives +200.
- **Your agent helps:** an edit drops a pollen trail, passing tests drop a dandelion boost, and a commit gives +250 and a golden seed.
- **Your bed's pests:** a run flies over the bed with the most pests (press `b` on the guardian screen for another bed). Its pests come along as **aphids**: catch one (+30) and that bed has one pest fewer. Your garden's first area shows the season, and wilted or infested plants as they are.
- **Rewards:** every 25 points becomes 1 nectar for your garden (times your streak bonus). Bests are kept per guardian.
- **Daily run:** press `tab` on the guardian screen (or `bugpatch play --daily`) for the same course everyone gets today. Your daily best is kept separately.
- **Colours:** spend nectar on new colours for each guardian (`u` to unlock, `c` to switch).
- **Trophies:** 15 achievements, from *First flight* to *Evergreen* (a 30-day streak) and *Aphid hunter*. See them on the shelf with `t` in the garden; `tab` turns to your record.
- **Gamepad:** in the browser, stick or d-pad to fly, A for your ability, Start to pause.
- **Accessibility:** `bugpatch config reduceMotion on` removes screen shake and flashes (the browser also follows your OS setting); `bugpatch config colorblind on` outlines every hazard in black and white.

**Keys:** arrows / WASD / hjkl to fly · space for your ability · `p` pause · `m` sound · `M` (shift+m) music · `q` end the run.
**Guardian screen:** `←` `→` choose · `enter` fly · `b` bed · `tab` daily run · `c` colour · `u` unlock a colour.
**Garden:** `b` play · `h` harvest ripe fruit · `$` nectar shop · `t` trophies and record · `tab` more beds · `n` preview night · `m` sound · `M` music · `q` quit.

## Sound

Terminals can't play audio, so bugpatch writes tiny synthesized WAV effects to its state folder and plays them with your OS player: `afplay` (macOS), `paplay` / `pw-play` / `aplay` (Linux), or PowerShell (Windows). Sound is on by default when local and off over SSH. Turn it off with `m`, `--mute`, or `bugpatch config sound off`. The browser version uses the same sounds through WebAudio.

**Music** (off by default): six original 8-bit loops, one per mood. The garden has its own calm tune (a slow night one while your agent is out of tokens), and in a run each area plays its track: bright in the meadow and orchard, wistful at the lily pond, sparse at night and in the desert, bells in the snow, busy on the rooftops. It stops while you're paused and at game over. Turn it on with `M` (shift+m; `m` is the effects), `bugpatch config music on`, or the "music" box in the browser. It plays quieter than the effects, through the same players, so it works with any agent and in any terminal on macOS, Linux and Windows (not over SSH, which has no local audio). Each track is written once to the state folder as a WAV (about 0.6–1.1 MB each). The tunes are original, composed for bugpatch as note text in `src/game/music.mjs`, and Apache-2.0 like the rest of the code.

## Hooks

`bugpatch hooks install` adds four Claude Code hooks (prompt, stop, notification and the session-start greeting), chains a Codex `notify` command, and connects Antigravity, Aider and OpenCode through their own hook settings, for each agent it finds ([details](docs/ADAPTERS.md#through-the-agents-own-hooks-bugpatch-hooks-install)). `bugpatch setup` does the same step by step, plus the statusline and a terminal key. It always shows a diff first, writes a timestamped backup next to each file, keeps anything already there (an existing Codex `notify` keeps working), and `bugpatch hooks remove` restores the files exactly. Hooks append one line to bugpatch's own event file and print nothing. Use `--dry-run` to preview, or `--yes` to skip the prompt.

## Commands

| Command | What it does |
|---|---|
| `bugpatch` | Open the garden (default) |
| `bugpatch play` | Jump straight into a run |
| `bugpatch web` | Play in your browser (`--port N`, `--no-open`) |
| `bugpatch pane` | Open bugpatch in a split pane (tmux / Zellij) |
| `bugpatch status --line` | One-line status for statuslines, tmux bars and prompt themes |
| `bugpatch emit <kind>` | Record an event: `prompt edit test_pass test_fail commit turn_end needs_input rate_limited` (`--agent`, `--project`, `--minutes`) |
| `bugpatch setup` | Guided setup: finds your agents, then asks before hooks, the statusline and a terminal key (tmux, iTerm2; each shown as a diff) |
| `bugpatch hooks install` / `remove` / `status` | Live hooks for Claude Code, Codex, Antigravity, Aider and OpenCode, with backup and diff |
| `bugpatch greet` | "Your garden grew 3 blooms while you were away": Claude Code shows it when a session starts |
| `bugpatch remind` | Wait in the background for dawn (tokens back), notify once, exit |
| `bugpatch doctor` | What bugpatch detected: terminal, colour, unicode, sound, logs, hooks |
| `bugpatch upgrade` | Install the newest version (npm, Homebrew or apt, whichever you used) |
| `bugpatch config [key value]` | `sound` / `music` / `bell` / `autoFocus` / `reduceMotion` / `colorblind` / `updateCheck` / `playLink` `on|off`, `ui terminal|web`, `hemisphere north|south` |
| `bugpatch snapshot` | Print one frame (`--screen=garden|night|select|play|over|shop|record --size=WxH`) |
| `bugpatch help [command]` | Usage, or details and examples for one command (same as `bugpatch <command> --help`) |

Flags: `--color=truecolor|256|16|none`, `--ascii`, `--mute`, `--demo-night`, `--terminal` (ignore `ui web` once), `-h` / `--help`, `-v` / `--version`.

The full manual is in `man bugpatch` (installed by npm -g, Homebrew and the .deb; from a clone: `man ./man/bugpatch.1`).

## Works with your setup

| Situation | What happens |
|---|---|
| **Any terminal** | iTerm2, Ghostty, WezTerm, kitty, Terminal.app, Windows Terminal, VS Code / Cursor, Alacritty… Colour and unicode are detected; `NO_COLOR` is respected. |
| **tmux / screen / Zellij** | Works in any pane. `bugpatch pane` opens a split. Desktop notifications use tmux passthrough. |
| **SSH, containers, Codespaces** | Run bugpatch where the agent runs (that's where the logs are). Sound turns off; notifications travel as terminal escape codes. For the browser version, forward the port (`ssh -L`), as printed. |
| **Laptop sleep** | Nothing keeps your machine awake. Growth is computed from timestamps (capped at 12 h), wilting and the streak catch up one calendar day at a time, and night ends by the wall clock. |
| **Small panes** | The game needs 50×18; smaller panes pause with a message. The garden shrinks to one line below 32×12. |
| **Two windows open** | One window saves the garden; the other shows it and still pauses for your agent. When the first closes, the second takes over. |
| **Windows** | Windows Terminal and ConPTY work. The legacy console gets 16 colours and ASCII. State lives in `%LOCALAPPDATA%\bugpatch`. |

**Do I need iTerm, Ghostty, oh-my-zsh or powerlevel10k?** No. Any terminal with Node works. Prompt themes are optional: `bugpatch status --line` gives you a segment for p10k, starship, tmux or the Claude Code statusline.

## Privacy

- Agent logs are read locally and **never modified**. Only these are kept: timestamps, agent name, project folder name, the *kind* of action (prompt, edit, test pass/fail, commit), and rate-limit reset times and usage %. Prompts, code, file paths and commands are never stored.
- One network request, at most once a day: the garden asks the npm registry for bugpatch's latest version number, to show "bugpatch 0.2.0 is out". Nothing about you or your projects is sent (npm sees your IP address, as with any download). Turn it off with `bugpatch config updateCheck off` or `NO_UPDATE_NOTIFIER=1`; it never runs in CI. Nothing else uses the network.
- The browser mode listens only on 127.0.0.1, with a token and a Host-header check.
- Everything lives in one folder: `~/.local/state/bugpatch` (or `$XDG_STATE_HOME/bugpatch`, `%LOCALAPPDATA%\bugpatch` on Windows, or `$BUGPATCH_HOME`).

## Uninstall

```sh
bugpatch hooks remove          # first, if you installed hooks
npm rm -g bugpatch             # or: brew uninstall bugpatch / sudo apt remove bugpatch
rm -rf ~/.local/state/bugpatch # your garden and settings
```

## More

- [docs/TROUBLESHOOTING.md](docs/TROUBLESHOOTING.md): no beds, no sound, notifications, SSH, Windows, resetting
- [docs/ADAPTERS.md](docs/ADAPTERS.md): the event format, what each agent's hooks add, and connecting other tools or your own scripts
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how it's built
- [docs/TODO.md](docs/TODO.md): known issues and what's planned
- [docs/design/](docs/design/README.md): how the bigger features were designed and planned
- [CHANGELOG.md](CHANGELOG.md)

## Mascot

That's **Patch**, a ladybug with a sprout on its head. Ladybugs eat garden pests, which is the whole game. Patch is drawn in `src/game/art.mjs` from the same palette as everything else, and is the browser tab's icon.

## Contributing

Bug reports, adapters for more agents, art, sounds and fixes are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md); [docs/TODO.md](docs/TODO.md) has issues marked **good first issue**. Please follow the [Code of Conduct](CODE_OF_CONDUCT.md), and report security problems privately ([SECURITY.md](SECURITY.md)).

## License

[Apache License 2.0](LICENSE). See [NOTICE](NOTICE).

bugpatch is an independent project, not affiliated with Anthropic, OpenAI or any other agent vendor.
