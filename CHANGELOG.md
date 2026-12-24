# Changelog

## Unreleased

## 0.8.1 (2026-12-24)

- **One way of naming agents.** A bed shows its status, then every agent that worked there, the most recent first: `idle · codex & claude & antigravity` (it put the latest agent first before, as if it were the main one). Banners and statuslines name several agents the same way: `claude & antigravity are on long turns`.
- **The browser panel's agent names tick across** when they don't fit, as in the terminal; with reduce motion on they end in "…".
- **The browser brings back the right terminal (macOS).** When an agent finishes, the page brings forward the app that agent runs in (each hook notes it: the macOS app id, so it holds inside tmux and tells Cursor from VS Code), not the one bugpatch was started from. One finish reported twice (by an agent's log and its hook) pauses once and focuses once. Windows and Linux keep the pause, sound, title flash and notification; they have no dependable way to raise another app's window.
- The browser panel no longer stays on "lost the local server" after it reconnects, and agent names that tick re-measure when the window is resized.

## 0.8.0 (2026-12-24)

- **`bugpatch` offers setup the first time it runs** in a terminal, when no agent is connected yet: one yes/no question, never asked again. Without setup, Antigravity, Aider and OpenCode aren't seen at all, and Claude Code and Codex get no instant pause or ▶ Play link. The README now says setup is recommended for every agent, with what each gets with and without it.
- **Antigravity's file edits now grow the garden.** Its hook listened for Gemini CLI's tool names (`write_file`, `edit_file`); Antigravity calls them `write_to_file`, `replace_file_content` and `multi_replace_file_content`. Run `bugpatch hooks install` (or `bugpatch setup`) once to update the hook.
- **Every agent shows in the garden.** A bed lists the latest agent and its status, then the others that worked there (`claude · working… +codex`), in the terminal and the browser panel. Existing beds fill in their agents from the history bugpatch already read.
- The long-turn offer names every busy agent ("claude + antigravity are on long turns"), even two in the same project (each agent's turn is kept apart), and the statusline no longer says "claude are working" when one agent is busy in two projects.
- Names and banners too wide for their space tick slowly across it; with reduce motion on they end in "…".
- **Each agent's statusline shows its own turn.** Antigravity's statusline said "claude working…" when Claude Code was busy in another terminal; the statusline inside an agent now names only that agent (`status --line --agent <name>`, set up by `bugpatch hooks install`).
- **Codex work lands in the right bed.** When bugpatch read a Codex session from where it left off, it lost the session's folder and made a bed called `codex` (`? · idle`). It now reads the folder from the session's first line, and the upgrade removes those empty beds.
- `bugpatch doctor` and `hooks status` say when installed hooks are out of date (written by an older bugpatch). `hooks install` brings an installed statusline up to date too.

## 0.7.0 (2026-12-24)

- **Background music** (off by default): six original 8-bit loops, one per mood. The garden has a calm tune, and each run area plays its own track. It stops while paused and at game over. Toggle it with `M` (shift+m), next to `m` for the effects, or use `bugpatch config music on`, or the "music" box in the browser. Works on macOS, Linux and Windows through the same players as the sound effects (seamless loops in the browser and on Windows).
- The garden's key line drops the least needed hints first in narrow panes (play and quit always stay).
- Docs: every doc brought up to date, new screenshots and demo; design notes now live in `docs/design/`; the old prototype is gone from the tree (tag `prototype-final`).
- Releases: a `$` in the release notes no longer garbles the changelog (it broke the 0.6.0 entry, now repaired).

## 0.6.1 (2026-12-24)

- The garden's heatmap no longer looks like a black box: it is now a light, labelled calendar on the sky, and the days your agents worked show green.

## 0.6.0 (2026-12-24)

- **A living garden.** The garden now keeps a GitHub-style **activity heatmap** (16 weeks) and a **🔥 streak** of days with agent work; the streak multiplies growth and nectar, up to ×2 at 30 days. Only your agent's work counts: playing never fills in a day.
- **Dew drops** save a streak through missed days: earned every 7 streak days, or bought for 40 nectar. They are spent when you come back, and only if they cover the whole break.
- Quiet beds **wilt** after 2 days (half a stage a day, ripe fruit rots) and get **pests** after 5. Working there again, passing tests, and catching **aphids** in a run over that bed bring them back. A bare bed quiet for 30 days moves to your record.
- **Seasons** follow the calendar (`bugpatch config hemisphere south` flips them): petals, leaves or snow over the garden and your run's first area, and faster growth in spring, slower in winter.
- **Nectar shop** (`$` in the garden, the side panel in the browser): revive a bed, a 6th and 7th plant slot, three new flowers, dew drops.
- **Pressed flowers:** a permanent record of your best streak, active days, blooms, harvests, pests caught and every bed you have grown (`t`, then `tab`).
- Runs fly over the bed with the most pests; `b` on the guardian screen picks another. Two new trophies: *Evergreen* and *Aphid hunter*. The statusline shows your streak.
- Upgrading starts the clock fresh (nothing wilts from older history) and fills the heatmap from the history bugpatch already read.
- The man page no longer says bugpatch never uses the network (it checks for updates daily, which you can turn off).

## 0.5.0 (2026-12-24)

- Antigravity gets the ▶ Play statusline: `bugpatch setup` adds bugpatch's line below Antigravity's own (it never replaces one you set up).
- Antigravity turns now start and show as "antigravity is working" (and plant seeds): its `PreInvocation` hook tells a new prompt from the steps inside a turn. Only a short hash of the prompt is kept, never its text. Run `bugpatch setup` once to update the hook.
- README: what you get with each agent (Claude Code, Codex, Antigravity, Aider, OpenCode) and each terminal (iTerm2, Ghostty, WezTerm, kitty, tmux, Windows Terminal, Terminal.app…).
- Play in the terminal with one key, without the browser: `bugpatch setup` adds a "bugpatch" profile to iTerm2 (a file in its DynamicProfiles folder; nothing installed, iTerm2's settings untouched). Bind it to a key once and that key opens the game beside your agent. tmux keeps `prefix + B`.
- Browser game: one tab. Each click on the statusline's ▶ Play opens a new tab; older bugpatch tabs now save their run (nectar kept) and close themselves, so the tab you just opened is the only one.

## 0.4.0 (2026-12-24)

- The Claude Code statusline always has a **▶ Play** link; while an agent works it reads `claude is working 2m 10s · ▶ Play in the meantime`, from the first second of the turn.
- The statusline is redrawn every 5 s (Claude Code's `refreshInterval`), so the turn timer and the link stay current during long commands. Run `bugpatch setup` once to get it.
- A turn spent reading and thinking (no edits) no longer drops out of "working" after 2 minutes: every step of the agent's turn counts as activity (Claude Code and Codex).
- Releasing: the Homebrew tap gets its update PR automatically (a weekly check of npm, or on demand).
- Browser game: `q` (or `Q`, or Esc) goes one step back on every screen: a run ends, the result screen goes to choosing a guardian, and the choose screen brings your terminal back. Before, it only worked during a run.

## 0.3.0 (2026-12-24)

- **Codex gets the same care as Claude Code:** every Codex folder (`CODEX_HOME`, `~/.codex`, `~/.codex-*`) is read and can get the notify hook, each chaining to its own previous notifier.
- Antigravity events are named after the project the agent sends (its `cwd`), not the folder the hook happens to run in.
- Patch watches over the garden from the corner of the sky.
- After upgrading, run `bugpatch setup` once: the Claude Code statusline gets the ▶ play link (`status --line --link`; plain `status --line` in shell prompts and tmux never prints a link or starts a server).
- **`bugpatch setup` is a guided setup.** It lists the agents it found (every Claude Code folder, Codex, Antigravity, Aider, OpenCode, tmux), takes a path for a Claude Code folder it missed, and asks before each step: live hooks, the statusline, the tmux key. Hooks and the statusline now go into **every** Claude Code folder, not only the one your shell names.
- Each garden bed says how much fruit is ripe in words ("5 ripe"), and the statusline names every agent on a long turn ("claude + codex working 3m").
- Garden layout: in a tall pane the beds sit in the middle instead of at the top above empty sky; in a short pane (around 14 rows) the sky shrinks so the beds still show.
- **Play from Claude Code.** While your agent works, the Claude Code statusline shows **▶ play**: Cmd+click (Ctrl+click) opens the game in your browser, served by a local background server that starts on first need, saves the garden only while a page is open, and stops after 20 idle minutes. `bugpatch config playLink off` turns it off.
- Patch, the mascot, is redrawn: one sprout joined to the head, friendlier face, legs attached; the logo is a round badge on a transparent background (looks right on dark pages).
- When your agent finishes mid-run, a **pause card** says so and stays up: it ignores the keys you fly with, then offers **Enter** to keep playing or **b** to go back to your agent (the run ends and its nectar is kept; in the browser the terminal comes to the front). Before, the next arrow key dismissed the pause within a frame, so it looked like it never paused.
- **Accurate garden counts.** When `~/.claude` is a link to another Claude folder (or you use several, like `~/.claude-work`), bugpatch counted the same logs again every time it was started from a different shell, so blooms and seeds kept inflating. It now reads every Claude folder (`~/.claude`, `~/.claude-*`, `CLAUDE_CONFIG_DIR`) by its real path, once. A prompt reported by both the hook and the log counts once. Existing gardens recount their history once on upgrade (plants, fruit and nectar are kept), and beds older versions named after subfolders (like `web` or `prototype` inside a repo) are cleared out.
- When your agent finishes mid-run, the pause now stays up: it ignores the keys you fly with and waits for Enter (terminal and browser). Before, the next arrow key dismissed it within a frame, so it looked like it never paused.
- **Harvest is visible:** the garden says when fruit is ripe ("5 ripe fruit: press h to harvest"), and a picked plant makes way for a new sprout from the bed's spare seeds, so busy beds keep changing instead of sitting full.
- The statusline and the session-start greeting count every bloom your commits made (before, a garden that had fully ripened showed "0 blooms").
- `bugpatch upgrade` installs the newest version with the command that matches your install (npm, Homebrew or apt).
- README: a section on how the garden works; apt instructions that work (the repository isn't signed yet); AUR moved to TODO until it's published.

## 0.2.0 (2026-12-23)

- The garden says when a newer bugpatch is out, with the command to upgrade (npm, Homebrew, apt or npx). It asks the npm registry at most once a day; nothing about you is sent. Off with `bugpatch config updateCheck off` or `NO_UPDATE_NOTIFIER=1`, and never in CI.
- bugpatch now needs Node.js 18+ everywhere: the standalone executables and the Scoop and winget packages are gone (Homebrew and apt install Node for you; on Windows use `npm i -g bugpatch`). Releases no longer wait on GitHub's Apple-silicon Mac runners.

## 0.1.1 (2026-12-23)

- Releases are staged on npm from CI through trusted publishing, with provenance (which commit and workflow built each version), and go live when a maintainer approves them with 2FA. They are tagged only after every build passed.

## 0.1.0 (2026-12-23)

First release.

- Endless side-scrolling flyer with three guardians (DART, HUM, NOX), eight areas, hazards, power-ups, streaks, near-miss bonus and per-guardian bests.
- A pixel garden grown by your coding agents: reads Claude Code and Codex logs (read-only), plus `bugpatch emit` for anything else.
- Pauses the run when your agent finishes or needs input; night with a dawn countdown when you hit a usage limit.
- Terminal renderer: truecolor / 256 / 16 / no colour, unicode half-blocks or ASCII, diff redraws, works in tmux, screen, Zellij and over SSH.
- Sound in the terminal (synthesized WAVs through the OS player) and in the browser (WebAudio).
- Browser mode (`bugpatch web`): local-only server, live agent activity, brings your terminal back to the front on macOS.
- Optional hooks for Claude Code and Codex with diff preview, backups and exact removal (chains an existing Codex notifier).
- `bugpatch remind`, `bugpatch pane`, `bugpatch status --line`, `bugpatch doctor`, `bugpatch config`, `bugpatch snapshot`.
- License is now Apache-2.0 (was MIT); added NOTICE, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, issue/PR templates, CI and release workflows.
- `bugpatch help <command>`, `<command> --help`, `-h`, `--version` / `-v`, and a man page (`man bugpatch`).
- Packaging: Homebrew formula (tap), `.deb` build for apt, npm metadata.
- docs/TODO.md with known issues and planned features.
- **Agents:** `bugpatch setup` (hooks + Claude Code statusline + tmux key, one diff); hooks for Antigravity, Aider and OpenCode; a "your garden grew" greeting on Claude Code session start (`bugpatch greet`); the garden and statusline offer a run when an agent is on a long turn.
- **Game:** three new areas (desert bloom, snowy garden, rooftops) with scorpions, hail and pigeons; a daily seeded run (`tab`, or `play --daily`); 13 trophies and a trophy shelf (`t`); guardian colours bought with nectar; gamepad support in the browser; `reduceMotion` and `colorblind` settings.
- **Mascot:** Patch the ladybug, as the logo and the browser favicon.
- **Packaging:** standalone executables (no Node needed) for Linux, macOS and Windows; apt repository; Scoop, winget, AUR and Nix files.
- **Project:** offline CI job, an animated demo, README quick-starts in Spanish, Simplified Chinese, Hindi and Japanese.
- **Fixes:** `emit` starts faster; the events inbox no longer grows forever; saved log positions are hashed, pruned when logs disappear, and notice replaced files; backups never overwrite each other; hooks are updated when bugpatch moves; Esc or q ends a paused browser run; a browser window takes over saving when the terminal one quits; very narrow panes show a short message; split escape sequences are read correctly; Windows sound uses one PowerShell process and is checked for first.
