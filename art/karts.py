import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

def P(y, zb, wb, w1, z1, w2, z2, wr, zr, wi, zi, zc): return [(0, y, zb), (wb, y, zb), (w1, y, z1), (w2, y, z2), (wr, y, zr), (wi, y, zi), (0, y, zc)]
def empty(name, loc): e = link(bpy.data.objects.new(name, None)); e.location = loc; e.empty_display_size = .05; return e

def wheel(name, R, W, style='road', spokes=5):
    h = W / 2; r = R * .64; g = .012
    if style == 'road':
        prof = [(r, -h * .86), (r + .012, -h * .98), (R * .82, -h * 1.02), (R * .94, -h * .95), (R * .985, -h * .8), (R, -h * .62), (R, -h * .34), (R - g, -h * .31), (R - g, -h * .2), (R, -h * .17),
                (R, h * .17), (R - g, h * .2), (R - g, h * .31), (R, h * .34), (R, h * .62), (R * .985, h * .8), (R * .94, h * .95), (R * .82, h * 1.02), (r + .012, h * .98), (r, h * .86)]
    else:
        prof = [(r, -h * .84), (r + .015, -h * .98), (R * .8, -h * 1.04), (R * .9, -h * .98), (R * .945, -h * .8), (R * .95, 0), (R * .945, h * .8), (R * .9, h * .98), (R * .8, h * 1.04), (r + .015, h * .98), (r, h * .84)]
    parts = [lathe(prof, mat='Rubber', seg=48, sharp=50)]
    # raised sidewall ring gives the tyre a readable highlight
    parts.append(lathe([(R * .76, h * 1.0), (R * .77, h * 1.045), (R * .79, h * 1.045), (R * .8, h * 1.0)], mat='Paint2' if style == 'road' else 'Rubber', seg=48))
    if style == 'road':
        for k in range(24):
            for s in (-1, 1): parts.append(box((.012, W * .13, .01), (R + .0005, 0, 0), bevel=0, mat='Dark')); xf(parts[-1], (0, 0, s * h * .5), (0, 0, k * 15 + (7.5 if s > 0 else 0)))
        for q in parts[2:]: xf(q)
    else:
        for k in range(18):
            for s, off in ((-1, 0), (1, 10), (0, 5)):
                b = box((R * .11, R * .19, W * (.36 if s else .22)), (0, 0, 0), (0, 0, 18 if s > 0 else -18 if s < 0 else 0), mat='Rubber', bevel=.01, seg=1); xf(b, (R * .965, 0, s * h * .62)); parts.append(xf(b, rot=(0, 0, k * 20 + off)))
    parts.append(lathe([(r * 1.0, h * .9), (r * 1.03, h * .97), (r * .97, h * 1.0), (r * .9, h * .88), (r * .86, h * .5), (r * .84, -h * .7), (r * 1.0, -h * .9)], mat='Chrome', seg=48))
    parts.append(lathe([(0, -h * .1), (r * .7, -h * .1), (r * .72, 0), (r * .7, h * .1), (0, h * .1)], mat='Steel', seg=32))        # brake disc
    if style == 'road':
        for k in range(spokes):
            for d in (-10, 10):
                s = loft([[(r * .16, -.018, h * .55), (r * .16, .018, h * .55), (r * .16, .016, h * .78), (r * .16, -.016, h * .78)], [(r * .55, -.014, h * .42), (r * .55, .014, h * .42), (r * .55, .012, h * .66), (r * .55, -.012, h * .66)], [(r * .92, -.02, h * .5), (r * .92, .02, h * .5), (r * .92, .017, h * .86), (r * .92, -.017, h * .86)]], ('White',), level=1, mirror=False, closed=True)
                parts.append(xf(s, rot=(0, 0, k * 360 / spokes + d)))
        parts.append(lathe([(0, h * .92), (r * .1, h * .92), (r * .17, h * .86), (r * .22, h * .72), (r * .24, h * .5), (0, h * .5)], mat='Paint2', seg=24))
    else:
        parts.append(lathe([(0, h * .55), (r * .34, h * .55), (r * .42, h * .42), (r * .8, h * .36), (r * .88, h * .5)], mat='Paint2', seg=40))
        for k in range(8): parts.append(xf(cyl((r * .62, 0, h * .3), (r * .62, 0, h * .5), .02, 'Chrome', 8), rot=(0, 0, k * 45)))
        parts.append(cyl((0, 0, h * .5), (0, 0, h * .86), r * .2, 'Chrome', 20))
    o = join(parts, name); return xf(o, rot=(0, 90, 0))      # axle on X, outer face +X

def steering():
    t = lathe([(.135 + .021 * math.cos(a / 12 * math.tau), .021 * math.sin(a / 12 * math.tau)) for a in range(13)], mat='Seat', seg=40, sharp=None)
    ps = [t, cyl((0, 0, -.03), (0, 0, .022), .042, 'Paint2', 20)]
    for a in (0, 180, 270): ps.append(xf(box((.1, .034, .014), (.085, 0, 0), mat='Metal', bevel=.005, seg=2), rot=(0, 0, a)))
    for s in (-1, 1): ps.append(ball((s * .062, .028, .012), .011, 'Red' if s < 0 else 'Yellow', 10, 8))
    return join(ps, 'steerwheel')

