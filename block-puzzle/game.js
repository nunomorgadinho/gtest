{
const $ = id => document.getElementById(id);
const canvas = $('view');
const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
const RIM = .62, BASE = .1, RIM_H = .4, THICK = .56, LIFT = 1.2, HOME_SCALE = .88;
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
        const r = mood === 'idle' ? 19 : mood === 'hurt' ? 30 : 25;
        c.beginPath(); c.ellipse(112, 102, r * .85, r, 0, 0, 7); c.fill();
      }
      if (mood === 'happy') line(84, 62, 112, 38, 140, 62);
      if (mood === 'cry' || mood === 'scared' || mood === 'hurt') line(74, 62, 104, 50, 136, 32);
      if (mood === 'happy') { c.save(); c.globalAlpha = .45; c.fillStyle = '#ff6d5a'; c.beginPath(); c.ellipse(64, 148, 24, 14, 0, 0, 7); c.fill(); c.restore(); }
      if (mood === 'cry' || mood === 'hurt') {
        c.save(); c.fillStyle = '#a9dcff'; c.strokeStyle = '#ffffff'; c.lineWidth = 3;
        c.beginPath(); c.moveTo(72, 118); c.quadraticCurveTo(44, 168, 70, 172); c.quadraticCurveTo(96, 168, 72, 118); c.fill(); c.stroke(); c.restore();
      }
    });
    if (!shut && mood !== 'blink') { c.fillStyle = '#fff'; for (const x of [106, 266]) { c.beginPath(); c.arc(x, 94, 7, 0, 7); c.fill(); } }
    if (mood === 'scared') line(160, 184, 192, 156, 224, 184);
    else if (mood === 'drag') { c.fillStyle = '#54290f'; c.beginPath(); c.ellipse(192, 168, 17, 22, 0, 0, 7); c.fill(); }
    else if (mood === 'hurt') { c.fillStyle = '#54290f'; c.beginPath(); c.ellipse(192, 182, 34, 40, 0, 0, 7); c.fill(); c.fillStyle = '#ff7f76'; c.beginPath(); c.ellipse(192, 204, 20, 14, 0, 0, 7); c.fill(); }
    else if (mood === 'idle' || mood === 'blink') line(166, 168, 192, 160, 218, 168);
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
// A block is loose, in the tray (`at`) or in the bin (`binned`).
let level = 0, W = 4, H = 4, cutsLeft = 0, pieces = [], history = [], tray = null, won = false, busy = false, drag = null, time = 0;
let blobs = [], sparks = [], tweens = [], run = 0;
let snipping = false, swipe = null, hintUntil = 0;
const ghost = new THREE.Group(), seams = new THREE.Group(); scene.add(ghost, seams);
const ghostMat = new THREE.MeshBasicMaterial({ color: '#fff4d8', transparent: true, opacity: .5, depthWrite: false });
const seamMat = new THREE.MeshBasicMaterial({ color: '#fffaf0', transparent: true, opacity: .8 });
const seamHot = new THREE.MeshBasicMaterial({ color: '#d8232a' });

const abs = (p, at = p.at) => p.cells.map(([x, y]) => [x + at[0], y + at[1]]);
const inside = ([x, y]) => x >= 0 && y >= 0 && x < W && y < H;
const filled = () => pieces.reduce((a, p) => a + (p.at ? p.cells.length : 0), 0);
const full = () => filled() === W * H;
const loose = () => pieces.filter(p => !p.at && !p.binned);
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
  if (p.hurt > time) return 'hurt';
  if (drag?.piece === p) return full() ? 'scared' : 'drag';
  if (p.at) return p.cuts.length ? 'cry' : 'happy';
  if (snipping || full() || p.doomed) return 'scared';
  if (p.cuts.length) return 'cry';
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

