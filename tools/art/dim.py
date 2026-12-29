# dim.py : zonlicht dat via de spouw achter de wandplaten naar binnen lekt uit de lichtkaart halen
import bpy, numpy as np
from PIL import Image, ImageDraw
O = '/tmp/out/'; a = np.load(O + 'lm.npy').copy(); h, w, _ = a.shape; bpy.ops.wm.open_mainfile(filepath=O + 'arena.blend'); me = bpy.data.objects['arena'].data; uv = me.uv_layers['LM'].data
im = Image.new('L', (w, h)); d = ImageDraw.Draw(im); n = 0
for p in me.polygons:
    q = [me.vertices[i].co for i in p.vertices]  # Blender: y = -z van het spel
    if all(abs(c.y) > 21.03 or c.x < -30.03 for c in q): d.polygon([(uv[l].uv.x * w - .5, uv[l].uv.y * h - .5) for l in p.loop_indices], fill=255, outline=255); n += 1
m = np.asarray(im) > 0; m = m | np.roll(m, 1, 0) | np.roll(m, -1, 0) | np.roll(m, 1, 1) | np.roll(m, -1, 1)
print('vlakken', n, 'was', np.percentile(a[m], (50, 95, 99)), flush=True); a[m] = np.minimum(a[m], np.array((.035, .04, .05)) * np.clip(a[m] / .05, .3, 1)); np.save(O + 'lm.npy', a)
