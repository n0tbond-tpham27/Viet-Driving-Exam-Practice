// Original (CC0) clothed humans: riders and walkers. Material names tell the traffic shader what to do:
// paint = jacket (instance tinted) · pants (seed tinted) · skin (seed tinted) · helmet (seed tinted, glossy) · cloth (fixed colour fabric) · gloss (visor/shell) · vc (rest)
import { mat, srgb, computeNormals } from './lib.mjs';
export const M = { paint: mat('paint', 0xffffff, { rough: .88 }), pants: mat('pants', 0xffffff, { rough: .9 }), skin: mat('skin', 0xffffff, { rough: .55 }), helmet: mat('helmet', 0xffffff, { rough: .2, metal: .05 }), cloth: mat('cloth', 0xffffff, { rough: .88 }), gloss: mat('gloss', 0xffffff, { rough: .1, metal: .25 }), vc: mat('vc', 0xffffff, { rough: .8 }) };
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], sub = (a, b) => add(a, b, -1), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = a => Math.hypot(...a), unit = a => { const l = len(a) || 1; return a.map(v => v / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
let G = 'body';
function part(pos, idx, colour, m, shade) {
  const n = pos.length, c = srgb(colour ?? 0xffffff), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const k = shade ? shade[i] ?? 1 : 1; col[i * 3] = c[0] * k; col[i * 3 + 1] = c[1] * k; col[i * 3 + 2] = c[2] * k; }
  const p = { group: G, mat: M[m], pos: Float32Array.from(pos.flat()), nor: null, uv: null, col, idx: Uint32Array.from(idx) }; computeNormals(p); return p;
}
/** rings [{c,rx,rz,sq?,sh?}] ; up = reference for the ring's x axis */
function loft(R, seg, colour, m, { caps = true, crease = 0, x = [1, 0, 0] } = {}) {
  const pos = [], idx = [], sh = [];
  R.forEach((r, k) => {
    const d = unit(sub(R[Math.min(k + 1, R.length - 1)].c, R[Math.max(k - 1, 0)].c)), u = unit(add(x, d, -dot(x, d))), v = cross(d, u);
    for (let s = 0; s < seg; s++) { const a = s / seg * 6.28319, p = r.sq ?? 1, ca = Math.cos(a), sa = Math.sin(a), f = q => Math.sign(q) * Math.abs(q) ** p;
      const w = 1 + crease * Math.sin(k * 2.7 + s * 2.1) * (k > 0 && k < R.length - 1 ? 1 : 0);
      pos.push(add(add(r.c, u, f(ca) * r.rx * w), v, f(sa) * (r.rz ?? r.rx) * w)); sh.push((r.sh ?? 1) * (1 + crease * 1.6 * Math.sin(k * 2.7 + s * 2.1))); }
  });
  const n = R.length;
  for (let k = 0; k < n - 1; k++) for (let s = 0; s < seg; s++) { const a = k * seg + s, b = k * seg + (s + 1) % seg; idx.push(a, b, b + seg, a, b + seg, a + seg); }
  if (caps) for (const [k, flip] of [[0, true], [n - 1, false]]) { const c = pos.length; pos.push(R[k].c); sh.push(R[k].sh ?? 1); for (let s = 0; s < seg; s++) { const a = k * seg + s, b = k * seg + (s + 1) % seg; idx.push(c, flip ? b : a, flip ? a : b); } }
  return part(pos, idx, colour, m, sh);
}
/** Catmull-Rom resample of ring list */
function smooth(R, n) {
  const out = [], K = ['rx', 'rz', 'sh', 'sq'];
  for (let i = 0; i < n; i++) { const t = i / (n - 1) * (R.length - 1), k = Math.min(R.length - 2, t | 0), f = t - k, P = j => R[Math.max(0, Math.min(R.length - 1, j))];
    const cr = (a, b, c, d) => .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f);
    const o = { c: [0, 1, 2].map(q => cr(P(k - 1).c[q], P(k).c[q], P(k + 1).c[q], P(k + 2).c[q])) };
    for (const q of K) { const g = r => q === 'rz' ? r.rz ?? r.rx : r[q] ?? 1; o[q] = g(P(k)) + (g(P(k + 1)) - g(P(k))) * f; } out.push(o); }
  return out;
}
/** patch of an ellipsoid; lo(az) gives lower elevation; az 0 = front (-z) */
function shell(c, r, segA, segE, lo, hi, colour, m, a0 = -Math.PI, a1 = Math.PI) {
  const pos = [], idx = [], full = a1 - a0 > 6.2;
  for (let i = 0; i <= segE; i++) for (let j = 0; j <= segA; j++) { const az = a0 + (a1 - a0) * j / segA, l = lo(az), h = hi(az), e = l + (h - l) * i / segE; pos.push([c[0] + Math.sin(az) * Math.cos(e) * r[0], c[1] + Math.sin(e) * r[1], c[2] - Math.cos(az) * Math.cos(e) * r[2]]); }
  const w = segA + 1; for (let i = 0; i < segE; i++) for (let j = 0; j < segA; j++) { const a = i * w + j; idx.push(a, a + w, a + 1, a + 1, a + w, a + w + 1); }
  const p = part(pos, idx, colour, m); if (full) for (let i = 0; i <= segE; i++) for (let q = 0; q < 3; q++) { const a = (i * w) * 3 + q, b = (i * w + segA) * 3 + q; p.nor[a] = p.nor[b] = (p.nor[a] + p.nor[b]) / 2; }
  // outward check
  const k = ((segE >> 1) * w + (segA >> 1)) * 3; if ((p.pos[k] - c[0]) * p.nor[k] + (p.pos[k + 1] - c[1]) * p.nor[k + 1] + (p.pos[k + 2] - c[2]) * p.nor[k + 2] < 0) { for (let i = 0; i < p.idx.length; i += 3) [p.idx[i], p.idx[i + 1]] = [p.idx[i + 1], p.idx[i]]; p.nor = p.nor.map(v => -v); }
  return p;
}
const ell = (c, r, a, e, colour, m) => shell(c, r, a, e, () => -1.52, () => 1.52, colour, m);
function ik(root, target, l1, l2, pole) {
  const t = sub(target, root), d = Math.min(len(t), l1 + l2 - .005), dir = unit(t), end = add(root, dir, d), a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  return [add(add(root, dir, a), unit(add(pole, dir, -dot(pole, dir))), h), end];
}
// style: jacket 'jacket'|'hoodie'|'sun'|'shirt' · helmet 'half'|'threeq'|'visor'
export const PEOPLE = [
  { style: 'jacket', helmetStyle: 'half', pants: 0x7d8494, skin: 0xc99270, shoe: 0x26211e, sole: 0xc9c5bb, mask: 0x3a3f46, hair: 0x14100e, glove: 0x1b1c1e },
  { style: 'sun', helmetStyle: 'half', pants: 0x8791a6, skin: 0xd6a282, shoe: 0x8a6a55, sole: 0xe6e0d4, mask: 0x9fb8c9, hair: 0x1b120d, glasses: true },
  { style: 'shirt', helmetStyle: 'threeq', pants: 0x9b8f7a, skin: 0xb98262, shoe: 0x20242a, sole: 0x111214, mask: 0x222222, hair: 0x0d0b0a },
  { style: 'hoodie', helmetStyle: 'threeq', pants: 0x707a94, skin: 0xc7906c, shoe: 0xdedbd3, sole: 0xf0eee8, mask: 0x2e3540, hair: 0x100c0a },
  { style: 'jacket', helmetStyle: 'visor', pants: 0x77777d, skin: 0xbf8766, shoe: 0x2a2523, sole: 0x9b9489, mask: null, hair: 0x2a1a10, glove: 0x2a2622 },
];
function head(out, neck, c, o) {
  const { lod } = o, H = add(neck, [0, .165, -.022]), a = lod ? 7 : 12, e = lod ? 4 : 7;
  out.push(loft([{ c: add(neck, [0, -.03, .01]), rx: .056 }, { c: add(H, [0, -.05, .012]), rx: .05 }], lod ? 5 : 9, c.skin, 'skin', { caps: false }));
  // skull + narrower jaw
  out.push(loft(smooth([{ c: add(H, [0, -.112, -.028]), rx: .024, rz: .026 }, { c: add(H, [0, -.082, -.02]), rx: .052, rz: .058 }, { c: add(H, [0, -.03, -.008]), rx: .068, rz: .08 }, { c: add(H, [0, .03, 0]), rx: .074, rz: .092 }, { c: add(H, [0, .08, .004]), rx: .062, rz: .078 }, { c: add(H, [0, .108, .004]), rx: .024, rz: .03 }], lod ? 5 : 9), lod ? 7 : 12, c.skin, 'skin'));
  if (!lod) {
    out.push(loft([{ c: add(H, [0, .012, -.086]), rx: .008, rz: .006 }, { c: add(H, [0, -.022, -.1]), rx: .014, rz: .013 }, { c: add(H, [0, -.034, -.09]), rx: .01, rz: .006 }], 5, c.skin, 'skin'));
    for (const s of [-1, 1]) {
      if (!c.glasses) { out.push(ell(add(H, [s * .03, .012, -.0815]), [.0135, .0075, .006], 6, 4, 0xe9e4dc, 'vc')); out.push(ell(add(H, [s * .03, .012, -.0865]), [.006, .0068, .003], 5, 3, 0x140d0a, 'gloss')); out.push(ell(add(H, [s * .031, .03, -.084]), [.019, .0035, .006], 6, 3, c.hair, 'vc')); }
      out.push(ell(add(H, [s * .075, -.004, .008]), [.01, .028, .016], 6, 4, c.skin, 'skin'));
    }
    if (c.glasses) out.push(shell(add(H, [0, .01, 0]), [.079, .055, .098], 8, 2, () => -.36, () => .38, 0x14110f, 'gloss', -1.15, 1.15));
    if (!o.mask) out.push(ell(add(H, [0, -.062, -.079]), [.022, .006, .008], 6, 3, 0x9a5548, 'skin'));
  }
  if (o.mask && c.mask != null) out.push(shell(add(H, [0, -.05, -.006]), [.074, .062, .1], lod ? 4 : 10, lod ? 2 : 4, () => -1.0, az => .75 - Math.abs(az) * .3, c.mask, 'cloth', -1.35, 1.35));
  if (o.helmet) {
    const S = c.helmetStyle, C = add(H, [0, .028, .006]), R = [.112, .112, .13], hm = c.helmet != null ? 'gloss' : 'helmet', hc = c.helmet ?? 0xffffff;
    const lo = S === 'half' ? az => .02 + .1 * Math.cos(az) : az => { const k = Math.min(1, Math.max(0, (Math.abs(az) - .85) / .5)); return .3 * (1 - k) - .78 * k; };
    out.push(shell(C, R, lod ? 9 : 15, lod ? 3 : 5, lo, () => 1.55, hc, hm));
    if (!lod) { out.push(shell(C, R.map(v => v * 1.012), 15, 1, az => lo(az) - .05, az => lo(az) + .07, 0x17181a, 'gloss')); // rubber rim
      out.push(shell(C, R.map(v => v * .95), 12, 1, az => lo(az) - .02, () => .75, 0x101112, 'vc')); // liner shadow
      out.push(shell(C, R.map(v => v * 1.012), 3, 6, () => .35, () => 1.5, c.helmet ? 0xffffff : 0xb8b8b8, 'gloss', -.16, .16)); // centre stripe
      for (const s of [-1, 1]) out.push(loft([{ c: add(H, [s * .082, .02, .0]), rx: .007, rz: .003 }, { c: add(H, [s * .07, -.06, -.018]), rx: .007, rz: .003 }, { c: add(H, [s * .02, -.118, -.035]), rx: .007, rz: .003 }], 4, 0x151515, 'vc')); }
    if (S === 'half') out.push(shell(add(C, [0, .012, -.03]), [.112, .05, .165], lod ? 4 : 10, lod ? 1 : 2, () => .02, () => .42, 0x1a1b1d, 'gloss', -.85, .85)); // peak
    if (S === 'threeq' && !lod) out.push(shell(C, R.map(v => v * 1.05), 12, 3, () => .34, () => .8, 0x4b5257, 'gloss', -1.15, 1.15)); // raised smoke visor
    if (S === 'visor') out.push(shell(C, R.map((v, i) => v * [1.045, 1.0, 1.05][i]), lod ? 5 : 14, lod ? 1 : 4, () => -.72, () => .34, 0x0c1013, 'gloss', -1.3, 1.3));
    if (o.long && !lod) out.push(loft(smooth([{ c: add(H, [0, -.02, .085]), rx: .05, rz: .03 }, { c: add(H, [0, -.13, .11]), rx: .045, rz: .028 }, { c: add(H, [0, -.27, .13]), rx: .012, rz: .012 }], 6), 8, c.hair, 'vc'));
  } else {
    out.push(shell(add(H, [0, .022, .008]), [.084, .1, .1], 12, 5, az => .42 - 1.0 * Math.min(1, Math.max(0, (Math.abs(az) - .7) / .7)), () => 1.55, c.hair, 'vc'));
    if (o.long) out.push(loft(smooth([{ c: add(H, [0, .03, .05]), rx: .078, rz: .055 }, { c: add(H, [0, -.1, .06]), rx: .08, rz: .045 }, { c: add(H, [0, -.24, .075]), rx: .06, rz: .025 }], 6), 10, c.hair, 'vc'));
  }
  if (o.hat) out.push(loft([{ c: add(H, [0, .045, 0]), rx: .235, sh: .75 }, { c: add(H, [0, .05, 0]), rx: .24 }, { c: add(H, [0, .125, 0]), rx: .12 }, { c: add(H, [0, .2, 0]), rx: .012 }], 20, 0xd9c48a, 'vc'));
  if (c.style === 'sun' && o.helmet) out.push(loft(smooth([{ c: add(H, [0, .02, .03]), rx: .088, rz: .09 }, { c: add(H, [0, -.08, .022]), rx: .09, rz: .088 }, { c: add(H, [0, -.17, .02]), rx: .13, rz: .1 }], lod ? 3 : 6).map(r => r), lod ? 7 : 14, 0xf2f2f2, o.jm, { caps: false, crease: .02 })); // hood under the helmet
  if (c.style === 'hoodie') out.push(loft(smooth([{ c: add(H, [0, -.2, .07]), rx: .1, rz: .045 }, { c: add(H, [0, -.15, .1]), rx: .11, rz: .05 }, { c: add(H, [0, -.11, .085]), rx: .085, rz: .04 }], lod ? 3 : 5), lod ? 6 : 12, 0xe2e2e2, o.jm));
}
function torso(out, hip, dir, c, o) { // jacket with hem, belly, chest, sloped shoulders, collar; slightly rounded back
  const f = [0, dir[2], -dir[1]], L = o.lod, A = (t, z = 0) => add(add(hip, dir, t), f, z), bag = c.style === 'shirt' ? 1 : 1.06;
  const back = f[2] < 0 ? -1 : 1; // f points forward (-z) when f[2]<0
  const R = [{ c: A(-.05), rx: .158 * bag, rz: .118 * bag, sh: .62 }, { c: A(-.03), rx: .166 * bag, rz: .126 * bag, sh: .9 }, { c: A(.02), rx: .155 * bag, rz: .12 * bag, sh: .84 }, { c: A(.12, .006), rx: .146 * bag, rz: .112 * bag }, { c: A(.25, .004), rx: .158 * bag, rz: .117 * bag, sq: .92 }, { c: A(.36, -.004 * back), rx: .17, rz: .115, sq: .88 }, { c: A(.435, -.008), rx: .166, rz: .098, sq: .9 }, { c: A(.478, -.006), rx: .118, rz: .08 }, { c: A(.502), rx: .072, rz: .066, sh: .92 }];
  out.push(loft(smooth(R, L ? 6 : 12), L ? 7 : 13, 0xffffff, o.jm, { crease: L ? 0 : .012 }));
  if (L) return;
  if (c.style !== 'sun') out.push(loft([{ c: A(.492), rx: .064, rz: .06, sh: .7 }, { c: A(.53, .006), rx: .069, rz: .066 }, { c: A(.532, .006), rx: .058, rz: .056, sh: .5 }], 12, 0xe0e0e0, o.jm, { caps: false }));
  // zip / placket + pocket welts, laid on the chest front
  const front = (t, w, h, col, m, x = 0) => { const zf = t < .1 ? .126 * bag : t < .3 ? .119 * bag : .112; out.push(loft([{ c: A(t - h / 2, zf), rx: w, rz: .006 }, { c: A(t, zf + .003), rx: w, rz: .006 }, { c: A(t + h / 2, zf - .004), rx: w, rz: .006 }].map(r => ({ ...r, c: add(r.c, [x, 0, 0]) })), 4, col, m)); };
  if (c.style === 'shirt') for (const t of [.04, .12, .2, .28, .36, .43]) front(t, .006, .012, 0xe8e4da, 'vc'); else { front(.1, .008, .26, 0x3a3a3a, 'vc'); front(.33, .008, .2, 0x3a3a3a, 'vc'); }
  if (c.style !== 'sun') for (const s of [-1, 1]) front(.07, .035, .016, 0x8c8c8c, o.jm, s * .085);
}
function arm(out, root, elbow, wrist, side, c, o) {
  const L = o.lod, sg = L ? 5 : 8, sun = c.style === 'sun', bag = c.style === 'shirt' ? .94 : 1.06, m = o.jm, short = o.short;
  const d1 = sub(elbow, root), d2 = sub(wrist, elbow);
  const S = [{ c: add(root, [-side * .045, .012, 0]), rx: .05, sh: .8 }, { c: add(root, d1, .06), rx: .064 * bag }, { c: add(root, d1, .5), rx: .053 * bag }, { c: add(elbow, d1, -.08), rx: .05 * bag, sh: .88 }, { c: add(elbow, d2, .08), rx: .049 * bag, sh: .82 }, { c: add(elbow, d2, .5), rx: .043 * bag }, { c: add(elbow, d2, .88), rx: .035 * bag }, { c: add(elbow, d2, .97), rx: sun ? .041 : .038, sh: .72 }];
  if (short) { out.push(loft(smooth(S.slice(0, 4), 6), sg, 0xffffff, m, { crease: .02 })); out.push(loft(smooth([{ c: add(root, d1, .8), rx: .038 }, { c: elbow, rx: .037 }, { c: add(elbow, d2, .35), rx: .036 }, { c: add(elbow, d2, 1.0), rx: .024 }], 7), sg - 1, c.skin, 'skin')); }
  else out.push(loft(smooth(S, L ? 5 : 10), sg, 0xffffff, m, { crease: L ? 0 : .035 }));
  return unit(d2);
}
function grip(out, h, side, c, o) { // fist closed round a handlebar running along x
  const sun = c.style === 'sun', col = c.glove ?? c.skin, m = c.glove ? 'cloth' : 'skin';
  if (sun) { out.push(ell(add(h, [0, .012, 0]), [.052, .036, .052], o.lod ? 5 : 10, o.lod ? 3 : 5, 0xf0f0f0, o.jm)); if (o.lod) return; }
  if (o.lod) { out.push(ell(add(h, [0, .008, .006]), [.045, .034, .044], 5, 3, col, m)); return; }
  out.push(ell(add(h, [0, .016, .024]), [.042, .021, .042], 9, 5, col, m));
  for (let k = 0; k < 4; k++) { const x = (k - 1.5) * .0195, q = k === 3 ? .85 : 1; out.push(loft(smooth([{ c: add(h, [x, .024, .0]), rx: .0105 }, { c: add(h, [x, .019, -.028 * q]), rx: .0102 }, { c: add(h, [x, -.004, -.034 * q]), rx: .0095 }, { c: add(h, [x, -.02, -.018 * q]), rx: .0075 }], 4), 4, col, m)); }
  out.push(loft([{ c: add(h, [-side * .034, .01, .026]), rx: .012 }, { c: add(h, [-side * .045, -.006, .004]), rx: .0105 }, { c: add(h, [-side * .034, -.018, -.014]), rx: .008 }], 5, col, m));
}
function leg(out, hip, knee, ankle, c, o) {
  const L = o.lod, d1 = sub(knee, hip), d2 = sub(ankle, knee), col = c.pants;
  out.push(loft(smooth([{ c: add(hip, d1, -.08), rx: .08, sh: .8 }, { c: add(hip, d1, .12), rx: .092 }, { c: add(hip, d1, .6), rx: .077 }, { c: add(knee, d1, -.06), rx: .068, sh: .92 }, { c: add(knee, d2, .1), rx: .066, sh: .86 }, { c: add(knee, d2, .5), rx: .06 }, { c: add(knee, d2, .88), rx: .056, sh: .9 }, { c: add(knee, d2, .985), rx: .06, sh: .6 }], L ? 5 : 11), L ? 5 : 9, col, 'pants', { crease: L ? 0 : .03 }));
}
function shoe(out, a, c, o) { // a = ankle; toes toward -z
  const F = add(a, [0, -.052, 0]);
  if (o.lod) { out.push(loft([{ c: add(F, [0, 0, .06]), rx: .038, rz: .035 }, { c: add(F, [0, .005, -.05]), rx: .044, rz: .035 }, { c: add(F, [0, -.012, -.17]), rx: .03, rz: .018 }], 5, c.shoe, 'cloth')); return; }
  out.push(loft(smooth([{ c: add(F, [0, .012, .07]), rx: .024, rz: .024 }, { c: add(F, [0, .014, .045]), rx: .036, rz: .04 }, { c: add(F, [0, .014, -.02]), rx: .04, rz: .042 }, { c: add(F, [0, .0, -.09]), rx: .044, rz: .028 }, { c: add(F, [0, -.006, -.15]), rx: .038, rz: .021 }, { c: add(F, [0, -.008, -.178]), rx: .016, rz: .011 }], 6), 7, c.shoe, 'cloth'));
  out.push(loft([{ c: add(F, [0, -.03, .078]), rx: .025, rz: .011 }, { c: add(F, [0, -.03, .05]), rx: .038, rz: .012 }, { c: add(F, [0, -.03, -.02]), rx: .041, rz: .012 }, { c: add(F, [0, -.029, -.1]), rx: .047, rz: .011 }, { c: add(F, [0, -.026, -.16]), rx: .039, rz: .01 }, { c: add(F, [0, -.024, -.188]), rx: .014, rz: .007 }], 6, c.sole, 'vc'));
}
/** s = {seat:[y,z], grip:[y,z,halfWidth], peg:[y,z,halfWidth]}; opts {lod, passenger, jacket: fixed colour hex, second: person for pillion} */
export function rider(s, c, { lod = false, passenger = false, jacket = null, second = null, helmet = null } = {}) {
  G = 'body'; const out = [];
  const person = (c, seatY, seatZ, hands, feet, lean, bar) => {
    const jm = jacket != null ? 'cloth' : 'paint', o = { lod, helmet: true, mask: true, long: false, jm }, from = out.length;
    if (helmet != null) c = { ...c, helmet };
    const hip = [0, seatY + .09, seatZ], dir = [0, Math.cos(lean), -Math.sin(lean)];
    out.push(loft(smooth([{ c: add(hip, [0, -.085, .01]), rx: .13, rz: .1, sh: .7 }, { c: add(hip, [0, -.03, .005]), rx: .152, rz: .118 }, { c: add(hip, dir, .06), rx: .128, rz: .094 }], lod ? 3 : 6), lod ? 6 : 13, c.style === 'sun' ? 0xf0f0f0 : c.pants, c.style === 'sun' ? jm : 'pants', { crease: lod ? 0 : .015 }));
    torso(out, add(hip, dir, .03), dir, c, o); const sh = add(hip, dir, .455); head(out, add(hip, dir, .53), c, o);
    for (const side of [-1, 1]) {
      const root = add(sh, [side * .152, -.012, 0]), hand = [side * hands[2], hands[0] + (bar ? .012 : .03), hands[1] + (bar ? .0 : 0)];
      const wristT = add(hand, unit(sub(hand, root)), -.055), [elbow, wrist] = ik(root, wristT, .275, .245, [side * .5, -1, .35]);
      arm(out, root, elbow, wrist, side, c, o); if (bar) grip(out, hand, side, c, o); else out.push(ell(hand, [.034, .03, .05], lod ? 5 : 8, lod ? 3 : 4, c.glove ?? c.skin, c.glove ? 'cloth' : 'skin'));
      const h = [side * .088, hip[1] - .02, hip[2] - .01], [knee, ankle] = ik(h, [side * feet[2], feet[0] + .085, feet[1]], .42, .41, [side * .22, .35, -1]);
      if (c.style === 'sun') out.push(loft(smooth([{ c: add(knee, sub(ankle, knee), .35), rx: .06 }, { c: add(knee, sub(ankle, knee), .7), rx: .056 }, { c: add(knee, sub(ankle, knee), .985), rx: .058, sh: .6 }], lod ? 3 : 5), lod ? 5 : 9, c.pants, 'pants', { crease: lod ? 0 : .02 })); else leg(out, h, knee, ankle, c, o); shoe(out, ankle, c, o);
      if (c.style === 'sun') { const e = add(knee, sub(ankle, knee), .55); out.push(loft(smooth([{ c: add(h, [0, .02, 0]), rx: .1, rz: .105, sh: .9 }, { c: add(h, sub(knee, h), .55), rx: .104, rz: .094 }, { c: add(knee, [0, .012, -.012]), rx: .092, rz: .088 }, { c: e, rx: .098, rz: .08, sh: .8 }], lod ? 4 : 8), lod ? 5 : 9, 0xf4f4f4, jm, { caps: false, crease: lod ? 0 : .035 })); } // wrap skirt (váy chống nắng)
    }
    if (jacket != null) for (const p of out.slice(from)) if (p.mat === M.cloth && p.col[0] > .35 && Math.abs(p.col[0] - p.col[1]) < .02 && Math.abs(p.col[0] - p.col[2]) < .02) { const k = srgb(jacket); for (let i = 0; i < p.col.length; i += 3) { p.col[i] *= k[0]; p.col[i + 1] *= k[1]; p.col[i + 2] *= k[2]; } }
  };
  const [sy, sz] = s.seat;
  person(c, sy, sz, s.grip, s.peg, .2, true);
  if (passenger) person(second ?? PEOPLE[1], sy + .03, sz + .33, [sy + .2, sz + .07, .13], [s.peg[0] + .04, sz + .28, .2], .08, false);
  return out;
}
/** standing person split in limb groups for the walk clip; same pivots contract as before: {parts, pivots, parent} */
export function walker(c, opt = {}) {
  const out = [], k = opt.scale ?? 1, hipY = .92, shY = 1.4; c = { ...c, style: opt.style ?? 'shirt', glasses: false }; if (opt.top != null) c.topC = opt.top;
  const jm = opt.top != null ? 'cloth' : 'paint', o = { lod: false, helmet: false, mask: opt.mask, long: opt.long, hat: opt.hat, jm, short: opt.short ?? true };
  G = 'hips'; const t0 = out.length;
  out.push(loft(smooth([{ c: [0, .82, .005], rx: .125, rz: .095, sh: .7 }, { c: [0, .9, .005], rx: .143, rz: .103 }, { c: [0, 1.02, 0], rx: .118, rz: .086 }], 5), 12, c.pants, 'pants'));
  torso(out, [0, .945, 0], [0, 1, 0], c, o); head(out, [0, 1.455, 0], c, o);
  if (opt.skirt) out.push(loft(smooth([{ c: [0, .52, 0], rx: .165, rz: .135, sh: .7 }, { c: [0, .75, 0], rx: .17, rz: .135 }, { c: [0, .92, 0], rx: .152, rz: .114 }, { c: [0, 1.03, 0], rx: .122, rz: .09 }], 7), 16, opt.skirt, 'cloth', { crease: .015 }));
  if (opt.bag) { out.push(loft(smooth([{ c: [0, 1.0, .165], rx: .115, rz: .05, sq: .5, sh: .8 }, { c: [0, 1.06, .175], rx: .135, rz: .072, sq: .5 }, { c: [0, 1.28, .172], rx: .13, rz: .068, sq: .5 }, { c: [0, 1.38, .155], rx: .09, rz: .04, sq: .6 }], 7), 14, opt.bag, 'cloth')); for (const s of [-1, 1]) out.push(loft(smooth([{ c: [s * .085, 1.4, .1], rx: .02, rz: .006 }, { c: [s * .1, 1.455, .0], rx: .02, rz: .006 }, { c: [s * .1, 1.35, -.115], rx: .02, rz: .006 }, { c: [s * .115, 1.12, -.1], rx: .018, rz: .006 }], 7), 4, opt.bag, 'cloth')); }
  const pivots = { hips: [0, hipY, 0] }, parent = {};
  for (const [s, side] of [['L', -1], ['R', 1]]) {
    const hx = side * .085, ax = side * .185; pivots['thigh' + s] = [hx, hipY - .02, 0]; pivots['shin' + s] = [hx, .49, 0]; pivots['arm' + s] = [ax, shY - .035, 0];
    parent['shin' + s] = 'thigh' + s; parent['thigh' + s] = 'hips'; parent['arm' + s] = 'hips'; const col = opt.skirt ? c.skin : c.pants, m = opt.skirt ? 'skin' : 'pants', w = opt.skirt ? .8 : 1;
    G = 'thigh' + s; out.push(loft(smooth([{ c: [hx, hipY + .0, 0], rx: .06 * w, sh: .8 }, { c: [hx, .8, 0], rx: .078 * w }, { c: [hx, .6, 0], rx: .068 * w }, { c: [hx, .46, 0], rx: .058 * w, sh: .9 }], 6), 10, col, m, { crease: opt.skirt ? 0 : .02 }));
    G = 'shin' + s; out.push(loft(smooth([{ c: [hx, .52, 0], rx: .058 * w, sh: .9 }, { c: [hx, .36, .006], rx: .056 * w }, { c: [hx, .16, 0], rx: (opt.skirt ? .034 : .05) }, { c: [hx, .085, 0], rx: opt.skirt ? .03 : .054, sh: .6 }], 6), 10, col, m, { crease: opt.skirt ? 0 : .03 })); shoe(out, [hx, .094, .012], c, o);
    G = 'arm' + s; const root = [ax - side * .03, shY - .03, 0], el = [ax + side * .025, 1.115, .012], wr = [ax + side * .03, .885, -.03]; arm(out, root, el, wr, side, c, o);
    out.push(ell(add(wr, [0, -.045, -.006]), [.018, .044, .032], 8, 5, c.skin, 'skin')); for (let f = 0; f < 4; f++) out.push(loft([{ c: add(wr, [0, -.075, -.03 + f * .0165]), rx: .0085 }, { c: add(wr, [-side * .006, -.108, -.028 + f * .015]), rx: .008 }, { c: add(wr, [-side * .016, -.134 + Math.abs(f - 1.5) * .006, -.026 + f * .014]), rx: .0055 }], 5, c.skin, 'skin')); out.push(loft([{ c: add(wr, [-side * .004, -.03, -.03]), rx: .01 }, { c: add(wr, [-side * .014, -.075, -.05]), rx: .008 }], 5, c.skin, 'skin'));
  }
  if (opt.top != null) { const q = srgb(opt.top); for (const p of out) if (p.mat === M.cloth && Math.abs(p.col[0] - p.col[1]) < .02 && Math.abs(p.col[0] - p.col[2]) < .02 && p.col[0] > .35 && !(opt.bag && 0)) for (let i = 0; i < p.col.length; i += 3) { p.col[i] *= q[0]; p.col[i + 1] *= q[1]; p.col[i + 2] *= q[2]; } }
  if (k !== 1) { for (const p of out) p.pos = p.pos.map(v => v * k); for (const n in pivots) pivots[n] = pivots[n].map(v => v * k); }
  return { parts: out, pivots, parent };
}