// ---------- Bin and scissors ----------
const bin = new THREE.Group(), lid = new THREE.Group(), flies = new THREE.Group();
{
  const metal = new THREE.MeshStandardMaterial({ color: '#85878d', roughness: .4, metalness: .3, side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ color: '#77726c', roughness: .5, metalness: .2, side: THREE.DoubleSide });
  const lathe = (pts, m) => new THREE.Mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(...p)), 48), m);
  const body = lathe([[0, .03], [.78, .03], [.84, .1], [.9, .6], [.93, .64], [.93, .72], [.9, .76], [1, 1.5], [1.05, 1.52], [1.05, 1.58], [.97, 1.58]], dark);
  lid.add(lathe([[1.14, 0], [1.16, .05], [1.14, .16], [1, .2], [.5, .25], [0, .26]], metal));
  const knob = new THREE.Mesh(new THREE.TorusGeometry(.2, .05, 10, 24, Math.PI), dark); knob.position.y = .22; lid.add(knob);
  lid.position.y = 1.58; bin.add(body, lid, flies);
  bin.traverse(o => o.castShadow = o.receiveShadow = true);
  for (let i = 0; i < 6; i++) { const f = new THREE.Mesh(ballGeo, new THREE.MeshBasicMaterial({ color: '#2b2521' })); f.scale.setScalar(.045); flies.add(f); }
  scene.add(bin);
}
const binHome = new THREE.Vector3();
let lidOpen = 0;

const shears = new THREE.Group(), blades = [];
{
  const steel = new THREE.MeshStandardMaterial({ color: '#d5d9de', roughness: .25, metalness: .35 }), grip = new THREE.MeshStandardMaterial({ color: '#d8332f', roughness: .45 });
  for (const s of [1, -1]) {
    // Each half points along +x and turns about the screw at its origin.
    const half = new THREE.Group(), b = new THREE.Shape();
    b.moveTo(-.5, s * .02); b.lineTo(1.9, 0); b.lineTo(1.5, s * .17); b.lineTo(0, s * .24); b.lineTo(-.5, s * .2); b.closePath();
    half.add(new THREE.Mesh(slab([b], .09, .015), steel));
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(.085, .1, .9, 12), grip); arm.rotation.z = Math.PI / 2; arm.position.set(-.75, .05, s * .2); arm.rotation.y = s * .25; half.add(arm);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(.34, .1, 12, 32), grip); ring.rotation.x = Math.PI / 2; ring.position.set(-1.45, .05, s * .4); half.add(ring);
    half.position.y = s > 0 ? 0 : .1; blades.push(half); shears.add(half);
  }
  shears.traverse(o => o.castShadow = true); shears.visible = false; scene.add(shears);
}
const openShears = a => { blades[0].rotation.y = a; blades[1].rotation.y = -a; };

