"""Turn an OpenStreetMap .osm extract into the game's data files.

usage: python3 tools/build_map.py map.osm
writes data/city.json, data/map_a.png, data/map_b.png, data/minimap.png

To expand the city, export a bigger area from openstreetmap.org and run again.
Coordinates: metres, x = east, z = south, origin at LON0/LAT0.
"""
import sys, json, math, random, os
import xml.etree.ElementTree as ET
import numpy as np
from scipy.ndimage import distance_transform_edt as edt, gaussian_filter
from PIL import Image, ImageDraw
from shapely.geometry import Polygon, LineString, Point, MultiPolygon, box
from shapely.ops import unary_union, polygonize, linemerge
from shapely.strtree import STRtree
from shapely.geometry.polygon import orient

LON0, LAT0 = -4.2525, 55.86125
KX = 111320 * math.cos(math.radians(LAT0)); KZ = 111320
RES = 0.5
root = ET.parse(sys.argv[1]).getroot()
bd = root.find('bounds').attrib
proj = lambda lon, lat: ((lon - LON0) * KX, -(lat - LAT0) * KZ)
X0, Z1 = proj(float(bd['minlon']), float(bd['minlat'])); X1, Z0 = proj(float(bd['maxlon']), float(bd['maxlat']))
frame = box(X0, Z0, X1, Z1)
tags = lambda e: {t.get('k'): t.get('v') for t in e.findall('tag')}
nodes, ntags = {}, []
for n in root.findall('node'):
    nodes[n.get('id')] = proj(float(n.get('lon')), float(n.get('lat')))
    t = tags(n)
    if t: ntags.append((nodes[n.get('id')], t, n.get('id')))
ways = {}
for w in root.findall('way'):
    ways[w.get('id')] = ([x.get('ref') for x in w.findall('nd') if x.get('ref') in nodes], tags(w))

def num(s, d=None):
    try: return float(str(s).split()[0].replace('m', '').split(';')[0])
    except Exception: return d

def polys(g):
    if g.is_empty: return []
    if g.geom_type == 'Polygon': return [g]
    return [p for p in getattr(g, 'geoms', []) if p.geom_type == 'Polygon']

areas = []                       # (id, tags, polygon)
for i, (nd, t) in ways.items():
    if len(nd) > 3 and nd[0] == nd[-1]:
        areas.append((i, t, Polygon([nodes[k] for k in nd]).buffer(0)))
for r in root.findall('relation'):
    t = tags(r)
    if t.get('type') not in ('multipolygon', 'building'): continue
    if t.get('type') == 'building': continue
    o, inn = [], []
    for m in r.findall('member'):
        if m.get('type') == 'way' and m.get('ref') in ways:
            nd = ways[m.get('ref')][0]
            if len(nd) > 1: (inn if m.get('role') == 'inner' else o).append(LineString([nodes[k] for k in nd]))
    if not o: continue
    P = unary_union(list(polygonize(unary_union(o))))
    if inn: P = P.difference(unary_union(list(polygonize(unary_union(inn)))))
    areas.append(('r' + r.get('id'), t, P.buffer(0)))

# ---------- buildings
B, parts = [], []
for i, t, g in areas:
    if g.is_empty or g.area < 6: continue
    if t.get('location') == 'underground' or num(t.get('layer'), 0) < 0: continue
    if 'building' in t and t['building'] != 'no': B.append([i, t, g])
    elif 'building:part' in t and t['building:part'] != 'no': parts.append([i, t, g])
B.sort(key=lambda b: -b[2].area)
keep = []
for b in B:                       # drop shop units drawn inside a bigger building
    if any(b[2].intersection(k[2]).area > .75 * b[2].area for k in keep): continue
    keep.append(b)
