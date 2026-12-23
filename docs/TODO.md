# To do

Known issues and planned work. Pick anything here, then comment on or open an issue so work isn't duplicated. Items marked **good first issue** are small and self-contained.

## Known issues

From the v0.1.0 code review. None of these lose data or break a run.

- [ ] **Hooks are slower than they need to be.** `bugpatch emit` loads the whole command module (renderer, sound, game screens), so each hook takes about 100 ms against about 70 ms for bare Node. Give `emit` a lean import path (`paths`, `sensors/manual`, `sensors/project` only). Claude Code's UserPromptSubmit hook runs before every prompt, so this matters. **good first issue**
- [ ] **The event inbox is never trimmed.** `<state>/events.jsonl` grows forever. Once the saving window has read past it, rotate or trim it.
- [ ] **Log positions are never pruned.** `save.json` keeps a read position for every session file ever seen, including deleted ones. Drop entries whose file no longer exists. **good first issue**
- [ ] **A replaced log can be misread.** If a log file is replaced in place by a file at least as large, reading resumes at the old offset, mid-line. Store the inode (or birth time) with each position and start over when it changes.
- [ ] **Saved log positions use full paths.** They stay on your machine, but they hold more than a project name. Key them by a hash of the path instead.
- [ ] **Hook backups can overwrite each other.** Backup file names have 1-second precision, so install then remove within the same second overwrites the first backup. Add milliseconds or a counter. **good first issue**
- [ ] **Hooks never notice a moved install.** If bugpatch moves (say, from a git clone to `npm -g`), `hooks install` says "already installed" while the hooks still point at the old path. Compare the full command and offer to update it.
- [ ] **The browser pause text is wrong.** The pause overlay says "esc to end run", but any key, Esc included, only resumes. Make Esc / q end the run, or fix the text. **good first issue**
- [ ] **A second browser window never takes over saving.** A `bugpatch web` that isn't the saving window never retries the lock; the terminal retries every 5 s. Do the same.
- [ ] **Very narrow panes wrap.** Panes under 20 columns get a 20-column frame that wraps. Show a one-line message instead. **good first issue**
- [ ] **Esc handling is too eager.** A lone Esc (or an Alt+key split across two reads) quits the garden. Wait about 50 ms for the rest of an escape sequence before treating it as Esc.
- [ ] **Windows sound is slow.** It starts PowerShell for every effect (laggy and heavy), and reports sound as available without checking. Keep one PowerShell process alive and feed it file names.

## Not yet verified

- [ ] **Windows:** run on Windows Terminal, the legacy console and VS Code. CI runs the tests there, but failures don't block it yet.
- [ ] **Linux desktops:** sound with `paplay`, `pw-play` and `aplay`; `notify-send`.
- [ ] **Notifications inside tmux:** OSC 9 passthrough (`set -g allow-passthrough on`) in iTerm2, Ghostty, WezTerm and kitty.
- [ ] **Live rate-limit messages:** check Claude Code's `rate_limit` message and Codex's `rate_limits` / `rate_limit_reached_type` against fresh logs after each agent release. A format change would silently stop the "night" screen.
- [ ] **Homebrew and the .deb:** confirm the formula with `brew install` from the tap and `brew test`, and test the `.deb` on Debian and Ubuntu with NodeSource Node.

## Planned features

### Installing
- [ ] Publish to npm (`npx bugpatch`, `npm i -g bugpatch`). Setup steps: [RELEASING.md](RELEASING.md).
- [ ] Homebrew tap `gauravgupta2299/homebrew-bugpatch`, later homebrew-core once there are enough users.
- [ ] An apt repository, so `apt-get install bugpatch` works without downloading the `.deb` first. Options: a GitHub Pages apt repo, Cloudsmith or packagecloud.
- [ ] Windows: Scoop bucket and winget manifest.
- [ ] Arch Linux (AUR) and a Nix package.
- [ ] A single-file executable (Node SEA) for machines without Node.

### Agents
- [ ] Built-in adapters for Gemini CLI, Aider, OpenCode, Cursor CLI and Amp (log readers, so no wrappers are needed).
- [ ] `bugpatch setup`: one guided command that installs hooks and offers the Claude Code statusline and a tmux binding.
- [ ] A Claude Code `SessionStart` message: "your garden grew 3 blooms while you were away" (spec §5, option c).
- [ ] Offer a run when the agent starts a long turn (for example, after 30 s with no prompt from you).

### Game
- [ ] More areas (desert night, snowy garden, city rooftops) and new hazards per area.
- [ ] Achievements and a small trophy shelf in the garden.
- [ ] Daily seeded run: same course for everyone that day, local high score.
- [ ] Use nectar for something: unlock guardian colours or garden decorations.
- [ ] Gamepad support in the browser.
- [ ] Accessibility: a reduced-motion mode (no screen shake or flashes) and colour-blind-safe hazard colours.

### Project
- [ ] A CI job that runs the tests with networking disabled, to prove the "no network" promise (spec §8).
- [ ] An animated demo (asciinema cast or GIF) for the README.
- [ ] Translations of the README.
