"""Pedestrians, rider and equestrian bronzes from the CC0 MakeHuman base mesh.
usage: python3 tools/build_people.py MAKEHUMAN_DATA_DIR     writes assets/people.bin, assets/people.json
"""
import sys, json, numpy as np, fast_simplification as fs
from scipy.spatial import cKDTree
from skimage.measure import marching_cubes
D = sys.argv[1]; rng = np.random.default_rng(3)
V0 = []; F = {}; g = None
for l in open(D + '/3dobjs/base.obj'):
    if l[:2] == 'v ': V0.append([float(x) for x in l.split()[1:4]])
    elif l[:2] == 'g ': g = l.split()[1]
    elif l[:2] == 'f ':
        q = [int(a.split('/')[0]) - 1 for a in l.split()[1:]]; F.setdefault(g, []).append(q)
V0 = np.array(V0); NV = len(V0)
tris = lambda k: np.array([t for q in F[k] for t in ((q[0], q[1], q[2]), (q[0], q[2], q[3]))[:len(q) - 2]])
W = json.load(open(D + '/rigs/default_weights.mhw'))['weights']; SK = json.load(open(D + '/rigs/default.mhskel'))
def grp(n):
    s = 0 if n.endswith('.L') else 3; b = n.split('.')[0]
    if b.startswith('upperarm'): return 4 + s
    if b.startswith('lowerarm'): return 5 + s
    if b.startswith(('wrist', 'metacarpal', 'finger')): return 6 + s
    if b.startswith('upperleg'): return 10 + s
    if b.startswith('lowerleg'): return 11 + s
    if b.startswith(('foot', 'toe')): return 12 + s
    if b in ('root', 'spine05') or b.startswith('pelvis'): return 0
    if b in ('spine04', 'spine03'): return 1
    if b in ('spine02', 'spine01') or b.startswith(('clavicle', 'shoulder', 'breast')): return 2
    return 3
BW = np.zeros((NV, 16))
for n, l in W.items():
    for i, w in l: BW[i, grp(n)] += w
BW /= np.maximum(BW.sum(1, keepdims=True), 1e-9)
def target(n):
    d = np.zeros((NV, 3))
    for l in open(f'{D}/targets/macrodetails/{n}.target'):
        if l[0] != '#' and l.strip(): a = l.split(); d[int(a[0])] = [float(x) for x in a[1:4]]
    return d
PAR = [-1, 0, 1, 2, 2, 4, 5, 2, 7, 8, 0, 10, 11, 0, 13, 14]
HEAD = ['spine05', 'spine04', 'spine02', 'neck01', 'upperarm01.L', 'lowerarm01.L', 'wrist.L', 'upperarm01.R', 'lowerarm01.R', 'wrist.R', 'upperleg01.L', 'lowerleg01.L', 'foot.L', 'upperleg01.R', 'lowerleg01.R', 'foot.R']
def joints(V): return np.array([V[SK['joints'][SK['bones'][n]['head']]].mean(0) for n in HEAD])
def normals(P, T):
    n = np.zeros_like(P); c = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); [np.add.at(n, T[:, k], c) for k in range(3)]; return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
def sub(T, keep): T = T[keep]; u, inv = np.unique(T, return_inverse=True); return u, inv.reshape(-1, 3)
def cloth(P, T, off, it=6, wrinkle=0., seed=0):
    n = normals(P, T); base = P.copy(); Q = P + n * np.reshape(off, (-1, 1)); m = len(P); E = np.vstack([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]); E = np.vstack([E, E[:, ::-1]]); deg = np.bincount(E[:, 0], minlength=m)
    for _ in range(it):
        s = np.zeros_like(Q); np.add.at(s, E[:, 0], Q[E[:, 1]]); Q = Q * .45 + s / deg[:, None] * .55; d = ((Q - base) * n).sum(1); Q += n * np.maximum(0, np.reshape(off, -1) * .7 - d)[:, None]
    if wrinkle: r = np.random.default_rng(seed); a = r.normal(size=(5, 3)) * [40, 95, 40]; Q += n * (sum(np.sin(Q @ k + i) for i, k in enumerate(a)) / 5 * wrinkle)[:, None]
    return Q
