# Hollow Core: lekkende reactor; giftig groen licht uit de kern en de koelbaden, rode noodverlichting langs de wand
ENV = (9, 2.4, 9); WERELD = (.004, .010, .006); rood = (1, .10, .05); groen = (.16, 1, .24); GLOEI = 2.2
AX = lambda k, r: (math.cos(k * math.pi / 4) * r, math.sin(k * math.pi / 4) * r)
for s in L['solids']:
    x0, y0, z0, x1, y1, z1 = s['b']; m = s['m']
    if m == 'rail': reling(s); continue
    if s['k'] == 'ramp': helling(s); continue
    if m in ('wall', 'dark'): continue
    if s['k'] == 'prism' and m == 'conc': # pijlers met happen eruit
        cx, cz = (x0 + x1) / 2, (z0 + z1) / 2; pillar(cx - .42, 0, cz - .42, cx + .42, 4.5, cz + .42, bite=.16); heap(cx, cz, 0, .9, 6); continue
    if m == 'floor': prisma(s['p'], y0, y1 - .1, 'dark'); vloer(s['p'], y1, 'floor', beton=True); continue
    if m == 'steel' and s['k'] == 'prism': # rooster boven de grote ventilator
        prisma([hoek(0, 0, 3.95, k, 8) for k in range(8)], -2.4, -2.3, 'dark')
        for k in range(-9, 10): x = k * .42; l = math.sqrt(max(0, 3.95 ** 2 - x * x)); beam((x, -.06, -l), (x, -.06, l), .09, .12, 'steel')
        for z in (-2.4, 0, 2.4): l = math.sqrt(3.95 ** 2 - z * z); beam((-l, -.12, z), (l, -.12, z), .14, .18, 'dark')
        for k in range(6): a = k * 1.047; beam((math.cos(a) * .5, -1.3, math.sin(a) * .5), (math.cos(a) * 3.5, -1.5, math.sin(a) * 3.5), .9, .06, 'hull')
        tube((0, -1.9, 0), (0, -1, 0), .6, 'yellow', 10, .4); licht('AREA', (0, -2.2, 0), (0, 5, 0), 500, groen, 5); prisma([hoek(0, 0, 3.6, k, 8) for k in range(8)], -2.29, -2.25, 'dark', em='tox'); continue
    if m == 'deck': dek(s); continue
    kist(s)
