// Vietnamese road signs (QCVN 41:2024): textures, DOM images, instanced 3D signs and street-name plates.
import * as THREE from 'three';
import { CATALOG, getSign } from './catalog.js';
import { signArt, laneBoardArt } from './svg.js';

const BASE = new URL('../../assets/signs/', import.meta.url).href;
const VALUED = { 'P.127': 50, 'P.127a': 50, 'DP.134': 50, 'R.306': 30, 'R.307': 30 };
const LANES_DEMO = 'left|through|through;right';
const svgUrl = (svg) => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
const PLACEHOLDER = svgUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100"><circle cx="50" cy="50" r="46" fill="#ccc" stroke="#888" stroke-width="6"/><text x="50" y="66" font-size="46" text-anchor="middle" font-family="sans-serif">?</text></svg>');

/** file / atlas key, e.g. 'P.127_60' */
export function signKey(code, value) {
  if (!(code in VALUED)) return code;
  const v = Math.round(+value) || VALUED[code];
  return v === VALUED[code] ? code : `${code}_${v}`;
}
const KNOWN_VALUES = new Set([30, 40, 50, 60, 70, 80, 90, 100, 120]);
export function signUrl(code, value) {
  if (code === 'R.411') return svgUrl(laneBoardArt(typeof value === 'string' ? value : LANES_DEMO).svg);
  const art = signArt(code, value);
  if (!art) return PLACEHOLDER;
  if (code in VALUED && value != null && !KNOWN_VALUES.has(Math.round(+value))) return svgUrl(art.svg);
  return BASE + signKey(code, value) + '.webp';
}
/** <img> for UI. Safe to call unbound. For R.411 pass 'left|through;right' as value. */
export function signDom(code, value) {
  const img = document.createElement('img');
  img.className = 'sign-img';
  img.alt = img.title = getSign(code) ? `${code} ${getSign(code).nameVi}` : String(code);
  img.onerror = () => { img.onerror = null; const a = signArt(code, value); img.src = a ? svgUrl(a.svg) : PLACEHOLDER; };
  img.src = signUrl(code, value);
  return img;
}

/** Retroreflection, shared by every sign face. uRetro = headlight return, uGlow = faint ambient lift at night. */
export const retroUniforms = { uRetro: { value: 0 }, uGlow: { value: 0 } };

