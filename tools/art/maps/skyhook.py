# Skyhook: drie platforms rond een ruimtelift in hard wit zonlicht, met blauw licht op de lift
ENV = (0, 4, 15); WERELD = (.010, .012, .018); N8 = 8
PLAT = [((0, 20), 13, 0, 'red', 5.2), ((0, -29), 12, 0, 'orange', 5), ((-26, -5), 10, 5, 'white', 4), ((27, -4), 10, 9.5, 'blue', 4.4), ((-27, 17), 8, 0, 'warm', 4), ((27, 20), 8, 5, 'red', 4), ((-20, 33), 5, 9.5, 'blue', 2.8),
    ((-19, -24.5), 3.4, 5, 'warm', 1.7), ((19, -27), 3.4, 5, 'warm', 1.7), ((-3.4, 31.5), 3.4, 9.5, 'blue', 1.5), ((10.8, 31.5), 3.4, 9.5, 'blue', 1.5)]
def rand(s): x0, y0, z0, x1, y1, z1 = s['b']; return x0, y0, z0, x1, y1, z1
for s in L['solids']:
    x0, y0, z0, x1, y1, z1 = s['b']; m = s['m']
    if m == 'rail': reling(s); continue
    if s['k'] == 'ramp': helling(s); continue
    if m == 'steel' and y1 > 20: # liftpoten: kokerbalk met klinkplaten en blauwe lichtstrepen
        box(*s['b'], m, .05); cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
        for y in range(-12, 34, 4): box(x0 - .07, y, z0 - .07, x1 + .07, y + .35, z1 + .07, 'dark')
        for y in (1.6, 6.4, 11.4, 16, 21, 26): X = x1 + .01 if cx > 0 else x0 - .05; f = {(1.6, True, True): '~2', (11.4, False, True): '~1'}.get((y, cx > 0, cz > 0), ''); box(X, y, cz - .07, X + .04, y + 1.7, cz + .07, 'dark', em='blue' + f); Z = z1 + .01 if cz > 0 else z0 - .05; box(cx - .07, y, Z, cx + .07, y + 1.7, Z + .04, 'dark', em='blue' + f)
        continue
    if m == 'hull' and y0 == 4: # wrak van een vrachtmodule
        box(x0 + .1, y0, z0 + .1, x1 - .1, y1 - .07, z1 - .1, 'dark'); plates(x0, z0, x1, z1, y1, 'hull')
        for a, b, in (((x0, z0), (x1, z0)), ((x1, z0), (x1, z1)), ((x1, z1), (x0, z1)), ((x0, z1), (x0, z0))): gevel(a, b, [y0 - .1, y1 - .02], 'hullred', 1.6, buiten=((a[0] + b[0]) * 5, -28 + ((a[1] + b[1]) / 2 + 28) * 9), out=.2)
        for k in range(7): x = x0 + .4 + k * 2.18; z = (z0, z1)[k % 2]; h = W9.uniform(1.0, 2.8); beam((x, y0, z), (x + W9.uniform(-.3, .3), y1 + h, z + W9.uniform(-.25, .25)), .2, .26, 'hullred')
        for k in range(8): x = W9.uniform(x0, x1); z = W9.choice((z0, z1)); tube((x, y0 + .2, z), (x + W9.uniform(-.8, .8), y0 - W9.uniform(.5, 1.7), z + W9.uniform(-.8, .8)), W9.uniform(.03, .1), W9.choice(('dark', 'hullred', 'steel')), 6, caps=False)
        patch((x0 + .3, y0, z0 + .3), (x1 - .3, y0, z0 + .3), (x1 - 2, y0 - 1.3, z1 - 1.6), (x0 + 1.5, y0 - 1.7, z1 - 1.2), 9, 6, 'hull', .45, (0, -1, 0)); continue
    if m == 'deck': dek(s); continue
    kist(s)
