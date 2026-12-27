// Shared mesh pipeline: load -> "parts" -> normalise -> simplify -> write meshopt GLB.
// part = {group, mat, pos:Float32Array, nor, uv|null, col|null (linear RGB), idx:Uint32Array}
// mat  = {name, color:[r,g,b,a] linear, rough, metal, tex:Buffer(webp)|null, raw:{data,w,h}|null, alpha, double, emissive}
import fs from 'fs';
import { NodeIO, Document } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions';
import draco3d from 'draco3dgltf';
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';
await MeshoptSimplifier.ready; await MeshoptEncoder.ready;
sharp.concurrency(1); sharp.cache(false);

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'draco3d.decoder': await draco3d.createDecoderModule(), 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });

export const lin = c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
export const srgb = hex => [0, 8, 16].reverse().map(s => lin(((hex >> s) & 255) / 255));
export const mat = (name, hex = 0xffffff, o = {}) => ({ name, color: [...srgb(hex), o.a ?? 1], rough: o.rough ?? 0.75, metal: o.metal ?? 0,
  tex: null, raw: null, alpha: o.a != null && o.a < 1, double: !!o.double, emissive: o.emissive ? srgb(o.emissive) : null });
export const triCount = parts => parts.reduce((s, p) => s + p.idx.length / 3, 0);

export function bounds(parts) {
  const min = [1e30, 1e30, 1e30], max = [-1e30, -1e30, -1e30];
  for (const p of parts) for (let i = 0; i < p.idx.length; i++) { const v = p.idx[i] * 3;
    for (let k = 0; k < 3; k++) { const x = p.pos[v + k]; if (x < min[k]) min[k] = x; if (x > max[k]) max[k] = x; } }
  return { min, max, size: max.map((v, k) => v - min[k]), c: max.map((v, k) => (v + min[k]) / 2) };
}

async function decodeTex(tex, size) {
  if (!tex?.getImage()) return null;
  try {
    const img = sharp(Buffer.from(tex.getImage()), { limitInputPixels: 9000 * 9000 }).resize(size, size, { fit: 'inside', withoutEnlargement: true });
    const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data, w: info.width, h: info.height };
  } catch (e) { console.warn('  texture decode failed', e.message); return null; }
}