// ---------- Layout: where loose blocks rest, and a camera that shows it all ----------
function shelves(width) {
  // Tries every order and keeps the shortest stack of rows. The bin goes last.
  const gap = .42, items = pieces.filter(p => !p.binned).map(p => ({ p, w: p.w * HOME_SCALE + gap, h: p.h * HOME_SCALE + gap }));
  const can = { w: 2.7, h: 3.2 };
  let best = null;
  const tryOrder = order => {
    const rows = []; let row = null, x = 0;
    for (const it of [...order, can]) {
      if (!row || x + it.w > width) { row = { h: 0, w: 0, list: [] }; rows.push(row); x = 0; }
      row.list.push(it); x += it.w; row.w = x; row.h = Math.max(row.h, it.h);
    }
    const height = rows.reduce((a, r) => a + r.h, 0);
    if (!best || height < best.height) best = { rows, height };
  };
  if (items.length > 5) { const s = [...items].sort((a, b) => b.h - a.h); tryOrder(s); tryOrder(items); tryOrder([...s].reverse()); tryOrder([...items].sort((a, b) => b.w - a.w)); }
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
let side = false, zoom = 0, zoomD = 13;
const camBase = new THREE.Vector3(), camNow = new THREE.Vector3(), zoomAt = new THREE.Vector3();
// Puts every block at rest. With `snap` at once, otherwise they glide there.
function layout(snap = true) {
  const w = innerWidth, h = innerHeight, head = document.querySelector('header').offsetHeight, foot = document.querySelector('footer').offsetHeight;
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  const px = 10, screen = [-1 + px * 2 / w, 1 - px * 2 / w, -1 + (foot + 4) * 2 / h, 1 - (head + 34) * 2 / h];
  const bw = W / 2 + RIM, bh = H / 2 + RIM;
  let best = null;
  for (const right of [false, true]) for (let width = 6.5; width <= 14; width += .75) {
    const s = shelves(width);
    const rect = right ? [-bw, -Math.max(bh + .3, s.height / 2), bw + .8 + width, Math.max(bh + .5, s.height / 2)]
      : [-Math.max(bw + .6, width / 2), -bh - .3, Math.max(bw + .6, width / 2), bh + .7 + s.height];
    const d = aim(rect, screen);
    if (!best || d < best.d - .01) best = { d, s, rect, right, width };
  }
  aim(best.rect, screen); camBase.copy(camera.position);
  if (snap) camNow.copy(camBase); else camera.position.copy(camNow);
  side = best.right;
  const x0 = side ? W / 2 + RIM + .8 : -best.width / 2;
  let z = side ? -best.s.height / 2 : bh + .7;
  for (const r of best.s.rows) {
    const gap = (best.width - r.w) / r.list.length; let x = x0;
    for (const it of r.list) {
      if (it.p) {
        it.p.home = new THREE.Vector3(x + gap / 2 + it.w / 2, 0, z + r.h / 2);
        if (!it.p.at && drag?.piece !== it.p) { if (snap) { it.p.group.position.copy(it.p.home); it.p.group.scale.setScalar(HOME_SCALE); } else glide(it.p, it.p.home, HOME_SCALE, .4); }
      } else {
        binHome.set(x0 + best.width - 1.3, 0, z + r.h - 1.25);
        if (snap) bin.position.copy(binHome);
      }
      x += it.w + gap;
    }
    z += r.h;
  }
  const [a, b, c, e] = best.rect, cx = (a + c) / 2, cz = (b + e) / 2, r = Math.max(c - a, e - b) * .75;
  sun.target.position.set(cx, 0, cz); sun.position.set(cx - 7, 20, cz - 6);
  Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: 1, far: 50 }); sun.shadow.camera.updateProjectionMatrix();
  placeCard(); drawSeams();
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
function tween(dur, step, done, keep) { const t = { t: 0, dur: calm && !keep ? Math.min(dur, .12) : dur, step, done }; tweens.push(t); return t; }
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
    const m = new THREE.Mesh(ballGeo, mat), r = Math.random() < .2 ? rand(.16, .25) : rand(.05, .14);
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
  snip: () => { noise(.06, 5200, .5); tone(1900, 900, .05, 'square', .06); setTimeout(() => noise(.09, 4200, .6), 130); },
  scream: () => { tone(620, 1150, .16, 'sawtooth', .09); tone(1150, 380, .5, 'sawtooth', .09, .16); noise(.25, 800, .5); },
  bin: () => { tone(820, 190, .4, 'sawtooth', .08); setTimeout(() => { noise(.16, 500, .9); tone(120, 60, .2, 'triangle', .4); }, 330); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, f, .3, 'triangle', .2, i * .1)),
};

