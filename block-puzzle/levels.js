// Level data: {W, H, cuts, pieces:[{color, cells:[[x,y]...], sol, plan}]}.
// sol   where the block goes in the tray (absent for blocks that end up in the bin)
// plan  for a block that needs cutting: {axis, k, sols:[low side, high side]}.
//       axis 'x' is the vertical seam x=k, axis 'y' the horizontal seam y=k.
const SCREENSHOT_LEVEL = 1594;
const COLORS = { red: '#e8583c', yellow: '#e6b822', green: '#9dbb2c', teal: '#1b9c8d', orange: '#f0942a', purple: '#9166c2', pink: '#e87f9f', blue: '#4b8bd4' };
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

function fit(cells) {
  const x0 = Math.min(...cells.map(c => c[0])), y0 = Math.min(...cells.map(c => c[1]));
  return { cells: cells.map(([x, y]) => [x - x0, y - y0]), at: [x0, y0] };
}
function trayFor(n) {
  if (n <= 6) return [4, 4];
  if (n <= 14) return [5, 4];
  if (n <= 39) return [5, 5];
  return [[5, 5], [5, 5], [6, 5], [5, 6], [6, 6]][n % 5];
}
function cutsFor(n) { return n === 1 ? 0 : n <= 9 ? 1 : n <= 39 ? 1 + n % 2 : 2 + (n % 4 === 0); }

function makeLevel(n) {
  if (n === SCREENSHOT_LEVEL) {
    const by = {}, names = { r: 'red', y: 'yellow', g: 'green', t: 'teal', o: 'orange' };
    ['rryyy', 'rrgyy', 'oogty', 'oogtt', 'ooggt'].forEach((r, y) => [...r].forEach((c, x) => (by[c] ||= []).push([x, y])));
    return { W: 5, H: 5, cuts: 1, pieces: Object.keys(by).map(k => {
      const f = fit(by[k]), p = { color: names[k], cells: f.cells, sol: f.at };
      if (k === 'o') { p.cells.push([0, 3], [1, 3]); p.plan = { axis: 'y', k: 3, sols: [p.sol, null] }; p.sol = null; }
      return p;
    }) };
  }
  let s = n * 2654435761 >>> 0;
  const rnd = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = a => a[rnd() * a.length | 0];
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = int(0, i); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const [W, H] = trayFor(n), cuts = cutsFor(n);

  // Grows a connected shape of `want` cells from a start cell, where free(x, y) allows.
  const grow = (x, y, want, free) => {
    const cells = [[x, y]], has = (a, b) => cells.some(c => c[0] === a && c[1] === b);
    while (cells.length < want) {
      const open = [];
      for (const [a, b] of cells) for (const [dx, dy] of DIRS) if (free(a + dx, b + dy) && !has(a + dx, b + dy)) open.push([a + dx, b + dy]);
      if (!open.length) break;
      cells.push(pick(open));
    }
    return cells;
  };
  // Joins `b` to `a` beyond one side of a's box, so that one straight cut parts them.
  const glue = (a, b) => {
    const aw = Math.max(...a.map(c => c[0])) + 1, ah = Math.max(...a.map(c => c[1])) + 1, bw = Math.max(...b.map(c => c[0])) + 1, bh = Math.max(...b.map(c => c[1])) + 1;
    const options = [];
    for (const axis of ['x', 'y']) for (const after of [true, false]) {
      const along = axis === 'x' ? [1 - bh, ah - 1] : [1 - bw, aw - 1];
      if ((axis === 'x' ? aw + bw : ah + bh) > 5) continue;
      for (let o = along[0]; o <= along[1]; o++) {
        const d = axis === 'x' ? [after ? aw : -bw, o] : [o, after ? ah : -bh];
        const moved = b.map(([x, y]) => [x + d[0], y + d[1]]);
        const touch = moved.filter(([x, y]) => a.some(c => Math.abs(c[0] - x) + Math.abs(c[1] - y) === 1)).length;
        const all = fit([...a, ...moved]);
        if (touch && Math.max(...all.cells.flat()) < 5) options.push({ cells: all.cells, axis, after, k: axis === 'x' ? (after ? aw : bw) : (after ? ah : bh), touch });
      }
    }
    const most = Math.max(...options.map(o => o.touch));
    return options.length ? pick(options.filter(o => o.touch === most)) : null;
  };

  for (;;) {
    const taken = new Set(), parts = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (taken.has(x + ',' + y)) continue;
      const c = grow(x, y, int(4, 6), (a, b) => a >= 0 && b >= 0 && a < W && b < H && !taken.has(a + ',' + b));
      c.forEach(k => taken.add(k + '')); const f = fit(c); parts.push({ cells: f.cells, sol: f.at });
    }
    if (parts.some(p => p.cells.length < 3) || parts.length < 3 || parts.length > 7) continue;
    shuffle(parts);
    let ok = true;
    const pieces = [];
    for (let i = 0; i < cuts && ok; i++) {
      const a = parts.pop();
      // Later on, some blocks are two useful halves stuck together.
      const both = n > 6 && parts.length > cuts && rnd() < .35;
      const b = both ? parts.pop() : { cells: fit(grow(0, 0, int(1, 3), () => true)).cells, sol: null };
      const g = glue(a.cells, b.cells);
      if (!g) ok = false;
      else pieces.push({ cells: g.cells, sol: null, plan: { axis: g.axis, k: g.k, sols: g.after ? [a.sol, b.sol] : [b.sol, a.sol] } });
    }
    if (!ok) continue;
    pieces.push(...parts);
    const spare = n === 1 ? 2 : Math.min(8 - pieces.length, n < 4 ? 0 : int(0, 1));
    for (let i = 0; i < spare; i++) pieces.push({ cells: fit(grow(0, 0, int(3, 4), () => true)).cells, sol: null });
    const names = shuffle(Object.keys(COLORS));
    shuffle(pieces).forEach((p, i) => p.color = names[i]);
    return { W, H, cuts, pieces };
  }
}