out = []
for i, t, g in keep:
    mine = [p for p in parts if p[2].intersection(g).area > .7 * p[2].area]
    cov = unary_union([p[2] for p in mine]).intersection(g).area if mine else 0
    if mine and cov > .6 * g.area:
        for p in mine: out.append([p[0], {**{k: v for k, v in t.items() if k in ('name', 'building:material', 'building')}, **p[1]}, p[2]])
        rest = g.difference(unary_union([p[2] for p in mine]).buffer(.3))
        for q in polys(rest):
            if q.area > 15: out.append([i + '_', t, q])
    else: out.append([i, t, g])

HEIGHT = {'Met Tower': 60, 'Glasgow Royal Concert Hall': 24, 'Gallery of Modern Art': 13.5, 'City Chambers': 24, 'City Chambers East': 21,
  "St George's Tron Parish Church": 13, 'St Enoch Shopping Centre': 22, 'Glasgow Queen Street': 13, 'Buchanan Street Subway Station': 4.5,
  "Merchants' House": 25, 'Princes Square': 20, 'Buchanan Galleries': 25, 'Glasgow Central': 14, 'George House': 24, 'The Lighthouse': 24,
  'Egyptian Halls': 19, "The Ca' D'oro": 25, 'Forsyth Building': 26, 'Caledonian Chambers': 25, 'Voco Grand Central Hotel': 26,
  'Tartan House of Scotland': 5, 'Buchanan Quarter': 20, "Hutchesons' Hall": 13, 'The Athenaeum Building': 25}
GLASS = {'St Enoch Shopping Centre', 'Glasgow Queen Street', 'Buchanan Street Subway Station', 'Buchanan Quarter', 'AC Hotel', 'Leonardo Hotel Glasgow'}
CONCRETE = {'Met Tower', 'GCU Arc', 'University Centre', 'Robert Owen House - Student Flats Glasgow', 'Marks & Spencer', "Former Lewis's Department Store"}
RED = {'Mercure Hotel', "The Ca' D'oro", 'The Athenaeum Building', 'The Jacobean Building', 'Caledonian Chambers', 'George House', 'Princes Square'}

roads = []
for i, (nd, t) in ways.items():
    h = t.get('highway')
    if not h or len(nd) < 2: continue
    roads.append((i, h, t, nd, LineString([nodes[k] for k in nd])))
WID = {'primary': 11, 'tertiary': 9.5, 'unclassified': 8, 'residential': 7, 'service': 4, 'living_street': 6}
under = lambda t: t.get('tunnel') in ('yes', 'covered') or num(t.get('layer'), 0) < 0 or t.get('indoor') == 'yes'
vehicle = [r for r in roads if r[1] in WID and not under(r[2]) and t.get('area') != 'yes']
named = [r for r in roads if r[2].get('name') and r[1] in ('primary', 'tertiary', 'unclassified', 'residential', 'pedestrian', 'service', 'living_street')
         and not r[2]['name'].startswith('Stance') and not under(r[2])]
street = [r for r in named if not r[2]['name'].endswith(('Lane', 'Court')) and r[1] != 'service']
stree = STRtree([r[4] for r in street])

passage = [r[4].buffer(WID.get(r[1], 4) / 2 + 1.2) for r in roads if r[2].get('tunnel') == 'building_passage' or r[2].get('covered') in ('yes', 'arcade')]
buildings, solids = [], []
y0_bad = lambda t, h: num(t.get('min_height'), 0) >= h - 1 or (num(t.get('building:min_level'), 0) or 0) * 3.9 >= h - 1   # stacked bits with no usable height
for i, t, g in out:
    nm = t.get('name', '')
    rnd = random.Random(i)
    h = num(t.get('height')); lv = num(t.get('building:levels'))
    if h is None: h = HEIGHT.get(nm)
    elif nm in HEIGHT: h = HEIGHT[nm]
    if h is None and lv: h = lv * (3.9 if lv < 8 else 3.3) + (1.5 if lv > 1 else .5)
    if h is None: h = 4 if g.area < 45 else (8 if g.area < 90 else rnd.uniform(15.5, 23))
    kind = t.get('building', '')
    mat = t.get('building:material', '')
    s = rnd.random()
    style = 0 if s < .62 else 1 if s < .82 else 3 if s < .92 else 4
    if nm in GLASS or mat == 'glass': style = 2
    elif nm in CONCRETE or (lv and lv >= 8): style = 3
    elif nm in RED: style = 1
    elif nm in HEIGHT: style = 0
    elif mat == 'brick': style = 4
    if y0_bad(t, h): continue
    canopy = kind in ('roof', 'canopy') or t.get('building:part') == 'roof'
    if canopy: h = min(h, 9)
    y0 = num(t.get('min_height'), 0) or (num(t.get('building:min_level'), 0) * 3.9)
    if nm == 'Gallery of Modern Art':      # the front 8 m is an open portico, modelled by hand
        solids.append(g); g = g.difference(LineString([(22.44, 114.29), (18.09, 136.18)]).buffer(8.1, cap_style=3))
    for p in polys(g.simplify(.15)):
        if p.area < 6: continue
        buildings.append(dict(id=i, n=nm, h=round(h, 1), y0=round(y0, 1), s=style, p=p, c=canopy, rs=t.get('roof:shape', '')))
        if not canopy and y0 < 3: solids.append(p)

