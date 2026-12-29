# bake_arena.py lm|dir|probe|env : licht vooraf berekenen met Cycles (lichtkaart, lichtrichting, peilpunten, omgeving)
import bpy, math, sys, json, random, subprocess, os, numpy as np
from mathutils import Vector as V
MODE = sys.argv[1]; Q = float(sys.argv[2]) if len(sys.argv) > 2 else 1
bpy.ops.wm.open_mainfile(filepath='/tmp/out/arena.blend'); S = bpy.context.scene; C = S.collection; A = bpy.data.objects['arena']; K = bpy.data.objects['crane']
LAYERS = ['floor', 'deck', 'wall', 'steel', 'dark', 'hull', 'hullred', 'yellow', 'conc', 'green', 'haz']
ALB = dict(floor=(.09,.09,.095), deck=(.11,.105,.10), wall=(.12,.15,.18), steel=(.10,.115,.13), dark=(.05,.055,.06), hull=(.12,.10,.085), hullred=(.10,.055,.045), yellow=(.27,.17,.05), conc=(.17,.175,.18), green=(.08,.13,.115), haz=(.20,.14,.055))
FAST = os.environ.get('SNEL')
conv = lambda p: V((p[0], -p[2], p[1]))
def color(o):
    me = o.data; a = me.attributes.new('alb', 'FLOAT_COLOR', 'FACE'); la = np.empty(len(me.polygons), 'i4'); me.attributes['lay'].data.foreach_get('value', la); T = np.array([(*ALB[l], 1) for l in LAYERS], 'f4'); a.data.foreach_set('color', T[la].ravel())
color(A); color(K)
m = bpy.data.materials.new('m'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); L = t.links.new; N = t.nodes.new
o = N('ShaderNodeOutputMaterial'); d = N('ShaderNodeBsdfDiffuse'); at = N('ShaderNodeAttribute'); at.attribute_name = 'alb'; L(at.outputs[0], d.inputs[0]); e = N('ShaderNodeEmission'); em = N('ShaderNodeAttribute'); em.attribute_name = 'emi'; L(em.outputs[0], e.inputs[0]); e.inputs[1].default_value = 9; ad = N('ShaderNodeAddShader'); L(d.outputs[0], ad.inputs[0]); L(e.outputs[0], ad.inputs[1]); L(ad.outputs[0], o.inputs[0])
ge = N('ShaderNodeNewGeometry'); off = N('ShaderNodeVectorMath'); off.operation = 'ADD'; off.inputs[1].default_value = (0, 0, 0); L(ge.outputs['Normal'], off.inputs[0]); nn = N('ShaderNodeVectorMath'); nn.operation = 'NORMALIZE'; L(off.outputs[0], nn.inputs[0]); L(nn.outputs[0], d.inputs['Normal'])
for x in (A, K): x.data.materials.clear(); x.data.materials.append(m)
def light(kind, p, to, k, c, size=1, sy=None, spread=180):
    l = bpy.data.lights.new('l', kind); l.energy = k; l.color = c
    if kind == 'AREA': l.size = size; l.spread = math.radians(spread); 
    if sy: l.shape = 'RECTANGLE'; l.size_y = sy
    if kind == 'SUN': l.angle = .012
    if kind == 'POINT': l.shadow_soft_size = size
    q = bpy.data.objects.new('l', l); C.objects.link(q); p, to = conv(p), conv(to); q.location = p; q.rotation_euler = (to - p).to_track_quat('-Z', 'Y').to_euler(); q.visible_camera = False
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
for q in json.load(open(os.path.dirname(os.path.abspath(__file__)) + '/../../level/drydock9.json'))['pads']: p = q['p']; light('AREA', (p[0], p[1] + .3, p[2]), (p[0], p[1] + 5, p[2]), 90, (.6, 1, .8), 1.4)
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.006, .008, .013, 1)
S.render.engine = 'CYCLES'; cy = S.cycles; cy.device = 'CPU'; cy.max_bounces = 6; cy.diffuse_bounces = 5; cy.sample_clamp_indirect = 6; cy.use_denoising = False; cy.use_fast_gi = False
OIDN = '/tmp/oidn/bin/oidnDenoise'
def denoise(a, tag):
    h, w_, _ = a.shape; f = f'/tmp/out/{tag}'
    open(f + '.pfm', 'wb').write(b'PF\n%d %d\n-1.0\n' % (w_, h) + a.astype('<f4').tobytes()); subprocess.run([OIDN, '--hdr', f + '.pfm', '-o', f + '_dn.pfm'], check=True, stdout=subprocess.DEVNULL, env={**os.environ, 'LD_LIBRARY_PATH': '/tmp/oidn/lib'})
    b = open(f + '_dn.pfm', 'rb').read(); return np.frombuffer(b[-h * w_ * 12:], '<f4').reshape(h, w_, 3).copy()