/** Load a GLB, baking node transforms into vertex data. opts: {texSize, drop:RegExp, normalMaps} */
export async function load(file, opts = {}) {
  const doc = await io.read(file), parts = [], mats = new Map(), size = opts.texSize ?? 512;
  const getMat = async m => {
    if (!m) return mat('default', 0xbbbbbb);
    if (mats.has(m)) return mats.get(m);
    const f = m.getBaseColorFactor();
    const out = { name: m.getName() || 'm' + mats.size, color: [...f], rough: m.getRoughnessFactor(), metal: m.getMetallicFactor(),
      tex: null, raw: null, alpha: m.getAlphaMode() === 'BLEND', mask: m.getAlphaMode() === 'MASK' ? m.getAlphaCutoff() : null,
      double: m.getDoubleSided(), emissive: null, normal: null };
    out.raw = await decodeTex(m.getBaseColorTexture(), size);
    if (m.getMetallicRoughnessTexture()) { out.metal = Math.min(out.metal, 0.3); out.rough = Math.max(0.45, Math.min(out.rough, 0.8)); }
    if (opts.normalMaps) out.normal = await decodeTex(m.getNormalTexture(), size);
    mats.set(m, out); return out;
  };
  const nodes = [];
  const walk = (n, path) => { const p = path + '/' + n.getName(); if (n.getMesh()) nodes.push([n, p]); n.listChildren().forEach(c => walk(c, p)); };
  doc.getRoot().listScenes()[0].listChildren().forEach(n => walk(n, ''));
  let nodeIndex = -1;
  for (const [node, path] of nodes) {
    nodeIndex++;
    const M = node.getWorldMatrix();
    const [a, b, c, , d, e, f, , g, h, i] = M;
    const det = a * (e * i - f * h) - d * (b * i - c * h) + g * (b * f - c * e);
    // cofactor matrix for normals (column major)
    const N = [e * i - f * h, f * g - d * i, d * h - e * g, c * h - b * i, a * i - c * g, b * g - a * h, b * f - c * e, c * d - a * f, a * e - b * d];
    for (const prim of node.getMesh().listPrimitives()) {
      if (prim.getMode() !== 4) continue;
      const P = prim.getAttribute('POSITION'), Nn = prim.getAttribute('NORMAL'), U = prim.getAttribute('TEXCOORD_0'), C = prim.getAttribute('COLOR_0');
      const material = await getMat(prim.getMaterial());
      const label = path + '|' + material.name;
      if (opts.drop?.test(label)) continue;
      const n = P.getCount(), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = U ? new Float32Array(n * 2) : null, col = C ? new Float32Array(n * 3) : null;
      const t = [];
      for (let v = 0; v < n; v++) {
        P.getElement(v, t); const [x, y, z] = t;
        pos[v * 3] = M[0] * x + M[4] * y + M[8] * z + M[12]; pos[v * 3 + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; pos[v * 3 + 2] = M[2] * x + M[6] * y + M[10] * z + M[14];
        if (Nn) { Nn.getElement(v, t); const [p, q, r] = t; let X = N[0] * p + N[3] * q + N[6] * r, Y = N[1] * p + N[4] * q + N[7] * r, Z = N[2] * p + N[5] * q + N[8] * r;
          const l = (Math.hypot(X, Y, Z) || 1) * (det < 0 ? -1 : 1); nor[v * 3] = X / l; nor[v * 3 + 1] = Y / l; nor[v * 3 + 2] = Z / l; }
        if (U) { U.getElement(v, t); uv[v * 2] = t[0]; uv[v * 2 + 1] = t[1]; }
        if (C) { C.getElement(v, t); col[v * 3] = t[0]; col[v * 3 + 1] = t[1]; col[v * 3 + 2] = t[2]; }
      }
      const I = prim.getIndices(), idx = I ? Uint32Array.from(I.getArray()) : Uint32Array.from({ length: n }, (_, k) => k);
      if (det < 0) for (let k = 0; k < idx.length; k += 3) { const s = idx[k + 1]; idx[k + 1] = idx[k + 2]; idx[k + 2] = s; }
      const part = { group: 'body', mat: material, pos, nor, uv, col, idx, label, nodeIndex };
      if (!Nn) computeNormals(part);
      parts.push(part);
    }
  }
  return parts;
}

export function computeNormals(p) {
  const n = new Float32Array(p.pos.length), P = p.pos;
  for (let k = 0; k < p.idx.length; k += 3) {
    const a = p.idx[k] * 3, b = p.idx[k + 1] * 3, c = p.idx[k + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2], vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    for (const v of [a, b, c]) { n[v] += x; n[v + 1] += y; n[v + 2] += z; }
  }
  for (let v = 0; v < n.length; v += 3) { const l = Math.hypot(n[v], n[v + 1], n[v + 2]) || 1; n[v] /= l; n[v + 1] /= l; n[v + 2] /= l; }
  p.nor = n;
}

/** yaw (deg about +Y), then uniform scale so `length` (z), `height` (y) or `max` matches, then ground-centre. */
export function normalise(parts, { yaw = 0, length, height, max, tiltX = 0 }) {
  const r = yaw * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r), tx = tiltX * Math.PI / 180, ct = Math.cos(tx), st = Math.sin(tx);
  for (const p of parts) for (const A of [p.pos, p.nor]) for (let v = 0; v < A.length; v += 3) {
    const x = A[v], y0 = A[v + 1], z0 = A[v + 2], y = y0 * ct - z0 * st, z = y0 * st + z0 * ct;
    A[v] = x * cs + z * sn; A[v + 1] = y; A[v + 2] = -x * sn + z * cs;
  }
  const b = bounds(parts);
  const k = length ? length / b.size[2] : height ? height / b.size[1] : max ? max / Math.max(...b.size) : 1;
  for (const p of parts) for (let v = 0; v < p.pos.length; v += 3) {
    p.pos[v] = (p.pos[v] - b.c[0]) * k; p.pos[v + 1] = (p.pos[v + 1] - b.min[1]) * k; p.pos[v + 2] = (p.pos[v + 2] - b.c[2]) * k;
  }
  return parts;
}

/** keep only referenced vertices, in order of idx */
export function compact(p, idx = p.idx) {
  const map = new Int32Array(p.pos.length / 3).fill(-1); let n = 0; const out = new Uint32Array(idx.length), order = [];
  for (let k = 0; k < idx.length; k++) { let m = map[idx[k]]; if (m < 0) { m = map[idx[k]] = n++; order.push(idx[k]); } out[k] = m; }
  const pick = (A, s) => { if (!A) return null; const B = new Float32Array(n * s); order.forEach((v, i) => { for (let j = 0; j < s; j++) B[i * s + j] = A[v * s + j]; }); return B; };
  return { ...p, pos: pick(p.pos, 3), nor: pick(p.nor, 3), uv: pick(p.uv, 2), col: pick(p.col, 3), idx: out };
}

