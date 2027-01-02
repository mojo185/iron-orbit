# export_arena.py <map> : arena.blend -> arena.glb en crane.glb, en env.exr -> env.png
import bpy, numpy as np, os, sys
from PIL import Image
MAP = sys.argv[1]; O = f'/tmp/out/{MAP}/'; PUB = os.path.dirname(os.path.abspath(__file__)) + f'/../../public/a/{MAP}/'
bpy.ops.wm.open_mainfile(filepath=O + 'arena.blend')
for name in ('arena', 'crane'):
    ob = bpy.data.objects.get(name)
    if not ob: continue
    me = ob.data; n = len(me.loops)
    face = np.empty(n, 'i4')
    for p in me.polygons: face[p.loop_start:p.loop_start + p.loop_total] = p.index
    lay = np.empty(len(me.polygons), 'i4'); me.attributes['lay'].data.foreach_get('value', lay)
    emi = np.empty(len(me.polygons) * 4, 'f4'); me.attributes['emi'].data.foreach_get('color', emi); emi = emi.reshape(-1, 4)
    if MAP == 'hollow': emi[(emi[:, 1] > .95) & (emi[:, 0] < .5), :3] *= .78  # de staven vullen veel beeld: in het spel iets zachter
    print(name, 'lagen', np.unique(lay), 'gloed', np.unique(emi.round(2), axis=0)[:12].tolist())
    a = me.attributes.new('_LAY', 'FLOAT', 'CORNER'); a.data.foreach_set('value', lay[face].astype('f4'))
    a = me.attributes.new('_EMI', 'FLOAT_COLOR', 'CORNER'); a.data.foreach_set('color', emi[face].ravel())
    q = np.empty(n * 2, 'f4'); me.uv_layers['T'].data.foreach_get('uv', q); print('uv', q.min(), q.max()); me.uv_layers['T'].data.foreach_set('uv', q / 40 + .5) # zo past het in 16 bits; de shader rekent terug
    me.materials.clear(); bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True)
    bpy.ops.export_scene.gltf(filepath=O + name + '.glb', use_selection=True, export_apply=False, export_tangents=False, export_materials='NONE', export_yup=True, export_animations=False, export_attributes=True)
im = bpy.data.images.load(O + 'env0.exr'); im.colorspace_settings.name = 'Non-Color'
w, h = im.size; x = np.empty(w * h * 4, 'f4'); im.pixels.foreach_get(x); x = x.reshape(h, w, 4)[::-1, :, :3]; k = max(1, w // 512)
x = x[:h // k * k, :w // k * k].reshape(h // k, k, w // k, k, 3).mean((1, 3)); print('env', w, h, 'max', x.max(), 'gem', x.mean())
Image.fromarray((np.sqrt(np.clip(x / 16, 0, 1)) * 255 + .5).astype('u1')).save(PUB + 'env.png'); print('KLAAR')
