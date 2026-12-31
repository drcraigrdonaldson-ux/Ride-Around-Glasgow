"""Fetch CC0 surfaces and skies from polyhaven.com and pack them for the game.
usage: python3 tools/build_textures.py CACHE_DIR     (needs numpy, opencv-python-headless)
Colour is stored relative to its own average, so the game can tint each building's stone.
"""
import sys, os, json, urllib.request, cv2, numpy as np
C = sys.argv[1]; os.makedirs(C, exist_ok=True); OUT = os.path.join(os.path.dirname(__file__), '..', 'assets')
get = lambda u: urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'RideAroundGlasgow/0.1'}), timeout=120).read()
def grab(i, *path):
    p = os.path.join(C, i + '_' + '_'.join(path))
    if not os.path.exists(p):
        f = json.loads(get('https://api.polyhaven.com/files/' + i))
        for k in path: f = f[k]
        open(p, 'wb').write(get(f['url']))
    return cv2.imread(p, cv2.IMREAD_UNCHANGED)
LAYERS = [('sandstone_blocks_08', .8), ('large_sandstone_blocks_01', .75), ('sandstone_blocks_04', .9), ('brick_wall_10', .5), ('concrete_wall_008', .7), ('roof_slates_03', .6), ('clean_asphalt', .9), ('asphalt_04', .9), ('leafy_grass', .9)]
for k, (n, flat) in enumerate(LAYERS):
    a = (grab(n, 'Diffuse', '1k', 'jpg')[..., :3].astype(np.float32) / 255) ** 2.2
    lum = a.mean(2, keepdims=True); low = cv2.GaussianBlur(cv2.copyMakeBorder(a, 512, 512, 512, 512, cv2.BORDER_WRAP), (0, 0), 170)[512:-512, 512:-512]
    ref = low ** flat * a.mean((0, 1)) ** (1 - flat); r = a / np.maximum(ref, 1e-3); r = r / r.mean((0, 1))
    if n == 'leafy_grass': r = np.repeat(r.mean(2, keepdims=True), 3, 2)
    try: r *= (.35 + .65 * grab(n, 'AO', '1k', 'jpg').astype(np.float32).reshape(1024, 1024, -1)[..., :1] / 255)
    except KeyError: pass
    cv2.imwrite(f'{OUT}/c{k}.jpg', np.clip(np.sqrt(r / 2.5) * 255, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 84])
    N = grab(n, 'nor_gl', '1k', 'jpg')[..., :3]; R = grab(n, 'Rough', '1k', 'jpg').reshape(1024, 1024, -1)[..., 0]
    cv2.imwrite(f'{OUT}/n{k}.jpg', np.dstack([R, N[..., 1], N[..., 2]]), [cv2.IMWRITE_JPEG_QUALITY, 88]); print(n)
info = {}
for key, n, med in [('morning', 'kloppenheim_06_puresky', .42), ('day', 'kloofendal_48d_partly_cloudy_puresky', .36), ('dusk', 'belfast_sunset_puresky', .26), ('rain', 'overcast_soil_puresky', .5)]:
    a = grab(n, 'hdri', '4k', 'hdr')[..., :3].astype(np.float32); h, w = a.shape[:2]
    l = cv2.GaussianBlur(a.max(2), (0, 0), 6)[:h // 2]; y, x = np.unravel_index(l.argmax(), l.shape)
    a *= med / np.median(a[:int(h * .46)].mean(2)); top = a[:int(h * .52)]
    hz = np.median(a[int(h * .455):int(h * .49)], (0, 1)); info[key] = dict(sun=round((x + .5) / w, 4), horizon=[round(float(v), 4) for v in hz[::-1]])
    e = np.clip(top / 7, 0, 1) ** (1 / 2.4) * 255 + (np.random.rand(*top.shape) - .5) * .9
    cv2.imwrite(f'{OUT}/sky_{key}.jpg', np.clip(e, 0, 255).astype(np.uint8), [cv2.IMWRITE_JPEG_QUALITY, 82]); print(key, info[key])
json.dump(info, open(f'{OUT}/../data/skies.json', 'w'))