function weld(p) {
  const seen = new Map(), remap = new Uint32Array(p.pos.length / 3), q = (A, i, s, m) => { let k = ''; if (A) for (let j = 0; j < s; j++) k += Math.round(A[i * s + j] * m) + ','; return k; };
  for (let i = 0; i < remap.length; i++) {
    const key = q(p.pos, i, 3, 2000) + q(p.nor, i, 3, 8) + q(p.uv, i, 2, 2048) + q(p.col, i, 3, 64);
    let v = seen.get(key); if (v === undefined) { seen.set(key, i); v = i; } remap[i] = v;
  }
  return compact(p, p.idx.map(i => remap[i]));
}

/** concatenate parts sharing group+material */
export function merge(parts) {
  const by = new Map();
  for (const p of parts) { const k = p.group + '\u0001' + p.mat.name; if (!by.has(k)) by.set(k, []); by.get(k).push(p); }
  return [...by.values()].map(list => {
    const nv = list.reduce((s, p) => s + p.pos.length / 3, 0), ni = list.reduce((s, p) => s + p.idx.length, 0);
    const useUv = !!(list[0].mat.raw || list[0].mat.tex), useCol = list.some(p => p.col);
    const o = { group: list[0].group, mat: list[0].mat, pos: new Float32Array(nv * 3), nor: new Float32Array(nv * 3),
      uv: useUv ? new Float32Array(nv * 2) : null, col: useCol ? new Float32Array(nv * 3).fill(1) : null, idx: new Uint32Array(ni) };
    let v = 0, i = 0;
    for (const p of list) { o.pos.set(p.pos, v * 3); o.nor.set(p.nor, v * 3); if (useUv && p.uv) o.uv.set(p.uv, v * 2); if (useCol && p.col) o.col.set(p.col, v * 3);
      for (const x of p.idx) o.idx[i++] = x + v; v += p.pos.length / 3; }
    return o;
  });
}

/** sample texture * factor into vertex colours; assigns material `target` */
export function bake(parts, target) {
  return parts.map(p => {
    const n = p.pos.length / 3, col = new Float32Array(n * 3), m = p.mat, t = m.raw;
    let avg = null; // alpha cut-outs: transparent texels take the mean opaque colour
    if (t) { avg = [0, 0, 0, 0]; for (let o = 0; o < t.data.length; o += 4) if (t.data[o + 3] > 127) { for (let k = 0; k < 3; k++) avg[k] += lin(t.data[o + k] / 255); avg[3]++; } for (let k = 0; k < 3; k++) avg[k] /= avg[3] || 1; }
    for (let i = 0; i < n; i++) {
      let r = m.color[0], g = m.color[1], b = m.color[2];
      if (t && p.uv) { const u = p.uv[i * 2] - Math.floor(p.uv[i * 2]), v = p.uv[i * 2 + 1] - Math.floor(p.uv[i * 2 + 1]);
        const o = (Math.min(t.h - 1, v * t.h | 0) * t.w + Math.min(t.w - 1, u * t.w | 0)) * 4; if (t.data[o + 3] > 127) { r *= lin(t.data[o] / 255); g *= lin(t.data[o + 1] / 255); b *= lin(t.data[o + 2] / 255); } else { r *= avg[0]; g *= avg[1]; b *= avg[2]; } }
      if (p.col) { r *= p.col[i * 3]; g *= p.col[i * 3 + 1]; b *= p.col[i * 3 + 2]; }
      col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b;
    }
    return { ...p, col, uv: null, mat: typeof target === 'function' ? target(p) : target };
  });
}

/** simplify a list of parts to ~target total triangles (budget split proportionally) */
export function simplify(parts, target, { sloppy = false } = {}) {
  parts = parts.map(weld);
  const total = triCount(parts); if (total <= target) return parts;
  let goal = target, out = parts;
  for (let pass = 0; pass < 4; pass++) {
    const ratio = goal / total;
    out = parts.map(p => {
      const t = Math.max(12, Math.floor(p.idx.length / 3 * ratio)) * 3;
      if (p.idx.length <= t) return p;
      let [ix] = MeshoptSimplifier.simplifyWithAttributes(p.idx, p.pos, 3, p.nor, 3, [0.25, 0.25, 0.25], null, t, 0.02);
      if (ix.length > t * 1.25) [ix] = MeshoptSimplifier.simplify(ix, p.pos, 3, t, 0.04, ['Prune', 'Permissive']);
      if (sloppy && ix.length > t * 1.25) { const [s] = MeshoptSimplifier.simplifySloppy(ix, p.pos, 3, null, t, 1); if (s.length >= t * 0.4) ix = s; }
      return compact(p, ix);
    }).filter(p => p.idx.length);
    const got = triCount(out); if (got <= target) break;
    goal *= target / got * 0.95;
  }
  return out;
}