// ---------- Rules ----------
function save() {
  if (!won) store.set('run', { level, cutsLeft, pieces: pieces.map(({ color, cells, sol, plan, cuts, cut, at, binned }) => ({ color, cells, sol, plan, cuts, cut, at, binned })) });
  const binned = pieces.some(p => p.binned);
  $('undo').disabled = !history.length || won || binned;
  $('count').textContent = filled() + ' / ' + W * H;
  $('cuts').textContent = cutsLeft;
  // Shown from the start, with a padlock until level 2 unlocks it.
  $('scissors').classList.toggle('locked', level < 2);
  $('scissors').disabled = level > 1 && !cutsLeft || won || full();
  $('hint').disabled = won || full();
}
// Where a block held at `pos` would land, or null. All of it must be in the tray.
function landing(p, pos) {
  const at = [Math.round(pos.x - p.w / 2 + W / 2), Math.round(pos.z - p.h / 2 + H / 2)], cells = abs(p, at);
  if (!cells.every(inside)) return null;
  const taken = new Set(pieces.filter(q => q !== p && q.at).flatMap(q => abs(q).map(String)));
  return cells.some(c => taken.has(c + '')) ? null : at;
}
function makePiece(d) {
  const p = { sol: null, plan: null, cuts: [], cut: false, at: null, binned: false, hurt: 0, phase: Math.random() * 4, home: new THREE.Vector3(), ...d, group: new THREE.Group() };
  p.w = Math.max(...p.cells.map(c => c[0])) + 1; p.h = Math.max(...p.cells.map(c => c[1])) + 1;
  buildPiece(p); p.group.visible = !p.binned; scene.add(p.group); return p;
}
// Called after every move: a full tray asks for the leftovers, then the level is done.
function check() {
  if (!full() || won) return;
  setSnip(false); hideHint();
  if (loose().length) { tip('Arraste as sobras para a lixeira'); return; }
  won = true; tip(''); save(); store.set('run', { level: level + 1 });
  setTimeout(sfx.win, 200);
  const now = run;
  pieces.filter(p => p.at).forEach((p, i) => { if (!calm) setTimeout(() => now === run && tween(.5, t => p.body.position.y = Math.sin(t * Math.PI) * .45, () => { p.body.position.y = 0; squash(p, .2); }), 150 + i * 70); });
  const n = calm ? 8 : 46;
  for (let i = 0; i < n; i++) spark(rand(-W / 2 - .5, W / 2 + .5), TOP + .3, rand(-H / 2 - .5, H / 2 + .5), i % 4 === 0, .2 + i * .05);
  setTimeout(() => { if (now === run) { $('lvl2').textContent = level; $('card').hidden = false; placeCard(); $('next').focus({ preventScroll: true }); } }, 1000);
}
function throwAway(p) {
  busy = true; p.doomed = true; sfx.bin();
  const a = p.group.position.clone(), s = p.group.scale.x, now = run;
  tween(.42, t => {
    p.group.position.lerpVectors(a, bin.position, t); p.group.position.y = a.y + (.5 - a.y) * t + Math.sin(t * Math.PI) * 2.2;
    p.group.scale.setScalar(s + (.25 - s) * t * t); p.group.rotation.y = t * 3;
  }, () => {
    p.binned = true; p.doomed = false; p.group.visible = false; busy = false;
    splat(bin.position.x, bin.position.z, COLORS[p.color], 5, [0, 1]);
    if (!calm) tween(.3, t => bin.rotation.z = Math.sin(t * 18) * .08 * (1 - t), () => bin.rotation.z = 0);
    if (now === run) { save(); check(); }
  });
}

