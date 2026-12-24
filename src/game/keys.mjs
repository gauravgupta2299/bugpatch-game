// Keys shared by the browser game's screens (browser-safe: no node imports).
// q (any case, so Shift or Caps Lock don't break it) and Esc go one step back on every screen.
export const isQuit = key => key === 'Escape' || key === 'q' || key === 'Q';
// game → end the run (its nectar is kept) · over → choose a guardian · select → leave the game.
export const quitAction = mode => (mode === 'game' ? 'end' : mode === 'over' ? 'choose' : 'leave');
