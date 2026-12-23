import sys, os, random; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from mathutils import noise
def rv(r): 
    while True:
        v = Vector((r.uniform(-1, 1), r.uniform(-1, 1), r.uniform(-1, 1)))
        if .1 < v.length < 1: return v.normalized()

def cards(quads, mat):
    """quads: (centre, right, up, normal, ao). keeps custom normals so foliage shades like a soft volume"""
    vs, fs, uv, ns, ao = [], [], [], [], []
    for c, r, u, n, a, *rest in quads:
        b = len(vs); n2 = rest[0] if rest else None
        for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)): vs.append(c + r * sx + u * sy); uv.append(((sx + 1) / 2, (sy + 1) / 2)); ns.append(((n + (r.normalized() * sx + u.normalized() * sy) * .35)).normalized()); ao.append(a[(sy + 1) // 2] if hasattr(a, '__len__') else a)
        fs.append((b, b + 1, b + 2, b + 3))
    o = raw('cards', vs, fs, (mat,)); me = o.data; l = me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        for li, vi in zip(p.loop_indices, p.vertices): l.data[li].uv = uv[vi]
    me.normals_split_custom_set_from_vertices(ns); a = me.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT')
    for d, g in zip(a.data, ao): d.color = (g, g, g, 1)
    me.color_attributes.active_color = a; return o

def broadleaf(name, seed, H=1.0, spread=1.0, lod=False):
    r = random.Random(seed); parts = []; tr = [Vector((0, 0, -.3)), Vector((r.uniform(-.1, .1), r.uniform(-.1, .1), 1.4)), Vector((r.uniform(-.25, .25), r.uniform(-.25, .25), 3.0 * H)), Vector((r.uniform(-.3, .3), r.uniform(-.3, .3), 4.4 * H))]
    parts.append(tube(tr, .26, 'Bark', 4 if not lod else 1, 3 if not lod else 1, radii=[1.35, .85, .6, .3])); cl = [(tr[3] + Vector((0, 0, .7)), 1.55 * spread)]
    n = 6
    for k in range(n):
        a = k / n * math.tau + r.uniform(-.3, .3); rr = 1.45 * spread * r.uniform(.8, 1.1); z = (2.9 + r.uniform(0, 1.5)) * H; c = Vector((math.cos(a) * rr, math.sin(a) * rr, z)); cl.append((c, r.uniform(1.0, 1.35) * spread))
        if not lod: parts.append(tube([tr[1].lerp(tr[2], .55 + .06 * k), c * .6 + tr[2] * .4 - Vector((0, 0, .2)), c], .09, 'Bark', 3, 2, radii=[1, .7, .3]))
        else: pass
    t = join(parts, name + '_wood'); xf(t); mid = Vector((0, 0, 3.4 * H)); q = []
    for c, R in cl:
        m = int((30 if not lod else 7) * R * R)
        for _ in range(m):
            d = rv(r); d.z = d.z * .9 + .12; p = c + Vector((d.x, d.y, d.z * .82)) * R * r.uniform(.72, 1.0); s = r.uniform(.5, .72) * (1 if not lod else 1.95); n0 = ((p - c).normalized() * .55 + (p - mid).normalized() * .6 + Vector((0, 0, .25))).normalized()
            f = (d + rv(r) * .75).normalized(); u = f.cross(rv(r)).normalized(); w = u.cross(f).normalized(); h = (p.z - 1.8 * H) / (3.8 * H); out = min(1, (p - mid).length / (2.3 * spread)); q.append((p, u * s, w * s, n0, max(.3, min(1, .28 + .42 * h + .38 * out))))
    return [t, cards(q, 'Leaf')]
def pine(name, seed, H=7.5, W=2.1, lod=False):
    """overlapping skirts of drooping boughs around the trunk: each bough is a bent pair of cards"""
    r = random.Random(seed); t = tube([(0, 0, -.3), (0, 0, H * .5), (0, 0, H * .97)], .2, 'Bark', 1, 2 if not lod else 1, radii=[1.2, .7, .12]); t.name = name + '_wood'; q = []; T = 14 if not lod else 9
    for k in range(T):
        f = k / (T - 1); z = H * (.16 + .80 * f); L = W * (1 - f) ** .78 * r.uniform(.9, 1.06) + .26; n = max(4, int((10 - 5 * f) * (1 if not lod else .62))); a0 = k * 2.4
        for i in range(n):
            a = a0 + i / n * math.tau + r.uniform(-.16, .16); out = Vector((math.cos(a), math.sin(a), 0)); side = Vector((-math.sin(a), math.cos(a), 0)); l = L * r.uniform(.86, 1.12); w = l * (.50 if not lod else .72); dr = 1.15 - .55 * f + r.uniform(-.12, .12); l *= 1.28
            d = (out - Vector((0, 0, dr))).normalized(); c = Vector((0, 0, z)) + d * l * .5; nn = (out * .9 + Vector((0, 0, .5))).normalized(); g0 = .42 + .3 * f; tilt = r.uniform(-.2, .2); sd = (side + Vector((0, 0, tilt))).normalized(); q.append((c, sd * w, d * l * .5, nn, (g0, min(1, .70 + .32 * f))))
    q.append((Vector((0, 0, H * .97)), Vector((.22, 0, 0)), Vector((0, 0, .5)), Vector((0, -.6, .8)), 1)); q.append((Vector((0, 0, H * .97)), Vector((0, .22, 0)), Vector((0, 0, .5)), Vector((.6, 0, .8)), 1))
    return [t, cards(q, 'Needle')]
def bush(name, seed, flower=False):
    r = random.Random(seed); q = []
    for c, R in ((Vector((0, 0, .45)), .75), (Vector((.6, .2, .35)), .5), (Vector((-.5, .3, .35)), .55), (Vector((.1, -.55, .3)), .5)):
        for _ in range(int(26 * R / .6)):
            d = rv(r); d.z = abs(d.z) * .9; p = c + d * R * r.uniform(.7, 1); s = r.uniform(.26, .4); f = (d + rv(r) * .8).normalized(); u = f.cross(rv(r)).normalized(); q.append((p, u * s, u.cross(f).normalized() * s, (d + Vector((0, 0, .5))).normalized(), min(1, .4 + .7 * p.z)))
    o = [cards(q, 'Leaf')]
    if flower: o.append(join([ball(Vector((r.uniform(-.8, .8), r.uniform(-.7, .7), 0)) + Vector((0, 0, r.uniform(.75, 1.1))), .06, 'White', 8, 6) for _ in range(16)], name + '_fl'))
    return o
def rock(name, seed, s=(1, .85, .7), mat='Stone', lvl=4):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=lvl, radius=1); off = Vector((seed * 7.3, seed * 3.1, 0)); r = random.Random(seed); pl = [(rv(r), r.uniform(.62, .86)) for _ in range(13)]
    for v in bm.verts:
        d = v.co.normalized(); R = 1.0
        for n, k in pl:
            c = d.dot(n)
            if c * R > k: R = R + (k / c - R) * .92
        R += noise.noise(d * 3 + off) * .05 + noise.noise(d * 9 + off) * .018; v.co = Vector((d.x * R * s[0], d.y * R * s[1], max(d.z * R * s[2], -.25)))
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); setmats(me, (mat,)); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons)); return shade(link(bpy.data.objects.new(name, me)), 28)

