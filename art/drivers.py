import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
R = .245; HC = Vector((0, -.01, .235))     # head radius / centre above the neck pivot

def hf(v, k=1.0):
    """chibi skull: flat-ish face, full cheeks, small chin"""
    x, y, z = v; x *= 1.05; 
    if z < 0: x *= 1 - .16 * z * z; y *= 1 - .10 * z * z; z *= .93
    if y < 0: y *= .93 + .05 * abs(x)
    c = math.exp(-((abs(x) - .55) ** 2 + (z + .35) ** 2) / .08) if y < 0 else 0
    return Vector((x * (1 + .035 * c), y * (1 + .04 * c), z)) * k
def headball(mat='Skin', k=1.0): return ball(HC, R * k, mat, 40, 28, fn=hf)
def face(mat='Face', w=62, up=30, dn=44, k=1.008, fn=hf):
    """curved decal patch over the front of the face, planar UV - expressions are swapped by moving the UV window"""
    n = 20; vs, fs, uv = [], [], []
    for j in range(n + 1):
        for i in range(n + 1):
            u, v = i / n, j / n; a, e = rad((u * 2 - 1) * w), rad(-dn + v * (up + dn)); d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
            vs.append(HC + fn(d, k) * R); uv.append((u, v))
    for j in range(n):
        for i in range(n): q = j * (n + 1) + i; fs.append((q, q + 1, q + n + 2, q + n + 1))
    o = raw('face', vs, fs, (mat,)); l = o.data.uv_layers.new(name='UVMap')
    for p in o.data.polygons:
        for li, vi in zip(p.loop_indices, p.vertices): l.data[li].uv = uv[vi]
    return o
def tuft(p, q, r, bend=(0, 0, .04), r2=.0, flat=1): 
    p, q = Vector(p), Vector(q); m = (p + q) / 2 + Vector(bend); return tube([p, p.lerp(m, .6), m.lerp(q, .45), q], r, 'Hair', 5, 4, radii=[1, 1.0, .62, max(r2, .06)])
def H(az, el, k=1.0): a, e = rad(az), rad(el); return HC + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * R * k
def ears_human(): return [ball(HC + Vector((s * R * 1.03, .01, -.02)), (.028, .04, .05), 'Skin', 16, 12, (0, 0, s * 15)) for s in (-1, 1)]

def torso(jacket='Suit', trim='Suit2', girth=1.0, extra=()):
    g = girth
    S = [[(0, .11 * g, .0), (.10 * g, .10 * g, .0), (.155 * g, .0, .0), (.10 * g, -.105 * g, .0), (0, -.115 * g, .0)], [(0, .115 * g, .06), (.115 * g, .10 * g, .06), (.165 * g, .0, .06), (.115 * g, -.11 * g, .06), (0, -.125 * g, .06)],
         [(0, .115 * g, .16), (.12 * g, .10 * g, .16), (.17 * g, .0, .16), (.12 * g, -.105 * g, .16), (0, -.125 * g, .16)], [(0, .11, .26), (.12, .09, .26), (.178, .0, .26), (.12, -.085, .26), (0, -.1, .26)],
         [(0, .09, .335), (.10, .075, .335), (.145, .0, .335), (.09, -.065, .33), (0, -.075, .325)], [(0, .06, .375), (.045, .05, .375), (.065, .0, .375), (.045, -.05, .37), (0, -.055, .37)]]
    ps = [loft(S, (jacket, trim), lambda i, j: 1 if i == 1 and False else 0, level=2)]
    ps.append(lathe([(.072, .345), (.098, .352), (.104, .385), (.092, .405), (.07, .4)], mat=trim, seg=28, sharp=None))
    ps.append(tube([(0, -.118 * g, .02), (0, -.131 * g, .12), (0, -.112, .24), (0, -.078, .33)], .009, trim, 6, 3)); ps.append(lathe([(.158 * g, .028), (.170 * g, .034), (.172 * g, .066), (.162 * g, .074)], mat='Dark', seg=32, sharp=None))
    o = ps[-1]; o.data.transform(Matrix.Scale(.74, 4, (0, 1, 0))); ps.append(box((.055, .02, .04), (0, -.126 * g, .05), mat='Gold', bevel=.006, seg=2))
    for s in (-1, 1):
        ps.append(ball((s * .165, .0, .31), (.062, .064, .058), jacket, 18, 12))
        ps.append(tube([(s * .075, -.02, .03), (s * .1, -.2, .075), (s * .1, -.33, .055)], .062, 'Dark' if jacket != 'Fur' else 'Fur', 6, 6, radii=[1.15, 1, .85])); ps.append(tube([(s * .1, -.33, .06), (s * .1, -.42, -.03), (s * .1, -.47, -.1)], .05, 'Dark' if jacket != 'Fur' else 'Fur', 5, 5))
        ps.append(ball((s * .1, -.53, -.115), (.052, .1, .045), 'Shoe', 18, 12)); ps.append(box((.075, .06, .016), (s * .1, -.0675 * g - .045, .215), (0, 0, 0), trim, .004, 1)) if False else None
    return ps + list(extra)
