# Furnace Row: twee smeltovens in een donkere hal; oranje gloed van de lavagoot, koel daglicht uit het dak
ENV = (-8, 2.2, 6); WERELD = (.006, .008, .012); GLOEI = 4.5
RIJ = [0, 2.2, 4.5]; RIJ2 = [5, 8, 11, 14, 17, 20]
for s in L['solids']:
    x0, y0, z0, x1, y1, z1 = s['b']; m = s['m']
    if s['k'] == 'ramp': helling(s); continue
    if m == 'wall': continue
    if m == 'floor': box(x0, y0, z0, x1, y1 - .1, z1, 'dark'); slabs(x0 + (.65 if x0 == 3 else 0), z0, x1 - (.65 if x1 == -3 else 0), z1, y1); continue
    if m == 'dark': y0 > 10 and box(x0, y0, z0, x1, y1, z1, 'dark'); continue
    if m == 'hullred' and s['k'] == 'prism': continue
    if m == 'conc' and y1 == 4.5: pillar(*s['b']); heap((x0 + x1) / 2 + W9.uniform(-.5, .5), (z0 + z1) / 2, 0, 1.0, 8); continue
    if m == 'conc': # betonblok met happen eruit en een rode of blauwe streep
        pillar(*s['b'], bite=.11, step=.4); w = x1 - x0 < 1
        if y0 == 0: e = 'red' if x0 < 0 else 'blue'; X = x0 - .02 if x0 > 0 else x1 - .01; box(X, 1.0, z0 + .5, X + .03, 1.1, z1 - .5, 'dark', em=e)
        continue
    if m == 'deck': dek(s); continue
    kist(s)
# ---------- wanden
for s in (1, -1):
    for R_ in (RIJ, RIJ2):
        facade(-33, -3.2, 0, 0, 20 * s, -s, 'wall', 2.9, R_); facade(3.2, 33, 0, 0, 20 * s, -s, 'wall', 2.9, R_); facade(-20, 20, 0, 0, 33 * s, -s, 'wall', 2.9, R_, ax='z')
    facade(-3.2, 3.2, 0, 0, 20 * s, -s, 'hull', 2.1, [0, 2.2, 4.4], [(-1.4, .2, 1.4, 3)]); facade(-3.2, 3.2, 0, 0, 20 * s, -s, 'wall', 2.9, RIJ2)
    box(-33.5, -1, min(20.4 * s, 20.8 * s), 33.5, 20.5, max(20.4 * s, 20.8 * s), 'dark'); box(min(33.4 * s, 33.8 * s), -1, -20.5, max(33.4 * s, 33.8 * s), 20.5, 20.5, 'dark')
    for x in range(-32, 34, 2): box(x - .06, 0, min(20.06 * s, 20.34 * s), x + .06, 20, max(20.06 * s, 20.34 * s), 'hullred' if x % 6 else 'steel')
    for y, r, m in ((3.6, .16, 'hullred'), (12.6, .3, 'green'), (13.5, .2, 'dark')): tube((-33, y, s * 19.6), (33, y, s * 19.6), r, m, 9, caps=False)
    for i, x in enumerate(range(-29, 31, 7)):
        box(x - .6, 5, min(20 * s, 19.35 * s), x + .6, 20, max(20 * s, 19.35 * s), 'steel', .08); box(x - .75, 9.6, min(20 * s, 19.2 * s), x + .75, 9.9, max(20 * s, 19.2 * s), 'dark')
        if i % 2 == 0: X = x + 3.5; e = 'cool~2' if (i, s) == (4, 1) else 'cool'; box(X - .3, 10.6, min(20 * s, 19.8 * s), X + .3, 15.6, max(20 * s, 19.8 * s), 'dark', .03); box(X - .16, 10.9, min(19.8 * s, 19.76 * s), X + .16, 15.3, max(19.8 * s, 19.76 * s), 'dark', em=e); cone((X, 13.1, s * 19.7), (.16, 0, 0), (0, 2.1, 0), (X, 12.2, s * 16.6), (1.5, 0, 0), (0, 2.9, 0), cool, .8, 2 if '~' in e else 0)