# ---------- platforms: gestreepte rand, lichtstrip, roestige kegel eronder
for (cx, cz), r, y, e, dp in PLAT:
    for k in range(8):
        a, b = hoek(cx, cz, r, k - 1, 8), hoek(cx, cz, r, k, 8); a1, b1 = hoek(cx, cz, r - .55, k - 1, 8), hoek(cx, cz, r - .55, k, 8); ou = V(((a[0] + b[0]) / 2 - cx, 0, (a[1] + b[1]) / 2 - cz)).normalized(); l = math.hypot(b[0] - a[0], b[1] - a[1]); P = lambda p, q, t: (p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t)
        c = cuts(0, 1, .22, .15)
        for p, q in zip(c, c[1:]):
            if W9.random() < .88: flat([P(a, b, p + .002), P(a, b, q - .002), P(a1, b1, q - .002), P(a1, b1, p + .002)], y + W9.uniform(.006, .012), 'haz')
        A_, B_ = V((a[0], y - .5, a[1])), V((b[0], y - .5, b[1])); c = cuts(0, 1, .25, .1)
        for p, q in zip(c, c[1:]): # lichtstrip met uitgevallen stukken
            w = W9.random(); beam(A_.lerp(B_, p) + ou * .05, A_.lerp(B_, q) + ou * .05, .12, .34, 'dark'); w < .8 and beam(A_.lerp(B_, p + .01) + ou * .12, A_.lerp(B_, q - .01) + ou * .12, .03, .10, 'dark', em=e + ('~2' if w < .07 else ''))
        beam(V((a[0], y - .1, a[1])) + ou * .04, V((b[0], y - .1, b[1])) + ou * .04, .1, .2, 'yellow')
        r1, r2 = r * .93, r * .42; lo = lambda R_, K_, Y: (lambda q: (q[0], Y, q[1]))(hoek(cx, cz, R_, K_, 8))
        patch(lo(r1, k - 1, y - 1), lo(r1, k, y - 1), lo(r2, k, y - dp), lo(r2, k - 1, y - dp), max(3, round(l / 1.3)), 4, W9.choice(('hull', 'hull', 'hullred')), .22, ou - V((0, .8, 0)))
        patch(lo(r2, k - 1, y - dp), lo(r2, k, y - dp), lo(r2 * .8, k, y - dp - 1.4), lo(r2 * .8, k - 1, y - dp - 1.4), 2, 1, 'dark', 0, ou)
        beam(lo(r1 + .05, k, y - 1), lo(r2 + .05, k, y - dp), .22, .3, 'steel'); beam(V(a[0:1] + (y - 1,) + a[1:]), V(lo(r1, k - 1, y - 1)), .3, .3, 'dark')
    for k in range(5): a = W9.uniform(0, 6.28); q = W9.uniform(.3, r2 * .7); tube((cx + math.cos(a) * q, y - dp - 1, cz + math.sin(a) * q), (cx + math.cos(a) * q, y - dp - W9.uniform(2, 4), cz + math.sin(a) * q), W9.uniform(.05, .16), W9.choice(('dark', 'steel')), 7)
# ---------- toren: vakwerk, cabine en kabels; de doorgangen op de drie verdiepingen blijven vrij
T4 = [(-4.6, -4.6), (4.6, -4.6), (4.6, 4.6), (-4.6, 4.6)]
for k in range(4):
    a, b = T4[k], T4[(k + 1) % 4]
    for y in (-9, -5, -1.3, 4.25, 8.75, 13.2, 17.4, 21.6, 25.8, 30): beam((a[0], y, a[1]), (b[0], y, b[1]), .2, .3, 'steel')
    for y0, y1 in ((-9, -5), (-5, -1.3), (13.2, 17.4), (17.4, 21.6), (21.6, 25.8), (25.8, 30)): a_, b_ = (a, b) if (k + int(y0)) % 2 else (b, a); beam((a_[0], y0, a_[1]), (b_[0], y1, b_[1]), .14, .2, W9.choice(('steel', 'steel', 'hullred')))
for x, z in ((-1.95, 0), (1.95, 0)): beam((x, -12, z), (x, 32, z), .16, .28, 'dark')
for a in range(5): t = a * 1.257; tube((math.cos(t) * .5, 13.6, math.sin(t) * .5), (math.cos(t) * .5, 33, math.sin(t) * .5), .09, 'dark', 7, caps=False)
tube((0, -14, 0), (0, -1.5, 0), .8, 'dark', 10, caps=False)
prisma([hoek(0, 0, 2.7, k, 8) for k in range(8)], 20.2, 23.4, 'hull', bev=.08); prisma([hoek(0, 0, 2.95, k, 8) for k in range(8)], 21.6, 22.1, 'dark', em='warm'); prisma([hoek(0, 0, 3.05, k, 8) for k in range(8)], 21.3, 21.55, 'steel'); prisma([hoek(0, 0, 3.05, k, 8) for k in range(8)], 22.15, 22.4, 'steel')
for x, z in T4: tube((x * .8, 13, z * .8), (x * .55, 20, z * .55), .1, 'yellow', 6, caps=False)
text('SKYHOOK', T(0, 14.6, 4.9, 0), 1.3, 'yellow'); text('SKYHOOK', T(0, 14.6, -4.9, math.pi), 1.3, 'yellow'); text('01', T(0, .02, 23.6, 0) @ Matrix.Rotation(-math.pi / 2, 4, 'X'), .9, 'yellow', .006)
# randen van bruggen en ringen
for y, r in ((5, 5.5), (9.5, 3.9)):
    for s_ in (1, -1): edge(-r, s_ * r, r, s_ * r, y, 'steel', .3); edge(s_ * r, -r, s_ * r, r, y, 'steel', .3)
