# arena.py <map> : maakt een map uit level/<map>.json plus aankleding uit maps/<map>.py, met twee UV-lagen (tegels en lichtkaart)
import bpy, bmesh, json, math, random, sys, numpy as np
from mathutils import Vector as V, Matrix, noise as NZ
from mathutils.bvhtree import BVHTree
HERE = __file__.rsplit('/', 1)[0]; sys.path.insert(0, HERE)
bpy.ops.wm.read_factory_settings(use_empty=True); S = bpy.context.scene; C = S.collection; R = random.Random(9)
MAP = sys.argv[1]; L = json.load(open(f'{HERE}/../../level/{MAP}.json')); OUT = f'/tmp/out/{MAP}/'; import os; os.makedirs(OUT, exist_ok=True)
LAYERS = ['floor', 'deck', 'wall', 'steel', 'dark', 'hull', 'hullred', 'yellow', 'conc', 'green', 'haz']
SCALE = dict(floor=.16, deck=.45, wall=.14, steel=.22, dark=.25, hull=.16, hullred=.16, yellow=.2, conc=.14, green=.25, haz=.25)
EM = dict(warm=(1, .60, .28), cool=(.72, .88, 1), pad=(.6, 1, .8), orange=(1, .32, .05), red=(1, .06, .03), shard=(1, .3, .03), comet=(1, .05, .03), longwave=(.05, .55, 1), cascade=(1, .08, .36), payload=(.9, .72, .05), tether=(.32, .12, 1), geode=(.05, .85, .16), singularity=(1, .48, .06), window=(1, .62, .30), health=(.12, .9, .35), mega=(.12, .9, .35), armor=(.75, .85, 1), bigarmor=(.75, .85, 1), sign=(1, .55, .15), melt=(1, .46, .10), blue=(.10, .42, 1), tox=(.16, 1, .22), white=(.85, .93, 1))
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
def near_(y, a, b, p, q, m=0): return any(abs(Y - y) < 1 and a - (m or R_) < X < b + (m or R_) and p - (m or R_) < Z < q + (m or R_) for X, Y, Z, R_ in KEEP)
def plate_cell(a, b, p, q, y, mat):
    r = W9.random(); g = W9.uniform(.003, .007); near = near_(y, a, b, p, q); m = mat if W9.random() < .86 else W9.choice(('steel', 'hull', 'dark'))
    if r < .27 and not near: under((a, y, p), (1, 0, 0), (0, 0, 1), (0, 1, 0), b - a, q - p, .065, W9.choice(('hull', 'steel')))
    if r < .05 and not near: return
    A = ((a + g, y - W9.uniform(0, .005), p + g), (1, 0, 0), (0, 0, 1), (0, 1, 0), b - a - 2 * g, q - p - 2 * g, m)
    if r < .13 and not near: sheet(*A, hole=W9.randint(1, 3), dent=.03, rim=True, cell=.7)
    elif r < .27 and not near: sheet(*A, peel=(W9.randrange(4), W9.uniform(.05, .13), 1.4), t=.02)
    else: sheet(*A, rim=False)
def plates(x0, z0, x1, z1, y, mat, step=2.4):
    """Vloerplaten met naden, af en toe een plaat weg of een hoek los (hooguit 7 cm, dus je loopt er gewoon over)"""
    lg = x1 - x0 >= z1 - z0; A0, A1, B0, B1 = (z0, z1, x0, x1) if lg else (x0, x1, z0, z1)
    for a_, b_ in zip(*(lambda c: (c, c[1:]))(cuts(A0, A1, step, .2))):
        for p_, q_ in zip(*(lambda c: (c, c[1:]))(cuts(B0, B1, step * 1.7, .42))):
            plate_cell(*((p_, q_, a_, b_) if lg else (a_, b_, p_, q_)), y, mat)
