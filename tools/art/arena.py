# arena.py bouw : maakt Drydock 9 uit level/drydock9.json plus aankleding, met twee UV-lagen (tegels en lichtkaart)
import bpy, bmesh, json, math, random, sys, numpy as np
from mathutils import Vector as V, Matrix, noise as NZ
from mathutils.bvhtree import BVHTree
HERE = __file__.rsplit('/', 1)[0]; sys.path.insert(0, HERE)
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; C = S.collection; R = random.Random(9)
L = json.load(open(HERE + '/../../level/drydock9.json'))
LAYERS = ['floor', 'deck', 'wall', 'steel', 'dark', 'hull', 'hullred', 'yellow', 'conc', 'green', 'haz']
SCALE = dict(floor=.16, deck=.45, wall=.14, steel=.22, dark=.25, hull=.16, hullred=.16, yellow=.2, conc=.14, green=.25, haz=.25)
EM = dict(warm=(1, .60, .28), cool=(.72, .88, 1), pad=(.6, 1, .8), orange=(1, .32, .05), red=(1, .06, .03), shard=(1, .3, .03), comet=(1, .05, .03), longwave=(.05, .55, 1), cascade=(1, .08, .36), payload=(.9, .72, .05), tether=(.32, .12, 1), geode=(.05, .85, .16), singularity=(1, .48, .06), window=(1, .62, .30), health=(.12, .9, .35), mega=(.12, .9, .35), armor=(.75, .85, 1), bigarmor=(.75, .85, 1), sign=(1, .55, .15))
# alles in spelcoordinaten (y omhoog); pas aan het eind naar Blender
VS, FS, FM, FE = [], [], [], []; SMOOTH = set(); STAY = set()
W9 = random.Random(77) # slijtage heeft een eigen reeks, zodat de rest op zijn plek blijft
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
# ---------- slijtage: platen met deuken, scheuren en omgekrulde hoeken; alleen voor het oog, de botsvormen blijven recht
def sheet(o, u, v, n, w, h, mat, dent=0, peel=None, hole=0, t=.04, rim=True, cell=.75, jag=.0):
    """Plaat vanaf hoek o langs u en v, voorkant naar n. peel = (hoek 0-3, hoogte, straal), hole = aantal weggescheurde vakken"""
    o, u, v, n = V(o), V(u), V(v), V(n); flat = not dent and not peel and not hole; nx, ny = (1, 1) if flat else (max(2, round(w / cell)), max(2, round(h / cell))); sd = V((W9.uniform(0, 90), W9.uniform(0, 90), W9.uniform(0, 90)))
    P = {}
    gone = set()
    if hole:
        a, b = W9.randrange(nx), W9.randrange(ny); gone.add((a, b))
        while len(gone) < min(hole, nx * ny - 1): c = W9.choice(sorted(gone)); d = W9.choice(((1, 0), (-1, 0), (0, 1), (0, -1))); q = (c[0] + d[0], c[1] + d[1]); gone.add(q) if 0 <= q[0] < nx and 0 <= q[1] < ny else None
    for i in range(nx + 1):
        for j in range(ny + 1):
            a, b = i / nx * w, j / ny * h; k = 0
            near = hole and any((i - di, j - dj) in gone for di in (0, 1) for dj in (0, 1)); edge = i in (0, nx) or j in (0, ny)
            if near:
                if 0 < i < nx: a += W9.uniform(-.3, .3) * w / nx
                if 0 < j < ny: b += W9.uniform(-.3, .3) * h / ny
                k += W9.uniform(.0, .20) if W9.random() < .7 else W9.uniform(-.08, 0)
            if dent: k -= dent * max(0, NZ.noise((o + u * a + v * b) * .8 + sd) + .15) * 1.6
            if peel:
                cx, cy = (0, w)[peel[0] & 1], (0, h)[peel[0] >> 1]; r = max(0, 1 - math.hypot(a - cx, b - cy) / peel[2]); k += peel[1] * r * r; a += (w / 2 - cx) * .35 * r * r * peel[1]; b += (h / 2 - cy) * .35 * r * r * peel[1]
            P[i, j] = o + u * a + v * b + n * k
    fl = u.cross(v).dot(n) < 0; vs, fs = [], []; dbl = bool(peel or hole); I0 = {}; I1 = {}; gv, gf = [], []
    def tri(*p): b = len(vs); vs.extend(p); fs.append(list(range(b, b + len(p)))[::-1 if fl else 1])
    for i in range(nx):
        for j in range(ny):
            if (i, j) in gone: continue
            q = [P[i, j], P[i + 1, j], P[i + 1, j + 1], P[i, j + 1]]
            K_ = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
            for f in ([K_] if flat else [K_[:3], [K_[0], K_[2], K_[3]]] if (i + j) & 1 else [[K_[0], K_[1], K_[3]], K_[1:]]):
                for D_, off, rv in ((I0, 0, fl), (I1, t, not fl))[:2 if dbl else 1]:
                    ix_ = []
                    for c in f:
                        if c not in D_: D_[c] = len(gv); gv.append(P[c] - n * off)
                        ix_.append(D_[c])
                    gf.append(ix_[::-1 if rv else 1])
            if not rim: continue
            for a, b, d in ((0, 1, (0, -1)), (1, 2, (1, 0)), (2, 3, (0, 1)), (3, 0, (-1, 0))):
                c = (i + d[0], j + d[1])
                if c in gone or not (0 <= c[0] < nx and 0 <= c[1] < ny): tri(q[b], q[a], q[a] - n * t, q[b] - n * t)
    if not flat: SMOOTH.update(range(len(FS), len(FS) + len(gf)))
    add(gv, gf, mat); fs and add(vs, fs, mat)