def seat(y, z, w=.44, mat2='Paint2'):
    ps = [loft([[(0, y + .02, z), (w * .42, y + .02, z), (w * .56, y + .0, z + .07), (w * .5, y + .05, z + .1), (0, y + .06, z + .07)],
                [(0, y + .15, z + .0), (w * .44, y + .15, z + .02), (w * .6, y + .06, z + .22), (w * .5, y + .11, z + .24), (0, y + .14, z + .2)],
                [(0, y + .23, z + .2), (w * .44, y + .23, z + .22), (w * .6, y + .1, z + .4), (w * .48, y + .13, z + .4), (0, y + .17, z + .38)],
                [(0, y + .28, z + .48), (w * .36, y + .28, z + .48), (w * .48, y + .19, z + .54), (w * .4, y + .19, z + .55), (0, y + .2, z + .55)],
                [(0, y + .3, z + .62), (w * .24, y + .3, z + .62), (w * .3, y + .25, z + .63), (w * .26, y + .23, z + .63), (0, y + .23, z + .63)]], ('Seat',), level=2)]
    for s in (-1, 1): ps.append(box((.035, .02, .3), (s * w * .2, y + .165, z + .38), (-14, 0, 0), mat2, .008, 2))
    return ps

def fender(cx, cy, cz, R, w, a0, a1, mat='Paint', t=.05, crown=.06, n=9):
    secs = []
    for i in range(n):
        u = i / (n - 1); a = rad(a0 + (a1 - a0) * u); e = math.sin(u * math.pi) ** .35 if 0 < u < 1 else .55; ww = w * (.8 + .2 * e)
        ring = [(-ww / 2, R), (-ww / 2 - .01, R + t * .7 * e + .01), (-ww * .3, R + (t + crown * .8) * e + .01), (0, R + (t + crown) * e + .012), (ww * .3, R + (t + crown * .8) * e + .01), (ww / 2 + .01, R + t * .7 * e + .01), (ww / 2, R), (0, R + .005)]
        secs.append([(cx + x, cy - math.cos(a) * r, cz + math.sin(a) * r) for x, r in ring])
    return loft(secs, (mat,), mirror=False, closed=True, level=2)

def exhaust(pts, r, mat='Chrome'):
    o = tube(pts, r, mat, 8, 6); d = (Vector(pts[-1]) - Vector(pts[-2])).normalized(); q = Vector(pts[-1])
    tip = lathe([(r * .9, -.09), (r * 1.18, -.07), (r * 1.35, .03), (r * 1.3, .045), (r * 1.12, .04), (r * .95, -.03), (0, -.035)], mats=['Chrome'] * 5 + ['Dark'], seg=28)
    tip.data.transform(Matrix.Translation(q) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()); return [o, tip]

def spring(a, b, r=.045, turns=6):
    a, b = Vector(a), Vector(b); d = b - a; q = d.to_track_quat('Z', 'Y'); pts = [a + q @ Vector((math.cos(t * math.tau * turns / 48) * r, math.sin(t * math.tau * turns / 48) * r, d.length * t / 48)) for t in range(49)]
    return [tube(pts, .011, 'Paint2', 2, 2), cyl(a, b, r * .45, 'Chrome', 12), cyl(a, a + d * .12, r * 1.2, 'Dark', 14), cyl(b - d * .12, b, r * 1.2, 'Dark', 14)]

def arms(x0, x1, y, z0, z1, mat='Steel', r=.016):
    ps = []
    for dz, s in ((0, 1), (.09, .9)):
        for dy in (-.13, .13): ps.append(tube([(x0, y + dy, z0 + dz), (x1, y, z1 + dz * .8 - .03)], r, mat, 1, 3, smooth=False))
    ps.append(cyl((x1 - .03, y, z1), (x1 + .06, y, z1), .06, 'Dark', 16)); return ps

def lamp(loc, r, rot, lens='Head', rim='Chrome', depth=.05):
    return [lathe([(r * .86, 0), (r * 1.08, .0), (r * 1.14, .02), (r * 1.05, .035), (r * .94, .03)], loc, rot, rim, 32), xf(ball((0, 0, 0), (r * .96, r * .96, depth), lens, 28, 14), loc, rot)]

