// Tiny argv parser: `cmd pos... --flag --k=v --k v` (space form only for value flags).
const VALUE_FLAGS = new Set(['agent', 'project', 'port', 'char', 'size', 'minutes', 'screen', 'seed']);

export function parseArgs(argv) {
  const flags = {}, pos = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const eq = a.indexOf('=');
      const k = eq < 0 ? a.slice(2) : a.slice(2, eq);
      if (eq >= 0) flags[k] = a.slice(eq + 1);
      else if (VALUE_FLAGS.has(k) && argv[i + 1] !== undefined && !argv[i + 1].startsWith('--')) flags[k] = argv[++i];
      else flags[k] = true;
    } else pos.push(a);
  }
  return { cmd: pos.shift() || 'garden', pos, flags };
}
