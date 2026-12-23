# Changelog

## 0.1.0 (2026-12-23)

First release.

- Endless side-scrolling flyer with three guardians (DART, HUM, NOX), five areas, hazards, power-ups, streaks, near-miss bonus and per-guardian bests.
- A pixel garden grown by your coding agents: reads Claude Code and Codex logs (read-only), plus `bugpatch emit` for anything else.
- Pauses the run when your agent finishes or needs input; night with a dawn countdown when you hit a usage limit.
- Terminal renderer: truecolor / 256 / 16 / no colour, unicode half-blocks or ASCII, diff redraws, works in tmux, screen, Zellij and over SSH.
- Sound in the terminal (synthesized WAVs through the OS player) and in the browser (WebAudio).
- Browser mode (`bugpatch web`): local-only server, live agent activity, brings your terminal back to the front on macOS.
- Optional hooks for Claude Code and Codex with diff preview, backups and exact removal (chains an existing Codex notifier).
- `bugpatch remind`, `bugpatch pane`, `bugpatch status --line`, `bugpatch doctor`, `bugpatch config`, `bugpatch snapshot`.
