#!/usr/bin/env python3
"""OSM / Overture -> LAI XE game map compiler.   python3 tools/build_map.py d7 [--png]
Raw caches: /home/claude/raw_osm/<id>.json (OSM-json; Overture is converted by tools/build_map.py --overture <id>)."""
import json, math, os, sys, gzip, collections, heapq
import numpy as np
from shapely.geometry import LineString, Point, Polygon, MultiPolygon, box, MultiLineString
from shapely.ops import polygonize, linemerge
import shapely
from shapely import STRtree, prepare
from shapely.validation import make_valid

RAW = os.environ.get('RAW_OSM', '/home/claude/raw_osm')
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'data/maps')
RANK = dict(motorway=8, trunk=7, primary=6, secondary=5, tertiary=4, unclassified=3, residential=3, living_street=2, service=1)

MAPS = {
 'd7': dict(name='Phú Mỹ Hưng & Nguyễn Văn Linh', nameVi='Phú Mỹ Hưng – Nguyễn Văn Linh, Quận 7', src='d7',
            origin=(10.732, 106.711), bounds=(-1330, -1080, 1450, 1290), infill=True,
            keep={703653215},                                   # NVL flyover stays, links passing under it go (flat world)
            absorb=['Nguyễn Lương Bằng'],                       # split car / motorbike carriageways -> one with a moto lane
            tags={'Nguyễn Lương Bằng': {'lanes': '2', 'lanes:motorcycle': '1', 'motorcycle': 'yes', 'maxspeed': None}},
            nogen=[(-1330, 338, 560, 412)],
            drop={703653231, 1028234842}, drop_suffix=('824210', '182041', '182042')),
 # d1 / hx / ct: geometry, one-ways, signals, turn bans from Overture (OSM); lane counts are NOT in that source, so they are
 # class defaults plus the per-street estimates below and every road is flagged lanesInferred.
 'd1': dict(name='Bến Thành – Nguyễn Huệ', nameVi='Bến Thành – Nguyễn Huệ, Quận 1', src='d1', inferred=True, ground=True, drop_openings=True,
            origin=(10.7745, 106.7015), bounds=(-900, -900, 900, 900), infill=True, drop=set(),
            tags={'Nam Kỳ Khởi Nghĩa': {'lanes': '4'}, 'Pasteur': {'lanes': '3'}, 'Hai Bà Trưng': {'lanes': '4'}, 'Đồng Khởi': {'lanes': '2'}, 'Lý Tự Trọng': {'lanes': '3'},
                  'Lê Thánh Tôn': {'lanes': '3'}, 'Nguyễn Du': {'lanes': '2'}, 'Nguyễn Huệ': {'lanes': '2'}, 'Lê Lợi': {'lanes': '2'}, 'Hàm Nghi': {'lanes': '2'}, 'Lê Duẩn': {'lanes': '3'},
                  'Tôn Đức Thắng': {'lanes': '3'}, 'Võ Văn Kiệt': {'lanes': '3', 'lanes:motorcycle': '1', 'motorcycle': 'yes'}}),
 'hx': dict(name='Hàng Xanh', nameVi='Ngã tư Hàng Xanh, Bình Thạnh', src='hx', inferred=True, ground=True, drop_openings=True,
            origin=(10.8015, 106.7112), bounds=(-900, -900, 900, 900), infill=True, drop=set(), tags={'Điện Biên Phủ': {'lanes': '4'}}),
 'ct': dict(name='Cao tốc Long Thành', nameVi='Cao tốc TP.HCM – Long Thành – Dầu Giây', src='ct', inferred=True, minrank=3.5,
            origin=(10.793, 106.768), bounds=(-2400, -900, 3000, 700), infill=False, drop=set(), expressway=True, atgrade=[(-2400, -200, -1450, 700), (2500, 0, 3000, 700)],
            keep=set()),
}
def unary_union(L):
    try: return shapely.unary_union(L)
    except shapely.errors.GEOSException: return shapely.unary_union([make_valid(g).buffer(0) for g in L], grid_size=.005)
R2 = lambda v: round(float(v), 2)
def rp(pts): return [[R2(a), R2(b)] for a, b in pts]
def h01(*a):
    x = 2166136261
    for v in a:
        for ch in str(v).encode(): x = ((x ^ ch) * 16777619) & 0xffffffff
    x ^= x >> 13; x = (x * 0x5bd1e995) & 0xffffffff; x ^= x >> 15
    return x / 4294967296
def num(s, d=None):
    try: return float(str(s).split(';')[0].split()[0])
    except Exception: return d
def yaw_of(dx, dz): return math.atan2(-dx, -dz)

# ---------- polyline helpers (numpy Nx2; right of travel = (-dz,dx)) ----------
class Path:
    __slots__ = ('p', 's', 'L')
    def __init__(self, p):
        p = np.asarray(p, float)
        if len(p) > 1:
            k = np.r_[True, np.hypot(*(p[1:] - p[:-1]).T) > 1e-6]; p = p[k]
        self.p = p; self.s = np.r_[0, np.cumsum(np.hypot(*(p[1:] - p[:-1]).T))] if len(p) > 1 else np.zeros(1); self.L = self.s[-1]
    def at(self, s):
        s = min(max(s, 0), self.L); return np.array([np.interp(s, self.s, self.p[:, 0]), np.interp(s, self.s, self.p[:, 1])])
    def dir(self, s, h=0.6):
        a, b = self.at(s - h), self.at(s + h); d = b - a; n = math.hypot(*d)
        return d / n if n > 1e-9 else np.array([1., 0.])
    def sub(self, a, b):
        a = max(a, 0); b = min(b, self.L); m = (self.s > a + 1e-6) & (self.s < b - 1e-6)
        return Path(np.vstack([self.at(a), self.p[m], self.at(b)]))
    def rev(self): return Path(self.p[::-1])
    def res(self, step):
        n = max(1, int(math.ceil(self.L / step))); return Path(np.array([self.at(s) for s in np.linspace(0, self.L, n + 1)]))
    def tang(self):
        d = np.diff(self.p, axis=0); d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]
        t = np.vstack([d[:1], d[:-1] + d[1:], d[-1:]]); n = np.hypot(*t.T); n[n < 1e-9] = 1; return t / n[:, None]
    def offset(self, o):  # o: scalar or per-vertex array, right positive
        t = self.tang(); d = np.diff(self.p, axis=0); d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]
        c = np.ones(len(self.p)); 
        if len(d) > 1: c[1:-1] = np.clip((t[1:-1] * d[:-1]).sum(1), .5, 1)
        return Path(self.p + np.c_[-t[:, 1], t[:, 0]] * (np.asarray(o) / c)[..., None] if np.ndim(o) else self.p + np.c_[-t[:, 1], t[:, 0]] * (o / c)[:, None])
    def off_clean(self, o):
        """offset without fold-backs on tight inner corners"""
        q = self.offset(o); d = np.diff(q.p, axis=0) if len(q.p) == len(self.p) else np.zeros((0, 2)); b = np.diff(self.p, axis=0)
        if len(d) and ((d * b).sum(1) > .35 * (b * b).sum(1)).all(): return q
        t = self.tang(); q = self.p + np.c_[-t[:, 1], t[:, 0]] * o; keep = [0]
        for i in range(1, len(q)):
            d = q[i] - q[keep[-1]]; n = math.hypot(*d)
            if n > .05 and (d @ t[i] > .82 * n or i == len(q) - 1) and d @ t[keep[-1]] > .5 * n: keep.append(i)
        if keep[-1] != len(q) - 1:
            while len(keep) > 1 and (q[-1] - q[keep[-1]]) @ t[-1] < .8 * math.hypot(*(q[-1] - q[keep[-1]])): keep.pop()
            keep.append(len(q) - 1)
        return Path(q[keep])
    def ls(self): return LineString(self.p)
def adapt(path, tol=0.025, maxd=14):
    """simplify dense path keeping smoothness, cap spacing"""
    ls = np.array(LineString(path.p).simplify(tol).coords); out = [ls[0]]
    for a, b in zip(ls[:-1], ls[1:]):
        n = max(1, int(math.ceil(math.hypot(*(b - a)) / maxd)))
        out += [a + (b - a) * k / n for k in range(1, n + 1)]
    return np.array(out)
def fillet(p, R):
    p = Path(LineString(p).simplify(0.35).coords).p
    if len(p) < 3: return p
    out = [p[0]]
    for i in range(1, len(p) - 1):
        a, b, c = p[i-1], p[i], p[i+1]; u = b - a; v = c - b; lu, lv = math.hypot(*u), math.hypot(*v); u, v = u / lu, v / lv
        th = math.acos(max(-1, min(1, u @ v)))
        if th < math.radians(1.2): out.append(b); continue
        t = min(max(R, 18 if th < .35 else 0) * math.tan(th / 2), .48 * lu, .48 * lv)
        if t < .3: out.append(b); continue
        A, C = b - u * t, b + v * t; n = max(3, int(math.degrees(th) / 5))
        for k in range(n + 1):
            q = k / n; out.append((1-q)**2 * A + 2*q*(1-q) * b + q*q * C)
    out.append(p[-1]); return Path(out).p