def dec(P, T, n): 
    if len(T) <= n: return P, T
    p, t = fs.simplify(P.astype(np.float32), T.astype(np.int32), 1 - n / len(T), agg=4); return p.astype(float), t
R = lambda ax, d: (lambda a, x: np.eye(3) + np.sin(a) * x + (1 - np.cos(a)) * x @ x)(np.radians(d), np.array([[0, -ax[2], ax[1]], [ax[2], 0, -ax[0]], [-ax[1], ax[0], 0]], float))
def make(tg, spec, k_=1.):
    V = V0.copy()
    for t, w in tg: V += target(t) * w
    for sd in 'LR':
        jt = lambda n: V[SK['joints'][SK['bones'][n]['head']]].mean(0); ax = jt('finger2-1.' + sd) - jt('finger5-1.' + sd); ax /= np.linalg.norm(ax); th = jt('finger1-3.' + sd)
        for f in '2345':
            js = [jt(f'finger{f}-{k}.{sd}') for k in '123']; tip = js[2] + (js[2] - js[1]); sg = min((1, -1), key=lambda q: np.linalg.norm(js[0] + R(ax, 40 * q) @ (tip - js[0]) - th))
            for k, ang in ((0, 26), (1, 34), (2, 22)):
                c = js[k]; r = R(ax, ang * sg); wt = np.zeros(NV)
                for q in range(k, 3):
                    for i, w in W.get(f'finger{f}-{q + 1}.{sd}', []): wt[i] += w
                V += ((V - c) @ r.T + c - V) * wt[:, None]; js = [r @ (q - c) + c if n > k else q for n, q in enumerate(js)]
    V = V * .1; V[:, 1] -= V[:13380, 1].min(); J = joints(V); dom = BW.argmax(1); out = []
    def part(P, T, src, pid, n): # carry skin weights over to the simplified mesh
        p, t = dec(P, T, int(n * k_)); d, i = cKDTree(P).query(p, 3); w = 1 / np.maximum(d, 1e-5); w /= w.sum(1, keepdims=True); out.append((p, normals(p, t), t, (BW[src][i] * w[..., None]).sum(1), pid))
    Tb, Tt = tris('body'), tris('helper-tights'); cb = V[Tb].mean(1); db = dom[Tb]; neck = J[3, 1]; H = V[:13380, 1].max()
    if spec['hair'] == 'long': skinhead = np.ones(len(Tb), bool)
    isH = (db == 3).all(1); isHand = np.isin(db, (6, 9)).any(1); u, t = sub(Tb, isH | ((db == 2).any(1) & (cb[:, 1] > neck - .035) & (np.abs(cb[:, 0]) < .07))); part(V[u], t, u, 0, spec.get('head', 2100)); u, t = sub(Tb, isHand); part(V[u], t, u, 0, 760)
    for e in ('helper-l-eye', 'helper-r-eye'): u, t = sub(tris(e), slice(None)); part(V[u], t, u, 6, 50)
    ct = V[Tt].mean(1); dt = dom[Tt]; hip = J[10, 1]; hem = hip - .015 if spec['coat'] else hip + spec.get('hem', -.03)
    up = (np.isin(dt, (1, 2, 4, 5, 7, 8)).any(1) | ((dt == 3).any(1) & (ct[:, 1] < neck + .045)) | (ct[:, 1] > hem)) & (ct[:, 1] > hem) & (ct[:, 1] < neck + .05); u, t = sub(Tt, up); P = V[u]; o = np.full(len(u), spec.get('thick', .013)); o += .012 * np.clip((hem + .25 - P[:, 1]) / .25, 0, 1); o = np.where(P[:, 1] > neck - .01, .022, o); C_ = cloth(P, t, o, 9, .0035, 1)
    if spec.get('puffer'): n_ = normals(C_, t); C_ = C_ + n_ * (.026 * np.sqrt(np.abs(np.sin((P[:, 1] + np.abs(P[:, 0]) * .75) * np.pi / .085))) * np.clip((neck + .02 - P[:, 1]) / .05, .3, 1))[:, None]
    part(C_, t, u, 1, 3200 if spec.get('puffer') else 2300)
    legs = (ct[:, 1] < hip + .09) & (ct[:, 1] > .03); u, t = sub(Tt, legs); P = V[u].copy(); L = np.where(P[:, 0] > 0, 10, 13)
    k = np.clip((J[11, 1] + .08 - P[:, 1]) / .45, 0, 1)[:, None]; ax = np.where((P[:, 0] > 0)[:, None], J[12], J[15]); kn = np.where((P[:, 0] > 0)[:, None], J[11], J[14]); f = np.clip((kn[:, 1:2] - P[:, 1:2]) / (kn[:, 1:2] - ax[:, 1:2]), 0, 1.2); c = kn + (ax - kn) * f; r = P - c; r[:, 1] = 0; l = np.linalg.norm(r, axis=1, keepdims=True); P += r / np.maximum(l, 1e-4) * np.maximum(0, spec.get('leg', .068) - l) * k; part(cloth(P, t, np.full(len(u), .009), 5, .003, 2), t, u, 2, 1500)
    foot = np.isin(dom[Tb], (12, 15)).any(1) & (cb[:, 1] < .115); u, t = sub(Tb, foot); P = cloth(V[u], t, np.full(len(u), .009), 26); y = P[:, 1]; P[:, 1] = np.where(y < .022, np.minimum(y, .0), y); P[:, 1] = np.maximum(P[:, 1], -.006) + .006; part(P, t, u, 4, 700)
    if spec['coat']:
        Ts = tris('helper-skirt'); cs = V[Ts].mean(1); u, t = sub(Ts, (cs[:, 1] < hip + .16) & (cs[:, 1] > spec['coat'])); P = V[u]; part(cloth(P, t, np.full(len(u), .034), 6, .006, 5), t, u, 1, 700)
    if spec['hair'] != 'none': # hair is sculpted round the skull: cap, minus the face, plus a fall at the back for longer styles
        hd = V[np.unique(Tb[isH])]; hd = hd[hd[:, 1] > H - .2]; e = V[tris('helper-l-eye')].mean((0, 1)); sk_ = hd[hd[:, 1] > e[1]]; zf, zb = sk_[:, 2].max(), sk_[:, 2].min(); wx = sk_[:, 0].max(); c = np.array([0, e[1] + .012, (zf + zb) / 2 - .008]); lo = spec['hair'] == 'long'; g = .021 if lo else .013
        pr = [('e', c, (wx + g, H - c[1] + g, (zf - zb) / 2 + g), .02)]
        if lo: pr += [('e', c + [0, -.075, -.045], (wx + .016, .135, .062), .05), ('e', c + [.058, -.07, -.012], (.026, .115, .04), .03), ('e', c + [-.058, -.07, -.012], (.026, .115, .04), .03)]
        X_ = [np.arange(-.15, .15, .0065), np.arange(c[1] - .26, H + .06, .0065), np.arange(zb - .08, zf + .05, .0065)]; x = np.stack(np.meshgrid(*X_, indexing='ij'), -1).astype(np.float32); el = lambda C, R3: (lambda v: (lambda l: l * (l - 1) / np.maximum(np.linalg.norm(v / np.array(R3), axis=-1), 1e-4))(np.linalg.norm(v, axis=-1)))((x - np.array(C)) / np.array(R3)); d = None
        for _, C, R3, k in pr:
            q = el(C, R3); 
            if d is None: d = q
            else: h_ = np.clip(.5 + .5 * (d - q) / k, 0, 1); d = d * (1 - h_) + q * h_ - k * h_ * (1 - h_)
        face = el([0, e[1] - .025, zf + .012], (.066 if lo else .078, .088, .075)); cut = -face
        if not lo: cut = np.maximum(cut, np.maximum(e[1] - .045 + .0 - x[..., 1], (e[1] + .01 - x[..., 1]) * .8 + (x[..., 2] - c[2] - .012) * .6))
        k = .012; h_ = np.clip(.5 - .5 * (cut - d) / k, 0, 1); d = cut * (1 - h_) + d * h_ + k * h_ * (1 - h_); d += .0022 * np.sin(x[..., 0] * 210 + np.sin(x[..., 1] * 60) * 2) * np.cos(x[..., 2] * 90)
        p, t, _, _ = marching_cubes(d, 0); p = p * .0065 + [X_[0][0], X_[1][0], X_[2][0]]; p, t = dec(p, t, int((1500 if lo else 1000) * k_)); w = np.zeros((len(p), 16)); f = np.clip((c[1] - .1 - p[:, 1]) / .12, 0, .75) if lo else np.zeros(len(p)); w[:, 3] = 1 - f; w[:, 2] = f; out.append((p, normals(p, t), t, w, 3))
    P = np.vstack([o[0] for o in out]); N = np.vstack([o[1] for o in out]); w = np.vstack([o[3] for o in out]); pid = np.concatenate([np.full(len(o[0]), o[4]) for o in out]); b = np.cumsum([0] + [len(o[0]) for o in out]); T = np.vstack([o[2] + b[i] for i, o in enumerate(out)]); return dict(P=P, N=N, T=T, W=w, part=pid, J=J, H=H)