def finish(name, parts, meta, FR, RR, xw, yw):
    ch = join(parts, 'chassis'); shade(ch, 38)
    fw = wheel('wheelF', *FR); rw = wheel('wheelR', *RR); sw = steering()
    for n, x, y, z in (('wFL', xw[0], yw[0], FR[0]), ('wFR', -xw[0], yw[0], FR[0]), ('wRL', xw[1], yw[1], RR[0]), ('wRR', -xw[1], yw[1], RR[0])): empty(n, (x, y, z))
    for n, p in meta.items(): empty(n, p)
    # proxy wheels so the body gets contact shadows from them
    px = []
    for x, y, r in ((xw[0], yw[0], FR), (-xw[0], yw[0], FR), (xw[1], yw[1], RR), (-xw[1], yw[1], RR)): px.append(cyl((x - r[1] / 2, y, r[0]), (x + r[1] / 2, y, r[0]), r[0], 'Rubber', 24))
    for o in (fw, rw, sw): o.hide_render = True
    bake_ao([ch], .45, 64, floor=0.0)
    for o in px: bpy.data.objects.remove(o)
    ch.hide_render = True
    for o, s in ((fw, 3), (rw, 6), (sw, 9)): o.location.x = s; o.hide_render = False
    bake_ao([fw, rw, sw], .12, 48, strength=.75)
    for o in (fw, rw, sw): o.location = (0, 0, 0)
    ch.hide_render = False
    export(f'{MODELS}/kart_{name}.glb')
    if PREVIEW:
        for o in (fw, rw, sw): o.hide_render = True
        tmp = []
        for x, y, z, w in ((xw[0], yw[0], FR[0], fw), (-xw[0], yw[0], FR[0], fw), (xw[1], yw[1], RR[0], rw), (-xw[1], yw[1], RR[0], rw)):
            o = link(bpy.data.objects.new('t', w.data)); o.location = (x, y, z); o.rotation_euler.z = 0 if x > 0 else math.pi; tmp.append(o)
        o = link(bpy.data.objects.new('t', sw.data)); o.location = meta['steer']; o.rotation_euler = (rad(62), 0, 0); tmp.append(o)
        for v in ch.data.color_attributes: pass
        preview(f'{OUT}/{name}', [(38, 18, 5.0), (142, 24, 5.0)], target=(0, 0, .42), size=(900, 620), samples=48)

