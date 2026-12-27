"""Scenery, markings, signs, export and debug drawing for build_map.py"""
import json, math, os, gzip, collections
import numpy as np
from shapely.geometry import LineString, Point, Polygon, box
from shapely.ops import polygonize, linemerge
from shapely.affinity import translate
from shapely.validation import make_valid
from shapely import STRtree, prepare
from build_map import Path, corridor, polys, R2, rp, h01, num, yaw_of, adapt, RANK, unary_union

def rn(d): return np.array([-d[1], d[0]])

def area_polys(c, pred):
    """closed ways + multipolygon relations matching pred(tags)"""
    out = []; W, N = c.W, c.N
    for w in W.values():
        t = w.get('tags') or {}
        if pred(t) and len(w['nodes']) > 3 and w['nodes'][0] == w['nodes'][-1]:
            p = Polygon([N[n] for n in w['nodes'] if n in N]); out += [(q, t) for q in polys(make_valid(p))]
    for r in c.RL:
        t = r.get('tags') or {}
        if t.get('type') not in ('multipolygon', 'building') or not pred(t): continue
        ls = [LineString([N[n] for n in W[m['ref']]['nodes'] if n in N]) for m in r['members'] if m['type'] == 'way' and m['role'] in ('outer', 'outline', '') and m['ref'] in W and sum(n in N for n in W[m['ref']]['nodes']) > 1]
        inn = [LineString([N[n] for n in W[m['ref']]['nodes'] if n in N]) for m in r['members'] if m['type'] == 'way' and m['role'] == 'inner' and m['ref'] in W and sum(n in N for n in W[m['ref']]['nodes']) > 1]
        if not ls: continue
        P = list(polygonize(linemerge(ls) if len(ls) > 1 else ls)); H = unary_union(list(polygonize(inn))) if inn else None
        if not P:   # open ring cut by the extract: close it on the map frame
            cuts = unary_union([l for l in ls] + [box(*c.b).buffer(400).exterior]); P = []
            c.warn['open-multipolygon'] += 1
        for p in P: out += [(q, t) for q in polys(make_valid(p).difference(H) if H else make_valid(p))]
    return out
def rings(g, minA=4, tol=.25):
    """polygons without holes (holes are bridged by splitting)"""
    out = []
    for p in polys(g):
        if p.area < minA: continue
        if p.interiors:
            h = max(p.interiors, key=lambda r: Polygon(r).area); x = Polygon(h).centroid.x; b = p.bounds
            out += rings(p.intersection(box(b[0]-1, b[1]-1, x, b[3]+1)), minA, tol) + rings(p.intersection(box(x, b[1]-1, b[2]+1, b[3]+1)), minA, tol)
        else:
            q = p.simplify(tol)
            if q.geom_type == 'Polygon' and not q.is_empty: out.append(q)
    return out

