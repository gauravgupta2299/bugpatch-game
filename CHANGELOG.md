# Changelog

## Unreleased

- License is now Apache-2.0 (was MIT); added NOTICE, CONTRIBUTING, CODE_OF_CONDUCT, SECURITY, issue/PR templates, CI and release workflows.
- `bugpatch help <command>`, `<command> --help`, `-h`, `--version` / `-v`, and a man page (`man bugpatch`).
- Packaging: Homebrew formula (tap), `.deb` build for apt, npm metadata.
- docs/TODO.md with known issues and planned features.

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