// ---------- Cutting ----------
const cuttable = () => cutsLeft ? loose().filter(p => !p.cut) : [];
// How far a seam runs through a block: [from, to] along the other axis, or null.
function seamSpan(p, axis, k) {
  const has = new Set(p.cells.map(String)), on = [];
  for (let i = 0; i < 9; i++) if (axis === 'x' ? has.has([k - 1, i] + '') && has.has([k, i] + '') : has.has([i, k - 1] + '') && has.has([i, k] + '')) on.push(i);
  return on.length ? [on[0], on[on.length - 1] + 1] : null;
}
function addSeam(p, axis, k, hot) {
  const [a, b] = seamSpan(p, axis, k), s = p.group.scale.x, n = (b - a) * 3;
  for (let i = 0; i < (hot ? 1 : n); i++) {
    const len = hot ? b - a + .3 : .18, mid = hot ? (a + b) / 2 : a + (i + .5) / 3;
    const m = new THREE.Mesh(boxGeo, hot ? seamHot : seamMat);
    m.scale.set(axis === 'x' ? (hot ? .09 : .05) : len, .02, axis === 'x' ? len : (hot ? .09 : .05)).multiplyScalar(s);
    m.position.set(p.group.position.x + ((axis === 'x' ? k : mid) - p.w / 2) * s, (THICK + (hot ? .05 : .03)) * s, p.group.position.z + ((axis === 'x' ? mid : k) - p.h / 2) * s);
    seams.add(m);
  }
}
const boxGeo = new THREE.BoxGeometry(1, 1, 1);
function drawSeams(hot) {
  seams.clear();
  if (snipping) for (const p of cuttable()) { for (let k = 1; k < p.w; k++) addSeam(p, 'x', k); for (let k = 1; k < p.h; k++) addSeam(p, 'y', k); }
  if (hot) addSeam(hot.p, hot.axis, hot.k, true);
}
function setSnip(on) {
  snipping = on; swipe = null; hideHint(); $('scissors').setAttribute('aria-pressed', on); canvas.classList.toggle('snip', on); drawSeams();
  if (on) tip('Passe o dedo sobre uma linha para cortar'); else if (!full()) tip('');
}
// The seam that a swipe crosses, judged in the block's own squares.
function seamFor(a, b) {
  let best = null;
  for (const p of cuttable()) {
    const s = p.group.scale.x, g = p.group.position, l = v => [(v.x - g.x) / s + p.w / 2, (v.z - g.z) / s + p.h / 2], A = l(a), B = l(b);
    const axis = Math.abs(B[0] - A[0]) > Math.abs(B[1] - A[1]) ? 'y' : 'x', i = axis === 'y' ? 0 : 1, mid = (A[1 - i] + B[1 - i]) / 2, size = axis === 'y' ? p.h : p.w;
    if (mid < -.2 || mid > size + .2 || size < 2) continue;
    const k = Math.max(1, Math.min(size - 1, Math.round(mid))), [f, t] = seamSpan(p, axis, k);
    const share = (Math.min(t, Math.max(A[i], B[i])) - Math.max(f, Math.min(A[i], B[i]))) / (t - f);
    if (share > .7 && (!best || share > best.share)) best = { p, axis, k, share };
  }
  return best;
}
function split(p, axis, k) {
  const i = axis === 'x' ? 0 : 1, parts = [];
  [p.cells.filter(c => c[i] < k), p.cells.filter(c => c[i] >= k)].forEach((half, side) => {
    // A cut through a hollow shape can leave more than one bit on a side.
    const rest = new Set(half.map(String));
    while (rest.size) {
      const cells = [], todo = [rest.values().next().value];
      while (todo.length) { const c = todo.pop(); if (!rest.delete(c)) continue; const [x, y] = c.split(',').map(Number); cells.push([x, y]); for (const [dx, dy] of DIRS) if (rest.has([x + dx, y + dy] + '')) todo.push([x + dx, y + dy] + ''); }
      const f = fit(cells), d = axis === 'x' ? [side ? -1 : 1, 0] : [0, side ? -1 : 1];
      const cuts = f.cells.filter((c, j) => cells[j][i] === (side ? k : k - 1) && p.cells.some(o => o[0] === cells[j][0] + d[0] && o[1] === cells[j][1] + d[1])).map(c => [...c, ...d]);
      const q = makePiece({ color: p.color, cells: f.cells, cuts, cut: true, sol: p.plan?.axis === axis && p.plan.k === k && cells.length === half.length ? p.plan.sols[side] : null });
      const s = p.group.scale.x;
      q.group.scale.setScalar(s);
      q.group.position.copy(p.group.position).add(new THREE.Vector3((f.at[0] + q.w / 2 - p.w / 2) * s, 0, (f.at[1] + q.h / 2 - p.h / 2) * s));
      q.away = d.map(v => -v); parts.push(q);
    }
  });
  return parts;
}
function cut({ p, axis, k }) {
  const [a, b] = seamSpan(p, axis, k), s = p.group.scale.x, mid = (a + b) / 2, len = (b - a) * s;
  setSnip(false); tip(''); busy = true; p.hurt = 0; p.doomed = true;
  const at = new THREE.Vector3(p.group.position.x + ((axis === 'x' ? k : mid) - p.w / 2) * s, 0, p.group.position.z + ((axis === 'x' ? mid : k) - p.h / 2) * s);
  // The scissors come from below for a vertical seam, from the left for a horizontal one.
  const dir = axis === 'x' ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(1, 0, 0), size = .8;
  shears.rotation.y = axis === 'x' ? Math.PI / 2 : 0; shears.scale.setScalar(size); shears.visible = true;
  // Frame the block and the whole of the scissors, handles included.
  const reach = len / 2 + 2, half = (reach + len / 2) / 2 + .35;
  zoomAt.copy(at).addScaledVector(dir, (len / 2 - reach) / 2);
  zoomD = Math.min(camera.userData.d, Math.max(13, half / Math.tan(camera.fov * Math.PI / 360) / (axis === 'x' ? .8 : Math.min(1, camera.aspect))));
  const far = at.clone().addScaledVector(dir, -len / 2 - 1.6).setY(2.2), near = at.clone().addScaledVector(dir, -len / 2 - .45).setY(.62), end = at.clone().addScaledVector(dir, len / 2 - 1.1).setY(.62);
  tween(.7, t => { zoom = ease(t); shears.position.lerpVectors(far, near, ease(t)); openShears(.42 + Math.sin(t * 12) * .1); }, () => {
    sfx.snip();
    tween(.4, t => { shears.position.lerpVectors(near, end, t); openShears(.42 * (1 - t)); }, () => {
      sfx.scream(); shake = calm ? 0 : .2; navigator.vibrate?.(40);
      const parts = split(p, axis, k);
      pieces.splice(pieces.indexOf(p), 1, ...parts); dropGroup(p.group);
      cutsLeft--; history = [];
      for (let i = a; i < b; i++) splat(p.group.position.x + ((axis === 'x' ? k : i + .5) - p.w / 2) * s, p.group.position.z + ((axis === 'x' ? i + .5 : k) - p.h / 2) * s, COLORS[p.color], 9, [0, .2]);
      for (const q of parts) { q.hurt = time + 1.5; const to = q.group.position.clone(); to.x += q.away[0] * .28; to.z += q.away[1] * .28; glide(q, to, s, .25); }
      save();
      tween(.6, () => {}, () => tween(.35, t => shears.position.lerpVectors(end, far, t), () => shears.visible = false, true), true);
      tween(1.1, () => {}, () => {
        layout(false);
        tween(.45, t => zoom = 1 - ease(t), () => { zoom = 0; busy = false; });
      }, true);
    }, true);
  }, true);
}

