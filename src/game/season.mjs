// Seasons from the real calendar (browser-safe). The south has them six months apart.
const BY_MONTH = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];
export const seasonOf = (t, south = false) => BY_MONTH[(new Date(t).getMonth() + (south ? 6 : 0)) % 12];
// Time-based growth only: agent work grows plants the same all year.
export const SEASON_GROWTH = { spring: 1.25, summer: 1, autumn: 1, winter: 0.75 };
// How each season looks on the garden screen and the run's first area: what drifts down the sky, and the
// grass colour (null: the usual green). Summer has full sun and nothing falling.
export const SEASON_LOOK = {
  spring: { particle: 0xffb7d5, ch: '*', grass: null }, // blossom petals
  summer: { particle: null, ch: '', grass: null },
  autumn: { particle: 0xd9822b, ch: ',', grass: 0x7a7d2e }, // falling leaves
  winter: { particle: 0xf4f8ff, ch: '.', grass: 0xdfe8ef }, // snow
};
