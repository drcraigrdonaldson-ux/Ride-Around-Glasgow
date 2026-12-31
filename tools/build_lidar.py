"""Ground levels and measured building heights from Scottish Government LiDAR (phase 5, OGL v3).
usage: python3 tools/build_lidar.py LAZ_DIR map.osm   (tiles NS5864 NS5865 NS5964 NS5965)
writes data/terrain.png (16-bit split over two channels, 2 m grid) and .cache/dsm.npz (build-time only)
"""
import sys, os, json, math, glob, numpy as np, laspy, xml.etree.ElementTree as ET
from pyproj import Transformer
from scipy.ndimage import gaussian_filter, distance_transform_edt, median_filter
from PIL import Image
LON0, LAT0 = -4.2525, 55.86125; KX = 111320 * math.cos(math.radians(LAT0)); KZ = 111320
b = ET.parse(sys.argv[2]).getroot().find('bounds').attrib
X0, X1 = (float(b['minlon']) - LON0) * KX, (float(b['maxlon']) - LON0) * KX; Z0, Z1 = -(float(b['maxlat']) - LAT0) * KZ, -(float(b['minlat']) - LAT0) * KZ
tr = Transformer.from_crs(4326, 27700, always_xy=True); toE = lambda x, z: tr.transform(LON0 + x / KX, LAT0 - z / KZ)
# local <-> grid is a small similarity transform over 1 km: fit it
P = np.array([[x, z] for x in (X0, 0, X1) for z in (Z0, 0, Z1)]); Q = np.array([toE(x, z) for x, z in P])
M = np.linalg.lstsq(np.c_[Q - Q.mean(0), np.ones(len(Q))], P, rcond=None)[0]
PAD = 10; R = .5; W, H = int((X1 - X0 + 2 * PAD) / R), int((Z1 - Z0 + 2 * PAD) / R)
pts = []
for f in sorted(glob.glob(sys.argv[1] + '/*.laz')):
    l = laspy.read(f); E = np.c_[np.asarray(l.x), np.asarray(l.y)]; p = np.c_[E - Q.mean(0), np.ones(len(E))] @ M
    k = (p[:, 0] > X0 - PAD) & (p[:, 0] < X1 + PAD) & (p[:, 1] > Z0 - PAD) & (p[:, 1] < Z1 + PAD)
    pts.append(np.c_[p[k], np.asarray(l.z)[k], np.asarray(l.classification)[k]]); print(f, k.sum(), 'classes', np.unique(np.asarray(l.classification)[k], return_counts=True))
p = np.vstack(pts); print('residual of fit (m)', np.abs(np.c_[Q - Q.mean(0), np.ones(len(Q))] @ M - P).max())
def grid(p, res, fn):
    w, h = int((X1 - X0 + 2 * PAD) / res), int((Z1 - Z0 + 2 * PAD) / res); i = ((p[:, 0] - X0 + PAD) / res).astype(int).clip(0, w - 1); j = ((p[:, 1] - Z0 + PAD) / res).astype(int).clip(0, h - 1)
    g = np.full((h, w), -1e9 if fn is np.maximum else 1e9); fn.at(g, (j, i), p[:, 2]); g[np.abs(g) > 1e8] = np.nan; return g
def fill(g): m = np.isnan(g); i = distance_transform_edt(m, return_distances=False, return_indices=True); return g[tuple(i)]
keep = (p[:, 3] != 7) & (p[:, 3] != 18) & (p[:, 2] < 200) & (p[:, 2] > -5)
dsm = fill(grid(p[keep], R, np.maximum)); g = p[p[:, 3] == 2]; dtm = median_filter(fill(grid(g, 1.0, np.minimum)), 5)
# register to the OSM footprints: the grid conversion can be a few metres out without the national shift file
os.makedirs('.cache', exist_ok=True); A = np.asarray(Image.open('data/map_a.png'))[..., 1].astype(float); bm = A < 128
up = np.pad(np.kron(gaussian_filter(dtm, 6), np.ones((2, 2))), ((0, 4), (0, 4)), 'edge')[:dsm.shape[0], :dsm.shape[1]]; hgt = np.clip(dsm - up, 0, 12)
best = max(((float((hgt[20 + dj:20 + dj + bm.shape[0], 20 + di:20 + di + bm.shape[1]] * np.where(bm, 1, -1)).sum()), di, dj) for di in range(-18, 19) for dj in range(-18, 19)))
di, dj = best[1:]; print('shift applied (m): east', di * R, 'south', dj * R)
np.savez_compressed('.cache/dsm.npz', dsm=dsm[20 + dj:20 + dj + bm.shape[0], 20 + di:20 + di + bm.shape[1]].astype(np.float32))
# ground: remove underpasses/basements, fill beneath buildings, smooth lightly
d = np.kron(dtm, np.ones((2, 2)))[20 + dj:20 + dj + bm.shape[0], 20 + di:20 + di + bm.shape[1]]; n = min(d.shape[0], bm.shape[0]), min(d.shape[1], bm.shape[1]); d = d[:n[0], :n[1]]; m = bm[:n[0], :n[1]]
base = gaussian_filter(np.where(m, 0, d), 40) / np.maximum(gaussian_filter((~m).astype(float), 40), 1e-3); bad = m | (np.abs(d - base) > 2.6)
w = (~bad).astype(float); s1 = gaussian_filter(d * w, 6) / np.maximum(gaussian_filter(w, 6), 1e-4); s2 = gaussian_filter(d * w, 26) / np.maximum(gaussian_filter(w, 26), 1e-6); c = np.clip(gaussian_filter(w, 6) * 2, 0, 1); t = s1 * c + s2 * (1 - c); t = gaussian_filter(t, 3)
o = t[::4, ::4]; lo = float(o.min()); q = np.round((o - lo) * 1000).astype(int); Image.fromarray(np.dstack([q >> 8, q & 255, q * 0]).astype(np.uint8)).save('data/terrain.png')
np.savez_compressed('.cache/ground.npz', t=t.astype(np.float32)); json.dump(dict(w=o.shape[1], h=o.shape[0], step=2, x=X0, z=Z0, lo=round(lo, 3)), open('data/terrain.json', 'w')); print('ground from', round(lo, 1), 'to', round(float(o.max()), 1), 'm above sea level')
at = lambda x, z: round(float(t[int((z - Z0) * 2), int((x - X0) * 2)]), 1)
for nm, x, z in [('Argyle St', -150, 340), ('Buchanan/Gordon', -112, 100), ('St Vincent Pl', -86, 9), ('W George St', -66, -92), ('Bath St', -33, -245), ('Concert Hall', -30, -315), ('George Sq W', 70, 0), ('George Sq E', 215, 20), ('GoMA front', 32, 124), ('N Hanover St top', 160, -215)]: print(nm, at(x, z))
