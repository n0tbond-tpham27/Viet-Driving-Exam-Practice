// Route planning on lanes, turn-by-turn guidance and the on-road ribbon.
// planRoute(graph,from{lane,s},to{lane,s}) -> {legs,length,points,cum,man}   (pure logic)
// nearestLane match: findAhead(graph,from,pred,min,max) -> {lane,dist,legs}
// class Nav(ctx): setTargets([{lane,s,onReach?}]) / goTo / clear / update(dt); HUD fields: turn,dist,text,textVi,street,route,remaining,change('left'|'right' lane change due)
import * as THREE from 'three';
import { geoOf, lenOf, laneAt, project, wrap, clamp, yawOf } from '../rules/geo.js';

const TURN_COST = { left: 45, right: 12, uturn: 160, through: 0 };
class Heap { constructor() { this.a = []; } get size() { return this.a.length; }
  push(k, v) { const a = this.a; let i = a.length; a.push([k, v]); while (i) { const p = (i - 1) >> 1; if (a[p][0] <= a[i][0]) break; [a[p], a[i]] = [a[i], a[p]]; i = p; } }
  pop() { const a = this.a, r = a[0], x = a.pop(); if (a.length) { a[0] = x; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1][0] < a[c][0]) c++; if (a[i][0] <= a[c][0]) break; [a[i], a[c]] = [a[c], a[i]]; i = c; } } return r; } }

const L = (g, id) => (id == null ? null : typeof id === 'object' ? id : g.lanes.get(id) || null);
export const isCarLane = (l) => l && l.kind !== 'moto' && l.kind !== 'shoulder' && !(l.edge && l.junction == null && l.road == null);

/** Dijkstra from a position. accept(lane, distToLaneStart, lateral) -> true ends the search. Returns {legs:[{lane,via:'start'|'next'|'side'}], dist} */
export function search(graph, from, accept, { max = 12000, avoid } = {}) {
  const start = L(graph, from.lane); if (!start) return null;
  const best = new Map(), prev = new Map(), H = new Heap(), done = new Set(), S = Symbol('s');
  const len = (l) => lenOf(l);
  const relax = (l, d, m, p, via) => { if (!isCarLane(l) || avoid?.(l)) return; const b = best.get(l.id); if (b === undefined || d < b.d - 1e-6) { best.set(l.id, { d, m }); prev.set(l.id, { p, via }); H.push(d, l.id); } };
  const expand = (l, d, m, rem, key) => {
    for (const n of l.next || []) { const q = n === l.respawn ? null : L(graph, n); if (q) relax(q, d + rem + (TURN_COST[q.turn] || 0), m + rem, key, 'next'); }
    if (l.junction == null && rem > 12) for (const n of [l.left, l.right]) { const q = L(graph, n); if (q) relax(q, d + (rem > 80 ? 25 : rem > 45 ? 120 : 700), m, key, 'side'); }
  };
  expand(start, 0, 0, Math.max(0, len(start) - from.s), S);
  const sideOff = Math.min(1, from.s / Math.max(1, len(start)));
  while (H.size) {
    const [d, id] = H.pop(); if (done.has(id)) continue; const b = best.get(id); if (d > b.d + 1e-6) continue; done.add(id); if (b.m > max) break;
    const l = L(graph, id);
    // lanes reached sideways from the start lane keep the start's progress
    let k = id, side = false; while (prev.get(k)?.via === 'side') { k = prev.get(k).p; side = true; if (k === S) break; } const f0 = k === S && side ? sideOff : 0;
    if (accept(l, b.m, f0 * len(l))) { const legs = []; let c = id; while (c !== S) { const q = prev.get(c); legs.unshift({ lane: L(graph, c), via: q.via }); c = q.p; } legs.unshift({ lane: start, via: 'start' }); return { legs, dist: b.m, s0: f0 * len(l) }; }
    expand(l, d, b.m, len(l) * (1 - f0), id);
  }
  return null;
}