def limbs(jacket='Suit', trim='Suit2', glove='Glove', fat=1.0):
    u = join([tube([(0, 0, 0), (0, .004, -.09), (0, 0, -.18)], .054 * fat, jacket, 4, 6, radii=[1.05, 1, .92])], 'upper')
    hand = [ball((0, -.002, -.215), (.047, .05, .052), glove, 20, 14), ball((.03, -.028, -.205), (.018, .026, .02), glove, 12, 8)] + [ball((-.024 + k * .016, -.042, -.238), (.0115, .019, .015), glove, 10, 8) for k in range(4)]
    f = join([tube([(0, 0, 0), (0, 0, -.09), (0, 0, -.165)], .05 * fat, jacket, 4, 6, radii=[1, .98, .9]), lathe([(.043, -.185), (.057, -.18), (.059, -.15), (.047, -.145)], mat=trim, seg=22, sharp=None)] + hand, 'fore')
    return u, f

def goggles(z=.13, tilt=-22, lens='Glass', frame='Gold', strap='Dark', k=1.09):
    c = HC + Vector((0, 0, z * .55)); ps = []
    pts = [c + Matrix.Rotation(rad(tilt), 3, 'X') @ Vector((math.sin(a) * R * 1.07 * k, -math.cos(a) * R * k, 0)) for a in [i / 28 * math.tau for i in range(28)]]
    ps.append(tube(pts, .016, strap, 2, 3, cyclic=True))
    for s in (-1, 1):
        d = Matrix.Rotation(rad(tilt), 3, 'X') @ Vector((s * math.sin(rad(20)), -math.cos(rad(20)), 0)); q = d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        for o in (lathe([(.05, -.02), (.068, -.015), (.07, .018), (.06, .03), (.05, .024)], mat=frame, seg=28), xf(ball((0, 0, 0), (.053, .053, .02), lens, 24, 12), (0, 0, .016))): o.data.transform(Matrix.Translation(c + d * R * k * 1.03) @ q); ps.append(o)
    return ps