# measured heights: wall top from a band just inside the outline, roof top from the highest tenth
MEAS = os.path.exists('.cache/dsm.npz'); nm_ = 0
if MEAS:
    DSM = np.load('.cache/dsm.npz')['dsm']; GR = np.load('.cache/ground.npz')['t']
    def sample(poly, pct):
        x0, z0, x1, z1 = poly.bounds; i0, j0 = max(0, int((x0 - X0) / RES)), max(0, int((z0 - Z0) / RES)); w, h = int((x1 - x0) / RES) + 2, int((z1 - z0) / RES) + 2
        im = Image.new('L', (w, h), 0); d = ImageDraw.Draw(im)
        for q in polys(poly):
            d.polygon([((x - X0) / RES - i0, (z - Z0) / RES - j0) for x, z in q.exterior.coords], fill=1)
            for r in q.interiors: d.polygon([((x - X0) / RES - i0, (z - Z0) / RES - j0) for x, z in r.coords], fill=0)
        a = DSM[j0:j0 + h, i0:i0 + w]; g = GR[j0:j0 + h, i0:i0 + w]; k = np.array(im, bool)[:min(a.shape[0], g.shape[0]), :min(a.shape[1], g.shape[1])]; v = (a[:k.shape[0], :k.shape[1]] - g[:k.shape[0], :k.shape[1]])[k]
        return [float(np.percentile(v, q)) for q in pct] if v.size > 6 else None
    for b in buildings:
        g = b['p']; ring = g.buffer(-1).difference(g.buffer(-2.6)); e = sample(ring if ring.area > 8 else g, [50]); r = sample(g, [50, 92])
        if e and r and r[1] > 2.2: b['h'] = round(max(2.4, min(e[0], r[1])), 1); b['rise'] = round(max(0, r[1] - b['h']), 1); b['m'] = 1; nm_ += 1
    print('measured heights for', nm_, 'of', len(buildings))
