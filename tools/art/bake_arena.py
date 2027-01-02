# bake_arena.py <map> lm|dir|probe|env|view : licht vooraf berekenen met Cycles (lichtkaart, lichtrichting, peilpunten, omgeving)
import bpy, math, sys, json, random, subprocess, os, numpy as np
from mathutils import Vector as V
MAP, MODE = sys.argv[1:3]; Q = float(sys.argv[3]) if len(sys.argv) > 3 else 1; HERE = os.path.dirname(os.path.abspath(__file__)); OUT = f'/tmp/out/{MAP}/'; LV = json.load(open(f'{HERE}/../../level/{MAP}.json'))
bpy.ops.wm.open_mainfile(filepath=OUT + 'arena.blend'); S = bpy.context.scene; C = S.collection; A = bpy.data.objects['arena']; K = bpy.data.objects.get('crane')
LAYERS = ['floor', 'deck', 'wall', 'steel', 'dark', 'hull', 'hullred', 'yellow', 'conc', 'green', 'haz']
ALB = dict(floor=(.09,.09,.095), deck=(.11,.105,.10), wall=(.12,.15,.18), steel=(.10,.115,.13), dark=(.05,.055,.06), hull=(.12,.10,.085), hullred=(.10,.055,.045), yellow=(.27,.17,.05), conc=(.17,.175,.18), green=(.08,.13,.115), haz=(.20,.14,.055))
ld = json.load(open(OUT + 'licht.json')); FAST = os.environ.get('SNEL')
conv = lambda p: V((p[0], -p[2], p[1]))
def color(o):
    me = o.data; a = me.attributes.new('alb', 'FLOAT_COLOR', 'FACE'); la = np.empty(len(me.polygons), 'i4'); me.attributes['lay'].data.foreach_get('value', la); T = np.array([(*ALB[l], 1) for l in LAYERS], 'f4'); a.data.foreach_set('color', T[la].ravel())
color(A); K and color(K)
m = bpy.data.materials.new('m'); m.use_nodes = True; t = m.node_tree; t.nodes.clear(); L = t.links.new; N = t.nodes.new
o = N('ShaderNodeOutputMaterial'); d = N('ShaderNodeBsdfDiffuse'); at = N('ShaderNodeAttribute'); at.attribute_name = 'alb'; L(at.outputs[0], d.inputs[0]); e = N('ShaderNodeEmission'); em = N('ShaderNodeAttribute'); em.attribute_name = 'emi'; L(em.outputs[0], e.inputs[0]); e.inputs[1].default_value = ld['gloei']; ad = N('ShaderNodeAddShader'); L(d.outputs[0], ad.inputs[0]); L(e.outputs[0], ad.inputs[1]); L(ad.outputs[0], o.inputs[0])
ge = N('ShaderNodeNewGeometry'); off = N('ShaderNodeVectorMath'); off.operation = 'ADD'; off.inputs[1].default_value = (0, 0, 0); L(ge.outputs['Normal'], off.inputs[0]); nn = N('ShaderNodeVectorMath'); nn.operation = 'NORMALIZE'; L(off.outputs[0], nn.inputs[0]); L(nn.outputs[0], d.inputs['Normal'])
for x in filter(None, (A, K)): x.data.materials.clear(); x.data.materials.append(m)
def light(kind, p, to, k, c, size=1, sy=None, spread=180):
    l = bpy.data.lights.new('l', kind); l.energy = k; l.color = c
    if kind == 'AREA': l.size = size; l.spread = math.radians(spread); 
    if sy: l.shape = 'RECTANGLE'; l.size_y = sy
    if kind == 'SUN': l.angle = .012
    if kind == 'POINT': l.shadow_soft_size = size
    q = bpy.data.objects.new('l', l); C.objects.link(q); p, to = conv(p), conv(to); q.location = p; q.rotation_euler = (to - p).to_track_quat('-Z', 'Y').to_euler(); q.visible_camera = False
eigen = f'{HERE}/maps/{MAP}_licht.py'
if os.path.exists(eigen): exec(compile(open(eigen).read(), eigen, 'exec'))
for kind, p, to, k, c, size, sy, spread in ld['licht']: light(kind, p, to, k, c, size, sy, spread)
for q in LV['pads']: p = q['p']; light('AREA', (p[0], p[1] + .3, p[2]), (p[0], p[1] + 5, p[2]), 90, (.6, 1, .8), 1.4)
# gloeiende vloeistof geeft echt licht
for z in LV.get('hazards', []):
    if z['t'] not in ('lava', 'slijm'): continue
    x0, _, z0, x1, y1, z1 = z['b']; me = bpy.data.meshes.new('vl'); y = y1 - .12; me.from_pydata([conv(q) for q in ((x0, y, z0), (x0, y, z1), (x1, y, z1), (x1, y, z0))], [], [(0, 1, 2, 3)]); ob = bpy.data.objects.new('vl', me); C.objects.link(ob); lm_ = bpy.data.materials.new('vl'); lm_.use_nodes = True; nt = lm_.node_tree; nt.nodes.clear(); em_ = nt.nodes.new('ShaderNodeEmission'); ou = nt.nodes.new('ShaderNodeOutputMaterial'); em_.inputs[0].default_value = (1, .36, .07, 1) if z['t'] == 'lava' else (.13, 1, .22, 1); em_.inputs[1].default_value = 5.5 if z['t'] == 'lava' else 2.2; nt.links.new(em_.outputs[0], ou.inputs[0]); me.materials.append(lm_)