def slab_cell(a, b, p, q, y, mat=None):
    g = .005; a_, b_, p_, q_ = a + g, b - g, p + g, q - g; near = near_(y, a, b, p, q, 1)
    if W9.random() > (.2 if near else .55): h = y - W9.uniform(0, .004); add([(a_, h, p_), (a_, h, q_), (b_, h, q_), (b_, h, p_)], [(0, 1, 2, 3)], 'floor'); return
    under((a, y, p), (1, 0, 0), (0, 0, 1), (0, 1, 0), b - a, q - p, .085, 'conc'); [chunk(W9.uniform(a, b), y - .085, W9.uniform(p, q), W9.uniform(.03, .08), 'conc') for _ in range(14)]
    E = []; c0 = [(a_, p_), (a_, q_), (b_, q_), (b_, p_)] # punten rond de rand, daarna scherven naar een breukpunt
    for (X0, Z0), (X1, Z1) in zip(c0, c0[1:] + c0[:1]): E.append((X0, Z0)); [E.append((X0 + (X1 - X0) * t, Z0 + (Z1 - Z0) * t)) for t in sorted(W9.uniform(.2, .8) for _ in range(W9.randint(1, 3)))]
    mx, mz = W9.uniform(a_ + 1, b_ - 1), W9.uniform(p_ + 1, q_ - 1); hub = [(mx + math.cos(t) * W9.uniform(.2, .6), mz + math.sin(t) * W9.uniform(.2, .6)) for t in [math.atan2(e[1] - mz, e[0] - mx) for e in E]]
    for i in range(len(E)):
        j = (i + 1) % len(E); pc = [E[i], E[j], hub[j], hub[i]]; kx, kz = sum(c[0] for c in pc) / 4, sum(c[1] for c in pc) / 4; tx, tz = W9.uniform(-.009, .009), W9.uniform(-.009, .009); d = W9.choice((.0, .004, .012, .03, .055))
        if W9.random() < .08: continue
        pp = [(kx + (c[0] - kx) * .985, min(y + .015, y - d + (c[0] - kx) * tx + (c[1] - kz) * tz), kz + (c[1] - kz) * .985) for c in pc]; ar = sum(pc[k][0] * pc[(k + 1) % 4][1] - pc[(k + 1) % 4][0] * pc[k][1] for k in range(4)); f = (0, 1, 2, 3) if ar < 0 else (3, 2, 1, 0); add(pp, [f], 'floor')
        add([p_2 for p_2 in pp] + [(p_2[0], y - .1, p_2[2]) for p_2 in pp], [((k + 1) % 4, k, k + 4, (k + 1) % 4 + 4) if ar < 0 else (k, (k + 1) % 4, (k + 1) % 4 + 4, k + 4) for k in range(4)], 'conc')
def slabs(x0, z0, x1, z1, y, step=4):
    """Betonvloer: grote tegels, een deel gebarsten in scherven die scheef liggen"""
    cx = cuts(x0, x1, 6.5, .25)
    for a, b in zip(cx, cx[1:]):
        cz = cuts(z0, z1, 6.0, .4)
        for p, q in zip(cz, cz[1:]): slab_cell(a, b, p, q, y)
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
def edge(x0, z0, x1, z1, y, mat='yellow', h=.5): # rand langs een vloer: stukken die verbogen, verschoven of weg zijn
    a, b = V((x0, y - h / 2 + .03, z0)), V((x1, y - h / 2 + .03, z1)); L_ = (b - a).length; c = cuts(0, L_, 2.1); d = (b - a) / L_
    for p, q in zip(c, c[1:]):
        r = W9.random(); j = lambda k: V((W9.uniform(-k, k), W9.uniform(-k, k * .4), W9.uniform(-k, k))); P, Q = a + d * (p + .01), a + d * (q - .01)
        if r < .09 and h > .35: beam(P, P.lerp(Q, W9.uniform(.15, .3)) + j(.05) - V((0, .06, 0)), .14, h, mat); continue
        if r < .24: # geknakt
            m = P.lerp(Q, W9.uniform(.3, .7)) + V((0, -W9.uniform(.05, .16), 0)) + j(.06); beam(P, m, .15, h + .04, mat); beam(m, Q + j(.03), .15, h + .04, mat); continue
        beam(P + j(.016), Q + j(.016), .16, h + .06, mat if W9.random() < .93 else 'hull', bev=.02)
        if W9.random() < .5: t = P.lerp(Q, .5); beam(t - V((0, h * .5, 0)), t + V((0, h * .5, 0)), .2, .1, 'dark', up=d) # las of klem
def T(x, y, z, yaw): return Matrix.Translation((x, y, z)) @ Matrix.Rotation(yaw, 4, 'Y')
def cable(pts, r=.045, m='dark'):
    for a, b in zip(pts, pts[1:]): tube(a, b, r, m, 6, caps=False)