def house(name, seed, w=6.4, d=5.4, h=3.0, wall='Plaster', roof='Roof', storey=1, snow=False):
    r = random.Random(seed); H = h * storey; ps = [box((w + .35, d + .35, .7), (0, 0, .2), mat='Stone', bevel=.06, seg=2), box((w, d, H), (0, 0, .5 + H / 2), mat=wall, bevel=.05, seg=2)]; rh = w * .5; top = .5 + H
    g = raw('g', [(-w / 2, y, top - .02) for y in (-d / 2, d / 2)] + [(w / 2, y, top - .02) for y in (-d / 2, d / 2)] + [(0, y, top + rh) for y in (-d / 2, d / 2)], [(0, 2, 4), (1, 5, 3), (0, 4, 5, 1), (2, 3, 5, 4)], (wall,), smooth=False); ps.append(g)
    for s in (-1, 1):
        for x in (-w / 2, 0, w / 2): ps.append(box((.2, .12, H), (x, s * (d / 2 + .03), .5 + H / 2), mat='WoodDark', bevel=.02, seg=1))
        for z in [.6 + k * h for k in range(storey + 1)]: ps.append(box((w + .1, .12, .2), (0, s * (d / 2 + .03), min(z, top - .05)), mat='WoodDark', bevel=.02, seg=1))
        for y in (-d / 2, 0, d / 2): ps.append(box((.12, .2, H), (s * (w / 2 + .03), y, .5 + H / 2), mat='WoodDark', bevel=.02, seg=1))
        ps.append(box((.12, d, .2), (s * (w / 2 + .03), 0, top - .05), mat='WoodDark', bevel=.02, seg=1))
        for q in (-1, 1): ps.append(xf(box((.14, .12, rh * .92), mat='WoodDark', bevel=.02, seg=1), (q * w * .13, s * (d / 2 + .03), top + rh * .32), (0, q * -28, 0)))
    ov = .55; L = math.hypot(w / 2 + ov, (w / 2 + ov) * rh / (w / 2)); ang = math.degrees(math.atan2(rh, w / 2)); rows = 9; D = d + ov * 2
    for s in (-1, 1):
        til = [box((L, D, .12), (0, 0, -.03), mat='WoodDark', bevel=.02, seg=1)]
        if snow: til.append(loft([[(-L / 2 - .12, y, .05), (-L / 2 - .1, y, .22), (0, y, .34), (L / 2 + .02, y, .3), (L / 2 + .12, y, .12), (L / 2 + .02, y, .04)] for y in (-D / 2 - .1, -D / 4, 0, D / 4, D / 2 + .1)], ('Snow',), mirror=False, closed=True, level=2))
        else:
            for i in range(rows):
                n = 11
                for j in range(n): til.append(box((L / rows * 1.35, D / n * .95, .06), (-L / 2 + L / rows * (i + .5), -D / 2 + D / n * (j + (.5 if i % 2 else .62) - .06), .06 + r.uniform(-.008, .008)), (0, 7, 0), roof, .022, 1))
        o = join(til, 't'); xf(o, (0, 0, 0), (0, ang if s > 0 else 180 - ang if False else ang, 0)); xf(o, (w / 4 + ov / 2, 0, top + rh / 2 - ov * rh / w + .02)); 
        if s < 0: xf(o, rot=(0, 0, 180))
        ps.append(o)
    ps.append(box((.5, D, .16), (0, 0, top + rh + .12), mat='Snow' if snow else roof, bevel=.07, seg=2)); ps += [box((.75, .75, 1.7), (w * .27, d * .2, top + rh * .75), mat='Stone', bevel=.04, seg=2), box((.92, .92, .16), (w * .27, d * .2, top + rh * .75 + .88), mat='StoneDark', bevel=.04, seg=2)]
    def win(x, z, W=1.0, HH=1.15): return [box((W + .22, .14, HH + .22), (x, -d / 2 - .06, z), mat='White', bevel=.03, seg=1), box((W, .08, HH), (x, -d / 2 - .12, z), mat='Window', bevel=.01, seg=1), box((.06, .06, HH), (x, -d / 2 - .165, z), mat='White', bevel=.01, seg=1), box((W, .06, .06), (x, -d / 2 - .165, z), mat='White', bevel=.01, seg=1), box((W + .3, .34, .24), (x, -d / 2 - .26, z - HH / 2 - .24), mat='Wood', bevel=.03, seg=1)] + [ball((x + k * .15, -d / 2 - .28 + r.uniform(-.06, .06), z - HH / 2 - .06), r.uniform(.09, .13), r.choice(('Red', 'Pink', 'Yellow', 'Green', 'Green')), 8, 6) for k in range(-3, 4)] + [box((.36, .07, HH + .1), (x + q * (W / 2 + .32), -d / 2 - .07, z), mat='Blue' if seed % 2 else 'Green', bevel=.02, seg=1) for q in (-1, 1)]
    for st in range(storey):
        for x in ((-w * .28, w * .28) if st == 0 else (-w * .28, 0, w * .28) if w > 6 else (-w * .25, w * .25)): ps += win(x, .5 + st * h + h * .56)
    ps += [box((1.25, .2, 2.2), (0, -d / 2 - .06, 1.55), mat='WoodDark', bevel=.05, seg=2), box((1.02, .1, 2.0), (0, -d / 2 - .17, 1.5), mat='Wood', bevel=.05, seg=2), ball((.34, -d / 2 - .25, 1.45), .05, 'Gold', 10, 8), box((1.7, .9, .22), (0, -d / 2 - .55, .3), mat='Stone', bevel=.05, seg=2), box((1.7, .8, .12), (0, -d / 2 - .4, 2.85), (-18, 0, 0), 'Snow' if snow else roof, .03, 1), lathe([(.02, 0), (.11, .02), (.11, .24), (.02, .28)], (.85, -d / 2 - .22, 2.1), mat='Window', seg=10)]
    return join(ps, name)
