{
const $ = id => document.getElementById(id);
const canvas = $('view');
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const RIM = .62, BASE = .1, RIM_H = .4, THICK = .56, LIFT = 1.1, HOME_SCALE = .88;
const TOP = BASE + THICK;
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem('block-puzzle-' + k)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('block-puzzle-' + k, JSON.stringify(v)); } catch {} },
};

// ---------- Scene ----------
THREE.ColorManagement.legacyMode = false;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.outputEncoding = THREE.sRGBEncoding;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#b4cdb9');
const camera = new THREE.PerspectiveCamera(26, 1, 1, 200);
scene.add(new THREE.HemisphereLight('#ffffff', '#d9c9a8', .62));
const sun = new THREE.DirectionalLight('#fff3de', .5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.radius = 5;
sun.shadow.normalBias = .03;
scene.add(sun, sun.target);

function paint(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding; t.anisotropy = 8;
  return t;
}
const rand = (a, b) => a + Math.random() * (b - a);
const choose = a => a[Math.random() * a.length | 0];

const tiles = paint(1024, 1024, (c, w) => {
  const g = ['#b2ccb8', '#bcd4c0', '#abc6b2', '#c3d8c5', '#b6d0bd'], s = w / 4;
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    c.fillStyle = '#a3bea9'; c.fillRect(x * s, y * s, s, s);
    c.fillStyle = g[(x * 2 + y * 3 + (x * y) % 3) % 5]; c.fillRect(x * s + 2, y * s + 2, s - 4, s - 4);
    c.fillStyle = 'rgba(255,255,255,.2)'; c.fillRect(x * s + 2, y * s + 2, s - 4, 4);
  }
});
tiles.wrapS = tiles.wrapT = THREE.RepeatWrapping; tiles.repeat.set(14, 14);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(126, 126), new THREE.MeshStandardMaterial({ map: tiles, roughness: .75 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true;
scene.add(ground);

const wood = paint(1024, 1024, (c, w, h) => {
  c.fillStyle = '#cf8643'; c.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 128) { c.fillStyle = choose(['#d48d49', '#c97f3d', '#d1883f']); c.fillRect(0, y, w, 126); }
  for (let i = 0; i < 420; i++) {
    const y = Math.random() * h, a = rand(2, 9);
    c.strokeStyle = Math.random() < .6 ? 'rgba(130,66,22,.16)' : 'rgba(255,205,140,.16)'; c.lineWidth = rand(1, 3);
    c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(w * .3, y + a, w * .7, y - a, w, y); c.stroke();
  }
});
wood.wrapS = wood.wrapT = THREE.RepeatWrapping; wood.repeat.set(.125, .125);
const woodMat = new THREE.MeshStandardMaterial({ map: wood, roughness: .7 });
const wellMat = new THREE.MeshStandardMaterial({ map: wood, color: '#a87f62', roughness: .9 });

// ---------- Shapes ----------
function roundRect(S, x, y, w, h, r) {
  const s = new S();
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}
// Lies a shape drawn in x/y flat on the floor, standing `depth` tall.
function slab(shapes, depth, bevel) {
  const g = new THREE.ExtrudeGeometry(shapes, { depth: depth - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 6 });
  g.translate(0, 0, bevel); g.rotateX(-Math.PI / 2);
  return g;
}
// Traces the outline of a set of cells, one rounded shape for each connected part.
function outline(cells, inset, radius) {
  const has = new Set(cells.map(c => c + '')), next = new Map();
  const add = (a, b) => { const k = a + ''; if (!next.has(k)) next.set(k, []); next.get(k).push([a, b]); };
  for (const [x, y] of cells) {
    if (!has.has([x, y + 1] + '')) add([x, -y - 1], [x + 1, -y - 1]);
    if (!has.has([x + 1, y] + '')) add([x + 1, -y - 1], [x + 1, -y]);
    if (!has.has([x, y - 1] + '')) add([x + 1, -y], [x, -y]);
    if (!has.has([x - 1, y] + '')) add([x, -y], [x, -y - 1]);
  }
  const shapes = [];
  while (next.size) {
    const pts = [];
    let [a, b] = next.values().next().value[0];
    for (;;) {
      const list = next.get(a + ''), i = list.findIndex(e => e[1] + '' === b + '');
      list.splice(i, 1); if (!list.length) next.delete(a + '');
      pts.push(a);
      const d = [b[0] - a[0], b[1] - a[1]], out = next.get(b + '');
      if (!out) break;
      // Where two corners touch, turn left so that the parts stay apart.
      const e = out.find(e => d[0] * (e[1][1] - b[1]) - d[1] * (e[1][0] - b[0]) > 0) || out[0];
      a = b; b = e[1];
    }
    const n = pts.length, dir = i => { const p = pts[(i + n) % n], q = pts[(i + 1) % n]; return [q[0] - p[0], q[1] - p[1]]; };
    const corners = [];
    pts.forEach((p, i) => {
      const u = dir(i - 1), v = dir(i);
      if (u[0] === v[0] && u[1] === v[1]) return;
      corners.push({ u, v, x: p[0] + inset * (-u[1] - v[1]), y: p[1] + inset * (u[0] + v[0]) });
    });
    const s = new THREE.Shape();
    corners.forEach((c, i) => {
      s[i ? 'lineTo' : 'moveTo'](c.x - c.u[0] * radius, c.y - c.u[1] * radius);
      s.quadraticCurveTo(c.x, c.y, c.x + c.v[0] * radius, c.y + c.v[1] * radius);
    });
    s.closePath(); shapes.push(s);
  }
  return shapes;
}

// ---------- Faces ----------
const faces = {};
function face(mood) {
  return faces[mood] ||= paint(384, 256, c => {
    c.strokeStyle = c.fillStyle = '#54290f'; c.lineWidth = 11; c.lineCap = 'round';
    const line = (...p) => { c.beginPath(); c.moveTo(p[0], p[1]); p.length > 4 ? c.quadraticCurveTo(p[2], p[3], p[4], p[5]) : c.lineTo(p[2], p[3]); c.stroke(); };
    const both = f => { f(1); c.save(); c.translate(384, 0); c.scale(-1, 1); f(-1); c.restore(); };
    const shut = mood === 'happy' || mood === 'cry';
    both(() => {
      if (shut) line(82, 112, 112, 74, 142, 112);
      else if (mood === 'blink') line(86, 104, 112, 112, 138, 104);
      else {
        const r = mood === 'idle' ? 19 : 25;
        c.beginPath(); c.ellipse(112, 102, r * .85, r, 0, 0, 7); c.fill();
      }
      if (mood === 'happy') line(84, 62, 112, 38, 140, 62);
      if (mood === 'cry' || mood === 'scared') line(74, 62, 104, 50, 136, 32);
      if (mood === 'happy' || mood === 'idle' || mood === 'blink') { c.save(); c.globalAlpha = .45; c.fillStyle = '#ff6d5a'; c.beginPath(); c.ellipse(64, 148, 24, 14, 0, 0, 7); c.fill(); c.restore(); }
      if (mood === 'cry') {
        c.save(); c.fillStyle = '#a9dcff'; c.strokeStyle = '#ffffff'; c.lineWidth = 3;
        c.beginPath(); c.moveTo(72, 118); c.quadraticCurveTo(44, 168, 70, 172); c.quadraticCurveTo(96, 168, 72, 118); c.fill(); c.stroke(); c.restore();
      }
    });
    if (!shut && mood !== 'blink') { c.fillStyle = '#fff'; for (const x of [106, 266]) { c.beginPath(); c.arc(x, 94, 7, 0, 7); c.fill(); } }
    if (mood === 'scared') line(160, 184, 192, 156, 224, 184);
    else if (mood === 'drag') { c.fillStyle = '#54290f'; c.beginPath(); c.ellipse(192, 168, 17, 22, 0, 0, 7); c.fill(); }
    else line(156, 152, 192, 190, 228, 152);
  });
}
// The roomiest spot for the face: a 2x2 block, else two cells side by side.
function faceSpot(cells) {
  const has = (x, y) => cells.some(c => c[0] === x && c[1] === y);
  const sorted = [...cells].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  for (const [x, y] of sorted) if (has(x + 1, y) && has(x, y + 1) && has(x + 1, y + 1)) return [x + 1, y + 1, 1.55];
  for (const [x, y] of sorted) if (has(x + 1, y)) return [x + 1, y + .5, 1.35];
  const [x, y] = sorted[sorted.length >> 1];
  return [x + .5, y + .5, .95];
}

// ---------- Game state ----------
let level = 0, W = 5, H = 5, pieces = [], history = [], tray = null, won = false, busy = false, drag = null, time = 0;
let blobs = [], sparks = [], tweens = [];
const ghost = new THREE.Group(); scene.add(ghost);
const ghostMat = new THREE.MeshBasicMaterial({ color: '#fff4d8', transparent: true, opacity: .5, depthWrite: false });

const abs = (p, at = p.at) => p.cells.map(([x, y]) => [x + at[0], y + at[1]]);
const inside = ([x, y]) => x >= 0 && y >= 0 && x < W && y < H;
const overhang = p => p.at ? abs(p).filter(c => !inside(c)) : [];
const trayPos = (p, at) => new THREE.Vector3(at[0] + p.w / 2 - W / 2, BASE, at[1] + p.h / 2 - H / 2);

function dropGroup(g) { scene.remove(g); g.traverse(o => o.geometry?.dispose()); }

function buildPiece(p) {
  p.body?.traverse(o => o.geometry?.dispose());
  if (p.body) p.group.remove(p.body);
  const body = p.body = new THREE.Group(), color = new THREE.Color(COLORS[p.color]);
  p.mat ||= new THREE.MeshStandardMaterial({ color, roughness: .48 });
  const m = new THREE.Mesh(slab(outline(p.cells, .075, .1), THICK, .055), p.mat);
  m.castShadow = m.receiveShadow = true;
  body.add(m);
  const [fx, fy, size] = faceSpot(p.cells);
  p.face = new THREE.Mesh(new THREE.PlaneGeometry(size, size * 2 / 3), new THREE.MeshBasicMaterial({ transparent: true, opacity: .85, depthWrite: false }));
  p.face.rotation.x = -Math.PI / 2; p.face.position.set(fx, THICK + .012, fy);
  p.mood = ''; body.add(p.face);
  // Torn edge left by the mallet.
  const torn = new THREE.MeshStandardMaterial({ color: color.clone().multiplyScalar(.5), roughness: .5 });
  p.cuts.forEach(([x, y, dx, dy], k) => {
    for (let i = 0; i < 9; i++) {
      const t = (i + .5) / 9 - .5, r = .05 + ((i * 7 + k * 3) % 5) * .011;
      const b = new THREE.Mesh(ballGeo, torn);
      b.scale.set(r * 1.3, r * 3, r * 1.3);
      b.position.set(x + .5 + dx * .46 + (dx ? 0 : t), THICK - r * 2.6, y + .5 + dy * .46 + (dy ? 0 : t));
      body.add(b);
    }
  });
  body.position.set(-p.w / 2, 0, -p.h / 2);
  p.group.add(body);
  body.traverse(o => o.userData.piece = p);
}
const ballGeo = new THREE.SphereGeometry(1, 12, 8);

function setMood(p, mood) { if (p.mood !== mood) { p.mood = mood; p.face.material.map = face(mood); p.face.material.needsUpdate = true; } }
function moodOf(p) {
  if (drag?.piece === p) return 'drag';
  if (won) return p.cuts.length ? 'cry' : 'happy';
  if (overhang(p).length) return 'scared';
  if (p.cuts.length) return 'cry';
  if (p.at) return 'happy';
  return (time + p.phase) % 4 < .14 ? 'blink' : 'idle';
}

function buildTray() {
  if (tray) dropGroup(tray);
  tray = new THREE.Group();
  const frame = roundRect(THREE.Shape, -W / 2 - RIM + .05, -H / 2 - RIM + .05, W + RIM * 2 - .1, H + RIM * 2 - .1, .2);
  const well = new THREE.Mesh(slab(frame, BASE, .02), wellMat);
  frame.holes.push(roundRect(THREE.Path, -W / 2 - .05, -H / 2 - .05, W + .1, H + .1, .08));
  const rim = new THREE.Mesh(slab(frame, RIM_H, .05), woodMat);
  for (const m of [well, rim]) m.castShadow = m.receiveShadow = true;
  tray.add(well, rim);
  const peg = new THREE.MeshStandardMaterial({ color: '#9c5a28', roughness: .8 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(.09, .09, .02, 16), peg);
    m.position.set(sx * (W / 2 + RIM / 2), RIM_H, sz * (H / 2 + RIM / 2)); tray.add(m);
  }
  const line = new THREE.MeshBasicMaterial({ color: '#6f4020', transparent: true, opacity: .22 });
  for (let i = 1; i < W; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(.035, H), line); m.rotation.x = -Math.PI / 2; m.position.set(i - W / 2, BASE + .006, 0); tray.add(m); }
  for (let i = 1; i < H; i++) { const m = new THREE.Mesh(new THREE.PlaneGeometry(W, .035), line); m.rotation.x = -Math.PI / 2; m.position.set(0, BASE + .006, i - H / 2); tray.add(m); }
  scene.add(tray);
}