# ---------- wanden: acht zijden met losse platen, stijlen en leidingen
for k in range(8):
    a, b = hoek(0, 0, 18, k - 1, 8), hoek(0, 0, 18, k, 8); gevel(a, b, [0, 2.2, 4.5, 7, 9.5, 12, 14, 16], 'wall', 2.6); ou = V((math.cos(k * math.pi / 4), 0, math.sin(k * math.pi / 4))); A_, B_ = V((a[0], 0, a[1])), V((b[0], 0, b[1])); u = (B_ - A_).normalized(); l = (B_ - A_).length
    q = [A_ + ou * .4 - u * .3, B_ + ou * .4 + u * .3]; solid([(p.x + o.x, y, p.z + o.z) for y in (-1, 16.5) for p, o in ((q[0], V()), (q[1], V()), (q[1], ou * .4), (q[0], ou * .4))], [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], 'dark')
    for i in range(1, int(l / 2)): p = A_ + u * (i * 2) + ou * .18; beam(p, p + V((0, 16, 0)), .14, .26, 'hullred' if i % 3 else 'steel', up=u)
    p = A_ - ou * .2; beam((p.x, 0, p.z), (p.x, 16, p.z), .7, .7, 'steel', bev=.08)
    for y, r, m in ((3.5, .15, 'hullred'), (7.9, .26, 'green'), (12.9, .34, 'green'), (13.8, .18, 'yellow')):
        if y < 12 and k % 4 == 0: continue
        tube(A_ - ou * .55 + V((0, y, 0)), B_ - ou * .55 + V((0, y, 0)), r, m, 9, caps=False); [tube(A_.lerp(B_, t) - ou * .55 + V((0, y, 0)) - u * .09, A_.lerp(B_, t) - ou * .55 + V((0, y, 0)) + u * .09, r * 1.35, 'dark', 9) for t in (.2, .5, .8)]
    # noodlampen in kooien; een paar flikkeren
    for t, y, f in ((.28, 3.0, 0), (.72, 8.8, 1 if k == 1 else 0), (.5, 11.2, 2 if k in (3, 6) else 0)):
        if k % 4 == 0 and y < 9: y = 7.6 if y < 5 else 12
        p = A_.lerp(B_, t) - ou * .16 + V((0, y, 0)); e = 'red' + (f'~{f}' if f else ''); beam(p - u * .55, p + u * .55, .26, .5, 'dark', up=V((0, 1, 0))); beam(p - u * .45 - ou * .12, p + u * .45 - ou * .12, .05, .22, 'dark', em=e); [beam(p + u * w - V((0, .26, 0)) - ou * .2, p + u * w + V((0, .26, 0)) - ou * .2, .03, .03, 'steel') for w in (-.3, 0, .3)]
        c = p - ou * 2.6 - V((0, 1.9, 0)); cone(tuple(p - ou * .18), tuple(u * .45), (0, .12, 0), tuple(c), tuple(u * 1.5), (0, 1.1, 0), (1, .09, .04), 1.5, f); licht('AREA', tuple(p - ou * .3), tuple(p - ou * 3 - V((0, 1.6, 0))), 700 if f else 1100, rood, .9, .3)
# ---------- splijtstaven: gloeiende buizen in donkere klemmen
for k in range(8):
    x, z = hoek(0, 0, 4.35, k, 8); tube((x, 0, z), (x, 13.4, z), .2, 'dark', 9, caps=False); tube((x, 0, z), (x, .5, z), .55, 'steel', 10, .42); tube((x, 12.9, z), (x, 16, z), .42, 'steel', 10, .55, caps=False)
    for i, (y0, y1) in enumerate(((.7, 2.3), (2.65, 4.3), (5.3, 7.0), (7.35, 8.9), (9.8, 11.2), (11.5, 12.8))):
        r = W9.random(); dood = r < .10; tube((x, y0, z), (x, y1, z), .30, 'dark', 9, em=None if dood else 'tox' + ('~3' if r < .2 else '')); tube((x, y0 - .2, z), (x, y0 + .02, z), .42, 'dark', 9); tube((x, y1 - .02, z), (x, y1 + .18, z), .42, 'dark', 9)
        for a in (0, 2.1, 4.2): beam((x + math.cos(a) * .36, y0, z + math.sin(a) * .36), (x + math.cos(a) * .36, y1, z + math.sin(a) * .36), .05, .05, 'steel')
    o = V((x, 0, z)).normalized()
    for y, w in ((2.4, 210), (7, 210), (11, 230)): licht('AREA', (x + o.x * .5, y, z + o.z * .5), (x * 3, y - .8, z * 3), w, groen, .7, 2.6)
    for y, w in ((3, 130), (9, 130)): licht('AREA', (x - o.x * .5, y, z - o.z * .5), (0, y, 0), w, groen, .5, 2.6)
for y in (4.45, 9.05, 13.1): # ringen die de staven bij elkaar houden
    for k in range(8): a, b = hoek(0, 0, 4.35, k - 1, 8), hoek(0, 0, 4.35, k, 8); beam((a[0], y, a[1]), (b[0], y, b[1]), .3, .22, 'haz' if y == 13.1 else 'steel')
