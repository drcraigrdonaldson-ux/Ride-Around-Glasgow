"""Convert openly licensed vehicle models (CC BY 4.0, see CREDITS.md) for the game: straighten, scale, strip badges, split paint from detail.
usage: python3 tools/build_vehicles.py GLB_DIR        writes assets/vehicles.bin, assets/v*.jpg, data/vehicles.json
"""
import sys, json, struct, io, os, numpy as np, trimesh, cv2
D = sys.argv[1]; PACK, VAN, BIKE = '20f9af9b8a404d5cb022ac6fe87f21f5', 'f69de1315bb049c8946d57f6006acd73', 'e559f6bccecf44a2b73e1da8ffce6b66'
def load(u):
    b = open(f'{D}/{u}.glb', 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; g = json.loads(b[20:20 + n]); B = b[28 + n:]; T = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}; K = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4)
    def acc(i):
        a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]; t = np.dtype(T[a['componentType']]); k = K[a['type']]; o = v.get('byteOffset', 0) + a.get('byteOffset', 0); s = v.get('byteStride', 0) or t.itemsize * k
        return np.ndarray((a['count'], k), t, B, o, (s, t.itemsize)).copy()
    img = lambda i: cv2.imdecode(np.frombuffer(B, np.uint8, g['bufferViews'][g['images'][i]['bufferView']]['byteLength'], g['bufferViews'][g['images'][i]['bufferView']].get('byteOffset', 0)), cv2.IMREAD_COLOR)
    out = []
    def walk(i, M):
        nd = g['nodes'][i]; m = np.array(nd['matrix']).reshape(4, 4).T if 'matrix' in nd else trimesh.transformations.compose_matrix(translate=nd.get('translation', [0, 0, 0]), scale=nd.get('scale', [1, 1, 1])) @ np.eye(4)
        if 'rotation' in nd: x, y, z, w = nd['rotation']; r = trimesh.transformations.quaternion_matrix([w, x, y, z]); t = np.eye(4); t[:3, 3] = nd.get('translation', [0, 0, 0]); m = t @ r @ np.diag(list(nd.get('scale', [1, 1, 1])) + [1])
        M = M @ m
        if 'mesh' in nd:
            for p in g['meshes'][nd['mesh']]['primitives']:
                P = acc(p['attributes']['POSITION']) @ M[:3, :3].T + M[:3, 3]; N = acc(p['attributes']['NORMAL']) @ np.linalg.inv(M[:3, :3]); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9); UV = acc(p['attributes']['TEXCOORD_0']) if 'TEXCOORD_0' in p['attributes'] else np.zeros((len(P), 2)); I = acc(p['indices']).reshape(-1, 3).astype(int)
                if np.linalg.det(M[:3, :3]) < 0: I = I[:, ::-1]
                mt = g['materials'][p['material']]; bt = mt.get('pbrMetallicRoughness', {}).get('baseColorTexture'); out.append(dict(name=nd.get('name', ''), mat=mt['name'], P=P, N=N, UV=UV, I=I, tex=None if bt is None else g['textures'][bt['index']]['source'], col=mt.get('pbrMetallicRoughness', {}).get('baseColorFactor', [1, 1, 1, 1])))
        for c in nd.get('children', []): walk(c, M)
    for r in g['scenes'][g.get('scene', 0)]['nodes']: walk(r, np.eye(4))
    return out, img
import fast_simplification as fs
from scipy.spatial import cKDTree
def thin(p, keep): # fewer triangles, attributes taken from the nearest original vertex
    P, N, UV, I, k, l = p
    if len(I) * keep < 12: return p
    w = trimesh.Trimesh(P, I); q, t = fs.simplify(np.asarray(w.vertices, np.float32), np.asarray(w.faces, np.int32), 1 - keep)
    if len(t) < 4: return p
    # split per triangle so texture seams stay put
    tri = q[t]; c = tri.mean(1, keepdims=True); v = (tri * .97 + c * .03).reshape(-1, 3); fn = np.repeat(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), 3, 0); fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12)
    d, j = cKDTree(P).query(v, 6); ok = (N[j] * fn[:, None]).sum(2) - d / (d[:, :1] + 1e-6) * .05; j = j[np.arange(len(j)), ok.argmax(1)]
    return (tri.reshape(-1, 3), N[j], UV[j], np.arange(len(v)).reshape(-1, 3), k, l)