// ---------- Mallet ----------
const mallet = new THREE.Group();
{
  const steel = new THREE.MeshStandardMaterial({ color: '#6c6e74', roughness: .42, metalness: .25 });
  const pts = [[0, 0], [.98, 0], [1.06, .08], [1.06, 1.02], [.98, 1.12], [0, 1.14]].map(p => new THREE.Vector2(...p));
  const head = new THREE.Mesh(new THREE.LatheGeometry(pts, 48), steel);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(.3, .36, 4.4, 20), new THREE.MeshStandardMaterial({ color: '#7d4a2b', roughness: .7 }));
  grip.rotation.x = Math.PI / 2; grip.position.set(0, .56, 2.9);
  mallet.add(head, grip);
  mallet.traverse(o => { o.castShadow = o.receiveShadow = true; o.userData.mallet = true; });
  scene.add(mallet);
}
const malletHome = new THREE.Vector3();

// ---------- Layout: where loose blocks rest, and a camera that shows it all ----------
function shelves(width) {
  // Tries every order and keeps the shortest stack of rows. The mallet goes last.
  const gap = .42, items = pieces.map(p => ({ p, w: p.w * HOME_SCALE + gap, h: p.h * HOME_SCALE + gap }));
  const hammer = { w: 2.5, h: 3.1 };
  let best = null;
  const tryOrder = order => {
    const rows = []; let row = null, x = 0;
    for (const it of [...order, hammer]) {
      if (!row || x + it.w > width) { row = { h: 0, w: 0, list: [] }; rows.push(row); x = 0; }
      row.list.push(it); x += it.w; row.w = x; row.h = Math.max(row.h, it.h);
    }
    const height = rows.reduce((a, r) => a + r.h, 0);
    if (!best || height < best.height) best = { rows, height };
  };
  if (items.length > 6) { const s = [...items].sort((a, b) => b.h - a.h); tryOrder(s); tryOrder(items); tryOrder([...s].reverse()); }
  else (function perm(a, rest) { rest.length ? rest.forEach((r, i) => perm([...a, r], rest.filter((_, j) => j !== i))) : tryOrder(a); })([], items);
  return best;
}
const LOOK = new THREE.Vector3(0, Math.sin(.96), Math.cos(.96));
function aim(rect, screen) {
  const target = new THREE.Vector3(), v = new THREE.Vector3();
  const box = () => {
    camera.position.copy(target).addScaledVector(LOOK, camera.userData.d); camera.lookAt(target); camera.updateMatrixWorld();
    let b = [9, -9, 9, -9];
    for (const x of [rect[0], rect[2]]) for (const z of [rect[1], rect[3]]) { v.set(x, 0, z).project(camera); b = [Math.min(b[0], v.x), Math.max(b[1], v.x), Math.min(b[2], v.y), Math.max(b[3], v.y)]; }
    return b;
  };
  let lo = 8, hi = 90;
  for (let k = 0; k < 16; k++) {
    const d = camera.userData.d = k < 15 ? (lo + hi) / 2 : hi;
    target.set((rect[0] + rect[2]) / 2, 0, (rect[1] + rect[3]) / 2);
    let b = box();
    for (let i = 0; i < 6; i++) {
      const spare = Math.max(0, screen[3] - screen[2] - (b[3] - b[2]));
      const ex = (b[0] + b[1]) / 2 - (screen[0] + screen[1]) / 2, ey = b[3] - (screen[3] - spare * .4);
      const half = d * Math.tan(camera.fov * Math.PI / 360);
      target.x += ex * half * camera.aspect; target.z -= ey * half / LOOK.y; b = box();
    }
    const fits = b[1] - b[0] <= screen[1] - screen[0] && b[3] - b[2] <= screen[3] - screen[2];
    if (fits) hi = d; else lo = d;
  }
  return hi;
}
let side = false;
function layout() {
  const w = innerWidth, h = innerHeight, head = document.querySelector('header').offsetHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  const px = 10, screen = [-1 + px * 2 / w, 1 - px * 2 / w, -1 + 24 / h, 1 - (head + 30) * 2 / h];
  const bw = W / 2 + RIM, bh = H / 2 + RIM;
  let best = null;
  for (const right of [false, true]) for (let width = 6.5; width <= 14; width += .75) {
    const s = shelves(width);
    const rect = right ? [-bw, -Math.max(bh + .3, s.height / 2), bw + .8 + width, Math.max(bh + .5, s.height / 2)]
      : [-Math.max(bw + .6, width / 2), -bh - .3, Math.max(bw + .6, width / 2), bh + .7 + s.height];
    const d = aim(rect, screen);
    if (!best || d < best.d - .01) best = { d, s, rect, right, width };
  }
  aim(best.rect, screen);
  side = best.right;
  const x0 = side ? W / 2 + RIM + .8 : -best.width / 2;
  let z = side ? -best.s.height / 2 : bh + .7;
  for (const r of best.s.rows) {
    const gap = (best.width - r.w) / r.list.length; let x = x0;
    for (const it of r.list) {
      const at = new THREE.Vector3(x + gap / 2 + it.w / 2, 0, z + r.h / 2);
      if (it.p) { it.p.home = at; if (!it.p.at && drag?.piece !== it.p) { it.p.group.position.copy(at); it.p.group.scale.setScalar(HOME_SCALE); } }
      else { at.x = x0 + best.width - 1.2; malletHome.copy(at); if (!drag?.mallet && !busy) mallet.position.copy(at); }
      x += it.w + gap;
    }
    z += r.h;
  }
  const [a, b, c, e] = best.rect, cx = (a + c) / 2, cz = (b + e) / 2, r = Math.max(c - a, e - b) * .75;
  sun.target.position.set(cx, 0, cz); sun.position.set(cx - 7, 20, cz - 6);
  Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 50 }); sun.shadow.camera.updateProjectionMatrix();
  placeCard();
}
function toScreen(x, y, z) { const v = new THREE.Vector3(x, y, z).project(camera); return [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }
function placeCard() {
  const card = $('card'); if (card.hidden) return;
  const h = card.offsetHeight, w = card.offsetWidth;
  const [bx, by] = toScreen(0, 0, H / 2 + RIM), [rx] = toScreen(W / 2 + RIM, 0, 0);
  const x = side ? Math.min(innerWidth - w / 2 - 12, (rx + innerWidth) / 2) : bx, y = side ? (innerHeight - h) / 2 : by + innerHeight * .05;
  card.style.left = x + 'px'; card.style.top = Math.max(60, Math.min(y, innerHeight - h - 16)) + 'px';
}

// ---------- Motion ----------
function tween(dur, step, done) { const t = { t: 0, dur: calm ? Math.min(dur, .12) : dur, step, done }; tweens.push(t); return t; }
const ease = t => 1 - (1 - t) ** 3;
function glide(p, to, scale, dur = .22, done) {
  p.move && (tweens = tweens.filter(t => t !== p.move));
  const a = p.group.position.clone(), s = p.group.scale.x;
  p.move = tween(dur, t => { const e = ease(t); p.group.position.lerpVectors(a, to, e); p.group.scale.setScalar(s + (scale - s) * e); }, () => { p.move = null; done?.(); });
}
function squash(p, k = .25) { if (!calm) tween(.35, t => { const s = Math.sin(t * Math.PI * 3) * (1 - t) * k; p.body.scale.set(1, 1 - s, 1); }, () => p.body.scale.set(1, 1, 1)); }

// Gold stars and white glints.
const starTex = paint(96, 96, c => { c.translate(48, 50); c.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 19 : 40, a = i * Math.PI / 5 - Math.PI / 2; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fillStyle = '#ffc928'; c.strokeStyle = '#d99312'; c.lineWidth = 5; c.lineJoin = 'round'; c.fill(); c.stroke(); });
const glintTex = paint(96, 96, c => { c.translate(48, 48); c.beginPath(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; c.lineTo(Math.cos(a) * 46, Math.sin(a) * 46); c.lineTo(Math.cos(a + .785) * 11, Math.sin(a + .785) * 11); } c.closePath(); c.fillStyle = '#fffbe6'; c.fill(); });
function spark(x, y, z, star, delay = 0) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: star ? starTex : glintTex, transparent: true, depthTest: false }));
  s.position.set(x, y, z); s.scale.setScalar(0); scene.add(s);
  sparks.push({ s, t: -delay, life: star ? 1.5 : rand(.7, 1.1), size: star ? rand(.4, .6) : rand(.4, .75), vy: star ? 1.2 : .1, vx: star ? rand(-.7, .7) : 0, spin: star ? rand(-2, 2) : 0 });
}

