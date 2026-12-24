// All user-facing help text. Kept in one place so README, man page and CLI stay in step (tests check this).
export const USAGE = `bugpatch: an endless garden flyer your coding agent grows

usage:
  bugpatch                 open the garden (default)
  bugpatch play            jump straight into a run
  bugpatch web             play in your browser (local server, same save)
  bugpatch pane            open in a split pane (tmux / Zellij)
  bugpatch status --line   one-line status for statuslines and prompts
  bugpatch emit <kind>     record an event: prompt edit test_pass test_fail commit
                           turn_end needs_input rate_limited [--agent a] [--project p] [--minutes n]
  bugpatch setup           guided setup: finds your agents, then hooks, statusline, a terminal key
  bugpatch hooks install   add live hooks (Claude Code, Codex, Antigravity, Aider, OpenCode) [--yes] [--dry-run]
  bugpatch hooks remove    restore exactly what was there
  bugpatch remind          wait for dawn (tokens back), notify, exit
  bugpatch greet           "your garden grew…" line for an agent's session start [--json]
  bugpatch doctor          what bugpatch detected about your setup
  bugpatch upgrade         install the newest version (npm, Homebrew or apt)
  bugpatch config [k v]    sound|music|bell|autoFocus|reduceMotion|colorblind|updateCheck|playLink on|off · ui terminal|web · hemisphere north|south
  bugpatch snapshot        print one frame (--screen=garden|night|select|play|over|shop|record --size=WxH)
  bugpatch help [command]  more about one command (also: bugpatch <command> --help)

flags: --color=truecolor|256|16|none  --ascii  --mute  --demo-night  --terminal  --help  --version

Run it in a pane next to your agent. Docs: https://github.com/gauravgupta2299/bugpatch-game · man bugpatch
`;

