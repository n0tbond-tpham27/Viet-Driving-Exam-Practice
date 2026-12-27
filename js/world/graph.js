// LaneGraph: runtime queries over the lanes of a compiled map (tools/build_map.py). Pure logic, node-importable.
const TAU = Math.PI * 2;
const wrap = a => { a %= TAU; return a > Math.PI ? a - TAU : a < -Math.PI ? a + TAU : a; };
const CELL = 12, KEEP = 3; // KEEP: metres beyond the lane edge that locate() still reports (onRoad=false past the carriageway)

export class LaneGraph {
  constructor(map) {
    this.map = map;
    this.lanes = new Map(); this.list = [];
    this.roads = new Map(); this.junctions = new Map(); this.groups = new Map(); // groupId -> {junction, group, lanes:[approach lanes], connectors:[..]}
    for (const r of map.roads || []) this.roads.set(r.id, r);
    for (const j of map.junctions || []) { this.junctions.set(j.id, j); if (j.signal) for (const g of j.signal.groups) this.groups.set(g.id, { junction: j, group: g, lanes: [], connectors: [] }); }
    let nseg = 0;
    for (const l of map.lanes || []) {
      const n = l.pts.length, cum = new Float64Array(n);
      for (let i = 1; i < n; i++) cum[i] = cum[i - 1] + Math.hypot(l.pts[i][0] - l.pts[i - 1][0], l.pts[i][1] - l.pts[i - 1][1]);
      l.cum = cum; l.length = cum[n - 1]; l.i = this.list.length; l.roadRef = l.road != null ? this.roads.get(l.road) || null : null;
      this.lanes.set(l.id, l); this.list.push(l); nseg += n - 1;
      const g = l.group != null && this.groups.get(l.group); if (g) (l.junction != null ? g.connectors : g.lanes).push(l.id);
    }
    // flat segments
    const S = this.seg = new Float64Array(nseg * 6), SL = this.segLane = new Int32Array(nseg), SI = this.segIdx = new Int32Array(nseg);
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, k = 0;
    for (const l of this.list) for (let i = 0; i + 1 < l.pts.length; i++, k++) {
      const a = l.pts[i], b = l.pts[i + 1], L = l.cum[i + 1] - l.cum[i] || 1e-6;
      S.set([a[0], a[1], (b[0] - a[0]) / L, (b[1] - a[1]) / L, L, Math.atan2(-(b[0] - a[0]), -(b[1] - a[1]))], k * 6); SL[k] = l.i; SI[k] = i;
      x0 = Math.min(x0, a[0], b[0]); x1 = Math.max(x1, a[0], b[0]); z0 = Math.min(z0, a[1], b[1]); z1 = Math.max(z1, a[1], b[1]);
    }
    if (!nseg) { x0 = z0 = 0; x1 = z1 = 1; }
    this.x0 = x0 - 10; this.z0 = z0 - 10; this.w = Math.ceil((x1 + 10 - this.x0) / CELL) + 1; this.h = Math.ceil((z1 + 10 - this.z0) / CELL) + 1;
    // hash: every cell lists the segments whose lane band (+KEEP) can touch it
    const count = new Int32Array(this.w * this.h + 1), visit = fn => {
      for (let s = 0; s < nseg; s++) {
        const o = s * 6, m = this.list[SL[s]].width / 2 + KEEP, ax = S[o], az = S[o + 1], bx = ax + S[o + 2] * S[o + 4], bz = az + S[o + 3] * S[o + 4];
        const cx0 = Math.floor((Math.min(ax, bx) - m - this.x0) / CELL), cx1 = Math.floor((Math.max(ax, bx) + m - this.x0) / CELL), cz0 = Math.floor((Math.min(az, bz) - m - this.z0) / CELL), cz1 = Math.floor((Math.max(az, bz) + m - this.z0) / CELL);
        for (let cz = Math.max(cz0, 0); cz <= Math.min(cz1, this.h - 1); cz++) for (let cx = Math.max(cx0, 0); cx <= Math.min(cx1, this.w - 1); cx++) {
          const px = this.x0 + (cx + .5) * CELL - ax, pz = this.z0 + (cz + .5) * CELL - az, t = Math.max(0, Math.min(S[o + 4], px * S[o + 2] + pz * S[o + 3]));
          if (Math.hypot(px - t * S[o + 2], pz - t * S[o + 3]) <= m + CELL * .7072) fn(cz * this.w + cx, s);
        }
      }
    };
    visit(c => { count[c + 1]++; });
    for (let i = 1; i < count.length; i++) count[i] += count[i - 1];
    this.cellStart = count; const fill = count.slice(), items = this.items = new Int32Array(count[count.length - 1]);
    visit((c, s) => { items[fill[c]++] = s; });
    // junction polygon hash
    this.jcells = new Map();
    for (const j of this.junctions.values()) {
      if (!j.poly || j.poly.length < 3) continue;
      let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const p of j.poly) { a = Math.min(a, p[0]); b = Math.min(b, p[1]); c = Math.max(c, p[0]); d = Math.max(d, p[1]); }
      for (let cx = Math.floor(a / 32); cx <= Math.floor(c / 32); cx++) for (let cz = Math.floor(b / 32); cz <= Math.floor(d / 32); cz++) { const key = cx * 100003 + cz, v = this.jcells.get(key); v ? v.push(j) : this.jcells.set(key, [j]); }
    }
    // stop positions as arc length
    for (const l of this.list) l.stopS = l.stop ? this.project(l, (l.stop[0] + l.stop[2]) / 2, (l.stop[1] + l.stop[3]) / 2).s : null;
    this._g = null;
  }

  lane(id) { return this.lanes.get(id) || null; }

  /** closest point of a lane: {s, lateral(+right), dist} */
  project(l, x, z) {
    let best = 1e18, s = 0, lat = 0; const P = l.pts, C = l.cum;
    for (let i = 0; i + 1 < P.length; i++) {
      const L = C[i + 1] - C[i] || 1e-6, dx = (P[i + 1][0] - P[i][0]) / L, dz = (P[i + 1][1] - P[i][1]) / L, px = x - P[i][0], pz = z - P[i][1];
      const t = Math.max(0, Math.min(L, px * dx + pz * dz)), ex = px - t * dx, ez = pz - t * dz, d = ex * ex + ez * ez;
      if (d < best) { best = d; s = C[i] + t; lat = pz * dx - px * dz; }
    }
    return { s, lateral: lat, dist: Math.sqrt(best) };
  }

  /** Which lane is (x,z,yaw) in? On a road the position decides (so driving on the wrong side reports wrongWay);
   *  inside a junction, where connectors overlap, heading and hintLaneId decide. Pass `out` to avoid allocation. */
  locate(x, z, yaw = 0, hintLaneId = null, out = null) {
    const cx = Math.floor((x - this.x0) / CELL), cz = Math.floor((z - this.z0) / CELL);
    if (cx < 0 || cz < 0 || cx >= this.w || cz >= this.h) return null;
    const c = cz * this.w + cx, S = this.seg, hint = hintLaneId != null ? this.lanes.get(hintLaneId) : null;
    let bs = 1e9, bl = -1, bk = 0, bt = 0, blat = 0, bd = 0, rs = 1e9, rk = -1;
    for (let q = this.cellStart[c], e = this.cellStart[c + 1]; q < e; q++) {
      const k = this.items[q], o = k * 6, dx = S[o + 2], dz = S[o + 3], px = x - S[o], pz = z - S[o + 1], L = S[o + 4];
      const u = px * dx + pz * dz, t = u < 0 ? 0 : u > L ? L : u, ex = px - t * dx, ez = pz - t * dz, d = Math.sqrt(ex * ex + ez * ez), l = this.list[this.segLane[k]], hw = l.width / 2;
      if (d > hw + KEEP) continue;
      const over = Math.max(0, d - hw), he = Math.abs(wrap(yaw - S[o + 5]));
      let sc = d + over * 4;
      if (l.junction != null) sc += he * 3.2 + .4; else sc += he > 1.57 ? .05 : 0;
      if (l.edge && l.road == null) sc += 3;
      if (u < -.01 || u > L + .01) sc += .3 * Math.abs(u - t); // beyond the segment ends
      if (hint) { if (hint === l) sc -= .6; else if (hint.next.includes(l.id)) sc -= .25; }
      if (l.road != null && d <= hw + .3 && u >= -.05 && u <= L + .05 && sc < rs) { rs = sc; rk = k; }
      if (sc < bs) { bs = sc; bl = l.i; bk = k; bt = t; blat = pz * dx - px * dz; bd = d; }
    }
    if (bl < 0) return null;
    // a connector may only win over a road lane inside its junction (keeps wrong-way detection sharp near stop lines)
    if (rk >= 0 && rk !== bk && this.list[bl].junction != null && this.junctionAt(x, z) === null) {
      const o = rk * 6, px = x - S[o], pz = z - S[o + 1], u = px * S[o + 2] + pz * S[o + 3]; bk = rk; bl = this.segLane[rk]; bt = u < 0 ? 0 : u > S[o + 4] ? S[o + 4] : u; blat = pz * S[o + 2] - px * S[o + 3]; bd = Math.abs(blat);
    }
    const l = this.list[bl], r = out || {}, herr = wrap(yaw - S[bk * 6 + 5]);
    r.lane = l; r.laneId = l.id; r.s = l.cum[this.segIdx[bk]] + bt; r.lateral = blat; r.headingErr = herr;
    r.junction = l.junction; r.road = l.road; r.onRoad = bd <= l.width / 2 + .6 || this.junctionAt(x, z) !== null;
    r.wrongWay = l.junction == null ? Math.abs(herr) > 1.75 && l.road != null : !!l.ring && Math.abs(herr) > 1.75;
    r.distToStop = l.stopS != null ? l.stopS - r.s : Infinity;
    return r;
  }

  pointAt(laneId, s, out = {}) {
    const l = typeof laneId === 'object' ? laneId : this.lanes.get(laneId); if (!l) return null;
    const C = l.cum, P = l.pts; let a = 0, b = C.length - 1; s = s < 0 ? 0 : s > l.length ? l.length : s;
    while (b - a > 1) { const m = (a + b) >> 1; if (C[m] <= s) a = m; else b = m; }
    const L = C[b] - C[a] || 1e-6, t = (s - C[a]) / L, dx = P[b][0] - P[a][0], dz = P[b][1] - P[a][1];
    out.x = P[a][0] + dx * t; out.z = P[a][1] + dz * t;
    // heading blended across vertices so followers turn smoothly
    let yaw = Math.atan2(-dx, -dz);
    if (t > .5 && b + 1 < P.length) yaw += wrap(Math.atan2(-(P[b + 1][0] - P[b][0]), -(P[b + 1][1] - P[b][1])) - yaw) * (t - .5);
    else if (t < .5 && a > 0) yaw += wrap(Math.atan2(-(P[a][0] - P[a - 1][0]), -(P[a][1] - P[a - 1][1])) - yaw) * (.5 - t);
    out.yaw = wrap(yaw); return out;
  }

  /** unique lanes whose band comes within r of the point */
  lanesNear(x, z, r = 10, out = []) {
    out.length = 0; const seen = this._seen || (this._seen = new Int32Array(this.list.length)), mark = this._mark = (this._mark || 0) + 1, S = this.seg;
    const c0 = Math.max(0, Math.floor((x - r - this.x0) / CELL)), c1 = Math.min(this.w - 1, Math.floor((x + r - this.x0) / CELL)), d0 = Math.max(0, Math.floor((z - r - this.z0) / CELL)), d1 = Math.min(this.h - 1, Math.floor((z + r - this.z0) / CELL));
    for (let cz = d0; cz <= d1; cz++) for (let cx = c0; cx <= c1; cx++) for (let c = cz * this.w + cx, q = this.cellStart[c], e = this.cellStart[c + 1]; q < e; q++) {
      const k = this.items[q], li = this.segLane[k]; if (seen[li] === mark) continue;
      const o = k * 6, px = x - S[o], pz = z - S[o + 1], t = Math.max(0, Math.min(S[o + 4], px * S[o + 2] + pz * S[o + 3]));
      if (Math.hypot(px - t * S[o + 2], pz - t * S[o + 3]) <= r + this.list[li].width / 2) { seen[li] = mark; out.push(this.list[li]); }
    }
    return out;
  }

  /** nearest drivable road lane, heading-compatible if yaw is given. {lane,s,lateral,dist,x,z,yaw}|null */
  nearestLane(x, z, yaw = null, { roadOnly = true, kind = null } = {}) {
    for (let r = 8; r <= 400; r *= 2) {
      let best = null;
      for (const l of this.lanesNear(x, z, r)) {
        if ((roadOnly && l.road == null) || l.edge && l.road == null || (kind === 'car' && l.kind === 'moto')) continue;
        const p = this.project(l, x, z); let sc = p.dist;
        if (yaw != null) sc += Math.abs(wrap(yaw - this.pointAt(l, p.s, TMP).yaw)) > 1.57 ? 25 : 0;
        if (!best || sc < best.sc) best = { sc, lane: l, s: p.s, lateral: p.lateral, dist: p.dist };
      }
      if (best && best.sc <= r) { const q = this.pointAt(best.lane, best.s, {}); return { lane: best.lane, s: best.s, lateral: best.lateral, dist: best.dist, x: q.x, z: q.z, yaw: q.yaw }; }
    }
    return null;
  }

  /** time-based A*. Consecutive ids are either successor lanes or same-direction neighbours (lane change).
   *  opts: {kind:'car' (avoid moto lanes) , avoidUturn} . Returns [] when unreachable. */
  route(from, to, opts = {}) {
    const A = this.lanes.get(from), B = this.lanes.get(to); if (!A || !B) return []; if (A === B) return [from];
    const n = this.list.length; if (!this._g) { this._g = new Float64Array(n); this._p = new Int32Array(n); this._st = new Int32Array(n); this._rm = 0; }
    const g = this._g, p = this._p, st = this._st, m = ++this._rm, bx = B.pts[0][0], bz = B.pts[0][1], heap = new Heap(), car = (opts.kind || 'car') === 'car', V = 28;
    const h = l => { const q = l.pts[l.pts.length - 1]; return Math.hypot(q[0] - bx, q[1] - bz) / V; };
    const relax = (u, l, c) => { const v = l.i, d = g[u] + c; if (st[v] !== m || d < g[v] - 1e-9) { st[v] = m; g[v] = d; p[v] = u; heap.push(d + (l === B ? 0 : h(l)), v); } };
    st[A.i] = m; g[A.i] = 0; p[A.i] = -1; heap.push(0, A.i);
    while (heap.n) {
      const u = heap.pop(), l = this.list[u]; if (u === B.i) break; if (heap.k > g[u] + (l === B ? 0 : h(l)) + 1e-6) continue;
      const own = l.length / Math.max(3, l.speed / 3.6 * (l.junction != null ? .5 : .85));
      for (const id of l.next) { const q = this.lanes.get(id); if (!q) continue; let c = own; if (q.edge && q.junction == null) c += 90; if (l.respawn === id) c += 600; if (q.turn === 'uturn') c += opts.avoidUturn ? 200 : 15; else if (q.turn === 'left') c += 5; else if (q.turn === 'right') c += 2; if (car && q.kind === 'moto' && q.junction == null) c += 60; relax(u, q, c); }
      if (l.road != null && l.length > 12) for (const id of [l.left, l.right]) { const q = id != null && this.lanes.get(id); if (q) relax(u, q, 1.5 + (car && q.kind === 'moto' ? 60 : 0)); }
    }
    if (st[B.i] !== m) return [];
    const r = []; for (let u = B.i; u >= 0; u = p[u]) r.push(this.list[u].id); return r.reverse();
  }

  speedLimitAt(laneId) { const l = this.lanes.get(laneId); return l ? l.speed : 50; }

  junctionAt(x, z) {
    const v = this.jcells.get(Math.floor(x / 32) * 100003 + Math.floor(z / 32)); if (!v) return null;
    for (const j of v) { let c = false; const P = j.poly; for (let i = 0, k = P.length - 1; i < P.length; k = i++) if ((P[i][1] > z) !== (P[k][1] > z) && x < (P[k][0] - P[i][0]) * (z - P[i][1]) / (P[k][1] - P[i][1]) + P[i][0]) c = !c; if (c) return j; }
    return null;
  }

  /** {junction, school, urban, expressway} — urban = built-up area (khu đông dân cư) */
  zoneAt(x, z, out = {}) {
    out.junction = this.junctionAt(x, z); out.school = false;
    for (const q of this.map.zones || []) if (q.kind === 'school' && Math.hypot(x - q.x, z - q.z) < q.r) { out.school = true; break; }
    const L = this.locate(x, z, 0, null, TMP2), cls = L && L.lane.roadRef ? L.lane.roadRef.cls : ''; out.expressway = cls.startsWith('motorway'); out.urban = !out.expressway; return out;
  }
}
const TMP = {}, TMP2 = {};
class Heap {
  constructor() { this.K = []; this.V = []; this.n = 0; this.k = 0; }
  push(k, v) { let i = this.n++; const K = this.K, V = this.V; while (i > 0) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }
  pop() { const K = this.K, V = this.V, r = V[0]; this.k = K[0]; const n = --this.n, k = K[n], v = V[n]; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; } if (n) { K[i] = k; V[i] = v; } return r; }
}
export default LaneGraph;