// Pulp: flies out, lands on the tray rim or the floor, and stays there.
function splat(x, z, color, n, dir) {
  const mat = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(.72), roughness: .35 });
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(ballGeo, mat), r = Math.random() < .2 ? rand(.2, .32) : rand(.06, .16);
    m.castShadow = true; m.scale.setScalar(r); m.position.set(x + rand(-.4, .4), .5, z + rand(-.4, .4)); scene.add(m);
    const k = rand(.3, 3.4);
    blobs.push({ m, r, v: new THREE.Vector3(dir[0] * k + rand(-1.3, 1.3), rand(2, 5), dir[1] * k + rand(-1.3, 1.3)) });
  }
}
function clearBlobs() { for (const b of blobs) scene.remove(b.m); blobs = []; }
function floorAt(x, z) { const ax = Math.abs(x), az = Math.abs(z); return ax < W / 2 && az < H / 2 ? BASE : ax < W / 2 + RIM && az < H / 2 + RIM ? RIM_H : 0; }

// ---------- Sound ----------
let ac = null, loud = store.get('sound') !== false;
function wake() { try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); ac.resume?.()?.catch?.(() => {}); } catch {} }
function tone(f, to, dur, type = 'sine', vol = .2, delay = 0) {
  if (!ac || !loud) return;
  const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g).connect(ac.destination); o.start(t); o.stop(t + dur);
}
function noise(dur, freq, vol) {
  if (!ac || !loud) return;
  const b = ac.createBuffer(1, ac.sampleRate * dur, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2;
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = b; f.type = 'lowpass'; f.frequency.value = freq; g.gain.value = vol;
  s.connect(f).connect(g).connect(ac.destination); s.start();
}
const sfx = {
  lift: () => tone(330, 520, .09), back: () => tone(300, 190, .13),
  snap: () => { tone(210, 120, .08, 'triangle', .35); noise(.05, 1800, .25); },
  smash: () => { tone(130, 38, .28, 'sine', .6); noise(.3, 900, .8); tone(900, 420, .35, 'triangle', .07, .08); },
  bonk: () => { tone(160, 70, .15, 'sine', .4); tone(500, 760, .12, 'sine', .1, .06); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, .3, 'triangle', .2, i * .1)),
};