btree = STRtree([b['p'] for b in buildings])
r2 = lambda v: round(v, 2)
jb = []
for bi, b in enumerate(buildings):
    p = b['p']; rings = []
    p = orient(p, 1.0)
    for ring in [p.exterior] + list(p.interiors):
        c = list(ring.coords)[:-1]; fl = []
        for k in range(len(c)):
            a, d = c[k], c[(k + 1) % len(c)]
            L = math.dist(a, d)
            if L < .05: fl.append([0, 0]); continue
            mx, mz = (a[0] + d[0]) / 2, (a[1] + d[1]) / 2
            nx, nz = (d[1] - a[1]) / L, -(d[0] - a[0]) / L
            q = Point(mx + nx * .7, mz + nz * .7)
            if p.contains(q): nx, nz = -nx, -nz; q = Point(mx + nx * .7, mz + nz * .7)
            nb = max([buildings[j]['h'] for j in btree.query(q) if j != bi and not buildings[j]['c'] and buildings[j]['p'].contains(q)] or [0])
            far = Point(mx + nx * 6, mz + nz * 6)
            j = stree.nearest(far); dd = street[j][4].distance(far)
            front = dd < 13 and nb == 0      # 1 = faces a proper street
            fl.append([1 if front else 0, r2(nb)])
        rings.append([[[r2(x), r2(z)] for x, z in c], fl])
    ins = []
    if b['s'] in (0, 1) and p.area > 90 and not b['c'] and b.get('rise', 2.9) > 1.2:
        q = p.buffer(-2.6, join_style=2)
        for s in polys(q.simplify(.2)):
            if s.area > 20 and not s.interiors: ins.append([[r2(x), r2(z)] for x, z in list(s.exterior.coords)[:-1]])
    if any(p.distance(Point(q)) < 1.5 for q in ((8, 215.7), (5, 227.7))): b['s'] = 1  # red sandstone, from photographs (see CREDITS.md)
    e = dict(rise=b.get('rise', 2.9), n=b['n'], h=b['h'], y0=b['y0'], s=b['s'], r=rings, i=ins)
    if b['c']: e['c'] = 1
    if b['rs']: e['rs'] = b['rs']
    jb.append(e)

filler = random.Random(4); ca, sa = math.cos(math.radians(12.4)), math.sin(math.radians(12.4))
near = unary_union([b['p'] for b in buildings]).buffer(9)
for gx in range(-14, 15):
    for gz in range(-24, 25):
        cx, cz = gx * 74, gz * 47; x, z = cx * ca - cz * sa, cx * sa + cz * ca
        if frame.buffer(-4).contains(Point(x, z)) or not frame.buffer(430).contains(Point(x, z)): continue
        w, d = filler.uniform(48, 60), filler.uniform(24, 33); c = [(-w/2, -d/2), (w/2, -d/2), (w/2, d/2), (-w/2, d/2)]
        q = Polygon([(x + a * ca - b * sa, z + a * sa + b * ca) for a, b in c])
        if q.intersects(frame.buffer(2)) or q.intersects(near): continue
        q = orient(q, 1.0); P = [[r2(a), r2(b)] for a, b in list(q.exterior.coords)[:-1]]; I = [[r2(a), r2(b)] for a, b in list(orient(q.buffer(-2.6, join_style=2), 1.0).exterior.coords)[:-1]]
        tall = filler.random() < .05; st = 3 if tall else filler.choice([0, 0, 0, 1, 3])
        jb.append(dict(n='', h=round(filler.uniform(34, 52) if tall else filler.uniform(13, 22), 1), y0=0, s=st, r=[[P, [[1, 0]] * 4]], i=[I] if st < 2 else [], x=1))

# ---------- surfaces as signed-distance maps
W, H = int((X1 - X0) / RES), int((Z1 - Z0) / RES)
def raster(geoms, holes=(), ss=1):
    im = Image.new('L', (W * ss, H * ss), 0); d = ImageDraw.Draw(im)
    T = lambda c: [((x - X0) / RES * ss, (z - Z0) / RES * ss) for x, z in c]
    for g in geoms:
        for p in polys(g):
            d.polygon(T(p.exterior.coords), fill=1)
            for q in p.interiors: d.polygon(T(q.coords), fill=0)
    for g in holes:
        for p in polys(g): d.polygon(T(p.exterior.coords), fill=0)
    return np.array(im, bool)
sdf = lambda m: (edt(~m) - edt(m)) * RES          # <0 inside
def fine(geoms, holes=(), ss=4):
    m = raster(geoms, holes, ss); f = (edt(~m).astype(np.float32) - edt(m).astype(np.float32)) * RES / ss
    return gaussian_filter(f.reshape(H, ss, W, ss).mean((1, 3)), .7)