# ======================================================================== comet: classic open-wheeler
def comet():
    S = [P(-1.33, .19, .08, .13, .21, .14, .245, .115, .285, .06, .3, .305), P(-1.24, .14, .17, .25, .19, .265, .26, .215, .34, .10, .372, .378), P(-1.0, .115, .23, .325, .18, .335, .295, .265, .41, .125, .455, .462),
         P(-.68, .10, .29, .375, .18, .385, .335, .305, .475, .15, .53, .54), P(-.45, .10, .34, .43, .18, .44, .36, .36, .53, .2, .605, .62), P(-.35, .10, .36, .45, .18, .462, .37, .40, .55, .29, .60, .47),
         P(-.2, .10, .37, .465, .18, .48, .37, .43, .545, .34, .545, .24), P(.12, .10, .37, .465, .18, .48, .37, .435, .55, .35, .55, .22), P(.4, .10, .37, .455, .18, .47, .38, .425, .6, .33, .62, .3),
         P(.5, .10, .36, .44, .18, .455, .38, .39, .64, .22, .71, .72), P(.72, .11, .33, .40, .18, .415, .36, .34, .60, .17, .70, .715), P(.98, .13, .27, .33, .2, .34, .34, .275, .5, .14, .575, .585), P(1.1, .18, .2, .25, .23, .26, .33, .21, .44, .11, .49, .5)]
    def pk(i, j):
        if i in (5, 6, 7, 8) and j >= 4: return 2
        if i < 0: return 0
        return 1 if j == 5 else (3 if j <= 0 else 0)
    ps = [loft(S, ('Paint', 'Paint2', 'Seat', 'Carbon'), pk, level=3)]
    # floor + skirts
    ps.append(plate([(-.3, -1.18), (.3, -1.18), (.45, -.62), (.72, -.42), (.76, .3), (.6, .46), (.5, 1.12), (-.5, 1.12), (-.6, .46), (-.76, .3), (-.72, -.42), (-.45, -.62)], .035, (0, 0, .105), mat='Carbon'))
    # side pods with a real intake duct
    def ring(y, x0, x1, z0, z1, k=.3): dx, dz = (x1 - x0) * k, (z1 - z0) * k; return [(x0, y, z0 + dz * .4), (x0 + dx, y, z0), (x1 - dx, y, z0), (x1, y, z0 + dz), (x1, y, z1 - dz), (x1 - dx, y, z1), (x0 + dx, y, z1 + .01), (x0, y, z1 - dz * .2)]
    pod = loft([ring(-.12, .5, .66, .19, .33), ring(-.33, .485, .69, .165, .36), ring(-.385, .465, .705, .15, .375), ring(-.36, .43, .745, .125, .405), ring(-.2, .42, .775, .12, .425), ring(.12, .42, .77, .12, .40), ring(.36, .4, .66, .13, .35), ring(.52, .38, .5, .16, .28)],
               ('Paint', 'Dark', 'Paint2'), lambda i, j: 1 if i in (0, -1) else (2 if j == 5 and i > 2 else 0), mirror=False, closed=True, level=2)
    ps.append(mirrored(pod))
    ps.append(mirrored(box((.012, .34, .05), (.776, .03, .27), mat='White', bevel=.005, seg=2)))
    # front wing
    def foil(span, chord, y, z, t=.03, pitch=0, mat='Paint2', sweep=.06, drop=0): return loft([[(x, y + sweep * abs(x) / span * 2 + py * chord, z + drop * (abs(x) / span * 2) ** 2 + pz * t - math.sin(rad(pitch)) * -py * chord) for py, pz in ((-.5, 0), (-.42, .8), (-.1, 1), (.3, .55), (.5, .1), (.3, -.2), (-.1, -.35), (-.42, -.5))] for x in [span * k / 8 - span / 2 for k in range(9)]], (mat,), mirror=False, closed=True, level=1)
    ps += [foil(1.3, .27, -1.23, .125, .035, 4, 'Paint2', .10), foil(1.16, .13, -1.12, .19, .022, 16, 'Paint', .10)]
    ps.append(mirrored(plate([(-1.36, .09), (-1.3, .22), (-1.12, .29), (-1.0, .27), (-.97, .09)], .022, (.655, 0, 0), (90, 0, 90), 'Paint')))
    ps.append(mirrored(box((.02, .16, .13), (.14, -1.19, .19), (0, 14, 0), 'Carbon', .006, 2)))
    # nose roundel, headlights, windscreen, mirrors
    ps.append(lathe([(0, .012), (.098, .012), (.108, .004), (.108, -.02)], (0, -.985, .468), (13, 0, 0), 'White', 36))
    for s in (-1, 1):
        ps += lamp((s * .245, -1.13, .335), .058, (62, 0, s * 24), 'Head', 'Chrome', .035)
        ps += [tube([(s * .4, -.42, .56), (s * .52, -.44, .66)], .012, 'Carbon', 2, 3), box((.13, .05, .075), (s * .57, -.44, .69), (0, 0, s * -10), 'Paint', .02, 3), box((.105, .012, .055), (s * .574, -.413, .69), (0, 0, s * -10), 'Chrome', .003, 1)]
    ws = loft([[(math.sin(a) * .33 * k, -.44 - math.cos(a) * .10 * k + (1 - k) * .3, .585 + h - .035 * a * a) for a in [q / 8 * 2.4 - 1.2 for q in range(9)]] for h, k in ((0, 1), (.05, .97), (.1, .92), (.14, .86))], ('Glass',), mirror=False, caps=(False, False), level=1)
    ps.append(solidify(ws, .012))
    # engine, intake, exhausts
    ps += [box((.5, .3, .2), (0, .98, .42), mat='Steel', bevel=.03), box((.34, .2, .1), (0, 1.03, .56), mat='Dark', bevel=.02)]
    for k in range(5): ps.append(box((.56 - k * .02, .24, .016), (0, 1.0, .35 + k * .034), mat='Metal', bevel=.005, seg=1))
    ps.append(loft([[(math.cos(a) * w, y, z + math.sin(a) * h) for a in [q / 10 * math.tau for q in range(10)]] for y, w, h, z in ((.6, .085, .055, .79), (.5, .10, .07, .8), (.47, .125, .09, .8), (.52, .14, .1, .795), (.72, .115, .085, .76), (.98, .05, .05, .67))], ('Paint2', 'Dark'), lambda i, j: 1 if i in (0, -1) else 0, mirror=False, closed=True, level=2))
    for s in (-1, 1): ps += exhaust([(s * .2, .9, .34), (s * .27, 1.08, .3), (s * .25, 1.24, .36), (s * .24, 1.36, .40)], .052)
    # rear wing
    ps += [foil(1.36, .34, 1.2, 1.02, .05, 12, 'Paint', -.05), foil(1.3, .16, 1.36, 1.12, .03, 26, 'Paint2', -.05)]
    ps.append(mirrored(plate([(1.0, .88), (1.02, 1.12), (1.12, 1.2), (1.42, 1.24), (1.45, 1.12), (1.38, .86)], .028, (.685, 0, 0), (90, 0, 90), 'Paint2', .01)))
    ps.append(mirrored(plate([(.82, .6), (.98, .6), (1.28, 1.02), (1.12, 1.02)], .026, (.19, 0, 0), (90, 0, 90), 'Carbon')))
    # bumpers, suspension, lights
    ps.append(tube([(-.74, .98, .26), (-.66, 1.22, .22), (-.3, 1.3, .2), (.3, 1.3, .2), (.66, 1.22, .22), (.74, .98, .26)], .032, 'Dark', 8, 5))
    for s in (-1, 1): ps += arms(s * .3, s * .53, -.86, .2, .29) + [box((.15, .03, .055), (s * .17, 1.13, .47), mat='Tail', bevel=.012)] + spring((s * .3, -.8, .42), (s * .5, -.86, .27))
    ps.append(cyl((-.6, .72, .35), (.6, .72, .35), .032, 'Steel', 14)); ps += seat(.1, .22)
    ps.append(tube([(0, -.44, .5), (0, -.2, .68)], .018, 'Steel', 1, 4))
    finish('comet', ps, dict(steer=(0, -.19, .69), seat=(0, .12, .26), ex0=(.24, 1.38, .41), ex1=(-.24, 1.38, .41)), (.29, .25), (.35, .35), (.655, .69), (-.86, .72))

