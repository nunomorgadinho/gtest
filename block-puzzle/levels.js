// Level data. A level is {W, H, pieces:[{color, cells:[[x,y]...], sol:[x,y]}]}.
// One piece per level carries 1 to 3 extra cells that stick out of the tray
// in the solution: those are the ones to smash. Every other piece has at least
// 4 cells, so no piece can be left out of a full tray.
const FIRST_LEVEL = 1594;
const COLORS = { red: '#e8583c', yellow: '#e6b822', green: '#9dbb2c', teal: '#1b9c8d', orange: '#f0942a', purple: '#9166c2', pink: '#e87f9f', blue: '#4b8bd4' };

// Turns a map of letters (one row per line) into pieces.
function piecesFromGrid(rows, colors, extra) {
  const by = {};
  rows.forEach((r, y) => [...r].forEach((c, x) => (by[c] ||= []).push([x, y])));
  for (const c in extra) by[c].push(...extra[c]);
  return Object.keys(by).map(k => {
    const x0 = Math.min(...by[k].map(c => c[0])), y0 = Math.min(...by[k].map(c => c[1]));
    return { color: colors[k], cells: by[k].map(([x, y]) => [x - x0, y - y0]), sol: [x0, y0] };
  });
}

function makeLevel(n) {
  if (n === FIRST_LEVEL) return { W: 5, H: 5, pieces: piecesFromGrid(
    ['rryyy', 'rrgyy', 'oogty', 'oogtt', 'ooggt'],
    { r: 'red', y: 'yellow', g: 'green', t: 'teal', o: 'orange' },
    { o: [[0, 5], [1, 5]] }) };
  let s = n * 2654435761 >>> 0;
  const rnd = () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const pick = a => a[rnd() * a.length | 0];
  const [W, H] = [[5, 5], [5, 5], [6, 5], [5, 6], [6, 6]][n % 5];
  const DIR = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (;;) {
    const g = Array.from({ length: H }, () => Array(W).fill(''));
    const at = (x, y) => g[y]?.[x];
    let id = 0, ok = true;
    for (let y = 0; y < H && ok; y++) for (let x = 0; x < W && ok; x++) {
      if (g[y][x]) continue;
      const k = String.fromCharCode(97 + id++), want = 4 + (rnd() * 3 | 0), cells = [[x, y]];
      g[y][x] = k;
      while (cells.length < want) {
        const open = [];
        for (const [a, b] of cells) for (const [dx, dy] of DIR) if (at(a + dx, b + dy) === '') {
          // Cells that touch the piece on more sides count more: chunkier shapes.
          open.push([a + dx, b + dy]);
        }
        if (!open.length) break;
        const c = pick(open); g[c[1]][c[0]] = k; cells.push(c);
      }
      if (cells.length < 4) ok = false;
    }
    if (!ok || id > 8) continue;
    // Oversized piece: push its cells along one wall out by one row.
    const walls = [];
    for (const [dx, dy] of DIR) {
      const by = {};
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (at(x + dx, y + dy) === undefined) (by[g[y][x]] ||= []).push([x + dx, y + dy]);
      for (const k in by) if (by[k].length >= 2 && by[k].length <= 3) walls.push([k, by[k]]);
    }
    if (!walls.length) continue;
    const [big, cells] = pick(walls), names = Object.keys(COLORS);
    const colors = {};
    for (let i = 0; i < id; i++) colors[String.fromCharCode(97 + i)] = names.splice(rnd() * names.length | 0, 1)[0];
    return { W, H, pieces: piecesFromGrid(g.map(r => r.join('')), colors, { [big]: cells }) };
  }
}
