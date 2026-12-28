# weapon.py NAAM : bouwt één wapen van de illustrator en bakt het naar een spelmodel
import sys; AV = sys.argv[:]; HERE = __file__.rsplit('/', 1)[0]
exec(open('/tmp/w4/kit.py').read())
emit('wh',(.72,.86,1),3.4); emit('or',(1,.13,.004),2.8); emit('rd',(1,.035,.010),2.2); emit('cy',(.02,.42,1),3.8)
for f in ('g1','g2','g3','g4','g5'): exec(open(f'/tmp/w4/{f}.py').read())
sys.path.insert(0, HERE); import bakelib as K
N = AV[1]; T = int(AV[2]) if len(AV) > 2 else 3200; SZ = int(AV[3]) if len(AV) > 3 else 1024
globals()[N](); bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); hi = []
for o in list(C.objects):
    me = bpy.data.meshes.new_from_object(o.evaluated_get(dg), depsgraph=dg); me.transform(o.matrix_world)
    if o.matrix_world.determinant() < 0: me.flip_normals()
    hi.append(bpy.data.objects.new('h', me)); bpy.data.objects.remove(o)
for h in hi: C.objects.link(h)
def join(objs, name):
    c = [bpy.data.objects.new(name, x.data.copy()) for x in objs]; [C.objects.link(x) for x in c]; bpy.ops.object.select_all(action='DESELECT'); [x.select_set(True) for x in c]; bpy.context.view_layer.objects.active = c[0]; bpy.ops.object.join(); return bpy.context.object
H = join(hi, 'high'); [bpy.data.objects.remove(h) for h in hi]
lo = join([H], N); K.drop_small(lo, .022); K.cull(lo); K.reduce(lo, T)
for p in lo.data.polygons: p.use_smooth = True
lo.data.set_sharp_from_angle(angle=math.radians(38)); K.unwrap(lo, SZ); print(N, 'hoog', K.tris(H), 'laag', K.tris(lo), flush=True)
K.bake([H], lo, SZ, .004, f'/tmp/out/{N}'); K.export(lo, f'/tmp/out/{N}'); print('KLAAR', N)