export function planRoute(graph, from, to, opt) {
  const a = L(graph, from.lane), b = L(graph, to.lane); if (!a || !b) return null;
  if (a === b && to.s >= from.s - .5) return makeRoute(graph, [{ lane: a, via: 'start' }], from.s, to.s);
  const r = search(graph, from, (l, d, s0) => l === b && s0 <= to.s + 1, opt); return r && makeRoute(graph, r.legs, from.s, to.s);
}

/** legs -> drivable polyline + manoeuvres */
export function makeRoute(graph, legs, s0, s1) {
  const points = [], cum = [], spans = [], changes = []; let total = 0; const P = {}, Q = {};
  const push = (x, z) => { const n = points.length; if (n) { const d = Math.hypot(x - points[n - 1][0], z - points[n - 1][1]); if (d < .3) return; total += d; } points.push([x, z]); cum.push(total); };
  for (let i = 0; i < legs.length;) {
    let j = i; while (j + 1 < legs.length && legs[j + 1].via === 'side') j++;
    const grp = legs.slice(i, j + 1).map((l) => l.lane), k = grp.length, len0 = lenOf(grp[0]), last = grp[k - 1];
    const u0 = i === 0 ? clamp(s0 / len0, 0, 1) : 0, u1 = j === legs.length - 1 ? clamp(s1 / lenOf(last), 0, 1) : 1, span = Math.max(0, u1 - u0) * len0, n = Math.max(1, Math.ceil(span / 2.5)), at = total;
    const use = k > 1 ? Math.max(span * .5, span - (grp[0].stop || last.stop ? 38 : 10)) : 0, w = Math.min(45, use * .85 / Math.max(1, k - 1)), lead = Math.min(use * .1, 25); // finish before the solid line at the junction
    for (let c = 0; c < k - 1; c++) changes.push({ a: at + lead + c * w, b: at + lead + (c + 1) * w, dir: grp[c].left === grp[c + 1].id ? 'left' : 'right' });
    for (let q = 0; q <= n; q++) {
      const u = u0 + (u1 - u0) * q / n; let g = 0;
      if (k > 1) { const d = (u - u0) * len0; for (let c = 0; c < k - 1; c++) { const t = clamp((d - lead - c * w) / w, 0, 1); g += t * t * (3 - 2 * t); } }
      const e = Math.min(k - 1, Math.floor(g)), f = g - e; laneAt(grp[e], u * lenOf(grp[e]), P);
      if (f > .001 && e < k - 1) { laneAt(grp[e + 1], u * lenOf(grp[e + 1]), Q); push(P.x + (Q.x - P.x) * f, P.z + (Q.z - P.z) * f); } else push(P.x, P.z);
    }
    spans.push({ lanes: grp, a: at, b: total }); i = j + 1;
  }
  return { legs, points, cum, length: total, spans, changes, man: manoeuvres(graph, spans), end: { lane: legs[legs.length - 1].lane, s: s1 } };
}

