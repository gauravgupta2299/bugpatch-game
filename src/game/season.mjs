// Seasons from the real calendar (browser-safe). The south has them six months apart.
const BY_MONTH = ['winter', 'winter', 'spring', 'spring', 'spring', 'summer', 'summer', 'summer', 'autumn', 'autumn', 'autumn', 'winter'];
export const seasonOf = (t, south = false) => BY_MONTH[(new Date(t).getMonth() + (south ? 6 : 0)) % 12];
// Time-based growth only: agent work grows plants the same all year.
export const SEASON_GROWTH = { spring: 1.25, summer: 1, autumn: 1, winter: 0.75 };
