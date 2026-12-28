# arena.py bouw : maakt Drydock 9 uit level/drydock9.json plus aankleding, met twee UV-lagen (tegels en lichtkaart)
import bpy, bmesh, json, math, random, sys, numpy as np
from mathutils import Vector as V, Matrix
from mathutils.bvhtree import BVHTree
HERE = __file__.rsplit('/', 1)[0]; sys.path.insert(0, HERE)
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; C = S.collection; R = random.Random(9)
L = json.load(open(HERE + '/../../level/drydock9.json'))
LAYERS = ['floor', 'deck', 'wall', 'steel', 'dark', 'hull', 'hullred', 'yellow', 'conc', 'green', 'haz']
SCALE = dict(floor=.16, deck=.45, wall=.14, steel=.22, dark=.25, hull=.16, hullred=.16, yellow=.2, conc=.14, green=.25, haz=.25)
EM = dict(warm=(1, .60, .28), cool=(.72, .88, 1), pad=(.6, 1, .8), orange=(1, .32, .05), red=(1, .06, .03), shard=(1, .3, .03), comet=(1, .05, .03), longwave=(.05, .55, 1), cascade=(1, .08, .36), payload=(.9, .72, .05), tether=(.32, .12, 1), geode=(.05, .85, .16), singularity=(1, .48, .06), window=(1, .62, .30), health=(.12, .9, .35), mega=(.12, .9, .35), armor=(.75, .85, 1), bigarmor=(.75, .85, 1), sign=(1, .55, .15))
# alles in spelcoordinaten (y omhoog); pas aan het eind naar Blender
VS, FS, FM, FE = [], [], [], []
def add(vs, fs, mat, em=None):
    n = len(VS); VS.extend([tuple(v) for v in vs])
    for f in fs: FS.append([n + i for i in f]); FM.append(LAYERS.index(mat)); FE.append(em)
def solid(vs, fs, mat, em=None, bev=0):
    me = bpy.data.meshes.new('t'); me.from_pydata([tuple(v) for v in vs], [], fs); b = bmesh.new(); b.from_mesh(me); bmesh.ops.recalc_face_normals(b, faces=b.faces)
    if bev: bmesh.ops.bevel(b, geom=[e for e in b.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > .5], offset=bev, segments=1, affect='EDGES', profile=.5)
    b.verts.ensure_lookup_table(); b.verts.index_update(); add([v.co for v in b.verts], [[v.index for v in f.verts] for f in b.faces], mat, em); b.free(); bpy.data.meshes.remove(me)
BX = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
def box(x0, y0, z0, x1, y1, z1, mat, bev=0, em=None): solid([(x, y, z) for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)], BX, mat, em, bev)
def beam(a, b, w, h, mat, em=None, bev=0, up=V((0, 1, 0))):
    a, b = V(a), V(b); z = (b - a).normalized(); x = up.cross(z)
    if x.length < 1e-3: x = V((1, 0, 0)).cross(z)
    x.normalize(); y = z.cross(x); q = [p + x * i * w / 2 + y * j * h / 2 for p in (a, b) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    solid(q, [(0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1), (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0)], mat, em, bev)
def tube(a, b, r, mat, n=10, r2=None, em=None, caps=True):
    a, b = V(a), V(b); z = (b - a).normalized(); x = z.orthogonal().normalized(); y = z.cross(x); r2 = r if r2 is None else r2
    q = [p + (x * math.cos(t) + y * math.sin(t)) * k for p, k in ((a, r), (b, r2)) for t in [2 * math.pi * i / n for i in range(n)]]
    solid(q, [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)] + ([tuple(range(n)), tuple(range(n, 2 * n))] if caps else []), mat, em)
def text(s, m, h, mat, depth=.02):
    c = bpy.data.curves.new('t', 'FONT'); c.body = s; c.size = h * 1.4; c.font = bpy.data.fonts.load('/tmp/work/font/800.ttf', check_existing=True); c.align_x = 'CENTER'; c.resolution_u = 2; c.extrude = depth; o = bpy.data.objects.new('t', c); C.objects.link(o)
    me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); add([m @ v.co for v in me.vertices], [list(p.vertices) for p in me.polygons], mat); bpy.data.objects.remove(o)