def bez(P0, P1, P2, P3, tol=6):
    q = np.linspace(0, 1, 97)[:, None]
    c = (1-q)**3*P0 + 3*q*(1-q)**2*P1 + 3*q*q*(1-q)*P2 + q**3*P3
    d = np.diff(c, axis=0); a = np.unwrap(np.arctan2(d[:, 1], d[:, 0])); out = [0]; last = a[0]
    L = 0
    for i in range(1, len(d)):
        L += math.hypot(*d[i-1])
        if abs(a[i] - last) > math.radians(tol) or L > 6: out.append(i); last = a[i]; L = 0
    if out[-1] > 93 and len(out) > 1: out.pop()
    return c[out + [96]]
def connect(p0, d0, p1, d1):
    v = p1 - p0; D = math.hypot(*v); cr = d0[0]*d1[1]-d0[1]*d1[0]; dot = float(d0 @ d1); ang = math.atan2(cr, dot)
    if dot < -0.75:   # u-turn
        lat = abs(d0[0]*v[1]-d0[1]*v[0]); al = float(v @ d0); k = max(.67 * min(lat, 14) + .42 * max(lat - 14, 0), 4.0)
        return bez(p0, p0 + d0 * (k + max(al, 0)), p1 - d1 * (k + max(-al, 0)), p1)
    if abs(ang) > .35:
        t = (v[0]*d1[1]-v[1]*d1[0]) / cr; s = (v[0]*d0[1]-v[1]*d0[0]) / cr
        if t > .5 and s > .5:    # tangents intersect ahead
            lo, hi = .22 * D, .52 * D; return bez(p0, p0 + d0 * min(max(t * .6, lo), hi), p1 - d1 * min(max(s * .6, lo), hi), p1)
    return bez(p0, p0 + d0 * D * .38, p1 - d1 * D * .38, p1)
def teardrop(p0, d0, p1, d1, R):
    """tight u-turn in a turning head: swing right, loop left"""
    r = np.array([-d0[1], d0[0]]); c = (p0 + p1) / 2; top = c + d0 * (2.1 * R)
    a = bez(p0, p0 + d0 * R * 1.1, top + r * R * 1.5, top); b = bez(top, top - r * R * 1.5, p1 + d0 * R * 1.1, p1)
    return np.vstack([a, b[1:]])
def lane_path(p, c):
    q = p.off_clean(c)
    if q.L > 4: m = (q.s < 1e-6) | (q.s > q.L - 1e-6) | ((q.s > 1.2) & (q.s < q.L - 1.2)); q = Path(q.p[m])
    a = adapt(q)
    for _ in range(3):
        d = np.diff(a, axis=0); h = np.arctan2(d[:, 1], d[:, 0]); k = np.abs((np.diff(h) + np.pi) % (2 * np.pi) - np.pi)
        if not len(k) or k.max() < math.radians(14): break
        a = adapt(Path(fillet(a, 9)))
    return Path(smooth(a))
def turns(a):
    d = np.diff(a, axis=0); h = np.arctan2(d[:, 1], d[:, 0]); return np.abs((np.diff(h) + np.pi) % (2 * np.pi) - np.pi)
def dedupe(a, m=.3):
    keep = [0]
    for i in range(1, len(a) - 1):
        if math.hypot(*(a[i] - a[keep[-1]])) > m and math.hypot(*(a[-1] - a[i])) > m: keep.append(i)
    return a[keep + [len(a) - 1]]
def smooth(a):
    """remove folds / kinks from a lane polyline, ends fixed"""
    a = dedupe(np.asarray(a, float))
    for m in (2.5, 4, 6, 9):
        if len(a) < 3: break
        k = turns(a)
        if k.max() < math.radians(20): break
        bad = [a[i + 1] for i in np.where(k >= math.radians(20))[0]]; c = [np.mean([q for q in bad if math.hypot(*(q - p)) < m], 0) for p in bad]
        out = [a[0]]; done = []
        for p in a[1:-1]:
            j = next((j for j, q in enumerate(c) if math.hypot(*(q - p)) < m), None)
            if j is None: out.append(p)
            elif min(math.hypot(*(c[j] - a[0])), math.hypot(*(c[j] - a[-1]))) < 1.5: continue
            elif not any(math.hypot(*(c[j] - q)) < m for q in done): done.append(c[j]); out.append(c[j])
        a = dedupe(np.array(fillet(np.array(out + [a[-1]]), 7)))
    return a
def best_curve(p0, d0, p1, d1, k=None):
    """connector whose worst heading step (ends included) is smallest; the regular curve wins when it is good enough"""
    D = math.hypot(*(p1 - p0)); lat = abs(d0[0] * (p1 - p0)[1] - d0[1] * (p1 - p0)[0])
    def cost(a):
        q = np.vstack([p0 - d0, a, p1 + d1]); t = turns(q); L = np.hypot(*np.diff(a, axis=0).T); return t.max() if len(t) else 9
    c = [connect(p0, d0, p1, d1)]
    if float(d0 @ d1) < -.75 and lat < 7.5: al = float((p1 - p0) @ d0); q0, q1 = p0 + d0 * max(al, 0), p1 + d0 * max(-al, 0); c.insert(0, np.vstack([p0[None], teardrop(q0, d0, q1, d1, 4.2), p1[None]]))
    c = [dedupe(x, .12) for x in c]
    if cost(c[0]) > math.radians(13): c += [dedupe(bez(p0, p0 + d0 * D * u, p1 - d1 * D * v, p1, 4), .12) for u in (.2, .35, .5, .7, 1.) for v in (.2, .35, .5, .7, 1.)]; return min(c, key=cost)
    return c[0]
def polys(g):
    if g.is_empty: return []
    if g.geom_type == 'Polygon': return [g]
    return [q for q in getattr(g, 'geoms', []) for q in polys(q)]
def corridor(path, w): return LineString(path.p).buffer(w / 2, cap_style='flat', join_style='round', quad_segs=4)