enc = lambda s, k: np.clip(128 + s * k, 0, 255).astype(np.uint8)
solid = unary_union([s for s in solids])
veh = unary_union([r[4].buffer((num(r[2].get('width')) or WID[r[1]]) / 2, cap_style=2 if r[1] == 'service' else 1) for r in vehicle
                   if not (r[1] == 'service' and r[2].get('service') in ('parking_aisle', 'driveway') and solid.contains(r[4]))])
pas = unary_union(passage) if passage else Polygon()
veh = veh.intersection(frame).difference(solid.difference(pas).buffer(1.6)).buffer(-1).buffer(1)
pedl = [r for r in roads if r[1] == 'pedestrian' and not under(r[2])]
ped = unary_union([r[4].buffer(9) for r in pedl if r[2].get('area') != 'yes'] + [g for i, t, g in areas if t.get('highway') == 'pedestrian'])
green = unary_union([g for i, t, g in areas if t.get('landuse') in ('grass', 'recreation_ground') or t.get('leisure') in ('garden',) or t.get('natural') == 'scrub'] or [Polygon()]).difference(solid)
bm = raster([solid]) & ~raster([pas])
# lamp glow, baked to a texture so night lighting costs nothing
lamps = [p for p, t, _ in ntags if t.get('highway') == 'street_lamp']
sb = fine([solid.difference(pas)])
def free(x, z, d=1.0):
    i, j = int((x - X0) / RES), int((z - Z0) / RES)
    return 0 <= i < W and 0 <= j < H and sb[j, i] > d
vehs = fine([veh])
def rd(x, z):
    i, j = int((x - X0) / RES), int((z - Z0) / RES)
    return vehs[j, i] if 0 <= i < W and 0 <= j < H else -9
