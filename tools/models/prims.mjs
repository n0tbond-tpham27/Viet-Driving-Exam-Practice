// Tiny procedural geometry + original (CC0) humans, riders and street props. Produces lib.mjs "parts".
import { mat, srgb, computeNormals } from './lib.mjs';

export const VC = mat('vc', 0xffffff, { rough: 0.8 });           // vertex coloured
const V = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = a => Math.hypot(...a);
const unit = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

function part(pos, idx, colour, m = VC, group = 'body') {
  const P = Float32Array.from(pos.flat()), n = pos.length, c = colour != null ? srgb(colour) : null;
  const p = { group, mat: m, pos: P, nor: null, uv: null, col: c ? Float32Array.from({ length: n * 3 }, (_, i) => c[i % 3]) : null, idx: Uint32Array.from(idx) };
  computeNormals(p); return p;
}

/** lofted rings: [{c, rx, rz, u?, v?}] – elliptic cross-sections, capped */
export function loft(rings, seg, colour, m, group) {
  const pos = [], idx = [];
  rings.forEach((r, k) => {
    const next = rings[Math.min(k + 1, rings.length - 1)].c, prev = rings[Math.max(k - 1, 0)].c, d = unit(sub(next, prev));
    const u = unit(sub([1, 0, 0], [d[0] * d[0], d[0] * d[1], d[0] * d[2]])), v = cross(d, u);
    for (let s = 0; s < seg; s++) { const a = s / seg * Math.PI * 2; pos.push(V(V(r.c, u, Math.cos(a) * r.rx), v, Math.sin(a) * (r.rz ?? r.rx))); }
  });
  const n = rings.length;
  for (let k = 0; k < n - 1; k++) for (let s = 0; s < seg; s++) {
    const a = k * seg + s, b = k * seg + (s + 1) % seg; idx.push(a, b, b + seg, a, b + seg, a + seg);
  }
  for (const [k, flip] of [[0, true], [n - 1, false]]) {
    const c = pos.length; pos.push(rings[k].c);
    for (let s = 0; s < seg; s++) { const a = k * seg + s, b = k * seg + (s + 1) % seg; idx.push(c, flip ? b : a, flip ? a : b); }
  }
  return part(pos, idx, colour, m, group);
}
/** tapered limb a->b with slightly rounded ends */
export function limb(a, b, r1, r2, seg, colour, m, group) {
  const d = unit(sub(b, a));
  return loft([{ c: V(a, d, -r1 * 0.6), rx: r1 * 0.55 }, { c: a, rx: r1 }, { c: b, rx: r2 }, { c: V(b, d, r2 * 0.6), rx: r2 * 0.55 }], seg, colour, m, group);
}
export function ball(c, rx, ry, rz, seg, rings, colour, m, group, from = -1, to = 1) {
  const list = [];
  for (let i = 0; i <= rings; i++) { const t = from + (to - from) * i / rings, a = t * Math.PI / 2 * 0.97, k = Math.cos(a);
    list.push({ c: [c[0], c[1] + Math.sin(a) * ry, c[2]], rx: rx * k, rz: rz * k }); }
  return loft(list, seg, colour, m, group);
}
export function box(c, s, colour, m, group, ry = 0) {
  const cs = Math.cos(ry), sn = Math.sin(ry), pos = [], idx = [];
  const faces = [[[1, 0, 0], [0, 0, -1], [0, 1, 0]], [[-1, 0, 0], [0, 0, 1], [0, 1, 0]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 0, 1], [1, 0, 0], [0, 1, 0]], [[0, 0, -1], [-1, 0, 0], [0, 1, 0]]];
  for (const [n, u, v] of faces) { const o = pos.length;
    for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [0, 1, 2].map(k => (n[k] + u[k] * i + v[k] * j) * s[k] / 2); pos.push([c[0] + p[0] * cs + p[2] * sn, c[1] + p[1], c[2] - p[0] * sn + p[2] * cs]); }
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3); }
  return part(pos, idx, colour, m, group);
}
export function cyl(a, b, r1, r2, seg, colour, m, group) {
  return loft([{ c: a, rx: r1 }, { c: b, rx: r2 }], seg, colour, m, group);
}

function ik(root, target, l1, l2, pole) {
  let t = sub(target, root), d = Math.min(len(t), l1 + l2 - 0.005); const dir = unit(t);
  const end = V(root, dir, d), a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const perp = unit(sub(pole, [dir[0] * dot(pole, dir), dir[1] * dot(pole, dir), dir[2] * dot(pole, dir)]));
  return [V(V(root, dir, a), perp, h), end];
}

