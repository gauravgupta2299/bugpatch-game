// Text helpers shared by the terminal app, the browser page and the status line. Browser-safe.
const H = 3600e3, pad2 = n => String(n).padStart(2, '0');

export const fmtDur = ms => {
  ms = Math.max(0, ms);
  const h = Math.floor(ms / H), m = Math.floor(ms / 60e3) % 60, s = Math.floor(ms / 1000) % 60;
  return h ? `${h}h ${pad2(m)}m` : `${m}m ${pad2(s)}s`;
};
export const fmtDurShort = ms => (ms >= 60e3 ? `${Math.floor(ms / 60e3)}m` : `${Math.floor(ms / 1000)}s`);
// A big-digit countdown: H:MM over an hour, otherwise M:SS.
export const fmtCountdown = ms => (ms >= H ? `${Math.floor(ms / H)}:${pad2(Math.floor(ms / 60e3) % 60)}` : `${Math.floor(ms / 60e3)}:${pad2(Math.floor(ms / 1000) % 60)}`);
export const fmtClock = ts => new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

// Control characters (C0, DEL, C1) never reach a screen: a folder name can't smuggle in a terminal escape.
export const CONTROL = /[\x00-\x1f\x7f-\x9f]/g;
export const printable = (s, max = 64) => String(s).replace(CONTROL, '').slice(0, max);

// The line shown when an agent ends its turn during a run.
// Several agents, named the same way everywhere (beds, banners, statuslines).
export const agentList = names => names.join(' & ');
export const agentPauseMsg = e => `${e.agent} ${e.kind === 'needs_input' ? 'needs your input' : 'finished'} · ${e.project}`;