def huo():
    hair = [ball(HC + Vector((0, .035, .04)), (R * 1.05, R * 1.0, R * 1.0), 'Hair', 32, 20)]
    for az, el, l, r, b in ((-50, 48, .17, .075, (-.03, 0, .06)), (-22, 58, .2, .08, (-.02, 0, .06)), (10, 62, .23, .085, (.0, 0, .07)), (40, 54, .19, .08, (.03, 0, .06)), (68, 35, .15, .07, (.03, 0, .04)), (-78, 30, .15, .07, (-.03, 0, .04)), (110, 40, .2, .085, (.03, .02, .04)), (-110, 40, .2, .085, (-.03, .02, .04)), (150, 45, .22, .09, (0, .04, .05)), (-150, 45, .22, .09, (0, .04, .05)), (180, 62, .24, .09, (0, .04, .06)), (180, 20, .2, .09, (0, .04, 0)), (145, 8, .17, .08, (.02, .03, -.02)), (-145, 8, .17, .08, (-.02, .03, -.02))):
        p = H(az, el, .86); q = H(az, el, 1.0) + (H(az, el, 1) - HC).normalized() * l + Vector((0, .05, .05)); hair.append(tuft(p, q, r, b))
    for az, l in ((-42, .10), (-20, .12), (4, .13), (28, .11), (50, .09)): p = H(az, 42, 1.0); hair.append(tuft(p, H(az + 6, 42, 1.13) + Vector((.02, -.01, -l * .62)), .058, (0, -.035, .02)))
    h = [headball(), face(), remesh(hair, .0085, 5, 'Hair', ratio=.42)] + ears_human() + goggles(.155, -30)
    b = torso(); b.append(tube([(.09, -.08, .365), (0, -.115, .35), (-.09, -.08, .365), (-.115, .03, .375), (0, .1, .38), (.115, .03, .375)], .04, 'Yellow', 6, 5, cyclic=True))
    b.append(loft([[(-.02 + x, .1 + y, .37 + z) for x, y, z in ((-.035, 0, .012), (.035, 0, .012), (.035, .014, -.012), (-.035, .014, -.012))], [(-.05 + x, .2 + y, .36 + z) for x, y, z in ((-.045, 0, .012), (.045, 0, .012), (.045, .01, -.012), (-.045, .01, -.012))], [(-.08 + x, .32 + y, .4 + z) for x, y, z in ((-.05, 0, .01), (.05, 0, .01), (.05, .01, -.01), (-.05, .01, -.01))], [(-.1 + x, .43 + y, .38 + z) for x, y, z in ((-.055, 0, .008), (.055, 0, .008), (.055, .01, -.008), (-.055, .01, -.008))]], ('Yellow',), mirror=False, closed=True, level=2)); return h, b, {}, dict(Hair=(.85, .10, .02), Suit=(.75, .03, .03), Suit2=(.95, .95, .97))
def tuan():
    h = [headball('Fur', 1.06), face(k=1.075)] + [ball(HC + Vector((s * .185, .02, .2)), (.085, .05, .085), 'FurDark', 24, 16, (0, s * 18, 0)) for s in (-1, 1)]
    for s in (-1, 1): h.append(ball(HC + Vector((s * .185, -.018, .2)), (.05, .03, .05), 'Pink', 18, 12, (0, s * 18, 0)))
    h += [ball(H(0, -20, .98), (.085, .06, .062), 'Fur', 24, 16), ball(H(0, -9, 1.24), (.026, .018, .018), 'FurDark', 16, 10)]
    for s in (-1, 1): p = H(s * 26, 3, 1.03); h.append(ball(p, (.058, .02, .078), 'FurDark', 24, 16, (0, s * 28, s * 26)))
    b = torso('Suit', 'Suit2', 1.18); b.append(lathe([(.09, .33), (.155, .335), (.18, .37), (.16, .41), (.10, .405)], mat='Suit', seg=32, sharp=None)); 
    b += [tube([(s * .05, -.105, .345), (s * .055, -.135, .28), (s * .055, -.14, .23)], .009, 'Suit2', 4, 3) for s in (-1, 1)]; b.append(ball((0, -.142, .16), (.055, .012, .05), 'Yellow', 20, 10)); return h, b, dict(glove='FurDark'), dict(Suit=(.06, .42, .16), Suit2=(.95, .93, .85), Shoe=(.03, .03, .035))