# ---------- speelbare vormen
for s in L['solids']:
    x0, y0, z0, x1, y1, z1 = s['b']; big = max(x1 - x0, y1 - y0, z1 - z0) > 25
    if s['k'] == 'ramp':
        d = s['dir']; ax = 0 if d[1] == 'x' else 2; P = [(x, y0, z) for x in (x0, x1) for z in (z0, z1)]; hi = (lambda p: p[ax] == (x1 if ax == 0 else z1)) if d[0] == '+' else (lambda p: p[ax] == (x0 if ax == 0 else z0))
        top = [(p[0], y1, p[2]) for p in P if hi(p)]; lo = [p for p in P if not hi(p)]; bt = [p for p in P if hi(p)]
        solid(lo + bt + top, [(0, 1, 3, 2), (0, 1, 5, 4), (2, 3, 5, 4), (0, 2, 4), (1, 3, 5)], s['m'])
        for q in (0, 1): # gele zijranden
            a, b = V(lo[q]), V(top[q]); o = V((0, .03, 0)); beam(a + o, b + o, .16, .16, 'yellow')
        for k in range(1, int((V(top[0]) - V(lo[0])).length / .9)): # antislipribbels
            t = k * .9 / (V(top[0]) - V(lo[0])).length; beam(V(lo[0]).lerp(V(top[0]), t), V(lo[1]).lerp(V(top[1]), t), .10, .05, 'steel')
        continue
    crate = s['m'] in ('green', 'hull', 'hullred', 'steel', 'yellow') and x1 - x0 < 6.5 and z1 - z0 < 4 and y1 - y0 < 2.8 and y1 - y0 > 1
    box(x0, y0, z0, x1, y1, z1, s['m'], 0 if big else .05)
    if crate:
        long = x1 - x0 > 4; e = .07; m = 'dark' if s['m'] != 'dark' else 'steel'
        for x in (x0, x1):
            for z in (z0, z1): box(x - e, y0, z - e, x + e, y1 + .03, z + e, m, .02)
        for y in (y0 + .06, y1 - .04):
            for z in (z0, z1): box(x0, y - e, z - e * .8, x1, y + e, z + e * .8, m)
            for x in (x0, x1): box(x - e * .8, y - e, z0, x + e * .8, y + e, z1, m)
        if long:
            for k in range(1, 12):
                x = x0 + (x1 - x0) * k / 12
                for z in (z0, z1): box(x - .09, y0 + .15, z - .045, x + .09, y1 - .12, z + .045, s['m'])
        else:
            for z in (z0, z1): beam((x0, y0 + .1, z), (x1, y1 - .1, z), .05, .14, m, up=V((0, 0, 1)))
def edge(x0, z0, x1, z1, y, mat='yellow', h=.5): # rand langs een vloer
    beam((x0, y - h / 2 + .03, z0), (x1, y - h / 2 + .03, z1), .16, h + .06, mat, bev=.02)
for s in (1, -1):
    edge(-22.9 if s < 0 else -22.9, 14 * s, 30, 14 * s, 5); 
    edge(-30, 17 * s, 30, 17 * s, 9.5, h=.3) if 0 else None
