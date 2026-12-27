// node tools/test_graph.mjs [mapId ...]   — structural tests of data/maps/*.json + LaneGraph
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { LaneGraph } from '../js/world/graph.js';
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data/maps');
const ids = process.argv.slice(2).length ? process.argv.slice(2) : JSON.parse(fs.readFileSync(dir + '/index.json')).map(m => m.id);
let fail = 0; const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), deg = 180 / Math.PI;
for (const id of ids) {
  const file = `${dir}/${id}.json`, raw = fs.readFileSync(file, 'utf8'), map = JSON.parse(raw), t0 = performance.now(), g = new LaneGraph(map), L = g.list, bt = performance.now() - t0;
  console.log(`\n== ${id}: ${(raw.length / 1e6).toFixed(2)} MB, ${L.length} lanes, ${map.junctions.length} junctions, build ${bt.toFixed(0)} ms`);
  const ok = (n, c, info = '') => { console.log(`${c ? 'ok  ' : 'FAIL'} ${n} ${info}`); if (!c) fail++; };
  const ex = (a, n = 6) => a.length ? `${a.length} e.g. ${a.slice(0, n).join(' ')}` : '';
  ok('size ≤ 6 MB', Buffer.byteLength(raw) <= 6e6 * 1.0486);
  ok('no NaN/null coordinates', !/NaN|Infinity/.test(raw) && L.every(l => l.pts.length > 1 && l.pts.every(p => p.length === 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]))));
  ok('ids resolve', L.every(l => [...l.next, ...l.prev, ...l.yields, l.left, l.right].every(q => q == null || g.lanes.has(q))));
  ok('every lane has next & prev', L.every(l => l.next.length && l.prev.length), ex(L.filter(l => !l.next.length || !l.prev.length).map(l => l.id)));
  // SCC (next + lane changes), iterative Tarjan
  const idx = new Int32Array(L.length).fill(-1), low = new Int32Array(L.length), on = new Uint8Array(L.length), S = []; let ci = 0, big = 0;
  const adj = L.map(l => [...l.next, l.left, l.right].filter(q => q != null).map(q => g.lanes.get(q).i));
  for (let r = 0; r < L.length; r++) { if (idx[r] >= 0) continue; const st = [[r, 0]]; while (st.length) { const f = st[st.length - 1], u = f[0]; if (f[1] === 0) { idx[u] = low[u] = ci++; S.push(u); on[u] = 1; } if (f[1] < adj[u].length) { const v = adj[u][f[1]++]; if (idx[v] < 0) st.push([v, 0]); else if (on[v]) low[u] = Math.min(low[u], idx[v]); } else { if (low[u] === idx[u]) { let c = 0, v; do { v = S.pop(); on[v] = 0; c++; } while (v !== u); big = Math.max(big, c); } st.pop(); if (st.length) { const q = st[st.length - 1][0]; low[q] = Math.min(low[q], low[u]); } } } }
  ok('largest SCC ≥ 95 %', big / L.length >= .95, (big / L.length * 100).toFixed(1) + '%');
  // continuity
  const gap = [], jump = [], inner = [], yawEnd = l => { const p = l.pts, n = p.length; return Math.atan2(p[n - 2][0] - p[n - 1][0], p[n - 2][1] - p[n - 1][1]); }, yaw0 = l => Math.atan2(l.pts[0][0] - l.pts[1][0], l.pts[0][1] - l.pts[1][1]);
  for (const l of L) {
    for (const q of l.next) { if (l.respawn === q) continue; const m = g.lanes.get(q), a = l.pts[l.pts.length - 1], b = m.pts[0]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) > .3) gap.push(`${l.id}>${q}`); if (Math.abs(wrap(yawEnd(l) - yaw0(m))) * deg > 15) jump.push(`${l.id}>${q}`); }
    for (let i = 2; i < l.pts.length; i++) { const [a, b, c] = [l.pts[i - 2], l.pts[i - 1], l.pts[i]]; if (Math.abs(wrap(Math.atan2(b[0] - a[0], b[1] - a[1]) - Math.atan2(c[0] - b[0], c[1] - b[1]))) * deg > 25) { inner.push(l.id); break; } }
  }
  ok('gaps < 0.3 m', !gap.length, ex(gap)); ok('heading jumps < 15°', !jump.length, ex(jump)); ok('no kinks > 25° inside a lane', !inner.length, ex(inner));
  // right-hand traffic: on two-way roads each lane lies right of the centreline; neighbours ordered
  const rh = [], nb = [];
  for (const l of L) { if (l.road == null) continue; const r = l.roadRef; if (!r.oneway && l.length > 3) { const p = g.pointAt(l, l.length / 2, {}), c = { pts: r.pts, cum: r.pts.reduce((a, q, i) => (a.push(i ? a[i - 1] + Math.hypot(q[0] - r.pts[i - 1][0], q[1] - r.pts[i - 1][1]) : 0), a), []) }, q = g.project(c, p.x, p.z); if (q.lateral * l.dir < .5) rh.push(l.id); }
    if (l.left != null) { const m = g.lanes.get(l.left), p = g.pointAt(m, m.length / 2, {}), q = g.project(l, p.x, p.z); if (!(q.lateral < -1) || m.right !== l.id || m.idx !== l.idx + 1) nb.push(l.id); } }
  ok('right-hand side', !rh.length, ex(rh)); ok('neighbour order', !nb.length, ex(nb));
  // signals: conflicting connectors never green together unless same approach / yield relation inside one approach
  let conf = [], checked = 0; const byJ = new Map(); for (const l of L) if (l.junction != null) (byJ.get(l.junction) || byJ.set(l.junction, []).get(l.junction)).push(l);
  const dist = (a, b) => { let m = 1e9; for (let i = 0; i + 1 < a.pts.length; i++) for (let k = 0; k + 1 < b.pts.length; k++) { const [p, q] = [a.pts[i], a.pts[i + 1]], [r, s] = [b.pts[k], b.pts[k + 1]]; const d = (q[0] - p[0]) * (s[1] - r[1]) - (q[1] - p[1]) * (s[0] - r[0]); if (d) { const t = ((r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0])) / d, u = ((r[0] - p[0]) * (q[1] - p[1]) - (r[1] - p[1]) * (q[0] - p[0])) / d; if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0; } m = Math.min(m, Math.hypot(p[0] - r[0], p[1] - r[1]), Math.hypot(q[0] - s[0], q[1] - s[1])); } return m; };
  const noGroup = [];
  for (const j of map.junctions) { if (!j.signal) continue; const G = new Map(j.signal.groups.map(q => [q.id, q])), C = byJ.get(j.id) || [];
    for (const l of C) if (!G.has(l.group)) noGroup.push(l.id);
    for (let i = 0; i < C.length; i++) for (let k = i + 1; k < C.length; k++) { const a = C[i], b = C[k]; if (a.group === b.group || a.prev[0] === b.prev[0]) continue; const A = G.get(a.group), B = G.get(b.group); if (!A || !B) continue; const together = A.green[0] < B.green[1] + B.yellow && B.green[0] < A.green[1] + A.yellow; if (!together) continue; checked++; if (g.lanes.get(a.prev[0]).road === g.lanes.get(b.prev[0]).road && g.lanes.get(a.prev[0]).dir === g.lanes.get(b.prev[0]).dir) continue; if (a.next[0] === b.next[0] || dist(a, b) < 1.4) conf.push(`j${j.id}:${a.id}x${b.id}`); } }
  ok('signal lanes have groups', !noGroup.length, ex(noGroup)); ok('no conflicting greens', !conf.length, `${checked} simultaneous pairs ${ex(conf)}`);
  ok('approach lanes of signals have stop+group', map.junctions.every(j => !j.signal || (byJ.get(j.id) || []).every(l => { const f = g.lanes.get(l.prev[0]); return f.group != null && (f.stop || f.length < 16); })));
  // yields: no mutual yields
  const mut = []; for (const l of L) for (const q of l.yields) if (q > l.id && g.lanes.get(q).yields.includes(l.id)) mut.push(`${l.id}x${q}`); ok('no mutual yields', !mut.length, ex(mut));
  // locate accuracy & speed
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, out = {}; const Q = []; for (let i = 0; i < 20000; i++) { const l = L[Math.floor(rnd() * L.length)], s = rnd() * l.length, p = g.pointAt(l, s, {}); Q.push([p.x + (rnd() - .5) * .8, p.z + (rnd() - .5) * .8, p.yaw, l, s]); }
  for (let i = 0; i < 3000; i++) g.locate(Q[i][0], Q[i][1], Q[i][2], null, out);
  let t = performance.now(), hit = 0, rd = 0, ww = 0; for (const q of Q) g.locate(q[0], q[1], q[2], q[3].id, out); t = (performance.now() - t) / Q.length * 1000;
  for (const q of Q) { const r = g.locate(q[0], q[1], q[2], null, out); if (q[3].road == null || q[3].length < 10 || q[4] < 2 || q[4] > q[3].length - 2) continue; rd++; if (r && r.lane === q[3]) hit++; const w = g.locate(q[0], q[1], q[2] + Math.PI, null, out); if (w && w.wrongWay) ww++; }
  ok('locate finds the lane', hit / rd > .985, `${(hit / rd * 100).toFixed(2)}% ${t.toFixed(1)} µs`); ok('locate flags wrong way', ww / rd > .98, (ww / rd * 100).toFixed(1) + '%'); ok('locate < 20 µs', t < 20);
  // random routes
  const roadL = L.filter(l => l.road != null && l.kind !== 'moto'); let bad = 0, tr = performance.now(), len = 0;
  for (let i = 0; i < 500; i++) { const a = roadL[Math.floor(rnd() * roadL.length)], b = roadL[Math.floor(rnd() * roadL.length)], r = g.route(a.id, b.id); if (!r.length || r[0] !== a.id || r[r.length - 1] !== b.id) { bad++; continue; } for (let k = 1; k < r.length; k++) { const u = g.lanes.get(r[k - 1]); if (!u.next.includes(r[k]) && u.left !== r[k] && u.right !== r[k]) { bad++; break; } } len += r.length; }
  ok('500 random routes', !bad, `${bad} bad, avg ${(len / 500).toFixed(0)} lanes, ${((performance.now() - tr) / 500).toFixed(2)} ms`);
  let stuck = 0; for (let i = 0; i < 500; i++) { let l = roadL[Math.floor(rnd() * roadL.length)]; for (let k = 0; k < 200 && l; k++) l = g.lanes.get(l.next[Math.floor(rnd() * l.next.length)]); if (!l) stuck++; } ok('500 random walks', !stuck);
  const short = L.filter(l => l.road != null && l.length < 5).length; console.log(`info short road lanes (<5 m): ${short}; signals ${map.junctions.filter(j => j.signal).length}; roundabouts ${map.junctions.filter(j => j.roundabout).length}; gen buildings ${map.buildings.filter(b => b.gen).length}/${map.buildings.length}`);
}
console.log(fail ? `\n${fail} FAILED` : '\nALL OK'); process.exit(fail ? 1 : 0);