def kiki():
    hair = [ball(HC + Vector((0, .04, .035)), (R * 1.07, R * 1.02, R * 1.02), 'Hair', 32, 20)]
    for az, l in ((-58, .16), (-38, .12), (-18, .105), (2, .10), (22, .105), (42, .12), (60, .16)): hair.append(tuft(H(az, 46, 1.0), H(az * 1.05, 40, 1.12) + Vector((0, 0, -l * .7)), .062, (0, -.03, .015), .25))
    for s in (-1, 1): hair += [tuft(H(s * 74, 20, 1.02), H(s * 78, -30, 1.1) + Vector((0, 0, -.06)), .055, (s * .03, -.01, 0), .15), ball(HC + Vector((s * .2, .05, .2)), .105, 'Hair', 24, 16)]; hair += [tuft(HC + Vector((s * .27, .06, .2)), HC + Vector((s * .33, .09, .02)), .05, (s * .06, .0, .03), .1)]
    h = [headball(), face(), remesh(hair, .0085, 5, 'Hair', ratio=.42)]
    for s in (-1, 1): h.append(lathe([(.045, -.012), (.06, 0), (.045, .012)], HC + Vector((s * .148, .04, .15)), (0, s * 48, 0), 'Yellow', 24, sharp=None))
    band = [HC + Vector((math.sin(a) * R * 1.17, -.005, math.cos(a) * R * 1.17)) for a in [rad(q) for q in range(-92, 93, 12)]]; h.append(tube(band, .017, 'White', 4, 5))
    for s in (-1, 1):
        h += [lathe([(0, .05), (.05, .05), (.072, .035), (.078, 0), (.07, -.02), (0, -.02)], HC + Vector((s * R * 1.12, -.005, -.015)), (0, s * 90, 0), 'White', 28), lathe([(0, .056), (.04, .056), (.044, .046)], HC + Vector((s * R * 1.12, -.005, -.015)), (0, s * 90, 0), 'Glow', 24)]
        h.append(xf(loft([[(-.055, -.02, 0), (.055, -.02, 0), (.055, .02, 0), (-.055, .02, 0)], [(-.04, -.016, .05), (.04, -.016, .05), (.04, .016, .05), (-.04, .016, .05)], [(-.007, -.006, .115), (.007, -.006, .115), (.007, .006, .115), (-.007, .006, .115)]], ('White',), mirror=False, closed=True, level=2), HC + Vector((s * .115, -.005, R * 1.04)), (0, s * 24, 0)))
    b = torso(); b.append(ball((0, -.09, .345), (.05, .03, .035), 'Yellow', 16, 10)); return h, b, {}, dict(Hair=(.95, .28, .42), Suit=(.03, .5, .55), Suit2=(1, .95, .9))
def lei():
    def sq(v, k=1.0, p=3.2): n = (abs(v[0]) ** p + abs(v[1]) ** p + abs(v[2]) ** p) ** (1 / p); return Vector((v[0] / n * 1.08, v[1] / n * .92, v[2] / n * .9)) * k
    sh = ball(HC, R * .98, 'White', 48, 32, fn=lambda v: sq(v)); scr = face('Screen', 50, 34, 36, 1.0, lambda d, k: sq(d, 1.0))
    scr = solidify(scr, .018, 1); h = [sh, scr, face('Face', 46, 30, 32, 1.0, lambda d, k: sq(d, 1.082)), tube([HC + sq(Vector((math.sin(rad(a)) * math.cos(rad(e)), -math.cos(rad(a)) * math.cos(rad(e)), math.sin(rad(e)))), 1.03) * R for a, e in [(-50 + 100 * t / 8, 34) for t in range(9)] + [(50, 34 - 70 * t / 6) for t in range(1, 7)] + [(50 - 100 * t / 8, -36) for t in range(1, 9)] + [(-50, -36 + 70 * t / 6) for t in range(1, 6)]], .013, 'Blue', 3, 4, cyclic=True)]
    for s in (-1, 1): h += [lathe([(0, .055), (.045, .055), (.06, .04), (.075, .0), (.075, -.03)], HC + Vector((s * R * 1.03, 0, -.01)), (0, s * 90, 0), 'Blue', 32), lathe([(0, .062), (.028, .062), (.032, .05)], HC + Vector((s * R * 1.03, 0, -.01)), (0, s * 90, 0), 'Glow', 24)]
    h += [cyl(HC + Vector((0, .02, R * .84)), HC + Vector((0, .05, R * 1.42)), .011, 'Metal', 12), ball(HC + Vector((0, .053, R * 1.5)), .034, 'Glow', 18, 12), lathe([(.05, 0), (.045, .025), (.02, .035), (0, .036)], HC + Vector((0, .02, R * .85)), mat='Blue', seg=24), cyl((0, 0, -.03), (0, 0, .05), .06, 'Steel', 20)]
    b = torso('White', 'Blue', 1.05); b += [ball((0, -.118, .21), (.045, .02, .045), 'Glow', 20, 12), lathe([(.045, -.01), (.06, -.005), (.06, .012), (.048, .014)], (0, -.122, .21), (90, 0, 0), 'Blue', 28)]; return h, b, dict(jacket='White', trim='Blue', glove='Dark'), dict(Suit=(.9, .9, .92))