// ---------- Rules ----------
const snapshot = () => pieces.map(p => ({ cells: p.cells, cuts: p.cuts, at: p.at }));
function save() { store.set('game', { level, pieces: snapshot() }); $('undo').disabled = !history.length || won; }
function restore(list, glideBack) {
  list.forEach((s, i) => {
    const p = pieces[i], rebuilt = p.cells.length !== s.cells.length;
    Object.assign(p, { cells: s.cells, cuts: s.cuts, at: s.at });
    if (rebuilt) buildPiece(p);
    const to = p.at ? trayPos(p, p.at) : p.home, k = p.at ? 1 : HOME_SCALE;
    if (glideBack) glide(p, to, k); else { p.group.position.copy(to); p.group.scale.setScalar(k); }
  });
  if (!pieces.some(p => p.cuts.length)) clearBlobs();
}
// Where a block held at `pos` would land, or null.
function landing(p, pos) {
  const at = [Math.round(pos.x - p.w / 2 + W / 2), Math.round(pos.z - p.h / 2 + H / 2)], cells = abs(p, at);
  if (cells.filter(inside).length * 2 < cells.length) return null;
  const taken = new Set(pieces.filter(q => q !== p && q.at).flatMap(q => abs(q).map(String)));
  return cells.some(c => taken.has(c + '')) ? null : at;
}
function checkWin() {
  const n = pieces.reduce((a, p) => a + (p.at ? abs(p).filter(inside).length : 0), 0);
  if (n < W * H || pieces.some(p => overhang(p).length)) return;
  won = true; tip(''); save(); store.set('seen', true);
  // The next visit starts on the next level even if the button is never pressed.
  store.set('game', { level: level + 1 });
  setTimeout(sfx.win, 200);
  pieces.forEach((p, i) => { if (!calm) setTimeout(() => tween(.5, t => p.body.position.y = Math.sin(t * Math.PI) * .45, () => { p.body.position.y = 0; squash(p, .2); }), 150 + i * 70); });
  const n2 = calm ? 8 : 46;
  for (let i = 0; i < n2; i++) spark(rand(-W / 2 - .5, W / 2 + .5), TOP + .3, rand(-H / 2 - .5, H / 2 + .5), i % 4 === 0, .2 + i * .05);
  const now = level;
  setTimeout(() => { if (won && level === now) { $('lvl2').textContent = level; $('card').hidden = false; placeCard(); $('next').focus({ preventScroll: true }); } }, 1000);
}
function strike(p) {
  const out = overhang(p); busy = true;
  const spot = new THREE.Vector3();
  const goal = out.length ? out : abs(p);
  for (const [x, y] of goal) spot.add(new THREE.Vector3(x + .5 - W / 2, 0, y + .5 - H / 2));
  spot.divideScalar(goal.length);
  const from = mallet.position.clone(), up = spot.clone().setY(3.4), hit = spot.clone().setY(out.length ? .25 : TOP);
  tween(.28, t => { mallet.position.lerpVectors(from, up, ease(t)); mallet.rotation.x = .55 * ease(t); }, () =>
    tween(.1, t => { mallet.position.lerpVectors(up, hit, t * t); mallet.rotation.x = .55 * (1 - t); }, () => {
      if (out.length) {
        history.push(snapshot());
        const keep = p.cells.filter(([x, y]) => inside([x + p.at[0], y + p.at[1]])), cuts = [...p.cuts];
        const has = (l, x, y) => l.some(c => c[0] === x && c[1] === y);
        for (const [x, y] of keep) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]])
          if (has(p.cells, x + dx, y + dy) && !has(keep, x + dx, y + dy)) cuts.push([x, y, dx, dy]);
        p.cells = keep; p.cuts = cuts; buildPiece(p);
        for (const [x, y] of out) splat(x + .5 - W / 2, y + .5 - H / 2, COLORS[p.color], 13, [x < 0 ? -1 : x >= W ? 1 : 0, y < 0 ? -1 : y >= H ? 1 : 0]);
        sfx.smash(); shake = calm ? 0 : .22; navigator.vibrate?.(40); tip('');
      } else { sfx.bonk(); squash(p, .5); }
      tween(.16, () => {}, () => {
        const a = mallet.position.clone();
        tween(.4, t => { mallet.position.lerpVectors(a, malletHome, ease(t)); mallet.position.y += Math.sin(t * Math.PI) * 1.6; }, () => { mallet.position.copy(malletHome); busy = false; });
        if (out.length) { save(); checkWin(); }
      });
    }));
}
let shake = 0;