M = [('caucasian-male-young', 1), ('universal-male-young-averagemuscle-averageweight', .25), ('universal-male-young-minmuscle-averageweight', .75), ('proportions/male-young-averagemuscle-averageweight-idealproportions', .6), ('height/male-young-averagemuscle-averageweight-maxheight', .15)]; Wm = [('caucasian-female-young', 1), ('universal-female-young-averagemuscle-averageweight', .5), ('universal-female-young-averagemuscle-minweight', .5), ('proportions/female-young-averagemuscle-averageweight-idealproportions', .6), ('height/female-young-averagemuscle-averageweight-maxheight', .15)]; O = [('caucasian-male-old', 1), ('universal-male-old-averagemuscle-averageweight', .7), ('universal-male-old-averagemuscle-maxweight', .3), ('proportions/male-old-averagemuscle-averageweight-idealproportions', .5)]
SPEC = [(M, dict(coat=0, hair='short')), (Wm, dict(coat=.52, hair='long', thick=.015, leg=.05)), (O, dict(coat=.46, hair='short', thick=.02)), (Wm, dict(coat=0, hair='long', leg=.055, hl=-.02, hem=-.05)), (M, dict(coat=0, hair='none', head=2600, hem=-.045, leg=.06, thick=.016)),
  (M, dict(coat=0, hair='short', puffer=1, leg=.085, hem=-.05)), (Wm, dict(coat=0, hair='long', puffer=1, leg=.082, hem=-.05)), (O, dict(coat=0, hair='short', leg=.08, thick=.024, hem=-.08)), (Wm, dict(coat=.36, hair='long', thick=.02, leg=.05, hl=-.02))]