def bake(o, size, spp, h=None, margin=6):
    im = bpy.data.images.new('b', size, h or size, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; n = N('ShaderNodeTexImage'); n.image = im; t.nodes.active = n; cy.samples = spp
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; S.render.bake.margin = margin; S.render.bake.use_pass_direct = S.render.bake.use_pass_indirect = True; S.render.bake.use_pass_color = False
    bpy.ops.object.bake(type='DIFFUSE'); a = np.empty(size * (h or size) * 4, 'f4'); im.pixels.foreach_get(a); t.nodes.remove(n); return a.reshape(h or size, size, 4)[..., :3].copy()
if MODE == 'lm':
    a = bake(A, 1024 if FAST else 2048, int(72 * Q)); np.save('/tmp/out/lm.npy', denoise(a, 'lm'))
if MODE == 'dir':
    k = .75; R = []
    for i in range(4):
        v = [0, 0, 0]; 
        if i: v[i - 1] = k
        off.inputs[1].default_value = v; R.append(denoise(bake(A, 1024, int(40 * Q)), f'dir{i}').mean(-1))
    np.save('/tmp/out/dir.npy', np.stack(R, -1))
if MODE == 'probe':
    G = dict(x0=-29, y0=.9, z0=-20, dx=3, dy=2.7, dz=2.86, nx=24, ny=6, nz=15); n = G['nx'] * G['ny'] * G['nz']; W = 6 * 36; H = -(-n // 36); vs = []; fs = []; uv = []; s = .03; D = [(1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1)]
    i = 0
    for y in range(G['ny']):
        for z in range(G['nz']):
            for x in range(G['nx']):
                c = V((G['x0'] + x * G['dx'], G['y0'] + y * G['dy'], G['z0'] + z * G['dz']))
                for f, d3 in enumerate(D):
                    d3 = V(d3); u = V((0, 1, 0)) if abs(d3.x) > .5 else V((0, 0, 1)) if abs(d3.y) > .5 else V((1, 0, 0)); v = d3.cross(u); b = len(vs); vs += [conv(c + d3 * s + u * a_ * s + v * b_ * s) for a_, b_ in ((-1, -1), (1, -1), (1, 1), (-1, 1))]; fs.append((b, b + 1, b + 2, b + 3)); px, py = (i % 36) * 6 + f, i // 36; uv += [(px / W, py / H), ((px + 1) / W, py / H), ((px + 1) / W, (py + 1) / H), (px / W, (py + 1) / H)]
                i += 1
    me = bpy.data.meshes.new('p'); me.from_pydata(vs, [], fs); P = bpy.data.objects.new('p', me); C.objects.link(P); u = me.uv_layers.new(name='LM'); u.data.foreach_set('uv', np.array(uv, 'f4').ravel()); me.materials.append(m)
    al = me.attributes.new('alb', 'FLOAT_COLOR', 'FACE'); al.data.foreach_set('color', [.5] * 4 * len(fs)); bpy.context.view_layer.update()
    ng = [1 if (me.polygons[k].normal.dot(conv(D[k % 6])) < 0) else 0 for k in range(6)]; print('omgedraaid', ng); K.hide_render = True
    a = bake(P, W, int(220 * Q), H, 0); np.save('/tmp/out/probe.npy', a); json.dump(G, open('/tmp/out/probe.json', 'w')); print(a.min(), a.max(), a.mean())
if MODE == 'env':
    cam = bpy.data.cameras.new('c'); cam.type = 'PANO'; cam.panorama_type = 'EQUIRECTANGULAR'; co = bpy.data.objects.new('c', cam); C.objects.link(co); S.camera = co; co.rotation_euler = (math.pi / 2, 0, 0); K.hide_render = True
    S.render.resolution_x, S.render.resolution_y = 512, 256; S.render.resolution_percentage = 100; cy.samples = int(128 * Q); cy.use_denoising = True; S.render.image_settings.file_format = 'OPEN_EXR'; S.view_settings.view_transform = 'Raw'
    for i, p in enumerate(((-4, 7.4, -9), (-20, 2.2, 0))): co.location = conv(p); S.render.filepath = f'/tmp/out/env{i}.exr'; bpy.ops.render.render(write_still=True)
if MODE == 'view':
    A.data.materials[0].node_tree; cam = bpy.data.cameras.new('c'); cam.lens = 18; co = bpy.data.objects.new('c', cam); C.objects.link(co); S.camera = co; S.render.resolution_x, S.render.resolution_y = 960, 540; cy.samples = 24; cy.use_denoising = True; S.view_settings.view_transform = 'AgX'; S.render.image_settings.file_format = 'JPEG'
    for i, (p, q) in enumerate((((-26, 7, 12), (10, 4, -4)), ((26, 7, 15), (-10, 4, -6)), ((-18, 1.7, 3), (10, 2, -6)))): co.location = conv(p); co.rotation_euler = (conv(q) - conv(p)).to_track_quat('-Z', 'Y').to_euler(); S.render.filepath = f'/tmp/out/view{i}.jpg'; bpy.ops.render.render(write_still=True)
print('KLAAR', MODE)