edge(-22.95, -14, -22.95, -1.6, 5); edge(-22.95, 1.6, -22.95, 14, 5)
for z in (-6, 6): edge(-14, z, 14, z, 5, 'steel')
edge(-14, -6, -14, -1.6, 5, 'steel'); edge(-14, 1.6, -14, 6, 5, 'steel'); edge(14, -6, 14, -2.1, 5, 'steel'); edge(14, 2.1, 14, 6, 5, 'steel')
for a in ((3, -2.5, 7, -2.5), (3, 2.5, 7, 2.5), (3, -2.5, 3, 2.5), (7, -2.5, 7, 2.5)): edge(*a, 5, 'haz')
for a, y in (((-22, -8, -22, 8), 9.5), ((-26.9, -17, 0, -17), 9.5), ((-27, -17, -27, -8), 9.5), ((0, -20, 0, -17), 9.5), ((0, 17, 27, 17), 9.5), ((0, 17, 0, 20), 9.5), ((27, 17, 27, 20), 9.5), ((-27, 8, -22, 8), 9.5), ((-27, -8, -22, -8), 9.5), ((0, 20, 27, 20), 9.5), ((-30, -20, 0, -20), 9.5)): edge(*a, y, 'yellow', .3)
for x in (-8, -5.5): edge(x, -13.9, x, -6.1, 5, 'steel', .3); edge(-x, 13.9, -x, 6.1, 5, 'steel', .3)
for z in (-1.5, 1.5): edge(-22.9, z, -14.1, z, 5, 'steel', .3)
for a in ((32.1, -6, 41, -6), (32.1, 6, 41, 6), (41, -6, 41, 6)): edge(*a, 0, 'yellow', .7)
# balken onder galerijen en loopbruggen
for x in range(-28, 30, 4):
    for s in (1, -1): box(x - .15, 4.0, min(s * 14.2, s * 21), x + .15, 4.5, max(s * 14.2, s * 21), 'steel')
for z in range(-12, 14, 4): box(-30, 4.0, z - .15, -23.2, 4.5, z + .15, 'steel')
for x in range(-28, 1, 4): beam((x, 9.3, -17.2), (x, 7.4, -21), .18, .25, 'steel'); beam((-x, 9.3, 17.2), (-x, 7.4, 21), .18, .25, 'steel') if -x < 27 else None
for x in range(-12, 14, 4): box(x - .12, 4.1, -5.5, x + .12, 4.5, 5.5, 'dark')
for z in (-3, 0, 3): box(-14, 4.2, z - .1, 14, 4.5, z + .1, 'dark') if z else None
# ---------- hal: pijlers, lampen, buizen, spanten
for i, x in enumerate(range(-26, 30, 8)):
    for s in (1, -1):
        z = 21 * s; box(x - .7, 5, min(z, z - s * .7), x + .7, 20, max(z, z - s * .7), 'steel', .08); beam((x, 18, z - s * .7), (x, 19.8, z - s * 4), .35, .5, 'steel')
        for y in (7, 11, 15): box(x - .85, y, min(z, z - s * .85), x + .85, y + .25, max(z, z - s * .85), 'dark')
        xx = x + 4
        if xx < 29: e = 'warm' if (i + (s > 0)) % 2 else 'cool'; box(xx - .32, 11.6, min(z, z - s * .22), xx + .32, 16.6, max(z, z - s * .22), 'dark', .03); box(xx - .16, 11.9, min(z, z - s * .26), xx + .16, 16.3, max(z, z - s * .26), 'dark', em=e)
for s in (1, -1):
    for y, r, m in ((17.6, .32, 'green'), (18.5, .22, 'dark')): tube((-30, y, s * 20.2), (30, y, s * 20.2), r, m, 10, caps=False)
    for x in range(-28, 30, 7): box(x - .1, 17, min(s * 19.7, s * 21), x + .1, 19, max(s * 19.7, s * 21), 'steel')
    tube((-30, 3.5, s * 20.6), (30, 3.5, s * 20.6), .16, 'hullred', 8, caps=False)
    for x in range(-22, 28, 12): box(x - 1.1, 3.75, s * 17.5 - .16, x + 1.1, 3.9, s * 17.5 + .16, 'dark'); box(x - 1, 3.70, s * 17.5 - .10, x + 1, 3.75, s * 17.5 + .10, 'dark', em='warm')