def under(o, u, v, n, w, h, d, mat): # bodem achter een gat; blijft altijd staan, ook als de kijkpunten hem missen
    o, u, v = V(o) - V(n) * d, V(u) * w, V(v) * h; q = [o, o + u, o + u + v, o + v]; STAY.add(len(FS)); add(q, [(3, 2, 1, 0) if V(u).cross(V(v)).dot(V(n)) < 0 else (0, 1, 2, 3)], mat)
def worn(o, u, v, n, w, h, mat, keep=False, bad=1.0, out=.3):
    """Eén wandplaat met een lot: weg, gescheurd, omgekruld, gedeukt of alleen scheef"""
    o, n = V(o), V(n); r = W9.random() / bad; o = o + n * W9.uniform(-.02, .02); g = W9.uniform(.008, .03); o = o + V(u) * g + V(v) * g; w -= 2 * g; h -= 2 * g
    m = mat if W9.random() < .84 else W9.choice(('steel', 'hull', 'dark')) if mat != 'hull' else W9.choice(('steel', 'hullred', 'dark'))
    if keep: return sheet(o, u, v, n, w, h, m, dent=.03 if r < .5 else 0)
    if r < .20: under(o, u, v, n, w, h, .3 if out >= .3 else .085, W9.choice(('hull', 'dark', 'hullred')))
    if r < .07: return
    if r < .20: return sheet(o, u, v, n, w, h, m, dent=.05, hole=W9.randint(1, max(2, round(w * h / 1.6))))
    if r < .34: return sheet(o, u, v, n, w, h, m, dent=.03, peel=(W9.randrange(4), W9.uniform(.35, 1) * out * 1.6, W9.uniform(.6, .95) * min(w, h)))
    if r < .62: return sheet(o, u, v, n, w, h, m, dent=.07)
    sheet(o, u, v, n, w, h, m, rim=False)
def cuts(a, b, step, j=.25):
    n = max(1, round((b - a) / step)); return [a] + [a + (b - a) * (k + W9.uniform(-j, j)) / n for k in range(1, n)] + [b]
def facade(x0, x1, y0, y1, z, s, mat, step=2, rows=None, avoid=(), ax='x', **k):
    """Wand langs x (of z) met losse platen; s = kant waar de speler staat"""
    c = cuts(x0, x1, step); u, n = ((1, 0, 0), (0, 0, s)) if ax == 'x' else ((0, 0, 1), (s, 0, 0))
    for a, b in zip(rows or [y0, y1], (rows or [y0, y1])[1:]):
        for p, q in zip(c, c[1:]): kp = any(p < X1 and q > X0 and a < Y1 and b > Y0 for X0, Y0, X1, Y1 in avoid); worn((p, a, z) if ax == 'x' else (z, a, p), u, (0, 1, 0), n, q - p, b - a, mat, keep=kp, **k)
KEEP = [(i['p'][0], i['p'][1], i['p'][2], 1.5) for i in L['items']] + [(i['p'][0], i['p'][1], i['p'][2], 2.0) for i in L['pads']]
def plates(x0, z0, x1, z1, y, mat, step=2.4):
    """Vloerplaten met naden, af en toe een plaat weg of een hoek los (hooguit 7 cm, dus je loopt er gewoon over)"""
    lg = x1 - x0 >= z1 - z0; A0, A1, B0, B1 = (z0, z1, x0, x1) if lg else (x0, x1, z0, z1)
    for a_, b_ in zip(*(lambda c: (c, c[1:]))(cuts(A0, A1, step, .2))):
        for p_, q_ in zip(*(lambda c: (c, c[1:]))(cuts(B0, B1, step * 1.7, .42))):
            a, b, p, q = (p_, q_, a_, b_) if lg else (a_, b_, p_, q_); r = W9.random(); g = W9.uniform(.003, .007); near = any(abs(Y - y) < 1 and a - R_ < X < b + R_ and p - R_ < Z < q + R_ for X, Y, Z, R_ in KEEP); m = mat if W9.random() < .86 else W9.choice(('steel', 'hull', 'dark'))
            if r < .27 and not near: under((a, y, p), (1, 0, 0), (0, 0, 1), (0, 1, 0), b - a, q - p, .065, W9.choice(('hull', 'steel')))
            if r < .05 and not near: continue
            A = ((a + g, y - W9.uniform(0, .005), p + g), (1, 0, 0), (0, 0, 1), (0, 1, 0), b - a - 2 * g, q - p - 2 * g, m)
            if r < .13 and not near: sheet(*A, hole=W9.randint(1, 3), dent=.03, rim=True, cell=.7)
            elif r < .27 and not near: sheet(*A, peel=(W9.randrange(4), W9.uniform(.05, .13), 1.4), t=.02)
            else: sheet(*A, rim=False)