def zhuang():
    shell = ball(HC + Vector((0, .01, .012)), (R * 1.2, R * 1.22, R * 1.17), 'Paint', 56, 40); shell = solidify(shell, .03); shell = cut(shell, box((.40, .4, .165), HC + Vector((0, -.26, -.012)), bevel=.06, seg=5, mat='Dark'))
    h = [headball(k=.98), face(k=.99), shell]
    for s in (-1, 0, 1): h.append(solidify(raw('st', [tuple(HC + Vector((0, .01, .012)) + Vector((s * .062 + x, -math.cos(e) * R * 1.225 * k, math.sin(e) * R * 1.175 * k))) for e in [rad(26 + q * 6) for q in range(22)] for x, k in ((-.017, 1 - .02 * abs(s)), (.017, 1 - .02 * abs(s)))], [(i * 2, i * 2 + 1, i * 2 + 3, i * 2 + 2) for i in range(21)], ('Paint2' if s == 0 else 'White',)), .006, 0))
    vis = face('Glass', 58, 16, 14, 1.0, lambda d, k: Vector((d.x * 1.25, d.y * 1.27, d.z * 1.2))); vis = solidify(vis, .012, 1); vis.data.transform(Matrix.Translation(HC) @ Matrix.Rotation(rad(-46), 4, 'X') @ Matrix.Translation(-HC)); h.append(vis)
    for s in (-1, 1): h += [lathe([(0, .026), (.03, .026), (.042, .012), (.042, -.01)], HC + Vector((s * R * 1.2, .01, .02)), (0, s * 90, 0), 'Paint2', 28), box((.06, .02, .02), HC + Vector((s * .09, -R * 1.13, -.155)), (0, 0, s * -20), 'Dark', .006, 2)]
    b = torso('Suit', 'Suit2', 1.2); b.append(box((.11, .02, .07), (0, -.128, .23), mat='Suit2', bevel=.01)); return h, b, dict(fat=1.12), dict(Suit=(.04, .07, .22), Suit2=(1, .5, .04), Glove=(.05, .05, .06))