function tip(text) { $('tip').classList.toggle('off', !text); if (text) $('tip').textContent = text; }

function start(n, saved) {
  level = n; won = busy = false; drag = null; history = []; tweens = []; shake = 0;
  clearBlobs(); for (const s of sparks) scene.remove(s.s); sparks = []; ghost.clear();
  for (const p of pieces) dropGroup(p.group);
  mallet.rotation.set(0, 0, 0);
  $('card').hidden = true; $('lvl').textContent = n;
  const L = makeLevel(n); W = L.W; H = L.H;
  pieces = L.pieces.map((d, i) => {
    const p = { ...d, cuts: [], at: null, phase: i * .9 + Math.random(), group: new THREE.Group(), home: new THREE.Vector3() };
    p.w = Math.max(...p.cells.map(c => c[0])) + 1; p.h = Math.max(...p.cells.map(c => c[1])) + 1;
    buildPiece(p); scene.add(p.group); return p;
  });
  buildTray(); layout();
  if (saved?.length === pieces.length) { restore(saved); checkWin(); }
  if (!won) { save(); tip(store.get('seen') ? '' : 'Drag the blocks into the tray'); }
}

// ---------- Input ----------
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
function pointAt(e, y) {
  const b = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), camera);
  plane.constant = -y; return ray.ray.intersectPlane(plane, new THREE.Vector3()) || new THREE.Vector3();
}
canvas.addEventListener('pointerdown', e => {
  if (won || busy || drag || e.button) return;
  wake();
  const q = pointAt(e, .4);
  let o = ray.intersectObjects([...pieces.map(p => p.group), mallet], true)[0]?.object.userData;
  // Near misses on a small screen still count.
  if (!o) { let d = .75; for (const p of pieces) for (const [x, y] of p.cells) { const s = p.group.scale.x, g = p.group.position, k = Math.hypot(g.x + (x + .5 - p.w / 2) * s - q.x, g.z + (y + .5 - p.h / 2) * s - q.z); if (k < d) { d = k; o = { piece: p }; } } }
  if (!o) return;
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  canvas.classList.add('drag');
  const g = o.mallet ? mallet : o.piece.group;
  drag = { id: e.pointerId, mallet: o.mallet, piece: o.piece, before: snapshot(), was: o.piece?.at, x: e.clientX, y: e.clientY, moved: false, off: g.position.clone().sub(q).setY(0), lift: e.pointerType === 'touch' ? -.9 : 0, pos: g.position.clone() };
  if (o.piece) { if (o.piece.move) { tweens = tweens.filter(t => t !== o.piece.move); o.piece.move = null; } drag.off.divideScalar(g.scale.x); o.piece.at = null; sfx.lift(); }
  move(e);
});
function move(e) {
  if (!drag || e.pointerId !== drag.id) return;
  if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 7) drag.moved = true;
  drag.pos.copy(pointAt(e, drag.mallet ? .4 : LIFT)).add(drag.off); drag.pos.y = drag.mallet ? 1.6 : LIFT;
  if (drag.moved) drag.pos.z += drag.lift;
  ghost.clear();
  if (drag.piece && drag.moved) {
    const at = landing(drag.piece, drag.pos);
    if (at) for (const [x, y] of abs(drag.piece, at)) {
      const m = new THREE.Mesh(ghostGeo, ghostMat); m.rotation.x = -Math.PI / 2;
      m.position.set(x + .5 - W / 2, inside([x, y]) ? BASE + .02 : RIM_H + .02, y + .5 - H / 2); ghost.add(m);
    }
  }
}
const ghostGeo = new THREE.PlaneGeometry(.94, .94);
canvas.addEventListener('pointermove', move);
function release(e, cancelled) {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag; drag = null; ghost.clear(); canvas.classList.remove('drag');
  if (d.mallet) {
    const stuck = pieces.filter(p => overhang(p).length);
    let target = null, near = 2.2;
    if (!cancelled && !d.moved) target = stuck[0];
    else if (!cancelled) for (const p of pieces.filter(p => p.at)) {
      const out = overhang(p);
      for (const [x, y] of out.length ? out : abs(p)) { const k = Math.hypot(x + .5 - W / 2 - d.pos.x, y + .5 - H / 2 - d.pos.z) + (out.length ? 0 : 1.4); if (k < near) { near = k; target = p; } }
    }
    if (target) return strike(target);
    const a = mallet.position.clone(); busy = true;
    tween(.25, t => mallet.position.lerpVectors(a, malletHome, ease(t)), () => busy = false);
    return;
  }
  const p = d.piece, at = cancelled ? d.was : d.moved ? landing(p, d.pos) : d.was;
  p.at = at;
  if (at) glide(p, trayPos(p, at), 1, .13, () => { sfx.snap(); squash(p); if (!won) checkWin(); });
  else { sfx.back(); glide(p, p.home, HOME_SCALE); }
  if (String(at) !== String(d.was)) history.push(d.before);
  if (!store.get('seen')) tip(overhang(p).length ? 'Too big! Hit it with the mallet' : '');
  save();
}
canvas.addEventListener('pointerup', e => release(e));
canvas.addEventListener('pointercancel', e => release(e, true));

