// Turns "drive to the next signalled left turn, then a kerb spot" into lanes on whatever map is loaded.
// Pure logic. MapIndex(graph,map) caches features; resolveCourse(index, mission) -> {start:{lane,s,x,z,yaw}, anchors:[{id,lane,s,x,z,yaw,dist,want}], length} | {error}
import { lenOf, laneAt, project, polyDist, Grid } from '../rules/geo.js';
import { search, isCarLane } from './nav.js';

export const hash = (s) => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
export const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const re = (x) => (x == null ? null : x instanceof RegExp ? x : new RegExp(x, 'i'));

export class MapIndex {
  constructor(graph, map) {
    this.g = graph; this.map = map; this.lanes = [...graph.lanes.values()]; this.roads = new Map((map.roads || []).map((r) => [r.id, r])); this.juncs = new Map((map.junctions || []).map((j) => [j.id, j]));
    this.gl = new Grid(20); for (const l of this.lanes) if (l.junction == null) for (let i = 1; i < l.pts.length; i++) this.gl.add(l, l.pts[i - 1][0] - 9, l.pts[i - 1][1] - 9, l.pts[i][0] + 9, l.pts[i][1] + 9);
    // zebra positions per lane
    this.zebra = new Map(); for (const c of map.crossings || []) { let x = 0, z = 0; for (const p of c.poly) { x += p[0] / c.poly.length; z += p[1] / c.poly.length; } for (const l of new Set(this.gl.at(x, z))) if (l.road === c.road) { const q = project(l, x, z), P = laneAt(l, q.s), len = lenOf(l); if (q.s > 6 && q.s < len - .5 && polyDist(c.poly, P.x, P.z) < 1) { if (!this.zebra.has(l.id)) this.zebra.set(l.id, []); this.zebra.get(l.id).push(q.s); } } }
    // signs seen from each lane, and turns they ban
    this.signs = new Map(); this.banned = new Set();
    for (const s of map.signs || []) for (const l of new Set(this.gl.at(s.x, s.z))) {
      const q = project(l, s.x, s.z), P = laneAt(l, q.s); if (q.d > 11 || Math.cos(P.yaw - s.yaw) > -.7) continue;
      if (!this.signs.has(l.id)) this.signs.set(l.id, []); this.signs.get(l.id).push({ code: s.code, value: s.value, s: q.s, sign: s });
      const t = /^P\.(123a|124c|103c)$/.test(s.code) ? ['left'] : /^P\.(123b|124d|103b)$/.test(s.code) ? ['right'] : /^P\.124[ab]$/.test(s.code) ? ['uturn'] : null;
      if (t && lenOf(l) - q.s < 60) for (const n of l.next || []) if (t.includes(graph.lanes.get(n)?.turn)) this.banned.add(n);
    }
    this.avoid = (l) => this.banned.has(l.id);
    this.noStop = new Set(); for (const [id, a] of this.signs) if (a.some((x) => /^P\.13[01]/.test(x.code))) { const l = graph.lanes.get(id); if (l.road != null) this.noStop.add(l.road + ':' + l.dir); }
    this.bus = new Grid(30); for (const p of map.pois || []) if (/bus/.test(p.kind)) this.bus.add(p, p.x - 20, p.z - 20, p.x + 20, p.z + 20);
  }
  approaches(c) { const o = []; for (const p of c.prev || []) { const l = this.g.lanes.get(p); if (l) o.push(l); } return o; }
  control(l) { const j = this.juncs.get(l.junction); if (!j) return null; if (l.group != null || this.approaches(l).some((a) => a.group != null)) return 'signal'; return j.roundabout ? 'roundabout' : j.control === 'signal' ? 'signal' : j.control; }
  /** matcher(lane) -> s on that lane or null */
  matcher(q) {
    const name = re(q.road), names = (l) => { const r = this.roads.get(l.road); return r && (!name || name.test(r.name || '')) && (!q.cls || [].concat(q.cls).includes(r.cls)) && (!q.speed || (l.speed >= q.speed[0] && l.speed <= q.speed[1])) && (!q.lanes || l.n >= q.lanes) && (q.oneway == null || !!r.oneway === q.oneway) && (q.divided == null || !!r.divided === q.divided) && !r.bridge; };
    const w = q.want;
    if (['left', 'right', 'through', 'uturn', 'roundabout', 'junction'].includes(w)) return (l) => {
      if (l.junction == null || this.banned.has(l.id)) return null; const j = this.juncs.get(l.junction); if (!j || lenOf(l) < (w === 'right' ? 4 : 5)) return null;
      if (w === 'roundabout') { if (!j.roundabout || lenOf(l) < 12) return null; } else if (j.roundabout || (w !== 'junction' && l.turn !== w)) return null;
      if (q.control && ![].concat(q.control).includes(this.control(l))) return null;
      if (q.yields && !(l.yields?.length)) return null;
      if (q.minor && !(l.yields?.length && this.control(l) === 'priority')) return null;
      if ((q.road || q.cls || q.speed || q.lanes) && !(l.next || []).some((n) => { const r = this.g.lanes.get(n); return r && r.junction == null && names(r); })) return null;
      if (q.from && !this.approaches(l).some((a) => re(q.from).test(this.roads.get(a.road)?.name || ''))) return null;
      if (q.fromLanes && !this.approaches(l).some((a) => a.n >= q.fromLanes)) return null;
      return lenOf(l);
    };
    if (w === 'zebra') return (l) => { if (l.junction != null || !names(l)) return null; const z = this.zebra.get(l.id); if (!z) return null; if (q.unsignalled && l.group != null) return null; return z[z.length - 1]; };
    if (w === 'stopline') return (l) => (l.junction == null && l.group != null && l.stop && names(l) && lenOf(l) > 25 ? project(l, (l.stop[0] + l.stop[2]) / 2, (l.stop[1] + l.stop[3]) / 2).s : null);
    if (w === 'sign') { const c = re(q.code); return (l) => { if (l.junction != null || !names(l)) return null; const a = (this.signs.get(l.id) || []).find((x) => c.test(x.code) && (q.value == null || +x.value === q.value) && x.s > 4); return a ? Math.max(3, a.s) : null; }; }
    if (w === 'spot') return (l) => {
      const n = lenOf(l); if (l.edge || l.junction != null || n < (q.len || 46) || !names(l) || l.right != null || l.speed > 60) return null; const r = this.roads.get(l.road); if (/trunk|motorway|link/.test(r.cls) || this.noStop.has(l.road + ':' + l.dir)) return null;
      const Z = this.zebra.get(l.id) || []; for (const f of [.5, .4, .6, .7, .3]) { const s = n * f; if (s < 18 || n - s < 18 || Z.some((z) => Math.abs(z - s) < 13)) continue; const p = laneAt(l, s); if (this.bus.at(p.x, p.z).some((b) => Math.hypot(b.x - p.x, b.z - p.z) < 18)) continue; return s; } return null; };
    if (w === 'road') return (l) => { const n = lenOf(l); if ((l.edge && n < 400) || l.junction != null || n < (q.len || 30) || !names(l) || (q.kerb && l.right != null)) return null; return Math.min(n - 2, Math.max(q.at ?? 25, 2)); };
    return () => null;
  }
  ahead(from, q, opt = {}) {
    const m = this.matcher(q), min = q.min ?? 40, max = q.max ?? 2600; let s = null;
    if (q.same) { const l = from.lane, v = m(l); if (v != null && v - from.s >= min && v - from.s <= max) { const P = laneAt(l, v, {}); return { lane: l, s: v, x: P.x, z: P.z, yaw: P.yaw, dist: v - from.s, legs: [{ lane: l, via: 'start' }] }; } } // further along the same long lane
    const r = search(this.g, from, (l, d, s0) => { const v = m(l); if (v == null || v < s0 - .5 || d + v - s0 < min || d + v - s0 > max || opt.used?.has(l.junction ?? 'r' + l.id)) return false; s = v; return true; }, { max: max + 200, avoid: this.avoid });
    if (!r) return null; const lane = r.legs[r.legs.length - 1].lane, P = laneAt(lane, s, {}); return { lane, s, x: P.x, z: P.z, yaw: P.yaw, dist: r.dist + s - r.s0, legs: r.legs };
  }
}