/** junction records by id, needed for roundabout exits */
export function bindJunctions(graph, map) { return (graph.junctionsById = new Map((map?.junctions || []).map((j) => [j.id, j]))); }
function dirAt(lane, end) { return laneAt(lane, end ? lenOf(lane) : 0, {}).yaw; }
function spanYaw(sp) { const q = sp.lanes[0]; let y = 0, last = laneAt(q, 0, {}).yaw; for (let t = 1; t <= 6; t++) { const w = laneAt(q, lenOf(q) * t / 6, {}).yaw; y += wrap(w - last); last = w; } return y; }
function manoeuvres(graph, spans) {
  const out = [], J = graph.junctionsById || bindJunctions(graph, graph.map);
  for (let i = 0; i < spans.length; i++) {
    const l = spans[i].lanes[0]; if (l.junction == null) continue;
    let j = i + 1, rb = !!J.get(l.junction)?.roundabout, sum = spanYaw(spans[i]); const isJ = (q) => q && q.lanes[0].junction != null, kind = (y) => (Math.abs(y) < .55 ? 0 : y > 0 ? 1 : -1);
    // junctions that belong together (dual carriageways): one instruction, unless they are two separate turns
    for (;;) { let k = j; if (spans[k] && !isJ(spans[k]) && spans[k].b - spans[k].a < 28) k++; const q = spans[k]; if (!isJ(q)) break; const y = spanYaw(q), r2 = !!J.get(q.lanes[0].junction)?.roundabout, a = kind(sum), b = kind(y); if (rb !== r2 || (!rb && a && b && !(a === 1 && b === 1 && sum + y > 2.4))) break; if (k > j && !rb && !(a || b)) break; sum += y; j = k + 1; }
    const before = spans[i - 1], after = spans[j], y0 = before ? dirAt(before.lanes[before.lanes.length - 1], true) : dirAt(l, false), y1 = after ? dirAt(after.lanes[0], false) : dirAt(spans[j - 1].lanes[0], true);
    // unwrap through the path so a U-turn is not mistaken for straight on
    let y = 0, last = y0; for (let k = i; k < j; k++) { const q = spans[k].lanes[0]; for (let t = 0; t <= 6; t++) { const w = laneAt(q, lenOf(q) * t / 6, {}).yaw; y += wrap(w - last); last = w; } } y += wrap(y1 - last);
    const d = Math.abs(y); let type = d < .55 ? 'straight' : y > 2.4 ? 'uturn' : y > 0 ? 'left' : 'right';
    if (type !== 'uturn' && l.turn === 'through' && j === i + 1) type = 'straight';
    const m = { a: spans[i].a, b: spans[j - 1].b, type, yaw: y, junction: l.junction, road: after?.lanes[0].road ?? null, lane: l.id };
    if (rb) { m.type = 'rb'; m.exit = exitNumber(graph, J.get(l.junction), l, after?.lanes[0]); m.uturn = d > 2.4; }
    out.push(m); i = j - 1;
  }
  return out;
}
function exitNumber(graph, j, inLane, outLane) {
  if (!j || !outLane) return 1; const ang = (l, e) => { const p = laneAt(l, e ? lenOf(l) : 0, {}); return Math.atan2(-(p.z - j.z), p.x - j.x); }, a0 = ang(inLane, false), ex = new Map();
  for (const l of graph.lanes.values()) if (l.junction == null && l.road != null && isCarLane(l) && (l.prev || []).some((p) => { const q = L(graph, p); return q && q.junction === j.id; })) { const d = ((ang(l, false) - a0) % 6.2832 + 6.2832) % 6.2832; const k = l.road + ':' + l.dir; if (!ex.has(k) || ex.get(k) > d) ex.set(k, d); }
  const mine = ex.get(outLane.road + ':' + outLane.dir) ?? 0; let n = 0; for (const d of ex.values()) if (d <= mine + 1e-6 && d > .15) n++; return clamp(n, 1, 6);
}

const EN = { left: 'Turn left', right: 'Turn right', straight: 'Go straight on', uturn: 'Make a U-turn', arrive: 'Destination' };
const VI = { left: 'Rẽ trái', right: 'Rẽ phải', straight: 'Đi thẳng', uturn: 'Quay đầu xe', arrive: 'Điểm đến' };
const ORD = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth'], ORDV = ['', 'nhất', 'hai', 'ba', 'tư', 'năm', 'sáu'];
const SAY = { left: ['Turn left.', 'Rẽ trái.'], right: ['Turn right.', 'Rẽ phải.'], straight: ['Go straight ahead.', 'Đi thẳng.'], uturn: ['Make a U-turn.', 'Quay đầu xe.'], in50: ['In fifty metres.', 'Còn năm mươi mét.'], in100: ['In one hundred metres.', 'Còn một trăm mét.'], in200: ['In two hundred metres.', 'Còn hai trăm mét.'], in500: ['In five hundred metres.', 'Còn năm trăm mét.'], arrived: ['You have arrived.', 'Bạn đã đến nơi.'], recalc: ['Recalculating.', 'Đang tính lại đường đi.'] };
for (let i = 1; i < 5; i++) SAY['rb' + i] = [`At the roundabout, take the ${ORD[i]} exit.`, `Tại vòng xuyến, đi theo lối ra thứ ${ORDV[i]}.`];