blob = bytearray(); meta = dict(cars={}); layers = []
def put(a):
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(a.tobytes()); return o
def layer(im, paint=False, S=512):
    im = cv2.resize(im, (S, S), interpolation=cv2.INTER_AREA); mask = np.zeros((S, S), np.float32)
    if paint: # the paint is the most common saturated colour in the body texture
        h = cv2.cvtColor(im, cv2.COLOR_BGR2HSV).astype(np.float32); sat = (h[..., 1] > 60) & (h[..., 2] > 45); hist = np.bincount(h[..., 0][sat].astype(int), minlength=180); hist = np.convolve(np.r_[hist[-4:], hist, hist[:4]], np.ones(9), 'same')[4:-4]; hh = hist.argmax(); dh = np.abs((h[..., 0] - hh + 90) % 180 - 90)
        mask = np.clip(1.6 - dh / 9, 0, 1) * np.clip((h[..., 1] - 28) / 45, 0, 1); f = im.astype(np.float32); v = f.max(2); ref = np.percentile(v[mask > .7], 75) if (mask > .7).sum() > 50 else 200; g = np.clip(v / ref * 150, 0, 255)[..., None]; im = (f * (1 - mask[..., None]) + g * mask[..., None]).astype(np.uint8); print('   paint hue', hh, 'cover %.2f' % (mask > .5).mean())
    layers.append(np.vstack([im, np.repeat((mask * 255).astype(np.uint8)[..., None], 3, 2)])); return len(layers) - 1
def emit(name, parts, L):
    n = sum(len(p[3]) for p in parts); P = np.vstack([p[0][np.unique(p[3])] for p in parts]); lo, hi = P.min(0), P.max(0); box = ([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2], L / (hi[2] - lo[2]))
    if n > 12000: parts = [thin(p, 11000 / n) if len(p[3]) > 200 else p for p in parts]; n = sum(len(p[3]) for p in parts)
    emit1(name, parts, box); emit1(name + '_lo', [thin(p, 1100 / n) for p in parts], box)
def emit1(name, parts, box): # parts: P,N,UV,I,kind,layer
    P = np.vstack([p[0] for p in parts]); P = (P - box[0]) * box[1]; N = np.vstack([p[1] for p in parts]); UV = np.vstack([p[2] for p in parts]) % 1.00001; k = np.concatenate([np.full(len(p[0]), p[4]) for p in parts]); l = np.concatenate([np.full(len(p[0]), p[5]) for p in parts]); b = np.cumsum([0] + [len(p[0]) for p in parts]); I = np.vstack([p[3] + b[i] for i, p in enumerate(parts)]); assert len(P) < 65536, len(P)
    meta['cars'][name] = dict(n=len(P), t=len(I), p=put((P * 5000).round().astype(np.int16)), nr=put((N * 127).round().astype(np.int8)), uv=put((UV * 65535).clip(0, 65535).astype(np.uint16)), k=put(np.column_stack([k, l]).astype(np.uint8)), i=put(I.astype(np.uint16)), size=np.ptp(P, axis=0).round(2).tolist()); print(name, len(P), len(I), np.ptp(P, axis=0).round(2))
# kinds: 0 textured body, 1 glass, 2 lamps texture, 3 wheels, 4 flat dark
prim, img = load(PACK); bodies = {p['name'].split(' ')[0].lower(): p for p in prim if p['mat'].startswith('Body') and 'ody' in p['name'] and len(p['I']) > 1500}; cen = {k: p['P'].mean(0) for k, p in bodies.items()}; print(list(bodies))
opt = None
for k, L in dict(compact=3.75, hatchback=4.15, sedan=4.6, wagon=4.65, suv=4.6, minivan=4.95).items():
    if k not in bodies: print('no', k); continue
    b = bodies[k]; c = cen[k]; mine = [p for p in prim if min(cen, key=lambda q: np.hypot(*(cen[q] - p['P'].mean(0))[[0, 2]])) == k and 'Cylinder' not in p['mat']]; Q = b['P'] - c; w, v = np.linalg.eigh(np.cov(Q[:, [0, 2]].T)); ax = v[:, 1]; 
    if ax @ c[[0, 2]] < 0: ax = -ax
    a = np.arctan2(ax[0], ax[1]) + np.pi; # the pack is modelled boot-first
    r = np.array([[np.cos(a), 0, -np.sin(a)], [0, 1, 0], [np.sin(a), 0, np.cos(a)]]); lb = layer(img(b['tex']), True); parts = []
    for p in mine:
        kind = 1 if p['mat'].startswith('Glass') else 2 if p['mat'].startswith('Optics') else 3 if p['mat'].startswith('Whee') else 0
        if kind == 2 and opt is None: opt = layer(img(p['tex']))
        l = lb if kind == 0 else opt if kind == 2 else p.setdefault('L', layer(img(p['tex']))) if kind == 3 and 'wl' not in locals() else 0
        if kind == 3: wl = globals().setdefault('W_', {}); l = wl.setdefault(p['tex'], l if l else None) or layer(img(p['tex'])); wl[p['tex']] = l; 
        parts.append(((p['P'] - c) @ r.T, p['N'] @ r.T, p['UV'], p['I'], kind, l))
    emit(k, parts, L); 
    if 'wl' in globals(): del wl