// ---------- Hint ----------
function hideHint() { if (hintUntil) { hintUntil = 0; ghost.clear(); drawSeams(); } }
function showGhost(p, at) { ghost.clear(); for (const [x, y] of abs(p, at)) { const m = new THREE.Mesh(ghostGeo, ghostMat); m.rotation.x = -Math.PI / 2; m.position.set(x + .5 - W / 2, BASE + .02, y + .5 - H / 2); ghost.add(m); } }
function hint() {
  if (won || busy || drag || full()) return;
  wake(); setSnip(false);
  const stray = pieces.find(p => p.at && String(p.at) !== String(p.sol));
  const next = loose().find(p => p.sol), uncut = loose().find(p => p.plan);
  if (stray) { squash(stray, .6); tip('Este bloco está no lugar errado', 3); }
  else if (next) { squash(next, .6); showGhost(next, next.sol); hintUntil = time + 3; tip('Este bloco vai aqui', 3); }
  else if (uncut && cutsLeft) { squash(uncut, .4); drawSeams({ p: uncut, ...uncut.plan }); hintUntil = time + 3; tip('Corte este bloco aqui', 3); }
  else tip('O corte deu errado. Recomece o nível', 4);
}

let shake = 0, tipUntil = 0;
function tip(text, secs) { tipUntil = secs ? time + secs : 0; $('tip').classList.toggle('off', !text); if (text) $('tip').textContent = text; }

function start(n, saved) {
  run++; level = n; won = busy = false; drag = null; history = []; tweens = []; shake = zoom = 0;
  clearBlobs(); for (const s of sparks) scene.remove(s.s); sparks = []; ghost.clear(); hintUntil = 0; shears.visible = false; bin.rotation.z = 0;
  for (const p of pieces) dropGroup(p.group);
  $('card').hidden = $('menu').hidden = true; $('lvl').textContent = n;
  const L = makeLevel(n); W = L.W; H = L.H;
  pieces = (saved?.pieces || L.pieces).map(makePiece);
  cutsLeft = saved?.pieces ? saved.cutsLeft : L.cuts;
  setSnip(false); buildTray(); save(); layout();
  for (const p of pieces) if (p.at) { p.group.position.copy(trayPos(p, p.at)); p.group.scale.setScalar(1); }
  if (n === 1) tip('Arraste os blocos para o tabuleiro'); else if (n === 2) tip('Novidade: toque na tesoura para cortar um bloco');
  check();
}

