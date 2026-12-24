# Troubleshooting

Start with `bugpatch doctor`. It prints what bugpatch detected (terminal, colour tier, unicode, multiplexer, SSH, sound player, log folders and file counts, hooks, state folder and lock).

## "no agent activity found yet"

- bugpatch reads `~/.claude/projects` and `~/.codex/sessions`. If your agent uses a different folder, set `CLAUDE_CONFIG_DIR` or `CODEX_HOME` (the same variables the agents use).
- Run bugpatch on the machine where the agent runs (inside the container, VM or SSH host).
- On first start it reads the last 30 days of history; older sessions are skipped.
- Antigravity, Aider and OpenCode report through their own hooks: run `bugpatch setup`.
- Other tools: use `bugpatch emit` (see [ADAPTERS.md](ADAPTERS.md)).

## No sound

- `bugpatch doctor` shows `sound … off (no audio player found)` or `off (ssh session)`.
- Linux needs one of `paplay` (PulseAudio), `pw-play` (PipeWire) or `aplay` (ALSA).
- Check it isn't muted: `bugpatch config` → `sound: on`, and you didn't pass `--mute`. Press `m` in the game for the effects, `M` (shift+m) for music.

## No music

- Music is off by default: press `M` (shift+m) in the game, or `bugpatch config music on`. In the browser, tick "music" (browsers only start audio after a click or key press).
- It uses the same player as the effects, so the "No sound" checks above apply too.

## My garden is wilting, or my streak reset

- Beds wilt after two days without agent work there and get pests after five. Only agent work counts (playing doesn't). Working in the project again stops it; the nectar shop (`$`) can revive a bed.
- A missed day breaks the streak unless your dew drops cover the whole break; they are spent when you come back.
- The days come from your local calendar. A trip across time zones can shift one day.

## I don't see an agent in the garden

- Beds are per project. An agent working in a repo another agent also uses grows that same bed, listed with the others, the most recent first: `idle · codex & claude`.
- Run `bugpatch doctor`. A hook marked `out of date` was written by an older bugpatch: run `bugpatch hooks install` (or `bugpatch setup`) to update it. (Up to 0.7.0, Antigravity's file edits weren't counted, because its edit tools have different names from Gemini CLI's, and its statusline showed other agents' turns.)
- Codex has no status line bugpatch can add to, so the ▶ Play link only shows in Claude Code and Antigravity. Codex still grows the garden from its logs.

## The game doesn't pause when my agent finishes

- Without hooks, bugpatch notices from the logs within about 2 seconds of the agent writing them.
- For instant pauses: `npm i -g bugpatch && bugpatch setup` (or just `bugpatch hooks install`). Hooks need a global install, not `npx`, because npx's cache gets cleaned.
- `bugpatch hooks status` shows what's installed.

## Notifications don't appear

- Desktop notifications use OSC 9, which iTerm2, Ghostty, WezTerm, kitty and Windows Terminal support. Terminal.app ignores it; turn on the bell instead: `bugpatch config bell on`.
- In tmux, passthrough must be allowed: `set -g allow-passthrough on` in `~/.tmux.conf` (tmux 3.3+).
- `bugpatch remind` also uses the OS notifier (`osascript` / `notify-send`) when local.

## SSH

- The terminal version works as-is. Sound is off; notifications are escape codes that reach your local terminal.
- For the browser: run `bugpatch web` on the remote machine, then on your own machine `ssh -L 7777:127.0.0.1:7777 <host>` (use the port it prints) and open the printed URL.

## Windows

- Use Windows Terminal (or VS Code's terminal). The legacy console works with 16 colours and ASCII sprites.
- State lives in `%LOCALAPPDATA%\bugpatch`.
- Sound uses PowerShell's `SoundPlayer`; music runs in a second PowerShell, so effects still play over it.

## Weird characters or colours

- Force ASCII: `bugpatch --ascii`. Force a colour tier: `--color=256` (or `16`, `none`). `NO_COLOR=1` is respected.
- Set a UTF-8 locale (`LANG=en_US.UTF-8`) for the pixel sprites.

## "another bugpatch window is saving the garden"

Only one window saves at a time. Runs in the second window aren't saved. Close the other window (or the stuck process shown by `bugpatch doctor` under `lock`) and this one takes over within 5 seconds.

## Reset everything

```sh
bugpatch hooks remove          # if installed
rm -rf ~/.local/state/bugpatch  # or $BUGPATCH_HOME / %LOCALAPPDATA%\bugpatch
```

Your agents' logs are never touched, so the garden regrows from the last 30 days on the next start.
