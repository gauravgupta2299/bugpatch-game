// bugpatch: gamepad input for the browser (standard mapping). Pure: give it navigator.getGamepads()[i]
// and the previous result; get the direction held and the buttons pressed since last time. Browser-safe.
const BUTTONS = { 0: 'a', 1: 'b', 2: 'x', 3: 'y', 9: 'start' };
const DEAD = 0.35;
export function readPad(pad, prev) {
  const held = new Set(), dir = { x: 0, y: 0 };
  if (pad) {
    const b = i => !!(pad.buttons[i] && pad.buttons[i].pressed);
    const ax = pad.axes[0] || 0, ay = pad.axes[1] || 0;
    dir.x = b(14) || ax < -DEAD ? -1 : b(15) || ax > DEAD ? 1 : 0;
    dir.y = b(12) || ay < -DEAD ? -1 : b(13) || ay > DEAD ? 1 : 0;
    for (const [i, name] of Object.entries(BUTTONS)) if (b(+i)) held.add(name);
    if (dir.x < 0) held.add('left'); if (dir.x > 0) held.add('right');
  }
  const was = prev ? prev.held : new Set();
  return { dir, held, pressed: new Set([...held].filter(n => !was.has(n))) };
}