cone((0, -.1, 0), (2.9, 0, 0), (0, 0, 2.9), (0, 12.5, 0), (3.3, 0, 0), (0, 0, 3.3), groen, .8)
# ---------- koelbaden met gestreepte randen
for k in (1, 3, 5, 7):
    p = [hoek(0, 0, 9, k - 1, 8), hoek(0, 0, 13.5, k - 1, 8), hoek(0, 0, 13.5, k, 8), hoek(0, 0, 9, k, 8)]; c = (sum(q[0] for q in p) / 4, sum(q[1] for q in p) / 4)
    for a, b in zip(p, p[1:] + p[:1]):
        inn = V((c[0] - (a[0] + b[0]) / 2, 0, c[1] - (a[1] + b[1]) / 2)).normalized(); patch((a[0], -2, a[1]), (b[0], -2, b[1]), (b[0], -.08, b[1]), (a[0], -.08, a[1]), 5, 2, W9.choice(('hull', 'hullred')), .1, inn); A_, B_ = V((a[0], .0, a[1])) - inn * .2, V((b[0], .0, b[1])) - inn * .2; ct = cuts(0, 1, .22, .15)
        for t0, t1 in zip(ct, ct[1:]): W9.random() < .88 and beam(A_.lerp(B_, t0 + .004), A_.lerp(B_, t1 - .004), .46, .09, 'haz', bev=.02)
    licht('AREA', (c[0], -.9, c[1]), (c[0], 5, c[1]), 420, groen, 5)
    for q in range(2): a = W9.uniform(0, 6.28); beam((c[0] + math.cos(a), -1.6, c[1] + math.sin(a)), (c[0] + math.cos(a) * 1.5, W9.uniform(-.9, -.4), c[1] + math.sin(a) * 1.8), .3, .3, W9.choice(('hullred', 'hull')))
    x, z = AX(k, 17.2); tube((x, -1.2, z), (x, 3.9, z), .32, 'green', 10, caps=False); tube((x, 1.2, z), (x, 1.6, z), .46, 'dark', 10)
# randen van ringen en bruggen
for r, y in ((8, 5), (7.6, 9.5), (4.9, 5), (4.9, 9.5)):
    for k in range(8): a, b = hoek(0, 0, r, k - 1, 8), hoek(0, 0, r, k, 8); edge(a[0], a[1], b[0], b[1], y, 'yellow' if r > 5 else 'haz', .32)
for s in (1, -1):
    for x in (-1.6, 1.6): edge(x, s * 8, x, s * 12.5, 5, 'steel', .3)
    for z in (-1.5, 1.5): edge(s * 7.7, z, s * 14.6, z, 9.5, 'steel', .3)
    edge(s * 14.6, -5, s * 14.6, -1.5, 9.5, 'yellow', .3); edge(s * 14.6, 1.5, s * 14.6, 5, 9.5, 'yellow', .3); edge(s * 14.6, -5, s * 18, -5, 9.5, 'yellow', .3); edge(s * 14.6, 5, s * 18, 5, 9.5, 'yellow', .3)
    for z in (-3.4, 0, 3.4): beam((s * 14.8, 8.9, z), (s * 17.9, 6.9, z), .18, .26, 'steel')
for k in (2, 6): a, b = hoek(0, 0, 12.5, k - 1, 8), hoek(0, 0, 12.5, k, 8); edge(a[0], a[1], -1.7 if a[0] < 0 else 1.7, a[1], 5); edge(b[0], b[1], -1.7 if b[0] < 0 else 1.7, b[1], 5)
for k in range(8):
    if k % 4:
        for r0, r1, y in ((12.6, 17.9, 4.3),): a, b = hoek(0, 0, r0, k, 8), hoek(0, 0, r1, k, 8); beam((a[0], y, a[1]), (b[0], y, b[1]), .3, .4, 'steel')
    a, b = hoek(0, 0, 4.9, k, 8), hoek(0, 0, 7.9, k, 8); beam((a[0], 4.45, a[1]), (b[0], 4.45, b[1]), .2, .3, 'steel'); a, b = hoek(0, 0, 4.9, k, 8), hoek(0, 0, 7.5, k, 8); beam((a[0], 9.05, a[1]), (b[0], 9.05, b[1]), .2, .3, 'steel')