# ---------- ovens: gloeiende sleuven tussen stalen ribben
for sx in (-1, 1):
    cx = 17 * sx; n = 12; P_ = [hoek(cx, 0, 7.5, k, n) for k in range(n)]; Q_ = [hoek(cx, 0, 7.15, k, n) for k in range(n)]; prisma(Q_, 0, 20, 'dark')
    for k in range(n):
        a, b = P_[k - 1], P_[k]; A_, B_ = V((a[0], 0, a[1])), V((b[0], 0, b[1])); ou = V(((a[0] + b[0]) / 2 - cx, 0, (a[1] + b[1]) / 2)).normalized(); gl = k % 3 != 1; L3 = lambda t: (A_.lerp(B_, t).x, A_.lerp(B_, t).z)
        far = (cx + ou.x * 99, ou.z * 99); rows = [.0, 2.3, 4.5, 5.0, 7.1, 9.1, 9.6, 12, 14.4, 16.8, 20]
        if gl: # twee plaatstroken met daartussen de sleuf
            gevel(L3(0), L3(.33), rows, 'hullred', 1.4, buiten=far, out=.12); gevel(L3(.67), L3(1), rows, 'hullred', 1.4, buiten=far, out=.12)
            for y0, y1 in ((.5, 1.9), (2.3, 4.1), (5.5, 7.2), (7.5, 8.8), (10, 11.8), (12.3, 14.2), (14.8, 16.6)):
                g = W9.random(); e = 'melt' if g > .12 else 'orange~3'; h0 = y0 + W9.uniform(0, .25); q = [A_.lerp(B_, t) - ou * .12 for t in (.36, .64)]; add([(q[0].x, h0, q[0].z), (q[1].x, h0, q[1].z), (q[1].x, y1, q[1].z), (q[0].x, y1, q[0].z)], [(0, 1, 2, 3) if (q[1] - q[0]).cross(V((0, 1, 0))).dot(ou) > 0 else (3, 2, 1, 0)], 'dark', e)
                for t in (.33, .5, .67): w = A_.lerp(B_, t) + ou * .02; beam((w.x, y0 - .15, w.z), (w.x, y1 + .15, w.z), .09, .09, 'steel') if t != .5 or W9.random() < .5 else None
                beam(A_.lerp(B_, .32) + V((0, y1 + .1, 0)) + ou * .03, A_.lerp(B_, .68) + V((0, y1 + .1, 0)) + ou * .03, .14, .22, 'dark')
        else: gevel(a, b, rows, W9.choice(('hullred', 'hull')), 1.9, buiten=far, out=.14)
        w = A_ + (A_ - V((cx, 0, 0))).normalized() * .08; beam((w.x, 0, w.z), (w.x, 20, w.z), .34, .34, 'steel' if k % 2 else 'hullred', bev=.03)
        for y, h in ((4.4, .3), (9.0, .25), (14.5, .35), (17, .3), (19.4, .5)): beam(A_ + ou * .12 + V((0, y, 0)), B_ + ou * .12 + V((0, y, 0)), .36, h, 'dark' if y != 14.5 else 'haz')
        r0, r1 = hoek(cx, 0, 7.5, k, n), hoek(cx, 0, 10.7, k, n); beam((r1[0], 4.5, r1[1]), (r0[0], 2.4, r0[1]), .16, .24, 'steel'); beam((r1[0], 4.5, r1[1]), (r0[0], 4.5, r0[1]), .18, .24, 'steel')
        e0, e1 = hoek(cx, 0, 10.8, k - 1, n), hoek(cx, 0, 10.8, k, n); edge(e0[0], e0[1], e1[0], e1[1], 5, 'yellow', .34)
        if (k if sx < 0 else (k + 6) % 12) <= 4 or (k if sx < 0 else (k + 6) % 12) >= 8: e0, e1 = hoek(cx, 0, 10, k - 1, n), hoek(cx, 0, 10, k, n); edge(e0[0], e0[1], e1[0], e1[1], 9.5, 'yellow', .3); beam((e1[0], 9.1, e1[1]), (r0[0], 7.4, r0[1]), .14, .2, 'steel')
        p0 = hoek(cx, 0, 8.3, k - 1, n); p1 = hoek(cx, 0, 8.3, k, n)
        W9.random() < .7 and beam(V((a[0], .25, a[1])) + ou * .25, V((b[0], .25, b[1])) + ou * .25, .5, .5, 'conc', bev=.06)
    for a in (.4, 2.6, 4.2): X, Z = cx + math.cos(a) * 7.9, math.sin(a) * 7.9; tube((X, 9.6, Z), (X, 20, Z), .38, 'green' if a < 1 else 'dark', 10, caps=False)
    t = T(cx - sx * 7.72, 15.7, 0, -sx * math.pi / 2); text('I' if sx < 0 else 'II', t, 1.5, 'yellow')
