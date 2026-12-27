"""Overture parquet (RAW/ov_*.parquet) -> OSM-json used by build_map.py.  python3 tools/ov_convert.py <id> xmin ymin xmax ymax"""
import json, math, sys, os
import pyarrow.parquet as pq, pyarrow.compute as pc
import numpy as np, shapely
from shapely.ops import unary_union, polygonize
RAW = os.environ.get('RAW_OSM', '/home/claude/raw_osm')
def load(n, b):
    t = pq.read_table(f'{RAW}/ov_{n}.parquet'); f = lambda k: pc.struct_field(t['bbox'], k)
    m = pc.and_(pc.and_(pc.less(f('xmin'), b[2]), pc.greater(f('xmax'), b[0])), pc.and_(pc.less(f('ymin'), b[3]), pc.greater(f('ymax'), b[1]))); return t.filter(m).to_pylist()
def convert(mid, b):
    E = []; nid = [0]; con = {}; P = {}
    def node(lon, lat, tags=None):
        nid[0] += 1; E.append(dict(type='node', id=nid[0], lon=lon, lat=lat, **({'tags': tags} if tags else {}))); P[nid[0]] = (lon, lat); return nid[0]
    wid = [10**6]; ky = 110574; kx = 111320 * math.cos(math.radians((b[1] + b[3]) / 2))
    def way(nodes, tags): wid[0] += 1; E.append(dict(type='way', id=wid[0], nodes=nodes, tags=tags)); return wid[0]
    pieces = {}; pend = []; rec = {}
    inr = lambda bt, f: bt is None or bt[0] - 1e-9 <= f <= bt[1] + 1e-9
    for s in load('segment', b):
        g = shapely.from_wkb(s['geometry'])
        if s['subtype'] == 'rail':
            if s['class'] in ('standard_gauge', 'narrow_gauge', 'unknown', 'light_rail', 'subway', 'monorail') and s['class'] != 'subway':
                way([node(*c) for c in g.coords], {'railway': 'rail' if 'gauge' in s['class'] else s['class'], **({'tunnel': 'yes'} if any('is_tunnel' in (f['values'] or []) for f in s['rail_flags'] or []) else {})})
            continue
        if s['subtype'] != 'road': continue
        cls = s['class']; acc = s['access_restrictions'] or []; t0 = {}
        if cls not in ('motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street', 'service'): continue
        c = np.array(g.coords); seg = np.hypot(np.diff(c[:, 0]) * kx, np.diff(c[:, 1]) * ky); cum = np.r_[0, np.cumsum(seg)]; tot = cum[-1]
        if tot < .3: continue
        fr = list(cum / tot); ids = [None] * len(c); cuts = {0., 1.}
        for q in s['connectors'] or []:
            k = int(np.argmin([abs(f - q['at']) for f in fr]))
            if abs(fr[k] - q['at']) * tot > .6:
                k = int(np.searchsorted(fr, q['at'])); f = q['at']; u = (f - fr[k-1]) / (fr[k] - fr[k-1]); c = np.insert(c, k, c[k-1] + (c[k] - c[k-1]) * u, 0); fr.insert(k, f); ids.insert(k, None)
            if q['connector_id'] not in con: con[q['connector_id']] = node(*map(float, c[k]))
            ids[k] = con[q['connector_id']]
        ids = [i or node(*map(float, p)) for i, p in zip(ids, c)]
        for lst in (s['road_flags'], s['level_rules'], s['speed_limits'], s['subclass_rules'], acc):
            for x in lst or []:
                if x.get('between'): cuts |= set(x['between'])
        cuts = sorted(cuts); pc_ = []
        for a, z in zip(cuts[:-1], cuts[1:]):
            ka = int(np.argmin([abs(f - a) for f in fr])); kz = int(np.argmin([abs(f - z) for f in fr]))
            if kz <= ka: continue
            m = (a + z) / 2; t = {'highway': cls + ('_link' if s['subclass'] == 'link' else '')}
            if s['names'] and s['names']['primary']: t['name'] = s['names']['primary']
            for x in s['road_flags'] or []:
                if inr(x['between'], m):
                    v = x['values'] or []
                    if 'is_bridge' in v: t['bridge'] = 'yes'
                    if 'is_tunnel' in v: t['tunnel'] = 'yes'
                    if 'is_link' in v and not t['highway'].endswith('_link'): t['highway'] += '_link'
                    if 'is_under_construction' in v: t['access'] = 'no'
            for x in s['level_rules'] or []:
                if inr(x['between'], m): t['layer'] = str(x['value'])
            for x in s['speed_limits'] or []:
                if inr(x['between'], m) and x['max_speed'] and not (x.get('when') or {}).get('vehicle') and not (x.get('when') or {}).get('mode'): t['maxspeed'] = str(x['max_speed']['value'])
            for x in acc:
                w = x.get('when') or {}
                if not inr(x['between'], m) or w.get('during') or w.get('vehicle') or w.get('using') or w.get('recognized'): continue
                if x['access_type'] == 'denied':
                    md = w.get('mode'); h = w.get('heading')
                    if h == 'backward' and (not md or 'vehicle' in md or 'motor_vehicle' in md or 'car' in md): t['oneway'] = 'yes'
                    elif h == 'forward' and not md: t['oneway'] = '-1'
                    elif not h and (not md or 'vehicle' in md or 'motor_vehicle' in md or 'car' in md): t['access'] = 'no'
                    elif not h and md == ['motorcycle']: t['motorcycle'] = 'no'
            i = way(ids[ka:kz+1], t); pc_.append((i, ids[ka:kz+1]))
        pieces[s['id']] = pc_
        for x in s['prohibited_transitions'] or []: pend.append((s['id'], x))
    for sid, x in pend:
        w = x.get('when') or {}
        if w.get('during') or w.get('vehicle') or w.get('using') or (w.get('mode') and not {'car', 'motor_vehicle', 'vehicle'} & set(w['mode'])): continue
        sq = x['sequence']; cons = [con.get(q['connector_id']) for q in sq]; segs = [q['segment_id'] for q in sq]
        if None in cons or any(q not in pieces for q in segs): continue
        fw = [i for i, n in pieces[sid] if cons[0] in (n[0], n[-1])] or [i for i, n in pieces[sid] if cons[0] in n]
        tw = [i for i, n in pieces[segs[-1]] if cons[-1] in n]; via = [[i for i, n in pieces[q]] for q in segs[:-1]]
        if not fw or not tw or any(len(v) != 1 for v in via): continue
        mem = [dict(type='way', ref=v[0], role='via') for v in via] or [dict(type='node', ref=cons[0], role='via')]
        for f in fw:
            for t in tw: E.append(dict(type='relation', id=len(E), members=[dict(type='way', ref=f, role='from'), dict(type='way', ref=t, role='to')] + mem, tags={'type': 'restriction', 'restriction': 'no_x'}))
    # signals / crossings etc: snap to road vertices
    vert = {(round(lo, 6), round(la, 6)): i for i, (lo, la) in P.items()}; byid = {e['id']: e for e in E if e['type'] == 'node'}
    vx = np.array([(lo * kx, la * ky) for lo, la in P.values()]); vk = list(P); road_ways = [e for e in E if e['type'] == 'way' and 'highway' in e['tags']]
    tr = shapely.STRtree([shapely.LineString([(P[n][0] * kx, P[n][1] * ky) for n in w['nodes']]) for w in road_ways])
    ins = {}
    for s in load('infrastructure', b):
        g = shapely.from_wkb(s['geometry']); k = {'traffic_signals': {'highway': 'traffic_signals'}, 'crossing': {'highway': 'crossing'}, 'bus_stop': {'highway': 'bus_stop'}, 'stop': {'highway': 'stop'}}.get(s['class'])
        if not k or g.geom_type != 'Point': continue
        k = dict(k); 
        if s['names'] and s['names']['primary']: k['name'] = s['names']['primary']
        v = vert.get((round(g.x, 6), round(g.y, 6)))
        if v is None and s['class'] != 'bus_stop':
            q = shapely.Point(g.x * kx, g.y * ky); j = tr.nearest(q)
            if tr.geometries[j].distance(q) < 2:
                w = road_ways[j]; ls = tr.geometries[j]; v = node(g.x, g.y, k); ins.setdefault(j, []).append((ls.project(q), v)); continue
        if v is not None: byid[v].setdefault('tags', {}).update(k)
        else: node(g.x, g.y, k)
    for j, L in ins.items():
        w = road_ways[j]; ls = tr.geometries[j]; o = [(ls.project(shapely.Point(P[n][0] * kx, P[n][1] * ky)), n) for n in w['nodes']]
        if w['nodes'][0] == w['nodes'][-1]: continue
        o[-1] = (ls.length + 1, o[-1][1]); o[0] = (-1, o[0][1]); w['nodes'] = [n for _, n in sorted(o + L, key=lambda x: x[0])]
    # roundabouts are not flagged in Overture: small, round, counter-clockwise one-way cycles
    ow = [w for w in road_ways if w['tags'].get('oneway') in ('yes', '-1') and w['tags'].get('access') != 'no']; seg = {}
    for w in ow:
        n = w['nodes'] if w['tags']['oneway'] == 'yes' else w['nodes'][::-1]
        for a, z in zip(n[:-1], n[1:]): seg.setdefault((a, z), []).append(w)
    xy = {n: (P[n][0] * kx, P[n][1] * ky) for n in P}; found = 0
    for q in polygonize(unary_union([shapely.LineString([xy[a], xy[z]]) for a, z in seg])):
        rr = 4 * math.pi * q.area / q.length ** 2
        if rr < .86 or not 60 < q.area < 9000 or len(q.exterior.coords) < 7: continue
        pos = {(round(x, 2), round(y, 2)): n for n, (x, y) in xy.items()} if not found else pos; found += 1
        r = [pos.get((round(x, 2), round(y, 2))) for x, y in q.exterior.coords[:-1]]
        if None in r: continue
        if not q.exterior.is_ccw: r = r[::-1]                    # lat grows north => ccw here = ccw from above
        es = list(zip(r, r[1:] + r[:1])); hit = [e for e in es if e in seg]
        if len(hit) < len(es): continue
        for e in es:
            for w in seg[e]:     # split way: ring part vs rest
                w.setdefault('_ring', set()).add(e)
        c = q.centroid; print('ring', round(c.y / ky, 5), round(c.x / kx, 5), 'r≈%.0f' % math.sqrt(q.area / math.pi), {w['tags'].get('name') for e in es for w in seg[e]})
    extra = []
    for w in ow:
        R = w.pop('_ring', None)
        if not R: continue
        n = w['nodes'] if w['tags']['oneway'] == 'yes' else w['nodes'][::-1]; w['tags']['oneway'] = 'yes'; parts = []
        for a, z in zip(n[:-1], n[1:]):
            f = (a, z) in R
            if parts and parts[-1][0] == f: parts[-1][1].append(z)
            else: parts.append([f, [a, z]])
        for k, (f, ns) in enumerate(parts):
            t = dict(w['tags'], **({'junction': 'roundabout'} if f else {}))
            if k == 0: w['nodes'], w['tags'] = ns, t
            else: wid[0] += 1; extra.append(dict(type='way', id=wid[0], nodes=ns, tags=t))
    E += extra
    def area(s, tags):
        g = shapely.from_wkb(s['geometry'])
        for p in shapely.get_parts(g):
            if p.geom_type == 'Polygon':
                rs = [[node(*c) for c in r.coords[:-1]] for r in [p.exterior, *p.interiors]]; rs = [r + r[:1] for r in rs]
                if len(rs) == 1: way(rs[0], tags)
                else:
                    ws = [way(r, {}) for r in rs]; E.append(dict(type='relation', id=len(E), tags=dict(tags, type='multipolygon'), members=[dict(type='way', ref=w, role='outer' if i == 0 else 'inner') for i, w in enumerate(ws)]))
            elif p.geom_type == 'LineString' and 'waterway' in tags: way([node(*c) for c in p.coords], tags)
    BT = dict(apartments='apartments', residential='yes', house='house', terrace='yes', office='office', commercial='commercial', hotel='hotel', retail='retail', school='school', university='university', kindergarten='kindergarten', hospital='hospital', warehouse='warehouse', industrial='industrial', detached='detached', mall='mall', supermarket='supermarket', dormitory='dormitory')
    for s in load('building', b):
        if s['class'] == 'roof' or s['is_underground']: continue
        t = {'building': BT.get(s['class'], {'education': 'school', 'medical': 'hospital', 'commercial': 'commercial', 'civic': 'public'}.get(s['subtype'], 'yes'))}
        if s['names'] and s['names']['primary']: t['name'] = s['names']['primary']
        if s['height']: t['height'] = str(round(s['height'], 1))
        if s['num_floors']: t['building:levels'] = str(s['num_floors'])
        g = shapely.from_wkb(s['geometry'])
        area(s, t)
    for s in load('water', b):
        ln = 'Line' in shapely.from_wkb(s['geometry']).geom_type
        if s['class'] in ('swimming_pool', 'fountain'): continue
        area(s, {'waterway': s['class'] if s['class'] in ('river', 'canal', 'stream') else 'drain'} if ln else {'natural': 'water'})
    LU = dict(grass={'landuse': 'grass'}, park={'leisure': 'park'}, garden={'leisure': 'garden'}, flowerbed={'leisure': 'garden'}, pitch={'leisure': 'pitch'}, playground={'leisure': 'playground'}, recreation_ground={'landuse': 'recreation_ground'}, school={'amenity': 'school'}, kindergarten={'amenity': 'kindergarten'}, university={'amenity': 'university'}, college={'amenity': 'university'}, hospital={'amenity': 'hospital'}, construction={'landuse': 'construction'}, brownfield={'landuse': 'brownfield'}, greenfield={'landuse': 'greenfield'}, military={'landuse': 'military'}, industrial={'landuse': 'industrial'}, cemetery={'landuse': 'cemetery'}, golf_course={'leisure': 'golf_course'})
    for s in load('land_use', b):
        if s['class'] in LU: area(s, LU[s['class']])
    for s in load('land', b):
        g = shapely.from_wkb(s['geometry'])
        if s['class'] == 'tree' and g.geom_type == 'Point': node(g.x, g.y, {'natural': 'tree'})
        elif s['class'] in ('forest', 'wood', 'grassland', 'scrub'): area(s, {'natural': 'wood'})
    for s in load('place', b):
        if not s.get('names') or not s['names']['primary'] or (s.get('confidence') or 0) < .85: continue
        g = shapely.from_wkb(s['geometry']); k = (s.get('categories') or {}).get('primary') or 'place'
        if k in ('school', 'elementary_school', 'middle_school', 'high_school', 'preschool'): node(g.x, g.y, {'name': s['names']['primary'], 'amenity': 'poi_school'})
        elif k in ('hotel', 'museum', 'cafe', 'coffee_shop', 'bank', 'hospital', 'restaurant', 'shopping_center', 'landmark_and_historical_building', 'park', 'gas_station', 'supermarket'): node(g.x, g.y, {'name': s['names']['primary'], 'amenity': k})
    json.dump({'elements': E}, open(f'{RAW}/{mid}.json', 'w'), ensure_ascii=False); print(mid, len(E), 'elements')
if __name__ == '__main__': convert(sys.argv[1], tuple(map(float, sys.argv[2:6])))