export const PEOPLE = [
  { jacket: 0x2f5d8c, pants: 0x262a33, skin: 0xc99270, shoe: 0x1d1a18, helmet: 0xc0322b, mask: 0x3a3f46, hair: 0x14100e },
  { jacket: 0xd98a9a, pants: 0x3a4a66, skin: 0xd6a282, shoe: 0x6b4c3a, helmet: 0xf0ead8, mask: 0x9fb8c9, hair: 0x1b120d },
  { jacket: 0x55604a, pants: 0x6b5f4c, skin: 0xb98262, shoe: 0x20242a, helmet: 0x23262b, mask: 0x222222, hair: 0x0d0b0a },
  { jacket: 0xe8e6df, pants: 0x1f2a44, skin: 0xc7906c, shoe: 0x17171a, helmet: 0x2e6fb5, mask: 0x2e3540, hair: 0x100c0a },
  { jacket: 0x8a2f35, pants: 0x2b2b2e, skin: 0xbf8766, shoe: 0xd8d4cc, helmet: 0xf2c230, mask: 0xb9b2a8, hair: 0x2a1a10 },
];

/** head + neck; shoulder = neck base */
function head(out, sh, c, o) {
  const seg = o.seg, H = [sh[0], sh[1] + 0.19, sh[2] - 0.015];
  out.push(limb(V(sh, [0, -0.01, 0]), V(H, [0, -0.05, 0]), 0.048, 0.045, Math.max(4, seg - 2), c.skin));
  out.push(ball(H, 0.082, 0.11, 0.092, seg, o.rings, c.skin));
  if (o.helmet) { // open-face helmet, the common Vietnamese shape
    out.push(ball(V(H, [0, 0.03, 0.012]), 0.128, 0.118, 0.138, seg + 2, o.rings, c.helmet, VC, 'body', 0, 1));
    out.push(ball(V(H, [0, 0.02, 0.04]), 0.116, 0.1, 0.11, seg, 2, c.helmet, VC, 'body', -0.8, 0.2));
    if (o.seg > 5) out.push(box(V(H, [0, 0.048, -0.125]), [0.15, 0.022, 0.06], c.helmet));
  } else {
    out.push(ball(V(H, [0, 0.035, 0.014]), 0.095, 0.095, 0.103, seg, o.rings, c.hair, VC, 'body', -0.1, 1));
    if (o.long) out.push(ball(V(H, [0, -0.06, 0.06]), 0.09, 0.15, 0.06, seg, 3, c.hair));
  }
  if (o.mask) out.push(ball(V(H, [0, -0.04, -0.045]), 0.072, 0.055, 0.058, seg, 3, c.mask));
  if (o.hat) out.push(loft([{ c: V(H, [0, 0.05, 0]), rx: 0.25 }, { c: V(H, [0, 0.21, 0]), rx: 0.008 }], seg + 6, 0xd9c48a));
}

/** seated rider. s = {seat:[y,z], grip:[y,z,halfWidth], peg:[y,z,halfWidth]} */
export function rider(s, c, { lod = false, passenger = false, jacketPaint = false, mask = true } = {}) {
  const out = [], seg = lod ? 4 : 7, o = { seg, rings: lod ? 2 : 4, helmet: true, mask: mask && !lod };
  const paint = jacketPaint ? mat('paint', c.jacket, { rough: 0.85 }) : VC, J = jacketPaint ? null : c.jacket;
  const person = (seatY, seatZ, hands, feet, lean, armPole) => {
    const hip = [0, seatY + 0.085, seatZ], dir = [0, Math.cos(lean), -Math.sin(lean)];
    const waist = V(hip, dir, 0.16), chest = V(hip, dir, 0.36), sh = V(hip, dir, 0.5);
    out.push(loft([{ c: V(hip, [0, -0.07, 0]), rx: 0.12, rz: 0.09 }, { c: hip, rx: 0.155, rz: 0.115 }, { c: waist, rx: 0.13, rz: 0.095 }], seg + 1, c.pants));
    out.push(loft([{ c: waist, rx: 0.135, rz: 0.1 }, { c: chest, rx: 0.175, rz: 0.115 }, { c: sh, rx: 0.185, rz: 0.09 }, { c: V(sh, dir, 0.05), rx: 0.08, rz: 0.06 }], seg + 1, J, paint));
    head(out, V(sh, dir, 0.03), c, o);
    for (const side of [-1, 1]) {
      const root = V(sh, [side * 0.185, -0.035, 0]);
      const [elbow, hand] = ik(root, [side * hands[2], hands[0], hands[1]], 0.28, 0.27, [side * armPole, -1, 0.3]);
      out.push(limb(root, elbow, 0.055, 0.042, seg - 1, J, paint), limb(elbow, hand, 0.042, 0.03, seg - 1, J, paint));
      out.push(ball(hand, 0.038, 0.036, 0.05, seg - 1, 2, c.skin));
      const h = [side * 0.085, hip[1] - 0.02, hip[2]];
      const [knee, ankle] = ik(h, [side * feet[2], feet[0] + 0.07, feet[1]], 0.41, 0.4, [side * 0.12, 0.35, -1]);
      out.push(limb(h, knee, 0.082, 0.056, seg, c.pants), limb(knee, ankle, 0.055, 0.04, seg - 1, c.pants));
      out.push(box(V(ankle, [0, -0.04, -0.05]), [0.095, 0.07, 0.23], c.shoe));
    }
  };
  const [sy, sz] = s.seat;
  person(sy, sz, s.grip, s.peg, 0.24, 0.45);
  if (passenger) person(sy + 0.03, sz + 0.31, [sy + 0.2, sz + 0.07, 0.14], [s.peg[0] + 0.04, sz + 0.28, 0.21], 0.1, 0.8);
  return out;
}