def windmill():
    t = [lathe([(2.6, 0), (2.7, .1), (2.7, .8), (2.5, .85), (2.35, 3), (1.95, 7), (1.75, 9.2), (1.95, 9.3), (1.95, 9.6), (0, 9.6)], mats=['Stone', 'Stone', 'Stone', 'Plaster', 'Plaster', 'Plaster', 'WoodDark', 'WoodDark', 'WoodDark'], seg=20), lathe([(2.05, 9.5), (2.15, 9.7), (1.75, 10.8), (.95, 11.9), (.1, 12.4), (0, 12.42)], mat='Roof', seg=20), box((1.3, .3, 2.2), (0, -2.45, 1.9), (4, 0, 0), 'Wood', .06, 2), cyl((0, -1.2, 10.3), (0, -2.75, 10.3), .22, 'WoodDark', 14)]
    for z, y in ((4.2, -2.24), (7, -2.0)): t += [box((1, .2, 1.2), (0, y, z), (5, 0, 0), 'White', .04, 1), box((.8, .2, 1.0), (0, y - .05, z), (5, 0, 0), 'Window', .02, 1)]
    b = [ball((0, 0, 0), .35, 'WoodDark', 14, 10)]
    for k in range(4):
        q = [box((.2, .16, 5.6), (0, 0, 2.9), mat='Wood', bevel=.03, seg=1), box((1.35, .05, 4.3), (.72, .0, 3.4), (0, 0, 9), 'Cloth', .01, 1)] + [box((1.5, .09, .08), (.7, -.02, 1.4 + i * .8), (0, 0, 9), 'Wood', 0) for i in range(6)]; b.append(xf(join(q, 'q'), rot=(0, k * 90, 0)))
    return [join(t, 'windmill'), join(b, 'windmill_blades')]