# ---------- dak: spaken, grote ventilator en lekkende buizen
prisma([hoek(0, 0, 18.9, k, 8) for k in range(8)], 16, 16.5, 'dark')
for k in range(8): a, b = hoek(0, 0, 4.2, k, 8), hoek(0, 0, 17.8, k, 8); beam((a[0], 15.6, a[1]), (b[0], 15.2, b[1]), .35, .7, 'steel'); a, b = hoek(0, 0, 10, k - 1, 8), hoek(0, 0, 10, k, 8); beam((a[0], 15.5, a[1]), (b[0], 15.5, b[1]), .22, .4, 'hullred')
for k in range(5): a = k * 1.257 + .3; beam((math.cos(a) * .4, 15.2, math.sin(a) * .4), (math.cos(a) * 3.7, 15.4, math.sin(a) * 3.7), 1.1, .07, 'hull')
tube((0, 14.8, 0), (0, 15.9, 0), .6, 'yellow', 10, .5)
for k in (1, 3, 6): x, z = AX(k, 10.5); cable([(x + math.sin(i) * .1, 15.3 - i * .9, z + math.cos(i) * .1) for i in range(6)], .06)
# ---------- een paar werklampen zodat routes leesbaar blijven
for x, y, z, a, f in ((8.4, 0, 2.6, 2.6, 0), (-8.4, 0, -2.6, -.5, 0), (-2.6, 0, 17, -1.2, 0), (2.6, 0, -17, 1.9, 3)): lamp(x, y, z, a, (1, .74, .42), 'warm', 3, 300, f)
for s in (1, -1): lamp(-9.6 * s, 5, 15.4 * s, -.7 if s > 0 else 2.4, (1, .74, .42), 'warm', 3, 260); box(s * 16.6 - .9, 8.9, -.1, s * 16.6 + .9, 9, .1, 'dark'); box(s * 16.6 - .8, 8.85, -.07, s * 16.6 + .8, 8.9, .07, 'dark', em='warm'); licht('AREA', (s * 16.4, 8.8, 0), (s * 16.4, 0, 0), 380, (1, .70, .40), 1.6, .3); cone((s * 16.6, 8.85, 0), (.8, 0, 0), (0, 0, .1), (s * 16.6, 4.5, 0), (1.7, 0, 0), (0, 0, 1.3), warm, 1.4); licht('AREA', (s * 15.4, 13.5, 0), (s * 15.4, 9, 0), 260, (1, .78, .5), 1.5)
text('HOLLOW CORE', T(0, 10.3, -17.3, 0), 1.0, 'yellow'); text('HOLLOW CORE', T(0, 10.3, 17.3, math.pi), 1.0, 'yellow')
# ---------- puin en gescheurde kabels
for k in range(8): x, z = AX(k + .35, 15.4); heap(x, z, 0, 1.1, 10); x, z = AX(k + .7, 6.6); W9.random() < .5 and heap(x, z, 0, .7, 7)
for x, z in ((8, 14), (-8, -14), (-13.2, 7), (13.2, -7)): heap(x, z, 5, .8, 8, ('dark', 'hull', 'conc'))
for k in range(110): a = W9.uniform(0, 6.28); r = W9.choice((W9.uniform(5, 8.6), W9.uniform(14, 17.4))); chunk(math.cos(a) * r, 0, math.sin(a) * r, W9.uniform(.03, .1), W9.choice(('conc', 'conc', 'dark', 'hullred')))
for x, y, z, l in ((6.2, 4.5, 4.4, 1.2), (-6.4, 4.5, -4, 1.3), (1.4, 4.5, 11, 1.2), (-9, 4.4, 10.4, 1.4), (10.4, 4.4, -9, 1.4), (-7, 9, 2.6, 1.3), (7, 15, 8, 3), (-9, 15, -7, 3.2)): bundel(x, y, z, l)
punten()