// ---------- Input ----------
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), ghostGeo = new THREE.PlaneGeometry(.94, .94);
function pointAt(e, y) {
  const b = canvas.getBoundingClientRect();
  ray.setFromCamera(new THREE.Vector2((e.clientX - b.left) / b.width * 2 - 1, 1 - (e.clientY - b.top) / b.height * 2), camera);
  plane.constant = -y; return ray.ray.intersectPlane(plane, new THREE.Vector3()) || new THREE.Vector3();
}
canvas.addEventListener('pointerdown', e => {
  if (won || busy || drag || swipe || e.button) return;
  wake(); hideHint();
  try { canvas.setPointerCapture(e.pointerId); } catch {}
  if (snipping) { swipe = { id: e.pointerId, a: pointAt(e, TOP * HOME_SCALE), hit: null }; return; }
  const q = pointAt(e, .4), free = pieces.filter(p => !p.binned && !(full() && p.at));
  let p = ray.intersectObjects(free.map(p => p.group), true)[0]?.object.userData.piece;
  // Near misses on a small screen still count.
  if (!p) { let d = .75; for (const o of free) for (const [x, y] of o.cells) { const s = o.group.scale.x, g = o.group.position, k = Math.hypot(g.x + (x + .5 - o.w / 2) * s - q.x, g.z + (y + .5 - o.h / 2) * s - q.z); if (k < d) { d = k; p = o; } } }
  if (!p) return;
  canvas.classList.add('drag');
  const g = p.group;
  drag = { id: e.pointerId, piece: p, before: pieces.map(o => o.at), was: p.at, clearing: full(), x: e.clientX, y: e.clientY, moved: false, off: g.position.clone().sub(q).setY(0), lift: e.pointerType === 'touch' ? -.9 : 0, pos: g.position.clone() };
  if (p.move) { tweens = tweens.filter(t => t !== p.move); p.move = null; }
  drag.off.divideScalar(g.scale.x); p.at = null; sfx.lift();
  move(e);
});
function move(e) {
  if (swipe?.id === e.pointerId) { swipe.hit = seamFor(swipe.a, pointAt(e, TOP * HOME_SCALE)); drawSeams(swipe.hit); return; }
  if (!drag || e.pointerId !== drag.id) return;
  if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 7) drag.moved = true;
  drag.pos.copy(pointAt(e, LIFT)).add(drag.off); drag.pos.y = drag.clearing ? 2 : LIFT;
  if (drag.moved) drag.pos.z += drag.lift;
  ghost.clear();
  const at = drag.moved && !drag.clearing && landing(drag.piece, drag.pos);
  if (at) showGhost(drag.piece, at);
}
canvas.addEventListener('pointermove', move);
function release(e, cancelled) {
  if (swipe?.id === e.pointerId) { const { hit } = swipe; swipe = null; if (hit && !cancelled) cut(hit); else drawSeams(); return; }
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag, p = d.piece; drag = null; ghost.clear(); canvas.classList.remove('drag');
  const q = pointAt(e, 1), onBin = !cancelled && d.moved && Math.min(Math.hypot(q.x - bin.position.x, q.z - bin.position.z), Math.hypot(d.pos.x - bin.position.x, d.pos.z - bin.position.z)) < 1.7;
  if (onBin && d.clearing) return throwAway(p);
  const at = cancelled || !d.moved ? d.was : d.clearing ? null : landing(p, d.pos);
  p.at = at;
  if (at) glide(p, trayPos(p, at), 1, .13, () => { sfx.snap(); squash(p); });
  else { sfx.back(); glide(p, p.home, HOME_SCALE); }
  if (at && p.cuts.length && !d.was) { const c = trayPos(p, at); splat(c.x, H / 2 + .2, COLORS[p.color], 5, [0, .3]); }
  if (String(at) !== String(d.was)) { history.push(d.before); if (level < 3) tip(''); }
  if (onBin) tip('Encha o tabuleiro primeiro', 2.5);
  save(); check();
}
canvas.addEventListener('pointerup', e => release(e));
canvas.addEventListener('pointercancel', e => release(e, true));

