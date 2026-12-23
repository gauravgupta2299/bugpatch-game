// Canvas → ANSI. Two pixels per cell with '▀' (or ASCII hints), and only changed cells are rewritten.
const ANSI16 = [[0, 0, 0], [205, 49, 49], [13, 188, 121], [229, 229, 16], [36, 114, 200], [188, 63, 188], [17, 168, 205], [229, 229, 229], [102, 102, 102], [241, 76, 76], [35, 209, 139], [245, 245, 67], [59, 142, 234], [214, 112, 214], [41, 184, 219], [255, 255, 255]];

export function createRenderer({ tier, unicode }) {
  const cache = new Map();
  const code = (rgb, bg) => {
    if (rgb < 0) return bg ? '49' : '39';
    const key = rgb * 2 + (bg ? 1 : 0);
    let c = cache.get(key);
    if (c) return c;
    const r = (rgb >> 16) & 255, g = (rgb >> 8) & 255, b = rgb & 255;
    if (tier === 'truecolor') c = `${bg ? 48 : 38};2;${r};${g};${b}`;
    else if (tier === '256') c = `${bg ? 48 : 38};5;${16 + 36 * Math.round(r / 51) + 6 * Math.round(g / 51) + Math.round(b / 51)}`;
    else {
      let bi = 0, bd = Infinity;
      ANSI16.forEach(([R, G, B], i) => { const d = (R - r) ** 2 + (G - g) ** 2 + (B - b) ** 2; if (d < bd) { bd = d; bi = i; } });
      c = String(bi < 8 ? (bg ? 40 : 30) + bi : (bg ? 100 : 90) + bi - 8);
    }
    cache.set(key, c);
    return c;
  };
  const sgr = (fg, bg) => (tier === 'none' ? '' : `\x1b[0;${code(fg, false)};${code(bg, true)}m`);
  // What each cell showed last frame (char code, fg, bg), so only changed cells are rewritten.
  let pch = null, pfg = null, pbg = null;
  return {
    frame(cv, full = false) {
      const W = cv.w, H = cv.h >> 1;
      let o = full ? '\x1b[0m\x1b[2J' : '';
      if (full || !pch || pch.length !== W * H) { pch = new Uint16Array(W * H); pfg = new Int32Array(W * H).fill(-2); pbg = new Int32Array(W * H); }
      let lf = null, lb = null, cx = -1, cy = -1;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (y === H - 1 && x === W - 1) continue; // writing the last cell would scroll the screen
        const k = y * W + x, top = 2 * y * W + x, bot = top + W;
        let ch, fg, bg;
        const t = cv.ov.get(k);
        if (t) { ch = t[0]; fg = t[1]; bg = t[2] != null ? t[2] : (unicode ? cv.c[top] : -1); }
        else if (unicode) { const a = cv.c[top], b = cv.c[bot]; if (a === b) { ch = ' '; fg = a; bg = a; } else { ch = '▀'; fg = a; bg = b; } }
        else {
          if (cv.a[top] !== ' ') { ch = cv.a[top]; fg = cv.c[top]; } else if (cv.a[bot] !== ' ') { ch = cv.a[bot]; fg = cv.c[bot]; } else { ch = ' '; fg = -1; }
          bg = -1;
        }
        let cc = ch.charCodeAt(0);
        if (!unicode && (cc < 0x20 || cc > 0x7e)) { ch = '#'; cc = 35; }
        if (pch[k] === cc && pfg[k] === fg && pbg[k] === bg) continue;
        pch[k] = cc; pfg[k] = fg; pbg[k] = bg;
        if (cy !== y || cx !== x) o += `\x1b[${y + 1};${x + 1}H`;
        if (fg !== lf || bg !== lb) { o += sgr(fg, bg); lf = fg; lb = bg; }
        o += ch; cx = x + 1; cy = y;
      }
      return o;
    },
  };
}
