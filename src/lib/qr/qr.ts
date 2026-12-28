/*
 * Small QR Code encoder (byte mode, error correction M, versions 1–15).
 * Enough for a web address on a poster; no dependency. Follows ISO/IEC 18004.
 */
const EC_M: [number, number, number, number, number][] = [
  // [ecPerBlock, g1Blocks, g1Data, g2Blocks, g2Data] for versions 1..15, level M
  [10, 1, 16, 0, 0], [16, 1, 28, 0, 0], [26, 1, 44, 0, 0], [18, 2, 32, 0, 0], [24, 2, 43, 0, 0],
  [16, 4, 27, 0, 0], [18, 4, 31, 0, 0], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44],
  [30, 1, 50, 4, 51], [22, 6, 36, 2, 37], [22, 8, 37, 1, 38], [24, 4, 40, 5, 41], [24, 5, 41, 5, 42],
];
const ALIGN: number[][] = [
  [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
  [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70],
];

// GF(256) arithmetic with the QR polynomial 0x11d.
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

function generator(n: number) {
  let g = [1];
  for (let i = 0; i < n; i++) {
    const next = new Array(g.length + 1).fill(0);
    for (let j = 0; j < g.length; j++) {
      next[j] ^= g[j];
      next[j + 1] ^= mul(g[j], EXP[i]);
    }
    g = next;
  }
  return g;
}
function ecc(data: number[], n: number) {
  const g = generator(n);
  const r = [...data, ...new Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) {
    const c = r[i];
    if (c) for (let j = 0; j < g.length; j++) r[i + j] ^= mul(g[j], c);
  }
  return r.slice(data.length);
}

function capacity(v: number) {
  const [, b1, d1, b2, d2] = EC_M[v - 1];
  return b1 * d1 + b2 * d2;
}

export type QR = { size: number; modules: boolean[][] };

export function encodeQR(text: string, forceMask?: number, minVersion = 1): QR {
  const bytes = Array.from(new TextEncoder().encode(text));
  let v = Math.max(1, Math.min(15, minVersion));
  for (; v <= 15; v++) {
    const bits = 4 + (v < 10 ? 8 : 16) + bytes.length * 8;
    if (bits <= capacity(v) * 8) break;
  }
  if (v > 15) throw Error("Text too long for a QR code");
  // Bit stream: mode 0100, length, data, terminator, pad.
  const bitsArr: number[] = [];
  const put = (val: number, len: number) => {
    for (let i = len - 1; i >= 0; i--) bitsArr.push((val >>> i) & 1);
  };
  put(4, 4);
  put(bytes.length, v < 10 ? 8 : 16);
  for (const b of bytes) put(b, 8);
  const cap = capacity(v) * 8;
  put(0, Math.min(4, cap - bitsArr.length));
  while (bitsArr.length % 8) bitsArr.push(0);
  const data: number[] = [];
  for (let i = 0; i < bitsArr.length; i += 8) data.push(parseInt(bitsArr.slice(i, i + 8).join(""), 2));
  for (let p = 0; data.length < capacity(v); p++) data.push(p % 2 ? 0x11 : 0xec);
  // Blocks and interleaving.
  const [ecn, b1, d1, b2, d2] = EC_M[v - 1];
  const blocks: number[][] = [];
  let k = 0;
  for (let i = 0; i < b1; i++) blocks.push(data.slice(k, (k += d1)));
  for (let i = 0; i < b2; i++) blocks.push(data.slice(k, (k += d2)));
  const eccs = blocks.map((b) => ecc(b, ecn));
  const out: number[] = [];
  for (let i = 0; i < Math.max(d1, d2); i++) for (const b of blocks) if (i < b.length) out.push(b[i]);
  for (let i = 0; i < ecn; i++) for (const e of eccs) out.push(e[i]);

  const size = 17 + 4 * v;
  const m: (boolean | null)[][] = Array.from({ length: size }, () => new Array(size).fill(null));
  const fn: boolean[][] = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (r: number, c: number, on: boolean) => {
    m[r][c] = on;
    fn[r][c] = true;
  };
  const finder = (r: number, c: number) => {
    for (let i = -1; i <= 7; i++)
      for (let j = -1; j <= 7; j++) {
        const rr = r + i, cc = c + j;
        if (rr < 0 || cc < 0 || rr >= size || cc >= size) continue;
        const on = i >= 0 && i <= 6 && j >= 0 && j <= 6 && (i === 0 || i === 6 || j === 0 || j === 6 || (i >= 2 && i <= 4 && j >= 2 && j <= 4));
        set(rr, cc, on);
      }
  };
  finder(0, 0);
  finder(0, size - 7);
  finder(size - 7, 0);
  for (let i = 8; i < size - 8; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  const al = ALIGN[v - 1];
  for (const r of al)
    for (const c of al) {
      // Skip only the three corners that hold finder patterns (not the timing lines).
      const last = al[al.length - 1];
      if ((r === 6 && c === 6) || (r === 6 && c === last) || (r === last && c === 6)) continue;
      for (let i = -2; i <= 2; i++)
        for (let j = -2; j <= 2; j++) set(r + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1);
    }
  set(size - 8, 8, true); // dark module
  // Reserve format and version areas.
  for (let i = 0; i < 9; i++) {
    if (!fn[8][i]) set(8, i, false);
    if (!fn[i][8]) set(i, 8, false);
  }
  for (let i = 0; i < 8; i++) {
    if (!fn[8][size - 1 - i]) set(8, size - 1 - i, false);
    if (!fn[size - 1 - i][8]) set(size - 1 - i, 8, false);
  }
  if (v >= 7)
    for (let i = 0; i < 6; i++)
      for (let j = 0; j < 3; j++) {
        set(i, size - 11 + j, false);
        set(size - 11 + j, i, false);
      }
  // Place data bits in the zig-zag.
  const stream: number[] = [];
  for (const b of out) for (let i = 7; i >= 0; i--) stream.push((b >>> i) & 1);
  let idx = 0;
  for (let col = size - 1; col > 0; col -= 2) {
    if (col === 6) col--;
    for (let n = 0; n < size; n++) {
      const up = ((size - 1 - col) >> 1) % 2 === 0;
      const r = up ? size - 1 - n : n;
      for (const c of [col, col - 1]) {
        if (fn[r][c]) continue;
        m[r][c] = idx < stream.length ? stream[idx] === 1 : false;
        idx++;
      }
    }
  }
  const MASKS: ((r: number, c: number) => boolean)[] = [
    (r, c) => (r + c) % 2 === 0,
    (r) => r % 2 === 0,
    (_r, c) => c % 3 === 0,
    (r, c) => (r + c) % 3 === 0,
    (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
    (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
    (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
    (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
  ];
  const formatBits = (mask: number) => {
    const d = (0b00 << 3) | mask; // level M = 00
    let rem = d;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    return ((d << 10) | (rem & 0x3ff)) ^ 0x5412;
  };
  const versionBits = () => {
    let rem = v;
    for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25);
    return (v << 12) | (rem & 0xfff);
  };
  const build = (mask: number) => {
    const g = m.map((row, r) => row.map((x, c) => (fn[r][c] ? !!x : !!x !== MASKS[mask](r, c))));
    const f = formatBits(mask);
    const bit = (i: number) => ((f >>> i) & 1) === 1;
    // g[row][column]: first copy around the top-left finder, second split
    // between the top-right and bottom-left finders.
    for (let i = 0; i <= 5; i++) g[i][8] = bit(i);
    g[7][8] = bit(6);
    g[8][8] = bit(7);
    g[8][7] = bit(8);
    for (let i = 9; i < 15; i++) g[8][14 - i] = bit(i);
    for (let i = 0; i < 8; i++) g[8][size - 1 - i] = bit(i);
    for (let i = 8; i < 15; i++) g[size - 15 + i][8] = bit(i);
    g[size - 8][8] = true;
    if (v >= 7) {
      const vb = versionBits();
      for (let i = 0; i < 18; i++) {
        const on = ((vb >>> i) & 1) === 1;
        const a = Math.floor(i / 3), b = (i % 3) + size - 11;
        g[a][b] = on;
        g[b][a] = on;
      }
    }
    return g;
  };
  const penalty = (g: boolean[][]) => {
    let p = 0;
    for (let pass = 0; pass < 2; pass++)
      for (let i = 0; i < size; i++) {
        let run = 1;
        for (let j = 1; j < size; j++) {
          const a = pass ? g[j][i] : g[i][j], b = pass ? g[j - 1][i] : g[i][j - 1];
          if (a === b) run++;
          else {
            if (run >= 5) p += run - 2;
            run = 1;
          }
        }
        if (run >= 5) p += run - 2;
      }
    for (let i = 0; i < size - 1; i++)
      for (let j = 0; j < size - 1; j++) {
        const c = g[i][j];
        if (c === g[i + 1][j] && c === g[i][j + 1] && c === g[i + 1][j + 1]) p += 3;
      }
    const pat = [true, false, true, true, true, false, true, false, false, false, false];
    const rev = [...pat].reverse();
    for (let i = 0; i < size; i++)
      for (let j = 0; j <= size - 11; j++)
        for (const pt of [pat, rev]) {
          if (pt.every((x, k) => g[i][j + k] === x)) p += 40;
          if (pt.every((x, k) => g[j + k][i] === x)) p += 40;
        }
    const dark = g.flat().filter(Boolean).length;
    p += Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5) * 10;
    return p;
  };
  if (forceMask !== undefined) return { size, modules: build(forceMask) };
  let best = build(0), score = penalty(best);
  for (let mask = 1; mask < 8; mask++) {
    const g = build(mask), s = penalty(g);
    if (s < score) {
      best = g;
      score = s;
    }
  }
  return { size, modules: best };
}

/** An SVG path (one unit per module, 4-module quiet zone) for crisp printing. */
export function qrSvg(text: string, color = "#000956") {
  const { size, modules } = encodeQR(text);
  let d = "";
  modules.forEach((row, r) => row.forEach((on, c) => on && (d += `M${c + 4} ${r + 4}h1v1h-1z`)));
  const n = size + 8;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges"><rect width="${n}" height="${n}" fill="#fff"/><path d="${d}" fill="${color}"/></svg>`;
}
