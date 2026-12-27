// Small lane/polyline geometry helpers shared by rules, nav and missions. Pure logic.
const cache = new WeakMap();
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const wrap = (a) => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export const yawOf = (fx, fz) => Math.atan2(-fx, -fz);

/** cached cumulative lengths for any {pts:[[x,z]..]} */
export function geoOf(lane) {
  let g = cache.get(lane);
  if (g) return g;
  const p = lane.pts, cum = new Float64Array(p.length);
  for (let i = 1; i < p.length; i++) cum[i] = cum[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
  g = { pts: p, cum, len: cum[p.length - 1] || 0 };
  cache.set(lane, g);
  return g;
}
export const lenOf = (lane) => geoOf(lane).len;

/** point + unit direction at arc length s */
export function laneAt(lane, s, out = {}) {
  const { pts, cum, len } = geoOf(lane);
  s = clamp(s, 0, len);
  let a = 0, b = cum.length - 1;
  while (b - a > 1) { const m = (a + b) >> 1; if (cum[m] <= s) a = m; else b = m; }
  const p = pts[a], q = pts[b] || p, d = cum[b] - cum[a] || 1, t = (s - cum[a]) / d;
  out.x = p[0] + (q[0] - p[0]) * t; out.z = p[1] + (q[1] - p[1]) * t;
  out.fx = (q[0] - p[0]) / d; out.fz = (q[1] - p[1]) / d; out.yaw = yawOf(out.fx, out.fz);
  return out;
}

/** nearest point on lane: {s, lat (+ right), d, fx, fz} */
export function project(lane, x, z, out = {}) {
  const { pts, cum } = geoOf(lane);
  let bd = Infinity;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0], az = pts[i][1], dx = pts[i + 1][0] - ax, dz = pts[i + 1][1] - az, L = cum[i + 1] - cum[i];
    if (L < 1e-6) continue;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (L * L), 0, 1), ex = x - ax - dx * t, ez = z - az - dz * t, d = ex * ex + ez * ez;
    if (d < bd) { bd = d; out.s = cum[i] + t * L; out.fx = dx / L; out.fz = dz / L; out.lat = -ex * out.fz + ez * out.fx; }
  }
  out.d = Math.sqrt(bd);
  return out;
}

export function inPoly(p, x, z) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) c = !c;
  return c;
}
export function polyDist(p, x, z) {
  if (inPoly(p, x, z)) return 0;
  let b = Infinity;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const dx = p[i][0] - p[j][0], dz = p[i][1] - p[j][1], t = clamp(((x - p[j][0]) * dx + (z - p[j][1]) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    b = Math.min(b, Math.hypot(x - p[j][0] - dx * t, z - p[j][1] - dz * t));
  }
  return b;
}
export function segCross(ax, az, bx, bz, cx, cz, dx, dz) {
  const o = (px, pz, qx, qz, rx, rz) => (qx - px) * (rz - pz) - (qz - pz) * (rx - px);
  return o(ax, az, bx, bz, cx, cz) * o(ax, az, bx, bz, dx, dz) < 0 && o(cx, cz, dx, dz, ax, az) * o(cx, cz, dx, dz, bx, bz) < 0;
}

/** uniform hash grid of items covering boxes */
export class Grid {
  constructor(cell = 24) { this.c = cell; this.m = new Map(); this.empty = []; }
  key(i, j) { return (i + 32768) * 65536 + (j + 32768); }
  add(item, x0, z0, x1, z1) {
    const c = this.c;
    for (let i = Math.floor(Math.min(x0, x1) / c); i <= Math.floor(Math.max(x0, x1) / c); i++)
      for (let j = Math.floor(Math.min(z0, z1) / c); j <= Math.floor(Math.max(z0, z1) / c); j++) {
        const k = this.key(i, j); let a = this.m.get(k); if (!a) this.m.set(k, a = []); a.push(item);
      }
  }
  at(x, z) { return this.m.get(this.key(Math.floor(x / this.c), Math.floor(z / this.c))) || this.empty; }
}