export function deliveryBox(seat, colour, lod) {
  const [y, z] = seat, c = [0, y + 0.3, z + 0.43];
  const out = [box(c, [0.44, 0.42, 0.4], colour), box(V(c, [0, 0.23, 0]), [0.46, 0.05, 0.42], 0x1c1e20)];
  if (!lod) out.push(box(V(c, [0, 0.07, 0]), [0.448, 0.04, 0.408], 0xe8e8e0), box(V(c, [0, -0.235, -0.02]), [0.3, 0.05, 0.34], 0x222426));
  return out;
}

/** standing person as separate limb groups for a walk clip. Returns {parts, pivots, parent} */
export function walker(c, opt = {}) {
  const out = [], seg = 7, k = opt.scale ?? 1, hipY = 0.9, shY = 1.42;
  const o = { seg, rings: 4, helmet: !!opt.helmet, mask: opt.mask, long: opt.long, hat: opt.hat };
  const top = opt.top ?? c.jacket;
  out.push(loft([{ c: [0, 0.82, 0], rx: 0.12, rz: 0.085 }, { c: [0, hipY, 0], rx: 0.15, rz: 0.11 }, { c: [0, 1.04, 0], rx: 0.12, rz: 0.09 }], 8, c.pants, VC, 'hips'));
  out.push(loft([{ c: [0, 1.03, 0], rx: 0.125, rz: 0.095 }, { c: [0, 1.28, 0], rx: 0.165, rz: 0.11 }, { c: [0, shY, 0], rx: 0.18, rz: 0.085 }, { c: [0, 1.47, 0], rx: 0.07, rz: 0.055 }], 8, top, VC, 'hips'));
  const h = []; head(h, [0, 1.44, 0], c, o); out.push(...h.map(p => ({ ...p, group: 'hips' })));
  if (opt.skirt) out.push(loft([{ c: [0, 0.55, 0], rx: 0.19, rz: 0.14 }, { c: [0, 1.0, 0], rx: 0.14, rz: 0.1 }], 10, opt.skirt, VC, 'hips'));
  if (opt.bag) out.push(box([0, 1.22, 0.16], [0.27, 0.34, 0.14], opt.bag, VC, 'hips'));
  const pivots = { hips: [0, hipY, 0] }, parent = {};
  for (const [s, side] of [['L', -1], ['R', 1]]) {
    const hx = side * 0.09, ax = side * 0.21;
    pivots['thigh' + s] = [hx, hipY - 0.02, 0]; pivots['shin' + s] = [hx, 0.48, 0]; pivots['arm' + s] = [ax, shY - 0.04, 0];
    parent['shin' + s] = 'thigh' + s; parent['thigh' + s] = 'hips'; parent['arm' + s] = 'hips';
    out.push(limb([hx, hipY - 0.02, 0], [hx, 0.48, 0], 0.08, 0.053, seg, c.pants, VC, 'thigh' + s));
    out.push(limb([hx, 0.48, 0], [hx, 0.09, 0], 0.052, 0.038, seg, c.pants, VC, 'shin' + s));
    out.push(box([hx, 0.04, -0.045], [0.095, 0.08, 0.24], c.shoe, VC, 'shin' + s));
    out.push(limb([ax, shY - 0.04, 0], [ax + side * 0.035, 1.1, 0.01], 0.052, 0.038, seg - 1, top, VC, 'arm' + s));
    out.push(limb([ax + side * 0.035, 1.1, 0.01], [ax + side * 0.05, 0.84, -0.03], 0.036, 0.027, seg - 1, c.skin, VC, 'arm' + s));
    out.push(ball([ax + side * 0.052, 0.8, -0.035], 0.028, 0.05, 0.036, 6, 2, c.skin, VC, 'arm' + s));
  }
  if (k !== 1) { for (const p of out) p.pos = p.pos.map(v => v * k); for (const n in pivots) pivots[n] = pivots[n].map(v => v * k); }
  return { parts: out, pivots, parent };
}

