// Raw stdin chunk → key list. SS3 arrows (\x1bOA) are normalised to CSI (\x1b[A).
export function parseKeys(chunk) {
  const keys = [], re = /\x1b\[[0-9;]*[A-Za-z~]|\x1bO[A-Za-z]|\x1b|[\s\S]/g;
  let m;
  while ((m = re.exec(chunk))) keys.push(m[0].replace('\x1bO', '\x1b['));
  return keys;
}

// Stateful reader: an Esc at the end of a chunk waits briefly in case the rest of an escape
// sequence arrives in the next chunk; Esc + a letter is reported as "alt+<letter>".
export function createKeyReader(onKey, { wait = 50, setTimeout: st = setTimeout, clearTimeout: ct = clearTimeout } = {}) {
  let pending = '', timer = null;
  const flush = () => { timer = null; const p = pending; pending = ''; if (p) for (const k of parseKeys(p)) onKey(k); };
  return {
    feed(chunk) {
      if (timer) { ct(timer); timer = null; }
      let s = pending + chunk; pending = '';
      if (s.endsWith('\x1b') || /\x1b\[[0-9;]*$|\x1bO$/.test(s)) {
        const cut = s.lastIndexOf('\x1b');
        pending = s.slice(cut); s = s.slice(0, cut);
        timer = st(flush, wait);
      }
      const re = /\x1b\[[0-9;]*[A-Za-z~]|\x1bO[A-Za-z]|\x1b[\x20-\x7e]|\x1b|[\s\S]/g;
      let m;
      while ((m = re.exec(s))) {
        const k = m[0];
        if (k.length === 2 && k[0] === '\x1b' && k[1] !== '[' && k[1] !== 'O') onKey(`alt+${k[1]}`);
        else onKey(k.replace('\x1bO', '\x1b['));
      }
    },
  };
}