def slabs(x0, z0, x1, z1, y, step=4):
    """Betonvloer: grote tegels, een deel gebarsten in scherven die scheef liggen"""
    cx = cuts(x0, x1, 6.5, .25)
    for a, b in zip(cx, cx[1:]):
        cz = cuts(z0, z1, 6.0, .4)
        for p, q in zip(cz, cz[1:]):
            g = .005; a_, b_, p_, q_ = a + g, b - g, p + g, q - g; near = any(abs(Y - y) < 1 and a - 1 < X < b + 1 and p - 1 < Z < q + 1 for X, Y, Z, _ in KEEP)
            if W9.random() > (.2 if near else .55): h = y - W9.uniform(0, .004); add([(a_, h, p_), (a_, h, q_), (b_, h, q_), (b_, h, p_)], [(0, 1, 2, 3)], 'floor'); continue
            under((a, y, p), (1, 0, 0), (0, 0, 1), (0, 1, 0), b - a, q - p, .085, 'conc'); [chunk(W9.uniform(a, b), y - .085, W9.uniform(p, q), W9.uniform(.03, .08), 'conc') for _ in range(14)]
            E = []; c0 = [(a_, p_), (a_, q_), (b_, q_), (b_, p_)] # punten rond de rand, daarna scherven naar een breukpunt
            for (X0, Z0), (X1, Z1) in zip(c0, c0[1:] + c0[:1]): E.append((X0, Z0)); [E.append((X0 + (X1 - X0) * t, Z0 + (Z1 - Z0) * t)) for t in sorted(W9.uniform(.2, .8) for _ in range(W9.randint(1, 3)))]
            mx, mz = W9.uniform(a_ + 1, b_ - 1), W9.uniform(p_ + 1, q_ - 1); hub = [(mx + math.cos(t) * W9.uniform(.2, .6), mz + math.sin(t) * W9.uniform(.2, .6)) for t in [math.atan2(e[1] - mz, e[0] - mx) for e in E]]
            for i in range(len(E)):
                j = (i + 1) % len(E); pc = [E[i], E[j], hub[j], hub[i]]; kx, kz = sum(c[0] for c in pc) / 4, sum(c[1] for c in pc) / 4; tx, tz = W9.uniform(-.009, .009), W9.uniform(-.009, .009); d = W9.choice((.0, .004, .012, .03, .055))
                if W9.random() < .08: continue
                pp = [(kx + (c[0] - kx) * .985, min(y + .015, y - d + (c[0] - kx) * tx + (c[1] - kz) * tz), kz + (c[1] - kz) * .985) for c in pc]; ar = sum(pc[k][0] * pc[(k + 1) % 4][1] - pc[(k + 1) % 4][0] * pc[k][1] for k in range(4)); f = (0, 1, 2, 3) if ar < 0 else (3, 2, 1, 0); add(pp, [f], 'floor')
                add([p_2 for p_2 in pp] + [(p_2[0], y - .1, p_2[2]) for p_2 in pp], [((k + 1) % 4, k, k + 4, (k + 1) % 4 + 4) if ar < 0 else (k, (k + 1) % 4, (k + 1) % 4 + 4, k + 4) for k in range(4)], 'conc')
