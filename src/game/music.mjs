// Background music: six original 8-bit loops, one per mood, compiled into the note recipes of sfx.mjs (so the
// terminal and the browser render the same sound). Browser-safe.
import { BIOMES } from './world-draw.mjs';

// A track is 8 bars of 8 steps (an 8th note each), written as space-separated tokens:
//   lead   a note (C5, F#4, Bb5), '-' holds the one before, '.' rests
//   bass   one chord root per bar, played on the bass pattern: r root, f fifth, o octave, '-' hold, '.' rest
//   drums  k kick, s snare, h hat, '.' rest (one bar, repeated)
export const TRACKS = {
  home: { // the garden: calm
    bpm: 92, lead: 'triangle', chords: 'C A F G C A F G', bass: 'r - - - f - - -', drums: '. . h . . . h .',
    notes: `E5 - G5 - C6 - G5 -  A5 - - E5 C5 - E5 -  F5 - A5 - C6 - A5 G5  G5 - - - D5 - . .
            E5 - G5 - C6 - D6 -  E6 - C6 - A5 - - .  F5 - A5 C6 B5 - A5 -  G5 - - - . . . .`,
  },
  day: { // meadow, orchard, the run's own garden: bright
    bpm: 132, lead: 'square', chords: 'C G A F C G A F', bass: 'r . r . f . r .', drums: 'k . h . s . h .',
    notes: `C5 E5 G5 E5 C6 - G5 -  B4 D5 G5 D5 B5 - G5 -  A4 C5 E5 C5 A5 - E5 -  F5 - A5 - G5 - E5 D5
            E5 - G5 - C6 - E6 -  D6 - B5 - G5 - D5 -  C6 B5 A5 G5 E5 - C5 -  F5 - E5 - D5 - - .`,
  },
  dusk: { // lily pond: wistful
    bpm: 108, lead: 'square', chords: 'A F C G A F C G', bass: 'r - - r f - r -', drums: 'k . . h s . . h',
    notes: `A4 - C5 - E5 - D5 C5  C5 - - A4 F4 - A4 -  G4 - C5 - E5 - G5 -  F5 - E5 - D5 - B4 -
            A5 - - G5 E5 - C5 -  F5 - E5 - C5 - A4 -  G4 - E5 - D5 C5 - -  B4 - - D5 - - . .`,
  },
  night: { // night garden, desert bloom, and the garden while your agent is out of tokens: a quiet lullaby
    bpm: 80, lead: 'triangle', chords: 'A F C G A F D E', bass: 'r - - - f - - -', drums: '. . . . h . . .',
    notes: `E5 - A5 - C6 - B5 A5  A5 - - - F5 - . .  G5 - C6 - E6 - D6 C6  D6 - - - B5 - . .
            C6 - B5 - A5 - E5 -  F5 - A5 - C6 - A5 -  A5 - F5 - D5 - F5 -  E5 - - - G#5 - B5 -`,
  },
  snow: { // snowy garden: bells
    bpm: 100, lead: 'sine', chords: 'F C D Bb F C D Bb', bass: 'r - - - r - f -', drums: '. . h . . . h h',
    notes: `A5 C6 F6 C6 A5 - - .  G5 C6 E6 C6 G5 - - .  F5 A5 D6 A5 F5 - - .  F5 Bb5 D6 Bb5 C6 - - .
            F6 - E6 - C6 - A5 -  G5 - C6 - E6 - - .  D6 - C6 - A5 - F5 -  D5 - F5 - C6 - - .`,
  },
  city: { // rooftops: busy
    bpm: 140, lead: 'square', chords: 'D Bb C A D Bb C A', bass: 'r r o r r r o r', drums: 'k h s h k k s h',
    notes: `D5 - F5 A5 - F5 D5 -  D5 - F5 Bb5 - F5 D5 -  E5 - G5 C6 - G5 E5 -  C#5 - E5 A5 - G5 F5 E5
            A5 - - D6 - C6 A5 -  Bb5 - A5 - F5 - D5 -  G5 - E5 - C6 - G5 -  A5 - - - C#6 - E6 -`,
  },
};

// Levels, as recipe volumes, then all scaled by MUSIC_LEVEL so the music sits under the effects (on average
// quieter than the softest one), and the drum sounds.
const MUSIC_LEVEL = 0.2;
const LEAD_V = 0.022 * MUSIC_LEVEL, BASS_V = 0.026 * MUSIC_LEVEL, ARTICULATE = 0.9; // a held note sounds for 90% of its steps
const DRUMS = { k: [150, 0.12, 'sine', 0.05 * MUSIC_LEVEL, 0.3], s: [2600, 0.1, 'noise', 0.018 * MUSIC_LEVEL, 0], h: [9000, 0.035, 'noise', 0.01 * MUSIC_LEVEL, 0] };
const BASS_LOW = 41; // MIDI F2: bass roots sit between F2 and E3
const PATTERN = { r: 0, f: 7, o: 12 };

const NAMES = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midiOf = name => {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(name);
  if (!m) throw new Error(`not a note: ${name}`);
  return 12 * (+m[3] + 1) + NAMES[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
};
const freq = midi => 440 * Math.pow(2, (midi - 69) / 12);
export const noteFreq = name => freq(midiOf(name));

const STEPS_PER_BAR = 8;
const stepSeconds = t => 60 / t.bpm / 2;
const tokens = s => s.trim().split(/\s+/);
export const trackSeconds = name => tokens(TRACKS[name].notes).length * stepSeconds(TRACKS[name]);

// Turns a token line into notes: each pitch lasts until the next token that isn't '-'.
function voice(toks, pitchOf, step, wave, v) {
  const out = [];
  toks.forEach((tok, i) => {
    if (tok === '-' || tok === '.') return;
    let n = 1;
    while (toks[i + n] === '-') n++;
    out.push([pitchOf(tok, i), n * step * ARTICULATE, wave, v, 0, i * step, 'hold']);
  });
  return out;
}

// The notes of one loop of a track.
export function trackNotes(name) {
  const t = TRACKS[name], step = stepSeconds(t), lead = tokens(t.notes);
  const roots = tokens(t.chords).map(c => { const m = midiOf(`${c}2`); return m < BASS_LOW ? m + 12 : m; });
  const bar = tokens(t.bass), bass = lead.map((_, i) => bar[i % STEPS_PER_BAR]);
  const beat = tokens(t.drums), out = [
    ...voice(lead, noteFreq, step, t.lead, LEAD_V),
    ...voice(bass, (tok, i) => freq(roots[Math.floor(i / STEPS_PER_BAR)] + PATTERN[tok]), step, 'triangle', BASS_V),
  ];
  lead.forEach((_, i) => {
    const d = DRUMS[beat[i % STEPS_PER_BAR]];
    if (d) out.push([d[0], Math.min(d[1], step), d[2], d[3], d[4], i * step]);
  });
  return out;
}

// The audio keys: m flips the effects, M (shift+m) the music; any other key is not one (null).
export const AUDIO_KEYS = { m: 'sound', M: 'music' };
export function toggleAudio(state, key) {
  const what = AUDIO_KEYS[key];
  return what ? { ...state, [what]: !state[what] } : null;
}

// What should be playing: the area of a run, nothing while it is paused or over, and on every other screen the
// garden's own track (night while your agent is out of tokens).
export function trackFor({ mode, game, night }) {
  if (mode === 'game') return game && !game.paused && !game.over ? BIOMES[game.biome].music : null;
  if (mode === 'over') return null;
  return night ? 'night' : 'home';
}