def luna():
    hair = [ball(HC + Vector((0, .04, .03)), (R * 1.08, R * 1.05, R * 1.04), 'Hair', 32, 20), ball(HC + Vector((0, .1, -.09)), (R * .98, R * .72, R * .82), 'Hair', 28, 18)]
    for az, l in ((-62, .22), (-44, .14), (-25, .11), (-6, .12), (14, .09), (34, .12), (54, .17)): hair.append(tuft(H(az, 48, 1.0), H(az * 1.02 - 4, 40, 1.13) + Vector((-.015, 0, -l * .72)), .062, (0, -.03, .015), .12))
    for s in (-1, 1):
        for az, e, l in ((82, 8, .24), (100, 0, .27), (124, -4, .3), (150, -8, .3)): hair.append(tuft(H(s * az, e, .98), H(s * az, -48, 1.12) + Vector((s * .03, .02, -l * .32)), .07, (s * .05, .02, 0), .1))
    hair.append(tuft(H(180, 0, .95), H(180, -50, 1.2) + Vector((0, .05, -.1)), .08, (0, .06, 0), .1))
    h = [headball(), face(), remesh(hair, .0088, 5, 'Hair', ratio=.4)]
    for s in (-1, 1):
        def ear(k, dy, m): return xf(loft([[(-.075 * k, -.028 + dy, 0), (.075 * k, -.028 + dy, 0), (.075 * k, .035, 0), (-.075 * k, .035, 0)], [(-.07 * k, -.026 + dy, .08), (.066 * k, -.026 + dy, .08), (.06 * k, .03, .08), (-.06 * k, .03, .08)], [(-.03 * k, -.014 + dy, .17 * k), (.03 * k, -.014 + dy, .17 * k), (.026 * k, .014, .17 * k), (-.026 * k, .014, .17 * k)], [(-.006, -.004 + dy, .235 * k), (.006, -.004 + dy, .235 * k), (.006, .004, .235 * k), (-.006, .004, .235 * k)]], (m,), mirror=False, closed=True, level=2), HC + Vector((s * .13, .02, R * .82)), (8, s * 20, 0))
        h += [ear(1, 0, 'Hair'), ear(.7, -.018, 'Pink')]
    h += goggles(.15, -30, 'Glow', 'White', 'Dark', 1.12); b = torso(); 
    t = [ball((0, .16 + .05 * k, .06 + .055 * k * (1 - .06 * k)), r, 'Hair', 24, 16) for k, r in enumerate((.05, .07, .088, .1, .1, .085, .06, .03))]; b.append(remesh(t, .012, 8, 'Hair', ratio=.5)); return h, b, {}, dict(Hair=(.42, .3, .85), Suit=(.95, .42, .04), Suit2=(.12, .08, .25), Skin=(1, .76, .62))

ALL = dict(huo=huo, tuan=tuan, kiki=kiki, lei=lei, zhuang=zhuang, luna=luna)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []; PREVIEW = 'p' in argv
for n in ([a for a in argv if a in ALL] or ALL):
    reset(); h, b, lk, col = ALL[n]()
    for m, c in col.items(): k = bpy.data.materials[m]; k.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*c, 1)
    fc = [o for o in h if o.data.materials[0].name == 'Face']; h = shade(join([o for o in h if o not in fc], 'head'), 60); b = shade(join(b, 'body'), 60); u, f = limbs(**lk); neck = Vector((0, 0, .37)); h.location = neck; 
    for o in (u, f): o.location = (2 if o is u else 3, 0, 1)
    for o in fc: o.hide_render = True
    bake_ao([h, b, u, f], .22, 64, strength=.8)
    for o in fc:
        o.hide_render = False; a = o.data.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT')
        for d in a.data: d.color = (1, 1, 1, 1)
        o.data.color_attributes.active_color = a
    h.location = (0, 0, 0); h = join([h] + fc, 'head'); h.location = neck
    if PREVIEW:
        tmp = []
        for s in (-1, 1):
            sh = Vector((s * .17, 0, .315)); hand = Vector((s * .135, -.29, .40)); d = hand - sh; L = d.length; a, c = .18, .2; x = (a * a - c * c + L * L) / (2 * L); hh = math.sqrt(max(0, a * a - x * x)); pole = Vector((s * .6, .1, -.8)); pole = (pole - d.normalized() * pole.dot(d.normalized())).normalized(); el = sh + d.normalized() * x + pole * hh
            for src, p, q in ((u, sh, el), (f, el, hand)): o = link(bpy.data.objects.new('t', src.data)); o.location = p; o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = (q - p).to_track_quat('-Z', 'Y'); tmp.append(o)
        preview(f'{OUT}/d_{n}', [(22, 8, 3.1), (150, 12, 3.1)], target=(0, -.05, .4), size=(560, 620), samples=40, lens=70, floor=None)
        for o in tmp: bpy.data.objects.remove(o)
    h.location = (0, 0, 0); u.location = f.location = (0, 0, 0)
    for nme, p in (('neck', neck), ('shoulder', (.17, 0, .315))): e = link(bpy.data.objects.new(nme, None)); e.location = p
    export(f'{MODELS}/driver_{n}.glb')