def pillar(x0, y0, z0, x1, y1, z1, mat='conc', bite=.2, step=.45):
    """Betonnen pijler met happen uit de hoeken en zichtbaar wapeningsstaal"""
    ny = max(3, round((y1 - y0) / step)); per = []; W_, D_ = x1 - x0, z1 - z0; nx, nz = max(2, round(W_ / .5)), max(2, round(D_ / .5))
    for i in range(nx): per.append((x0 + W_ * i / nx, z0, i == 0))
    for i in range(nz): per.append((x1, z0 + D_ * i / nz, i == 0))
    for i in range(nx): per.append((x1 - W_ * i / nx, z1, i == 0))
    for i in range(nz): per.append((x0, z1 - D_ * i / nz, i == 0))
    cx, cz = (x0 + x1) / 2, (z0 + z1) / 2; n = len(per); vs = []; sd = V((W9.uniform(0, 99),) * 3)
    for j in range(ny + 1):
        y = y0 + (y1 - y0) * j / ny
        for x, z, co in per: k = max(0, NZ.noise(V((x, y * .9, z)) * 1.7 + sd) + (.12 if co else -.12)) * (2.2 if co else 1) * bite; d = V((cx - x, 0, cz - z)); d.normalize(); vs.append((x + d.x * k, y + (W9.uniform(-.1, .1) if 0 < j < ny else 0), z + d.z * k))
    fs = []
    for j in range(ny):
        for i in range(n): a, b, c, d = j * n + i, j * n + (i + 1) % n, (j + 1) * n + (i + 1) % n, (j + 1) * n + i; fs += [(a, b, c), (a, c, d)] if W9.random() < .5 else [(a, b, d), (b, c, d)]
    fs += [tuple(range(n)), tuple(range(ny * n, ny * n + n))]; solid(vs, fs, mat)
    e = .11
    for x in (x0 + e, x1 - e):
        for z in (z0 + e, z1 - e): tube((x, y0, z), (x + W9.uniform(-.02, .02), y1, z), .016, 'hullred', 4, caps=False)
def dented(x0, y0, z0, x1, y1, z1, mat, k=.09, cell=.7):
    """Doos met deuken en ingezakte hoeken"""
    b = bmesh.new(); bmesh.ops.create_cube(b, size=1); S_ = V((x1 - x0, y1 - y0, z1 - z0)); c = V((x0 + x1, y0 + y1, z0 + z1)) / 2; bmesh.ops.subdivide_edges(b, edges=b.edges[:], cuts=max(1, min(5, round(max(S_) / cell / 1.3))), use_grid_fill=True); sd = V((W9.uniform(0, 99),) * 3)
    for v in b.verts:
        p = V((v.co.x * S_.x, v.co.y * S_.y, v.co.z * S_.z)); m = sum(abs(abs(v.co[i]) - .5) < 1e-4 for i in range(3)); q = max(0, NZ.noise(p * .9 + sd) + .1) * k * (1.7 if m > 1 else 1.2); d = V([-math.copysign(1, v.co[i]) if abs(abs(v.co[i]) - .5) < 1e-4 else 0 for i in range(3)]); d.y = 0 if v.co.y < -.49 else d.y; v.co = p + d * q + c
    bmesh.ops.split_edges(b, edges=[e for e in b.edges if e.calc_face_angle(0) > .9]); bmesh.ops.triangulate(b, faces=b.faces[:]); b.verts.index_update(); SMOOTH.update(range(len(FS), len(FS) + len(b.faces))); add([v.co for v in b.verts], [[v.index for v in f.verts] for f in b.faces], mat); b.free()
def chunk(x, y, z, s, mat):
    """Brok puin"""
    b = bmesh.new(); f = W9.uniform(.5, 1)
    for _ in range(9): p = V((W9.gauss(0, 1), W9.gauss(0, 1), W9.gauss(0, 1))).normalized() * s * W9.uniform(.7, 1); b.verts.new((x + p.x, max(y - .02, y + s * f * .55 + p.y * f), z + p.z))
    h = bmesh.ops.convex_hull(b, input=b.verts[:]); bmesh.ops.delete(b, geom=list({g for g in h['geom_interior'] + h['geom_unused'] if isinstance(g, bmesh.types.BMVert)}), context='VERTS'); bmesh.ops.recalc_face_normals(b, faces=b.faces); b.verts.index_update(); add([v.co for v in b.verts], [[v.index for v in f_.verts] for f_ in b.faces], mat); b.free()