def align(a, b): a, b = a / np.linalg.norm(a), b / np.linalg.norm(b); v = np.cross(a, b); s = np.linalg.norm(v); return np.eye(3) if s < 1e-6 else R(v / s, np.degrees(np.arctan2(s, a @ b)))
def pose(J, rot, off=(0, 0, 0)): # rot: bone -> local rotation in world axes, applied about the joint
    G = []; 
    for i in range(16):
        m = np.eye(4); r = rot.get(i, np.eye(3)); m[:3, :3] = r; m[:3, 3] = J[i] - r @ J[i]
        if i == 0: m[:3, 3] += off
        G.append(m if PAR[i] < 0 else G[PAR[i]] @ m)
    return np.array(G)
def skin(m, G): h = np.c_[m['P'], np.ones(len(m['P']))]; return np.einsum('vb,bij,vj->vi', m['W'], G, h)[:, :3]
TW = float(__import__('os').environ.get('TW', 70))
def rest(J, spread=.1): # bring the arms down from the modelling pose
    o = {}
    for s, k in ((1, 4), (-1, 7)): a = align(J[k + 1] - J[k], np.array([spread * s, -1, 0])); o[k] = a; f = a @ (J[k + 2] - J[k + 1]); o[k + 1] = R(Y, TW * s * .45) @ align(f, np.array([.02 * s, -1, .1])); o[k + 2] = R(Y, TW * s * .55)
    return o
