// What can this terminal do? Colour tier, unicode, multiplexer, ssh.
export function detectCaps(env = process.env, flags = {}) {
  let tier;
  if (typeof flags.color === 'string') tier = flags.color;
  else if ('NO_COLOR' in env) tier = 'none';
  else {
    const ct = (env.COLORTERM || '').toLowerCase(), t = env.TERM || '';
    if (ct.includes('truecolor') || ct.includes('24bit') || env.WT_SESSION) tier = 'truecolor';
    else if (t === 'dumb') tier = 'none';
    else if (/256/.test(t) || env.TERM_PROGRAM === 'Apple_Terminal') tier = '256';
    else tier = '16';
  }
  const unicode = !flags.ascii && tier !== 'none'
    && (/utf-?8/i.test(env.LC_ALL || env.LC_CTYPE || env.LANG || '') || !!env.WT_SESSION || !!env.TERM_PROGRAM);
  const mux = env.TMUX ? 'tmux' : env.ZELLIJ !== undefined ? 'zellij' : env.STY ? 'screen' : null;
  const ssh = !!(env.SSH_CONNECTION || env.SSH_CLIENT || env.SSH_TTY);
  return { tier, unicode, mux, ssh };
}
