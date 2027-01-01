# licht van Drydock 9, gelezen door bake_arena.py
# de spouw achter de wandplaten is aan de oostkant open: afdekken, anders schijnt de zon er doorheen
for s in (1, -1): me = bpy.data.meshes.new('dop'); me.from_pydata([conv(q) for q in ((32.05, -1, s * 20.9), (32.05, 21, s * 20.9), (32.05, 21, s * 23), (32.05, -1, s * 23))], [], [(0, 1, 2, 3)]); C.objects.link(bpy.data.objects.new('dop', me))
# weinig vullicht: de hal is donker, met harde zon door de dokopening en warme plekken bij lampen en ramen
light('SUN', (60, 27, -14), (0, 0, 2), 36, (1, .90, .76))
light('AREA', (33, 8, 0), (0, 3, 0), 2300, (1, .92, .82), 24, 13)      # hemelgloed door de dokopening
for x in (-20, 0, 18): light('AREA', (x, 16, 0), (x, 0, 0), 620, (.46, .66, 1), 12, 26)
for x in (-20, -4, 12):
    for z in (-9, 9): light('AREA', (x, 15.5, z), (x, 0, z), 650 if (x, z) == (-4, 9) else 1300, (1, .72, .42), 1.1, spread=95)
for s in (1, -1):
    for x in range(-22, 28, 12): light('AREA', (x, 3.6, s * 17.5), (x, 0, s * 17.5), 290 if (x, s) in ((2, 1), (-10, -1)) else 430, (1, .66, .34), 1.6, .4)
    for x in range(-24, 28, 12): light('AREA', (x, 9.0, s * 18.4), (x, 5, s * 18.4), 170, (.72, .86, 1) if x % 24 else (1, .70, .40), 1.6, .4)
for z in (-10, 0, 10): light('AREA', (-26.4, 3.6, z), (-26.4, 0, z), 320, (.66, .84, 1), .4, 1.6)
for x in (-10, 0, 10): light('AREA', (x, 4.0, 0), (x, 0, 0), 360, (1, .38, .10) if x else (1, .70, .40), 1.4, .3)
light('AREA', (-26, 14, 0), (-26, 9.5, 0), 320, (.75, .88, 1), 3); light('POINT', (24, 3, 0), (0, 0, 0), 130, (1, .5, .2), .3); light('POINT', (37, 3.4, 0), (0, 0, 0), 280, (1, .84, .68), .5)
light('POINT', (.2, 6.2, 0), (0, 0, 0), 45, (1, .62, .16), .3)