/** node tree + looping "walk" clip (1.05 s, ~1.3 m/s) for walker() */
export function walkTree(pivots, parent) {
  return (doc, scene, meshes, buf) => {
    const nodes = {}, anim = doc.createAnimation('walk'), N = 9, T = 1.05;
    const times = doc.createAccessor().setType('SCALAR').setArray(Float32Array.from({ length: N }, (_, i) => i / (N - 1) * T)).setBuffer(buf);
    const q = a => [Math.sin(a / 2), 0, 0, Math.cos(a / 2)];
    for (const name in pivots) {
      const p = parent[name], t = p ? pivots[name].map((v, i) => v - pivots[p][i]) : pivots[name];
      nodes[name] = doc.createNode(name).setTranslation(t).setMesh(meshes.get(name));
    }
    for (const name in pivots) (parent[name] ? nodes[parent[name]] : scene).addChild(nodes[name]);
    const pose = (name, ph) => { const side = name.endsWith('L') ? 0 : Math.PI, a = ph + side;
      if (name.startsWith('thigh')) return 0.42 * Math.sin(a);
      if (name.startsWith('shin')) return -0.55 * Math.max(0, Math.cos(a)) - 0.05;
      return -0.3 * Math.sin(a); };
    for (const name in pivots) { if (name === 'hips') continue;
      const vals = new Float32Array(N * 4); for (let i = 0; i < N; i++) vals.set(q(pose(name, i / (N - 1) * Math.PI * 2)), i * 4);
      const s = doc.createAnimationSampler().setInput(times).setOutput(doc.createAccessor().setType('VEC4').setArray(vals).setBuffer(buf));
      anim.addSampler(s).addChannel(doc.createAnimationChannel().setTargetNode(nodes[name]).setTargetPath('rotation').setSampler(s));
      nodes[name].setRotation(q(pose(name, 0.9)));
    }
  };
}