export class Nav {
  constructor(ctx, { voice = true, ribbon = true, straight = false } = {}) { this.ctx = ctx; this.voice = voice; this.sayStraight = straight; this.targets = []; this.plan = null; this.clearFields(); this.lane = null; if (ribbon && ctx.scene) this.ribbon = new Ribbon(ctx); }
  clearFields() { this.turn = null; this.dist = null; this.text = null; this.textVi = null; this.street = null; this.route = null; this.remaining = 0; this.i = 0; this.s = 0; this.off = 0; this.said = new Set(); }
  get graph() { return this.ctx.world?.graph; }
  roadName(id) { const g = this.graph; if (this._rg !== g) { this._rg = g; this._r = new Map(((this.ctx.world?.map || g?.map)?.roads || []).map((r) => [r.id, r])); } return this._r.get(id)?.name || null; }
  here() { const p = this.ctx.player?.state, g = this.graph; if (!p || !g) return null; const l = g.locate(p.x, p.z, p.yaw, this.lane); let lane = l && L(g, l.lane), s = l?.s ?? 0;
    if (!lane || l.wrongWay) { const n = g.nearestLane?.(p.x, p.z, p.yaw), q = n && L(g, n.lane ?? n); if (!q) return null; lane = q; s = n.s ?? project(q, p.x, p.z).s; }
    if (!isCarLane(lane)) { for (let k = L(g, lane.left); k; k = L(g, k.left)) if (isCarLane(k)) { s = project(k, p.x, p.z).s; lane = k; break; } }
    this.lane = lane.id; return { lane, s }; }
  goTo(t) { return this.setTargets([t]); }
  /** ordered targets {lane,s,onReach?}; the ribbon runs through all of them. Returns false when no legal route exists. */
  setTargets(list) { this.targets = list.slice(); this.clearFields(); return this._plan(false); }
  clear() { this.targets = []; this.plan = null; this.clearFields(); this.ribbon?.hide(); }
  dispose() { this.clear(); this.ribbon?.dispose(); }
  _plan(re) {
    const h = this.here(), g = this.graph; if (!h || !this.targets.length) return false;
    if (!g.junctionsById) bindJunctions(g, this.ctx.world?.map || g.map);
    const legsR = []; let from = h; for (const t of this.targets) { const r = planRoute(g, from, t); if (!r) { if (!legsR.length) { this.plan = null; this.route = null; return false; } break; } legsR.push(r); from = { lane: r.end.lane, s: t.s }; }
    const pts = [], cum = [], man = [], changes = []; let off = 0; this.ends = [];
    for (const r of legsR) { for (let i = pts.length ? 1 : 0; i < r.points.length; i++) { pts.push(r.points[i]); cum.push(off + r.cum[i]); } for (const m of r.man) { const q = man[man.length - 1]; if (q && q.lane === m.lane && off + m.a - q.a < 60) continue; man.push({ ...m, a: m.a + off, b: m.b + off }); } for (const c of r.changes) changes.push({ ...c, a: c.a + off, b: c.b + off }); off += r.length; this.ends.push(off); }
    // a target inside a junction splits its manoeuvre: judge it on the joined polyline
    this.plan = { points: pts, cum, man, changes, length: off }; this.route = pts; this.i = 0; this.s = 0; this.off = 0; this.said.clear(); this.ribbon?.setPath(pts, cum);
    if (re) { this.reroutes = (this.reroutes || 0) + 1; this._say('recalc'); this.ctx.bus?.emit('nav:reroute', { n: this.reroutes }); }
    return true;
  }
  _say(k, pr = 2) { if (!this.voice || !SAY[k]) return; const vi = (this.ctx.settings?.get?.('hints') || 'both') !== 'en'; this.ctx.bus?.emit('say', { id: `nav.${vi ? 'vi' : 'en'}.${k}`, text: SAY[k][vi ? 1 : 0], en: SAY[k][0], lang: vi ? 'vi' : 'en', priority: pr }); }
  update(dt) {
    const p = this.ctx.player?.state, R = this.plan; if (!p || !R || R.points.length < 2) return;
    this.acc = (this.acc || 0) + dt; if (this.acc < .08) return; dt = this.acc; this.acc = 0;
    // progress along the polyline
    let bd = 1e9, bi = this.i, bt = 0; const P = R.points;
    for (let i = Math.max(0, this.i - 6); i < Math.min(P.length - 1, this.i + 45); i++) { const ax = P[i][0], az = P[i][1], dx = P[i + 1][0] - ax, dz = P[i + 1][1] - az, q = dx * dx + dz * dz || 1, t = clamp(((p.x - ax) * dx + (p.z - az) * dz) / q, 0, 1), d = Math.hypot(p.x - ax - dx * t, p.z - az - dz * t) + Math.abs(i - this.i) * .02; if (d < bd) { bd = d; bi = i; bt = t; } }
    this.i = bi; this.s = R.cum[bi] + (R.cum[bi + 1] - R.cum[bi]) * bt; this.remaining = Math.max(0, R.length - this.s); this.offset = bd;
    const hx = P[bi + 1][0] - P[bi][0], hz = P[bi + 1][1] - P[bi][1], back = Math.cos(yawOf(hx, hz) - p.yaw) < -.3 && p.speed > 1;
    this.off = bd > 11 || (back && bd > 2) ? this.off + dt : 0;
    if (this.off > 1.4 && this.remaining > 15) { this.off = -3; if (!this._plan(true)) this.off = -8; return; }
    while (this.targets.length && this.ends.length && this.s >= this.ends[0] - (this.targets[0].early ?? 2)) { const t = this.targets.shift(); this.ends.shift(); t.onReach?.(t); if (this.plan !== R) return; if (!this.targets.length) { this._final(); return; } }
    this._guide(p, R); this.ribbon?.update(dt, this.s);
  }
  _final() { this.turn = 'arrive'; this.dist = 0; this.text = EN.arrive; this.textVi = VI.arrive; this.ribbon?.hide(); this.plan = null; this.route = null; }
  _guide(p, R) {
    let m = null; for (const q of R.man) if (q.b > this.s + 1 && (q.type !== 'straight' || this.sayStraight)) { m = q; break; }
    const end = !m || m.a > R.length - 1; const d = end ? this.remaining : Math.max(0, m.a - this.s), type = end ? 'arrive' : m.type;
    this.dist = d; this.turn = type === 'rb' ? (m.uturn ? 'uturn' : m.yaw > .55 ? 'left' : m.yaw < -.55 ? 'right' : 'straight') : type; this.kind = type; this.exit = m?.exit; this.next = m;
    this.change = null; for (const c of R.changes) if (c.b > this.s && c.a - this.s < Math.max(35, p.speed * 4) && (!m || c.a < m.a)) { this.change = c.dir; break; }
    const st = end ? null : this.roadName(m.road); this.street = st;
    if (this._for !== m || this._ty !== type || this._ch !== this.change) { this._for = m; this._ty = type; this._ch = this.change; const into = st && type !== 'straight' ? ` into ${st}` : ''; this.text = type === 'rb' ? `Roundabout: ${ORD[m.exit]} exit${into}` : EN[type] + into; this.textVi = type === 'rb' ? `Vòng xuyến: lối ra thứ ${ORDV[m.exit]}` : VI[type] + (st && !end ? ` vào ${st}` : ''); if (this.change) { this.text = `${this.change === 'left' ? 'Left' : 'Right'} lane, then: ${this.text.toLowerCase().replace(/ into .*/, '')}`; this.textVi = `Chuyển làn ${this.change === 'left' ? 'trái' : 'phải'}, sau đó: ${this.textVi.toLowerCase().replace(/ vào .*/, '')}`; } }
    if (end) { if (d < 8 && !this.said.has('arr')) { this.said.add('arr'); this._say('arrived'); } return; }
    const key = type === 'rb' ? 'rb' + Math.min(4, m.exit) : type, near = Math.max(38, p.speed * 4);
    const once = (tag, f) => { const k = tag + m.a; if (!this.said.has(k)) { this.said.add(k); f(); } };
    if (d < near) once('now', () => { this.said.add('far' + m.a); this._say(key, 3); });
    else for (const [D, k] of [[100, 'in100'], [200, 'in200'], [500, 'in500']]) if (d <= D && d > D * .72 && D > near * 1.5) { once(k, () => { this._say(k); this._say(key); }); break; }
  }
}