X = np.array([1., 0, 0]); Y = np.array([0, 1., 0]); Z = np.array([0, 0, 1.])
def gait(J, t, amp=1, brolly=False):
    A = rest(J); r = {}; 
    for s, k, ph in ((1, 10, 0), (-1, 13, .5)):
        p = (t + ph) % 1; w = lambda c, q: np.exp(-(((p - c + .5) % 1 - .5) / q) ** 2); hipa = (7 + 21 * np.cos(2 * np.pi * (p + .02))) * amp; knee = (4 + 13 * w(.13, .07) + 56 * w(.72, .1)) * amp; foot = (6 * w(0, .06) + 7 * w(.42, .1) - 17 * w(.61, .07)) * amp
        r[k] = R(X, -hipa) @ R(Z, -1.5 * s); r[k + 1] = R(X, knee); r[k + 2] = R(X, -foot - (0 if amp else 0))
        a = k - 6 if s > 0 else 7; sw = -20 * np.cos(2 * np.pi * p) * amp
        if brolly and s < 0: r[a] = R(X, -28) @ A[a]; r[a + 1] = R(X, -108) @ A[a + 1]
        else: r[a + 2] = A[a + 2]; r[a] = R(X, -sw - 2) @ A[a]; r[a + 1] = R(X, -(12 + 9 * amp * (1 - np.cos(2 * np.pi * (p + .5))))) @ A[a + 1]
    tw = 5 * np.cos(2 * np.pi * t) * amp; r[0] = R(Y, tw) @ R(Z, 2.2 * np.sin(2 * np.pi * t) * amp); r[1] = R(Y, -tw * 1.1); r[2] = R(Y, -tw * .7) @ R(X, 2.5); r[3] = R(Y, tw * .8); return r
people = [make(*s) for s in SPEC]; far = [make(*s, .13) for s in SPEC]; NF = 32; clips = []
for m in people:
    low = lambda G: skin(m, G)[:, 1].min(); c = []
    for amp, br in ((1, 0), (0, 0), (1, 1), (0, 1)):
        fr = []
        for f in range(NF): r = gait(m['J'], f / NF, amp, br); G = pose(m['J'], r); fr.append(low(G))
        fr = np.array(fr); fr = np.array([np.mean(np.take(fr, range(i - 1, i + 2), mode='wrap')) for i in range(NF)])
        for f in range(NF): c.append(pose(m['J'], gait(m['J'], f / NF, amp, br), (0, -fr[f], 0))[:, :3, :])
    clips.append(np.array(c))