# ======================================================================== bubble: smiling wind-up bug
def bubble():
    S = [P(-1.16, .26, .16, .27, .28, .30, .34, .25, .42, .13, .455, .46), P(-1.1, .17, .3, .44, .24, .48, .36, .41, .53, .2, .59, .6), P(-.92, .13, .38, .53, .22, .575, .4, .49, .62, .24, .71, .72), P(-.62, .12, .42, .575, .22, .62, .42, .53, .66, .27, .755, .765),
         P(-.45, .12, .43, .585, .22, .63, .42, .54, .67, .33, .74, .75), P(-.33, .12, .43, .585, .22, .63, .42, .545, .665, .40, .705, .45), P(-.05, .12, .43, .585, .22, .63, .42, .55, .66, .43, .68, .26), P(.28, .12, .43, .585, .22, .63, .43, .55, .68, .42, .71, .28),
         P(.46, .12, .43, .575, .22, .625, .44, .53, .72, .33, .8, .7), P(.6, .12, .42, .56, .22, .61, .44, .5, .74, .26, .83, .845), P(.86, .14, .37, .5, .24, .54, .42, .44, .66, .22, .755, .77), P(1.06, .2, .26, .37, .28, .4, .4, .32, .55, .16, .61, .62), P(1.13, .28, .14, .2, .32, .22, .4, .18, .47, .09, .5, .505)]
    def pk(i, j):
        if i in (5, 6, 7) and j >= 4: return 2
        if j <= 1 and 0 < i < 11: return 1
        return 0
    ps = [loft(S, ('Paint', 'Paint2', 'Seat'), pk, level=3)]
    for x, y, R, w in ((.58, -.74, .3, .34), (.6, .7, .34, .38)):
        for s in (-1, 1): ps.append(fender(s * x, y, R - .02, R + .05, w, -12, 192, 'Paint2', .045, .05, 11))
    # face: big eyes, brows, smile
    for s in (-1, 1):
        ps += lamp((s * .3, -1.045, .575), .165, (66, 0, s * 13), 'White', 'Chrome', .075)
        ps.append(xf(ball((0, 0, 0), (.085, .095, .03), 'Dark', 24, 12), (s * .283, -1.118, .60), (66, 0, s * 13))); ps.append(ball((s * .255, -1.145, .645), .028, 'Head', 12, 8))
        ps.append(tube([(s * .4, -.955, .74), (s * .3, -1.0, .785), (s * .18, -1.01, .755)], .022, 'Dark', 6, 4, radii=[.5, 1, .6]))
        ps.append(ball((s * .43, -1.045, .38), (.055, .03, .035), 'Pink', 16, 10)); ps += lamp((s * .35, 1.045, .5), .075, (-72, 0, s * -20), 'Tail', 'Chrome', .035)
    ps.append(tube([(-.2, -1.145, .385), (-.12, -1.172, .335), (0, -1.18, .318), (.12, -1.172, .335), (.2, -1.145, .385)], .02, 'Dark', 8, 5))
    ps.append(tube([(-.5, -1.1, .2), (-.38, -1.24, .185), (0, -1.29, .18), (.38, -1.24, .185), (.5, -1.1, .2)], .052, 'White', 8, 6)); ps.append(tube([(-.52, 1.04, .22), (-.36, 1.18, .2), (0, 1.21, .2), (.36, 1.18, .2), (.52, 1.04, .22)], .05, 'White', 8, 6))
    # windscreen
    ws = loft([[(math.sin(a) * .42 * k, -.47 - math.cos(a) * .10 * k + (1 - k) * .5, .72 + h - .03 * a * a) for a in [q / 8 * 2.5 - 1.25 for q in range(9)]] for h, k in ((0, 1), (.08, .97), (.15, .92), (.2, .85))], ('Glass',), mirror=False, caps=(False, False), level=1); ps.append(solidify(ws, .014))
    ps.append(tube([(math.sin(a) * .42 * .85, -.47 - math.cos(a) * .10 * .85 + .15 * .5, .92 - .03 * a * a) for a in [q / 8 * 2.5 - 1.25 for q in range(9)]], .014, 'Chrome', 4, 4))
    # duck-tail, exhausts, side steps
    ps.append(loft([[(x, .93 + .06 * (abs(x) / .4) ** 2 + dy, .77 - .1 * (abs(x) / .4) ** 2 + dz) for dy, dz in ((-.1, -.02), (.02, .03), (.14, .1), (.16, .085), (.06, .0), (-.06, -.05))] for x in [k * .1 - .4 for k in range(9)]], ('Paint2',), mirror=False, closed=True, level=2))
    for s in (-1, 1): ps += exhaust([(s * .2, .95, .24), (s * .2, 1.12, .23), (s * .2, 1.25, .25)], .055); ps.append(box((.12, .62, .05), (s * .62, -.02, .17), mat='White', bevel=.022))
    ps += seat(.1, .28, .46); ps.append(tube([(0, -.42, .55), (0, -.2, .77)], .02, 'Steel', 1, 4))
    ps.append(lathe([(0, .01), (.13, .01), (.14, 0), (.14, -.03)], (0, -.8, .775), (4, 0, 0), 'White', 36))
    # wind-up key is its own node: it spins with speed
    k = join([cyl((0, 0, 0), (0, .2, 0), .03, 'Gold', 16)] + [xf(solidify(lathe([(.055, -.0), (.12, -.0)], mat='Gold', seg=28, sharp=None), .04, 0), (s * .115, .25, 0), (90, 0, 0)) for s in (-1, 1)] + [ball((0, .22, 0), .04, 'Gold', 14, 10)], 'spinkey'); k.location = (0, 1.05, .63); k.rotation_euler = (rad(20), 0, 0)
    bake_ao([k], .15, 32)
    finish('bubble', ps, dict(steer=(0, -.19, .8), seat=(0, .12, .33), ex0=(.2, 1.27, .25), ex1=(-.2, 1.27, .25)), (.3, .26), (.34, .3), (.6, .62), (-.74, .7))