def gantry():
    ps = []
    for s in (-1, 1):
        x = s * 12.4; ps += [box((1.9, 1.9, .9), (x, 0, .45), mat='Concrete', bevel=.12), box((1.3, 1.3, 9.4), (x, 0, 5.3), mat='White', bevel=.22, seg=4, taper=(.82, .82)), box((1.34, .5, 7.6), (x, 0, 5.0), mat='Red', bevel=.12, taper=(.84, .9)), box((.16, 1.4, 6.6), (x - s * .62, 0, 5.0), mat='Glow', bevel=.05, seg=2, taper=(1, .8))]
    ps += [box((27.4, 1.35, 2.5), (0, 0, 9.2), mat='White', bevel=.3, seg=4), box((27.5, 1.05, .3), (0, 0, 7.95), mat='Red', bevel=.1), box((27.5, 1.05, .3), (0, 0, 10.45), mat='Red', bevel=.1)]
    ps += [box((22.4, .16, 1.9), (0, s * .68, 9.2), mat='Dark', bevel=.06, seg=2) for s in (-1, 1)]
    for k in range(7): x = (k - 3) * 3.6; ps += [tube([(x, 0, 10.5), (x, 0, 11.2)], .07, 'Metal', 1, 3), lathe([(.34, -.18), (.42, -.12), (.42, .16), (.2, .2), (0, .2)], (x, -.1, 11.4), (110, 0, 0), 'Dark', 18), xf(ball((0, 0, 0), (.36, .36, .1), 'Head', 18, 8), (x, .04, 11.34), (110, 0, 0))]
    return join(ps, 'gantry')
