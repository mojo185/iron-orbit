# pilot.py heavy|lean NAAM : piloot van de illustrator naar een spelmodel met 18 botten
import sys, json; AV = sys.argv[:]; HERE = __file__.rsplit('/', 1)[0]; EK = 1.5
exec(open('/tmp/w3/troop.py').read()); exec(open('/tmp/w3/poses.py').read())
sys.path.insert(0, HERE); import bakelib as K
KIND, N = AV[1], AV[2]; T = int(AV[3]) if len(AV) > 3 else 9000; SZ = int(AV[4]) if len(AV) > 4 else 2048
F = build(KIND, dict(rot={'uparm.L': [((0,1,0),16)], 'uparm.R': [((0,1,0),-16)], 'thigh.L': [((0,1,0),2)], 'thigh.R': [((0,1,0),-2)]}, grip={'.L': 34, '.R': 34}))
bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get()
def rb(b):
    s = b[-2:] if b[-2:] in ('.L', '.R') else ''; q = b[:-2] if s else b
    if q[0] == 'f' and q[1].isdigit(): return 'hand' + s
    return {'abdo': 'spine', 'mid': 'spine', 'neck': 'head', 'toe': 'foot'}.get(q, q) + s
BN = ['pelvis', 'spine', 'chest', 'head'] + [b + s for s in ('.L', '.R') for b in ('clav', 'uparm', 'loarm', 'hand', 'thigh', 'shin', 'foot')]
src = {'spine': 'abdo', 'head': 'neck'}
heads = {b: tuple(F.PH[src.get(b, b)]) for b in BN}
def evalmesh(o):
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg); me.transform(o.matrix_world)
    if o.matrix_world.determinant() < 0: me.flip_normals()
    return me
body = next(o for o in C.objects if o.name.startswith('body')); groups = {}
for o, b in F.parts: groups.setdefault(rb(b), []).append(evalmesh(o))
bodym = evalmesh(body); vn = [g.name for g in body.vertex_groups]; W = np.zeros((len(bodym.vertices), len(BN)), 'f4')
for v in bodym.vertices:
    for g in v.groups: W[v.index, BN.index(rb(vn[g.group]))] += g.weight
for o in list(C.objects): bpy.data.objects.remove(o)
def obj(n, me): o = bpy.data.objects.new(n, me); C.objects.link(o); return o
def join(objs):
    bpy.ops.object.select_all(action='DESELECT'); [x.select_set(True) for x in objs]; bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    return bpy.context.object
hi = [obj('hb', bodym)]; lows = []
for b, ms in groups.items():
    hi.append(join([obj('h', m) for m in ms])); l = obj('l_' + b, hi[-1].data.copy()); K.drop_small(l, .05); lows.append((b, l))
for b, l in lows: K.cull(l, [q for x, q in lows if x != b and (x in ('chest', 'spine', 'pelvis', 'head') or b[:-2] == x[:-2])] if 0 else [], need=3)
area = {b: sum(p.area for p in l.data.polygons) for b, l in lows}; tot = sum(area.values()); nb = int(T * .30)
for b, l in lows:
    K.reduce(l, max(60, int((T - nb) * area[b] / tot * (1.6 if b == 'head' else 1)))); l.vertex_groups.clear(); g = l.vertex_groups.new(name=b); g.add(range(len(l.data.vertices)), 1, 'REPLACE')
lb = obj('l_body', bodym.copy()); lb.vertex_groups.clear()
for i, b in enumerate(BN):
    g = lb.vertex_groups.new(name=b); w = W[:, i]
    for j in np.flatnonzero(w > .02): g.add([int(j)], float(w[j]), 'REPLACE')
d = lb.modifiers.new('c', 'DECIMATE'); d.ratio = nb / K.tris(lb); d.use_collapse_triangulate = True; bpy.context.view_layer.objects.active = lb; bpy.ops.object.modifier_apply(modifier='c')
lo = join([lb] + [l for _, l in lows]); lo.name = N
for p in lo.data.polygons: p.use_smooth = True
lo.data.set_sharp_from_angle(angle=math.radians(42)); K.unwrap(lo, SZ); print(N, 'hoog', sum(K.tris(h) for h in hi), 'laag', K.tris(lo), flush=True)
K.bake(hi, lo, SZ, .012, f'/tmp/out/{N}', spp=6)
ad = bpy.data.armatures.new('rig'); ar = obj('rig', ad); bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = ar; bpy.ops.object.mode_set(mode='EDIT')
for b in BN: e = ad.edit_bones.new(b); e.head = heads[b]; e.tail = V(heads[b]) + V((0, 0, .1))
bpy.ops.object.mode_set(mode='OBJECT'); lo.parent = ar; lo.modifiers.new('a', 'ARMATURE').object = ar
conv = lambda p: [round(p[0], 4), round(p[2], 4), round(-p[1], 4)]
json.dump({'names': [b.replace('.', '') for b in BN], 'heads': [conv(heads[b]) for b in BN], 'handTip': {s: conv(F.X['hand.' + s] @ F.Tl['hand.' + s]) for s in 'LR'}, 'headTop': conv(F.X['head'] @ F.Tl['head']), 'toe': {s: conv(F.X['foot.' + s] @ F.Tl['foot.' + s]) for s in 'LR'}}, open(f'/tmp/out/{N}.json', 'w'))
K.export(lo, f'/tmp/out/{N}'); print('KLAAR', N)