function retroMaterial(map, instancedRect) {
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.42, metalness: 0, alphaTest: 0.5 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, retroUniforms);
    if (instancedRect) s.vertexShader = 'attribute vec4 aRect;\n' + s.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = aRect.xy + uv * aRect.zw;');
    s.fragmentShader = 'uniform float uRetro; uniform float uGlow;\n' + s.fragmentShader.replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      { float rd = length(vViewPosition); float rf = clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);
        totalEmissiveRadiance += diffuseColor.rgb * (uGlow + uRetro * rf * rf / (1.0 + rd * rd / 3600.0)); }`);
  };
  m.customProgramCacheKey = () => 'sign-retro' + (instancedRect ? '-i' : '');
  return m;
}

// outlines in artwork pixels (256 grid); must match svg.js
const OUTLINE = {
  triangle: [128, 6, 142, 15, 252, 206, 238, 229, 18, 229, 4, 206, 114, 15],
  'triangle-down': [128, 230, 114, 221, 4, 30, 18, 7, 238, 7, 252, 30, 142, 221],
  octagon: [75, 1, 181, 1, 255, 75, 255, 181, 181, 255, 75, 255, 1, 181, 1, 75],
  diamond: [128, 2, 254, 128, 128, 254, 2, 128],
};
/** unit (1x1, centred, facing +Z) face geometry for a catalog shape */
export function faceGeometry(shape) {
  if (shape === 'disc') return new THREE.CircleGeometry(0.496, 32);
  const o = OUTLINE[shape];
  if (!o) return new THREE.PlaneGeometry(1, 1);
  const pts = [];
  for (let i = 0; i < o.length; i += 2) pts.push(new THREE.Vector2(o[i] / 256 - 0.5, 0.5 - o[i + 1] / 256));
  const g = new THREE.ShapeGeometry(new THREE.Shape(pts));
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) + 0.5, p.getY(i) + 0.5);
  return g;
}
/** QCVN red/white banded post, unit height, base at y=0 */
function postGeometry(r, banded) {
  const g = new THREE.CylinderGeometry(r, r, 1, 8, 10, false).toNonIndexed();
  g.translate(0, 0.5, 0);
  const p = g.attributes.position, col = new Float32Array(p.count * 3), c = new THREE.Color();
  for (let i = 0; i < p.count; i += 3) {
    const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, band = Math.min(9, Math.floor(y * 10));
    c.set(banded ? (band % 2 ? '#c8252b' : '#e8e8e4') : '#9aa0a6');
    for (let k = 0; k < 3; k++) c.toArray(col, (i + k) * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _UP = new THREE.Vector3(0, 1, 0);
const matrixAt = (x, y, z, rotY, sx, sy, sz) => _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(_UP, rotY), _s.set(sx, sy, sz));

function instanced(geo, mat, items, name) {
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  items.forEach((it, i) => mesh.setMatrixAt(i, matrixAt(it.x, it.y, it.z, it.rot, it.sx, it.sy, it.sz ?? 1)));
  mesh.name = name;
  mesh.computeBoundingSphere();
  mesh.matrixAutoUpdate = false;
  return mesh;
}

export class SignLibrary {
  constructor(ctx = {}) {
    this.ctx = ctx;
    this.atlas = null;
    this.entries = null;
    this.atlasSize = 4096;
    this.uniforms = retroUniforms;
    this.ready = null;
    this._owned = [];
  }

  init() { return (this.ready ||= this._load()); }

  async _load() {
    if (typeof document === 'undefined') return;
    try {
      const meta = await (await fetch(BASE + 'atlas.json')).json();
      const tex = await new THREE.TextureLoader().loadAsync(BASE + 'atlas.webp');
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = Math.min(8, this.ctx.renderer?.capabilities.getMaxAnisotropy?.() || 8);
      this.atlas = tex; this.entries = meta.entries; this.atlasSize = meta.size;
    } catch (e) { console.warn('signs: atlas missing', e); }
  }

  dom(code, value) { return signDom(code, value); }
  url(code, value) { return signUrl(code, value); }
  info(code) { return getSign(code); }

  /** atlas rectangle in texture UV space (flipY), or null */
  faceUV(code, value) {
    const r = this.entries?.[signKey(code, value)] || this.entries?.[code];
    if (!r) return null;
    const S = this.atlasSize, [x, y, w, h] = r;
    return { u0: x / S, v0: 1 - (y + h) / S, u1: (x + w) / S, v1: 1 - y / S, aspect: w / h };
  }

  _light() {
    const e = this.ctx.env, st = this.ctx.player?.state;
    const t = this.ctx.settings?.get?.('time');
    const night = e?.isNight ? 1 : t === 'dusk' ? 0.45 : 0;
    retroUniforms.uRetro.value = st?.highBeam ? 1.9 * night : st?.lowBeam ? 1.25 * night : 0;
    retroUniforms.uGlow.value = 0.05 * night;
  }
  update() { this._light(); }

  _keep(...o) { this._owned.push(...o); return o[0]; }

  /** list: map.signs [{code,value?,text?,sub?,x,z,yaw,y?,overhead?}] -> THREE.Group */
  buildInstanced(list = []) {
    const group = new THREE.Group();
    group.name = 'signs';
    const faces = {}, posts = [], poles = [], arms = [], boards = [], unknown = new Set();
    const ground = (x, z) => this.ctx.world?.groundHeight?.(x, z) ?? 0.15;
    const addFace = (info, value, x, y, z, rot) => {
      const uv = this.faceUV(info.code, value);
      if (!uv && this.entries) return 0;
      // artwork cell is square for shaped signs; plates keep their own aspect
      const w = info.size, h = uv ? w / uv.aspect : w;
      (faces[info.shape] ||= []).push({ x, y, z, rot, sx: w, sy: h, uv });
      return h;
    };
    for (const s of list) {
      const info = CATALOG[s.code];
      if (!info || (s.code !== 'R.411' && !signArt(s.code, s.value))) { unknown.add(s.code); continue; }
      const yaw = s.yaw || 0, rot = yaw + Math.PI, base = s.y ?? ground(s.x, s.z);
      const fx = -Math.sin(yaw), fz = -Math.cos(yaw);      // face normal
      const rx = Math.cos(yaw), rz = -Math.sin(yaw);       // towards the carriageway (driver's left)
      if (s.code === 'R.411' || s.overhead) {
        const art = s.code === 'R.411' ? laneBoardArt(s.text || LANES_DEMO) : signArt(s.code, s.value);
        const h = 1.2, w = h * art.w / art.h, off = w / 2 + 1.0, cy = base + 5.5;
        posts.push({ x: s.x, y: base, z: s.z, rot, sx: 1, sy: 6.2, sz: 1 });
        arms.push({ x: s.x + rx * (off + w / 2) / 2, y: base + 6.1, z: s.z + rz * (off + w / 2) / 2, rot, sx: off + w / 2, sy: 1, sz: 1 });
        const bx = s.x + rx * off + fx * 0.12, bz = s.z + rz * off + fz * 0.12;
        if (s.code === 'R.411') boards.push({ x: bx, y: cy, z: bz, rot, sx: w, sy: h, svg: art.svg, key: s.text || LANES_DEMO, aspect: art.w / art.h });
        else addFace({ ...info, size: w }, s.value, bx, cy, bz, rot);
        continue;
      }
      const sq = info.shape === 'rect' ? null : info.size;
      const uv = this.faceUV(s.code, s.value);
      const h = sq ?? (uv ? info.size / uv.aspect : info.size);
      const cy = base + 2.05 + h / 2, ox = s.x + fx * 0.045, oz = s.z + fz * 0.045;
      addFace(info, s.value, ox, cy, oz, rot);
      poles.push({ x: s.x, y: base, z: s.z, rot, sx: 1, sy: cy - base + h * 0.25, sz: 1 });
      const sub = s.sub && CATALOG[s.sub];
      if (sub) { const su = this.faceUV(sub.code), sh = su ? sub.size / su.aspect : sub.size; addFace(sub, null, ox, cy - h / 2 - sh / 2 - 0.02, oz, rot); }
    }
    if (unknown.size) console.warn('signs: no artwork for', [...unknown].join(' '));

    const poleMat = this._keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.2 }));
    const backMat = this._keep(new THREE.MeshStandardMaterial({ color: 0x8b9096, roughness: 0.5, metalness: 0.55, side: THREE.BackSide, map: this.atlas, alphaTest: 0.5 }));
    // back: grey, clipped by the same artwork alpha
    backMat.onBeforeCompile = (sh) => {
      sh.vertexShader = 'attribute vec4 aRect;\n' + sh.vertexShader.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = aRect.xy + uv * aRect.zw;\n#endif');
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#ifdef USE_MAP\nif (texture2D(map, vMapUv).a < 0.5) discard;\n#endif');
    };
    backMat.customProgramCacheKey = () => 'sign-back';
    const faceMat = this._keep(this.atlas ? retroMaterial(this.atlas, true) : new THREE.MeshStandardMaterial({ color: 0xdddddd }));

    for (const [shape, items] of Object.entries(faces)) {
      const geo = this._keep(faceGeometry(shape));
      const rect = new Float32Array(items.length * 4);
      items.forEach((it, i) => { const u = it.uv; if (u) rect.set([u.u0, u.v0, u.u1 - u.u0, u.v1 - u.v0], i * 4); });
      geo.setAttribute('aRect', new THREE.InstancedBufferAttribute(rect, 4));
      const front = instanced(geo, faceMat, items, 'sign-face-' + shape);
      front.onBeforeRender = () => this._light();
      front.castShadow = true;
      group.add(front, instanced(geo, backMat, items, 'sign-back-' + shape));
    }
    if (poles.length) { const m = instanced(this._keep(postGeometry(0.038, true)), poleMat, poles, 'sign-poles'); m.castShadow = true; group.add(m); }
    if (posts.length) {
      const m = instanced(this._keep(postGeometry(0.11, false)), poleMat, posts, 'sign-gantry-posts'); m.castShadow = true;
      const armGeo = this._keep(new THREE.BoxGeometry(1, 0.12, 0.12));
      const armMat = this._keep(new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.5, metalness: 0.5 }));
      group.add(m, instanced(armGeo, armMat, arms, 'sign-gantry-arms'));
    }
    if (boards.length) group.add(...this._boards(boards));
    return group;
  }

  /** canvas texture atlas helper: cells are cw x ch, drawn by paint(g, key, x, y) */
  _pages(keys, cw, ch, paint) {
    const size = 2048, cols = size / cw, per = cols * (size / ch), where = new Map(), pages = [];
    keys.forEach((key, i) => {
      const n = i % per;
      if (n === 0) {
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = Math.min(size, Math.ceil(Math.min(per, keys.length - i) / cols) * ch);
        const tex = this._keep(new THREE.CanvasTexture(canvas));
        tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
        pages.push({ canvas, tex, g: canvas.getContext('2d') });
      }
      const pg = pages[pages.length - 1], x = (n % cols) * cw, y = Math.floor(n / cols) * ch;
      paint(pg, key, x, y);
      where.set(key, { page: pages.length - 1, x, y });
    });
    return { pages, where };
  }

  _quads(pages, where, items, cellRect, name) {
    return pages.map((pg, p) => {
      const mine = items.filter((it) => where.get(it.key).page === p);
      const geo = this._keep(new THREE.PlaneGeometry(1, 1));
      const rect = new Float32Array(mine.length * 4);
      mine.forEach((it, i) => {
        const c = where.get(it.key), [w, h] = cellRect(it), W = pg.canvas.width, H = pg.canvas.height;
        rect.set([c.x / W, 1 - (c.y + h) / H, w / W, h / H], i * 4);
      });
      geo.setAttribute('aRect', new THREE.InstancedBufferAttribute(rect, 4));
      const m = instanced(geo, this._keep(retroMaterial(pg.tex, true)), mine, `${name}-${p}`);
      m.onBeforeRender = () => this._light();
      return m;
    });
  }

  _boards(items) {
    if (typeof document === 'undefined') return [];
    const svgs = new Map(items.map((it) => [it.key, it]));
    const fit = (it) => { const w = Math.min(512, 256 * it.aspect); return [w, w / it.aspect]; };
    const { pages, where } = this._pages([...svgs.keys()], 512, 256, (pg, key, x, y) => {
      const it = svgs.get(key), [w, h] = fit(it), img = new Image();
      img.onload = () => { pg.g.drawImage(img, x, y, w, h); pg.tex.needsUpdate = true; };
      img.src = svgUrl(it.svg);
    });
    const front = this._quads(pages, where, items, fit, 'sign-lanes');
    const backMat = this._keep(new THREE.MeshStandardMaterial({ color: 0x8b9096, roughness: 0.5, metalness: 0.55 }));
    const geo = this._keep(new THREE.PlaneGeometry(1, 1));
    front.push(instanced(geo, backMat, items.map((it) => ({ ...it, rot: it.rot + Math.PI })), 'sign-lanes-back'));
    return front;
  }

  /** list: [{text,x,z,yaw,y?}] blue HCMC-style street-name plates, readable from both sides */
  streetPlates(list = []) {
    const group = new THREE.Group();
    group.name = 'street-plates';
    if (!list.length || typeof document === 'undefined') return group;
    const names = [...new Set(list.map((p) => p.text))];
    const { pages, where } = this._pages(names, 512, 128, (pg, text, x, y) => {
      const g = pg.g, up = String(text).toLocaleUpperCase('vi');
      const label = /^(ĐƯỜNG|PHỐ|ĐẠI LỘ|CẦU|HẺM|QUỐC LỘ|TỈNH LỘ|HẦM|CÔNG TRƯỜNG|BẾN) /.test(up) ? up : 'ĐƯỜNG ' + up;
      g.fillStyle = '#fff'; g.fillRect(x, y, 512, 128);
      g.fillStyle = '#0b50a0'; g.fillRect(x + 8, y + 8, 496, 112);
      g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle';
      let size = 58;
      do { g.font = `700 ${size}px "Roboto Condensed","Arial Narrow",Arial,sans-serif`; size -= 2; } while (g.measureText(label).width > 468 && size > 24);
      g.fillText(label, x + 256, y + 68, 468);
    });
    const faces = [], poles = [];
    for (const p of list) {
      const base = p.y ?? this.ctx.world?.groundHeight?.(p.x, p.z) ?? 0.15;
      const yaw = p.yaw || 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
      for (const side of [1, -1]) faces.push({ key: p.text, x: p.x + fx * 0.012 * side, y: base + 2.75, z: p.z + fz * 0.012 * side, rot: yaw + (side > 0 ? Math.PI : 0), sx: 1.2, sy: 0.3 });
      poles.push({ x: p.x, y: base, z: p.z, rot: yaw, sx: 1, sy: 2.6, sz: 1 });
    }
    const poleMat = this._keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.4 }));
    group.add(...this._quads(pages, where, faces, () => [512, 128], 'street-plate'), instanced(this._keep(postGeometry(0.03, false)), poleMat, poles, 'street-plate-poles'));
    return group;
  }

  dispose() {
    for (const o of this._owned) o.dispose();
    this._owned.length = 0;
    this.atlas?.dispose();
    this.atlas = this.entries = this.ready = null;
  }
}
