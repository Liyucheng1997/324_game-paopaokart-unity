"""foliage cards (alpha) drawn at 4x and downsampled"""
import math, random, os; from PIL import Image, ImageDraw, ImageFilter; import numpy as np
T = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web', 'public', 'tex'); os.makedirs(T, exist_ok=True)
def save(im, n, size):
    im = im.resize((size, size), Image.LANCZOS); a = np.asarray(im).astype(float); al = a[..., 3:] / 255
    # bleed colour outwards so mips never pull in a dark fringe
    b = Image.fromarray(np.uint8(np.dstack([a[..., :3] * al, a[..., 3]]))); acc = a[..., :3] * al; w = al.copy()
    for r in (2, 6, 16, 40):
        g = np.asarray(b.filter(ImageFilter.GaussianBlur(r))).astype(float); miss = w[..., 0] < .02; gw = g[..., 3:] / 255 + 1e-4; acc[miss] = (g[..., :3] / gw)[miss]; w[miss] = np.where(gw[miss] > .01, 1, w[miss])
    rgb = np.where(al > .02, a[..., :3], np.clip(acc, 0, 255)); Image.fromarray(np.uint8(np.dstack([rgb, a[..., 3]]))).save(os.path.join(T, n))
def leaf(d, x, y, L, W, a, c, vein):
    pts = []; 
    for i in range(21): t = i / 20; pts.append((t * L, W * math.sin(math.pi * t ** .8) * .5))
    pts += [(px, -py) for px, py in pts[::-1]]; ca, sa = math.cos(a), math.sin(a); d.polygon([(x + px * ca - py * sa, y + px * sa + py * ca) for px, py in pts], fill=c); d.line([(x, y), (x + L * .92 * ca, y + L * .92 * sa)], fill=vein, width=5)
random.seed(4); S = 2048
im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
for k in range(64):
    a = k * 2.39996; r = S * .36 * math.sqrt(k / 64); g = random.uniform(.62, 1) * (.72 + .28 * k / 64); x, y = S / 2 + math.cos(a) * r, S / 2 + math.sin(a) * r; g = int(255 * g); L = random.uniform(330, 440)
    leaf(d, x - math.cos(a) * 60, y - math.sin(a) * 60, min(L, S * .49 - r + 60), L * .56, a + random.uniform(-.6, .6), (int(g * .86), g, int(g * .62), 255), (int(g * .74), int(g * .86), int(g * .5), 255))
save(im, 'leaf.png', 512)
im = Image.new('RGBA', (S, S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
def sprig(x0, y0, x1, y1, n, L):
    a0 = math.atan2(y1 - y0, x1 - x0); d.line([(x0, y0), (x1, y1)], fill=(120, 96, 62, 255), width=16)
    for i in range(n):
        t = i / n; x, y = x0 + (x1 - x0) * t, y0 + (y1 - y0) * t; l = L * (1 - .65 * t) * random.uniform(.8, 1.1)
        for s in (-1, 1): g = int(255 * random.uniform(.6, 1)); a = a0 + s * random.uniform(.6, .95); d.line([(x, y), (x + math.cos(a) * l, y + math.sin(a) * l)], fill=(int(g * .72), g, int(g * .78), 255), width=22)
sprig(S / 2, S * .99, S / 2, S * .03, 70, 330)
for t in (.1, .24, .38, .52, .66):
    for s in (-1, 1): y = S * (.99 - .96 * t); l = S * .43 * (1 - t * .75); sprig(S / 2, y, S / 2 + s * l * .86, y - l * .55, int(46 * (1 - t * .5)), 170)
save(im, 'needle.png', 512); print('ok')
