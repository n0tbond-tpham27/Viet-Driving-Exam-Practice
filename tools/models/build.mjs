// node tools/models/fetch.py <ids> ; node tools/models/build.mjs [idRegex]
// Builds assets/models/*.glb + manifest.json + CREDITS.md from /home/claude/raw_models/glb (CC0 / CC-BY only).
import fs from 'fs';
import sharp from 'sharp';
import * as L from './lib.mjs';
import * as P from './prims.mjs';
import * as H from './people.mjs';

const ROOT = new URL('../..', import.meta.url).pathname, OUT = ROOT + 'assets/models/', RAW = '/home/claude/raw_models/';
fs.mkdirSync(OUT, { recursive: true });
const only = process.argv[2] ? new RegExp(process.argv[2]) : null;
const HITS = new Map(fs.readFileSync(RAW + 'meta/hits.jsonl', 'utf8').trim().split('\n').map(l => JSON.parse(l)).map(h => [h.uid.slice(0, 8), h]));
const manifest = fs.existsSync(OUT + 'manifest.json') ? JSON.parse(fs.readFileSync(OUT + 'manifest.json')) : {};
const OWN = { title: 'Original procedural model', author: 'LÁI XE project', licence: 'CC0', source: 'tools/models/build.mjs' };
const credit = (uid, extra) => { const h = HITS.get(uid); if (!h || !['by', 'cc0'].includes(h.lic)) throw new Error('licence? ' + uid);
  return { title: h.name + (extra ? ` (${extra})` : ''), author: h.author, licence: h.lic === 'cc0' ? 'CC0' : 'CC-BY-4.0', source: h.url }; };

const r2 = v => Math.round(v * 100) / 100;
async function emit(id, kind, parts, cred, o = {}) {
  const res = await L.write(OUT + id + '.glb', parts, o);
  manifest[id] = { file: id + '.glb', kind, length: r2(res.b.size[2]), width: r2(res.b.size[0]), height: r2(res.b.size[1]), tris: res.tris,
    paint: res.materials.includes('paint') ? 'paint' : null, wheels: Object.keys(o.nodes ?? {}).filter(n => n.startsWith('wheel')), steering: null, ...cred, ...(o.meta ?? {}) };
  console.log(id.padEnd(24), res.tris, 'tris', (res.bytes / 1024 | 0) + 'KB', [r2(res.b.size[0]), r2(res.b.size[1]), r2(res.b.size[2])].join('x'), res.materials.join(','));
}

/* ---------- texture helpers ---------- */
function whiten(raw) { // grayscale paint atlas so that material colour tints it
  const d = Buffer.from(raw.data), hist = new Array(256).fill(0);
  for (let i = 0; i < d.length; i += 4) { const y = d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11 | 0; d[i] = d[i + 1] = d[i + 2] = y; hist[y]++; }
  let n = 0, p = 255; while (p > 1 && n < d.length / 4 * 0.2) n += hist[p--];
  const k = 240 / Math.max(p, 40); for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = Math.min(255, d[i] * k);
  return { ...raw, data: d };
}
async function overlay(raw, svgBody) { // svg in 800x800 units
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${raw.w}" height="${raw.h}" viewBox="0 0 800 800" preserveAspectRatio="none">${svgBody}</svg>`);
  const data = await sharp(raw.data, { raw: { width: raw.w, height: raw.h, channels: 4 } }).composite([{ input: svg }]).raw().toBuffer();
  return { ...raw, data };
}