export const HELP = {
  play: `bugpatch play: skip the garden and go straight to choosing a guardian.

Keys: arrows / WASD / hjkl fly · space ability · p pause · m sound · M music · q end the run.
On the guardian screen: tab daily run · c colour · u unlock the next colour with nectar.
The run pauses by itself when your agent finishes or needs you.

options:
  --daily     start on the daily run: the same course for everyone today (UTC)

examples:
  bugpatch play
  bugpatch play --daily
  bugpatch play --mute --color=256
`,
  web: `bugpatch web: play in your browser. Starts a local server on 127.0.0.1 (port 7777, or a free one)
with a one-time token, and opens the page. Same save as the terminal version.

options:
  --port N      use port N
  --no-open     print the URL instead of opening a browser

Over SSH: run it on the remote machine and forward the port it prints (ssh -L).

examples:
  bugpatch web
  bugpatch web --port 8080 --no-open
`,
  pane: `bugpatch pane: open bugpatch beside your agent in a split pane.
Inside tmux it runs "tmux split-window"; inside Zellij "zellij run". Elsewhere it tells you the
split-pane shortcut for common terminals.

example:
  bugpatch pane
`,
  status: `bugpatch status: print one line: blooms, fruit, nectar, and the dawn countdown when you are rate limited.
Made for statuslines (Claude Code statusLine, tmux status bar, starship / p10k custom segments).

examples:
  bugpatch status --line
  # Claude Code ~/.claude/settings.json:  "statusLine": { "type": "command", "command": "bugpatch status --line" }
  # tmux:  set -g status-right '#(bugpatch status --line)'
`,
  emit: `bugpatch emit <kind>: record an event for agents and scripts that bugpatch can't read logs for.
Appends one line to bugpatch's own event file. Prints nothing and always exits 0 (safe in hooks).

kinds:   prompt edit test_pass test_fail commit turn_end needs_input rate_limited
options:
  --agent NAME     who did it (default: manual)
  --project NAME   which project (default: the current git repo's name)
  --minutes N      for rate_limited: how long until tokens come back (default: 120)

examples:
  bugpatch emit prompt --agent aider
  npm test && bugpatch emit test_pass || bugpatch emit test_fail
  bugpatch emit rate_limited --agent gemini --minutes 45
`,
  setup: `bugpatch setup: a short guided setup. Each change is shown as a diff and asked about first.
Recommended for every agent; bugpatch offers it once, the first time it runs in a terminal.

  1. your coding agents: what it found (every Claude Code folder: ~/.claude, ~/.claude-*,
     CLAUDE_CONFIG_DIR), and a path for one it missed
  2. live hooks for every agent found (same as bugpatch hooks install)
  3. the Claude Code statusline, with a ▶ Play link (only if you don't already have one)
  4. a key that opens bugpatch beside your agent: tmux prefix + B; in iTerm2 a "bugpatch" profile
     you bind to a key once (Settings → Keys → Key Bindings: Split Vertically with Profile → bugpatch)

Undo all of it: bugpatch hooks remove

options:
  --dry-run   show what would change, change nothing
  --yes       take everything it found, without asking

examples:
  bugpatch setup --dry-run
  bugpatch setup
`,
  greet: `bugpatch greet: one line about what grew since the last greeting, for an agent's session start.
Prints nothing when nothing grew. bugpatch hooks install wires it to Claude Code's SessionStart.

options:
  --json      print {"systemMessage": "..."} (or {}) for hook runners that read JSON

examples:
  bugpatch greet
  bugpatch greet --json
`,
  hooks: `bugpatch hooks install|remove|status: optional live hooks, so a run pauses the moment your agent finishes.

install   adds Claude Code hooks (UserPromptSubmit, Stop, Notification, SessionStart) to settings.json,
          chains a Codex notify command in config.toml (your existing notifier keeps working), and,
          when they are installed: an Antigravity hooks.json entry, Aider's notifications_command
          (~/.aider.conf.yml) and an OpenCode plugin (~/.config/opencode/plugins/bugpatch.js).
          Shows a diff first and writes a timestamped backup next to each file.
remove    restores exactly what was there.
status    shows what is installed.

options:
  --dry-run   show the diff, change nothing
  --yes       don't ask (needed when not in a terminal)

Hooks need a permanent install (npm i -g bugpatch / brew), not npx.

examples:
  bugpatch hooks install --dry-run
  bugpatch hooks install
  bugpatch hooks remove
`,
  remind: `bugpatch remind: when you've hit your usage limit, start a small background process that
waits for the reset time, sends one desktop notification ("dawn: your tokens are back") and exits.
Not available over SSH (the notification would appear on the remote machine).

example:
  bugpatch remind
`,
  doctor: `bugpatch doctor: print what bugpatch detected: OS, terminal, colour tier, unicode, tmux/SSH,
sound player, agent log folders, hooks, state folder and lock. Paste it into bug reports
(check it for paths you'd rather not share).

example:
  bugpatch doctor
`,
  upgrade: `bugpatch upgrade: install the newest bugpatch, with the command that matches how it was
installed: npm i -g bugpatch@latest, brew upgrade bugpatch or sudo apt upgrade bugpatch.
Your garden, settings and hooks stay as they are. (The garden also says when a new version is out.)

example:
  bugpatch upgrade
`,
  config: `bugpatch config [key value]: show or change settings.

keys:
  sound on|off       game sound (also: m in game, --mute for one session)
  music on|off       8-bit background music, off by default (also: M in game)
  bell on|off        ring the terminal bell when your agent finishes
  autoFocus on|off   browser mode: bring the terminal back to the front when the agent finishes (macOS)
  reduceMotion on|off  no screen shake, flashes or flicker (the browser also follows your OS setting)
  colorblind on|off    outline every hazard in black and white
  updateCheck on|off   once a day, ask npm whether a newer bugpatch is out (the only network use)
  playLink on|off      the Claude Code statusline shows a "▶ Play" link (Cmd/Ctrl+click), "Play in the meantime" while your agent works:
                       it opens the browser game, from a local server that stops itself after 20 idle minutes
  ui terminal|web    what plain "bugpatch" opens
  hemisphere north|south  which way the garden's seasons run (south: December is summer)

examples:
  bugpatch config
  bugpatch config sound off
  bugpatch config ui web
`,
  snapshot: `bugpatch snapshot: print a single frame and exit (for screenshots, bug reports and tests).
Never changes your save.

options:
  --screen=garden|night|select|play|over|shop|record
  --size=WxH          default 100x30
  --char=0|1|2        which guardian
  --ppm=FILE          also write the pixels as an image
  --color=none        plain text

examples:
  bugpatch snapshot --screen=night
  bugpatch snapshot --screen=play --size=120x34 --color=none
`,
};