for x in (-10, 0, 10): box(x - .8, 4.05, -.14, x + .8, 4.12, .14, 'dark', em='orange' if x else 'warm')
for z in range(-10, 12, 10): box(-26.6, 3.75, z - 1.1, -26.3, 3.9, z + 1.1, 'dark'); box(-26.55, 3.7, z - 1, -26.35, 3.75, z + 1, 'dark', em='cool')
for x in range(-24, 30, 8):
    for y, h in ((18.6, .5), (16.9, .3)): box(x - .2, y, -20.6, x + .2, y + h, 20.6, 'steel')
    for k in range(10): z = -20 + k * 4; beam((x, 17 if k % 2 else 18.8, z), (x, 18.8 if k % 2 else 17, z + 4), .16, .16, 'steel')
for z in (-9, 9): box(-30, 19.1, z - .25, 30, 19.6, z + .25, 'yellow')
for x in (-20, -4, 12): # hanglampen
    for z in (-9, 9): tube((x, 16.2, z), (x, 19.2, z), .03, 'dark', 5); tube((x, 15.7, z), (x, 16.2, z), .7, 'dark', 12, .25); tube((x, 15.66, z), (x, 15.7, z), .6, 'dark', 12, em='warm')
for z in range(-18, 20, 6): box(-30, 5, z - .3, -29.5, 20, z + .3, 'steel', .05) if abs(z) > 2 else None
for z in (-15, -9, 9, 15): box(-29.75, 12.2, z - .14, -29.7, 16, z + .14, 'dark', em='cool'); box(-30, 12, z - .3, -29.76, 16.2, z + .3, 'dark')
box(-28.99, 10.0, -.9, -28.95, 11.2, .9, 'dark', em='sign')
for z in (-6.5, 6.5): box(-22.2, 8.6, z - .7, -22, 8.9, z + .7, 'dark', em='orange')
# ---------- dokopening
for s in (1, -1): box(29.4, 0, min(s * 12.4, s * 14), 32.4, 15.6, max(s * 12.4, s * 14), 'steel', .12); [box(29.3, y, min(s * 12.3, s * 14.1), 32.5, y + 1.1, max(s * 12.3, s * 14.1), 'haz') for y in (.0, 5.2, 10.4)]; box(29.34, 1.6, min(s * 12.36, s * 12.6), 29.4, 5, max(s * 12.36, s * 12.6), 'dark', em='cool'); box(29.34, 6.8, min(s * 12.36, s * 12.6), 29.4, 10, max(s * 12.36, s * 12.6), 'dark', em='cool')
box(29.4, 14.6, -14, 32.4, 16.4, 14, 'steel', .12); box(29.3, 14.4, -13, 32.5, 14.7, 13, 'haz'); box(29.9, -.02, -6, 30.5, .03, 6, 'haz')
# buitendok: steunen en bakens
for z in (-5, 0, 5): beam((32, -5, z), (40.5, -.9, z), .5, .6, 'steel'); box(32, -1.5, z - .25, 41, -.9, z + .25, 'steel')
for z in (-5.8, 5.8): box(40.6, 0, z - .15, 40.9, 1.9, z + .15, 'dark', .03); box(40.56, 1.9, z - .19, 40.94, 2.2, z + .19, 'dark', em='red')
box(32, -14, -13, 33, -1, 13, 'conc')
# ---------- scheepsromp: gebroken spanten, langsliggers, losse platen
for k, x in enumerate([-13.5 + 3 * i for i in range(10)]):
    for s in (1, -1):
        h = [4.4, 3.2, 5.2, 2.0, 1.2, 1.4, 3.0, 5.6, 4.2, 5.0][k if s > 0 else 9 - k]; pts = [V((x, 3.6, s * 6.25)), V((x, 5.2, s * 6.5)), V((x, 5.2 + h * .5, s * (6.5 + h * .10))), V((x, 5.2 + h, s * (6.5 + h * .10 - h * .06)))]
        for a, b in zip(pts, pts[1:]): beam(a, b, .30, .42, 'hullred', bev=.03, up=V((1, 0, 0)))
        if h > 3 and k < 9: beam((x, 6.6, s * 6.75), (x + 3, 6.6, s * 6.75), .12, .3, 'hullred')