for q in (1, -1): edge(9 * q, 5, 9 * q, 10.5, 0, 'yellow', .4); edge(9 * q, -12, 9 * q, -7, 0, 'yellow', .4); edge(17 * q, -7, 17 * q, 5, 0, 'yellow', .4); edge(9 * q, 5, 17 * q, 5, 0, 'yellow', .4); edge(9 * q, -7, 17 * q, -7, 0, 'yellow', .4)
edge(-9, -12, 9, -12, 0, 'yellow', .4)
for z in (-5, -1): edge(-16.2, z, -5.6, z, 5, 'yellow', .3); beam((-16.6, 3.9, z), (-5.2, .8, z), .16, .24, 'hullred')
for z in (-4.2, -.6): edge(5.2, z, 17.2, z, 9.5, 'yellow', .3); beam((17.4, 8.6, z), (5.0, 5.6, z), .16, .24, 'hullred')
for x in (-14.4, -11.6, -8.8): beam((x, 4.4, -5), (x, 4.4, -1), .2, .3, 'steel')
for x in (6, 9, 12, 15): beam((x, 8.9, -4.2), (x, 8.9, -.6), .2, .3, 'steel')
# draagarmen onder de vleugels en pijlen die wijzen waar je naar een ander eiland kunt springen
for q in (1, -1):
    for z in (-5, 3): beam((16.4 * q, -1.1, z), (5, -6, z * .9) if q > 0 else (-5, -6, z * .9), .24, .34, 'steel')
for q in L['jumps']:
    for p, t in [(q['p'], q['to'])] + ([(q['to'], q['p'])] if q.get('back') else []):
        d = V((t[0] - p[0], 0, t[2] - p[2])).normalized(); n = V((-d.z, 0, d.x)); o = V((p[0], p[1] + .02, p[2]))
        for k in (.35, 1.05): [beam(o + d * (k + .42), o + d * k + n * .5 * w, .13, .03, 'dark', em='blue') for w in (1, -1)]
for a in (-1.8, 1.8): edge(-1.8, a, 1.8, a, 0, 'haz', .2); edge(a, -1.8, a, 1.8, 0, 'haz', .2); edge(-1.8, a, 1.8, a, 5, 'haz', .2); edge(a, -1.8, a, 1.8, 5, 'haz', .2)
# ---------- lampen
lamp(-11.4, 0, 24.6, -.9, warm, 'warm', k=520); lamp(11.6, 0, 16, 2.6, cool, 'cool', k=480, f=1); lamp(3.4, 0, 31.6, -1.9, cool, 'cool', k=480)
lamp(-34, 5, -8, .6, cool, 'cool', k=460); lamp(-21, 5, -13, 2.2, warm, 'warm', k=420, f=2); lamp(35, 9.5, -7, 2.5, warm, 'warm', k=460); lamp(23, 9.5, -12.4, .9, cool, 'cool', k=420)
lamp(-33.4, 0, 20, .8, warm, 'warm', k=460); lamp(-23.8, 0, 23.6, 2.2, cool, 'cool', k=380); lamp(33.6, 5, 22.6, 2.6, warm, 'warm', k=460); lamp(23.6, 5, 26.2, 1.2, cool, 'cool', k=360, f=1); lamp(-23.6, 9.5, 35.6, .8, warm, 'warm', k=360)
lamp(-10.2, 0, -25.6, -.5, amber, 'orange', k=480); lamp(10.4, 0, -25, -2.4, cool, 'cool', k=420); lamp(3, 0, -40, 1.4, amber, 'orange', k=420, f=3); lamp(-5.6, 5, -32, .8, amber, 'orange', 2.6, 280, 3)
for x in (-4, 3): box(x - .9, 3.5, -28.1, x + .9, 3.62, -27.9, 'dark'); box(x - .8, 3.44, -28.07, x + .8, 3.5, -27.93, 'dark', em='warm'); cone((x, 3.44, -28), (.8, 0, 0), (0, 0, .1), (x, .2, -28), (1.5, 0, 0), (0, 0, 1.1), warm, 1.3); licht('AREA', (x, 3.3, -28), (x, 0, -28), 320, (1, .7, .4), 1.6, .3)
for z in (-4.2, 4.2): # lampen onder de ringen van de toren
    for y in (4.35, 8.85): box(-1, y, z - .1, 1, y + .1, z + .1, 'dark'); box(-.9, y - .05, z - .07, .9, y, z + .07, 'dark', em='blue'); cone((0, y - .05, z), (.9, 0, 0), (0, 0, .1), (0, y - 4.2, z), (1.7, 0, 0), (0, 0, 1.2), (.16, .46, 1), 1.9); licht('AREA', (0, y - .1, z), (0, y - 4, z), 420, (.14, .45, 1), 1.8, .2)