def heap(x, z, y=0, r=1.0, n=12, mats=('conc', 'conc', 'conc', 'dark', 'hullred')):
    for k in range(n): t = W9.random() ** .7; a = W9.uniform(0, 6.283); s = (.20 - .13 * t) * W9.uniform(.6, 1.3); chunk(x + math.cos(a) * r * t, y + max(0, .16 * (1 - t * 1.6)), z + math.sin(a) * r * t, s, W9.choice(mats))
    for k in range(max(1, n // 5)): a = W9.uniform(0, 6.283); l = W9.uniform(.3, .7) * r; beam((x - math.cos(a) * l, y + .03, z - math.sin(a) * l), (x + math.cos(a) * l, y + W9.uniform(.08, .32), z + math.sin(a) * l), W9.choice((.03, .05, .3)), .03, W9.choice(('hullred', 'steel', 'hull')))
WALLKEEP = [(-6, 6.6, 9, 9.2)] + [(X - w / 2 - .4, y - .4, X + w / 2 + .4, y + h + .4) for X_, y, w, h in ((-22, 6.0, 1.5, 2.1), (-6, 10.6, 2.2, 1.3), (10, 6.0, 1.5, 2.1), (18, 10.6, 2.2, 1.3)) for X in (X_, -X_)]
ROWS = [0, 2.2, 4.5]; ROWS2 = [5, 8, 11, 14, 17, 20]
def hall():
    """Wanden van de hal: losse platen op stijlen, met een donkere holte erachter"""
    for s in (1, -1):
        z = 21 * s
        for R_ in (ROWS, ROWS2): facade(-30, 30, 0, 0, z, -s, 'wall', 2.9, R_, WALLKEEP)
        for x in range(-29, 31, 2): box(x - .06, 0, min(z + s * .06, z + s * .34), x + .06, 20, max(z + s * .06, z + s * .34), 'hullred' if x % 6 else 'steel')
        for y in (1.1, 3.3, 6.6, 9.4, 12.6, 15.4): tube((-30, y, z + s * .26), (30, y, z + s * .26), W9.uniform(.03, .08), W9.choice(('dark', 'green', 'hull')), 6, caps=False)
    for R_ in (ROWS, ROWS2): facade(-21, 21, 0, 0, -30, 1, 'wall', 2.8, R_, [(-4.2, 12.5, 4.2, 17), (-1.4, 9, 1.4, 12.5)], ax='z')
    for z in range(-20, 22, 2): box(-30.34, 0, z - .06, -30.06, 20, z + .06, 'hullred')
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
    b = s['b']; m_ = s['m']
    if m_ == 'wall' and (y1 == 21 and (x1 == -30 or z1 == -21 or z0 == 21)): # wand 40 cm naar achteren, platen ervoor
        box(x0, y0, z0, x1 - (.4 if x1 == -30 else 0), y1, z1, 'dark') if x1 == -30 else box(x0, y0, z0 if z0 != 21 else 21.4, x1, y1, z1 if z1 != -21 else -21.4, 'dark'); continue
    if m_ == 'floor': box(-30.5, y0, -21.5, x1, y1 - .1, 21.5, 'dark'); slabs(x0, z0, x1, z1, y1); continue
    if m_ == 'conc' and x1 - x0 < 1.2: pillar(*b); heap((x0 + x1) / 2 + W9.uniform(-.5, .5), z0 + (0 if z0 < 0 else z1 - z0), 0, 1.0, 9); continue
    if m_ in ('deck', 'hull') and y1 in (5, 9.5) and y1 - y0 <= .5: box(x0, y0, z0, x1, y1 - .07, z1, 'dark'); [sheet((x0, y0 + .01, z), (1, 0, 0), (0, 1, 0), (0, 0, q), x1 - x0, y1 - y0 - .03, m_, rim=False, t=0) for z, q in ((z0 - .004, -1), (z1 + .004, 1))]; plates(x0, z0, x1, z1, y1, m_); continue
    if m_ == 'hullred' and z1 - z0 == .5 and y0 < 4: # romp: kern met losse platen aan beide kanten
        box(x0, y0, z0 + .12, x1, y1, z1 - .12, 'dark')
        for z, q in ((z0 + .01, -1), (z1 - .01, 1)): facade(x0, x1, 0, 0, z, q, 'hullred', 1.7, [y0, 2.2, 4.5] if y0 < 1 else [y0, y1], [(5, 1.6, 9, 3.4)] if q < 0 and z0 < 0 else [(-9, 1.6, -5, 3.4)] if q > 0 and z0 > 0 else (), bad=1.25, out=.16)
        continue
    crate = s['m'] in ('green', 'hull', 'hullred', 'steel', 'yellow') and x1 - x0 < 6.5 and z1 - z0 < 4 and y1 - y0 < 2.8 and y1 - y0 > 1
    if crate and x1 - x0 > 4: # container: gedeukte platen om een donkere kern
        box(x0 + .14, y0, z0 + .14, x1 - .14, y1 - .05, z1 - .14, 'dark'); sheet((x0, y1, z0), (1, 0, 0), (0, 0, 1), (0, 1, 0), x1 - x0, z1 - z0, s['m'], dent=.05, rim=False)
        for z, q in ((z0, -1), (z1, 1)): facade(x0, x1, 0, 0, z, q, s['m'], 2, [y0, y1], bad=1.0, out=.14)
        for x, q in ((x0, -1), (x1, 1)): facade(z0, z1, 0, 0, x, q, s['m'], 1.2, [y0, y1], bad=.8, out=.14, ax='z')
    elif crate or (not big and y1 - y0 > .9 and s['m'] != 'steel'): dented(x0, y0, z0, x1, y1, z1, s['m'], .10 if crate else .05)
    else: box(x0, y0, z0, x1, y1, z1, s['m'], 0 if big else .05)
    if crate:
        long = x1 - x0 > 4; e = .07; m = 'dark' if s['m'] != 'dark' else 'steel'
        for x in (x0, x1):
            for z in (z0, z1): beam((x, y0, z), (x + W9.uniform(-.07, .07), y1 + .02, z + W9.uniform(-.07, .07)), e * 2, e * 2, m, bev=.02)
        for y in (y0 + .06, y1 - .04):
            for z in (z0, z1):
                k = W9.uniform(.2, .8); mid = (x0 + (x1 - x0) * k, y - (W9.uniform(0, .12) if y > y0 + .5 else 0), z + W9.uniform(-.03, .03)); beam((x0, y, z), mid, e * 1.6, e * 2, m); W9.random() < .8 and beam(mid, (x1, y, z), e * 1.6, e * 2, m)
            for x in (x0, x1): beam((x, y, z0), (x, y - W9.uniform(0, .05), z1), e * 1.6, e * 2, m)
        if long:
            for k in W9.sample(range(1, 12), 7):
                x = x0 + (x1 - x0) * k / 12
                for z in (z0, z1): box(x - .09, y0 + .15, z - .045, x + .09, y1 - .12, z + .045, s['m'])
        else:
            for z in (z0, z1): beam((x0, y0 + .1, z), (x1, y1 - .1, z), .05, .14, m, up=V((0, 0, 1)))
def edge(x0, z0, x1, z1, y, mat='yellow', h=.5): # rand langs een vloer: stukken die verbogen, verschoven of weg zijn
    a, b = V((x0, y - h / 2 + .03, z0)), V((x1, y - h / 2 + .03, z1)); L_ = (b - a).length; c = cuts(0, L_, 2.1); d = (b - a) / L_
    for p, q in zip(c, c[1:]):
        r = W9.random(); j = lambda k: V((W9.uniform(-k, k), W9.uniform(-k, k * .4), W9.uniform(-k, k))); P, Q = a + d * (p + .01), a + d * (q - .01)
        if r < .09 and h > .35: beam(P, P.lerp(Q, W9.uniform(.15, .3)) + j(.05) - V((0, .06, 0)), .14, h, mat); continue
        if r < .24: # geknakt
            m = P.lerp(Q, W9.uniform(.3, .7)) + V((0, -W9.uniform(.05, .16), 0)) + j(.06); beam(P, m, .15, h + .04, mat); beam(m, Q + j(.03), .15, h + .04, mat); continue
        beam(P + j(.016), Q + j(.016), .16, h + .06, mat if W9.random() < .93 else 'hull', bev=.02)
        if W9.random() < .5: t = P.lerp(Q, .5); beam(t - V((0, h * .5, 0)), t + V((0, h * .5, 0)), .2, .1, 'dark', up=d) # las of klem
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
hall()
# ---------- hal: pijlers, lampen, buizen, spanten
for i, x in enumerate(range(-26, 30, 8)):
    for s in (1, -1):
        z = 21 * s; box(x - .7, 5, min(z, z - s * .7), x + .7, 20, max(z, z - s * .7), 'steel', .08); beam((x, 18, z - s * .7), (x, 19.8, z - s * 4), .35, .5, 'steel')
        for y in (7, 11, 15): box(x - .85, y, min(z, z - s * .85), x + .85, y + .25, max(z, z - s * .85), 'dark')
        xx = x + 4
        if xx < 29: e = ('warm' if (i + (s > 0)) % 2 else 'cool') + {(2, 1): '~1', (5, -1): '~2'}.get((i, s), ''); tilt = (i, s) in ((3, -1), (5, -1), (1, 1)); box(xx - .32, 11.6, min(z, z - s * .22), xx + .32, 16.6, max(z, z - s * .22), 'dark', .03); beam((xx - (.5 if tilt else 0), 11.9, z - s * .25), (xx + (.3 if tilt else 0), 16.2, z - s * .25), .32, .06, 'dark', em=e, up=V((1, 0, 0)))
for s in (1, -1):
    for y, r, m in ((17.6, .32, 'green'), (18.5, .22, 'dark')): tube((-30, y, s * 20.2), (30, y, s * 20.2), r, m, 10, caps=False)
    for x in range(-28, 30, 7): box(x - .1, 17, min(s * 19.7, s * 21), x + .1, 19, max(s * 19.7, s * 21), 'steel')
    tube((-30, 3.5, s * 20.6), (30, 3.5, s * 20.6), .16, 'hullred', 8, caps=False)
    for x in range(-22, 28, 12): box(x - 1.1, 3.75, s * 17.5 - .16, x + 1.1, 3.9, s * 17.5 + .16, 'dark'); box(x - 1, 3.70, s * 17.5 - .10, x + 1, 3.75, s * 17.5 + .10, 'dark', em={(2, 1): 'warm~3', (-10, -1): 'warm~2'}.get((x, s), 'warm'))
for x in (-10, 0, 10): box(x - .8, 4.05, -.14, x + .8, 4.12, .14, 'dark', em=('orange~3' if x > 0 else 'orange') if x else 'warm')
for z in range(-10, 12, 10): box(-26.6, 3.75, z - 1.1, -26.3, 3.9, z + 1.1, 'dark'); box(-26.55, 3.7, z - 1, -26.35, 3.75, z + 1, 'dark', em='cool')
for x in range(-24, 30, 8):
    for y, h in ((18.6, .5), (16.9, .3)): box(x - .2, y, -20.6, x + .2, y + h, 20.6, 'steel')
    for k in range(10): z = -20 + k * 4; beam((x, 17 if k % 2 else 18.8, z), (x, 18.8 if k % 2 else 17, z + 4), .16, .16, 'steel')
for z in (-9, 9): box(-30, 19.1, z - .25, 30, 19.6, z + .25, 'yellow')
for x in (-20, -4, 12): # hanglampen
    for z in (-9, 9): tube((x, 16.2, z), (x, 19.2, z), .03, 'dark', 5); tube((x, 15.7, z), (x, 16.2, z), .7, 'dark', 12, .25); tube((x, 15.66, z), (x, 15.7, z), .6, 'dark', 12, em='warm~1' if (x, z) == (-4, 9) else 'warm')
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
        h = [4.4, 3.2, 5.2, 2.0, 1.2, 1.4, 3.0, 5.6, 4.2, 5.0][k if s > 0 else 9 - k]; j = lambda k: V((W9.uniform(-k, k), 0, W9.uniform(-k, k) * .5 + s * k * .3)); pts = [V((x, 3.6, s * 6.25)), V((x, 5.2, s * 6.5)), V((x, 5.2 + h * .5, s * (6.5 + h * .10))) + j(.14), V((x, 5.2 + h * .8, s * (6.5 + h * .08))) + j(.16), V((x, 5.2 + h, s * (6.5 + h * .04))) + j(.22)]
        for a, b in zip(pts, pts[1:]): k_ = 1 - .75 * max(0, a.y - 5.2) / 5.6; beam(a, b, .30 * k_, .42 * k_, 'hullred', bev=.03, up=V((1, 0, 0)))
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
# hopen puin tegen wanden en in hoeken, brokken en platen verspreid over de vloer
for x, z, r in ((-28.6, -19.6, 1.6), (28.4, -19.4, 1.5), (28.6, 19.7, 1.5), (-28.6, 16, 1.4), (-11, -20, 1.5), (13.5, -20.1, 1.3), (11, 20, 1.5), (-13.5, 20.1, 1.3), (-15.2, -6.6, 1.2), (15.2, 6.7, 1.2), (12, -7, 1.3), (-12, 7, 1.3), (28.9, 9, 1.2), (28.9, -8, 1.1), (-29.2, 9, 1.2), (0.5, 7, 1), (-1, -7, 1), (17, -10.4, 1.1), (-17, 10.4, 1.1), (-29, -4.5, 1)): heap(x, z, 0, r, 15)
for x, z in ((-24, -20.4), (6, -20.5), (28.8, -15.4), (-28.7, 14.9), (-8, 20.4), (22, 20.5), (-29.2, -7), (-29.2, 5)): heap(x, z, 5, .9, 9, ('dark', 'hull', 'conc'))
for x, z in ((-12.6, 5), (12.6, -5), (8.2, 4.9), (-13, -4.9)): heap(x, z, 5, .7, 8, ('hull', 'hullred', 'dark'))
for k in range(170): x, z = W9.uniform(-29, 29), W9.uniform(-20.5, 20.5); chunk(x, 0, z, W9.uniform(.03, .11), W9.choice(('conc', 'conc', 'dark')))
# afgescheurde platen die tegen wand en container leunen of in de hoeken liggen
for x, z, s, w in ((-27.4, -20.9, 1, 1.4), (15.8, -20.9, 1, 1.6), (-16, 20.9, -1, 1.5), (27.2, 20.9, -1, 1.3), (-13.8, -6.1, -1, 1.2), (13.4, 6.1, 1, 1.2), (2, -20.9, 1, 1.2), (-1, 20.9, -1, 1.3)):
    h = W9.uniform(1.5, 2.1); l = .55; n = V((0, l, s * h)).normalized(); sheet((x - w / 2, .02, z + s * l), (1, 0, 0), V((W9.uniform(-.12, .12), h, -s * l)).normalized(), n, w, h, W9.choice(('hull', 'wall', 'steel')), dent=.06, peel=(W9.randrange(4), .35, .9))
# losse kabels en platen onder de galerijen en aan het dak
SPARK = []
for x, z, y0, l in ((-12, -14.6, 4.3, 1.3), (9.6, 14.7, 4.3, 1.5), (18.2, -14.5, 4.3, 1.1), (-22.6, 11, 4.3, 1.4), (-3, 5.0, 4.2, .9), (4.4, -17, 4.3, .9), (-6, 12, 17, 3.2), (14, -7, 17, 3.6), (-17, 3, 17, 3.0), (22, 6, 17, 2.8), (-14, -12, 17, 3.4)):
    for q in range(3): a = W9.uniform(0, 6.28); e = l * W9.uniform(.5, 1); n = 5; p = [(x + q * .09 + math.sin(k / n * 2 + a) * .13 * k, y0 - e * k / n, z + math.cos(k / n * 2.2 + a) * .11 * k) for k in range(n + 1)]; cable(p, W9.uniform(.012, .03) * (2 if y0 > 9 else 1)); q or SPARK.append([round(c, 2) for c in p[-1]])
for x, z, w in ((-15, -14.4, 1.3), (21, 14.4, 1.4), (-27, 14.3, 1.1), (12, 14.4, 1.0)): s = 1 if z < 0 else -1; sheet((x, 4.45, z), (1, 0, 0), V((0, -.8, s * .5)).normalized(), V((0, .5, s * .8)).normalized(), w, W9.uniform(.6, .95), 'hull', dent=.06, peel=(3, .3, .8))
# geknakt dakspant en hangende buis, ruim boven de hoogste sprong
beam((-14.5, 18.4, -14), (-11.8, 14.6, -11.5), .22, .3, 'steel'); beam((10.5, 18.6, 13), (13.6, 14.9, 10.6), .22, .3, 'hullred'); tube((-8, 17.6, 19.6), (-3.4, 14.4, 18.4), .3, 'green', 9, .26); tube((8, 17.6, -19.6), (3.6, 14.6, -18.5), .3, 'green', 9, .26)
# lichtkegels: begin, twee halve assen, eind, twee halve assen, kleur, sterkte, flikkergroep (0 = brandt gewoon)
CONE = []; warm, cool, amber = (1, .66, .34), (.62, .80, 1), (1, .36, .09)
def cone(a, u, v, b, u2, v2, c, k, f=0): CONE.append([round(q, 3) for w in (a, u, v, b, u2, v2, c) for q in w] + [k, f])
for x in (-20, -4, 12):
    for z in (-9, 9): cone((x, 15.6, z), (.55, 0, 0), (0, 0, .55), (x, 5.5, z), (3.6, 0, 0), (0, 0, 3.6), warm, 1.0, 1 if (x, z) == (-4, 9) else 0)
for s in (1, -1):
    for x in range(-22, 28, 12): cone((x, 3.7, s * 17.5), (1, 0, 0), (0, 0, .12), (x, .1, s * 17.5), (1.9, 0, 0), (0, 0, 1.2), warm, 1.5, {(2, 1): 3, (-10, -1): 2}.get((x, s), 0))
    for x, y, w, h in ((-22, 6.0, 1.5, 2.1), (-6, 10.6, 2.2, 1.3), (10, 6.0, 1.5, 2.1), (18, 10.6, 2.2, 1.3)): cone((x * s, y + h / 2, s * 20.86), (w / 2, 0, 0), (0, h / 2, 0), (x * s, y + h / 2 - 2.6, s * 15.6), (w * .95, 0, 0), (0, h * .8, 0), warm, 1.5)
    for i, x in enumerate(range(-22, 30, 8)): cone((x, 14.1, s * 20.7), (.16, 0, 0), (0, 2.2, 0), (x, 13.2, s * 17.6), (1.5, 0, 0), (0, 2.9, 0), warm if (i + (s > 0)) % 2 else cool, .8, {(2, 1): 1, (5, -1): 2}.get((i, s), 0)) if x < 29 else None
for x in (-10, 0, 10): cone((x, 4.05, 0), (.8, 0, 0), (0, 0, .14), (x, .1, 0), (1.9, 0, 0), (0, 0, 1.4), amber if x else warm, 1.4, 3 if x > 0 else 0)
for z in range(-10, 12, 10): cone((-26.45, 3.7, z), (.1, 0, 0), (0, 0, 1), (-26.45, .1, z), (1.1, 0, 0), (0, 0, 1.8), cool, 1.3)
json.dump(dict(cones=CONE, sparks=SPARK), open(HERE + '/../../src/render/lamps.json', 'w'), separators=(',', ':'))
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
    if name == 'arena': me.polygons.foreach_set('use_smooth', [i in SMOOTH for i in range(len(fs))])
    a = me.attributes.new('lay', 'INT', 'FACE'); a.data.foreach_set('value', fm); e = me.attributes.new('emi', 'FLOAT_COLOR', 'FACE'); e.data.foreach_set('color', [c for q in fe for c in ((*EM[q.split('~')[0]], .5 + int(q[-1]) / 10 if '~' in q else 1) if q else (0, 0, 0, 0))]); return o
A = build('arena', STATIC); K = build('crane', CRANE); print('vlakken', len(A.data.polygons), len(K.data.polygons), flush=True)
def recull(o, stay=()):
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
        if not ok and p.index not in stay: kill.add(p.index)
    b = bmesh.new(); b.from_mesh(me); b.faces.ensure_lookup_table(); bmesh.ops.delete(b, geom=[b.faces[i] for i in kill], context='FACES'); b.to_mesh(me); b.free(); print('onzichtbaar', len(kill), 'over', len(me.polygons), flush=True)
recull(A, STAY)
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