# =====================================================================================
class Compiler:
    def __init__(self, mid):
        self.id = mid; self.cfg = MAPS[mid]; d = json.load(open(f"{RAW}/{self.cfg['src']}.json"))
        la, lo = self.cfg['origin']; kx = 111320 * math.cos(math.radians(la)); kz = 110574
        self.N, self.NT, self.W, self.RL = {}, {}, {}, []
        for e in d['elements']:
            if e['type'] == 'node':
                self.N[e['id']] = np.array([(e['lon'] - lo) * kx, -(e['lat'] - la) * kz])
                if e.get('tags'): self.NT[e['id']] = e['tags']
            elif e['type'] == 'way': 
                if e['id'] not in self.W or e.get('tags'): self.W[e['id']] = e
            else: self.RL.append(e)
        self.b = self.cfg['bounds']; self.bbox = box(*self.b); self.dropped = set()
        self.warn = collections.Counter()

    def absorb(self):
        self.absorbed = set()
        for nm in self.cfg.get('absorb', []):
            g = [(w['id'], w['tags'], LineString([self.N[n] for n in w['nodes'] if n in self.N])) for w in self.W.values() if (w.get('tags') or {}).get('name') == nm and w['tags'].get('oneway') == 'yes']
            for i, t, l in g:
                if t.get('motorcycle') == 'no' or l.length < 25: continue
                hit = 0; pts = [l.interpolate(x, True) for x in np.linspace(.15, .85, 9)]; d0 = np.subtract(l.coords[-1], l.coords[0])
                for p in pts:
                    if any(j != i and u.get('motorcycle') == 'no' and 2 < m.distance(p) < 14 and .02 < m.project(p, True) < .98 and float(np.subtract(m.coords[-1], m.coords[0]) @ d0) > 0 for j, u, m in g): hit += 1
                if hit >= 5: self.absorbed.add(i)
    # ---- segments -------------------------------------------------------------
    def load_segments(self):
        x0, z0, x1, z1 = self.b; self.segs = {}; self.bnd = set(); nid = -1; self.way = {}
        inside = lambda p: x0 <= p[0] <= x1 and z0 <= p[1] <= z1
        for w in self.W.values():
            t = w.get('tags') or {}; h = t.get('highway', ''); base = h.replace('_link', '')
            if base not in RANK or (base == 'service' and not self.cfg.get('service', {}).get(w['id'])): continue
            if t.get('area') == 'yes' or t.get('access') in ('no',) or t.get('tunnel') == 'yes' or w['id'] in self.cfg['drop']: continue
            if num(t.get('layer'), 0) < 0 and t.get('tunnel'): continue
            if str(w['id']).endswith(self.cfg.get('drop_suffix', ('~',))) or 'VIVO' in t.get('name', '') or w['id'] in self.absorbed: continue
            if RANK[base] < self.cfg.get('minrank', 0): continue
            t = dict(t); ow = t.get('oneway'); t.update(self.cfg.get('tags', {}).get(t.get('name'), {}) if ow == 'yes' else {}); nodes = [n for n in w['nodes'] if n in self.N]
            if t.get('junction') in ('roundabout', 'circular'): ow = 'yes'
            if base == 'motorway' and ow is None: ow = 'yes'
            if ow == '-1': nodes = nodes[::-1]; ow = 'yes'
            t['_ow'] = ow in ('yes', 'true', '1'); t['_cls'] = base; t['_link'] = h.endswith('_link'); t['_rank'] = RANK[base] - (.5 if t['_link'] else 0)
            t['_ring'] = t.get('junction') in ('roundabout', 'circular') and len(nodes) > 1
            self.way[w['id']] = t
            for a, b in zip(nodes[:-1], nodes[1:]):
                if a == b: continue
                A, B = inside(self.N[a]), inside(self.N[b])
                if not A and not B: continue
                if A != B:
                    ls = LineString([self.N[a], self.N[b]]).intersection(self.bbox); 
                    if ls.is_empty or ls.length < .5: self.bnd.add(a if A else b); continue
                    c = np.array(ls.coords); far = c[-1] if A else c[0]; nid -= 1; self.N[nid] = far; self.bnd.add(nid)
                    if A: b = nid
                    else: a = nid
                self.segs[(a, b, w['id'])] = 1
    def at_grade(self):
        """inside cfg['atgrade'] boxes crossing surface ways get a shared node (flat world: interchange -> junction)"""
        nid = -10**6; ks = list(self.segs); ls = [LineString([self.N[k[0]], self.N[k[1]]]) for k in ks]; tr = STRtree(ls); cut = collections.defaultdict(list)
        for i, j in zip(*tr.query(ls, predicate='crosses')):
            if i >= j or set(ks[i][:2]) & set(ks[j][:2]): continue
            p = ls[i].intersection(ls[j])
            if p.geom_type != 'Point' or not any(b[0] <= p.x <= b[2] and b[1] <= p.y <= b[3] for b in self.cfg.get('atgrade', [])): continue
            nid -= 1; self.N[nid] = np.array([p.x, p.y]); cut[i].append((ls[i].project(p), nid)); cut[j].append((ls[j].project(p), nid))
        for i, c in cut.items():
            a, b, w = ks[i]; ns = [a] + [n for _, n in sorted(c)] + [b]; self.segs.pop(ks[i])
            for u, v in zip(ns[:-1], ns[1:]): self.segs[(u, v, w)] = 1
    def adj(self):
        D = collections.defaultdict(list)
        for k in self.segs: D[k[0]].append(k); D[k[1]].append(k)
        return D
    def build_edges(self):
        """merge degree-2 nodes -> edges"""
        D = self.adj(); T = self.way; gn = set()
        for n, L in D.items():
            if len(L) != 2 or n in self.bnd: gn.add(n); continue
            a, b = L; ta, tb = T[a[2]], T[b[2]]
            if ta['_ow'] != tb['_ow'] or ta['_ring'] != tb['_ring']: gn.add(n)
            elif ta['_ow'] and (a[1] == n) == (b[1] == n): gn.add(n)
        seen = set(); E = []
        def walk(n, k):
            nodes = [n]; ks = []
            while True:
                seen.add(k); ks.append(k); n = k[1] if k[0] == nodes[-1] else k[0]; nodes.append(n)
                if n in gn: break
                nx = [q for q in D[n] if q != k]
                if not nx or nx[0] in seen: break
                k = nx[0]
            return nodes, ks
        for n in list(gn):
            for k in D[n]:
                if k not in seen: E.append(walk(n, k))
        for k in list(self.segs):
            if k not in seen: gn.add(k[0]); E.append(walk(k[0], k))
        self.edges = []
        for nodes, ks in E:
            t = T[ks[0][2]]
            if t['_ow'] and ks[0][0] != nodes[0]: nodes = nodes[::-1]; ks = ks[::-1]
            self.edges.append(self.mk_edge(len(self.edges), nodes, ks))
        self.gn = gn; self.inc = collections.defaultdict(list)
        for e in self.edges: self.inc[e['a']].append(e); self.inc[e['b']].append(e)
    def mk_edge(self, i, nodes, ks):
        T = self.way; L = [math.hypot(*(self.N[k[0]] - self.N[k[1]])) + 1e-6 for k in ks]; tot = sum(L)
        def vote(f, skipnone=True):
            c = collections.defaultdict(float)
            for k, l in zip(ks, L):
                v = f(T[k[2]])
                if v is not None or not skipnone: c[v] += l
            return max(c, key=c.get) if c else None
        def wmed(f):
            v = sorted((x, l) for x, l in ((f(T[k[2]]), l) for k, l in zip(ks, L)) if x is not None)
            if not v: return None
            h = sum(l for _, l in v) / 2; a = 0
            for x, l in v:
                a += l
                if a >= h: return x
        ow = T[ks[0][2]]['_ow']; cls = vote(lambda t: t['_cls']); link = vote(lambda t: t['_link']); rank = vote(lambda t: t['_rank'])
        nm = vote(lambda t: t.get('name') if not str(t.get('name', 'Cầu')).startswith(('Cầu', 'Hầm', 'Dạ')) else None) or vote(lambda t: t.get('name')) or ''
        for pre in ('Đường ', 'đường '): nm = nm[len(pre):] if nm.startswith(pre) and nm[len(pre):len(pre) + 1].isupper() else nm
        def lan(t):
            v = num(t.get('lanes')); return int(v) if v else None
        lanes = wmed(lan); mot = wmed(lambda t: int(num(t.get('lanes:motorcycle'), 0) or 0))
        big = cls in ('trunk', 'primary', 'secondary', 'motorway')
        inferred = lanes is None or bool(self.cfg.get('inferred'))
        if ow:
            n = lanes or (1 if link else 3 if cls == 'trunk' or cls == 'primary' and self.cfg.get('inferred') else 2 if cls == 'motorway' else 2 if big or cls == 'tertiary' else 1); nf, nb = min(n, 5), 0
        else:
            n = lanes or (4 if cls in ('trunk', 'primary') or cls == 'secondary' and self.cfg.get('inferred') else 2); nf = nb = max(1, min(4, int(round(n / 2))))
        wl = 3.75 if cls == 'motorway' else 3.5 if cls in ('trunk', 'primary') else 3.4 if cls == 'secondary' else 3.3 if cls == 'tertiary' else 3.0
        if ow and nf == 1 and not mot: wl = max(wl, 4.0 if not link else 4.5)
        nomoto = vote(lambda t: t.get('motorcycle') or '-') == 'no' or cls == 'motorway'
        kinds = ['car' if nomoto else 'mixed'] * nf
        if mot and ow and not nomoto: kinds = ['moto'] + ['car'] * nf; nf += 1
        lw = [(3.0 if k == 'moto' else wl) for k in kinds]
        mg = .5 if big else .25
        width = sum(lw) + 2 * mg if ow else (nf + nb) * wl + 2 * mg
        sh = 2.75 if cls == 'motorway' and ow and not link else 0; width += sh
        ms = vote(lambda t: num(t.get('maxspeed')))
        fw = LineString([self.N[n] for n in nodes]); br = sum(l for k, l in zip(ks, L) if T[k[2]].get('bridge')) / tot
        tl_f = next((T[k[2]].get('turn:lanes') or T[k[2]].get('turn:lanes:forward') for k in ks[::-1] if (T[k[2]].get('turn:lanes') or T[k[2]].get('turn:lanes:forward'))), None) if ow or True else None
        if tl_f:  # must be near the end
            j = max(i for i, k in enumerate(ks) if T[k[2]].get('turn:lanes') or T[k[2]].get('turn:lanes:forward'))
            if sum(L[j+1:]) > 60: tl_f = None
        tl_b = T[ks[0][2]].get('turn:lanes:backward')
        return dict(id=i, nodes=nodes, ks=ks, a=nodes[0], b=nodes[-1], L=tot, ow=ow, cls=cls, link=link, rank=rank, name=nm, nf=nf, nb=nb, kinds=kinds, lw=lw, wl=wl,
                    mg=mg, sh=sh, width=width, maxspeed=ms, bridge=br > .5, ring=T[ks[0][2]]['_ring'], tl_f=tl_f, tl_b=tl_b, layer=max(num(T[k[2]].get('layer'), 0) or 0 for k in ks), inferred=inferred)
    # ---- pruning --------------------------------------------------------------
    def kill(self, e, why):
        self.warn['drop:' + why] += 1
        if os.environ.get('VERBOSE') and e['rank'] >= 4.5: print('  drop', why, e['name'], e['cls'], 'link' * e['link'], e['nodes'][0], e['L'].__round__(), self.N[e['a']].round(), self.N[e['b']].round(), 'layer', e['layer'])
        for k in e['ks']: self.segs.pop(k, None)
    def prune(self):
        for _ in range(40):
            self.build_edges(); ch = 0
            # grade-separated crossings (world is flat): drop the weaker way
            ls = [LineString([self.N[n] for n in e['nodes']]) for e in self.edges]; tr = STRtree(ls); dead = set()
            for i, j in zip(*tr.query(ls, predicate='crosses')):
                if i >= j or i in dead or j in dead: continue
                a, b = self.edges[i], self.edges[j]
                if set(a['nodes']) & set(b['nodes']):
                    x = ls[i].intersection(ls[j]); c = [tuple(np.round(self.N[n], 3)) for n in set(a['nodes']) & set(b['nodes'])]
                    if all(any(math.hypot(q.x-u, q.y-v) < .05 for u, v in c) for q in (getattr(x, 'geoms', [x])) if q.geom_type == 'Point'): continue
                up = self.cfg.get('ground'); key = lambda e: (-(e['layer'] > 0) if up else 0, 99 if any(k[2] in self.cfg.get('keep', ()) for k in e['ks']) else e['rank'], -abs(e['layer']) if not self.cfg.get('expressway') else 0, e['nf'] + e['nb'], e['L'])
                k = i if key(a) < key(b) else j; dead.add(k)
            for k in dead: self.kill(self.edges[k], 'crossing'); ch = 1
            if ch: continue
            for e in self.edges:
                da, db = len(self.inc[e['a']]), len(self.inc[e['b']])
                ea = da == 1 and e['a'] not in self.bnd; eb = db == 1 and e['b'] not in self.bnd
                if e['a'] == e['b'] and e['L'] < 60 and not e['ring']: self.kill(e, 'loop'); ch = 1
                elif (e['a'] in self.bnd or e['b'] in self.bnd) and e['L'] < 32 and not (e['a'] in self.bnd and e['b'] in self.bnd): self.kill(e, 'boundary-stub'); ch = 1
                elif e['ow'] and (ea or eb): self.kill(e, 'oneway-dead-end'); ch = 1
                elif (ea or eb) and (e['L'] < 70 or (ea and eb)): self.kill(e, 'stub'); ch = 1
                elif e['ow'] and not e['ring']:
                    ia = [q for q in self.inc[e['a']] if q is not e]; ib = [q for q in self.inc[e['b']] if q is not e]
                    if (e['a'] not in self.bnd and all(q['ow'] and q['a'] == e['a'] for q in ia)) or (e['b'] not in self.bnd and all(q['ow'] and q['b'] == e['b'] for q in ib)):
                        self.kill(e, 'source/sink'); ch = 1
            if ch: continue
            if self.cfg.get('drop_openings'):   # median openings right next to a signalised junction: u-turns are made at the junction
                sg = [self.N[n] for n, t in self.NT.items() if t.get('highway') == 'traffic_signals']
                for e in self.edges:
                    if e['L'] > 32 or e['ring'] or len(self.inc[e['a']]) != 3 or len(self.inc[e['b']]) != 3: continue
                    A = [q for q in self.inc[e['a']] if q is not e]; B = [q for q in self.inc[e['b']] if q is not e]
                    if all(q['ow'] for q in A + B) and len({q['name'] for q in A + B}) == 1 and A[0]['name'] and not set(map(id, A)) & set(map(id, B)) and any(math.hypot(*(p - self.N[e['a']])) < 70 for p in sg): self.kill(e, 'opening'); ch = 1; break
            if ch: continue
            # weak component
            comp = {}; best = None
            for n in list(self.inc):
                if n in comp: continue
                st = [n]; comp[n] = n; tot = 0
                while st:
                    u = st.pop()
                    for e in self.inc[u]:
                        tot += e['L']; v = e['b'] if e['a'] == u else e['a']
                        if v not in comp: comp[v] = n; st.append(v)
                if best is None or tot > best[0]: best = (tot, n)
            for e in self.edges:
                if comp[e['a']] != best[1]: self.kill(e, 'island'); ch = 1
            if not ch: break
    # ---- edge geometry ---------------------------------------------------------
    def edge_geometry(self):
        for e in self.edges:
            R = 60 if e['rank'] >= 5 else 26 if e['rank'] >= 4 else 14
            e['path'] = Path(fillet([self.N[n] for n in e['nodes']], R + e['width'] / 2 if not e['ring'] else 5))
        # push parallel carriageways apart when widths overlap; remember twins
        ow = [e for e in self.edges if e['ow'] and not e['ring']]; ls = [e['path'].ls() for e in ow]; tr = STRtree(ls); sh = {}
        for e, l in zip(ow, ls):
            p = e['path'].res(6); t = p.tang(); need = np.zeros(len(p.p)); e['twins'] = {}
            cand = [k for k in tr.query(l.buffer(26)) if ow[k] is not e]
            for i, (q, d) in enumerate(zip(p.p, t)):
                P = Point(q)
                for k in cand:
                    o = ow[k]; D = ls[k].distance(P)
                    if D > 26: continue
                    s = ls[k].project(P)
                    if s < .2 or s > ls[k].length - .2: continue
                    f = o['path'].at(s); g = o['path'].dir(s); c = float(g @ d)
                    if abs(c) < .94: continue
                    v = f - q; lat = -d[1]*v[0] + d[0]*v[1]
                    if abs(lat) > .3: e['twins'].setdefault(o['id'], [0, 0, 0])[0] += 1; e['twins'][o['id']][1] += lat; e['twins'][o['id']][2] += c
                    W = (e['width'] + o['width']) / 2 + (.9 if c < 0 or min(e['rank'], o['rank']) > 5 else .5)
                    if 4.0 < D < W:
                        x = -np.sign(lat) * (W - D) / 2
                        if abs(x) > abs(need[i]): need[i] = x
            if np.abs(need).max() > .05:
                m = np.abs(need) > .02; v = need.copy()
                if m.sum() > 1: v = np.interp(np.arange(len(v)), np.where(m)[0], need[m])
                k = np.array([1, 2, 3, 2, 1.]) / 9; v = np.convolve(np.pad(v, 2, mode='edge'), k, 'valid'); sh[e['id']] = (p, v)
        for e in ow:
            if e['id'] in sh:
                p, v = sh[e['id']]; q = e['path'].res(3) if e['path'].L > 6 else e['path']; e['path'] = q.offset(np.interp(q.s, p.s, v))
        for e in self.edges: e.setdefault('twins', {}); e['cor'] = corridor(e['path'], e['width'])
        for e in self.edges:   # opposite twin => divided
            e['opp'] = [k for k, (n, lat, c) in e['twins'].items() if c < 0 and lat / n < 0 and n >= min(3, len(e['path'].p) / 6)]
            e['par'] = [k for k, (n, lat, c) in e['twins'].items() if c > 0]
    # ---- junction clustering ------------------------------------------------------
    def arm(self, e, end):
        return dict(e=e, end=end, path=e['path'] if end == 'a' else e['path'].rev(), node=e[end])
    def cluster(self):
        self.edge_geometry()
        par = {n: n for n in self.inc}
        def find(n):
            while par[n] != n: par[n] = par[par[n]]; n = par[n]
            return n
        E = self.edges; isj = lambda n: n not in self.bnd
        for e in E:
            if e['ring']: par[find(e['a'])] = find(e['b'])
        ring = {find(e['a']) for e in E if e['ring']}
        self.find = find
        for rnd in range(12):
            C = collections.defaultdict(list); internal = collections.defaultdict(list); ext = []
            for e in E:
                a, b = find(e['a']), find(e['b'])
                if a == b and e.get('int', e['ring']): internal[a].append(e)
                else: ext.append(e); C[a].append(self.arm(e, 'a')); C[b].append(self.arm(e, 'b'))
            cs = {n: n for n in par}
            for c, arms in C.items(): self.trim(c, arms, internal[c])
            tr = {(a['e']['id'], a['end']): a['trim'] for arms in C.values() for a in arms}
            nodes = collections.defaultdict(list)
            for n in par: nodes[find(n)].append(self.N[n])
            merged = 0
            sigc = self.signal_clusters() if rnd else set()
            for e in sorted(ext, key=lambda e: e['path'].L - tr[(e['id'], 'a')] - tr[(e['id'], 'b')]):
                rem = e['path'].L - tr[(e['id'], 'a')] - tr[(e['id'], 'b')]; a, b = find(e['a']), find(e['b'])
                sg2 = a in sigc and b in sigc and e['rank'] >= 2.5; lim = (19 if e['rank'] >= 5 else 15) if sg2 else 13 if e['rank'] >= 4 else 9
                if rem >= 24: break
                if rem >= lim: continue
                if not isj(e['a']) or not isj(e['b']): continue
                if a == b:
                    if not e.get('int'): e['int'] = True; merged = 1
                    continue
                pts = np.array(nodes[a] + nodes[b]); dia = max(np.ptp(pts[:, 0]), np.ptp(pts[:, 1]))
                if dia > (150 if sg2 or (rem < 5 and e['rank'] >= 5) or (rem < 6 and (a in ring or b in ring)) else 115 if e['rank'] >= 4 else 65): self.warn['cluster-too-big'] += 1; e['short'] = True; continue
                par[b] = a; nodes[a] += nodes.pop(b); e['int'] = True; merged = 1
                if b in ring: ring.discard(b); ring.add(a)
            if not merged and rnd: break
        self.C, self.internal, self.ext, self.nodesOf = C, internal, ext, nodes; self.rings = {find(r) for r in ring}
    def trim(self, c, arms, internal):
        RM = lambda r: 9. if r >= 5 else 6. if r >= 4 else 4.5
        if len(arms) == 1 and not internal:
            a = arms[0]; a['trim'] = 0. if a['node'] in self.bnd else 7.0; self.jr = 5; return
        cor = [LineString(a['path'].sub(0, 70).p).buffer(max(a['e']['width'] / 2 - .25, 1), cap_style='flat') for a in arms]
        ic = [i['cor'].buffer(-.2) for i in internal]
        ranks = sorted((a['e']['rank'] for a in arms), reverse=True); minor = ranks[min(2, len(ranks) - 1)]
        r0 = RM(minor)
        for i, a in enumerate(arms):
            oth = [(cor[j], arms[j]) for j in range(len(arms)) if j != i] + [(x, None) for x in ic]
            w = a['e']['width'] / 2 - .1; best = 0.; smax = min(60, a['path'].L * .95); hit = None
            P = a['path']; ss = np.arange(0, smax, .5); 
            for g, o in oth:
                if g.is_empty: continue
                prepare(g); lo = -1
                for s in ss[::-1]:
                    if s <= best: break
                    q = P.at(s); d = P.dir(s); n = np.array([-d[1], d[0]]) * w
                    if g.intersects(LineString([q - n, q + n])): lo = s; break
                if lo > best:
                    best = lo; d = P.dir(lo)
                    if o is None: hit = 1.
                    else:
                        od = o['path'].dir(min(3, o['path'].L / 2)); hit = abs(d[0]*od[1]-d[1]*od[0])
            # continuation arms (deg-2-like through) still need room for the curb return of the crossing arm
            sinmax = max([abs(P.dir(best)[0]*o['path'].dir(2)[1]-P.dir(best)[1]*o['path'].dir(2)[0]) for o in arms if o is not a] + [0])
            a['trim'] = min(best + 1 + r0 * max(hit or 0, sinmax if best < 1 else 0), max(P.L * .95, 1)) if len(arms) > 1 or internal else best + 1
        # align neighbouring parallel arms
        for _ in range(2):
            for a in arms:
                for b in arms:
                    if a is b: continue
                    A, B = a['path'], b['path']; sa, sb = a['trim'], b['trim']; da, db = A.dir(sa), B.dir(sb)
                    if float(da @ db) < .93: continue
                    v = B.at(sb) - A.at(sa); al = float(v @ da); lat = abs(da[0]*v[1]-da[1]*v[0])
                    if lat < (a['e']['width'] + b['e']['width']) / 2 + 9 and .3 < al < 18 and sa + al < A.L * .8: a['trim'] = sa + al
    # ---- roads & lanes ---------------------------------------------------------------
    def road_speed(self, e):
        if e['maxspeed']: return int(e['maxspeed'])
        if e['cls'] == 'motorway': return 100
        car = sum(k != 'moto' for k in e['kinds'])
        return 60 if (e['ow'] and (e['opp'] or car >= 2) and e['rank'] >= 4) else 50
    def lanes_of(self, e, path, rid):
        """returns lane dicts for a road"""
        L = []; sp = self.road_speed(e)
        def emit(dir_, lw, kinds, right_edge):
            p = path if dir_ == 1 else path.rev(); off = right_edge; ids = []
            for i, (w, k) in enumerate(zip(lw, kinds)):
                c = off - w / 2; off -= w
                l = dict(id=self.nl, road=rid, junction=None, dir=dir_, idx=i, n=len(lw), kind=k, width=R2(w), speed=sp, P=lane_path(p, c), left=None, right=None, next=[], prev=[], turn=None, arrows=None, group=None, stop=None, yields=[], lat=c)
                self.nl += 1; self.lanes.append(l); ids.append(l)
            for a, b in zip(ids[:-1], ids[1:]): a['left'] = b['id']; b['right'] = a['id']
            return ids
        half = e['width'] / 2 - e['mg']
        if e['ow']: return emit(1, e['lw'], e['kinds'], half - e['sh']), []
        k = ['mixed'] * max(e['nf'], e['nb'])
        return emit(1, [e['wl']] * e['nf'], k[:e['nf']], half), emit(-1, [e['wl']] * e['nb'], k[:e['nb']], half)
    def build_roads(self):
        self.roads = []; self.lanes = []; self.nl = 0; self.junctions = []; self.jpoly = {}; self.islands = []
        T = {(a['e']['id'], a['end']): a['trim'] for arms in self.C.values() for a in arms}
        for e in self.ext:
            a, b = T[(e['id'], 'a')], T[(e['id'], 'b')]; L = e['path'].L
            if L - a - b < 2: k = max(L - 2, .5) / max(a + b, .1) if L > 2.5 else .3; a *= min(k, 1); b *= min(k, 1); self.warn['squeezed-road'] += 1
            for arm in self.C[self.find(e['a'])]:
                if arm['e'] is e and arm['end'] == 'a': arm['trim'] = a
            for arm in self.C[self.find(e['b'])]:
                if arm['e'] is e and arm['end'] == 'b': arm['trim'] = b
            p = e['path'].sub(a, L - b); rid = len(self.roads); e['rid'] = rid; e['P'] = p
            f, bk = self.lanes_of(e, p, rid); e['lf'], e['lb'] = f, bk
            self.roads.append(dict(id=rid, name=e['name'], cls=e['cls'] + ('_link' if e['link'] else ''), oneway=e['ow'], bridge=e['bridge'], width=R2(e['width']), speed=self.road_speed(e), divided=bool(e['opp']), sidewalk=[0, 0], pts=rp(adapt(p)), lanesInferred=e['inferred'], **({'shoulder': e['sh']} if e['sh'] else {})))
    # ---- movements ------------------------------------------------------------------
    def restrictions(self):
        self.no, self.only = [], []
        for r in self.RL:
            t = r.get('tags') or {}
            if t.get('type') != 'restriction': continue
            k = t.get('restriction') or t.get('restriction:motorcar') or ''
            m = collections.defaultdict(list)
            for x in r['members']: m[x['role']].append((x['type'], x['ref']))
            if not m['from'] or not m['to'] or not m['via']: continue
            for f in m['from']:
                for to in m['to']:
                    seq = (f[1], tuple(v[1] for v in m['via'] if v[0] == 'way'), to[1], next((v[1] for v in m['via'] if v[0] == 'node'), None))
                    (self.only if k.startswith('only') else self.no if k.startswith('no') else []).append(seq)
    def legal(self, ways, nodes):
        """ways: sequence of (way) between nodes; nodes[i] is between ways[i], ways[i+1]"""
        for f, via, to, vn in self.no:
            if f not in ways or to not in ways: continue
            for i, w in enumerate(ways[:-1]):
                if w != f: continue
                if not via and ways[i+1] == to and (vn is None or nodes[i] == vn): return False
                if via and tuple(ways[i+1:i+1+len(via)]) == via and i+1+len(via) < len(ways) and ways[i+1+len(via)] == to: return False
        for f, via, to, vn in self.only:
            for i, w in enumerate(ways[:-1]):
                if w == f and not via and nodes[i] == vn and ways[i+1] != to: return False
        return True
    def arm_way(self, a): return a['e']['ks'][0][2] if a['end'] == 'a' else a['e']['ks'][-1][2]
    def movements(self, c, arms):
        """list of (inArm, outArm, delta) reachable through internal edges"""
        G = collections.defaultdict(list)
        for e in self.internal[c]:
            G[e['a']].append((e['b'], e, 1))
            if not e['ow']: G[e['b']].append((e['a'], e, -1))
        ins = [a for a in arms if a['end'] == 'b' or not a['e']['ow']]; outs = [a for a in arms if a['end'] == 'a' or not a['e']['ow']]
        M = []
        for a in ins:
            tr = a['trim']; di = -a['path'].dir(tr); pi = a['path'].at(tr); st = [(0, 0, a['node'], [self.arm_way(a)], [], None)]; cnt = 1
            found = {}
            seen = collections.Counter()
            while st:
                L, _, n, ws, ns, last = heapq.heappop(st)
                if seen[n] > 3 or L > 170: continue
                seen[n] += 1
                for b in outs:
                    if b['node'] != n or (b['e'] is a['e'] and b['end'] == a['end']) or id(b) in found: continue
                    w2 = ws + [self.arm_way(b)]; n2 = ns + [n]
                    ww, nn = [w2[0]], []
                    for w, m in zip(w2[1:], n2):
                        if w != ww[-1]: ww.append(w); nn.append(m)
                    if not self.legal(ww, nn): a.setdefault('banned', []).append(b); continue
                    found[id(b)] = (b, L)
                for v, e, d in G[n]:
                    if e is last: continue
                    kk = [k[2] for k in (e['ks'] if d == 1 else e['ks'][::-1])]; heapq.heappush(st, (L + e['path'].L, cnt, v, ws + kk, ns + [n] + [None] * (len(kk) - 1), e)); cnt += 1
            for b, L in found.values():
                do = b['path'].dir(b['trim']); po = b['path'].at(b['trim']); dl = -math.degrees(math.atan2(di[0]*do[1]-di[1]*do[0], float(di @ do)))   # + = left
                v = po - pi; D = math.hypot(*v)
                if L > 2.2 * D + 60: continue
                if abs(dl) > 150 and not (float(v @ np.array([di[1], -di[0]])) > 0): continue      # u-turn must go to the left side
                if dl < -150: dl = 180.
                if v @ di < -4 and abs(dl) < 60: continue
                M.append([a, b, dl, D])
        # sibling pruning: near-parallel carriageways entering together must not cross
        def seg(m): return LineString(connect(m[0]['path'].at(m[0]['trim']), -m[0]['path'].dir(m[0]['trim']), m[1]['path'].at(m[1]['trim']), m[1]['path'].dir(m[1]['trim'])))
        S = {id(m): seg(m) for m in M}; dead = set()
        for i, m in enumerate(M):
            for q in M[i+1:]:
                if m[0] is q[0] or id(m) in dead or id(q) in dead: continue
                d1, d2 = m[0]['path'].dir(m[0]['trim']), q[0]['path'].dir(q[0]['trim'])
                if float(d1 @ d2) < .8: continue
                if not S[id(m)].crosses(S[id(q)]) and m[1] is not q[1]: continue
                for x in sorted((m, q), key=lambda x: -abs(x[2]) - .2 * abs(LineString([x[0]['path'].at(x[0]['trim']), x[0]['path'].at(x[0]['trim']) - x[0]['path'].dir(x[0]['trim']) * 200]).distance(Point(x[1]['path'].at(x[1]['trim']))))):
                    if sum(y[0] is x[0] and id(y) not in dead for y in M) > 1 and sum(y[1] is x[1] and id(y) not in dead for y in M) > 1: dead.add(id(x)); break
        M = [m for m in M if id(m) not in dead]
        # one 'through' per in-arm unless a genuine fork feeds an otherwise unfed arm
        for a in ins:
            th = sorted([m for m in M if m[0] is a and abs(m[2]) < 32], key=lambda m: abs(m[2]) + (0 if m[1]['e']['name'] == a['e']['name'] else 12))
            for x in th[1:]:
                if sum(y[1] is x[1] for y in M) > 1 and float(x[1]['path'].dir(5) @ th[0][1]['path'].dir(5)) > .97: M = [y for y in M if y is not x]
        return M
    @staticmethod
    def cls_of(dl): return 'uturn' if dl > 150 else 'left' if dl > 32 else 'right' if dl < -32 else 'through'
    def in_lanes(self, a): return a['e']['lf'] if a['end'] == 'b' else a['e']['lb']
    def out_lanes(self, a): return a['e']['lf'] if a['end'] == 'a' else a['e']['lb']
    def assign(self, a, ms, signal):
        """-> list of (inLane, outLane, cls, movement)"""
        IL = self.in_lanes(a); n = len(IL); car = [l for l in IL if l['kind'] != 'moto']; mot = [l for l in IL if l['kind'] == 'moto']; nc = len(car)
        ms = sorted(ms, key=lambda m: m[2])  # right .. left
        for m in ms: m.append(self.cls_of(m[2])) if len(m) < 5 else None
        # relative reclass: forks where nothing is 'through'
        if ms and not any(m[4] == 'through' for m in ms):
            b = min(ms, key=lambda m: abs(m[2]))
            if abs(b[2]) < 45: b[4] = 'through'
        th = [m for m in ms if m[4] == 'through']
        if len(th) > 1:   # fork: outermost become left/right
            c = min(th, key=lambda m: abs(m[2]) + (0 if m[1]['e']['name'] == a['e']['name'] else 10))
            for m in th:
                if m is not c: m[4] = 'left' if m[2] > c[2] else 'right'
        by = collections.defaultdict(list); [by[m[4]].append(m) for m in ms]
        want = {l['id']: set() for l in IL}
        tl = a['e']['tl_f'] if a['end'] == 'b' else a['e']['tl_b']; used = False
        if tl:
            t = [set({'slight_left': 'left', 'sharp_left': 'left', 'slight_right': 'right', 'sharp_right': 'right', 'reverse': 'uturn', '': 'through', 'none': 'through', 'merge_to_left': 'through', 'merge_to_right': 'through'}.get(x, x) for x in s.split(';')) for s in tl.split('|')][::-1]
            if len(t) >= nc:
                if len(t) > nc:   # drop duplicated middle lanes
                    while len(t) > nc:
                        k = next((i for i in range(len(t) - 1) if t[i] == t[i+1]), None)
                        if k is None: t[1] |= t.pop(0) if len(t) > 1 else set()
                        else: t.pop(k)
                for l, s in zip(car, t): want[l['id']] = {x for x in s if by[x]}
                if by['uturn'] and 'left' in t[-1]: want[car[-1]['id']].add('uturn')
                used = all(any(k in w for w in want.values()) for k in by if by[k] and k != 'uturn')
        if not used:
            want = {l['id']: set() for l in IL}; T, L, R, U = (bool(by[k]) for k in ('through', 'left', 'right', 'uturn')); LU = {k for k in ('left', 'uturn') if by[k]}
            if nc == 1: want[car[0]['id']] = {k for k in by if by[k]}
            elif nc:
                if T:
                    for l in car: want[l['id']].add('through')
                    if LU:
                        w = want[car[-1]['id']]; w |= LU
                        if L and (signal or nc >= 3) or (not L and signal and nc >= 3): w.discard('through')
                    if R: want[car[0]['id']].add('right')
                elif L and R:
                    k = (nc + 1) // 2
                    for i, l in enumerate(car): want[l['id']].add('right' if i < nc - k else 'left')
                    if U: want[car[-1]['id']].add('uturn')
                else:
                    x = 'left' if L else 'right' if R else 'uturn'
                    for l in car: want[l['id']].add(x)
                    if U: want[car[-1]['id']].add('uturn')
        for l in mot: want[l['id']] = {k for k in ('through', 'right') if by[k]} or {k for k in by if by[k]}
        res = []
        for m in ms:
            k = m[4]; O = self.out_lanes(m[1]); oc = [o for o in O if o['kind'] != 'moto'] or O; om = [o for o in O if o['kind'] == 'moto'] or oc[:1]
            src = [l for l in car if k in want[l['id']]]
            if not O: continue
            if k == 'through':
                hasm = bool(om and om[0]['kind'] == 'moto')
                # align on lateral order; if fewer outputs drop lanes that have other choices
                off = 0
                if len(src) > len(oc):
                    ex = len(src) - len(oc); keep = src[:]
                    for l in (src[::-1] if True else src):
                        if ex and len(want[l['id']]) > 1 and l is not src[0]: keep.remove(l); want[l['id']].discard('through'); ex -= 1
                    if ex and 'right' in want[src[0]['id']] and src[0] in keep and len(keep) > 1: keep.remove(src[0]); want[src[0]['id']].discard('through'); ex -= 1
                    src = keep
                lead = car.index(src[0]) if src else 0
                shift = lead if len(src) + lead <= len(oc) else max(0, len(oc) - len(src)) if lead else 0
                for i, l in enumerate(src): res.append((l, oc[min(i + shift, len(oc) - 1)], k, m))
                if len(src) + shift < len(oc) and src: m.append(1)
                for l in mot: res.append((l, om[0], k, m))
            elif k == 'right':
                for i, l in enumerate(src): res.append((l, oc[min(i, len(oc) - 1)], k, m))
                for l in mot: 
                    if k in want[l['id']]: res.append((l, om[0], k, m))
            else:
                for i, l in enumerate(src[::-1]):
                    if i < len(oc) or len(want[l['id']]) == 1: res.append((l, oc[max(len(oc) - 1 - i, 0)], k, m))
                for l in mot:
                    if k in want[l['id']]: res.append((l, om[0], k, m))
        return res
    def conn(self, jid, a, b, k, pts):
        l = dict(id=self.nl, road=None, junction=jid, dir=1, idx=a['idx'], n=1, kind='moto' if 'moto' in (a['kind'], b['kind']) else a['kind'] if a['kind'] == b['kind'] else 'mixed', width=min(a['width'], b['width']),
                 speed=min(a['speed'], b['speed']), P=Path(pts), left=None, right=None, next=[b['id']], prev=[a['id']], turn=k, arrows=None, group=None, stop=None, yields=[], frm=a, to=b)
        self.nl += 1; self.lanes.append(l); a['next'].append(l['id']); b['prev'].append(l['id']); return l
    def link_lanes(self, jid, a, b, k):
        A, B = a['P'], b['P']; return self.conn(jid, a, b, k, best_curve(A.p[-1], A.dir(A.L, .8), B.p[0], B.dir(0, .8)))
    # ---- junctions --------------------------------------------------------------------
    def build_junctions(self):
        self.restrictions(); self.sig = self.signal_clusters()
        for c, arms in self.C.items():
            if len(arms) == 1 and arms[0]['node'] in self.bnd: self.boundary(arms[0]); continue
            jid = len(self.junctions); J = dict(id=jid, x=0, z=0, poly=[], roundabout=False, signal=None, control='priority', name='')
            self.junctions.append(J); J['_c'] = c; J['_arms'] = arms; conns = []
            for a in arms: a['j'] = jid
            if len(arms) == 1 and not self.internal[c]:
                a = arms[0]; IL, OL = self.in_lanes(a), self.out_lanes(a); J['deadEnd'] = True
                for l, o in zip(IL, OL):
                    d = l['P'].dir(l['P'].L); conns.append(self.conn(jid, l, o, 'uturn', best_curve(l['P'].p[-1], d, o['P'].p[0], o['P'].dir(0))))
            elif c in self.rings: conns = self.ring_junction(jid, c, arms); J['roundabout'] = True
            else:
                sg = c in self.sig and len(arms) > 2; M = self.movements(c, arms); J['_M'] = M; ass = []
                for a in arms:
                    ms = [m for m in M if m[0] is a]
                    if ms: ass += self.assign(a, ms, sg)
                    has = {x[0]['id'] for x in ass}; IL = self.in_lanes(a)
                    for l in IL:
                        if ms and l['id'] not in has:
                            q = [x for x in ass if x[0]['road'] == l['road'] and x[0]['dir'] == l['dir']]
                            if q: x = min(q, key=lambda x: (x[0]['kind'] != l['kind'], abs(x[0]['idx'] - l['idx']), abs(x[3][2]))); O = self.out_lanes(x[3][1]); ass.append((l, O[max(0, min(len(O) - 1, x[1]['idx'] + l['idx'] - x[0]['idx']))], x[2], x[3]))
                fed = collections.Counter(o['id'] for _, o, _, _ in ass)
                for b in arms:     # feed starving out lanes
                    for o in self.out_lanes(b):
                        if fed[o['id']]: continue
                        c2 = [x for x in ass if x[3][1] is b and (x[0]['kind'] == 'moto' or o['kind'] != 'moto')] or [x for x in ass if x[3][1] is b]
                        if not c2: continue
                        x = min(c2, key=lambda x: (abs(x[1]['idx'] - o['idx']), abs(x[3][2]))); ass.append((x[0], o, x[2], x[3])); fed[o['id']] += 1
                seen = set()
                for l, o, k, m in ass:
                    if (l['id'], o['id']) in seen: continue
                    seen.add((l['id'], o['id'])); q = self.link_lanes(jid, l, o, k); q['ia'], q['oa'] = m[0], m[1]; conns.append(q)
                if sg: J['control'] = 'signal'
            J['_conns'] = conns; self.junction_poly(J, arms, conns)
            nm = []
            for a in sorted(arms, key=lambda a: -a['e']['rank']):
                if a['e']['name'] and a['e']['name'] not in nm: nm.append(a['e']['name'])
            J['name'] = ' – '.join(nm[:2]) + ('' if len(nm) != 1 else '')
        for J in self.junctions: self.control(J)
    def signal_clusters(self):
        S = set()
        for n, t in self.NT.items():
            if t.get('highway') != 'traffic_signals' : continue
            for e in self.edges:
                if n in e['nodes'][0:1] + e['nodes'][-1:]: S.add(self.find(n)); break
                if n in e['nodes']:
                    if e.get('int') and self.find(e['a']) == self.find(e['b']): S.add(self.find(e['a'])); break
                    s = LineString([self.N[q] for q in e['nodes']]).project(Point(self.N[n])); 
                    toA = s < e['L'] / 2
                    if e['ow']: toA = s < 18 and s < e['L'] / 2
                    D = s if toA else e['L'] - s
                    if D < 60: S.add(self.find(e['a'] if toA else e['b']))
                    break
        return S
    def ring_junction(self, jid, c, arms):
        R = [e for e in self.internal[c] if e['ring']]; order = [R[0]]; rest = R[1:]
        while rest:
            nx = next((e for e in rest if e['a'] == order[-1]['b']), None)
            if nx is None: break
            order.append(nx); rest.remove(nx)
        p = np.vstack([e['path'].p[:-1] for e in order]); ring = Path(np.vstack([p, p[:1]])); C = np.array(Polygon(ring.p).centroid.coords[0])
        nr = max(1, min(3, order[0]['nf'])); w = 3.9; th = np.linspace(0, 2 * np.pi, 361)
        # smooth radius profile
        ang = np.unwrap(np.arctan2(ring.p[:, 1] - C[1], ring.p[:, 0] - C[0])); rad = np.hypot(*(ring.p - C).T); per = 2 * np.pi; sgn = np.sign(ang[-1] - ang[0])
        o = np.argsort(ang % per); rr = np.interp(th, (ang % per)[o], rad[o], period=per); ker = np.ones(41) / 41; rr = np.convolve(np.r_[rr[-21:-1], rr, rr[1:21]], ker, 'valid')
        def rp_(t, off): r = np.interp(t % per, th, rr) + off; return C + r * np.array([math.cos(t), math.sin(t)])
        offs = [((nr - 1) / 2 - i) * w for i in range(nr)]    # idx0 = outer (right-hand; circulation is counter-clockwise from above)
        ev = []
        for a in arms:
            q = a['path'].at(a['trim']); t = math.atan2(q[1] - C[1], q[0] - C[0]); Rm = float(np.interp(t % per, th, rr)); half = a['e']['width'] / 2 / Rm
            d = min(13 / Rm, .45)
            if self.in_lanes(a): ev.append([(t * sgn + d * .9) % per, 'in', a])
            if self.out_lanes(a): ev.append([(t * sgn - d * .9) % per, 'out', a])
        ev.sort(key=lambda x: x[0])
        for i in range(len(ev)):     # keep a minimum spacing
            j = (i + 1) % len(ev); g = (ev[j][0] - ev[i][0]) % per
            if g < .06: ev[j][0] = (ev[i][0] + .06) % per
        ev.sort(key=lambda x: x[0]); conns = []; segs = [[None] * len(ev) for _ in range(nr)]; n = len(ev)
        for r in range(nr):
            for i in range(n):
                t0 = ev[i][0]; t1 = ev[(i + 1) % n][0]; g = (t1 - t0) % per or per; k = max(2, int(g / .06))
                pts = [rp_((t0 + g * q / k) * sgn, offs[r]) for q in range(k + 1)]
                l = dict(id=self.nl, road=None, junction=jid, dir=1, idx=r, n=nr, kind='mixed', width=w, speed=30, P=Path(smooth(dedupe(np.array(pts), .6))), left=None, right=None, next=[], prev=[], turn='through', arrows=None, group=None, stop=None, yields=[], ring=True, frm=None, to=None)
                self.nl += 1; self.lanes.append(l); segs[r][i] = l; conns.append(l)
            for i in range(n): a, b = segs[r][i], segs[r][(i + 1) % n]; a['next'].append(b['id']); b['prev'].append(a['id'])
        for r in range(nr - 1):
            for i in range(n): segs[r][i]['left'] = segs[r+1][i]['id']; segs[r+1][i]['right'] = segs[r][i]['id']
        for i, (t, k, a) in enumerate(ev):
            if k == 'in':
                for l in self.in_lanes(a):
                    r = min(l['idx'], nr - 1); o = segs[r][i]; q = self.link_lanes(jid, l, o, 'right'); q['ia'] = a; conns.append(q)
                    q['yields'] = [segs[x][i-1]['id'] for x in range(r + 1)] + [segs[x][i-2]['id'] for x in range(r + 1) if segs[x][i-1]['P'].L < 12]
            else:
                O = self.out_lanes(a)
                for o in O:
                    r = min(o['idx'], nr - 1); q = self.link_lanes(jid, segs[r][i-1], o, 'right'); q['oa'] = a; conns.append(q)
        self.warn['ring'] += 1
        J = self.junctions[jid]; J['_ringpoly'] = Polygon([rp_(t, offs[0] + w / 2 + .3) for t in np.linspace(0, per, 73)[:-1]], [[rp_(t, offs[-1] - w / 2 - .5) for t in np.linspace(0, per, 49)[:-1]]])
        return conns
    def junction_poly(self, J, arms, conns):
        dead = J.get('deadEnd'); ranks = sorted((a['e']['rank'] for a in arms), reverse=True); mr = ranks[min(2, len(ranks) - 1)]
        r = 9. if mr >= 5 else 6. if mr >= 4 else 4.5
        parts = [LineString(l['P'].p).buffer(l['width'] / 2 + .45, cap_style='flat') for l in conns if l['P'].L > .5]
        parts = [LineString(l['P'].p).buffer(l['width'] / 2 + .45, cap_style='round' if l.get('ring') else 'flat') for l in conns if l['P'].L > .5]
        for a in arms: parts.append(corridor(a['path'].sub(0 if not (dead or J['roundabout']) else max(a['trim'] - 1, 0), min(a['trim'] + r + 1, a['path'].L)), a['e']['width']))
        if not J['roundabout']: parts += [e['cor'] for e in self.internal[J['_c']]]
        else: parts.append(J['_ringpoly'])
        if dead: e0 = arms[0]['path']; parts.append(Point(e0.at(arms[0]['trim'] ) - e0.dir(arms[0]['trim']) * 5.2).buffer(7.2, quad_segs=10))
        U = unary_union(parts).buffer(.05); U = U.buffer(r, quad_segs=6).buffer(-r - .05, quad_segs=6)
        ends = []
        for a in arms:
            s = a['trim']; q = a['path'].at(s); d = a['path'].dir(s); n = np.array([-d[1], d[0]]); w = a['e']['width'] / 2
            ends.append((q, d, n, w)); far = corridor(a['path'].sub(s, min(s + 60, a['path'].L)), a['e']['width'] + .02); x = w + 1.6
            U = U.difference(Polygon([q - n * x, q + n * x, q + n * x + d * (r + 6), q - n * x + d * (r + 6)])).difference(far)
        for i, (q, d, n, w) in enumerate(ends):
            for q2, d2, n2, w2 in ends[i+1:]:
                if float(d @ d2) > .9 and abs(float((q2 - q) @ d)) < 3 and math.hypot(*(q2 - q)) < w + w2 + 2 * r + 2:
                    U = U.difference(unary_union([Polygon([q - n * w, q + n * w, q + n * w + d * 25, q - n * w + d * 25]), Polygon([q2 - n2 * w2, q2 + n2 * w2, q2 + n2 * w2 + d * 25, q2 - n2 * w2 + d * 25])]).convex_hull)
        ps = polys(make_valid(U))
        if not ps: self.warn['nopoly'] += 1; return
        P = max(ps, key=lambda p: p.area); holes = [Polygon(h) for h in P.interiors]
        for h in holes:
            if h.area > 12 and h.buffer(-.8).area > 2: self.islands.append(h.buffer(-.15))
        P = Polygon(P.exterior).simplify(.04); J['_P'] = P; J['_ends'] = ends; J['poly'] = rp(list(P.exterior.coords)[:-1]); c = P.representative_point() if not P.contains(P.centroid) else P.centroid
        J['x'], J['z'] = R2(c.x), R2(c.y)
    def boundary(self, a):
        """map edge: hidden turning loop (two-way) or paired one-ways later"""
        IL, OL = self.in_lanes(a), self.out_lanes(a)
        if IL and OL:
            for i, l in enumerate(IL):
                o = OL[min(i, len(OL) - 1)]; A, B = l['P'], o['P']; D = math.hypot(*(A.p[-1] - B.p[0]))
                q = self.conn(None, l, o, 'uturn', best_curve(A.p[-1], A.dir(A.L), B.p[0], B.dir(0))); q['edge'] = True
            for o in OL:
                if not o['prev']: o['prev'] = list(OL[0]['prev']); 
        elif IL: self.bout.append(a)
        else: self.bin.append(a)
    def pair_boundary(self):
        used = collections.Counter(); prs = []
        def cost(a, b): 
            q = a['path'].at(0); D = math.hypot(*(q - b['path'].at(0))); d = float(a['path'].dir(1) @ b['path'].dir(1))
            v = b['path'].at(0) - q; di = -a['path'].dir(1); left = float(v @ np.array([di[1], -di[0]])) > 0
            return D + (0 if a['e']['name'] == b['e']['name'] else 25) + (0 if d > .7 else 60) + (0 if left else 40)
        need = list(self.bin)
        for a in sorted(self.bout, key=lambda a: min([cost(a, b) for b in self.bin] or [1e9])):
            c = [(cost(a, b) + 30 * used[id(b)], i) for i, b in enumerate(self.bin)]
            if c and min(c)[0] < 130: b = self.bin[min(c)[1]]; used[id(b)] += 1; prs.append((a, b, False))
            elif self.bin: prs.append((a, self.bin[min(c)[1]], True)); used[id(self.bin[min(c)[1]])] += 1
        for b in self.bin:
            if not used[id(b)] and self.bout: a = min(self.bout, key=lambda a: cost(a, b)); prs.append((a, b, cost(a, b) > 130))
        for a, b, tele in prs:
            IL, OL = self.in_lanes(a), self.out_lanes(b)
            for i in range(max(len(IL), len(OL))):
                l = IL[min(i, len(IL) - 1)]; o = OL[min(i, len(OL) - 1)]
                if tele:
                    l['edge'] = True; o['prev'].append(l['id'])
                    if 'respawn' not in l and not l['next']: l['respawn'] = o['id']; l['next'].append(o['id'])
                else:
                    A, B = l['P'], o['P']; p0, d0, p1, d1 = A.p[-1], A.dir(A.L), B.p[0], B.dir(0); D = math.hypot(*(p1 - p0))
                    pts = best_curve(p0, d0, p1, d1)
                    q = self.conn(None, l, o, 'uturn', pts); q['edge'] = True
    # ---- control: conflicts, signals, yields ---------------------------------------------
    def control(self, J):
        cs = [l for l in J['_conns'] if not l.get('ring')]
        if J['roundabout'] or J.get('deadEnd'): return
        ls = [l['P'].ls() for l in cs]; n = len(cs); X = collections.defaultdict(set)
        for i in range(n):
            for j in range(i + 1, n):
                a, b = cs[i], cs[j]
                if a['frm'] is b['frm']: continue
                lim = 1.5 if 'moto' in (a['kind'], b['kind']) else 1.9
                if a['to'] is b['to'] or ls[i].distance(ls[j]) < lim: X[i].add(j); X[j].add(i)
        J['_X'] = [(cs[i], cs[j]) for i in X for j in X[i] if i < j]
        rk = lambda l: l['ia']['e']['rank'] ; hd = lambda l: l['frm']['P'].dir(l['frm']['P'].L)
        if J['control'] == 'signal':
            G = collections.OrderedDict()
            for i, l in enumerate(cs):
                f = l['frm']; allk = {q['turn'] for q in cs if q['frm'] is f}
                k = 'L' if allk <= {'left', 'uturn'} else 'M'; G.setdefault((id(l['ia']), k), []).append(i)
            keys = list(G); conf = {k: set() for k in keys}; arm = {(id(l['ia'])): l['ia'] for l in cs}
            for a in keys:
                for b in keys:
                    if a[0] != b[0] and any(j in X[i] for i in G[a] for j in G[b]): conf[a].add(b)
            wt = lambda k: arm[k[0]]['e']['rank'] * 10 + len({cs[i]['frm']['id'] for i in G[k]}) + (-4 if k[1] == 'L' else 0)
            # exact-ish minimum phase cover by trying several orderings
            best = None
            for seed in range(60):
                o = sorted(keys, key=(lambda k: -wt(k)) if seed == 0 else (lambda k: h01(seed, k[1], arm[k[0]]['e']['id'])))
                ph = []
                for k in o:
                    for p in ph:
                        if not (p & conf[k]): p.add(k); break
                    else: ph.append({k})
                sc = (len(ph), sum(max(wt(k) for k in p) for p in ph))
                if best is None or sc < best[0]: best = (sc, ph)
            ph = sorted(best[1], key=lambda p: -max(wt(k) for k in p))
            if len(ph) == 1 and len(keys) > 1: pass
            dur = []
            for p in ph:
                m = max(p, key=wt); r = arm[m[0]]['e']['rank']; onlyL = all(k[1] == 'L' for k in p)
                dur.append(14 if onlyL else (30 if r >= 5 else 20))
            tot = sum(dur) + 5 * len(ph)
            if tot > 120: f = max((120 - 5 * len(ph)) / sum(dur), .5); dur = [max(10, round(d * f)) for d in dur]
            if len(ph) == 1: dur = [35]
            t = 0; T = []
            for d in dur: T.append((t, t + d)); t += d + 5
            cyc = t if len(ph) > 1 else t + 15; groups = []; gi = 0
            for k in keys:
                i = next(i for i, p in enumerate(ph) if k in p); a, b = T[i]
                # extend through neighbouring phases when compatible
                j = i + 1
                while j < len(ph) and not (ph[j] & conf[k]): b = T[j][1]; j += 1
                j = i - 1
                if j >= 0 and not (ph[j] & conf[k]) and all(not (conf[k] & {q}) for q in keys if q in ph[j]):
                    a = T[j][0]
                gid = f"{J['id']}:{gi}"; gi += 1; groups.append([k, gid, a, b])
            # verify extensions pairwise
            for x in groups:
                for y in groups:
                    if y[0] in conf[x[0]] and not (x[3] + 4 <= y[2] or y[3] + 4 <= x[2]):
                        for z in (x, y): i = next(i for i, p in enumerate(ph) if z[0] in p); z[2], z[3] = T[i]
            for k, gid, a, b in groups:
                for i in G[k]: cs[i]['group'] = gid; cs[i]['frm']['group'] = gid
            J['signal'] = dict(cycle=cyc, groups=[dict(id=g, green=[a, b], yellow=3) for _, g, a, b in groups])
        else:
            rs = [a['e']['rank'] for a in J['_arms']]
            thr = [l for l in cs if l['turn'] == 'through']
            J['control'] = 'equal' if len(J['_arms']) > 2 and max(rs) - min(rs) < .6 and max(rs) < 4.5 else 'priority'
        gr = {g['id']: g['green'] for g in J['signal']['groups']} if J['signal'] else {}
        for a, b in J['_X']:
            same = a['ia'] is b['ia']
            if J['signal'] and not same:
                ga, gb = gr[a['group']], gr[b['group']]
                if ga[1] + 3 <= gb[0] or gb[1] + 3 <= ga[0]: continue
            ra, rb = rk(a), rk(b); w = {'through': 3, 'right': 2, 'left': 1, 'uturn': 0}; ha, hb = hd(a), hd(b); cr = ha[0]*hb[1]-ha[1]*hb[0]; dt = float(ha @ hb)
            if same: lo = a if w[a['turn']] < w[b['turn']] else b if w[a['turn']] > w[b['turn']] else (a if a['frm']['idx'] > b['frm']['idx'] else b)
            elif abs(ra - rb) >= .5: lo = a if ra < rb else b
            elif dt < -.7: lo = a if w[a['turn']] < w[b['turn']] else b
            elif dt > .7: lo = a if w[a['turn']] < w[b['turn']] else b if w[a['turn']] > w[b['turn']] else a
            else:  # crossing approaches: vehicle coming from the right goes first. b comes from a's right if b's heading points to a's left
                lo = a if cr < 0 else b
                if J['control'] == 'priority' and w[a['turn']] != w[b['turn']] and 'uturn' in (a['turn'], b['turn']): lo = a if a['turn'] == 'uturn' else b
            hi = b if lo is a else a
            if hi['id'] not in lo['yields']: lo['yields'].append(hi['id'])
        for l in cs:   # arrows on approach lanes
            f = l['frm']; f.setdefault('_t', set()).add(l['turn'])
    # ---- SCC over lanes, drop roads outside, redo ----------------------------------------
    def scc_bad(self):
        import scipy.sparse as sp, scipy.sparse.csgraph as cg
        ix = {l['id']: i for i, l in enumerate(self.lanes)}; I, K = [], []
        for l in self.lanes:
            for q in l['next']: I.append(ix[l['id']]); K.append(ix[q])
            for q in (l['left'], l['right']):
                if q is not None: I.append(ix[l['id']]); K.append(ix[q])
        n = len(self.lanes); k, lab = cg.connected_components(sp.csr_matrix((np.ones(len(I)), (I, K)), (n, n)), directed=True, connection='strong')
        big = np.bincount(lab).argmax(); self.scc = (lab == big).mean(); bad = set()
        for l, x in zip(self.lanes, lab):
            if x != big and l['road'] is not None: bad.add(l['road'])
        return bad
    def compile_graph(self):
        self.absorb(); self.load_segments(); self.at_grade()
        for it in range(8):
            self.prune(); self.cluster(); self.bout, self.bin = [], []; self.build_roads(); self.build_junctions(); self.pair_boundary()
            bad = self.scc_bad(); print(f'pass {it}: roads {len(self.roads)} junctions {len(self.junctions)} lanes {len(self.lanes)} scc {self.scc:.3f} badroads {len(bad)}', flush=True)
            if not bad: break
            for e in self.ext:
                if e['rid'] in bad: self.kill(e, 'scc')

if __name__ == '__main__':
    import build_map_dress as D     # scenery, markings, signs, export
    for m in [a for a in sys.argv[1:] if not a.startswith('-')]:
        c = Compiler(m); c.compile_graph(); D.dress(c); D.export(c, OUT)
        if '--png' in sys.argv: D.png(c)