grid = {}
for r in street + [q for q in named if q[1] == 'pedestrian']:
    L = r[4].length; wd = (WID.get(r[1], 7) / 2 + 1.1); s = 7; side = 1
    while s < L:
        a = r[4].interpolate(s); b2 = r[4].interpolate(min(L, s + .5))
        l = math.dist(a.coords[0], b2.coords[0]) or 1
        nx, nz = -(b2.y - a.y) / l * side, (b2.x - a.x) / l * side
        for off in (wd, wd + 1, wd + 2):
            x, z = a.x + nx * off, a.y + nz * off
            if free(x, z, .8) and rd(x, z) > .5:
                if all(math.dist((x, z), q) > 17 for dx in (-1, 0, 1) for dz in (-1, 0, 1) for q in grid.get((int(x // 20) + dx, int(z // 20) + dz), [])):
                    grid.setdefault((int(x // 20), int(z // 20)), []).append((x, z))
                break
        s += 12; side = -side
real = [p for p, t, _ in ntags if t.get('highway') == 'street_lamp' and rd(*p) > -1]
lamps = real + [q for v in grid.values() for q in v if all(math.dist(q, p) > 34 for p in real)]   # mapped lamp posts first; elsewhere spaced by rule
glow = np.zeros((H, W), np.float32)
for x, z in lamps: glow[int((z - Z0) / RES), int((x - X0) / RES)] += 1
glow = gaussian_filter(glow, 5 / RES) * (2 * math.pi * (5 / RES) ** 2) + .35 * gaussian_filter(glow, 13 / RES) * (2 * math.pi * (13 / RES) ** 2)
shop = np.zeros((H, W), np.float32)
sd = ImageDraw.Draw(im := Image.new('L', (W, H), 0))
for b in jb:
    for c, fl in b['r']:
        for k, f in enumerate(fl):
            if f[0]:
                a, d = c[k], c[(k + 1) % len(c)]
                sd.line([((a[0] - X0) / RES, (a[1] - Z0) / RES), ((d[0] - X0) / RES, (d[1] - Z0) / RES)], fill=255, width=3)
shop = gaussian_filter(np.array(im, np.float32) / 255, 2.6 / RES)
A = np.dstack([enc(vehs, 12), enc(sb, 12), enc(fine([ped]), 12)])
Bm = np.dstack([enc(fine([green]), 12), np.clip(glow * 200, 0, 255).astype(np.uint8), np.clip(shop * 420, 0, 255).astype(np.uint8)])
Image.fromarray(A).save('data/map_a.png', optimize=True); Image.fromarray(Bm).save('data/map_b.png', optimize=True)
mm = np.zeros((H, W, 3), np.uint8); mm[:] = (52, 58, 66)
mm[np.array(raster([ped]))] = (96, 88, 80); mm[raster([green])] = (62, 104, 66); mm[raster([veh])] = (118, 124, 132); mm[bm] = (24, 28, 34)
Image.fromarray(mm).resize((W // 2, H // 2), Image.LANCZOS).save('data/minimap.png', optimize=True)

# ---------- graphs for traffic and people
def graph(rs):
    use = {}
    for r in rs:
        for k in set(r[3]): use[k] = use.get(k, 0) + 1
    idx, pts, edges = {}, [], []
    def nid(k):
        if k not in idx: idx[k] = len(pts); pts.append([r2(nodes[k][0]), r2(nodes[k][1])])
        return idx[k]
    for r in rs:
        nd = r[3]; s = 0
        ow = {'yes': 1, '-1': -1}.get(r[2].get('oneway'), 0)
        for k in range(1, len(nd)):
            if k == len(nd) - 1 or use[nd[k]] > 1:
                seg = nd[s:k + 1]; s = k
                if ow == -1: seg = seg[::-1]
                edges.append([nid(seg[0]), nid(seg[-1]), abs(ow), [[r2(nodes[q][0]), r2(nodes[q][1])] for q in seg[1:-1]], (WID.get(r[1], 5))])
    return dict(p=pts, e=edges)
main = [r for r in vehicle if r[1] != 'service']
walk = [r for r in roads if r[1] in ('pedestrian', 'footway', 'unclassified', 'tertiary', 'residential', 'cycleway') and not under(r[2]) and r[2].get('area') != 'yes'
        and not solid.contains(r[4])]
pois = []
for p, t, i in ntags:
    k = None
    if t.get('historic') in ('memorial', 'monument') and (t.get('memorial') == 'statue' or 'Statue' in t.get('name', '') or t.get('name') in ('Thomas Campbell', 'James Watt', 'Duke of Wellington', 'Memorial to Prince Albert', 'Donald Dewar', 'Nelson Mandela Statue')): k = 'statue'
    elif t.get('name') == 'Donald Dewar': k = 'statue'
    elif t.get('historic') == 'police_call_box': k = 'policebox'
    elif t.get('historic') == 'monument': k = 'monument'
    elif t.get('railway') == 'subway_entrance': k = 'subway'
    elif t.get('artwork_type') == 'mural': k = 'mural'
    elif t.get('amenity') in ('bench', 'post_box', 'telephone', 'waste_basket', 'bicycle_parking'): k = t['amenity']
    elif t.get('highway') in ('traffic_signals', 'bus_stop'): k = t['highway']
    elif t.get('barrier') == 'bollard': k = 'bollard'
    if k: pois.append([k, r2(p[0]), r2(p[1]), t.get('name', '')])
for i, t, g in areas:
    if t.get('historic') in ('monument', 'memorial'): pois.append([t['historic'], r2(g.centroid.x), r2(g.centroid.y), t.get('name', '')])
city = dict(b=[r2(X0), r2(Z0), r2(X1), r2(Z1)], res=RES, w=W, h=H, buildings=jb,
  roads=graph(main), walks=graph(walk),
  names=[[r[2]['name'], [[r2(x), r2(z)] for x, z in r[4].coords]] for r in named],
  trees=[[r2(p[0]), r2(p[1])] for p, t, _ in ntags if t.get('natural') == 'tree' and free(*p, .5)],
  lamps=[[r2(x), r2(z)] for x, z in lamps], pois=pois)
json.dump(city, open('data/city.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print('size', W, H, 'buildings', len(jb), 'lamps', len(lamps), 'trees', len(city['trees']), 'pois', len(pois), 'passages', len(passage), 'road edges', len(city['roads']['e']), 'walk', len(city['walks']['e']))
