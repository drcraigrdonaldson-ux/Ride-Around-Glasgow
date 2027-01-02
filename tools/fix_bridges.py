"""The laser-scan ground model leaves bridges out. This puts the Bath Street / Cathedral Street deck back over the
station tracks, level between its two ends. Run after build_lidar.py."""
import json, numpy as np
from PIL import Image
t = json.load(open('data/terrain.json')); im = np.asarray(Image.open('data/terrain.png')).astype(int); H = (im[..., 0] * 256 + im[..., 1]) / 1000 + t['lo']
A, B, HALF = np.array([54.0, -231.4]), np.array([156.0, -217.3]), 9.5
z, x = np.mgrid[0:t['h'], 0:t['w']]; P = np.dstack([x * t['step'] + t['x'], z * t['step'] + t['z']]); D = B - A; L = np.hypot(*D); s = ((P - A) @ D) / L; off = np.abs((P[..., 0] - A[0]) * D[1] - (P[..., 1] - A[1]) * D[0]) / L
at = lambda p: H[int(round((p[1] - t['z']) / t['step'])), int(round((p[0] - t['x']) / t['step']))]
deck = at(A) + (at(B) - at(A)) * np.clip(s / L, 0, 1); m = (s >= 0) & (s <= L) & (off <= HALF); H = np.where(m, np.maximum(H, deck), H)
q = np.round((H - t['lo']) * 1000).astype(int); Image.fromarray(np.dstack([q >> 8, q & 255, q * 0]).astype(np.uint8)).save('data/terrain.png'); print(m.sum(), 'cells raised;', at(A), at(B))