SPARK, CONE = [], []; warm, cool, amber = (1, .66, .34), (.62, .80, 1), (1, .36, .09)
def cone(a, u, v, b, u2, v2, c, k, f=0): CONE.append([round(q, 3) for w in (a, u, v, b, u2, v2, c) for q in w] + [k, f])
# ---------- vrije vormen: achthoeken, schuine wanden, leuningen, lampen
STATIC = None; LICHT = []
def klaar():
    """Sluit het vaste deel af; alles hierna hoort bij de kraan of lift"""
    global VS, FS, FM, FE, STATIC; STATIC = (VS, FS, FM, FE); VS, FS, FM, FE = [], [], [], []
def licht(kind, p, to, k, c, size=1, sy=None, spread=180): LICHT.append([kind, list(p), list(to), k, list(c), size, sy, spread])
def area(p): return sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p))) / 2
def clip(p, x0, z0, x1, z1):
    for ax, lim, s in ((0, x0, 1), (0, x1, -1), (1, z0, 1), (1, z1, -1)):
        o = []
        for a, b in zip(p, p[1:] + p[:1]):
            da, db = (a[ax] - lim) * s, (b[ax] - lim) * s
            if da >= 0: o.append(a)
            if da * db < 0: t = da / (da - db); o.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t))
        p = o
        if len(p) < 3: return []
    return p
def flat(p, y, mat, em=None): add([(x, y, z) for x, z in p], [list(range(len(p)))[::-1 if area(p) > 0 else 1]], mat, em)
def binnen(p, x, z, m=.02):
    s = 1 if area(p) > 0 else -1; return all(((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) * s / math.hypot(b[0] - a[0], b[1] - a[1]) > m for a, b in zip(p, p[1:] + p[:1]))
def vloer(p, y, mat, beton=False, step=2.4):
    """Platen of betontegels over een bolle plattegrond; randstukken worden op maat gesneden"""
    p = [tuple(q) for q in p]; X, Z = [q[0] for q in p], [q[1] for q in p]; cx = cuts(min(X), max(X), 5 if beton else step * 1.5, .2)
    for a, b in zip(cx, cx[1:]):
        cz = cuts(min(Z), max(Z), 4.6 if beton else step, .3)
        for c, d in zip(cz, cz[1:]):
            if all(binnen(p, x, z) for x in (a, b) for z in (c, d)): slab_cell(a, b, c, d, y) if beton else plate_cell(a, b, c, d, y, mat); continue
            q = clip(p, a + .004, c + .004, b - .004, d - .004)
            if len(q) > 2 and abs(area(q)) > .003: flat(q, y - W9.uniform(0, .006), mat if W9.random() < .88 or beton else W9.choice(('steel', 'hull', 'dark')))
def patch(a, b, c, d, nu, nv, mat, dent=0, out=None):
    """Gebogen vlak tussen vier hoeken met deuken naar binnen; out wijst naar buiten"""
    a, b, c, d = map(V, (a, b, c, d)); n = (b - a).cross(d - a).normalized(); out = V(out) if out else n; fl = n.dot(out) < 0; n = -n if fl else n; sd = V((W9.uniform(0, 90),) * 3); g = []
    for i in range(nu + 1):
        for j in range(nv + 1): u, v = i / nu, j / nv; q = a.lerp(b, u).lerp(d.lerp(c, u), v); g.append(q - n * dent * max(0, NZ.noise(q * .8 + sd) + .15) * 1.6)
    fs = []
    for i in range(nu):
        for j in range(nv): k = i * (nv + 1) + j; fs.append([k, k + nv + 1, k + nv + 2, k + 1][::-1 if fl else 1])
    if dent: SMOOTH.update(range(len(FS), len(FS) + len(fs)))
    add(g, fs, mat)
def prisma(p, y0, y1, mat, em=None, bev=0):
    n = len(p); solid([(x, y, z) for y in (y0, y1) for x, z in p], [tuple(range(n)), tuple(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)], mat, em, bev)
def gevel(a, b, rows, mat, step=2, buiten=(0, 0), avoid=(), **k):
    """Losse wandplaten van a naar b (x, z); de voorkant kijkt naar het punt buiten"""
    L_ = math.hypot(b[0] - a[0], b[1] - a[1]); u = V(((b[0] - a[0]) / L_, 0, (b[1] - a[1]) / L_)); n = V((-u.z, 0, u.x)); m = ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); n = n if (buiten[0] - m[0]) * n.x + (buiten[1] - m[1]) * n.z > 0 else -n
    c = cuts(0, L_, step)
    for y0, y1 in zip(rows, rows[1:]):
        for p, q in zip(c, c[1:]): worn(V((a[0], y0, a[1])) + u * p, u, (0, 1, 0), n, q - p, y1 - y0, mat, keep=any(p < X1 and q > X0 and y0 < Y1 and y1 > Y0 for X0, Y0, X1, Y1 in avoid), **k)