prim, img = load(VAN); allP = np.vstack([p['P'] for p in prim]); lo, hi = allP.min(0), allP.max(0); long_ = int(np.argmax((hi - lo))); parts = []; T = {}; gone = 0
for p in prim:
    if p['mat'] == 'Interrieur' or p['mat'].endswith('_0'): continue
    P, N, UV, I = p['P'], p['N'], p['UV'], p['I']
    if p['mat'] in ('Autre', 'Carrosserie_5', 'Carrosserie'): # maker's badges: small round parts on the centre line at either end
        m = trimesh.Trimesh(P, I, process=False); mv = trimesh.Trimesh(P, I); lab = trimesh.graph.connected_component_labels(mv.face_adjacency, node_count=len(mv.faces)) if len(mv.faces) == len(I) else np.zeros(len(I), int); keep = np.ones(len(I), bool)
        for q in np.unique(lab):
            f = lab == q; v = P[I[f]].reshape(-1, 3); e = np.ptp(v, axis=0); c = v.mean(0)
            if abs(c[0] - (lo[0] + hi[0]) / 2) < .1 and max(e[0], e[1]) < .32 and min(c[2] - lo[2], hi[2] - c[2]) < .75 and .6 < c[1] - lo[1] < 1.7 and abs(e[0] - e[1]) < .12: keep[f] = 0; gone += f.sum()
        I = I[keep]
    if p['tex'] is not None and p['tex'] not in T: T[p['tex']] = layer(img(p['tex']))
    parts.append((P, N, UV, I, 1 if p['mat'] == 'Vitre' else 5 if p['mat'].startswith('Carrosserie') else 0 if p['mat'] != 'Phare' else 2, T.get(p['tex'], 0)))
print('van badge triangles removed', gone); emit('van', parts, 5.24)
prim, img = load(BIKE); parts = []
for p in prim: c = p['col']; dark = max(c[:3]) < .1; parts.append((p['P'], p['N'], p['UV'], p['I'], 4 if dark else 6 if min(c[:3]) > .8 and p['tex'] is None else 7, 0))
P = np.vstack([p[0] for p in parts]); 
if np.ptp(P, axis=0)[0] > np.ptp(P, axis=0)[2]: r = np.array([[0, 0, -1], [0, 1, 0], [1, 0, 0.]]); parts = [(p[0] @ r.T, p[1] @ r.T, *p[2:]) for p in parts]
s = []
for P, N, UV, I, k, l in parts:
    if len(I) > 60:
        w = trimesh.Trimesh(P, I); p, t = fs.simplify(np.asarray(w.vertices, np.float32), np.asarray(w.faces, np.int32), .72); m = trimesh.Trimesh(p, t, process=False); s.append((np.asarray(m.vertices), np.asarray(m.vertex_normals), np.zeros((len(p), 2)), t, k, l))
    else: s.append((P, N, UV, I, k, l))
emit('bicycle', s, 1.82)
for i, im in enumerate(layers): cv2.imwrite(f'assets/v{i}.jpg', im, [cv2.IMWRITE_JPEG_QUALITY, 88])
meta['layers'] = len(layers); open('assets/vehicles.bin', 'wb').write(blob); json.dump(meta, open('data/vehicles.json', 'w')); print(len(layers), 'layers', len(blob) / 1e6, 'MB'); sh = np.hstack([cv2.resize(i, (128, 256)) for i in layers]); cv2.imwrite('/tmp/vl.png', sh)