def stand():
    ps = []; L = 18
    for r in range(7): ps += [box((L, 1.0, .5 + r * .62), (0, r * .98, (.5 + r * .62) / 2), mat='Concrete', bevel=.04, seg=1)] + [box((.52, .44, .07), (-L / 2 + .5 + k * .66, r * .98 - .08, .92 + r * .62), mat='Blue' if (k // 6 + r) % 2 else 'White', bevel=.02, seg=1) for k in range(27)] + [box((.52, .07, .42), (-L / 2 + .5 + k * .66, r * .98 + .17, 1.12 + r * .62), (-8, 0, 0), 'Blue' if (k // 6 + r) % 2 else 'White', .02, 1) for k in range(27)]
    ps.append(box((L + .2, .25, 6.2), (0, 7.0, 3.1), mat='White', bevel=.05, seg=1)); ps.append(box((L, .1, .9), (0, -.62, .6), mat='Red', bevel=.03, seg=1))
    for k in range(4): x = -L / 2 + .4 + k * (L - .8) / 3; ps += [tube([(x, 7, 0), (x, 6.9, 7.2), (x, 5.4, 8.3), (x, -1.6, 7.6)], .15, 'White', 6, 4), tube([(x, 7, 5), (x, 3.4, 8.0)], .08, 'White', 1, 3)]
    ps.append(loft([[(x, y, z + .25 * math.sin((x + L / 2) / L * math.pi * 6) * .4) for y, z in ((-1.9, 7.62), (1.5, 8.15), (5.4, 8.5), (7.4, 8.1), (7.4, 8.0), (5.4, 8.38), (1.5, 8.03), (-1.9, 7.5))] for x in [-L / 2 - .4 + i * (L + .8) / 12 for i in range(13)]], ('Red', 'White'), lambda i, j: i % 2, mirror=False, closed=True, level=1)); return join(ps, 'stand')
def fan(name, shirt, seed, arms=True):
    ps = [ball((0, 0, .34), (.17, .13, .26), shirt, 8, 6), ball((0, 0, .74), (.155, .15, .16), 'Skin', 9, 6), ball((0, .025, .79), (.165, .16, .14), ('Hair', 'Dark', 'WoodDark')[seed % 3], 9, 6)] + [tube([(s * .16, 0, .48), (s * .28, -.03, .7), (s * .25, -.05, .95)], .045, 'Skin', 1, 1) for s in (-1, 1)]; return join(ps, name)
def tyres():
    ps = []
    for k in range(3): ps.append(lathe([(.2 + .02, .02), (.3, 0), (.42, .02), (.47, .07), (.47, .1), (.455, .11), (.455, .15), (.47, .16), (.47, .21), (.42, .27), (.3, .29), (.22, .27), (.2, .2), (.2, .08), (.22, .02)], (0, 0, k * .285), (0, 0, k * 20), ('Rubber', 'White', 'Red')[(k + 0) % 3], 22))
    return join(ps, 'tyres')
def barrier(): # 4 m modular wall, x = along
    L = 4.0; pr = [(.0, .0), (.42, .0), (.42, .16), (.27, .34), (.19, .92), (.12, 1.0), (.0, 1.0)]; o = loft([[(x, s * a, b) for a, b in pr] for x in (-L / 2 + .02, -L / 2 + .06, L / 2 - .06, L / 2 - .02) for s in (1,)], ('White',), mirror=False, level=0, caps=(False, False)); o2 = o.copy(); o2.data = o.data.copy(); link(o2)
    for v in o2.data.vertices: v.co.y = -v.co.y
    o2.data.flip_normals(); a = join([o, o2], 'barrier'); shade(a, 40); r = box((L * .96, .02, .34), (0, -.235, .62), (9, 0, 0), 'Red', .008, 1); r2 = xf(box((L * .96, .02, .34), (0, -.235, .62), (9, 0, 0), 'Red', .008, 1), rot=(0, 0, 180)); return join([a, r, r2], 'barrier')
def guard():
    L = 4.0; w = [(0, -.17), (.05, -.13), (.05, -.07), (-.02, -.02), (-.02, .02), (.05, .07), (.05, .13), (0, .17)]; ps = [solidify(loft([[(x, -a, b + .72) for a, b in w] for x in (-L / 2, L / 2)], ('Metal',), mirror=False, caps=(False, False), level=0), .02), box((.12, .16, 1.0), (0, .12, .45), mat='Steel', bevel=.02, seg=1), box((L, .03, .05), (0, -.03, 1.0), mat='Red', bevel=.01, seg=1), box((L, .03, .12), (0, .02, .3), mat='Steel', bevel=.01, seg=1)]; return join(ps, 'guard')
def lamppost(name='lamp', col='Dark'):
    return join([lathe([(.3, 0), (.3, .1), (.2, .2), (.16, .7), (.1, .8), (.085, 5.6), (.0, 5.62)], mat=col, seg=14), tube([(0, 0, 5.4), (0, -.25, 6.1), (0, -1.0, 6.35), (0, -1.5, 6.25)], .06, col, 5, 3), lathe([(.05, .16), (.16, .12), (.34, 0), (.3, -.04), (.0, -.04)], (0, -1.5, 6.15), mat=col, seg=18), ball((0, -1.5, 6.1), (.24, .24, .12), 'Head', 14, 8), box((.05, .05, .5), (0, -.4, 5.0), mat=col, bevel=.01, seg=1)], name)
def lantern(): return join([lathe([(.35, 0), (.35, .12), (.22, .22), (.14, 1.0), (.11, 3.4), (.2, 3.5), (.0, 3.55)], mat='Dark', seg=12), lathe([(.16, 3.5), (.26, 3.6), (.3, 4.15), (.0, 4.2)], mat='Window', seg=8), lathe([(.4, 4.12), (.42, 4.18), (.1, 4.5), (.03, 4.7), (0, 4.72)], mat='Dark', seg=8)] + [tube([(.26 * math.cos(a), .26 * math.sin(a), 3.55), (.31 * math.cos(a), .31 * math.sin(a), 4.15)], .02, 'Dark', 1, 2) for a in [k * math.tau / 4 for k in range(4)]], 'lantern')
def signpost(): return join([cyl((s * 1.5, .1, -.3), (s * 1.5, .1, 2.6), .08, 'Metal', 12) for s in (-1, 1)] + [box((3.9, .14, 1.5), (0, .02, 1.75), mat='White', bevel=.06, seg=2)], 'chevron')
def board(): return join([tube([(s * 3.4, .4, -.3), (s * 3.4, .3, 3), (s * 3.4, .2, 5.6)], .17, 'Steel', 1, 4) for s in (-1, 1)] + [box((9.2, .35, 3.6), (0, 0, 4.0), mat='Dark', bevel=.1, seg=2), box((9.3, .1, .16), (0, -.16, 5.85), mat='Glow', bevel=.03, seg=1), box((9.3, .1, .16), (0, -.16, 2.15), mat='Glow', bevel=.03, seg=1)] + [tube([(x, -.1, 5.8), (x, -.8, 6.2), (x, -1.0, 6.0)], .04, 'Steel', 3, 2) for x in (-3, 0, 3)] + [ball((x, -1.0, 5.95), (.16, .12, .1), 'Head', 10, 6) for x in (-3, 0, 3)], 'board')
def balloon():
    pr = []; 
    for i in range(17): t = i / 16; a = rad(-72 + 162 * t); pr.append((max(.0, math.cos(a) * 4.2 * (1 if t > .25 else .45 + 2.2 * t)), math.sin(a) * 4.7))
    pr = [(1.0, -5.2)] + pr[1:]; o = lathe(pr, mat='White', seg=48, sharp=None); me = o.data; me.materials.append(bpy.data.materials['Red']); me.materials.append(bpy.data.materials['Yellow'])
    for p in me.polygons: a = (math.atan2(p.center.y, p.center.x) / math.tau * 12) % 12; p.material_index = [0, 1, 0, 2][int(a) % 4] if abs(p.center.z) > .9 else (1 if int(a) % 2 else 2)
    ps = [o, box((1.5, 1.5, 1.05), (0, 0, -8), mat='Wood', bevel=.12), box((1.66, 1.66, .16), (0, 0, -7.45), mat='WoodDark', bevel=.07)] + [tube([(sx * .68, sy * .68, -7.4), (sx * .85, sy * .85, -5.2)], .025, 'Dark', 1, 2) for sx in (-1, 1) for sy in (-1, 1)] + [cyl((0, 0, -6.9), (0, 0, -6.5), .16, 'Metal', 12)]; return join(ps, 'balloon')
def snowman(): return join([ball((0, 0, .55), (.68, .66, .6), 'Snow', 24, 16), ball((0, 0, 1.38), .46, 'Snow', 24, 16), ball((0, 0, 1.98), .33, 'Snow', 24, 16), lathe([(.06, 0), (0, .42)], (0, -.3, 1.97), (92, 0, 0), 'Orange', 10), lathe([(.46, 0), (.46, .03), (.27, .04), (.26, .42), (.24, .45), (0, .45)], (0, .02, 2.2), (-8, 6, 0), 'Dark', 24), lathe([(.275, .06), (.285, .06), (.285, .13), (.275, .13)], (0, .02, 2.2), (-8, 6, 0), 'Red', 24), tube([(.3, -.05, 1.72), (0, -.34, 1.68), (-.3, -.05, 1.72), (0, .32, 1.74)], .075, 'Red', 6, 4, cyclic=True), tube([(.14, -.32, 1.68), (.2, -.42, 1.4), (.18, -.47, 1.15)], .07, 'Red', 4, 4)] + [ball((s * .11, -.29, 2.07), .035, 'Dark', 10, 8) for s in (-1, 1)] + [ball((0, -.44 + .02 * k, 1.5 - k * .17), .04, 'Dark', 8, 6) for k in range(2)] + [tube([(s * .4, 0, 1.45), (s * .8, -.1, 1.7), (s * 1.05, -.12, 1.95)], .03, 'WoodDark', 3, 2) for s in (-1, 1)], 'snowman')
def crystal(name, seed):
    r = random.Random(seed); ps = []
    for k in range(7):
        h = r.uniform(1.0, 3.0) * (1.25 if k == 0 else .75); w = h * .17; o = lathe([(w * .7, -.4), (w, h * .12), (w * .92, h * .74), (0, h)], mat='Ice', seg=6, sharp=1); ps.append(xf(o, (r.uniform(-.35, .35), r.uniform(-.35, .35), 0), (r.uniform(-34, 34) * (k > 0), r.uniform(-34, 34) * (k > 0), r.uniform(0, 60))))
    return shade(join(ps, name), 5)
def mushroom(): return join([lathe([(.3, 0), (.25, .3), (.2, .8), (.22, 1.2), (.0, 1.25)], mat='Plaster', seg=20, sharp=None), lathe([(0, 1.12), (.5, 1.05), (.86, 1.0), (.95, 1.08), (.92, 1.3), (.72, 1.62), (.4, 1.82), (0, 1.88)], mats=['Plaster', 'Plaster', 'Red', 'Red', 'Red', 'Red', 'Red'], seg=32, sharp=None)] + [ball((math.cos(a) * rr, math.sin(a) * rr, z), (.13, .13, .05), 'White', 14, 8, (math.degrees(-math.sin(a)) * t, math.degrees(math.cos(a)) * t, 0)) for a, rr, z, t in ((.3, .62, 1.7, .7), (1.8, .5, 1.78, .6), (3.0, .74, 1.58, .8), (4.2, .55, 1.75, .6), (5.3, .78, 1.52, .85), (0, 0, 1.87, 0))], 'mushroom')
def itembox():
    o = box((1.25, 1.25, 1.25), mat='Glass', bevel=.18, seg=5); fr = []
    for ax in range(3):
        for a in (-1, 1):
            for b in (-1, 1): p = [0, 0, 0]; p[(ax + 1) % 3] = a * .6; p[(ax + 2) % 3] = b * .6; q = p[:]; p[ax] = -.52; q[ax] = .52; fr.append(cyl(p, q, .05, 'Gold', 10))
    fr += [ball((a * .6, b * .6, c * .6), .085, 'Gold', 12, 8) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    def qm(): return [tube([(-.17, 0, .16), (-.14, 0, .3), (0, 0, .37), (.15, 0, .29), (.15, 0, .13), (.02, 0, .02), (0, 0, -.1)], .062, 'Yellow', 6, 5), ball((0, 0, -.28), .075, 'Yellow', 14, 10)]
    return [o, join(fr, 'box_frame'), join(qm(), 'box_mark')]
def missile(): return join([lathe([(0, -.55), (.12, -.55), (.17, -.45), (.19, 0), (.17, .35), (.1, .6), (0, .72)], mats=['Dark', 'Dark', 'White', 'White', 'Red', 'Red'], seg=28, sharp=60), lathe([(.192, .02), (.2, .03), (.2, .1), (.19, .11)], mat='Red', seg=28)] + [xf(plate([(0, -.55), (.24, -.62), (.24, -.36), (0, -.12)], .03, (.14, 0, 0), (90, 0, 0), 'Red', .008, 1), rot=(0, 0, k * 90)) for k in range(4)] + [ball((s * .07, -.14, .36), (.04, .03, .055), 'Dark', 12, 8) for s in (-1, 1)], 'missile')
def banana(): return join([xf(loft([[(math.cos(a) * .13 * k, math.sin(a) * .035, z) for a in [q / 8 * math.tau for q in range(8)]] for k, z in ((.35, 0), (.9, .16), (1, .34), (.6, .52), (.1, .62))], ('Yellow',), mirror=False, closed=True, level=2), (0, 0, .42), (118 + (k % 2) * 6, 0, k * 90)) for k in range(4)] + [lathe([(.1, .28), (.12, .4), (.08, .55), (.05, .72), (.055, .78), (0, .78)], mats=['Yellow', 'Yellow', 'Yellow', 'WoodDark', 'WoodDark'], seg=12, sharp=None)], 'banana')
def bomb(): return join([ball((0, 0, 0), .5, 'Glass', 32, 20), ball((0, 0, 0), .4, 'Blue', 24, 16), lathe([(.14, .44), (.17, .47), (.15, .62), (.08, .66), (0, .66)], mat='Gold', seg=18), tube([(0, 0, .64), (.06, 0, .8), (.17, .02, .86)], .03, 'White', 4, 3)], 'bomb')
def flagpole(): return join([lathe([(.3, 0), (.3, .12), (.09, .2), (.06, 7.4), (0, 7.42)], mat='White', seg=12), ball((0, 0, 7.5), .13, 'Gold', 14, 10)], 'flagpole')
def cone(): return join([box((.6, .6, .06), (0, 0, .03), mat='Orange', bevel=.02, seg=2), lathe([(.24, .06), (.17, .3), (.13, .46), (.06, .8), (.03, .82), (0, .82)], mats=['Orange', 'White', 'Orange', 'Orange', 'Orange'], seg=24)], 'cone')
def vending(): return join([box((1.3, .9, 2.3), (0, 0, 1.2), mat='Red', bevel=.08), box((.98, .05, 1.25), (-.08, -.45, 1.55), mat='Glow', bevel=.02, seg=1), box((.9, .06, .3), (-.08, -.44, .5), mat='Dark', bevel=.03, seg=1), box((.16, .05, .4), (.53, -.45, 1.5), mat='Dark', bevel=.02, seg=1)] + [cyl((-.45 + i * .155, -.5, 1.05 + j * .36), (-.45 + i * .155, -.5, 1.27 + j * .36), .05, ('Yellow', 'Green', 'White', 'Blue', 'Orange')[(i + j) % 5], 10) for i in range(6) for j in range(3)], 'vending')
def signal(): return join([lathe([(.28, 0), (.28, .1), (.12, .25), (.09, 5.4), (0, 5.42)], mat='Steel', seg=12), tube([(0, 0, 5.2), (0, -1.5, 5.5), (0, -3.2, 5.55)], .08, 'Steel', 4, 4), box((.5, 1.45, .42), (0, -3.0, 5.1), mat='Dark', bevel=.08, seg=2)] + [ball((.26, -3.0 + (k - 1) * .42, 5.1), (.06, .14, .14), ('Red', 'Yellow', 'Glow')[k], 14, 10) for k in range(3)], 'signal')
def tower():   # landmark for the city: broadcast tower
    ps = [lathe([(5, 0), (4.6, 1), (4.5, 5), (0, 5)], mat='Concrete', seg=24)]
    for k in range(4): a = k * math.pi / 2 + math.pi / 4; c, s = math.cos(a), math.sin(a); ps.append(tube([(c * 13, s * 13, 0), (c * 7, s * 7, 20), (c * 3.4, s * 3.4, 48), (c * 1.2, s * 1.2, 84)], .75, 'Red', 6, 3, radii=[1.4, 1, .7, .4]))
    for z, r in ((10, 9.6), (20, 7), (31, 5.2), (42, 3.9), (55, 2.9), (68, 2)): ps.append(tube([(math.cos(k * math.pi / 2 + math.pi / 4) * r, math.sin(k * math.pi / 2 + math.pi / 4) * r, z) for k in range(4)], .3, 'White', 1, 2, cyclic=True, smooth=False))
    ps += [lathe([(4.6, 46), (6, 47), (6.4, 49), (6.4, 51), (5.6, 52.5), (0, 53)], mats=['White', 'White', 'Glow', 'White', 'White'], seg=32), lathe([(2.6, 72), (3.3, 73), (3.3, 75), (2.4, 76), (0, 76)], mats=['White', 'Glow', 'White', 'White'], seg=24), tube([(0, 0, 76), (0, 0, 104)], .35, 'White', 1, 3, radii=[1.4, .4]), ball((0, 0, 104), .8, 'Tail', 12, 8)]; return join(ps, 'tower')
def ferris():
    ps = []; 
    for s in (-1, 1):
        ps.append(tube([(math.cos(a) * 16, s * 1.3, math.sin(a) * 16) for a in [k / 32 * math.tau for k in range(32)]], .28, 'White', 2, 3, cyclic=True)); ps.append(tube([(math.cos(a) * 12, s * 1.3, math.sin(a) * 12) for a in [k / 24 * math.tau for k in range(24)]], .16, 'Glow', 2, 2, cyclic=True)); ps += [tube([(0, s * 1.3, 0), (math.cos(a) * 16, s * 1.3, math.sin(a) * 16)], .1, 'White', 1, 2) for a in [k / 16 * math.tau for k in range(16)]]
    for k in range(16): a = k / 16 * math.tau; x, z = math.cos(a) * 16, math.sin(a) * 16; ps += [ball((x, 0, z), .3, 'Head', 10, 6), lathe([(0, -1.5), (.9, -1.4), (1.05, -.9), (1.05, -.1), (.8, .5), (0, .7)], (x, 0, z - .8), mats=['Red' if k % 2 else 'Blue', 'Red' if k % 2 else 'Blue', 'Window', 'White', 'White'], seg=14)]
    ps.append(cyl((0, -2, 0), (0, 2, 0), 1.1, 'Red', 20)); w = join(ps, 'ferris_wheel'); b = join([tube([(sx * 9, sy * 3, -20), (0, sy * 2, 0)], .55, 'White', 1, 4) for sx in (-1, 1) for sy in (-1, 1)] + [box((24, 10, 1.4), (0, 0, -19.6), mat='Concrete', bevel=.2, seg=2)], 'ferris_base'); return [w, b]

SETS = {
    'nature': lambda: broadleaf('treeA', 1) + broadleaf('treeB', 7, 1.25, .82) + broadleaf('treeC', 13, .8, 1.15) + broadleaf('treeAl', 1, lod=True) + pine('pineA', 3) + pine('pineB', 8, 9.5, 2.2) + pine('pineAl', 3, lod=True) + bush('bushA', 2) + bush('bushB', 5, True),
    'rocks': lambda: [rock('rockA', 1), rock('rockB', 5, (1.2, .8, 1.0)), rock('rockC', 9, (.9, 1, 1.5)), crystal('crystalA', 2), crystal('crystalB', 6), mushroom()],
    'houses': lambda: [house('houseA', 1), house('houseB', 2, 5.6, 6, 2.9, 'Plaster', 'Blue', 2), house('houseC', 4, 7.4, 5.4, 2.9, 'Wood', 'Green'), house('cabinA', 3, 6.2, 5.6, 3, 'Wood', 'Roof', 1, True), house('cabinB', 6, 5.4, 5.6, 2.8, 'Plaster', 'Roof', 2, True)] + windmill(),
    'track': lambda: [gantry(), stand(), fan('fanA', 'Red', 0), fan('fanB', 'Blue', 1), fan('fanC', 'Yellow', 2), tyres(), barrier(), guard(), lamppost(), lantern(), signpost(), board(), balloon(), snowman(), flagpole(), cone()],
    'items': lambda: itembox() + [missile(), banana(), bomb()], 'city': lambda: [vending(), signal(), tower()] + ferris(),
}
CARD = ('Leaf', 'Needle'); argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
for n in ([a for a in argv if a in SETS] or SETS):
    reset(); os_ = SETS[n](); names = {}
    # foliage objects get readable names: <tree>_wood / <tree>_leaf
    last = None
    for o in os_:
        if o.name.startswith('cards'): o.name = (last[:-5] if last and last.endswith('_wood') else ('bushA' if 'bushA_leaf' not in bpy.data.objects else 'bushB')) + '_leaf'
        last = o.name
    if n == 'items': os_[0].name = 'box_glass'
    solid = [o for o in os_ if o.data.materials[0].name not in CARD]; big = n in ('houses', 'track', 'city')
    for i, o in enumerate(os_): o.location = (i * 60, 0, 0)
    bake_ao(solid, 1.4 if big else .8, 40, strength=.8, floor=None if n == 'items' else -.02)
    # lay out a contact sheet
    x = 0
    for o in os_: w = o.dimensions.x; o.location = (x + w / 2, 0, 0); x += w + .6
    if n not in ('city',):
        W = x; preview(f'{OUT}/p_{n}', [(12, 12, W * 1.75 if W < 60 else W * 1.62)], target=(W / 2, 0, min(4, W * .06)), size=(2000, 620), samples=24, lens=70, floor=None)
    for o in os_: o.location = (0, 0, 0)
    export(f'{MODELS}/{n}.glb', os_)