# ======================================================================== arrow: needle-nosed prototype
def arrow():
    S = [P(-1.52, .16, .03, .05, .17, .055, .185, .045, .2, .02, .207, .21), P(-1.36, .125, .08, .13, .15, .135, .19, .095, .235, .035, .255, .26), P(-1.05, .1, .15, .22, .145, .225, .22, .15, .305, .05, .34, .35), P(-.7, .09, .22, .32, .15, .33, .25, .22, .37, .07, .425, .44),
         P(-.44, .09, .29, .41, .15, .425, .28, .32, .43, .13, .515, .535), P(-.34, .09, .31, .44, .15, .455, .29, .365, .45, .26, .5, .4), P(-.18, .09, .33, .46, .15, .475, .3, .40, .455, .32, .46, .2), P(.14, .09, .34, .475, .15, .49, .31, .415, .47, .33, .48, .18), P(.4, .09, .35, .48, .15, .495, .33, .41, .53, .3, .57, .28),
         P(.5, .09, .35, .47, .15, .485, .34, .38, .58, .17, .68, .7), P(.8, .1, .32, .42, .16, .435, .33, .31, .53, .12, .665, .69), P(1.1, .13, .25, .32, .19, .33, .31, .23, .43, .08, .55, .575), P(1.26, .19, .17, .22, .23, .225, .29, .16, .36, .05, .42, .44)]
    def pk(i, j):
        if i in (5, 6, 7, 8) and j >= 4: return 2
        if j <= 0: return 3
        return 1 if j == 2 and i >= 2 else 0
    cr = lambda a, b: .75 if a[1] == b[1] and a[1] in (2, 4) else 0
    ps = [loft(S, ('Paint', 'Paint2', 'Seat', 'Carbon'), pk, level=3, crease=cr)]
    ps.append(plate([(-.12, -1.42), (.12, -1.42), (.34, -.72), (.78, -.3), (.8, .34), (.62, .46), (.52, 1.2), (-.52, 1.2), (-.62, .46), (-.8, .34), (-.78, -.3), (-.34, -.72)], .03, (0, 0, .085), mat='Carbon', bevel=.01))
    def ring(y, x0, x1, z0, z1): return [(x0, y, z0), (x1 - .05, y, z0), (x1, y, z0 + (z1 - z0) * .3), (x1 - .03, y, z0 + (z1 - z0) * .75), (x0 + .08, y, z1), (x0, y, z1)]
    pod = loft([ring(-.05, .5, .66, .17, .3), ring(-.3, .47, .72, .14, .36), ring(-.36, .45, .745, .125, .375), ring(-.33, .4, .785, .11, .4), ring(.0, .4, .79, .105, .41), ring(.34, .38, .64, .11, .38), ring(.6, .34, .46, .14, .3)], ('Paint', 'Dark', 'Paint2'), lambda i, j: 1 if i in (0, -1) else (2 if j == 2 and i > 2 else 0), mirror=False, closed=True, level=2, crease=lambda a, b: .6 if a[1] == b[1] and a[1] in (2, 4) else 0)
    ps.append(mirrored(pod)); ps.append(mirrored(box((.01, .4, .022), (.775, .0, .205), mat='Glow', bevel=.003, seg=1)))
    def foil(span, chord, y, z, t, pitch, mat, sweep=.06, drop=0): return loft([[(x, y + sweep * abs(x) / span * 2 + py * chord, z + drop * (abs(x) / span * 2) ** 2 + pz * t + math.sin(rad(pitch)) * py * chord) for py, pz in ((-.5, 0), (-.42, .8), (-.1, 1), (.3, .55), (.5, .1), (.3, -.2), (-.1, -.35), (-.42, -.5))] for x in [span * k / 10 - span / 2 for k in range(11)]], (mat,), mirror=False, closed=True, level=1)
    ps += [foil(1.42, .3, -1.36, .1, .03, 4, 'Paint', .34), foil(1.3, .14, -1.2, .16, .02, 18, 'Paint2', .3), foil(1.1, .1, -1.1, .215, .016, 24, 'Carbon', .26)]
    ps.append(mirrored(plate([(-1.22, .06), (-1.18, .2), (-.98, .27), (-.84, .25), (-.82, .06)], .02, (.71, 0, 0), (90, 0, 90), 'Paint2')))
    # swept canards + shark fin + huge wing
    ps.append(mirrored(plate([(.2, -.62), (.48, -.38), (.5, -.3), (.24, -.42)], .02, (0, 0, .36), (0, -12, 0), 'Paint2', .006)))
    ps.append(plate([(.48, .66), (.62, .9), (.8, 1.0), (1.3, 1.02), (1.24, .5), (.9, .62)], .03, (0, 0, 0), (90, 0, 90), 'Paint', .012))
    ps.append(plate([(.66, .88), (.82, .96), (1.24, .975), (1.22, .86)], .036, (0, 0, 0), (90, 0, 90), 'Paint2', .008))
    ps += [foil(1.56, .36, 1.32, 1.06, .05, 12, 'Paint2', .1), foil(1.5, .17, 1.5, 1.17, .03, 28, 'Paint', .1)]
    ps.append(mirrored(plate([(1.08, .82), (1.16, 1.16), (1.3, 1.26), (1.66, 1.32), (1.66, 1.12), (1.52, .8)], .024, (.785, 0, 0), (90, 0, 90), 'Paint', .01))); ps.append(mirrored(box((.012, .3, .02), (.8, 1.42, 1.14), (12, 0, 0), 'Glow', .003, 1)))
    ps.append(mirrored(plate([(.96, .4), (1.1, .4), (1.4, 1.06), (1.26, 1.06)], .022, (.3, 0, 0), (90, 0, 90), 'Carbon')))
    # turbine
    ps.append(lathe([(.1, -.3), (.19, -.26), (.2, .0), (.17, .1), (.155, .11), (.14, .04), (.13, -.08), (.0, -.09)], (0, 1.24, .32), (-90, 0, 0), mats=['Steel', 'Steel', 'Chrome', 'Chrome', 'Dark', 'Dark', 'Glow'], seg=36))
    for k in range(12): ps.append(xf(xf(box((.008, .1, .05), (0, .08, -.02), (0, 0, 0), 'Steel', 0), rot=(0, 0, k * 30)), (0, 1.27, .32), (-90, 0, 0)))
    for s in (-1, 1):
        ps.append(plate([(0, 0), (.16, .03), (.2, .055), (.03, .04)], .02, (s * .16 - (.2 if s < 0 else 0), -.99, .315), (68, 0, s * -28), 'Head', .004, 1)) if s > 0 else ps.append(plate([(.2, 0), (.04, .03), (0, .055), (.17, .04)], .02, (-.36, -.99, .315), (68, 0, 28), 'Head', .004, 1))
        ps += [box((.2, .03, .028), (s * .2, 1.225, .43), (0, s * 14, 0), 'Tail', .008)] + arms(s * .24, s * .54, -.88, .15, .27, 'Carbon')
        ps += [tube([(s * .36, -.36, .45), (s * .5, -.42, .56)], .01, 'Carbon', 2, 3), box((.14, .05, .05), (s * .56, -.42, .585), (0, 0, s * -12), 'Paint2', .014, 2)]
    ws = loft([[(math.sin(a) * .27 * k, -.46 - math.cos(a) * .2 * k + (1 - k) * .5, .51 + h - .03 * a * a) for a in [q / 8 * 2.6 - 1.3 for q in range(9)]] for h, k in ((0, 1), (.05, .97), (.1, .9), (.13, .82))], ('Glass',), mirror=False, caps=(False, False), level=1); ps.append(solidify(ws, .012))
    for k in range(5): ps.append(plate([(1.16, .04), (1.2, .19), (1.36, .16), (1.4, .04)], .014, ((k - 2) * .17, 0, 0), (90, 0, 90), 'Carbon', .003, 1))
    ps.append(cyl((-.62, .76, .36), (.62, .76, .36), .03, 'Steel', 14)); ps += seat(.1, .18); ps.append(tube([(0, -.44, .44), (0, -.2, .6)], .018, 'Steel', 1, 4))
    finish('arrow', ps, dict(steer=(0, -.19, .62), seat=(0, .12, .2), ex0=(0, 1.36, .32)), (.27, .25, 'road', 7), (.36, .4, 'road', 7), (.66, .71), (-.88, .76))

