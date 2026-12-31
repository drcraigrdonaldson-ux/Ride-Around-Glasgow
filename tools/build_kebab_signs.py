"""Draws the Best Kebab signs from scratch -> assets/kebab.jpg. Usage: build_kebab_signs.py TEXGYRECHORUS.otf"""
import sys, random
from PIL import Image, ImageDraw, ImageFont, ImageFilter
CH = sys.argv[1]; LS = '/usr/share/fonts/truetype/liberation/LiberationSans'
A = Image.new('RGB', (2048, 1024), (20, 20, 20)); YEL = (238, 200, 14); RED = (158, 30, 38)
def text(im, s, font, size, col, box, stretch=True): # fit text into box x0,y0,x1,y1
    f = ImageFont.truetype(font, size * 3); b = f.getbbox(s); t = Image.new('L', (b[2] - b[0] + 8, b[3] - b[1] + 8)); ImageDraw.Draw(t).text((4 - b[0], 4 - b[1]), s, 255, font=f)
    w, h = box[2] - box[0], box[3] - box[1]
    if not stretch: k = min(w / t.width, h / t.height); nw, nh = int(t.width * k), int(t.height * k); box = (box[0] + (w - nw) // 2, box[1] + (h - nh) // 2); w, h = nw, nh
    t = t.resize((w, h), Image.LANCZOS); im.paste(Image.new('RGB', t.size, col), (box[0], box[1]), t)
def panel(w, h, col):
    im = Image.new('RGB', (w, h), col); d = ImageDraw.Draw(im, 'RGBA'); r = random.Random(w)
    for _ in range(26): x = r.randrange(w); d.line([(x, 0), (x + r.randrange(-6, 7), h)], (90, 70, 0, r.randrange(4, 11)), r.randrange(1, 7)) # grime runs
    for k in range(24): d.line([(0, h - 1 - k), (w, h - 1 - k)], (70, 50, 0, int(34 * (1 - k / 24))))
    return im
m = panel(1324, 368, YEL); ImageDraw.Draw(m).line([(660, 0), (660, 368)], (206, 172, 10), 2); text(m, 'Best', CH, 200, RED, (30, 96, 480, 322)); text(m, 'Kebab', CH, 200, RED, (590, 34, 1300, 322)); A.paste(m, (0, 0))
p = panel(544, 368, (244, 206, 12)); text(p, 'Open all night', LS + '-BoldItalic.ttf', 60, (206, 32, 26), (48, 34, 496, 100)); d = ImageDraw.Draw(p); f = ImageFont.truetype(LS + '-Bold.ttf', 29)
for i, l in enumerate([['Special Chicken Doner'], ['Special Sarbeni', 'Pizza', 'Burger'], ['Barbeque', 'Doner', 'Falafil'], ['Pakora', 'Baked Potato']]):
    y = 156 + i * 46; ws = [d.textlength(s, font=f) for s in l]; tot = sum(ws) + 22 * (len(l) + 1); x = (544 - tot) / 2
    for s, w in list(zip(l, ws)) + [(None, 0)]:
        d.ellipse([x + 6, y + 13, x + 16, y + 23], fill=(206, 32, 26)); x += 22
        if s: d.text((x, y), s, (26, 24, 14), font=f); x += w
A.paste(p, (1340, 0))
q = panel(640, 388, (242, 208, 16)); text(q, 'SIT IN OR TAKE AWAY', LS + 'Narrow-Bold.ttf', 70, RED, (20, 34, 560, 118)); text(q, 'Open all night', CH, 110, (22, 20, 14), (56, 140, 540, 262), True); text(q, 'No. 58', CH, 46, (40, 36, 16), (18, 312, 118, 344)); text(q, 'Tel: 0141 332 7293', CH, 66, (30, 27, 14), (168, 296, 600, 350)); A.paste(q, (0, 390))
c = Image.new('RGB', (250, 368), (196, 202, 212)); d = ImageDraw.Draw(c); d.rectangle([92, 50, 158, 300], fill=(12, 12, 14)); f = ImageFont.truetype(LS + '-Bold.ttf', 46)
for i, s in enumerate('KEBAB'): w = d.textlength(s, font=f); d.text((125 - w / 2, 54 + i * 48), s, (238, 214, 40), font=f)
text(c, 'DONER', LS + '-Regular.ttf', 46, (24, 26, 32), (38, 310, 214, 346)); d.line([(125, 0), (125, 50)], (110, 116, 126), 3); A.paste(c, (660, 390))
l = Image.new('RGB', (420, 280), (4, 4, 6)); g = Image.new('RGB', (420, 280)); d = ImageDraw.Draw(g); f = ImageFont.truetype(LS + '-Bold.ttf', 66)
for i, (s, col) in enumerate([('PIZZA', (255, 60, 20)), ('BURGERS', (40, 90, 255)), ('KEBABS', (20, 230, 150))]): w = d.textlength(s, font=f); d.text((210 - w / 2, 32 + i * 68), s, col, font=f)
for x in range(16, 420, 32):
    for y in (12, 268): d.ellipse([x - 4, y - 4, x + 4, y + 4], fill=(255, 190, 40))
for y in range(12, 280, 32):
    for x in (12, 408): d.ellipse([x - 4, y - 4, x + 4, y + 4], fill=(255, 190, 40))
dot = Image.new('L', (420, 280)); dd = ImageDraw.Draw(dot)
for x in range(3, 420, 7):
    for y in range(3, 280, 7): dd.ellipse([x - 3, y - 3, x + 2, y + 2], fill=255)
from PIL import ImageChops
l = ImageChops.add(Image.composite(g, l, dot), g.filter(ImageFilter.GaussianBlur(9)).point(lambda v: v // 3)); A.paste(l, (930, 390))
b = Image.new('RGB', (660, 240), (232, 190, 20)); d = ImageDraw.Draw(b); f = ImageFont.truetype(LS + '-Bold.ttf', 22) # menu board inside
for k in range(4): d.rectangle([k * 165 + 6, 8, k * 165 + 158, 232], fill=(250, 246, 232) if k % 2 else (190, 26, 24)); [d.text((k * 165 + 14, 18 + i * 26), s, (30, 26, 22) if k % 2 else (255, 236, 160), font=f) for i, s in enumerate((['Doner', 'Large doner', 'Chicken', 'Sarbeni', 'Mixed', 'Falafil', 'Salad'], ['Pizza', 'Margherita', 'Pepperoni', 'Vegetable', 'Doner pizza', 'Calzone', 'Garlic'], ['Burger', 'Cheese', 'Chicken', 'Double', 'Chips', 'Cheese chips', 'Curry chips'], ['Pakora', 'Chicken', 'Vegetable', 'Haggis', 'Potato', 'Beans', 'Juice'])[k])]
A.paste(b, (1370, 390)); A.save('assets/kebab.jpg', quality=93); print(A.size)