/** Chevron ribbon on the road, 90 m ahead of the car. Geometry is preallocated. */
export class Ribbon {
  constructor(ctx, { width = .8, ahead = 90, color = 0x2fb4ff } = {}) {
    this.ctx = ctx; this.N = 46; this.step = ahead / (this.N - 1); this.w = width; const n = this.N;
    const g = this.geo = new THREE.BufferGeometry(); this.pos = new Float32Array(n * 6); this.uv = new Float32Array(n * 4); this.col = new Float32Array(n * 8).fill(1); const idx = [];
    for (let i = 0; i < n; i++) { const a = Math.min(1, i / 4) * Math.min(1, (n - 1 - i) / 12); this.col[i * 8 + 3] = this.col[i * 8 + 7] = a * .85; if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 4)); g.setIndex(idx);
    const S = 32, d = new Uint8Array(S * S * 4); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const e = Math.abs(x - S / 2 + .5) / S, v = ((y / S - e * 1.1) % 1 + 1) % 1, on = v < .42, k = (y * S + x) * 4; d[k] = d[k + 1] = d[k + 2] = 255; d[k + 3] = on ? 255 : 70; }
    this.tex = new THREE.DataTexture(d, S, S); this.tex.wrapS = this.tex.wrapT = THREE.RepeatWrapping; this.tex.magFilter = THREE.LinearFilter; this.tex.minFilter = THREE.LinearMipmapLinearFilter; this.tex.generateMipmaps = true; this.tex.needsUpdate = true;
    this.mat = new THREE.MeshBasicMaterial({ color, map: this.tex, transparent: true, vertexColors: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide, fog: true });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.visible = false; this.mesh.name = 'nav-ribbon'; this.mesh.userData.noReflect = true; ctx.scene.add(this.mesh); this.t = 0;
  }
  setPath(p, cum) { this.p = p; this.c = cum; this.k = 0; }
  hide() { this.p = null; this.mesh.visible = false; }
  update(dt, s) {
    const P = this.p, C = this.c; if (!P || P.length < 2) { this.mesh.visible = false; return; }
    const on = !this.mute && this.ctx.settings?.get?.('navRibbon') !== false; this.mesh.visible = on; if (!on) return;
    let k = Math.max(0, (this.k || 0) - 8); const W = this.ctx.world, end = C[C.length - 1];
    for (let i = 0; i < this.N; i++) {
      const d = Math.min(end, s + 4 + i * this.step); while (k < C.length - 2 && C[k + 1] < d) k++; if (i === 0) this.k = k;
      const L = C[k + 1] - C[k] || 1, t = clamp((d - C[k]) / L, 0, 1), dx = (P[k + 1][0] - P[k][0]) / L, dz = (P[k + 1][1] - P[k][1]) / L, x = P[k][0] + (P[k + 1][0] - P[k][0]) * t, z = P[k][1] + (P[k + 1][1] - P[k][1]) * t, y = (W?.groundHeight?.(x, z) || 0) + .035, h = this.w / 2, o = i * 6;
      this.pos[o] = x + dz * h; this.pos[o + 1] = y; this.pos[o + 2] = z - dx * h; this.pos[o + 3] = x - dz * h; this.pos[o + 4] = y; this.pos[o + 5] = z + dx * h;
      const u = i * 4; this.uv[u] = 0; this.uv[u + 2] = 1; this.uv[u + 1] = this.uv[u + 3] = -d / 1.6;
    }
    this.geo.attributes.position.needsUpdate = this.geo.attributes.uv.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.geo.dispose(); this.mat.dispose(); this.tex.dispose(); }
}