# ---------- lavagoot: wanden, gestreepte randen, bakens en gietmonden
for s in (1, -1):
    c = cuts(-20, 20, 2.3, .2)
    for a, b in zip(c, c[1:]):
        sheet((3 * s, -1.9, a + .02), (0, 0, 1), (0, 1, 0), (-s, 0, 0), b - a - .04, 1.86, W9.choice(('hull', 'hullred', 'dark')), dent=.08); W9.random() < .9 and dented(min(s * 2.9, s * 3.66), -.12, a + .03, max(s * 2.9, s * 3.66), .05, b - .03, 'haz', .03); beam((s * 2.95, -1.7, a), (s * 2.95, 0, a), .2, .24, 'dark')
    for z in (-17.5, -9, -6.4, 3.4, 8.8, 17.2): box(min(s * 4.0, s * 4.28), 0, z - .7, max(s * 4.0, s * 4.28), .08, z + .7, 'dark'); box(min(s * 4.05, s * 4.23), .08, z - .6, max(s * 4.05, s * 4.23), .11, z + .6, 'dark', em='red' if s < 0 else 'blue')
    z = 20 * s; box(-1.5, .1, min(z, z - s * 1.3), 1.5, .5, max(z, z - s * 1.3), 'hull', .05); box(-1.5, 2.6, min(z, z - s * 1.3), 1.5, 3.1, max(z, z - s * 1.3), 'hull', .05)
    for x in (-1.45, 1.45): box(x - .18, .1, min(z, z - s * 1.4), x + .18, 3.1, max(z, z - s * 1.4), 'steel', .04)
    add([(-1.25, .5, z - s * .5), (1.25, .5, z - s * .5), (1.25, 2.6, z - s * .5), (-1.25, 2.6, z - s * .5)], [(0, 1, 2, 3) if s < 0 else (3, 2, 1, 0)], 'dark', 'melt'); add([(-1, -1.4, z - s * 1.34), (1, -1.4, z - s * 1.34), (1, .5, z - s * 1.32), (-1, .5, z - s * 1.32)], [(0, 1, 2, 3) if s < 0 else (3, 2, 1, 0)], 'dark', 'melt')
for z0, z1 in ((-1.7, 1.7), (-14, -11), (11, 14)):
    for z in (z0, z1): edge(-3, z, 3, z, 0, 'yellow', .3)
    for x in (-1.5, 1.5): beam((x, -.5, z0), (x, -.5, z1), .2, .3, 'steel')