for s in (1, -1):
    for x in range(-13, 14, 3): box(x - .12, .1, min(s * 5.95, s * 6.12), x + .12, 4.4, max(s * 5.95, s * 6.12), 'dark') if not (-4 < s * x < 1 and s < 0 or -1 < x < 4 and s > 0) else None
    tube((-14, .5, s * 5.2), (14, .5, s * 5.2), .14, 'green', 8, caps=False) if 0 else None
    tube((-14, 3.9, s * 5.1), (14, 3.9, s * 5.1), .16, 'yellow', 8, caps=False)
# schroefboog en hijskabels aan de kapotte kant
for z in (-4.5, 4.5): tube((-13, 5, z), (-11, 19, z * 1.6), .035, 'dark', 5, caps=False)
# ---------- steiger bij de opening
for x in (24.6, 28.2):
    for z in (-13.2, -11.2): tube((x, 0 if z < -12 else 0, z), (x, 4.4, z), .05, 'yellow', 6, caps=False)
# ---------- springplaten
for q in L['pads']:
    x, y, z = q['p']; tube((x, y, z), (x, y + .14, z), 1.15, 'dark', 12, 1.05); tube((x, y + .14, z), (x, y + .17, z), .95, 'dark', 12, em='pad'); tube((x, y + .16, z), (x, y + .21, z), .74, 'steel', 12)
    for a in (0, 2.094, 4.189): beam((x + math.cos(a) * .15, y + .22, z + math.sin(a) * .15), (x + math.cos(a) * .6, y + .22, z + math.sin(a) * .6), .12, .02, 'dark', em='pad')
for it in L['items']:
    x, y, z = it['p']; r = .42 if it['t'] in ('health', 'armor') else .95 if it['t'] == 'singularity' else .62; tube((x, y, z), (x, y + .05, z), r, 'dark', 14, r * .93); tube((x, y + .045, z), (x, y + .058, z), r * .82, 'dark', 14, em=it['t']); tube((x, y + .05, z), (x, y + .065, z), r * .70, 'steel', 14)
# ---------- opschriften
def T(x, y, z, yaw): return Matrix.Translation((x, y, z)) @ Matrix.Rotation(yaw, 4, 'Y')
text('09', T(-29.98, 13.0, 0, math.pi / 2), 3.6, 'yellow'); text('09', T(24, 1.0, -5.0, 0), .01, 'yellow') if 0 else None
text('DRYDOCK 9', T(2, 7.4, -20.98, 0), 1.2, 'yellow'); text('DRYDOCK 9', T(-2, 7.4, 20.98, math.pi), 1.2, 'yellow'); text('BAY 09', T(-20, 1.0, -6.99, 0), 1.0, 'hull', .008); text('ORBIT CIRCUIT', T(7, 2.0, -6.01, math.pi), .8, 'yellow', .008); text('ORBIT CIRCUIT', T(-7, 2.0, 6.01, 0), .8, 'yellow', .008)
# ---------- verlichte ramen en doorgangen in de wanden, zoals in het sfeerbeeld
for x, y, w, h in ((-22, 6.0, 1.5, 2.1), (-6, 10.6, 2.2, 1.3), (10, 6.0, 1.5, 2.1), (18, 10.6, 2.2, 1.3)):
    for s in (1, -1):
        X = x * s; z = 21 * s; i = z - s * .1; box(X - w / 2 - .16, y - .16, min(z, i), X + w / 2 + .16, y + h + .16, max(z, i), 'steel', .03); j = z - s * .13; box(X - w / 2, y, min(z, j), X + w / 2, y + h, max(z, j), 'dark', em='window')
        for k in (-.17, .17): box(X + k * w - .04, y, min(z, z - s * .17), X + k * w + .04, y + h, max(z, z - s * .17), 'dark')
        box(X - w / 2, y + h * .5 - .04, min(z, z - s * .17), X + w / 2, y + h * .5 + .04, max(z, z - s * .17), 'dark')
# slangen en kabels over de vloer en langs de wand
def cable(pts, r=.045, m='dark'):
    for a, b in zip(pts, pts[1:]): tube(a, b, r, m, 6, caps=False)
