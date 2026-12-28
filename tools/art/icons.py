# icons.py NAAM... : zijaanzicht van een wapenmodel als wit pictogram in public/ui
import bpy, sys, os
from PIL import Image, ImageDraw
PUB = os.path.dirname(os.path.abspath(__file__)) + '/../../public/ui/'
for n in sys.argv[1:]:
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f'/tmp/out/{n}.glb')
    T = []
    for o in bpy.data.objects:
        if o.type != 'MESH': continue
        o.data.calc_loop_triangles(); v = [o.matrix_world @ x.co for x in o.data.vertices]; T += [[(v[i].x, v[i].z) for i in t.vertices] for t in o.data.loop_triangles]
    xs = [p[0] for t in T for p in t]; ys = [p[1] for t in T for p in t]; x0, y1 = min(xs), max(ys); k = 1600 / (max(xs) - x0); w, h = 1600, int((y1 - min(ys)) * k)
    im = Image.new('L', (w, h), 0); d = ImageDraw.Draw(im)
    for t in T: d.polygon([((x - x0) * k, (y1 - y) * k) for x, y in t], fill=255)
    im = im.resize((200, max(1, round(h / 8))), Image.LANCZOS); o = Image.new('RGBA', im.size, (255, 255, 255, 0)); o.putalpha(im); o.save(PUB + f'i-{n}.webp', quality=80); print(n, o.size)