async function encodeTex(raw, q = 82) {
  return sharp(raw.data, { raw: { width: raw.w, height: raw.h, channels: 4 } }).webp({ quality: q, alphaQuality: 90 }).toBuffer();
}

/** Write parts to GLB. opts.nodes: {groupName:[x,y,z] pivot}. opts.tree(doc, meshes, buffer) for custom hierarchy/animation. */
export async function write(file, parts, opts = {}) {
  parts = merge(parts);
  const doc = new Document(), buf = doc.createBuffer(), scene = doc.createScene('root'), mm = new Map(), meshes = new Map();
  const { EXTTextureWebP } = await import('@gltf-transform/extensions');
  for (const p of parts) {
    let m = mm.get(p.mat.name);
    if (!m) {
      const s = p.mat;
      m = doc.createMaterial(s.name).setBaseColorFactor(s.color).setRoughnessFactor(s.rough).setMetallicFactor(s.metal).setDoubleSided(!!s.double);
      if (s.alpha) m.setAlphaMode('BLEND'); else if (s.mask != null) m.setAlphaMode('MASK').setAlphaCutoff(s.mask);
      if (s.emissive) m.setEmissiveFactor(s.emissive);
      if (s.raw && p.uv) { doc.createExtension(EXTTextureWebP).setRequired(true);
        m.setBaseColorTexture(doc.createTexture(s.name).setImage(await encodeTex(s.raw)).setMimeType('image/webp')); }
      if (s.normal && p.uv) m.setNormalTexture(doc.createTexture(s.name + '_n').setImage(await encodeTex(s.normal, 90)).setMimeType('image/webp'));
      mm.set(p.mat.name, m);
    }
    const piv = opts.nodes?.[p.group] ?? [0, 0, 0];
    const acc = (type, arr) => doc.createAccessor().setType(type).setArray(arr).setBuffer(buf);
    const pos = Float32Array.from(p.pos, (v, i) => v - piv[i % 3]);
    const prim = doc.createPrimitive().setMaterial(m).setAttribute('POSITION', acc('VEC3', pos)).setAttribute('NORMAL', acc('VEC3', p.nor))
      .setIndices(acc('SCALAR', p.pos.length / 3 < 65535 ? Uint16Array.from(p.idx) : p.idx));
    if (p.uv && (p.mat.raw || p.mat.normal)) prim.setAttribute('TEXCOORD_0', acc('VEC2', p.uv));
    if (p.col) prim.setAttribute('COLOR_0', acc('VEC3', Uint8Array.from(p.col, v => Math.round(Math.min(1, Math.max(0, v)) * 255))).setNormalized(true));
    if (!meshes.has(p.group)) meshes.set(p.group, doc.createMesh(p.group));
    meshes.get(p.group).addPrimitive(prim);
  }
  if (opts.tree) opts.tree(doc, scene, meshes, buf);
  else for (const [name, mesh] of meshes) scene.addChild(doc.createNode(name).setMesh(mesh).setTranslation(opts.nodes?.[name] ?? [0, 0, 0]));
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE });
  await io.write(file, doc);
  return { tris: triCount(parts) | 0, bytes: fs.statSync(file).size, b: bounds(parts), materials: [...mm.keys()] };
}

/** split listed parts into 4 wheel groups by quadrant; returns pivots */
export function splitWheels(parts, isWheel) {
  const wheels = parts.filter(isWheel), rest = parts.filter(p => !isWheel(p)); if (!wheels.length) return { parts, nodes: {}, names: [] };
  const all = bounds(wheels), out = [], names = ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr'];
  names.forEach((name, q) => {
    for (const p of wheels) {
      const keep = [];
      for (let k = 0; k < p.idx.length; k += 3) {
        let x = 0, z = 0; for (let j = 0; j < 3; j++) { x += p.pos[p.idx[k + j] * 3]; z += p.pos[p.idx[k + j] * 3 + 2]; }
        const Q = (z / 3 < all.c[2] ? 0 : 2) + (x / 3 < all.c[0] ? 0 : 1);
        if (Q === q) keep.push(p.idx[k], p.idx[k + 1], p.idx[k + 2]);
      }
      if (keep.length) out.push({ ...compact(p, Uint32Array.from(keep)), group: name });
    }
  });
  const nodes = {}; for (const n of names) { const g = out.filter(p => p.group === n); if (g.length) nodes[n] = bounds(g).c; }
  return { parts: rest.concat(out), nodes, names: Object.keys(nodes) };
}