function undo() { if (won || busy || drag || !history.length) return; wake(); sfx.back(); restore(history.pop(), true); save(); }
$('undo').onclick = undo;
$('restart').onclick = () => { if (!busy) start(level); };
$('next').onclick = () => { wake(); sfx.lift(); start(level + 1); };
const showSound = () => { $('waves').style.display = loud ? '' : 'none'; $('sound').setAttribute('aria-pressed', loud); };
$('sound').onclick = () => { loud = !loud; store.set('sound', loud); wake(); sfx.lift(); showSound(); };
showSound();
addEventListener('keydown', e => { if (e.key === 'z' || e.key === 'Z') undo(); });
addEventListener('resize', layout);

// ---------- Loop ----------
let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000 || 0); last = now; time += dt;
  const run = tweens; tweens = [];
  // A finished tween may start another, or a new level: keep only what is still wanted.
  const alive = [];
  for (const t of run) { t.t += dt; const k = Math.min(1, t.t / t.dur); t.step(k); if (k < 1) alive.push(t); }
  tweens = alive;
  for (const t of run) if (t.t >= t.dur) t.done?.();
  const follow = 1 - Math.exp(-dt * 22);
  if (drag) { const g = drag.mallet ? mallet : drag.piece.group; g.position.lerp(drag.pos, follow); if (drag.piece) g.scale.setScalar(g.scale.x + (1 - g.scale.x) * follow); }
  const stuck = pieces.some(p => overhang(p).length);
  if (!drag?.mallet && !busy) mallet.rotation.z = stuck && !calm ? Math.sin(time * 16) * .05 * Math.max(0, Math.sin(time * 3)) : 0;
  for (const p of pieces) { setMood(p, moodOf(p)); p.body.rotation.z = p.mood === 'scared' && !calm ? Math.sin(time * 38) * .008 : 0; }
  for (const b of blobs) if (b.v) {
    b.v.y -= 16 * dt; b.m.position.addScaledVector(b.v, dt);
    const f = floorAt(b.m.position.x, b.m.position.z);
    if (b.v.y < 0 && b.m.position.y < f + b.r * .3) { b.m.position.y = f + b.r * .15; b.m.scale.set(b.r * 1.25, b.r * .4, b.r * 1.1); b.v = null; }
  }
  sparks = sparks.filter(s => {
    s.t += dt; if (s.t < 0) return true;
    const k = s.t / s.life; if (k >= 1) { scene.remove(s.s); s.s.material.dispose(); return false; }
    s.s.scale.setScalar(s.size * Math.min(1, Math.sin(k * Math.PI) * 1.6)); s.s.position.y += s.vy * dt; s.s.position.x += s.vx * dt; s.s.material.rotation += s.spin * dt; return true;
  });
  shake = Math.max(0, shake - dt);
  const sx = shake ? rand(-shake, shake) * .5 : 0, sy = shake ? rand(-shake, shake) * .5 : 0;
  camera.position.x += sx; camera.position.y += sy; renderer.render(scene, camera); camera.position.x -= sx; camera.position.y -= sy;
}

const saved = store.get('game');
start(saved?.level >= FIRST_LEVEL ? saved.level : FIRST_LEVEL, saved?.pieces);
requestAnimationFrame(frame);
// For automated tests.
window.blockPuzzle = { toScreen, start, state: () => ({ level, W, H, won, busy, history: history.length, mallet: malletHome.toArray(), pieces: pieces.map(p => ({ color: p.color, cells: p.cells, sol: p.sol, at: p.at, w: p.w, h: p.h, home: p.home.toArray(), over: overhang(p).length })) }) };
}