blob = bytearray(); meta = dict(frames=NF, people=[], statues={})
def put(a): 
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(a.tobytes()); return o
def mesh(m, bones=True):
    e = dict(n=len(m['P']), t=len(m['T'])); e['p'] = put((m['P'] * m.get('q', 10000)).round().astype(np.int16)); e['nr'] = put((m['N'] * 127).round().astype(np.int8)); e['i'] = put(m['T'].astype(np.uint16)); assert len(m['P']) < 65536
    if bones: k = np.argsort(-m['W'], 1)[:, :3]; w = np.take_along_axis(m['W'], k, 1); w /= w.sum(1, keepdims=True); e['part'] = put(m['part'].astype(np.uint8)); e['b'] = put(k.astype(np.uint8)); e['w'] = put((w * 255).round().astype(np.uint8)); e['joints'] = m['J'].round(4).tolist(); e['H'] = round(float(m['H']), 3)
    return e
for i, m in enumerate(people):
    e = mesh(m); 
    if i != 4: e['clip'] = put(clips[i].astype(np.float16))
    meta['people'].append(e); print(i, e['n'], 'verts', e['t'], 'tris', 'height', e['H'])
meta['far'] = [mesh(m) for m in far]; print('far', [e['t'] for e in meta['far']])
# ---- bronzes: a horse sculpted as a smooth distance field, plus posed figures
def field(prims, lo, hi, h):
    g = [np.arange(a, b, h, dtype=np.float32) for a, b in zip(lo, hi)]; x = np.stack(np.meshgrid(*g, indexing='ij'), -1); d = None
    for k, *a in prims:
        if k == 'c': A, B, r0, r1, s = a; A, B = np.array(A, np.float32), np.array(B, np.float32); t = np.clip(((x - A) @ (B - A)) / ((B - A) @ (B - A)), 0, 1); q = np.linalg.norm(x - A - t[..., None] * (B - A), axis=-1) - (r0 + (r1 - r0) * t)
        else: C, R3, s = a; R3 = np.array(R3, np.float32); v = (x - np.array(C, np.float32)) / R3; l = np.linalg.norm(v, axis=-1); q = l * (l - 1) / np.maximum(np.linalg.norm(v / R3, axis=-1), 1e-4)
        if d is None: d = q
        else: h_ = np.clip(.5 + .5 * (d - q) / s, 0, 1); d = d * (1 - h_) + q * h_ - s * h_ * (1 - h_)
    v, f, _, _ = marching_cubes(d, 0); return v * h + np.array(lo), f
def horse(): # metres at life size: 1.65 m at the withers, standing with one foreleg eased
    P = [('e', (0, 1.28, -.05), (.30, .36, .72), .1), ('e', (0, 1.34, .52), (.27, .38, .36), .14), ('e', (0, 1.38, -.62), (.31, .37, .42), .14), ('e', (0, 1.16, .1), (.29, .30, .6), .1), ('c', (0, 1.5, .62), (0, 1.98, 1.02), .24, .135, .16), ('c', (0, 1.42, .74), (0, 1.86, 1.08), .2, .11, .12), ('c', (0, 2.0, 1.02), (0, 2.06, 1.16), .13, .125, .07), ('c', (0, 2.05, 1.17), (0, 1.74, 1.52), .115, .068, .06), ('e', (0, 1.93, 1.2), (.085, .13, .13), .05), ('e', (0, 1.72, 1.54), (.062, .07, .075), .04), ('c', (0, 1.62, .42), (0, 1.58, .1), .12, .1, .14)]
    for s in (-1, 1): P += [('c', (.055 * s, 2.13, 1.07), (.07 * s, 2.28, 1.09), .035, .012, .02), ('e', (.075 * s, 1.99, 1.27), (.03, .035, .045), .03)]
    fore = {1: [(0, 0, 0), (0, -.02, .02), (0, 0, 0)], -1: [(0, .02, .1), (0, .05, .2), (0, .04, .13)]}
    for s in (-1, 1):
        a = fore[s]; k = (.155 * s, .78 + a[0][1], .56 + a[0][2] * 1.6); f = (.155 * s, .3 + a[1][1], .55 + a[1][2]); h = (.155 * s, .16 + a[2][1], .6 + a[2][2]); P += [('c', (.16 * s, 1.25, .56), k, .14, .072, .08), ('e', k, (.07, .085, .075), .04), ('c', k, f, .058, .042, .04), ('e', f, (.052, .06, .06), .03), ('c', f, h, .043, .045, .03), ('c', (h[0], h[1] - .02, h[2]), (h[0], .035 + a[2][1], h[2] + .03), .06, .08, .02)]
        z = -.1 * s; st = (.17 * s, .98, -.52 + z * .3); hk = (.165 * s, .66, -.86 + z); f = (.165 * s, .29, -.8 + z); h = (.165 * s, .16, -.75 + z); P += [('c', (.16 * s, 1.32, -.58), st, .24, .15, .12), ('c', st, hk, .14, .068, .08), ('e', hk, (.06, .085, .075), .035), ('c', hk, f, .058, .046, .04), ('e', f, (.053, .06, .06), .03), ('c', f, h, .045, .046, .03), ('c', (h[0], h[1] - .02, h[2]), (h[0], .035, h[2] + .03), .06, .08, .02)]
    P += [('c', (0, 1.5, -.95), (0, 1.36, -1.14), .09, .085, .08), ('c', (0, 1.36, -1.14), (0, .78, -1.2), .095, .05, .06)]; 
    for i in range(9): t = i / 8; P.append(('c', (.02, 1.68 + .46 * t, .55 + .5 * t - .03), (.115, 1.6 + .4 * t, .6 + .47 * t), .045, .025, .03))
    v, f = field(P, (-.55, -.02, -1.4), (.55, 2.4, 1.75), .018); return v, f