def reling(s):
    """Geel hek: staanders met twee stangen, hier en daar verbogen of weg"""
    p = s['p']; y = s['b'][1]; A_, B_ = (V(((p[0][0] + p[1][0]) / 2, y, (p[0][1] + p[1][1]) / 2)), V(((p[2][0] + p[3][0]) / 2, y, (p[2][1] + p[3][1]) / 2))); n = max(2, round((B_ - A_).length / 1.4)); top = []
    for i in range(n + 1): q = A_.lerp(B_, i / n); t = q + V((W9.uniform(-.07, .07), 1.05 - (W9.uniform(.1, .3) if W9.random() < .15 else 0), W9.uniform(-.07, .07))); tube(q, t, .032, 'yellow', 6, caps=False); top.append((q, t))
    for (q0, t0), (q1, t1) in zip(top, top[1:]):
        if W9.random() < .88: tube(t0, t1, .034, 'yellow', 6, caps=False)
        if W9.random() < .8: tube(q0.lerp(t0, .5), q1.lerp(t1, .5 + W9.uniform(-.12, .05)), .024, 'yellow', 5, caps=False)
def helling(s):
    x0, y0, z0, x1, y1, z1 = s['b']; d = s['dir']; ax = 0 if d[1] == 'x' else 2; P = [(x, y0, z) for x in (x0, x1) for z in (z0, z1)]; hi = (lambda p: p[ax] == (x1 if ax == 0 else z1)) if d[0] == '+' else (lambda p: p[ax] == (x0 if ax == 0 else z0))
    top = [(p[0], y1, p[2]) for p in P if hi(p)]; lo = [p for p in P if not hi(p)]; bt = [p for p in P if hi(p)]; solid(lo + bt + top, [(0, 1, 3, 2), (0, 1, 5, 4), (2, 3, 5, 4), (0, 2, 4), (1, 3, 5)], s['m'])
    for q in (0, 1): a, b = V(lo[q]), V(top[q]); o = V((0, .03, 0)); beam(a + o, b + o, .16, .16, 'yellow')
    l = (V(top[0]) - V(lo[0])).length
    for k in range(1, int(l / .9)): beam(V(lo[0]).lerp(V(top[0]), k * .9 / l), V(lo[1]).lerp(V(top[1]), k * .9 / l), .10, .05, 'steel')
def kist(s):
    """Kist of container: gedeukt, met een verbogen raamwerk"""
    x0, y0, z0, x1, y1, z1 = s['b']; m = s['m']; lang = max(x1 - x0, z1 - z0) > 3.4; e = .07; f = 'dark'
    if lang:
        box(x0 + .14, y0, z0 + .14, x1 - .14, y1 - .05, z1 - .14, 'dark'); sheet((x0, y1, z0), (1, 0, 0), (0, 0, 1), (0, 1, 0), x1 - x0, z1 - z0, m, dent=.05, rim=False)
        for z, q in ((z0, -1), (z1, 1)): facade(x0, x1, 0, 0, z, q, m, 1.7, [y0, y1], bad=1.0, out=.14)
        for x, q in ((x0, -1), (x1, 1)): facade(z0, z1, 0, 0, x, q, m, 1.5, [y0, y1], bad=.8, out=.14, ax='z')
    else: dented(x0, y0, z0, x1, y1, z1, m, .10)
    for x in (x0, x1):
        for z in (z0, z1): beam((x, y0, z), (x + W9.uniform(-.05, .05), y1 + .02, z + W9.uniform(-.05, .05)), e * 2, e * 2, f, bev=.02)
    for y in (y0 + .06, y1 - .04):
        for z in (z0, z1): k = W9.uniform(.2, .8); mi = (x0 + (x1 - x0) * k, y - (W9.uniform(0, .1) if y > y0 + .5 else 0), z + W9.uniform(-.03, .03)); beam((x0, y, z), mi, e * 1.6, e * 2, f); W9.random() < .85 and beam(mi, (x1, y, z), e * 1.6, e * 2, f)
        for x in (x0, x1): beam((x, y, z0), (x, y - W9.uniform(0, .05), z1), e * 1.6, e * 2, f)
    if not lang and W9.random() < .7:
        for z in (z0, z1): beam((x0, y0 + .1, z), (x1, y1 - .1, z), .05, .14, f, up=V((0, 0, 1)))
