# Drydock 9: scheepsromp in een donkere hal met zonlicht door de dokopening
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
punten()
# ---------- opschriften
text('09', T(-29.98, 13.0, 0, math.pi / 2), 3.6, 'yellow'); text('09', T(24, 1.0, -5.0, 0), .01, 'yellow') if 0 else None
text('DRYDOCK 9', T(2, 7.4, -20.98, 0), 1.2, 'yellow'); text('DRYDOCK 9', T(-2, 7.4, 20.98, math.pi), 1.2, 'yellow'); text('BAY 09', T(-20, 1.0, -6.99, 0), 1.0, 'hull', .008); text('ORBIT CIRCUIT', T(7, 2.0, -6.01, math.pi), .8, 'yellow', .008); text('ORBIT CIRCUIT', T(-7, 2.0, 6.01, 0), .8, 'yellow', .008)
# ---------- verlichte ramen en doorgangen in de wanden, zoals in het sfeerbeeld
for x, y, w, h in ((-22, 6.0, 1.5, 2.1), (-6, 10.6, 2.2, 1.3), (10, 6.0, 1.5, 2.1), (18, 10.6, 2.2, 1.3)):
    for s in (1, -1):
        X = x * s; z = 21 * s; i = z - s * .1; box(X - w / 2 - .16, y - .16, min(z, i), X + w / 2 + .16, y + h + .16, max(z, i), 'steel', .03); j = z - s * .13; box(X - w / 2, y, min(z, j), X + w / 2, y + h, max(z, j), 'dark', em='window')
        for k in (-.17, .17): box(X + k * w - .04, y, min(z, z - s * .17), X + k * w + .04, y + h, max(z, z - s * .17), 'dark')
        box(X - w / 2, y + h * .5 - .04, min(z, z - s * .17), X + w / 2, y + h * .5 + .04, max(z, z - s * .17), 'dark')
# slangen en kabels over de vloer en langs de wand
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
for x, z, y0, l in ((-12, -14.6, 4.3, 1.3), (9.6, 14.7, 4.3, 1.5), (18.2, -14.5, 4.3, 1.1), (-22.6, 11, 4.3, 1.4), (-3, 5.0, 4.2, .9), (4.4, -17, 4.3, .9), (-6, 12, 17, 3.2), (14, -7, 17, 3.6), (-17, 3, 17, 3.0), (22, 6, 17, 2.8), (-14, -12, 17, 3.4)):
    for q in range(3): a = W9.uniform(0, 6.28); e = l * W9.uniform(.5, 1); n = 5; p = [(x + q * .09 + math.sin(k / n * 2 + a) * .13 * k, y0 - e * k / n, z + math.cos(k / n * 2.2 + a) * .11 * k) for k in range(n + 1)]; cable(p, W9.uniform(.012, .03) * (2 if y0 > 9 else 1)); q or SPARK.append([round(c, 2) for c in p[-1]])
for x, z, w in ((-15, -14.4, 1.3), (21, 14.4, 1.4), (-27, 14.3, 1.1), (12, 14.4, 1.0)): s = 1 if z < 0 else -1; sheet((x, 4.45, z), (1, 0, 0), V((0, -.8, s * .5)).normalized(), V((0, .5, s * .8)).normalized(), w, W9.uniform(.6, .95), 'hull', dent=.06, peel=(3, .3, .8))
# geknakt dakspant en hangende buis, ruim boven de hoogste sprong
beam((-14.5, 18.4, -14), (-11.8, 14.6, -11.5), .22, .3, 'steel'); beam((10.5, 18.6, 13), (13.6, 14.9, 10.6), .22, .3, 'hullred'); tube((-8, 17.6, 19.6), (-3.4, 14.4, 18.4), .3, 'green', 9, .26); tube((8, 17.6, -19.6), (3.6, 14.6, -18.5), .3, 'green', 9, .26)
# lichtkegels: begin, twee halve assen, eind, twee halve assen, kleur, sterkte, flikkergroep (0 = brandt gewoon)
for x in (-20, -4, 12):
    for z in (-9, 9): cone((x, 15.6, z), (.55, 0, 0), (0, 0, .55), (x, 5.5, z), (3.6, 0, 0), (0, 0, 3.6), warm, 1.0, 1 if (x, z) == (-4, 9) else 0)
for s in (1, -1):
    for x in range(-22, 28, 12): cone((x, 3.7, s * 17.5), (1, 0, 0), (0, 0, .12), (x, .1, s * 17.5), (1.9, 0, 0), (0, 0, 1.2), warm, 1.5, {(2, 1): 3, (-10, -1): 2}.get((x, s), 0))
    for x, y, w, h in ((-22, 6.0, 1.5, 2.1), (-6, 10.6, 2.2, 1.3), (10, 6.0, 1.5, 2.1), (18, 10.6, 2.2, 1.3)): cone((x * s, y + h / 2, s * 20.86), (w / 2, 0, 0), (0, h / 2, 0), (x * s, y + h / 2 - 2.6, s * 15.6), (w * .95, 0, 0), (0, h * .8, 0), warm, 1.5)
    for i, x in enumerate(range(-22, 30, 8)): cone((x, 14.1, s * 20.7), (.16, 0, 0), (0, 2.2, 0), (x, 13.2, s * 17.6), (1.5, 0, 0), (0, 2.9, 0), warm if (i + (s > 0)) % 2 else cool, .8, {(2, 1): 1, (5, -1): 2}.get((i, s), 0)) if x < 29 else None
for x in (-10, 0, 10): cone((x, 4.05, 0), (.8, 0, 0), (0, 0, .14), (x, .1, 0), (1.9, 0, 0), (0, 0, 1.4), amber if x else warm, 1.4, 3 if x > 0 else 0)
for z in range(-10, 12, 10): cone((-26.45, 3.7, z), (.1, 0, 0), (0, 0, 1), (-26.45, .1, z), (1.1, 0, 0), (0, 0, 1.8), cool, 1.3)
# ---------- kraan apart, want die beweegt
klaar() # vanaf hier het bewegende deel
x0, y0, z0, x1, y1, z1 = L['crane']['box']; box(x0, y0, z0, x1, y1, z1, 'deck', .03)
for s in (1, -1): beam((s * 1.72, 9.15, z0), (s * 1.72, 9.15, z1), .16, .75, 'haz', bev=.02); beam((s * 1.2, 8.9, z0), (s * 1.2, 8.9, z1), .3, .5, 'steel')
for z in (-16, -8, 0, 8, 16): box(-1.5, 8.75, z - .15, 1.5, 9.1, z + .15, 'steel')
for z in (-9, 9):
    for s in (1, -1): tube((s * 1.6, 9.2, z), (s * .5, 18.6, z), .05, 'dark', 6, caps=False)
    box(-1, 18.5, z - .6, 1, 19.1, z + .6, 'yellow', .06); box(-.3, 18.3, z - .3, .3, 18.5, z + .3, 'dark', em='orange')
for z in (-16.8, 16.8): box(-1.5, 9.0, z - .12, -1.2, 9.12, z + .3, 'dark', em='orange'); box(1.2, 9.0, z - .3, 1.5, 9.12, z + .3, 'dark', em='orange')
