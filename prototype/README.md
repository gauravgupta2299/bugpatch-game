> **Superseded.** This throwaway prototype was replaced by the real CLI in `bin/bugpatch.mjs` (v0.1.0). See the main [README](../README.md).

# Bugpatch prototype (throwaway)

A test build to see whether the idea feels right. It isn't the v1 codebase. No dependencies; needs Node 18 or later.

- `bugpatch.mjs`: terminal app (agent-log reading, garden, terminal renderer, input).
- `game.mjs`: the game itself (logic + pixel art). No terminal code, so a browser version can reuse it as is.

```sh
cd ~/Documents/Repos/terminal-game
node prototype/bugpatch.mjs               # garden → press b to play
node prototype/bugpatch.mjs play          # straight to character select
node prototype/bugpatch.mjs --demo-night  # preview the "out of tokens" night
node prototype/bugpatch.mjs doctor        # detected terminal / colors / agents / logs
node prototype/bugpatch.mjs status        # one line for a statusline / tmux / prompt
node prototype/bugpatch.mjs emit test_pass --agent claude   # fake agent events
```

## Play in the browser

```sh
node prototype/bugpatch.mjs web
```

This starts a small server on your own machine and opens the game in your browser. The tab has smooth controls, sound and a panel showing your agents live. When the agent finishes, the game pauses, the tab title flashes, a chime plays and (on macOS) your terminal comes back to the front. Keep the command running while you play; Ctrl-C stops it.

- Over SSH: it prints the `ssh -L …` command to run on your own machine.
- `--port=7777` picks the port; `--no-open` skips opening the browser.
- Add `&demo` to the URL to watch a bot play.

## The game

An endless side-scrolling flight. The world keeps coming at you and speeds up; you fly through it.

| | Ability (space) | Strength |
|---|---|---|
| **DART** dragonfly | DASH: burst forward, smashing anything in the way | power |
| **HUM** hummingbird | ZIP: instant hop up/down, untouchable for a moment | speed |
| **NOX** bat | SONAR: blasts nearby danger, pulls in pollen | +1 life |

- **Grab (points):** glowing pollen +10, pink nectar +25, star-flowers +100, plus distance. A quick streak multiplies points up to x5. Flying very close to danger without touching it scores **CLOSE! +15**.
- **Avoid (lose a heart):** wasps, spiders dropping on threads, thorny brambles, frogs (they leap at you in the pond) and moth swarms at night. Spider webs don't cost a heart; they slow you down.
- **Power-ups (in sparkly bubbles):** heart, shield (blocks one hit), magnet, golden seed (x2), dandelion boost (fast and untouchable).
- **The world changes as you fly:** your garden (with your real plants) → meadow → orchard → lily pond → night garden, then it loops faster. Each new area gives +200.
- **Your real agent helps:** an edit drops a pollen trail, passing tests drop a dandelion boost, a commit gives +250 and a golden seed.
- The game pauses when your agent finishes or needs you. Any key resumes.

Keys: arrows, WASD or hjkl to fly · space for ability · p pause · q quit. Garden: b play · h harvest · tab beds · n preview night.

Flags: `--ascii`, `--color=truecolor|256|16|none`, `--bell`, `--reset`. Save data is in `~/.local/state/bugpatch` (`BUGPATCH_HOME` overrides). Agent logs are only read, never modified.