def dek(s, randen=True):
    """Dunne vloer: donkere kern met losse platen erop en platen langs de zijkant"""
    x0, y0, z0, x1, y1, z1 = s['b']; m = s['m']
    if s['k'] == 'prism':
        p = s['p']; prisma(p, y0, y1 - .07, 'dark'); vloer(p, y1, m); cx, cz = sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p)
        for a, b in zip(p, p[1:] + p[:1]): patch((a[0], y0, a[1]), (b[0], y0, b[1]), (b[0], y1 - .02, b[1]), (a[0], y1 - .02, a[1]), 1, 1, m, out=((a[0] + b[0]) / 2 - cx, 0, (a[1] + b[1]) / 2 - cz))
        return
    box(x0, y0, z0, x1, y1 - .07, z1, 'dark')
    for z, q in ((z0 - .004, -1), (z1 + .004, 1)): sheet((x0, y0 + .01, z), (1, 0, 0), (0, 1, 0), (0, 0, q), x1 - x0, y1 - y0 - .03, m, rim=False, t=0)
    for x, q in ((x0 - .004, -1), (x1 + .004, 1)): sheet((x, y0 + .01, z0), (0, 0, 1), (0, 1, 0), (q, 0, 0), z1 - z0, y1 - y0 - .03, m, rim=False, t=0)
    plates(x0, z0, x1, z1, y1, m)
def lamp(x, y, z, a, c, em, h=3.3, k=260, f=0):
    """Lantaarnpaal met een arm in richting a; licht en lichtkegel horen erbij"""
    dx, dz = math.cos(a), math.sin(a); q = (x + dx * .95, y + h, z + dz * .95); tube((x, y, z), (x + W9.uniform(-.06, .06), y + h + .1, z), .07, 'steel', 8, .05); box(x - .16, y, z - .16, x + .16, y + .12, z + .16, 'dark'); beam((x, y + h + .05, z), q, .09, .09, 'steel')
    tube((q[0], q[1] - .1, q[2]), (q[0], q[1] + .08, q[2]), .26, 'dark', 10, .12); tube((q[0], q[1] - .125, q[2]), (q[0], q[1] - .1, q[2]), .21, 'dark', 10, em=em + (f'~{f}' if f else '')); cone((q[0], q[1] - .12, q[2]), (.2, 0, 0), (0, 0, .2), (q[0], y + .1, q[2]), (1.7, 0, 0), (0, 0, 1.7), c, 1.5, f); licht('AREA', (q[0], q[1] - .15, q[2]), (q[0], y, q[2]), k * (.65 if f else 1), c, .4, None, 130)
def bundel(x, y0, z, l, n=3):
    """Gescheurde kabels die vonken"""
    for q in range(n): a = W9.uniform(0, 6.28); e = l * W9.uniform(.5, 1); p = [(x + q * .09 + math.sin(k / 5 * 2 + a) * .13 * k, y0 - e * k / 5, z + math.cos(k / 5 * 2.2 + a) * .11 * k) for k in range(6)]; cable(p, W9.uniform(.012, .03)); q or SPARK.append([round(c, 2) for c in p[-1]])
