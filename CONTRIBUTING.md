# Contributing to bugpatch

Thanks for helping! Bug reports, new agent adapters, art, sounds, docs and fixes are all welcome.

## Quick start

```sh
git clone https://github.com/gauravgupta2299/bugpatch-game.git
cd bugpatch-game
node bin/bugpatch.mjs          # run it (Node 18+; there's nothing to install)
npm test                       # unit + integration tests
npm run soak                   # a bot plays 90 seeded runs; must not throw
node scripts/screenshot.mjs    # regenerate docs/img/*.png from sample data
```

Use a throwaway state folder while developing so your real garden stays untouched:

```sh
BUGPATCH_HOME=/tmp/bp-dev node bin/bugpatch.mjs
```

## Ground rules

These keep bugpatch safe to run next to anyone's agent:

1. **Zero runtime dependencies.** Node built-ins only.
2. **Privacy.** Adapters may only produce `{t, agent, project, kind, until, pct}`. Never store or send prompts, code, file paths or commands. Tests check this; add one for any new adapter.
3. **Agent files are read-only.** The only exception is `bugpatch hooks install`, which shows a diff, makes a backup, and is reversible byte for byte.
4. **No network**, except the daily version check (`updateCheck`, off with one setting). The browser mode listens on 127.0.0.1 only.
5. **`emit` and hooks never fail.** Exit 0, print nothing on stdout.
6. **`src/game/` is browser-safe.** No `node:` imports and no `process`; a test enforces it. Game randomness goes through `g.rng`.
7. **Always restore the terminal**: alternate screen, cursor, raw mode, on every exit path.

## Making a change

- Write a failing test first (`node:test`, files in `test/`), then the fix.
- Keep `npm test` and `npm run soak` green.
- Touching help text? Update `src/cli/help.mjs`, the README commands table and `man/bugpatch.1`; `test/docs.test.mjs` and `test/cli.test.mjs` check they agree.
- Add a line to `CHANGELOG.md` under "Unreleased".
- Small, focused pull requests are easiest to review.
- Start commit messages with `fix:`, `feat:`, `docs:`, `chore:`, `refactor:`, `test:` or `ci:` (add `!`, as in `feat!:`, for a breaking change): the release script picks the next version from them. Don't bump the version in a feature PR; releases do that (docs/RELEASING.md).
- [Dependabot](.github/dependabot.yml) opens weekly pull requests to update the GitHub Actions the workflows use.

Where things live: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Adding an agent: [docs/ADAPTERS.md](docs/ADAPTERS.md). Ideas and known issues: [docs/TODO.md](docs/TODO.md).

## Reporting bugs

Open an issue with the output of `bugpatch doctor` (check it for paths you'd rather not share), your terminal, OS and what you expected. A `bugpatch snapshot --color=none` of a broken screen helps a lot.

Security problems: please follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## License

By contributing you agree that your contributions are licensed under the [Apache License 2.0](LICENSE).

Everyone taking part agrees to the [Code of Conduct](CODE_OF_CONDUCT.md).
