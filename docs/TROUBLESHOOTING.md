# Troubleshooting

Start with `bugpatch doctor`. It prints what bugpatch detected (terminal, colour tier, unicode, multiplexer, SSH, sound player, log folders and file counts, hooks, state folder and lock).

## "no agent activity found yet"

- bugpatch reads `~/.claude/projects` and `~/.codex/sessions`. If your agent uses a different folder, set `CLAUDE_CONFIG_DIR` or `CODEX_HOME` (the same variables the agents use).
- Run bugpatch on the machine where the agent runs (inside the container, VM or SSH host).
- On first start it reads the last 30 days of history; older sessions are skipped.
- Other tools: use `bugpatch emit` (see [ADAPTERS.md](ADAPTERS.md)).

## No sound

- `bugpatch doctor` shows `sound … off (no audio player found)` or `off (ssh session)`.
- Linux needs one of `paplay` (PulseAudio), `pw-play` (PipeWire) or `aplay` (ALSA).
- Check it isn't muted: `bugpatch config` → `sound: on`, and you didn't pass `--mute`. Press `m` in the game for the effects, `M` (shift+m) for music.

## The game doesn't pause when my agent finishes

- Without hooks, bugpatch notices from the logs within about 2 seconds of the agent writing them.
- For instant pauses: `npm i -g bugpatch && bugpatch hooks install`. Hooks need a global install, not `npx`, because npx's cache gets cleaned.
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
- Sound uses PowerShell's `SoundPlayer`.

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