def hoek(cx, cz, r, k, n): a = (k + .5) * 2 * math.pi / n; R_ = r / math.cos(math.pi / n); return (cx + math.cos(a) * R_, cz + math.sin(a) * R_)
def punten():
    """Springplaten en schijven onder de voorwerpen"""
    for q in L['pads']:
        x, y, z = q['p']; tube((x, y, z), (x, y + .14, z), 1.15, 'dark', 12, 1.05); tube((x, y + .14, z), (x, y + .17, z), .95, 'dark', 12, em='pad'); tube((x, y + .16, z), (x, y + .21, z), .74, 'steel', 12)
        for a in (0, 2.094, 4.189): beam((x + math.cos(a) * .15, y + .22, z + math.sin(a) * .15), (x + math.cos(a) * .6, y + .22, z + math.sin(a) * .6), .12, .02, 'dark', em='pad')
    for it in L['items']:
        x, y, z = it['p']; r = .42 if it['t'] in ('health', 'armor') else .95 if it['t'] == 'singularity' else .62; tube((x, y, z), (x, y + .05, z), r, 'dark', 14, r * .93); tube((x, y + .045, z), (x, y + .058, z), r * .82, 'dark', 14, em=it['t']); tube((x, y + .05, z), (x, y + .065, z), r * .70, 'steel', 14)
exec(compile(open(f'{HERE}/maps/{MAP}.py').read(), MAP + '.py', 'exec'))
if STATIC is None: klaar()
PUB = f'{HERE}/../../public/a/{MAP}/'; os.makedirs(PUB, exist_ok=True); json.dump(dict(cones=CONE, sparks=SPARK), open(PUB + 'lamps.json', 'w'), separators=(',', ':')); json.dump(dict(licht=LICHT, wereld=globals().get('WERELD', (.006, .008, .013)), gloei=globals().get('GLOEI', 9), env=globals().get('ENV', (-4, 7.4, -9))), open(OUT + 'licht.json', 'w'))
CRANE = (VS, FS, FM, FE)
# ---------- naar Blender
def conv(p): return V((p[0], -p[2], p[1]))
def build(name, D):
    vs, fs, fm, fe = D; me = bpy.data.meshes.new(name); me.from_pydata([conv(v) for v in vs], [], fs); o = bpy.data.objects.new(name, me); C.objects.link(o); o['x'] = 1
    if name == 'arena': me.polygons.foreach_set('use_smooth', [i in SMOOTH for i in range(len(fs))])
    a = me.attributes.new('lay', 'INT', 'FACE'); a.data.foreach_set('value', fm); e = me.attributes.new('emi', 'FLOAT_COLOR', 'FACE'); e.data.foreach_set('color', [c for q in fe for c in ((*EM[q.split('~')[0]], .5 + int(q[-1]) / 10 if '~' in q else 1) if q else (0, 0, 0, 0))]); return o
A = build('arena', STATIC); K = build('crane', CRANE) if CRANE[0] else None; print('vlakken', len(A.data.polygons), len(K.data.polygons) if K else 0, flush=True)
def recull(o, stay=()):
    """Weg met vlakken die vanaf geen enkele speelplek te zien zijn."""
    me = o.data; t = BVHTree.FromPolygons([v.co[:] for v in me.vertices], [p.vertices[:] for p in me.polygons]); rr = random.Random(3); nav = json.load(open(f'/tmp/{MAP}-plekken.json')); pts = []
    for p in rr.sample(nav, min(len(nav), 300)): pts.append(conv((p[0] + rr.uniform(-.6, .6), p[1] + rr.choice((.4, 1.7, 1.7, 3.2)), p[2] + rr.uniform(-.6, .6))))
    for q in L['pads']: pts += [conv([(q['p'][k] + q['to'][k]) / 2 if k != 1 else q['apex'] for k in range(3)])]
    for q in L.get('winds', []): pts += [conv((0, y, 0)) for y in (3, 7, 11, 13.5)]
    pts += [conv((rr.uniform(-9, 9), rr.uniform(3, 14), rr.uniform(-9, 9))) for _ in range(40)]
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
uv0(A); K and uv0(K)
u = A.data.uv_layers.new(name='LM'); A.data.uv_layers.active = u; bpy.context.view_layer.objects.active = A; A.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(50), island_margin=.0006, area_weight=0, scale_to_bounds=False); bpy.ops.uv.average_islands_scale(); bpy.ops.uv.pack_islands(margin=.0009, rotate=True, shape_method='AABB'); bpy.ops.object.mode_set(mode='OBJECT')
import numpy as np
q = np.empty(len(A.data.loops) * 2, 'f4'); A.data.uv_layers['LM'].data.foreach_get('uv', q); print('LM bereik', q.min(), q.max(), 'driehoeken', sum(len(p.vertices) - 2 for p in A.data.polygons))
bpy.ops.wm.save_as_mainfile(filepath=OUT + 'arena.blend')