/* ---------- street props ---------- */
export function stool(colour) {
  const m = mat('plastic', colour, { rough: 0.45 }), out = [loft([{ c: [0, 0.255, 0], rx: 0.145 }, { c: [0, 0.285, 0], rx: 0.155 }, { c: [0, 0.29, 0], rx: 0.14 }], 16, null, m)];
  for (const x of [-1, 1]) for (const z of [-1, 1]) out.push(limb([x * 0.14, 0.012, z * 0.14], [x * 0.085, 0.26, z * 0.085], 0.02, 0.034, 6, null, m));
  for (const [x, z, w, d] of [[0, -0.115, 0.22, 0.022], [0, 0.115, 0.22, 0.022], [-0.115, 0, 0.022, 0.22], [0.115, 0, 0.022, 0.22]]) out.push(box([x, 0.11, z], [w, 0.022, d], null, m));
  return out;
}
export function barrier() { // red/white Vietnamese road divider block
  const out = [], profile = [[0, 0.3], [0.16, 0.29], [0.34, 0.13], [0.8, 0.09]];
  for (let i = 0; i < 5; i++) { const x = -0.8 + i * 0.4, pos = [], idx = [];
    const ring = [...profile.map(([y, w]) => [y, -w]), ...profile.slice().reverse().map(([y, w]) => [y, w])];
    for (const e of [x, x + 0.4]) for (const [y, z] of ring) pos.push([e, y, z]);
    const n = ring.length;
    for (let k = 0; k < n; k++) { const a = k, b = (k + 1) % n; const o = pos.length; pos.push(pos[a], pos[b], pos[b + n], pos[a + n]); idx.push(o, o + 2, o + 1, o, o + 3, o + 2); }
    for (const [off, flip] of [[0, false], [n, true]]) for (let k = 1; k < n - 1; k++) { const o = pos.length; pos.push(pos[off], pos[off + k], pos[off + k + 1]); idx.push(o, o + (flip ? 2 : 1), o + (flip ? 1 : 2)); }
    out.push(part(pos, idx, i % 2 ? 0xe8e6e0 : 0xc4342c)); }
  return out;
}
export function busStop() {
  const steel = mat('metal', 0x2f6f8f, { rough: 0.45, metal: 0.6 }), roof = mat('roof', 0x1f8f5f, { rough: 0.5 }), glass = mat('glass', 0xbfd8e0, { rough: 0.08, a: 0.28, double: true });
  const out = [box([0, 2.55, 0], [3.6, 0.1, 1.55], null, roof), box([0, 2.64, 0.1], [3.4, 0.08, 1.1], null, roof)];
  for (const x of [-1.65, 1.65]) for (const z of [-0.55, 0.6]) out.push(cyl([x, 0, z], [x, 2.52, z], 0.04, 0.04, 8, null, steel));
  out.push(box([0, 1.35, 0.62], [3.2, 1.7, 0.02], null, glass), box([0, 2.22, 0.62], [3.3, 0.08, 0.05], null, steel), box([0, 0.48, 0.62], [3.3, 0.08, 0.05], null, steel));
  for (let i = 0; i < 3; i++) out.push(box([0, 0.46, 0.22 + i * 0.13], [2.6, 0.035, 0.1], 0x9a6b3f));
  for (const x of [-1.15, 0, 1.15]) out.push(box([x, 0.23, 0.35], [0.06, 0.44, 0.36], null, steel));
  out.push(cyl([2.05, 0, -0.55], [2.05, 2.7, -0.55], 0.035, 0.035, 8, null, steel), box([2.05, 2.62, -0.55], [0.5, 0.5, 0.04], 0x1d5fa8), box([2.05, 2.62, -0.575], [0.32, 0.22, 0.01], 0xf4f4f0));
  return out;
}

/** broadleaf street tree: trunk + alpha-cut leaf cards (leafMat carries the texture) */
export function broadleaf(leafMat, { seed = 1, h = 8, spread = 2.8, cards = 260, trunk = 3.2, lod = false } = {}) {
  let s = seed * 9301; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const bark = 0x5b4a3a, seg = lod ? 4 : 7, out = [cyl([0, 0, 0], [0.05, trunk, 0], 0.2, 0.13, seg, bark)];
  const clumps = [];
  for (let i = 0; i < 7; i++) { const a = i * 2.4 + r(), rad = i ? spread * (0.35 + 0.45 * r()) : 0;
    const c = [Math.cos(a) * rad, i ? trunk + (h - trunk) * (0.25 + 0.55 * r()) : h - 1.1, Math.sin(a) * rad]; clumps.push(c);
    if (!lod || i % 2) out.push(cyl([0.05, trunk * 0.95, 0], c, 0.09, 0.02, lod ? 3 : 5, bark)); }
  const n = lod ? Math.round(cards / 6) : cards, size = (lod ? 1.7 : 0.8);
  const pos = [], idx = [], uv = [], nor = [];
  for (let i = 0; i < n; i++) {
    const c = clumps[i % clumps.length]; let d; do d = [r() * 2 - 1, r() * 2 - 1, r() * 2 - 1]; while (len(d) > 1);
    const p = [c[0] + d[0] * spread * 0.55, c[1] + d[1] * 1.15, c[2] + d[2] * spread * 0.55];
    const a = r() * Math.PI * 2, tilt = r() * 1.1 - 0.55, u = [Math.cos(a), 0, Math.sin(a)], v = unit([-Math.sin(a) * Math.sin(tilt), Math.cos(tilt), Math.cos(a) * Math.sin(tilt)]);
    const k = size * (0.75 + 0.5 * r()) / 2, o = pos.length;
    for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(V(V(p, u, x * k), v, y * k)); uv.push((x + 1) / 2, (1 - y) / 2);
      nor.push(unit([p[0], (p[1] - (trunk + h) / 2 + 1.2) * 1.3, p[2]])); }   // soft "spherical" normals
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  }
  out.push({ group: 'body', mat: leafMat, pos: Float32Array.from(pos.flat()), nor: Float32Array.from(nor.flat()), uv: Float32Array.from(uv), col: null, idx: Uint32Array.from(idx) });
  return out;
}
