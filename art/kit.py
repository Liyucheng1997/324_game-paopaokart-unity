"""Hard-surface / toy modelling helpers on top of bpy. Blender space: -Y is forward, Z up, metres."""
import bpy, bmesh, math, sys, os
from mathutils import Vector, Matrix, Euler, Quaternion

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, 'out')
MODELS = os.path.join(OUT, 'glb')   # tools/pack.mjs compresses these into web/public/models
rad = math.radians

# name: (rgb, metallic, roughness, emission) - the game swaps in its own materials by name
MATS = {
    'Paint': ((.05, .22, .85), 0, .28, 0), 'Paint2': ((1, .62, .04), 0, .3, 0), 'White': ((.9, .9, .92), 0, .35, 0),
    'Dark': ((.025, .027, .035), 0, .55, 0), 'Rubber': ((.018, .018, .02), 0, .82, 0), 'Carbon': ((.03, .032, .038), .3, .38, 0),
    'Metal': ((.55, .56, .6), 1, .36, 0), 'Chrome': ((.9, .91, .95), 1, .12, 0), 'Gold': ((1, .68, .25), 1, .25, 0),
    'Glass': ((.05, .09, .14), .1, .06, 0), 'Head': ((1, .97, .88), 0, .2, 4), 'Tail': ((1, .04, .03), 0, .25, 4), 'Glow': ((.1, .7, 1), 0, .3, 5),
    'Seat': ((.07, .07, .09), 0, .7, 0), 'Skin': ((1, .72, .54), 0, .5, 0), 'Hair': ((.9, .16, .04), 0, .5, 0), 'Suit': ((.8, .06, .05), 0, .6, 0),
    'Suit2': ((.95, .95, .97), 0, .6, 0), 'Glove': ((.95, .95, .97), 0, .55, 0), 'Shoe': ((.95, .95, .97), 0, .5, 0), 'Fur': ((.93, .92, .9), 0, .75, 0),
    'FurDark': ((.03, .03, .035), 0, .7, 0), 'Pink': ((1, .35, .45), 0, .55, 0), 'Face': ((1, 1, 1), 0, .5, 0), 'Screen': ((.01, .012, .02), 0, .08, 0),
    'Red': ((.85, .05, .04), 0, .35, 0), 'Yellow': ((1, .6, .03), 0, .4, 0), 'Blue': ((.04, .25, .85), 0, .35, 0), 'Green': ((.1, .5, .12), 0, .5, 0), 'Orange': ((1, .3, .03), 0, .4, 0),
    'Wood': ((.32, .17, .08), 0, .75, 0), 'WoodDark': ((.16, .08, .04), 0, .8, 0), 'Bark': ((.2, .115, .065), 0, .9, 0), 'Leaf': ((.2, .45, .08), 0, .7, 0), 'Needle': ((.05, .22, .1), 0, .75, 0),
    'Stone': ((.42, .4, .38), 0, .85, 0), 'StoneDark': ((.2, .2, .22), 0, .85, 0), 'Plaster': ((.9, .84, .72), 0, .8, 0), 'Roof': ((.62, .12, .06), 0, .6, 0), 'Window': ((1, .75, .35), 0, .2, 1.2),
    'Snow': ((.92, .95, 1), 0, .55, 0), 'Ice': ((.45, .8, 1), 0, .08, .15), 'Concrete': ((.5, .5, .5), 0, .85, 0), 'Steel': ((.35, .37, .42), .9, .42, 0), 'Sign': ((1, 1, 1), 0, .4, 0), 'Cloth': ((1, 1, 1), 0, .8, 0),
}

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for n, (c, m, r, e) in MATS.items():
        k = bpy.data.materials.new(n); k.use_nodes = True; b = k.node_tree.nodes['Principled BSDF']
        b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Metallic'].default_value = m; b.inputs['Roughness'].default_value = r
        if n.startswith('Paint'): b.inputs['Coat Weight'].default_value = 1; b.inputs['Coat Roughness'].default_value = .05
        if e: b.inputs['Emission Color'].default_value = (*c, 1); b.inputs['Emission Strength'].default_value = e
        k.use_fake_user = True

def link(o): bpy.context.scene.collection.objects.link(o); return o
def setmats(me, names):
    for n in names: me.materials.append(bpy.data.materials[n])

