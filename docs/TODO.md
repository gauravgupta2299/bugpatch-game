# To do

Known issues and planned work. Pick anything here, then comment on or open an issue so work isn't duplicated. Items marked **good first issue** are small and self-contained.

## Known issues

All twelve issues from the v0.1.0 code review are fixed (see the CHANGELOG). New ones go here.

- [x] `emit` has a lean import path (hooks start faster).
- [x] The `events.jsonl` inbox is rotated once read.
- [x] Log positions are hashed, pruned when files disappear, and reset when a file is replaced (inode check).
- [x] Hook backups have millisecond names plus a counter.
- [x] `hooks install` updates hooks that point at an old bugpatch location.
- [x] In the browser, Esc / q end a paused run; any other key resumes.
- [x] A browser window that doesn't save takes over when the saving window quits.
- [x] Panes under 20×8 show a one-line message.
- [x] A lone Esc waits 50 ms for the rest of an escape sequence; Esc+key is read as Alt+key.
- [x] Windows sound: one long-lived PowerShell player, and sound is only offered when PowerShell is found.

## Not yet verified

These need a real machine, an account, or a live agent to check. The code is written; nobody has watched it work there yet.

- [ ] **Windows:** Windows Terminal, the legacy console and VS Code; the persistent PowerShell sound player and the looping music player; the toast notification. CI runs the tests on Windows but doesn't block on them yet.
- [ ] **Linux desktops:** sound and looping music with `paplay`, `pw-play` and `aplay`; `notify-send`.
- [ ] **Notifications inside tmux:** OSC 9 passthrough (`set -g allow-passthrough on`) in iTerm2, Ghostty, WezTerm and kitty.
- [ ] **Live rate-limit messages:** check Claude Code's `rate_limit` message and Codex's `rate_limits` / `rate_limit_reached_type` against fresh logs after each agent release.
- [ ] **New agent hooks against the real agents:** Antigravity (does it accept `{}` from a `Stop` hook?), Aider (does `notifications_command` run without a terminal bell?), OpenCode (event names `session.idle`, `file.edited`, `permission.*`). The formats come from their docs; none was run against the real tool here.
- [ ] **Claude Code `SessionStart` greeting:** check that `{"systemMessage": …}` shows in the UI on a fresh session.
- [ ] **Package managers:** Homebrew (`brew install` from the tap, `brew test`), the `.deb` on Debian and Ubuntu, the apt repository, the AUR package and the Nix flake. Each needs the first release and, for most, an account (see [RELEASING.md](RELEASING.md)).

## Planned features

- [ ] Bring the agent's terminal back on Windows (PowerShell `AppActivate` on the terminal's window; unreliable with Windows Terminal, needs testing on a real desktop) and on Linux under X11 (needs a tool such as `xdotool`, so only if it's already there; Wayland doesn't allow it).

### Installing
- [x] Publish to npm (`npx bugpatch`, `npm i -g bugpatch`): 0.1.0 is out; later versions publish from CI ([RELEASING.md](RELEASING.md)).
- [x] Homebrew tap `gauravgupta2299/homebrew-bugpatch` (`brew install gauravgupta2299/bugpatch/bugpatch`). homebrew-core once there are enough users.
- [x] The Homebrew tap is updated automatically: `.github/workflows/homebrew.yml` checks npm weekly (or on demand) and opens a PR on the tap with the new `url` and `sha256`, checked against npm's integrity hash. Needs the `BUGPATCH_TAP_TOKEN` secret (see [RELEASING.md](RELEASING.md)).
- [x] An apt repository (built by the release workflow on GitHub Pages; needs Pages turned on, and a GPG key to sign it).
- [x] Arch Linux (AUR `PKGBUILD`) and a Nix flake.
- [ ] **Arch Linux (AUR):** `packaging/aur/` is ready; publishing needs an AUR account and an SSH key (see [RELEASING.md](RELEASING.md)). Add `yay -S bugpatch` back to the README once it's live.
- [ ] **Sign the apt repository** (a GPG key as the `APT_GPG_PRIVATE_KEY` secret, see [RELEASING.md](RELEASING.md)), then switch the README from `trusted=yes` to `signed-by`.

### Agents
- [x] Antigravity (Gemini CLI's successor), Aider and OpenCode, through their own hook settings.
- [ ] Cursor CLI: a `stop` hook in `~/.cursor/hooks.json`. Its CLI hook support changes often, so this waits for a stable version to test against.
- [ ] Amp: no hook mechanism yet; the wrapper alias in ADAPTERS.md works meanwhile.
- [x] Antigravity: the ▶ Play statusline (below its own line), and turn starts from `PreInvocation`.
- [ ] Codex: a ▶ Play item in its status line. Codex only runs custom items through an experimental MCP "status line provider" (`[features] tui_extensions_statusline`), documented so far only outside OpenAI's docs. Revisit once it is official and stable.
- [ ] OpenCode: a ▶ Play status display through a TUI plugin (`tui.json`), and turn starts so it shows as working.
- [ ] Aider: turn starts (it only reports finished turns), so it shows as working.
- [x] `bugpatch setup`: hooks, the Claude Code statusline and a tmux key, as one diff.
- [x] Claude Code `SessionStart` greeting: "your garden grew 3 blooms while you were away".
- [x] Offer a run when an agent is on a long turn (garden banner and statusline, after 30 s).

### Game
- [x] More areas: desert bloom, snowy garden, rooftops, with scorpions, hail and pigeons.
- [x] Achievements: 15 trophies and a trophy shelf (`t` in the garden).
- [x] A living garden: activity heatmap and streak, dew drops, wilting, pests (aphids in runs), seasons, and a record of every bed (0.6.0).
- [x] 8-bit background music, off by default: six original loops, one per mood (`M`).
- [x] Daily seeded run: same course for everyone that day (UTC), daily best kept separately.
- [x] Spend nectar: guardian colours, and the nectar shop (revive a bed, plant slots, new flowers, dew drops).
- [ ] Spend nectar on garden decorations too (a fence, a pond, a gnome). **good first issue**
- [x] Gamepad support in the browser.
- [x] Accessibility: `reduceMotion` (the browser also follows the OS setting) and `colorblind` (hazards outlined in black and white).
- [ ] Online daily leaderboard. Would go well beyond the one daily version check, so only as a separate opt-in tool, if ever.

### Project
- [x] A CI job that runs the tests with networking disabled.
- [x] An animated demo (`docs/img/demo.gif`, made by `scripts/demo.mjs`).
- [x] README quick-starts in Spanish, Simplified Chinese, Hindi and Japanese (`docs/i18n/`). Native speakers: please check them.
- [ ] More translations, and full translations of the README.
