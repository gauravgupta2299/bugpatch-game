# Security policy

bugpatch reads your coding agents' local logs, can edit agent config files (only through `bugpatch hooks install`), and can run a local web server. We take reports about any of these seriously.

## Reporting a vulnerability

Please **don't open a public issue**. Report it privately through GitHub: [open a security advisory](https://github.com/gauravgupta2299/bugpatch-game/security/advisories/new). Include steps to reproduce and the bugpatch version (`bugpatch --version`).

You'll get a reply within a week. We'll agree a fix and a disclosure date with you, and credit you unless you'd rather not be named.

## Supported versions

Only the latest release gets security fixes.

## Things in scope

- Anything that leaks prompt text, code, file paths or commands from agent logs, or sends anything over the network beyond the daily version check (a plain request for bugpatch's latest version number).
- The browser mode server: token checks, Host-header checks, path handling, and anything reachable from another site or machine.
- `hooks install` / `remove` changing more than they show, or failing to restore a file.
- Running something the user didn't ask for (for example through the Codex notify chain or `pane`).