def raw(name, verts, faces, mats=('Paint',), fm=None, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); setmats(me, mats)
    for i, p in enumerate(me.polygons): p.use_smooth = smooth; p.material_index = fm[i] if fm else 0
    me.update(); return link(bpy.data.objects.new(name, me))

def mod(o, kind, **kw):
    m = o.modifiers.new(kind, kind)
    for k, v in kw.items(): setattr(m, k, v)
    return m

def apply(o):
    dg = bpy.context.evaluated_depsgraph_get(); dg.update()
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
    if o.type != 'MESH':
        n = link(bpy.data.objects.new(o.name, me)); n.matrix_world = o.matrix_world; bpy.data.objects.remove(o); return n
    o.modifiers.clear(); o.data = me; return o

def xf(o, loc=(0, 0, 0), rot=(0, 0, 0), scale=1):
    s = scale if hasattr(scale, '__len__') else (scale,) * 3
    o.data.transform(Matrix.LocRotScale(Vector(loc), Euler([rad(a) for a in rot]), Vector(s))); o.data.update(); return o

def mirrored(o):
    """append an X-mirrored copy"""
    bm = bmesh.new(); bm.from_mesh(o.data); g = bmesh.ops.duplicate(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:])['geom']
    vs = [e for e in g if isinstance(e, bmesh.types.BMVert)]; fs = [e for e in g if isinstance(e, bmesh.types.BMFace)]
    for v in vs: v.co.x = -v.co.x
    bmesh.ops.reverse_faces(bm, faces=fs); bm.to_mesh(o.data); bm.free(); o.data.update(); return o

def join(objs, name):
    objs = [o for o in objs if o]; bpy.ops.object.select_all(action='DESELECT')
    objs = [apply(o) if (o.modifiers or o.type != 'MESH') else o for o in objs]
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join(); o = bpy.context.view_layer.objects.active; o.name = name; o.data.name = name
    return o

# ---------------------------------------------------------------- primitives
def box(size, loc=(0, 0, 0), rot=(0, 0, 0), mat='Paint', bevel=.02, seg=3, taper=None):
    x, y, z = [s / 2 for s in size]; v = [(-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z), (-x, -y, z), (x, -y, z), (x, y, z), (-x, y, z)]
    if taper: v = [(a * (taper[0] if c > 0 else 1), b * (taper[1] if c > 0 else 1), c) for a, b, c in v]
    o = raw('box', v, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], (mat,), smooth=True)
    if bevel: mod(o, 'BEVEL', width=bevel, segments=seg, limit_method='ANGLE', harden_normals=True)
    o = apply(o); return xf(o, loc, rot)