# galerijen, loopbruggen en balken
for s in (1, -1):
    edge(-29 * s, 15 * s, 33 * s, 15 * s, 5); edge(-29 * s, 10 * s, -29 * s, 15 * s, 5) if 0 else None; edge(29 * s, 15 * s, 29 * s, 10 * s, 5) if 0 else None
    edge(-3, 15 * s, 3, 15 * s, 9.5, 'haz', .4); edge(-3 * s, 20 * s, -3 * s, 15 * s, 9.5, 'yellow', .3); edge(-3 * s, 17.5 * s, -18.5 * s, 17.5 * s, 9.5, 'yellow', .3); edge(-3 * s, 15 * s, -15.5 * s, 15 * s, 9.5, 'yellow', .3)
    for x in (-18.5, -15.5): edge(x * s, -15 * s, x * s, -10.7 * s, 5, 'yellow', .3); edge(x * s, 15 * s, x * s, 10.7 * s, 5, 'yellow', .3); edge(-x * s, -15 * s, -x * s, -9.9 * s, 9.5, 'yellow', .3)
    for z in (6.3, 8.7): edge(-10.2, z * s, 10.2, z * s, 5, 'yellow', .3)
    for x in range(-31, 33, 4): box(x - .15, 4.05, min(15.2 * s, 20 * s), x + .15, 4.5, max(15.2 * s, 20 * s), 'steel')
    for x in (-8, -3, 3, 8): beam((x, 4.6, 6.2 * s), (x, 4.6, 8.8 * s), .2, .25, 'steel')
    for x in (4, 9, 14): beam((-x * s, 9.1, 15 * s), (-x * s, 6.8, 20 * s), .18, .26, 'steel')
    for x in (-6, 6): beam((x, 4.6, 7.5 * s), (x * .5, 8.9, 15.4 * s), .1, .1, 'dark') if 0 else None
# ---------- dak: spanten, lichtstraten met koel licht, kettingen
for x in range(-28, 32, 8):
    for y, h in ((19.2, .5), (17.2, .3)): box(x - .2, y, -20, x + .2, y + h, 20, 'steel')
    for k in range(10): z = -20 + k * 4; beam((x, 17.3 if k % 2 else 19.3, z), (x, 19.3 if k % 2 else 17.3, z + 4), .16, .16, 'steel')
for x in (-24, 0, 24):
    for z in (-12, 0, 12):
        f = {(-24, 12): 1, (24, 0): 3}.get((x, z), 0); box(x - 1.3, 19.75, z - 3, x + 1.3, 19.95, z + 3, 'dark'); [box(x + q - .5, 19.7, z - 2.8, x + q + .5, 19.75, z + 2.8, 'dark', em='cool' + (f'~{f}' if f else '')) for q in (-.65, .65)]
        cone((x, 19.6, z), (1.2, 0, 0), (0, 0, 2.7), (x, 5.5, z), (3.4, 0, 0), (0, 0, 5), (.5, .72, 1), .75, f)
        licht('AREA', (x, 19.5, z), (x, 0, z), 2300 if x else 1500, (.50, .72, 1), 2.4, 5.4, 120)
for x, z in ((-5, -5), (6, 9), (-9, 13), (10, -12)): cable([(x + math.sin(k) * .05, 19 - k * 1.1, z) for k in range(8)], .05); beam((x, 11.2, z), (x + .3, 10.7, z), .2, .2, 'yellow')
# ---------- lampen en licht
for s in (1, -1):
    for x in (-26, -9, 9, 26): f = {(26, 1): 1, (-9, -1): 2}.get((x, s), 0); box(x - 1.1, 4.0, 17.5 * s - .16, x + 1.1, 4.15, 17.5 * s + .16, 'dark'); box(x - 1, 3.95, 17.5 * s - .1, x + 1, 4.0, 17.5 * s + .1, 'dark', em='warm' + (f'~{f}' if f else '')); cone((x, 3.95, 17.5 * s), (1, 0, 0), (0, 0, .12), (x, .1, 17.5 * s), (1.9, 0, 0), (0, 0, 1.2), warm, 1.5, f); licht('AREA', (x, 3.85, 17.5 * s), (x, 0, 17.5 * s), 300 if f else 430, (1, .66, .34), 1.6, .4)
    lamp(31 * s, 0, 2 * s, math.pi if s > 0 else 0, warm, 'warm', k=420, f=3 if s > 0 else 0); lamp(-27.6 * s, 5, -19.3 * s, math.pi / 2 if s > 0 else -math.pi / 2, warm, 'warm', 3, 320); lamp(12.6 * s, 5, -19.3 * s, math.pi / 2 if s > 0 else -math.pi / 2, cool, 'cool', 3, 320)
    licht('AREA', (0, 2.6, 18 * s), (0, 0, 0), 900, (1, .42, .10), 2.2)