w = bpy.data.worlds.new('w'); S.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (*ld['wereld'], 1)
S.render.engine = 'CYCLES'; cy = S.cycles; cy.device = 'CPU'; cy.max_bounces = 6; cy.diffuse_bounces = 5; cy.sample_clamp_indirect = 6; cy.use_denoising = False; cy.use_fast_gi = False
OIDN = '/tmp/oidn/bin/oidnDenoise'
def denoise(a, tag):
    h, w_, _ = a.shape; f = f'{OUT}{tag}'
    open(f + '.pfm', 'wb').write(b'PF\n%d %d\n-1.0\n' % (w_, h) + a.astype('<f4').tobytes()); subprocess.run([OIDN, '--hdr', f + '.pfm', '-o', f + '_dn.pfm'], check=True, stdout=subprocess.DEVNULL, env={**os.environ, 'LD_LIBRARY_PATH': '/tmp/oidn/lib'})
    b = open(f + '_dn.pfm', 'rb').read(); return np.frombuffer(b[-h * w_ * 12:], '<f4').reshape(h, w_, 3).copy()
def bake(o, size, spp, h=None, margin=6):
    im = bpy.data.images.new('b', size, h or size, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; n = N('ShaderNodeTexImage'); n.image = im; t.nodes.active = n; cy.samples = spp
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o; S.render.bake.margin = margin; S.render.bake.use_pass_direct = S.render.bake.use_pass_indirect = True; S.render.bake.use_pass_color = False
    bpy.ops.object.bake(type='DIFFUSE'); a = np.empty(size * (h or size) * 4, 'f4'); im.pixels.foreach_get(a); t.nodes.remove(n); return a.reshape(h or size, size, 4)[..., :3].copy()
if MODE == 'lm':
    a = bake(A, 1024 if FAST else 2048, int(72 * Q)); np.save(OUT + 'lm.npy', denoise(a, 'lm'))
if MODE == 'dir':
    k = .75; R = []
    for i in range(4):
        v = [0, 0, 0]; 
        if i: v[i - 1] = k
        off.inputs[1].default_value = v; R.append(denoise(bake(A, 1024, int(40 * Q)), f'dir{i}').mean(-1))
    np.save(OUT + 'dir.npy', np.stack(R, -1))
if MODE == 'probe':
    nv = LV['nav']; G = dict(x0=nv[0], y0=.9, z0=nv[2], dx=3, dy=2.7, dz=2.86, nx=round((nv[1] - nv[0]) / 3) + 1, ny=6, nz=round((nv[3] - nv[2]) / 2.86) + 1); n = G['nx'] * G['ny'] * G['nz']; W = 6 * 36; H = -(-n // 36); vs = []; fs = []; uv = []; s = .03; D = [(1,0,0),(-1,0,0),(0,1,0),(0,-1,0),(0,0,1),(0,0,-1)]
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
    ng = [1 if (me.polygons[k].normal.dot(conv(D[k % 6])) < 0) else 0 for k in range(6)]; print('omgedraaid', ng); K and setattr(K, 'hide_render', True)
    a = bake(P, W, int(220 * Q), H, 0); np.save(OUT + 'probe.npy', a); json.dump(G, open(OUT + 'probe.json', 'w')); print(a.min(), a.max(), a.mean())
if MODE == 'env':
    cam = bpy.data.cameras.new('c'); cam.type = 'PANO'; cam.panorama_type = 'EQUIRECTANGULAR'; co = bpy.data.objects.new('c', cam); C.objects.link(co); S.camera = co; co.rotation_euler = (math.pi / 2, 0, 0); K and setattr(K, 'hide_render', True)
    S.render.resolution_x, S.render.resolution_y = 512, 256; S.render.resolution_percentage = 100; cy.samples = int(128 * Q); cy.use_denoising = True; S.render.image_settings.file_format = 'OPEN_EXR'; S.view_settings.view_transform = 'Raw'
    for i, p in enumerate((ld['env'],)): co.location = conv(p); S.render.filepath = f'{OUT}env{i}.exr'; bpy.ops.render.render(write_still=True)
if MODE == 'view':
    A.data.materials[0].node_tree; cam = bpy.data.cameras.new('c'); cam.lens = 18; co = bpy.data.objects.new('c', cam); C.objects.link(co); S.camera = co; S.render.resolution_x, S.render.resolution_y = 960, 540; cy.samples = 24; cy.use_denoising = True; S.view_settings.view_transform = 'AgX'; S.render.image_settings.file_format = 'JPEG'
    for i, (p, q) in enumerate(json.loads(os.environ['KIJK'])): co.location = conv(p); co.rotation_euler = (conv(q) - conv(p)).to_track_quat('-Z', 'Y').to_euler(); S.render.filepath = f'{OUT}view{i}.jpg'; bpy.ops.render.render(write_still=True)
print('KLAAR', MODE)