def plate(outline, thick, loc=(0, 0, 0), rot=(0, 0, 0), mat='Paint', bevel=.012, seg=2):
    """2D outline (x,y) extruded along z"""
    n = len(outline); a = sum(outline[i][0] * outline[(i + 1) % n][1] - outline[(i + 1) % n][0] * outline[i][1] for i in range(n))
    if a < 0: outline = outline[::-1]
    v = [(x, y, -thick / 2) for x, y in outline] + [(x, y, thick / 2) for x, y in outline]
    f = [tuple(range(n))[::-1], tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
    o = raw('plate', v, f, (mat,))
    if bevel: mod(o, 'BEVEL', width=bevel, segments=seg, limit_method='ANGLE', angle_limit=rad(35), harden_normals=True)
    return xf(apply(o), loc, rot)

def lathe(profile, loc=(0, 0, 0), rot=(0, 0, 0), mat='Metal', seg=32, mats=None, sharp=40):
    """profile [(r, z)] around Z; mats optional per-segment material names"""
    v, f, fm = [], [], []; names = list(dict.fromkeys(mats)) if mats else [mat]; m = len(profile)
    for j in range(seg):
        a = j / seg * math.tau; c, s = math.cos(a), math.sin(a); v += [(r * c, r * s, z) for r, z in profile]
    for j in range(seg):
        for i in range(m - 1):
            q = [j * m + i, ((j + 1) % seg) * m + i, ((j + 1) % seg) * m + i + 1, j * m + i + 1]; f.append(tuple(q)); fm.append(names.index(mats[i]) if mats else 0)
    o = raw('lathe', v, f, names, fm); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free()
    if sharp: o.data.set_sharp_from_angle(angle=rad(sharp))
    return xf(o, loc, rot)

def cyl(p, q, r, mat='Metal', seg=16, r2=None, bevel=.0):
    p, q = Vector(p), Vector(q); d = q - p; L = d.length; r2 = r if r2 is None else r2; b = bevel or min(r, L) * .12
    o = lathe([(0, 0), (r - b, 0), (r, b), (r2, L - b), (max(r2 - b, 0), L), (0, L)], mat=mat, seg=seg)
    o.data.transform(Matrix.Translation(p) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()); return o

def tube(pts, r, mat='Metal', res=6, sides=5, cyclic=False, radii=None, smooth=True):
    cu = bpy.data.curves.new('tube', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = sides; cu.use_fill_caps = True; cu.resolution_u = res
    s = cu.splines.new('NURBS' if False else 'BEZIER'); s.bezier_points.add(len(pts) - 1); s.use_cyclic_u = cyclic
    for i, p in enumerate(pts):
        b = s.bezier_points[i]; b.co = p; b.handle_left_type = b.handle_right_type = 'AUTO' if smooth else 'VECTOR'
        if radii: b.radius = radii[i]
    cu.materials.append(bpy.data.materials[mat]); return apply(link(bpy.data.objects.new('tube', cu)))

def ball(loc, r, mat='Paint', seg=24, rings=16, rot=(0, 0, 0), fn=None):
    r = r if hasattr(r, '__len__') else (r,) * 3; bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1)
    if fn:
        for v in bm.verts: v.co = Vector(fn(v.co.copy()))
    me = bpy.data.meshes.new('ball'); bm.to_mesh(me); bm.free(); setmats(me, (mat,)); me.polygons.foreach_set('use_smooth', [True] * len(me.polygons))
    return xf(link(bpy.data.objects.new('ball', me)), loc, rot, r)

def loft(sections, mats=('Paint',), pick=None, level=2, mirror=True, caps=(True, True), crease=None, closed=False, name='loft'):
    """sections: lists of (x,y,z), same count. Half profile (bottom centre -> top centre) when mirror=True."""
    m = len(sections[0]); v = [p for s in sections for p in s]; f, fm = [], []; cols = m if closed else m - 1
    for i in range(len(sections) - 1):
        for j in range(cols):
            k = (j + 1) % m; f.append((i * m + j, i * m + k, (i + 1) * m + k, (i + 1) * m + j)); fm.append(pick(i, j) if pick else 0)
    if caps[0]: f.append(tuple(range(m))[::-1]); fm.append(pick(-1, 0) if pick else 0)
    if caps[1]: b = (len(sections) - 1) * m; f.append(tuple(range(b, b + m))); fm.append(pick(-2, 0) if pick else 0)
    o = raw(name, v, f, mats, fm); bm = bmesh.new(); bm.from_mesh(o.data)
    if mirror:  # drop cap edges lying on the mirror plane stay open, mirror welds them
        pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if crease:
        lay = bm.edges.layers.float.get('crease_edge') or bm.edges.layers.float.new('crease_edge'); bm.verts.ensure_lookup_table()
        for e in bm.edges:
            a, b = e.verts[0].index, e.verts[1].index; c = crease((a // m, a % m), (b // m, b % m))
            if c: e[lay] = c
    bm.to_mesh(o.data); bm.free()
    if mirror: mod(o, 'MIRROR', use_clip=True, use_mirror_merge=True, merge_threshold=.002)
    if level: mod(o, 'SUBSURF', levels=level, render_levels=level)
    o = apply(o); bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(o.data); bm.free(); return o

def subsurf(o, level=2): mod(o, 'SUBSURF', levels=level, render_levels=level); return apply(o)
def solidify(o, t, offset=-1): mod(o, 'SOLIDIFY', thickness=t, offset=offset); return apply(o)
def cut(o, cutter):
    m = mod(o, 'BOOLEAN', operation='DIFFERENCE', object=cutter, solver='EXACT'); r = apply(o); bpy.data.objects.remove(cutter); return r
def shade(o, angle=35): o.data.set_sharp_from_angle(angle=rad(angle)); return o
def remesh(objs, voxel, smooth=6, mat=None, name='sculpt', ratio=None):
    o = join(objs, name); names = [m.name for m in o.data.materials]; mod(o, 'REMESH', mode='VOXEL', voxel_size=voxel, use_smooth_shade=True); mod(o, 'SMOOTH', factor=.5, iterations=smooth)
    if ratio: mod(o, 'DECIMATE', ratio=ratio)
    o = apply(o); o.data.materials.clear(); setmats(o.data, (mat or names[0],)); o.data.polygons.foreach_set('use_smooth', [True] * len(o.data.polygons)); o.data.update(); return o

# ---------------------------------------------------------------- AO, preview, export
def device():
    s = bpy.context.scene; s.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'OPTIX'; p.get_devices()
    for d in p.devices: d.use = d.type == 'OPTIX'
    s.cycles.device = 'GPU'

def bake_ao(objs, dist=.5, samples=48, floor=None, strength=.85, hide=()):
    """ray-traced ambient occlusion into a vertex colour layer (exported as COLOR_0)"""
    device(); sc = bpy.context.scene; sc.cycles.samples = samples
    if not sc.world: sc.world = bpy.data.worlds.new('w')
    sc.world.light_settings.distance = dist
    fl = None
    if floor is not None: fl = box((30, 30, .1), (0, 0, floor - .05), bevel=0)
    hid = [o for o in bpy.data.objects if o in hide]
    for o in hid: o.hide_render = True
    for o in objs:
        me = o.data
        for a in [a for a in me.color_attributes]: me.color_attributes.remove(a)
        a = me.color_attributes.new('AO', 'FLOAT_COLOR', 'POINT'); me.color_attributes.active_color = a; me.color_attributes.render_color_index = 0
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
        for d in a.data: g = max(0, min(1, d.color[0])); g = 1 - (1 - g) * strength; d.color = (g, g, g, 1)
    for o in hid: o.hide_render = False
    if fl: bpy.data.objects.remove(fl)

def tris(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)

def export(path, objs=None):
    os.makedirs(os.path.dirname(path), exist_ok=True); bpy.ops.object.select_all(action='DESELECT')
    for o in (objs or bpy.data.objects): o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=False,
        export_animations=False, export_texcoords=True, export_materials='EXPORT', export_image_format='NONE', export_active_vertex_color_when_no_material=True)
    print('EXPORT', os.path.basename(path), os.path.getsize(path) // 1024, 'KB', sum(tris(o) for o in (objs or bpy.data.objects) if o.type == 'MESH'), 'tris')

def preview(path, views, target=(0, 0, .55), size=(900, 640), samples=48, lens=55, bg=(.55, .68, .85), floor=0.0):
    """contact sheet of studio renders; views = [(azimuth, elevation, distance)]"""
    device(); s = bpy.context.scene; s.cycles.samples = samples; s.cycles.use_denoising = True; s.render.resolution_x, s.render.resolution_y = size; s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'
    if not s.world: s.world = bpy.data.worlds.new('w')
    s.world.use_nodes = True; bgn = s.world.node_tree.nodes.get('Background') or s.world.node_tree.nodes.new('ShaderNodeBackground'); bgn.inputs[0].default_value = (*bg, 1); bgn.inputs[1].default_value = .45
    tmp = []
    if floor is not None: f = box((40, 40, .1), (0, 0, floor - .05), bevel=0, mat='Concrete'); tmp.append(f)
    def light(kind, loc, e, size_, col=(1, 1, 1)):
        l = bpy.data.lights.new('l', kind); l.energy = e; l.color = col
        if kind == 'AREA': l.size = size_
        o = link(bpy.data.objects.new('l', l)); o.location = loc; o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); tmp.append(o)
    d = views[0][2] / 4
    light('AREA', (3 * d, -4 * d, 5 * d), 150 * d * d, 2.5 * d, (1, .95, .88)); light('AREA', (-5 * d, -1 * d, 3 * d), 60 * d * d, 3 * d, (.8, .9, 1)); light('AREA', (0, 5 * d, 4 * d), 110 * d * d, 2 * d)
    cam = link(bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))); cam.data.lens = lens; s.camera = cam; tmp.append(cam); files = []
    for i, (az, el, dist) in enumerate(views):
        a, e = rad(az), rad(el); cam.location = Vector(target) + Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e))) * dist
        cam.rotation_euler = (Vector(target) - cam.location).to_track_quat('-Z', 'Y').to_euler(); s.render.filepath = f'{path}_{i}.png'; bpy.ops.render.render(write_still=True); files.append(s.render.filepath)
    for o in tmp: bpy.data.objects.remove(o)
    return files