// Undo takes back placements only: a cut or a binned block is for good.
function undo() {
  if (busy || drag || $('undo').disabled) return;
  wake(); sfx.back(); hideHint(); tip('');
  const before = history.pop();
  pieces.forEach((p, i) => { p.at = before[i]; glide(p, p.at ? trayPos(p, p.at) : p.home, p.at ? 1 : HOME_SCALE); });
  save();
}
function menu(kind) {
  if (busy || drag || won) return;
  setSnip(false); $('menu').hidden = false; $('menu').dataset.kind = kind;
  $('menuTitle').textContent = kind === 'pause' ? 'Pausado' : 'Recomeçar?'; $('goto').value = level;
  $(kind === 'pause' ? 'resume' : 'over').focus({ preventScroll: true });
}
const closeMenu = () => { $('menu').hidden = true; check(); };
$('undo').onclick = undo;
$('restart').onclick = () => menu('restart');
$('pause').onclick = () => menu('pause');
$('resume').onclick = closeMenu;
$('over').onclick = () => start(level);
$('jump').onsubmit = e => { e.preventDefault(); const n = Math.floor(+$('goto').value); if (n >= 1 && n <= 999999) start(n); };
$('hint').onclick = hint;
$('scissors').onclick = () => { if (busy || drag) return; wake(); sfx.lift(); if (level < 2) tip('A tesoura libera no nível 2', 3); else setSnip(!snipping); };
$('next').onclick = () => { wake(); sfx.lift(); start(level + 1); };
const showSound = () => { $('sound').textContent = loud ? 'Som ligado' : 'Som desligado'; };
$('sound').onclick = () => { loud = !loud; store.set('sound', loud); wake(); sfx.lift(); showSound(); };
showSound();
addEventListener('keydown', e => { if (e.target.tagName === 'INPUT' && e.key !== 'Escape') return; if (e.key === 'Escape') { if (!$('menu').hidden) closeMenu(); else setSnip(false); } else if ((e.key === 'z' || e.key === 'Z') && $('menu').hidden) undo(); });
addEventListener('resize', () => layout());

// ---------- Loop ----------
let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000 || 0); last = now; time += dt;
  const batch = tweens; tweens = [];
  const alive = [], mine = run;
  for (const t of batch) { t.t += dt; const k = Math.min(1, t.t / t.dur); t.step(k); if (k < 1) alive.push(t); }
  tweens = alive;
  // A finished tween may start others, or a new level: then the rest are stale.
  for (const t of batch) if (t.t >= t.dur && mine === run) t.done?.();
  const follow = 1 - Math.exp(-dt * 22), slow = 1 - Math.exp(-dt * 7);
  if (drag) { const g = drag.piece.group; g.position.lerp(drag.pos, follow); g.scale.setScalar(g.scale.x + (1 - g.scale.x) * follow); }
  for (const p of pieces) { setMood(p, moodOf(p)); p.body.rotation.z = (p.mood === 'scared' || p.mood === 'hurt') && !calm ? Math.sin(time * 38 + p.phase) * .008 : 0; }
  if (tipUntil && time > tipUntil) tip('');
  if (hintUntil) { ghostMat.opacity = .45 + Math.sin(time * 8) * .25; if (time > hintUntil) hideHint(); } else ghostMat.opacity = .5;
  // The lid lifts once the tray is full, and shuts when the level is done.
  lidOpen += ((full() && !won ? 1 : 0) - lidOpen) * slow;
  lid.position.set(lidOpen * .95, 1.58 + lidOpen * .5, -lidOpen * .5); lid.rotation.z = -lidOpen * .9;
  bin.position.lerp(binHome, slow);
  flies.visible = won && pieces.some(p => p.binned);
  flies.children.forEach((f, i) => f.position.set(Math.cos(time * (2 + i * .3) + i * 2) * (.5 + i * .12), 2.1 + Math.sin(time * 5 + i) * .25, Math.sin(time * (2.4 + i * .2) + i) * (.5 + i * .1)));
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
  camNow.lerp(camBase, slow);
  // The close-up keeps the same angle, only nearer.
  camera.position.copy(camNow).lerp(zoomAt.clone().addScaledVector(LOOK, zoomD), zoom * (calm ? 0 : 1));
  if (shake) { camera.position.x += rand(-shake, shake) * .5; camera.position.y += rand(-shake, shake) * .5; }
  renderer.render(scene, camera);
}

const saved = store.get('run');
start(saved?.level >= 1 ? saved.level : 1, saved);
requestAnimationFrame(frame);
// For automated tests.
window.blockPuzzle = { toScreen, start, state: () => ({ level, W, H, won, busy, full: full(), cutsLeft, history: history.length, bin: binHome.toArray(), pieces: pieces.map(p => ({ color: p.color, cells: p.cells, sol: p.sol, plan: p.plan, at: p.at, cut: p.cut, binned: p.binned, w: p.w, h: p.h, home: p.home.toArray() })) }) };
}
