// Sound recipes shared by the terminal (rendered to WAV) and the browser (WebAudio).
// Each note: [frequency Hz, duration s, waveform, volume, slide (end freq ratio, 0 = none), start offset s]
export const SOUNDS = {
  eat: [[660, 0.06, 'square', 0.04, 1.5, 0]],
  hurt: [[160, 0.25, 'sawtooth', 0.06, 0.5, 0]],
  pick: [[880, 0.07, 'triangle', 0.06, 0, 0], [1320, 0.1, 'triangle', 0.06, 0, 0.07]],
  area: [523, 659, 784, 1047].map((f, i) => [f, 0.12, 'triangle', 0.05, 0, i * 0.09]),
  over: [392, 330, 262, 196].map((f, i) => [f, 0.2, 'triangle', 0.06, 0, i * 0.15]),
  agent: [784, 988].map((f, i) => [f, 0.18, 'sine', 0.08, 0, i * 0.14]),
  close: [[1200, 0.05, 'sine', 0.04, 0, 0]],
  select: [[523, 0.05, 'square', 0.04, 0, 0], [784, 0.08, 'square', 0.04, 0, 0.05]],
};
export const soundDuration = name => Math.max(...SOUNDS[name].map(([, d, , , , at]) => at + d)) + 0.02;

// Browser playback (WebAudio). `ctx` is an AudioContext.
export function playWeb(ctx, name) {
  for (const [f, d, type, v, slide, at] of SOUNDS[name] || []) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + at;
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(f * slide, t + d);
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + d + 0.02);
  }
}

// Which sound a game step calls for, compared with the previous snapshot. Returns [name or null, snapshot].
export function stepSound(p, g) {
  const snap = { caught: g.caught, lives: g.lives, picked: g.picked, biome: g.biome, nearMiss: g.nearMiss };
  if (!p) return [null, snap];
  const name = g.lives < p.lives ? 'hurt' : g.picked > p.picked ? 'pick' : g.biome > p.biome ? 'area'
    : g.nearMiss > p.nearMiss ? 'close' : g.caught > p.caught ? 'eat' : null;
  return [name, snap];
}