# ======================================================================== brick: off-road bruiser
def brick():
    S = [P(-1.14, .3, .3, .37, .31, .385, .38, .36, .5, .2, .515, .52), P(-1.1, .24, .36, .45, .27, .47, .4, .435, .6, .24, .635, .64), P(-.86, .22, .4, .49, .27, .515, .42, .475, .655, .27, .7, .705), P(-.52, .22, .42, .51, .27, .535, .44, .49, .69, .3, .74, .745),
         P(-.42, .22, .42, .515, .27, .54, .44, .495, .7, .34, .745, .75), P(-.32, .22, .42, .515, .27, .54, .44, .5, .685, .42, .69, .4), P(-.02, .22, .42, .515, .27, .54, .44, .5, .64, .43, .64, .3), P(.32, .22, .42, .515, .27, .54, .44, .5, .68, .42, .69, .32), P(.44, .22, .42, .51, .27, .535, .46, .49, .74, .33, .765, .74),
         P(.52, .22, .42, .505, .27, .53, .46, .48, .755, .28, .775, .78), P(.96, .24, .4, .48, .29, .505, .46, .455, .73, .26, .75, .755), P(1.08, .3, .34, .42, .34, .435, .46, .4, .64, .23, .66, .665)]
    def pk(i, j):
        if i in (5, 6, 7) and j >= 4: return 2
        if j <= 1: return 3
        return 1 if j == 5 and i in (1, 2, 3) else 0
    ps = [loft(S, ('Paint', 'Paint2', 'Seat', 'Dark'), pk, level=3, crease=lambda a, b: .7 if a[1] == b[1] and a[1] in (2, 4) else (.6 if a[0] == b[0] and a[0] in (1, 10) else 0))]
    for x, y, R, w in ((.7, -.76, .36, .36), (.72, .72, .4, .42)):
        for s in (-1, 1): ps.append(fender(s * x, y, R - .02, R + .1, w, 12, 168, 'Dark', .03, .02, 9)); ps.append(fender(s * x, y, R - .02, R + .135, w * .8, 25, 155, 'Paint', .03, .02, 9))
    # bull bar + winch + skid plate
    ps.append(tube([(-.42, -1.12, .22), (-.41, -1.3, .32), (-.38, -1.32, .58), (-.28, -1.3, .7), (0, -1.3, .73), (.28, -1.3, .7), (.38, -1.32, .58), (.41, -1.3, .32), (.42, -1.12, .22)], .036, 'Chrome', 8, 6))
    ps += [tube([(-.4, -1.32, .45), (.4, -1.32, .45)], .028, 'Chrome', 2, 5), box((.5, .16, .14), (0, -1.22, .3), mat='Dark', bevel=.03), cyl((-.17, -1.31, .3), (.17, -1.31, .3), .05, 'Steel', 20), box((1.0, .1, .1), (0, -1.15, .2), mat='Steel', bevel=.03)]
    for k in range(5): ps.append(box((.045, .03, .15), ((k - 2) * .085, -1.128, .47), (-4, 0, 0), 'Dark', .012, 2))
    # roll cage
    c = .036
    ps += [tube([(s * .46, .52, .7), (s * .45, .5, 1.2), (s * .36, .44, 1.52), (s * .1, .42, 1.58)], c, 'Chrome', 8, 6) for s in (-1, 1)] + [tube([(-.12, .42, 1.58), (.12, .42, 1.58)], c, 'Chrome', 1, 6)]
    ps += [tube([(s * .4, .48, 1.42), (s * .43, .8, 1.1), (s * .44, 1.0, .72)], c * .85, 'Chrome', 6, 6) for s in (-1, 1)]
    ps += [tube([(-.4, .47, 1.12), (.4, .47, 1.12)], c * .7, 'Chrome', 1, 5)]
    ps.append(box((.74, .1, .11), (0, .38, 1.64), mat='Dark', bevel=.03))
    for k in range(4): ps += lamp(((k - 1.5) * .175, .325, 1.64), .065, (90, 0, 0), 'Head', 'Chrome', .025)
    # square headlights in round pods, stacks, toolbox, spare details
    for s in (-1, 1):
        ps += lamp((s * .325, -1.105, .5), .1, (84, 0, s * 6), 'Head', 'Chrome', .045)
        ps += [tube([(s * .4, .9, .5), (s * .53, 1.0, .6), (s * .53, 1.02, .9), (s * .53, 1.06, 1.14)], .055, 'Chrome', 8, 6), lathe([(.056, -.12), (.07, -.1), (.075, .02), (.062, .025), (.05, -.02), (0, -.03)], (s * .53, 1.07, 1.17), (-10, 0, 0), mats=['Chrome'] * 3 + ['Dark'] * 2, seg=24)]
        ps += [box((.13, .5, .07), (s * .6, -.02, .24), mat='Steel', bevel=.02), box((.16, .035, .09), (s * .3, 1.085, .53), mat='Tail', bevel=.015), box((.3, .02, .2), (s * .72, 1.2, .3), (8, 0, 0), 'Dark', .008, 1)]
        ps += spring((s * .46, -.7, .72), (s * .58, -.76, .4), .055, 6) + spring((s * .46, .66, .78), (s * .56, .72, .44), .06, 6) + arms(s * .38, s * .56, -.76, .26, .36)
    ps += [box((.6, .32, .2), (0, .82, .84), mat='Paint2', bevel=.035), box((.62, .05, .22), (0, .74, .84), mat='Dark', bevel=.01), box((.62, .05, .22), (0, .9, .84), mat='Dark', bevel=.01), box((.12, .03, .04), (0, .65, .86), mat='Chrome', bevel=.01)]
    ps.append(box((.5, .1, .14), (0, 1.14, .34), mat='Dark', bevel=.03)); ps.append(cyl((-.62, .72, .4), (.62, .72, .4), .045, 'Steel', 14)); ps += seat(.1, .32, .5)
    ps.append(tube([(0, -.42, .6), (0, -.2, .84)], .022, 'Steel', 1, 4)); ps.append(plate([(-.44, .0), (.44, .0), (.38, .2), (-.38, .2)], .016, (0, -.45, .745), (70, 0, 0), 'Glass', .005, 1)); ps.append(tube([(-.44, -.45, .75), (-.38, -.385, .945), (.38, -.385, .945), (.44, -.45, .75)], .016, 'Dark', 3, 4, smooth=False))
    finish('brick', ps, dict(steer=(0, -.19, .84), seat=(0, .12, .37), ex0=(.53, 1.09, 1.2), ex1=(-.53, 1.09, 1.2)), (.36, .32, 'mud'), (.4, .38, 'mud'), (.7, .73), (-.76, .72))

ALL = dict(comet=comet, bubble=bubble, arrow=arrow, brick=brick)
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []; PREVIEW = 'p' in argv; os.makedirs(OUT, exist_ok=True)
for n in ([a for a in argv if a in ALL] or ALL): reset(); ALL[n]()
