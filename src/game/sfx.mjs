// Sound recipes shared by the terminal (rendered to WAV) and the browser (WebAudio).
// Each note: [frequency Hz, duration s, waveform, volume, slide (end freq ratio, 0 = none), start offset s,
// envelope ('pluck' by default: a fast fall; 'hold': held, then released)]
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

const GAIN = 6; // recipe volumes are small; this brings them to full scale
const HOLD_RELEASE = 0.3; // a held note fades over its last 30%

// One sample of a waveform at phase `ph` (in cycles). Noise is NES-style: a new random level each cycle of `f`,
// from `rnd`, so a render is the same every time.
function wave(type, ph, rnd) {
  const f = ph - Math.floor(ph);
  if (type === 'square') return f < 0.5 ? 1 : -1;
  if (type === 'sawtooth') return 2 * f - 1;
  if (type === 'triangle') return 1 - 4 * Math.abs(f - 0.5);
  if (type === 'noise') return rnd(Math.floor(ph));
  return Math.sin(2 * Math.PI * f);
}
const level = (env, v, p) => env === 'hold' ? v * Math.min(1, (1 - p) / HOLD_RELEASE) : v * Math.pow(0.0001 / v, p);

// Mixes notes into `seconds` of mono samples in [-1, 1] at `rate` Hz: the terminal writes them to a WAV, the
// browser into an AudioBuffer.
export function renderNotes(notes, seconds, rate) {
  const n = Math.round(rate * seconds), mix = new Float32Array(n);
  notes.forEach(([f, d, type, v, slide, at, env], k) => {
    const s0 = Math.round(at * rate), len = Math.round(d * rate), rnd = i => ((Math.imul(i + 1, 2654435761) ^ Math.imul(k + 1, 40503)) >>> 0) / 2147483648 - 1;
    let ph = 0;
    for (let i = 0; i < len && s0 + i < n; i++) {
      const p = i / len;
      ph += (slide ? f * Math.pow(slide, p) : f) / rate;
      mix[s0 + i] += wave(type, ph, rnd) * level(env, v, p) * GAIN;
    }
  });
  for (let i = 0; i < n; i++) mix[i] = Math.max(-1, Math.min(1, mix[i]));
  return mix;
}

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