for s in (1, -1):
    for x0, x1 in ((-29, -14), (2, 17)):
        n = 9; cable([(s * (x0 + (x1 - x0) * k / n), 12.6 - 1.5 * math.sin(math.pi * k / n), s * 20.7) for k in range(n + 1)], .06)
    cable([(s * (9 + .9 * k), .05, s * (8.2 + .5 * math.sin(k * 1.1))) for k in range(10)], .05); cable([(s * (-12 + .9 * k), 5.05, s * (4.6 + .35 * math.sin(k * .9))) for k in range(9)], .04)
# gescheurde randen van de romp: scheve platen en stangen
for k in range(22):
    s = R.choice((1, -1)); x = R.uniform(-13.5, 13.5); y = R.uniform(.6, 3.6); 
    if abs(x) < 11: continue
    a = R.uniform(-.5, .5); w = R.uniform(.5, 1.1); beam((x - math.cos(a) * w, y - math.sin(a) * w, s * -6.07), (x + math.cos(a) * w, y + math.sin(a) * w, s * -6.10), .03, R.uniform(.35, .8), R.choice(('hull', 'steel', 'dark')), up=V((0, 1, 0)))
# ---------- puin
for k in range(34):
    x, z = R.uniform(-27, 28), R.uniform(-13, 13)
    if abs(z) < 6.6 and abs(x) < 24.5: continue
    a = R.uniform(0, 3); s = R.uniform(.5, 1.3); beam((x - math.cos(a) * s, .04, z - math.sin(a) * s), (x + math.cos(a) * s, .04 + R.uniform(0, .10), z + math.sin(a) * s), R.uniform(.12, .3), .04, R.choice(('conc', 'hullred', 'steel')))
for k in range(230):
    x, z = R.uniform(-28, 28), R.uniform(-19.5, 19.5); s = R.uniform(.04, .13); y = 0
    if abs(z) < 6.4 and abs(x) < 15: y = 5 if R.random() < .6 and not (2.6 < x < 7.4 and abs(z) < 3) else 0
    a = R.uniform(0, 3); beam((x - math.cos(a) * s * 1.7, y + s * .4, z - math.sin(a) * s * 1.7), (x + math.cos(a) * s * 1.7, y + s * R.uniform(.4, .9), z + math.sin(a) * s * 1.7), s * 2, s, R.choice(('conc', 'dark', 'hullred')))
for k in range(26): x, z = R.uniform(-13, 13), R.uniform(6.6, 9) * R.choice((-1, 1)); a = R.uniform(0, 3); s = R.uniform(.4, .9); beam((x - math.cos(a) * s, .03, z - math.sin(a) * s), (x + math.cos(a) * s, .03 + R.uniform(0, .12), z + math.sin(a) * s), s * R.uniform(.5, 1.2), .03, R.choice(('hull', 'hullred', 'dark')))
STATIC = (VS, FS, FM, FE)
# ---------- kraan apart, want die beweegt
VS, FS, FM, FE = [], [], [], []
x0, y0, z0, x1, y1, z1 = L['crane']['box']; box(x0, y0, z0, x1, y1, z1, 'deck', .03)
for s in (1, -1): beam((s * 1.72, 9.15, z0), (s * 1.72, 9.15, z1), .16, .75, 'haz', bev=.02); beam((s * 1.2, 8.9, z0), (s * 1.2, 8.9, z1), .3, .5, 'steel')
for z in (-16, -8, 0, 8, 16): box(-1.5, 8.75, z - .15, 1.5, 9.1, z + .15, 'steel')
for z in (-9, 9):
    for s in (1, -1): tube((s * 1.6, 9.2, z), (s * .5, 18.6, z), .05, 'dark', 6, caps=False)
    box(-1, 18.5, z - .6, 1, 19.1, z + .6, 'yellow', .06); box(-.3, 18.3, z - .3, .3, 18.5, z + .3, 'dark', em='orange')