/* ---------- vehicles ---------- */
const GLASS = L.mat('glass', 0x1b262d, { rough: 0.06, metal: 0.7 }), VOID = L.mat('interior', 0x16181a, { rough: 0.9 });
/** unify materials: paint / glass / interior / deduped textured */
function carMats(parts, { paint, paintColor, gray = false, glassAlpha }) {
  const cache = new Map(), glass = glassAlpha ? L.mat('glass', 0x2a3a44, { rough: 0.05, metal: 0.3, a: glassAlpha }) : GLASS;
  return parts.map((p, i) => {
    const n = p.mat.name, wheel = p.group.startsWith('wheel');
    if (!wheel && /(glass|window)(?!.*(light|headl|rim|_rim))/i.test(n) && !/light/i.test(n + p.label)) return { ...p, mat: glass, uv: null, col: null };
    if (/void/i.test(n)) return { ...p, mat: VOID, uv: null, col: null };
    const isPaint = !wheel && paint?.test(n);
    const key = isPaint ? 'paint' : (p.mat.raw ? p.mat.raw.data.subarray(0, 4000).toString('base64').slice(-40) + p.mat.raw.data.length + '_' + [0.2, 0.4, 0.6, 0.8].map(f => p.mat.raw.data[(p.mat.raw.data.length * f) & ~3]).join('.') : n + p.mat.color.join());
    let m = cache.get(key);
    if (!m) {
      m = { ...p.mat, name: isPaint ? 'paint' : 'm' + cache.size, alpha: false, mask: null };
      if (isPaint) { m.color = [...L.srgb(paintColor), 1]; m.rough = 0.28; m.metal = 0.35; if (gray && m.raw) m.raw = whiten(m.raw); }
      else if (m.raw) m.color = [1, 1, 1, 1];
      cache.set(key, m);
    }
    return { ...p, mat: m };
  });
}
/** all-vertex-colour version (keeps paint + glass) for LODs and flat-material sources */
function flatten(parts, paintColor) {
  const paintM = L.mat('paint', paintColor ?? 0xffffff, { rough: 0.35, metal: 0.3 });
  return L.bake(parts.map(p => p.mat.name === 'paint' ? { ...p, mat: { ...p.mat, color: [1, 1, 1, 1] } } : p), p => p.mat.name === 'white' ? paintM : P.VC)
    .map((p, i) => parts[i].mat.name === 'paint' ? { ...p, mat: paintM } : parts[i].mat.name === 'glass' ? { ...p, col: null, mat: GLASS } : p);
}

async function vehicle(c) {
  if (only && !only.test(c.id)) return;
  let parts = await L.load(`${RAW}glb/${c.uid}.glb`, { texSize: c.tex ?? 512, drop: c.drop, normalMaps: c.normalMaps });
  L.normalise(parts, c.norm);
  const isWheel = c.wheels ? p => c.wheels(p, L.bounds([p])) : () => false;
  const W = L.splitWheels(parts, isWheel);
  parts = carMats(W.parts.map(p => ({ ...p })), { paint: c.paint, paintColor: c.color, gray: c.gray, glassAlpha: c.glassAlpha });
  if (c.patch) for (const p of parts) if (p.mat.raw && !p.mat.patched) { p.mat.raw = await overlay(p.mat.raw, c.patch); p.mat.patched = true; }
  if (c.flat) parts = flatten(parts, c.color);
  if (c.extra) parts = parts.concat(await c.extra(L.bounds(parts)));
  if (c.max) parts = L.simplify(parts, c.max, { sloppy: true });
  await emit(c.id, c.kind, parts, c.credit ?? credit(c.uid, c.note), { nodes: W.nodes, meta: c.meta });
  if (c.lod) {
    let lod = (c.lodTex ? parts : flatten(parts, c.color)).map(p => ({ ...p, group: 'body' }));
    lod = L.simplify(L.merge(lod), c.lod, { sloppy: true });
    await emit(c.id + '_lod', c.kind, lod, c.credit ?? credit(c.uid, c.note));
  }
}