for x in (-4.2, 4.2): box(x - .1, 4.35, -1, x + .1, 4.45, 1, 'dark'); box(x - .07, 4.3, -.9, x + .07, 4.35, .9, 'dark', em='blue'); licht('AREA', (x, 4.25, 0), (x, 0, 0), 380, (.14, .45, 1), .2, 1.8)
# ---------- licht: harde zon, zwakke oranje gloed van Titan, blauw langs de toren
licht('SUN', (52, 72, 46), (0, 0, 0), 16, (1, .96, .88)); licht('AREA', (0, -40, 0), (0, 0, 0), 9000, (1, .42, .16), 60); licht('AREA', (-60, 40, -50), (0, 4, 0), 9000, (1, .9, .75), 30)
for x, z in ((6.2, 0), (-6.2, 0), (0, 6.2), (0, -6.2)): licht('AREA', (x * .85, 7.3, z * .85), (x * 3, 4.8, z * 3), 240, (.16, .46, 1), 1.6)
# ---------- puin, kabels en losse stukken die rond de platforms zweven
for (cx, cz), r, y, e, dp in PLAT:
    for k in range(int(r * 4)): a = W9.uniform(0, 6.28); q = r * .9 * math.sqrt(W9.random()); chunk(cx + math.cos(a) * q, y, cz + math.sin(a) * q, W9.uniform(.03, .1), W9.choice(('dark', 'hull', 'conc')))
    for k in range(2 if r > 4 else 0): a = W9.uniform(0, 6.28); heap(cx + math.cos(a) * r * .68, cz + math.sin(a) * r * .68, y, .7, 8, ('dark', 'hull', 'steel'))
for x, y, z, l in ((-9, -.8, 9, 1.6), (17, -.8, 2, 1.4), (-17, -.8, -3, 1.5), (-35.6, 4.2, -2, 1.5), (36.6, 8.7, -4, 1.6), (-4.6, 4, -23.3, 1.4), (4.2, 13, 4.2, 2.4), (-4.2, 13, -4.2, 2.2), (12.9, -.7, 20.5, 1.4), (7, -.8, -40, 1.6), (34.6, 4.2, 20, 1.5)): bundel(x, y, z, l)
for k in range(20):
    a = W9.uniform(0, 6.28); q = W9.uniform(54, 74); c = V((math.cos(a) * q, W9.uniform(-10, 22), math.sin(a) * q)); u = V((W9.gauss(0, 1), W9.gauss(0, 1), W9.gauss(0, 1))).normalized(); v = u.orthogonal().normalized(); w, h = W9.uniform(1.5, 5), W9.uniform(1, 3.4); m = W9.choice(('hull', 'steel', 'hullred', 'dark')); patch(c, c + u * w, c + u * w + v * h, c + v * h, 4, 3, m, .35); patch(c, c + u * w, c + u * w + v * h, c + v * h, 4, 3, m, .35, -u.cross(v)); beam(c, c + u * w * 1.2 + v * .3, .2, .2, 'steel')
punten()
klaar() # ---------- de lift zelf
x0, y0, z0, x1, y1, z1 = L['crane']['box']; box(x0, y0, z0, x1, y1 - .02, z1, 'deck', .03)
for a in (x0, x1): beam((a, y1 - .08, z0), (a, y1 - .08, z1), .14, .22, 'haz'); beam((x0, y1 - .08, a), (x1, y1 - .08, a), .14, .22, 'haz')
for a in (-1.1, 1.1): box(a - .5, y1 - .03, -.06, a + .5, y1 + .002, .06, 'dark', em='blue'); beam((a, y0 - .15, z0), (a, y0 - .15, z1), .2, .3, 'steel')
tube((0, y0 - .9, 0), (0, y0, 0), .5, 'dark', 10, .9)
