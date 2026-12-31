"""Adds a middle level of detail (about 2,600 triangles) for each person. Run after build_people.py."""
import json, numpy as np, fast_simplification as fs
from scipy.spatial import cKDTree
m = json.load(open('data/people.json')); b = bytearray(open('assets/people.bin', 'rb').read())
if 'mid' in m: b = b[:m['mid_at']]
m['mid_at'] = len(b); m['mid'] = []
def put(a):
    while len(b) % 4: b.append(0)
    o = len(b); b.extend(a.tobytes()); return o
for e in m['people']:
    n = e['n']; g = lambda t, k, c: np.frombuffer(bytes(b), t, n * c, e[k]).reshape(n, c)
    P, N, part, B, W = g(np.int16, 'p', 3), g(np.int8, 'nr', 3), g(np.uint8, 'part', 1), g(np.uint8, 'b', 3), g(np.uint8, 'w', 3); T = np.frombuffer(bytes(b), np.uint16, e['t'] * 3, e['i']).reshape(-1, 3)
    oP, oN, oI, cnt = [], [], [], 0; src = []
    for k in np.unique(part):
        t = T[part[T[:, 0], 0] == k]; u, inv = np.unique(t, return_inverse=True); q, f = fs.simplify((P[u] / 1e4).astype(np.float32), inv.reshape(-1, 3).astype(np.int32), 1 - max(.12, 2600 / e['t'])) if len(t) > 60 else ((P[u] / 1e4), inv.reshape(-1, 3))
        j = u[cKDTree(P[u] / 1e4).query(q)[1]]; oP.append(q); src.append(j); oI.append(np.asarray(f) + cnt); cnt += len(q)
    j = np.concatenate(src); Q = np.vstack(oP); I = np.vstack(oI)
    m['mid'].append(dict(n=len(Q), t=len(I), p=put((Q * 1e4).round().astype(np.int16)), nr=put(N[j]), i=put(I.astype(np.uint16)), part=put(part[j]), b=put(B[j]), w=put(W[j])))
open('assets/people.bin', 'wb').write(b); json.dump(m, open('data/people.json', 'w')); print([x['t'] for x in m['mid']], len(b) / 1e6)