async function textPanel(text, bg, fg, w, h) { // two-sided roof sign
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="96"><rect width="256" height="96" fill="${bg}"/><text x="128" y="72" font-family="Arial,sans-serif" font-weight="bold" font-size="68" text-anchor="middle" fill="${fg}">${text}</text></svg>`;
  const data = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer();
  const m = { ...L.mat('sign', 0xffffff, { rough: 0.5 }), raw: { data, w: 256, h: 96 } };
  return (y, z) => [-1, 1].map(s => { const x = w / 2 * s, zz = z + s * 0.092;
    const pos = Float32Array.from([x, y, zz, -x, y, zz, -x, y + h, zz, x, y + h, zz]);
    const p = { group: 'body', mat: m, pos, nor: null, uv: Float32Array.from([0, 1, 1, 1, 1, 0, 0, 0]), col: null, idx: Uint32Array.from([0, 1, 2, 0, 2, 3]) };
    L.computeNormals(p); return p; });
}

const zk = (p, re) => re.test(p.label);
const SEDAN = { uid: '7fd6e157', norm: { yaw: -90, length: 4.43 }, wheels: p => zk(p, /wheels_/), paint: /^solar_body/ };
await vehicle({ ...SEDAN, id: 'player_sedan', kind: 'player', color: 0xe9ebee, tex: 1024, glassAlpha: 0.32, meta: { note: 'interior is only a dark shell: build cockpit procedurally and hide material "interior"; steering wheel not included' } });
await vehicle({ ...SEDAN, id: 'car_sedan', kind: 'car', color: 0x8d949c, lod: 2400 });
const sign = await textPanel('TAXI', '#f6c915', '#111', 0.46, 0.14);
await vehicle({ ...SEDAN, id: 'taxi', kind: 'taxi', color: 0x138a5e, lod: 2300, note: 'taxi recolour',
  extra: b => [P.box([0, b.max[1] + 0.085, 0.15], [0.5, 0.17, 0.18], 0xf6c915), ...sign(b.max[1] + 0.012, 0.15)] });
await vehicle({ id: 'car_hatch', uid: '055ff8a2', kind: 'car', norm: { yaw: -90, length: 3.95 }, wheels: p => zk(p, /wheel_/), paint: /_body$/, color: 0xc4302b, lod: 2400 });
await vehicle({ id: 'car_compact', uid: '87208c27', kind: 'car', norm: { yaw: 180, length: 4.6 }, wheels: p => zk(p, /Whl/), paint: /Clearcoat/, color: 0x1f3f73, flat: true, lod: 2400, note: 'badges flattened' });
await vehicle({ id: 'car_suv', uid: '2866efdf', kind: 'car', norm: { yaw: -90, length: 4.45 }, wheels: p => zk(p, /wheels_/), paint: /^dust_body/, color: 0x2b2e33, lod: 2400, max: 14900 });
await vehicle({ id: 'car_pickup', uid: 'ca196284', kind: 'car', norm: { yaw: -90, length: 5.2 }, wheels: p => zk(p, /wheel_0/), paint: /^body(_secondary)?(_0)?$/, color: 0xd9dbdd, gray: true, lod: 2400, max: 14900 });

// ambulance / van share a paper-craft style atlas: repaint Russian markings for Vietnam
const band = (x, y, w, h, c) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`;
const txt = (x, y, rot, s, t, fill) => `<text transform="translate(${x} ${y}) rotate(${rot}) scale(-1 1)" font-family="Arial,sans-serif" font-weight="bold" font-size="${s}" text-anchor="middle" dominant-baseline="central" fill="${fill}">${t}</text>`;
const ring = (x, y) => `<circle cx="${x}" cy="${y}" r="35" fill="#eef0f1"/>`;
const PLATE = band(12, 362, 14, 46, '#e8e8e8') + band(674, 334, 14, 56, '#e8e8e8');
const AMB = band(300, 168, 265, 24, '#c8183c') + band(280, 618, 285, 24, '#c8183c') + txt(432, 180, 180, 21, 'CẤP CỨU 115', '#fff') + txt(422, 630, 0, 21, 'CẤP CỨU 115', '#fff')
  + ring(333, 233) + ring(442, 572) + txt(333, 233, 180, 34, '115', '#c8183c') + txt(442, 572, 0, 34, '115', '#c8183c')
  + `<circle cx="98" cy="408" r="24" fill="#f2f2f2"/><circle cx="655" cy="462" r="30" fill="#eef0f1"/>` + txt(98, 408, 90, 26, '115', '#c8183c') + txt(655, 462, -90, 26, '115', '#c8183c') + PLATE;
const VAN = band(296, 166, 270, 28, '#eceeef') + band(150, 617, 416, 27, '#eceeef') + band(150, 168, 150, 26, '#eceeef') + ring(333, 233) + ring(442, 572)
  + `<circle cx="98" cy="408" r="24" fill="#f2f2f2"/><circle cx="655" cy="462" r="30" fill="#eef0f1"/>` + band(14, 40, 62, 165, '#eceeef') + PLATE;
const GAZ = { uid: 'f3daf79e', norm: { yaw: 180, length: 5.4 }, tex: 1024 };
const gazWheel = (p, b) => b.max[1] < 1.0 && b.size[0] < 0.6 && b.size[2] < 1.0;
await vehicle({ ...GAZ, id: 'ambulance', kind: 'ambulance', patch: AMB, tex: 512, lodTex: true, wheels: gazWheel, lod: 2400, note: 'repainted Vietnamese 115 livery' });
await vehicle({ ...GAZ, id: 'van', kind: 'car', patch: VAN, tex: 512, lodTex: true, wheels: gazWheel, lod: 2400, drop: /nothing^/, note: 'markings removed' });
await vehicle({ id: 'bus_city', uid: '14fe03d7', kind: 'bus', norm: { yaw: 90, length: 10.5 }, flat: true, max: 14800, lod: 2400 });
await vehicle({ id: 'truck_box', uid: '3be03b6a', kind: 'truck', norm: { yaw: -90, length: 6.2 }, wheels: p => zk(p, /wheel/), paint: /^BODY/, color: 0x2a63b8, gray: true, lod: 2400, max: 14900 });
await vehicle({ id: 'truck_container', uid: '2819f027', kind: 'truck', norm: { yaw: 90, length: 13.6 }, lod: 2300 });

/* ---------- motorbikes ---------- */
const BIKES = {
  wave: { uid: '518a7d5a', norm: { yaw: 180, length: 1.92 }, seat: [0.76, 0.22], grip: [1.02, -0.42, 0.3], peg: [0.28, -0.18, 0.2] },
  cub: { uid: '33afed83', norm: { yaw: 180, length: 1.82 }, seat: [0.75, 0.16], grip: [0.99, -0.44, 0.28], peg: [0.27, -0.2, 0.2] },
  vespa: { uid: 'd8d0022e', norm: { yaw: 0, length: 1.8 }, seat: [0.79, 0.18], grip: [1.0, -0.42, 0.28], peg: [0.26, -0.26, 0.11] },
  classic: { uid: 'eada9dfb', norm: { yaw: 0, length: 1.77 }, seat: [0.8, 0.2], grip: [1.02, -0.42, 0.28], peg: [0.25, -0.26, 0.11] },
  scooter: { uid: '5e3ba095', norm: { yaw: -90, length: 1.83 }, seat: [0.77, 0.22], grip: [1.0, -0.4, 0.28], peg: [0.27, -0.24, 0.11] },
};
const bikeCache = {};
async function bike(key, target) {
  const b = BIKES[key];
  if (!bikeCache[key]) {
    const parts = L.normalise(await L.load(`${RAW}glb/${b.uid}.glb`, { texSize: 512, drop: /Circle/ }), b.norm);
    bikeCache[key] = parts.map(p => ({ ...p, mat: p.mat.raw ? { ...p.mat, color: [1, 1, 1, 1], alpha: false, metal: 0.25, rough: 0.5 } : { ...p.mat, alpha: false } }));
  }
  let parts = bikeCache[key];
  const flatSrc = parts.filter(p => !p.mat.raw);
  if (flatSrc.length) parts = parts.filter(p => p.mat.raw).concat(L.bake(flatSrc, P.VC));
  return L.simplify(L.merge(parts), target, { sloppy: true });
}
async function moto(id, key, variant, kind = 'moto') {
  if (only && !only.test(id)) return;
  const b = BIKES[key], cred = credit(b.uid, variant ? 'with original procedural rider' : null);
  for (const lod of [false, true]) {
    let rider = [];
    if (variant && !variant.box) rider = H.rider(b, H.PEOPLE[variant.person], { lod, passenger: variant.passenger, second: H.PEOPLE[variant.second ?? 1] });
    if (variant?.box) rider = H.rider(b, { ...H.PEOPLE[0], helmetStyle: 'threeq' }, { lod, jacket: variant.box, helmet: variant.box }).concat(P.deliveryBox(b.seat, variant.box, lod));
    const budget = (lod ? 880 : 5900);
    if (rider.length) rider = L.simplify(L.merge(rider), lod ? 510 : 2150);
    let parts = (await bike(key, Math.max(lod ? 380 : 3700, budget - L.triCount(rider)))).concat(rider);
    if (lod) {
      const soft = rider.filter(p => p.mat.name !== 'vc'), hard = parts.filter(p => !soft.includes(p));
      parts = L.simplify(L.merge(L.bake(hard, P.VC)), Math.max(380, 890 - L.triCount(soft)), { sloppy: true }).concat(L.merge(soft));
    }
    await emit(lod ? id + '_lod' : id, kind, parts, cred, { meta: { ...(variant ? { rider: true, seats: variant.passenger ? 2 : 1 } : {}) } });
  }
}
await moto('moto_wave', 'wave', { person: 0 });
await moto('moto_wave_passenger', 'wave', { person: 2, passenger: true, second: 1 });
await moto('moto_cub', 'cub', { person: 3 });
await moto('moto_vespa', 'vespa', { person: 1 });
await moto('moto_classic', 'classic', { person: 4, passenger: true, second: 3 });
await moto('moto_scooter', 'scooter', { person: 1 });
await moto('moto_delivery_green', 'wave', { box: 0x17a34a });
await moto('moto_delivery_orange', 'scooter', { box: 0xf2720c });
await moto('prop_moto_parked', 'wave', null, 'prop');
await moto('prop_scooter_parked', 'vespa', null, 'prop');

/* ---------- bicycle ---------- */
if (!only || only.test('bicycle')) {
  let parts = L.normalise(await L.load(`${RAW}glb/197dd882.glb`, { texSize: 256 }), { yaw: 90, length: 1.75 });
  parts = L.bake(parts, P.VC);
  const s = { seat: [0.82, 0.22], grip: [1.02, -0.4, 0.24], peg: [0.26, -0.02, 0.13] };
  await emit('bicycle', 'bicycle', L.simplify(L.merge(parts), 3800, { sloppy: true }).concat(L.simplify(L.merge(H.rider(s, H.PEOPLE[3], {})), 2400)), credit('197dd882', 'with original procedural rider'), { meta: { rider: true } });
}

/* ---------- pedestrians (original) ---------- */
const PEDS = [
  ['ped_man', 0, {}], ['ped_woman', 1, { long: true, mask: true, bag: 0x4a2f2a }], ['ped_vendor', 2, { hat: true, scale: 0.94, top: 0x7a5c8e }],
  ['ped_student', 3, { scale: 0.86, bag: 0x2b5fb0, top: 0xf2f2ee }], ['ped_elder', 4, { hat: true, scale: 0.96, top: 0x8c8f7a }], ['ped_officewoman', 1, { long: true, scale: 0.95, top: 0xf0e6da, skirt: 0x23262e }],
];
for (const [id, who, o] of PEDS) {
  if (only && !only.test(id)) continue;
  const w = H.walker(H.PEOPLE[who], o);
  for (const lod of [false, true]) await emit(lod ? id + '_lod' : id, 'ped', L.simplify(L.merge(w.parts), lod ? 700 : 2400), OWN, { nodes: w.pivots, tree: P.walkTree(w.pivots, w.parent), meta: { clip: 'walk', walkSpeed: 1.3 } });
}

/* ---------- props & trees ---------- */
async function premade(id, kind, uid, norm, max, o = {}) {
  if (only && !only.test(id)) return;
  let parts = L.normalise(await L.load(`${RAW}glb/${uid}.glb`, { texSize: o.tex ?? 512, drop: o.drop }), norm);
  if (o.flat) parts = L.bake(parts, P.VC);
  else parts = parts.map(p => ({ ...p, mat: { ...p.mat, alpha: false, mask: p.mat.alpha || p.mat.mask != null ? 0.4 : null, double: p.mat.double || p.mat.alpha || p.mat.mask != null } }));
  const full = L.simplify(L.merge(parts), max, { sloppy: true });
  await emit(id, kind, full, credit(uid));
  if (o.lod) await emit(id + '_lod', kind, L.simplify(L.merge(L.bake(full, p => p.mat.double ? { ...P.VC, name: 'vc_double', double: true } : P.VC)), o.lod, { sloppy: true }), credit(uid));
}
await premade('tree_palm_tall', 'tree', '557ea8d4', { height: 10 }, 5800, { lod: 700, tex: 512 });
await premade('tree_palm_date', 'tree', '11acf710', { height: 6 }, 5800, { lod: 700 });
await premade('tree_banana', 'tree', '97a50ee6', { height: 3.4 }, 4000, { lod: 600 });
await premade('prop_cart', 'prop', 'a74ed864', { height: 2.1 }, 4000);
await premade('prop_bin', 'prop', '40ec271e', { height: 1.05 }, 1200);
await premade('prop_bench', 'prop', '01a5b644', { length: 0.72 }, 2000);
await premade('prop_cone', 'prop', '8cdac192', { height: 0.72 }, 600);
await premade('prop_power_pole', 'prop', 'eb2344a2', { height: 10.5 }, 2500);

const own = async (id, kind, parts) => { if (!only || only.test(id)) await emit(id, kind, parts, OWN); };
await own('prop_stool_red', 'prop', P.stool(0xc8251f));
await own('prop_stool_blue', 'prop', P.stool(0x1f55b8));
await own('prop_barrier', 'prop', P.barrier());
await own('prop_bus_stop', 'prop', P.busStop());

if (!only || only.test('tree_')) { // broadleaf street trees with our own leaf-cluster texture
  let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; let body = '';
  for (let i = 0; i < 170; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 108, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d, g = 85 + r() * 85 | 0;
    body += `<ellipse cx="${x}" cy="${y}" rx="${12 + r() * 8}" ry="${5 + r() * 3}" transform="rotate(${r() * 180} ${x} ${y})" fill="rgb(${g * .48 | 0},${g},${g * .28 | 0})"/>`; }
  const data = await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256">${body}</svg>`)).ensureAlpha().raw().toBuffer();
  const leaf = { ...L.mat('leaves', 0xffffff, { rough: 0.85, double: true }), raw: { data, w: 256, h: 256 }, mask: 0.45 };
  for (const [id, o] of [['tree_tamarind', { seed: 3, h: 8, spread: 2.6, cards: 620 }], ['tree_dipterocarp', { seed: 8, h: 12, spread: 3.2, cards: 780, trunk: 5.5 }]]) {
    await own(id, 'tree', P.broadleaf(leaf, o)); await own(id + '_lod', 'tree', P.broadleaf(leaf, { ...o, lod: true }));
  }
}

fs.writeFileSync(OUT + 'manifest.json', JSON.stringify(manifest, null, 1));
const cred = Object.entries(manifest).filter(([id]) => !id.endsWith('_lod'));
fs.writeFileSync(OUT + 'CREDITS.md', `# 3D model credits
All models were modified for this project (rescaled, re-oriented, simplified, recompressed, some recoloured; riders added).
CC-BY 4.0: https://creativecommons.org/licenses/by/4.0/ · CC0: https://creativecommons.org/publicdomain/zero/1.0/
Third-party models come from the Objaverse mirror (huggingface.co/datasets/allenai/objaverse) of Sketchfab uploads; licence as declared by the uploader.

| asset | title | author | licence | source |
|---|---|---|---|---|
${cred.map(([id, m]) => `| ${id} | ${m.title.replaceAll('|', '/')} | ${m.author} | ${m.licence} | ${m.source} |`).join('\n')}
`);
console.log('total MB', (fs.readdirSync(OUT).reduce((s, f) => s + fs.statSync(OUT + f).size, 0) / 1e6).toFixed(1));