def seated(m, hand=0):
    J = m['J']; A = rest(J); r = {2: R(X, 2)}
    for s, k in ((1, 10), (-1, 13)): r[k] = R(Y, 27 * s) @ R(X, -58) @ R(Z, 14 * s); r[k + 1] = R(X, 70); r[k + 2] = R(X, 14)
    r[4] = R(X, -22) @ A[4]; r[5] = R(X, -72) @ R(Y, -20) @ A[5]; r[7] = R(X, -10 - 26 * hand) @ A[7]; r[8] = R(X, -50 + 22 * hand) @ A[8]; G = pose(J, r); p = skin(m, G); p[:, 1] -= J[0, 1]; return p
def statue(name, parts, n): 
    P = np.vstack([p for p, _ in parts]); b = np.cumsum([0] + [len(p) for p, _ in parts]); T = np.vstack([t + b[i] for i, (_, t) in enumerate(parts)]); P, T = dec(P, T, n); meta['statues'][name] = mesh(dict(P=P, N=normals(P, T), T=T, q=5000), False); print(name, len(P), P.min(0).round(2), P.max(0).round(2))
hv, hf = horse(); rd = seated(people[2]); cloak = seated(people[1])
sad = field([('e', (0, 1.6, -.02), (.33, .1, .36), .05), ('e', (0, 1.48, -.12), (.345, .25, .42), .04), ('c', (.36, 1.4, .05), (.37, .98, .12), .012, .012, .01), ('c', (-.36, 1.4, .05), (-.37, .98, .12), .012, .012, .01), ('c', (.07, 1.78, 1.42), (.06, 1.72, .22), .012, .012, .01), ('c', (-.07, 1.78, 1.42), (-.06, 1.72, .22), .012, .012, .01)], (-.5, .9, -.7), (.5, 2, 1.6), .012)
statue('rider', [(hv, hf), sad, (rd + [0, 1.74, -.03], people[2]['T'])], 16000); statue('queen', [(hv, hf), sad, (cloak + [0, 1.72, -.03], people[1]['T'])], 11000)
def capsule(a, b, r0, r1, s=.008): return ('c', a, b, r0, r1, s)
gp = [('e', (0, .03, -.045), (.043, .016, .05), .012), capsule((0, .036, -.085), (0, .05, -.15), .03, .036, .014)]
for k, x in enumerate((-.033, -.011, .011, .033)):
    l = (1, .96, 1, .9)[k]; q = [(x, .033, -.012), (x, .031, .024 * l), (x, -.002, .036 * l), (x, -.024, .016)]; gp += [capsule((x * .8, .032, -.05), q[0], .0145, .0135)] + [capsule(q[i], q[i + 1], (.013, .0115, .0105)[i], (.0115, .0105, .0095)[i], .004) for i in range(3)] + [('e', (x, .041, -.012), (.0105, .0075, .012), .004)]