def dress(c):
    cfg = c.cfg; b = c.b; O = c.O = {k: [] for k in ('crossings', 'medians', 'markings', 'buildings', 'parks', 'water', 'trees', 'lamps', 'signs', 'pois', 'spawns', 'railways')}
    ext = c.ext; road_g = [corridor(e['P'], e['width']) for e in ext]; jp = [(J['_P'], J['id']) for J in c.junctions if J.get('_P')]
    allg = road_g + [p for p, _ in jp]; T = STRtree(allg); nr = len(road_g)
    paved = unary_union(allg); prepare(paved); c.paved = paved
    armj = {}
    for J in c.junctions:
        for a in J['_arms']: armj[(a['e']['id'], a['end'])] = (J, a)
    byid = {e['id']: e for e in ext}
    # ---------------- sidewalks & medians
    want = lambda e: 0 if e['cls'] == 'motorway' or cfg.get('expressway') and e['rank'] > 6.4 else 4.5 if e['rank'] >= 5 else 3.5 if e['rank'] >= 4 else 2.2 if e['rank'] >= 2.5 else 1.2
    med = []
    for i, e in enumerate(ext):
        P = e['P'].res(5); t = P.tang(); sw = [0, 0]; e['gap'] = [None, None]
        for sd, sg in ((0, -1), (1, 1)):
            free = []; medg = []
            for q, d in list(zip(P.p, t))[1:-1] or [(P.at(P.L / 2), P.dir(P.L / 2))]:
                n = rn(d) * sg; A = q + n * (e['width'] / 2 + .05); B = A + n * 16; l = LineString([A, B]); D = 16; who = None
                for k in T.query(l, predicate='intersects'):
                    if k == i: continue
                    x = l.intersection(allg[k]).distance(Point(A))
                    if x < D: D, who = x, k
                free.append(D); medg.append(who if who is not None and who < nr and D < 15 and abs(float(ext[who]['P'].dir(LineString(ext[who]['P'].p).project(Point(q))) @ d)) > .9 else None)
            m = [x for x in medg if x is not None]; F = float(np.percentile(free, 15)) if free else 6
            if len(m) > .5 * len(medg) and (F < 14 if e['rank'] >= 5 else F < 5): e['gap'][sd] = (collections.Counter(m).most_common(1)[0][0], float(np.median(free)))
            else:
                w = min(want(e), F - .4); w2 = min(want(e), (F - .4) / 2 if m else F - .4); sw[sd] = R2(max(w2, 0)) if w2 >= .8 else 0
        e['sw'] = sw; c.roads[e['rid']]['sidewalk'] = sw
        for sd in (0, 1):
            if e['gap'][sd]: med.append(tuple(sorted((i, e['gap'][sd][0]))))
    ms = []
    for i, k in set(med):
        U = road_g[i].union(road_g[k]); M = U.buffer(8.2, join_style='mitre').buffer(-8.2, join_style='mitre').difference(U.buffer(.02)); ms.append(M)
    M = unary_union(ms).difference(paved.buffer(.03)) if ms else Polygon()
    M = M.buffer(-.2).buffer(.2, join_style='mitre')
    c.med = [p for p in rings(M, 3, .08)] + [q for h in c.islands for q in rings(h, 4, .08)]
    O['medians'] = [dict(poly=rp(p.exterior.coords[:-1])) for p in c.med]
    # ---------------- crossings / stop lines / markings / arrows
    mk = O['markings']; NT = c.NT
    crossn = [n for n, t in NT.items() if t.get('highway') == 'crossing' or 'crossing' in t]; cn_at = collections.defaultdict(list)
    for e in ext:
        S = set(e['nodes'])
        for n in crossn:
            if n in S: s = LineString(e['P'].p).project(Point(c.N[n])); cn_at[e['id']].append(s)
    def bar(P, s0, s1, w0, w1):   # quad between stations, lateral w0..w1 (right +)
        a, d = P.at(s0), P.dir(s0); f, g = P.at(s1), P.dir(s1); return [a + rn(d) * w0, a + rn(d) * w1, f + rn(g) * w1, f + rn(g) * w0]
    def add_cross(e, s0, s1, j):
        h = e['width'] / 2 - .15; q = bar(e['P'], s0, s1, -h, h); O['crossings'].append(dict(id=len(O['crossings']), poly=rp(q), road=e['rid'], junction=j)); mk.append(dict(type='zebra', poly=rp(q), color='white'))
    def arrow(l, s, ks):
        x = l['P'].at(s); d = l['P'].dir(s); mk.append(dict(type='arrow', x=R2(x[0]), z=R2(x[1]), yaw=round(yaw_of(*d), 3), arrows=ks, color='white'))
    for e in ext:
        P = e['P']; L = P.L; cut = {}
        for end in 'ab':
            Ja = armj.get((e['id'], end)); cut[end] = (0, 0, None)
            if not Ja or Ja[0].get('deadEnd'): continue
            J, a = Ja; sig = J['control'] == 'signal'; into = (e['lf'] if end == 'b' else e['lb'])
            near = [s for s in cn_at[e['id']] if (s if end == 'a' else L - s) < 24]
            z = L > 16 and (sig and e['rank'] >= 2.5 and not (e['link'] and not near) or bool(near)) and e['cls'] != 'motorway'
            D = 4. if e['rank'] >= 5 else 3.; off = 1.0
            if z:
                s0, s1 = (off, off + D) if end == 'a' else (L - off - D, L - off); add_cross(e, s0, s1, J['id']); off += D + 1.2
            cut[end] = (off if z else .3, sig, J)
            minor = not sig and e['rank'] < max(x['e']['rank'] for x in J['_arms']) - .4 and J['control'] == 'priority'
            if into and (sig or (minor and z)) and L > off + 3:
                w = .4 if e['rank'] >= 5 else .3
                for l in into:
                    s = l['P'].L - off; q = l['P'].at(s); n = rn(l['P'].dir(s)) * l['width'] / 2; l['stop'] = [R2(v) for v in (*(q - n), *(q + n))] if sig else None; l['stopS'] = s
                A = into[-1]; B = into[0]; sa = A['P'].L - off; sb = B['P'].L - off
                mk.append(dict(type='stop', pts=rp([A['P'].at(sa) - rn(A['P'].dir(sa)) * A['width'] / 2, B['P'].at(sb) + rn(B['P'].dir(sb)) * B['width'] / 2]), color='white', w=w))
            if into:
                for l in into:
                    ks = [k for k in ('left', 'through', 'right') if k in l.get('_t', ())] + (['uturn'] if l.get('_t') == {'uturn'} else [])
                    if ks and (sig or len(into) > 1 and e['rank'] >= 3.5): l['arrows'] = ks
                    if l['arrows'] and (sig or len(set(map(tuple, (x['arrows'] or [] for x in into)))) > 1 or len(ks) < 2):
                        for q in ((off + 7, off + 32) if L > 60 else (off + 6,)):
                            if L > q + 6 and l['kind'] != 'moto': arrow(l, l['P'].L - q, ks)
        for s in cn_at[e['id']]:
            if 28 < s < L - 28 and e['rank'] >= 3.5: add_cross(e, s - 1.5, s + 1.5, None)
        if L < 4 or e['ring']: continue
        zs = sorted((min(x[1] for x in [(0, 0)]), 0) for _ in ()) ; s0, s1 = cut['a'][0], L - cut['b'][0]
        def line(o, a, bb, ty, col, dash=None, w=.15):
            if bb - a < 1.5: return
            m = dict(type=ty, pts=rp(adapt(P.sub(a, bb).offset(o), .03, 25)), color=col, w=w)
            if dash: m['dash'] = dash
            mk.append(m)
        half = e['width'] / 2 - e['mg']; big = e['rank'] >= 5
        solid_b = 30 if cut['b'][1] else 15 if cut['b'][2] is not None and e['rank'] >= 4 else 0; solid_a = 30 if cut['a'][1] else 15 if cut['a'][2] is not None and e['rank'] >= 4 else 0
        ds = [2, 6] if not (big or e['cls'] == 'motorway') else [3, 9]
        def lanes_lines(right_edge, lw, dirn):
            o = right_edge
            for w in lw[:-1]:
                o -= w; off = o * dirn; sol = min(solid_b if dirn == 1 else solid_a, (s1 - s0) * .5)
                if dirn == 1: line(off, s0, s1 - sol, '2.1', 'white', ds); line(off, s1 - sol, s1, '2.2', 'white')
                else: line(off, s0 + sol, s1, '2.1', 'white', ds); line(off, s0, s0 + sol, '2.2', 'white')
        if e['ow']: lanes_lines(half - e['sh'], e['lw'], 1)
        else:
            lanes_lines(half, [e['wl']] * e['nf'], 1); lanes_lines(half, [e['wl']] * e['nb'], -1)
            if e['nf'] + e['nb'] >= 4: line(-.12, s0, s1, '1.3', 'yellow'); line(.12, s0, s1, '1.3', 'yellow')
            elif L > 22 and e['cls'] not in ('service', 'living_street'):
                sa = min(solid_a, (s1 - s0) * .3); sb = min(solid_b, (s1 - s0) * .3)
                line(0, s0, s0 + sa, '1.2', 'yellow'); line(0, s0 + sa, s1 - sb, '1.1', 'yellow', [2, 4]); line(0, s1 - sb, s1, '1.2', 'yellow')
        if big or e['cls'] == 'motorway':
            for o in (-half, half - e['sh']): line(o, s0 if cut['a'][2] else 0, s1, '3.1', 'white')
    # ---------------- areas
    fr = box(b[0] - 60, b[1] - 60, b[2] + 60, b[3] + 60); blk = paved.buffer(1.0)
    wat = [p for p, t in area_polys(c, lambda t: t.get('natural') == 'water' or t.get('waterway') == 'riverbank')]
    for w in c.W.values():
        t = w.get('tags') or {}
        if t.get('waterway') in ('river', 'canal', 'stream') and t.get('tunnel') != 'yes':
            p = [c.N[n] for n in w['nodes'] if n in c.N]
            if len(p) > 1: wat.append(LineString(p).buffer(num(t.get('width'), 14 if t['waterway'] != 'stream' else 4) / 2))
    Wt = unary_union(wat).intersection(fr) if wat else Polygon(); c.waterg = Wt
    O['water'] = [dict(poly=rp(p.exterior.coords[:-1])) for p in rings(Wt.difference(blk), 25, .5)]
    pk = [(p, t) for p, t in area_polys(c, lambda t: t.get('leisure') in ('park', 'garden', 'golf_course', 'pitch', 'playground', 'sports_centre') or t.get('landuse') in ('grass', 'recreation_ground', 'cemetery', 'forest', 'meadow') or t.get('natural') in ('wood', 'grassland', 'scrub'))]
    med_u = unary_union(c.med) if c.med else Polygon()
    Pk = unary_union([p for p, _ in pk]).intersection(fr).difference(Wt).difference(unary_union([blk, med_u])) if pk else Polygon()
    O['parks'] = [dict(poly=rp(p.exterior.coords[:-1])) for p in rings(Pk, 20, .4)]
    keep_out = unary_union([p for p, t in area_polys(c, lambda t: t.get('amenity') in ('school', 'university', 'hospital', 'parking', 'grave_yard', 'fuel') or t.get('landuse') in ('military', 'cemetery', 'construction', 'brownfield', 'greenfield', 'farmland', 'grass', 'industrial', 'basin'))] + [Polygon()])
    # ---------------- buildings
    rt = STRtree([LineString(e['P'].p) for e in ext]); swk = unary_union([corridor(Path(e['P'].offset((e['sw'][1] - e['sw'][0]) / 2).p), e['width'] + sum(e['sw'])) for e in ext if sum(e['sw'])] + [Polygon()]); hard = unary_union([paved.buffer(.6), med_u]); prepare(hard)
    schools = [p for p, t in area_polys(c, lambda t: t.get('amenity') in ('school', 'kindergarten'))]; schu = unary_union(schools + [Polygon()])
    def kind_h(p, t, key):
        ty = t.get('building', 'yes'); A = p.area; lv = num(t.get('building:levels')); h = num(t.get('height')); r = h01(key, 'h')
        if ty in ('school', 'kindergarten', 'university', 'college') or schu.contains(p.centroid): k, d = 'school', 3 + int(r * 2)
        elif ty in ('retail', 'supermarket', 'mall') and A > 1500 or t.get('shop') in ('mall', 'supermarket', 'department_store'): k, d = 'mall', 4
        elif ty in ('apartments', 'dormitory', 'hotel') or t.get('tourism') == 'hotel': k, d = ('apartment', (16 if A > 700 else 7) + int(r * 6))
        elif ty in ('office', 'commercial', 'hospital', 'public', 'government', 'civic', 'industrial', 'warehouse'): k, d = 'office', (2 if ty in ('industrial', 'warehouse') else 5 + int(r * 6))
        elif ty in ('detached', 'villa', 'semidetached_house', 'bungalow'): k, d = 'villa', 3
        elif A < 35: k, d = 'house', 1 + int(r * 2)
        elif A < 260: k, d = 'shophouse', 2 + int(r * 3.6)
        elif A < 900: k, d = ('office' if lv and lv > 6 else 'house'), 3 + int(r * 3)
        else: k, d = 'office' if not lv or lv < 12 else 'apartment', 4 + int(r * 4)
        if lv and lv >= 12 and k in ('house', 'shophouse'): k = 'apartment'
        lv = lv or d; return k, R2(h or lv * 3.4 + (1.2 if k in ('shophouse', 'villa') else .8))
    def front(p):
        cen = p.centroid; i = rt.nearest(cen); ln = rt.geometries[i]; q = ln.interpolate(ln.project(cen))
        co = list(p.exterior.coords); s = 1 if p.exterior.is_ccw else -1; best = None
        for u, v in zip(co[:-1], co[1:]):
            dx, dz = v[0]-u[0], v[1]-u[1]; l = math.hypot(dx, dz)
            if l < 2: continue
            nx, nz = dz / l * s, -dx / l * s; mx, mz = (u[0]+v[0])/2, (u[1]+v[1])/2; vx, vz = q.x - mx, q.y - mz; dd = math.hypot(vx, vz) + 1e-6
            f = (nx * vx + nz * vz) / dd
            if f < .5: continue
            sc = dd - min(l, 12) * .8 - f * 5
            if best is None or sc < best[0]: best = (sc, mx, mz, yaw_of(nx, nz), l, dd)
        return best
    B = []; fr2 = box(b[0] - 30, b[1] - 30, b[2] + 30, b[3] + 30)
    raw = area_polys(c, lambda t: t.get('building') not in (None, 'no', 'roof')); used = []
    for i, (p, t) in enumerate(raw):
        if p.area < 14 or not fr2.contains(p): continue
        if hard.intersects(p):
            q = max(polys(p.difference(hard)) or [Polygon()], key=lambda g: g.area)
            if q.area < .7 * p.area: c.warn['bld-on-road'] += 1; continue
            p = q
        p = p.simplify(.25)
        if p.geom_type != 'Polygon' or len(p.exterior.coords) < 4: continue
        k, h = kind_h(p, t, i); d = dict(poly=rp(p.exterior.coords[:-1]), h=h, kind=k); f = front(p)
        if t.get('name'): d['name'] = t['name']
        if f: d['front'] = [R2(f[1]), R2(f[2]), round(f[3], 3), R2(f[4])]
        B.append(d); used.append(p)
    # infill shophouses
    real = len(B)
    if cfg.get('infill'):
        bt = STRtree(used) if used else None; no = [paved.buffer(.8), Wt.buffer(1), Pk.buffer(.5), keep_out, med_u, swk.buffer(-.15), unary_union([box(*q) for q in cfg.get('nogen', [])] + [Polygon()])]; [prepare(x) for x in no]
        lots = []; grid = collections.defaultdict(list); fr3 = box(*b); xy = np.array([[p.centroid.x, p.centroid.y] for p in used]) if used else np.zeros((0, 2))
        for e in sorted(ext, key=lambda e: -e['rank']):
            if e['bridge'] or e['rank'] > 6.4 or e['cls'] == 'motorway': continue
            P = e['P']
            for sd, sg in ((0, -1), (1, 1)):
                if e['gap'][sd]: continue
                s = 1.5; base = 4 + int(h01(e['id'], sd) * 3) * .5; dp0 = 12 + int(h01(e['id'], sd, 'd') * 7); setb = e['width'] / 2 + e['sw'][sd] + .25; kk = 0
                while s < P.L - 4:
                    w = base + (1 if h01(e['id'], sd, kk) > .8 else 0); kk += 1; m = s + w / 2
                    if s + w > P.L - 1: break
                    q, d = P.at(m), P.dir(m); n = rn(d) * sg; ok = None
                    if h01(e['id'], sd, kk, 'gap') > .05 and len(xy) and (np.hypot(*(xy - q).T) < 130).sum() >= 3:
                        for dp in (dp0, 9.5):
                            a = q + n * setb; pp = Polygon([a - d * w / 2, a + d * w / 2, a + d * w / 2 + n * dp, a - d * w / 2 + n * dp])
                            if not fr3.contains(pp) or any(x.intersects(pp) for x in no) or (bt is not None and any(used[k].distance(pp) < .15 for k in bt.query(pp.buffer(.2)))): continue
                            g = (int(q[0] // 25), int(q[1] // 25))
                            sh = pp.buffer(-.12)
                            if any(sh.intersects(x) for i in (-1, 0, 1) for j in (-1, 0, 1) for x in grid[(g[0]+i, g[1]+j)]): continue
                            ok = pp; grid[g].append(pp); break
                    if ok is not None:
                        r = h01(e['id'], sd, kk, 'l'); lv = 2 + int(r * 3.7) + (1 if e['rank'] >= 5 else 0); f = q + n * setb
                        B.append(dict(poly=rp(ok.exterior.coords[:-1]), h=R2(lv * 3.4 + 1.2), kind='shophouse', front=[R2(f[0]), R2(f[1]), round(yaw_of(*-n), 3), R2(w)], gen=True)); used.append(ok); s += w
                    else: s += 2.5 if h01(e['id'], sd, kk, 'gap') > .05 else w
    O['buildings'] = B; c.nreal = real
    # ---------------- trees, lamps
    bt = STRtree(used) if used else None; trees = O['trees']; tg = collections.defaultdict(list); pv = paved.buffer(.5); prepare(pv)
    def tree(x, z, s, gap=5.):
        k = (int(x // 8), int(z // 8))
        if any(math.hypot(x-u, z-v) < gap for i in (-1, 0, 1) for j in (-1, 0, 1) for u, v in tg[(k[0]+i, k[1]+j)]): return
        pt = Point(x, z)
        if not fr2.contains(pt) or pv.contains(pt): return
        if bt is not None and any(used[q].distance(pt) < .8 for q in bt.query(pt.buffer(1))): return
        tg[k].append((x, z)); trees.append([round(float(x), 1), round(float(z), 1), round(float(s), 1)])
    for n, t in NT.items():
        if t.get('natural') == 'tree': tree(*c.N[n], .9 + .5 * h01(n), 2.)
    lamp = lambda q, f: O['lamps'].append([R2(q[0]), R2(q[1]), round(yaw_of(*f), 3)])
    for e in ext:
        P = e['P']; L = P.L
        for sd, sg in ((0, -1), (1, 1)):
            hw = e['width'] / 2; g = e['gap'][sd]
            if g and g[1] >= 1.2 and ext[g[0]]['id'] > e['id']:
                s = 14
                while s < L - 14: q = P.at(s) + rn(P.dir(s)) * sg * (hw + g[1] / 2); tree(*q, .7 + .4 * h01(e['id'], s)); s += 9
            if e['sw'][sd] >= 2:
                s = 13 + 4 * h01(e['id'], sd); st = 9 if e['rank'] >= 4 else 13
                while s < L - 12: q = P.at(s) + rn(P.dir(s)) * sg * (hw + .95); tree(*q, .75 + .5 * h01(e['id'], sd, round(s))); s += st
        if e['cls'] == 'service': continue
        sides = [1] if e['ow'] or e['width'] < 13 else [0, 1]; st = 32 if e['rank'] >= 4 else 38
        for sd in sides:
            sg = 1 if sd else -1; s = 8 + (st / 2 if sd == 0 else 0)
            while s < L - 5: q = P.at(s); n = rn(P.dir(s)) * sg; lamp(q + n * (e['width'] / 2 + .5), -n); s += st
    # ---------------- signs
    SG = O['signs']; sp = collections.defaultdict(list)
    def sign(code, e, dirn, s, side=1, value=None, text=None, sub=None, out=.7, yaw=None):
        """placed s metres along travel direction dirn, on right (side=1) or left"""
        P = e['P'] if dirn == 1 else e['P'].rev(); s = min(max(s, .5), P.L - .5); q, d = P.at(s), P.dir(s); x = q + rn(d) * side * (e['width'] / 2 + out)
        for k in range(8):
            if not any(math.hypot(*(np.array(o) - x)) < 1.3 for o in sp[(int(x[0] // 20), int(x[1] // 20))]): break
            s = max(s - 1.6, .5); q, d = P.at(s), P.dir(s); x = q + rn(d) * side * (e['width'] / 2 + out)
        sp[(int(x[0] // 20), int(x[1] // 20))].append(tuple(x))
        o = dict(code=code, value=value, x=R2(x[0]), z=R2(x[1]), yaw=round(yaw_of(*-d) if yaw is None else yaw, 3))
        if text: o['text'] = text
        if sub: o['sub'] = sub
        SG.append(o)
    for e in ext:
        L = e['P'].L; rd = c.roads[e['rid']]; ban = set()
        for dirn, start, end in ((1, 'a', 'b'), (-1, 'b', 'a')):
            if dirn == -1 and e['ow']: continue
            Js, Je = armj.get((e['id'], start)), armj.get((e['id'], end)); lanes = e['lf'] if dirn == 1 else e['lb']
            if e['rank'] >= 4 and L > 110 or (rd['speed'] > 60 and L > 60): sign('P.127', e, dirn, 14, value=rd['speed'])
            if e['rank'] >= 5 and L > 650: sign('P.127', e, dirn, L / 2, value=rd['speed'])
            if e['ow'] and not e['opp'] and not e['par'] and Js and L > 30: sign('I.407a', e, 1, 4)
            if all(l['kind'] == 'car' for l in lanes) and e['rank'] >= 5 and L > 60 and Js: sign('P.104', e, dirn, 9)
            if Je and L > 40:
                J, a = Je
                if J.get('deadEnd'): sign('I.405b' if False else 'I.405c', e, dirn, 3) if False else None
                elif J['roundabout']: sign('R.303', e, dirn, L - 2); L > 90 and sign('W.206', e, dirn, L - 45)
                elif J['control'] == 'signal':
                    if L > 140 and e['rank'] >= 4: sign('W.209', e, dirn, L - 70)
                    if len(lanes) >= 2 and e['rank'] >= 4 and L > 70 and any(l['arrows'] for l in lanes): sign('R.411', e, dirn, L - 40, text='|'.join(';'.join(l['arrows'] or ['through']) for l in lanes[::-1]))
                else:
                    mx = max(x['e']['rank'] for x in J['_arms'])
                    if e['rank'] < mx - .4 and J['control'] == 'priority': sign('W.208', e, dirn, L - 3)
                    elif e['rank'] >= 4 and L > 60:
                        d0 = e['P'].dir(L if dirn == 1 else 0) * dirn; sides = set()
                        for x in J['_arms']:
                            if x['e']['rank'] < e['rank'] - .4:
                                v = x['path'].dir(x['trim'] + 1); cr = d0[0]*v[1]-d0[1]*v[0]
                                if abs(cr) > .5: sides.add('right' if cr > 0 else 'left')
                        if sides and h01(e['id'], dirn, 'w') > .35: sign('W.207a' if len(sides) == 2 else 'W.207b' if 'right' in sides else 'W.207c', e, dirn, L - 35)
                for bn in (a.get('banned') or []):
                    if bn['e']['ow'] and bn['end'] == 'b': continue
                    da = -a['path'].dir(a['trim']); db = bn['path'].dir(bn['trim']); ang = -math.degrees(math.atan2(da[0]*db[1]-da[1]*db[0], float(da @ db)))
                    code = 'P.124a' if abs(ang) > 150 else 'P.123a' if ang > 32 else 'P.123b' if ang < -32 else None
                    if code and (code, dirn) not in ban: ban.add((code, dirn)); sign(code, e, dirn, L - 5)
        # no entry at the exit end of a one-way street (seen from the junction)
        if e['ow'] and armj.get((e['id'], 'b')) and L > 20 and e['cls'] != 'motorway':
            J, a = armj[(e['id'], 'b')]
            if not J['roundabout'] and not e['par']:
                f = e['P'].dir(L); 
                if e['opp']: sign('P.102', e, 1, L - 1.2, side=-1, out=.5, yaw=yaw_of(*f))
                else:
                    for sd in (1, -1): sign('P.102', e, 1, L - 1.2, side=sd, yaw=yaw_of(*f))
        # keep-right on median noses
        if e['ow'] and e['opp'] and armj.get((e['id'], 'a')) and e['rank'] >= 4.5 and L > 40: sign('R.302a', e, 1, 1.5, side=-1, out=.5)
        if e['rank'] >= 4 and L > 160 and not e['link'] and e['cls'] != 'motorway':
            r = h01(e['id'], 'park')
            if e['rank'] >= 5 or r > .6: sign('P.130' if r > .5 else 'P.131a', e, 1, 45)
    for x in O['crossings']:
        e = next(q for q in ext if q['rid'] == x['road']) if False else ext[x['road']]; m = np.mean(x['poly'], 0); s = LineString(e['P'].p).project(Point(m)); L = e['P'].L
        if e['rank'] < 3.5: continue
        sign('I.423a', e, 1, s, side=1); 
        if not e['ow']: sign('I.423a', e, -1, L - s, side=1)
        if x['junction'] is None:
            sign('W.224', e, 1, s - 35)
            if not e['ow']: sign('W.224', e, -1, L - s - 35)
    rls = [LineString(e['P'].p) for e in ext]; rtt = STRtree(rls)
    def near_road(p, maxd, minrank=0):
        best = None
        for k in rtt.query(p.buffer(maxd)):
            if ext[k]['rank'] < minrank: continue
            d = rls[k].distance(p)
            if d <= maxd and (best is None or d < best[0]): best = (d, k)
        return best
    done = set()
    for p in schools + [Point(c.N[n]) for n, t in NT.items() if t.get('amenity') in ('school', 'kindergarten')]:
        for k in rtt.query(p.buffer(28)):
            e = ext[k]
            if k in done or rls[k].distance(p) > 28 or e['P'].L < 60: continue
            done.add(k); s = rls[k].project(p.centroid if p.geom_type != 'Point' else p); sign('W.225', e, 1, max(s - 50, 6))
            if not e['ow']: sign('W.225', e, -1, max(e['P'].L - s - 50, 6))
    c.schoolzones = []
    for p in schools:
        if p.intersects(box(*b)): c.schoolzones.append(dict(kind='school', x=R2(p.centroid.x), z=R2(p.centroid.y), r=R2(min(max(math.sqrt(p.area / math.pi) + 40, 50), 150))))
    for n, t in NT.items():
        if t.get('highway') == 'bus_stop' and box(*b).contains(Point(c.N[n])):
            nb = near_road(Point(c.N[n]), 25, 3)
            if not nb: continue
            e = ext[nb[1]]; s = rls[nb[1]].project(Point(c.N[n])); f = e['P'].at(s); d = e['P'].dir(s); v = c.N[n] - f; right = float(v @ rn(d)) > 0
            if e['ow'] or right: sign('I.434a', e, 1, s)
            else: sign('I.434a', e, -1, e['P'].L - s)
            O['pois'].append(dict(name=t.get('name', 'Trạm xe buýt'), x=SG[-1]['x'], z=SG[-1]['z'], kind='bus_stop'))
        if t.get('highway') == 'stop':
            nb = near_road(Point(c.N[n]), 3)
            if nb: e = ext[nb[1]]; s = rls[nb[1]].project(Point(c.N[n])); sign('R.122', e, 1 if s > e['P'].L / 2 or e['ow'] else -1, s if s > e['P'].L / 2 or e['ow'] else e['P'].L - s)
    # ---------------- pois / railways / spawns
    cnt = 0
    for n, t in list(NT.items()) + [(None, w) for w in ()]:
        k = t.get('amenity') or t.get('shop') or t.get('tourism')
        if k and t.get('name') and box(*b).contains(Point(c.N[n])) and k not in ('bench', 'atm') and cnt < 350: cnt += 1; O['pois'].append(dict(name=t['name'], x=R2(c.N[n][0]), z=R2(c.N[n][1]), kind=k))
    for w in c.W.values():
        t = w.get('tags') or {}
        if t.get('railway') in ('rail', 'light_rail') and t.get('tunnel') != 'yes':
            g = LineString([c.N[n] for n in w['nodes'] if n in c.N]).intersection(box(*b))
            for q in getattr(g, 'geoms', [g]):
                if q.length > 5: O['railways'].append(dict(pts=rp(q.coords)))
    byname = collections.OrderedDict()
    for e in sorted(ext, key=lambda e: (-e['rank'] if e['rank'] < 6.4 else -4.9, -e['P'].L)):
        if e['P'].L > 90 and e['name'] and e['name'] not in byname and len(byname) < 14: byname[e['name']] = e
    for nm, e in byname.items():
        l = next((x for x in e['lf'] if x['kind'] != 'moto'), e['lf'][0]); s = min(25, l['P'].L / 3); q = l['P'].at(s); d = l['P'].dir(s)
        O['spawns'].append(dict(id='sp%d' % len(O['spawns']), name=nm, x=R2(q[0]), z=R2(q[1]), yaw=round(yaw_of(*d), 4), lane=l['id']))

def export(c, out):
    O = c.O; L = []
    for l in c.lanes:
        d = {k: l[k] for k in ('id', 'road', 'junction', 'dir', 'idx', 'n', 'kind', 'width', 'speed')}; d['pts'] = rp(l['P'].p)
        d.update({k: l[k] for k in ('left', 'right', 'next', 'prev', 'turn', 'arrows', 'group', 'stop', 'yields')})
        for k in ('edge', 'respawn', 'ring'):
            if l.get(k) is not None: d[k] = l[k]
        L.append(d)
    J = []
    for j in c.junctions:
        d = {k: v for k, v in j.items() if k[0] != '_'}; ends = j.get('_ends', [])
        d['arms'] = [dict(road=a['e']['rid'], end=a['end'], line=[R2(v) for v in (*(q - n * w), *(q + n * w))]) for a, (q, dd, n, w) in zip(j['_arms'], ends)]; J.append(d)
    x = dict(id=c.id, name=c.cfg['name'], nameVi=c.cfg['nameVi'], origin=dict(lat=c.cfg['origin'][0], lon=c.cfg['origin'][1]), bounds=list(c.b), attribution='© OpenStreetMap contributors (ODbL)' + (', Overture Maps Foundation (buildings incl. Microsoft / Google / Esri footprints)' if c.cfg.get('inferred') else ''),
             roads=c.roads, lanes=L, junctions=J, zones=c.schoolzones, **O)
    s = json.dumps(x, ensure_ascii=False, separators=(',', ':'), allow_nan=False).encode(); os.makedirs(out, exist_ok=True); fn = f'{out}/{c.id}.json'
    with open(fn + '.tmp', 'wb') as f: f.write(s)
    os.replace(fn + '.tmp', fn); print(fn, f'{len(s)/1e6:.2f} MB gz {len(gzip.compress(s, 6))/1e6:.2f}', {k: len(v) for k, v in x.items() if isinstance(v, list)}, dict(c.warn))
    idx = f'{out}/index.json'; cur = []
    if os.path.exists(idx): cur = [m for m in json.load(open(idx)) if m['id'] != c.id and os.path.exists(f"{out}/{m['file']}")]
    cur.append(dict(id=c.id, name=c.cfg['name'], nameVi=c.cfg['nameVi'], file=c.id + '.json', bounds=list(c.b), source='Overture Maps 2026-12-16 (OpenStreetMap)' if c.cfg.get('inferred') else 'OpenStreetMap 2026-12-20', inferredLanes=bool(c.cfg.get('inferred', False))))
    o = ['d7', 'd1', 'hx', 'ct']; cur.sort(key=lambda m: o.index(m['id'])); json.dump(cur, open(idx, 'w'), ensure_ascii=False, indent=1)

def png(c, fn=None, wins=None, dpi=70):
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    x = json.load(open(f'{os.path.dirname(os.path.dirname(os.path.abspath(__file__)))}/data/maps/{c if isinstance(c, str) else c.id}.json')); draw(x, fn or f"/home/claude/map_debug/{x['id']}.png", wins, dpi)
def draw(x, fn, wins=None, dpi=70):
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    from matplotlib.collections import PolyCollection, LineCollection
    W = wins or [x['bounds']]; n = len(W); nc = min(3, n); f, ax = plt.subplots((n+nc-1)//nc, nc, figsize=(7.2*nc, 7*((n+nc-1)//nc)) if n > 1 else (20, 17), squeeze=False)
    PC = ['#e33', '#2a2', '#36f', '#f90', '#b3c', '#0bb', '#884', '#a60', '#066', '#f6a']
    for a, w in zip(ax.flat, W):
        z = n > 1; vis = lambda p: not z or (max(q[0] for q in p) > w[0] and min(q[0] for q in p) < w[2] and max(q[1] for q in p) > w[1] and min(q[1] for q in p) < w[3])
        a.set_facecolor('#e9ecdf'); pc = lambda L, **k: a.add_collection(PolyCollection([p for p in L if vis(p)], **k))
        pc([p['poly'] for p in x['parks']], color='#b7dba0'); pc([p['poly'] for p in x['water']], color='#9cc8ea')
        for r in x['roads']:
            if not vis(r['pts']): continue
            P = Path(r['pts']); so = (r['sidewalk'][1] - r['sidewalk'][0]) / 2
            if sum(r['sidewalk']): a.add_collection(PolyCollection([list(q.exterior.coords) for q in polys(corridor(P.offset(so), r['width'] + sum(r['sidewalk'])))], color='#d9c9b0'))
        pc([b['poly'] for b in x['buildings'] if not b.get('gen')], color='#c88', ec='#844', lw=.3); pc([b['poly'] for b in x['buildings'] if b.get('gen')], color='#e6c9c0', ec='#a88', lw=.3)
        pc([list(q.exterior.coords) for r in x['roads'] if vis(r['pts']) for q in polys(corridor(Path(r['pts']), r['width']))], color='#8a8a8a')
        pc([j['poly'] for j in x['junctions'] if j['poly']], color='#a2a2a2', ec='k' if z else 'none', lw=.4); pc([m['poly'] for m in x['medians']], color='#5a5')
        if z:
            pc([m['poly'] for m in x['markings'] if m['type'] == 'zebra'], color='#fff', alpha=.7)
            for m in x['markings']:
                if 'pts' in m and vis(m['pts']): a.plot(*zip(*m['pts']), color='w' if m['color'] == 'white' else '#fd0', lw=2.5 if m['type'] == 'stop' else 1, ls='--' if 'dash' in m else '-')
            for t in x['trees']: 
                if vis([t[:2]]): a.plot(*t[:2], 'o', color='#282', ms=3, alpha=.6)
            for s in x['signs']:
                if vis([(s['x'], s['z'])]): a.text(s['x'], s['z'], s['code'] + (str(s['value']) if s['value'] else ''), fontsize=5, color='#00c')
        for l in x['lanes']:
            if not vis(l['pts']): continue
            p = np.array(l['pts'])
            if l['road'] is not None and not z: continue
            col = (PC[int(l['group'].split(':')[1]) % 10] if l['group'] else '#000') if l['junction'] is not None else ('#ff0' if l['kind'] == 'moto' else '#cde') if not l.get('edge') else '#f0f'
            a.plot(*p.T, color=col, lw=.8 if z else .3, alpha=.9)
            if z and l['road'] is None: m = len(p) // 2; a.annotate('', p[m], p[m-1], arrowprops=dict(arrowstyle='->', lw=.7, color=col))
        if z:
            for j in x['junctions']:
                if vis([(j['x'], j['z'])]): a.text(j['x'], j['z'], f"{j['id']}{j['control'][0]}{j['signal']['cycle'] if j['signal'] else ''}", fontsize=8, zorder=9)
        a.set_xlim(w[0], w[2]); a.set_ylim(w[3], w[1]); a.set_aspect('equal')
    f.tight_layout(); f.savefig(fn, dpi=dpi); plt.close(f)