/** pick a start and chain the wanted features. Several starts are scored: total length near the target, optional features kept. */
export function resolveCourse(ix, mission, { tries = 36 } = {}) {
  const spec = mission.course || [], st = mission.start || {}, R = rng(hash(mission.id) + (mission.seed || 0)), m = ix.matcher({ want: 'road', len: 45, at: 12, ...st });
  const cand = []; for (const l of ix.lanes) if (isCarLane(l) && (l.right == null || ix.g.lanes.get(l.right)?.kind === 'moto') && m(l) != null && !l.edge && (l.next || []).length) cand.push(l);
  if (!cand.length) return { error: 'no start for ' + JSON.stringify(st) };
  for (let i = cand.length - 1; i > 0; i--) { const j = Math.floor(R() * (i + 1)); [cand[i], cand[j]] = [cand[j], cand[i]]; }
  let best = null, err = ''; const goal = mission.length || 900;
  for (const l of cand.slice(0, tries)) {
    const s0 = Math.min(12, lenOf(l) * .3), P = laneAt(l, s0, {}), start = { lane: l, s: s0, x: P.x, z: P.z, yaw: P.yaw }; let from = start, tot = 0, drop = 0, ok = true; const anchors = [], used = new Set();
    for (const q of spec) { const a = ix.ahead(from, q, { used }); if (!a) { if (q.optional) { drop++; continue; } ok = false; err = `no ${q.want} (${q.id}) from ${ix.roads.get(l.road)?.name}`; break; } used.add(a.lane.junction ?? 'r' + a.lane.id); tot += a.dist; anchors.push({ ...a, id: q.id, want: q.want, at: tot, q }); from = a; }
    if (!ok) continue; const cost = Math.abs(tot - goal) + drop * 600 + (tot > goal * 1.6 ? 1500 : 0); if (!best || cost < best.cost) best = { cost, start, anchors, length: tot, dropped: drop }; if (cost < goal * .15) break;
  }
  return best || { error: err };
}
/** random kerbside destination 500-1500 m away for free driving */
export function randomDestination(ix, from, R = Math.random, near = 450, far = 1500) {
  const want = near + R() * (far - near), road = '.'; // named streets only: "head for Lê Văn Lương" is an instruction, a nameless alley is not
  return ix.ahead(from, { want: 'spot', road, min: want, max: want + 1200 }) || ix.ahead(from, { want: 'spot', road, min: 120, max: 4000 }) || ix.ahead(from, { want: 'road', road, min: 80, max: 4000, len: 30 });
}
