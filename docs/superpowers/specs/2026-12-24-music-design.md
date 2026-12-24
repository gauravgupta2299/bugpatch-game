# Background music: design (short)

**Why.** The game has sound effects but no music. 8-bit loops give each place its own mood. Off by default.

**Goals.** Original chiptune loops (no known game themes). They must work everywhere bugpatch runs: any agent tool
(music lives in the game, not the agent), any terminal, macOS / Linux / Windows, and the browser. No new
dependencies or installs. Never blocks, never throws. Silent over SSH (no local audio) and where no player exists
(the same rule as sound effects).

**Non-goals.** A volume slider, user-supplied music, music in the statusline.

**Approaches.** (1) One track per mood, which follows the place: picked. (2) A playlist cycled with a key: no sense
of place. (3) Both: more keys for little gain.

**Design.**
- `src/game/music.mjs` (browser-safe): six tracks (`home`, `day`, `dusk`, `night`, `snow`, `city`) in a small step
  notation (an 8th note per step; tempo, lead, bass, drums), compiled into the existing note format. Each area in
  `BIOMES` names its track; `trackFor(state)` decides what plays: garden/select → `home` (`night` while out of
  tokens), a run → its area's track, paused or game over → silence.
- One renderer, `renderNotes` (moved from the terminal into `src/game/sfx.mjs`, with a noise wave for drums and a
  held envelope for melody), makes a loop of exactly the track's length. The browser loops it as an AudioBuffer
  (no gap). The terminal writes it once as a WAV and loops it: macOS `afplay` and Linux `paplay`/`pw-play`/`aplay`
  are started again when they end; on Windows a second long-lived PowerShell calls `SoundPlayer.PlayLooping()`
  (its own process, so effects still play over it). The player is stopped on pause, game over and quit.
- Music plays quieter than effects.
- Setting: `bugpatch config music on|off` (default off). Key `M` (shift+m) toggles music, `m` the effects. The
  browser has a "music" checkbox and the same key.

**Left to the builder.** The melodies and the exact levels.