for z in (-16.8, 16.8): box(-1.5, 9.0, z - .12, -1.2, 9.12, z + .3, 'dark', em='orange'); box(1.2, 9.0, z - .3, 1.5, 9.12, z + .3, 'dark', em='orange')
CRANE = (VS, FS, FM, FE)
# ---------- naar Blender
def conv(p): return V((p[0], -p[2], p[1]))
def build(name, D):
    vs, fs, fm, fe = D; me = bpy.data.meshes.new(name); me.from_pydata([conv(v) for v in vs], [], fs); o = bpy.data.objects.new(name, me); C.objects.link(o); o['x'] = 1
    a = me.attributes.new('lay', 'INT', 'FACE'); a.data.foreach_set('value', fm); e = me.attributes.new('emi', 'FLOAT_COLOR', 'FACE'); e.data.foreach_set('color', [c for q in fe for c in ((*EM[q], 1) if q else (0, 0, 0, 0))]); return o
A = build('arena', STATIC); K = build('crane', CRANE); print('vlakken', len(A.data.polygons), len(K.data.polygons), flush=True)
def recull(o):
    """Weg met vlakken die vanaf geen enkele speelplek te zien zijn."""
    me = o.data; t = BVHTree.FromPolygons([v.co[:] for v in me.vertices], [p.vertices[:] for p in me.polygons]); sol = [s['b'] for s in L['solids'] if s['k'] == 'box']; pts = []; rr = random.Random(3)
    while len(pts) < 420:
        p = (rr.uniform(-29.5, 40.5), rr.choice((.4, 1.7, 1.7, 3.4, 6.7, 7.5, 11.2, 13)), rr.uniform(-20.5, 20.5)); 
        if p[0] > 29.5 and abs(p[2]) > 6: continue
        if any(b[0] <= p[0] <= b[3] and b[1] <= p[1] <= b[4] and b[2] <= p[2] <= b[5] for b in sol): continue
        pts.append(conv(p))
    kill = set()
    for p in me.polygons:
        n = p.normal; vs = [me.vertices[i].co for i in p.vertices]; c = p.center; sm = [c.lerp(v, k) + n * .004 for v in vs[:6] for k in (.5, .96)] + [c + n * .004]
        if p.area > 4: sm += [a.lerp(b, .5).lerp(c, .3) + n * .004 for a in vs for b in vs if a is not b][:16]
        ok = False
        for j, q in enumerate(pts):
            s = sm[j % len(sm)]; d = q - s; l = d.length
            if d.dot(n) <= 0: continue
            if t.ray_cast(s, d / l, l)[0] is None: ok = True; break
        if not ok: kill.add(p.index)
    b = bmesh.new(); b.from_mesh(me); b.faces.ensure_lookup_table(); bmesh.ops.delete(b, geom=[b.faces[i] for i in kill], context='FACES'); b.to_mesh(me); b.free(); print('onzichtbaar', len(kill), 'over', len(me.polygons), flush=True)
recull(A)
def uv0(o):
    me = o.data; u = me.uv_layers.new(name='T'); la = me.attributes['lay'].data
    for p in me.polygons:
        n = p.normal; s = SCALE[LAYERS[la[p.index].value]]; ax = max(range(3), key=lambda i: abs(n[i]))
        for li in p.loop_indices:
            c = me.vertices[me.loops[li].vertex_index].co; u.data[li].uv = ((c.y, c.z) if ax == 0 else (c.x, c.z) if ax == 1 else (c.x, c.y)); u.data[li].uv *= s
uv0(A); uv0(K)
u = A.data.uv_layers.new(name='LM'); A.data.uv_layers.active = u; bpy.context.view_layer.objects.active = A; A.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=.0006, area_weight=0, scale_to_bounds=False); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.0009, rotate=True, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT')
import numpy as np
q = np.empty(len(A.data.loops) * 2, 'f4'); A.data.uv_layers['LM'].data.foreach_get('uv', q); print('LM bereik', q.min(), q.max(), 'driehoeken', sum(len(p.vertices) - 2 for p in A.data.polygons), sum(len(p.vertices) - 2 for p in K.data.polygons))
bpy.ops.wm.save_as_mainfile(filepath='/tmp/out/arena.blend')