for sx in (-1, 1): # gloed van de sleuven de hal in
    for a in range(0, 12):
        if a % 3 == 1: continue
        t = a * math.pi / 6
        for y, k in ((2.4, 250), (7.2, 260), (12.4, 380)): licht('AREA', (17 * sx + math.cos(t) * 7.9, y, math.sin(t) * 7.9), (17 * sx + math.cos(t) * 12, y - .6, math.sin(t) * 12), k, (1, .44, .12), .7, 2.4)
# ---------- puin, slakken, platen en kabels
for x, z in ((-20, 9.6), (22, -9.2), (-9, -2.6), (9.4, 2.4), (-31.6, -16.8), (31.4, 16.2), (-5, 18.6), (5.4, -18.4), (-26, 10), (27, -8.2), (13.5, 12.2), (-13, -12.6)): heap(x, z, 0, 1.2, 12)
for x, z, y in ((-22, 18.6, 5), (21, -18.9, 5), (-8, 18.8, 5), (30.4, -18.8, 5), (16.8, -15.6, 9.5), (-16.8, 15.6, 9.5)): heap(x, z, y, .8, 8, ('dark', 'hull', 'conc'))
for k in range(190): x, z = W9.uniform(3.8, 32) * W9.choice((-1, 1)), W9.uniform(-19.5, 19.5); math.hypot(abs(x) - 17, z) > 8 and chunk(x, 0, z, W9.uniform(.03, .11), W9.choice(('conc', 'conc', 'dark', 'hullred')))
for x, z, s, w in ((-20, -19.9, 1, 1.5), (13, -19.9, 1, 1.4), (-14, 19.9, -1, 1.5), (21, 19.9, -1, 1.6), (-32, -19.9, 1, 1.2)): h = W9.uniform(1.5, 2.1); l = .55; n_ = V((0, l, s * h)).normalized(); sheet((x - w / 2, .02, z + s * l), (1, 0, 0), V((W9.uniform(-.12, .12), h, -s * l)).normalized(), n_, w, h, W9.choice(('hull', 'wall', 'steel')), dent=.06, peel=(W9.randrange(4), .35, .9))
for x, y, z, l in ((-12, 4.4, 15.4, 1.4), (14, 4.4, -15.4, 1.3), (-7.2, 4.5, 3.4, 1.3), (7.2, 4.5, -4, 1.4), (-27.2, 4.5, 3, 1.3), (22, 17, 10, 3.4), (-20, 17, -12, 3.2), (4, 17, 5, 2.8), (27, 4.4, 16, 1.2)): bundel(x, y, z, l)
punten()
klaar() # ---------- gietpan die over de goot rijdt
x0, y0, z0, x1, y1, z1 = L['crane']['box']; box(x0, y0, z0, x1, y1 - .02, z1, 'deck', .03)
for s in (1, -1): beam((x0, y1 - .12, s * 1.95), (x1, y1 - .12, s * 1.95), .14, .36, 'haz'); beam((s * 2.15, y1 - .12, z0), (s * 2.15, y1 - .12, z1), .14, .36, 'haz'); [tube((s * 1.9, y1, q * 1.8), (s * .5, 16.9, q * .5), .05, 'dark', 6, caps=False) for q in (1, -1)]
box(-.9, 16.6, -.9, .9, 17.2, .9, 'yellow', .06); tube((0, 9.2, 0), (0, 8.1, 0), 1.3, 'hullred', 10, .8); tube((0, 8.14, 0), (0, 8.08, 0), .6, 'dark', 10, em='melt')