gp += [capsule((-.03, .022, -.055), (-.05, .008, -.018), .0165, .013), capsule((-.05, .008, -.018), (-.044, -.017, .012), .0125, .0105, .005)]
statue('glove', [field(gp, (-.09, -.06, -.19), (.09, .09, .08), .0026)], 5200)
st = people[2]; r = gait(st['J'], 0, .25); r.update({4: R(X, -30) @ rest(st['J'])[4], 5: R(X, -85) @ R(Y, -35) @ rest(st['J'])[5]}); G = pose(st['J'], r); p = skin(st, G); p[:, 1] -= p[:, 1].min(); statue('gent', [(p, st['T'])], 5000)
open('assets/people.bin', 'wb').write(blob); json.dump(meta, open('data/people.json', 'w')); print(len(blob) / 1e6, 'MB')

if '--sheet' in sys.argv:
    from PIL import Image
    def draw(P, T, col, yaw, S=430, Wd=300):
        c, q = np.cos(yaw), np.sin(yaw); X_ = P[:, 0] * c + P[:, 2] * q; Z_ = -P[:, 0] * q + P[:, 2] * c; im = np.full((S, Wd, 3), 235, np.uint8); zb = np.full((S, Wd), -9.); px = X_ * 225 + Wd / 2; py = S - 15 - P[:, 1] * 225; n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); n /= np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9); L = np.array([.4 * c - .7 * q, .6, .7 * c + .4 * q]); sh = .35 + .65 * np.clip(n @ (L / np.linalg.norm(L)), 0, 1)
        for k in range(len(T)):
            t = T[k]; x, y, z = px[t], py[t], Z_[t]; a, b, e_, f = int(x.min()), int(x.max()) + 1, int(y.min()), int(y.max()) + 1; D_ = (y[1] - y[2]) * (x[0] - x[2]) + (x[2] - x[1]) * (y[0] - y[2])
            if abs(D_) < 1e-6 or a < 0 or b >= Wd or e_ < 0 or f >= S: continue
            gy, gx = np.mgrid[e_:f + 1, a:b + 1]; u = ((y[1] - y[2]) * (gx - x[2]) + (x[2] - x[1]) * (gy - y[2])) / D_; v = ((y[2] - y[0]) * (gx - x[2]) + (x[0] - x[2]) * (gy - y[2])) / D_; w = 1 - u - v; ins = (u >= -.01) & (v >= -.01) & (w >= -.01); zz = u * z[0] + v * z[1] + w * z[2]; m = ins & (zz > zb[e_:f + 1, a:b + 1]); zb[e_:f + 1, a:b + 1][m] = zz[m]; im[e_:f + 1, a:b + 1][m] = np.array(col[k]) * sh[k]
        return im
    C = np.array([[215, 165, 140], [60, 90, 120], [50, 52, 60], [60, 38, 25], [25, 22, 20], [90, 30, 30], [240, 235, 230]]); rows = []
    for i, m in enumerate(people[:4]): col = C[m['part'][m['T'][:, 0]]]; rows.append(np.hstack([draw(skin(m, np.concatenate([clips[i][f], np.tile([[[0, 0, 0, 1]]], (16, 1, 1))], 1)), m['T'], col, y) for f, y in ((32, .3), (32, 1.57), (32, 3.1), (0, .9), (8, 1.57), (72, .4))]))
    Image.fromarray(np.vstack(rows)).save('/tmp/people.png')
