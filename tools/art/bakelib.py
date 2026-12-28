# Gedeelde bakfuncties: zwaar Blender-model naar licht spelmodel met texturen (kleur+gloed, normaal+ruwheid+metaal)
import bpy, bmesh, math, os, numpy as np
def rewire(mode):
    """Stuur één materiaaleigenschap naar emissie, zodat EMIT-bakken ook voor metaal klopt."""
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        t = m.node_tree; out = next((n for n in t.nodes if n.type == 'OUTPUT_MATERIAL'), None)
        if not out: continue
        if 'src' not in m:
            l = out.inputs[0].links; m['src'] = l[0].from_node.name if l else ''
        s = t.nodes.get(m['src'])
        if not s: continue
        if mode == 'orig': t.links.new(s.outputs[0], out.inputs[0]); continue
        e = t.nodes.get('BK') or t.nodes.new('ShaderNodeEmission'); e.name = 'BK'; e.inputs[1].default_value = 1
        for l in list(e.inputs[0].links): t.links.remove(l)
        def feed(inp, cv):
            if inp.links: t.links.new(inp.links[0].from_socket, e.inputs[0])
            else:
                v = inp.default_value; e.inputs[0].default_value = tuple(v)[:3] + (1,) if hasattr(v, '__len__') else (v, v, v, 1)
        if s.type == 'MIX_SHADER' and s.inputs[1].links and s.inputs[1].links[0].from_node.type == 'EMISSION':   # plasma en kristal achter glas
            q = s.inputs[1].links[0].from_node
            if mode == 'color': feed(q.inputs[0], 1)
            elif mode == 'emit': feed(q.inputs[1], 0)
            else: e.inputs[0].default_value = (.12,) * 3 + (1,) if mode == 'rough' else (0, 0, 0, 1)
        elif s.type == 'BSDF_PRINCIPLED':
            if mode == 'color': feed(s.inputs['Base Color'], 1)
            elif mode == 'rough': feed(s.inputs['Roughness'], 0)
            elif mode == 'metal': feed(s.inputs['Metallic'], 0)
            else: e.inputs[0].default_value = (0, 0, 0, 1)
        elif s.type == 'EMISSION':
            c = s.inputs[0].default_value; k = max(max(c[:3]), 1e-4)
            glow = s.inputs[1].default_value > .8 and k > .05
            if mode == 'color': e.inputs[0].default_value = tuple(v / k for v in c[:3]) + (1,) if glow else tuple(c)
            elif mode == 'emit': e.inputs[0].default_value = (1, 1, 1, 1) if glow else (0, 0, 0, 1)
            else: e.inputs[0].default_value = (.5,) * 3 + (1,) if mode == 'rough' else (0, 0, 0, 1)
        else: e.inputs[0].default_value = (.02,) * 3 + (1,) if mode == 'color' else (.3,) * 3 + (1,) if mode == 'rough' else (0, 0, 0, 1)
        t.links.new(e.outputs[0], out.inputs[0])
def islands(me):
    bm = bmesh.new(); bm.from_mesh(me); seen = set(); out = []
    for v in bm.verts:
        if v.index in seen: continue
        st = [v]; seen.add(v.index); comp = []
        while st:
            a = st.pop(); comp.append(a.index)
            for e in a.link_edges:
                b = e.other_vert(a)
                if b.index not in seen: seen.add(b.index); st.append(b)
        out.append(comp)
    bm.free(); return out
def drop_small(o, size):
    """Verwijder losse onderdeeltjes (bouten, letters); die komen in de textuur terecht."""
    me = o.data; co = np.empty(len(me.vertices) * 3, 'f4'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); kill = []
    for c in islands(me):
        p = co[c]
        d = np.sort(p.max(0) - p.min(0))
        if d[2] < size or d[1] < size * .45: kill += c
    bm = bmesh.new(); bm.from_mesh(me); bm.verts.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.verts[i] for i in kill], context='VERTS'); bm.to_mesh(me); bm.free()
def cull(o, others=(), n=64, need=2):
    """Verwijder vlakken die je van buiten nooit ziet, zodat textuur en driehoeken naar de zichtbare kant gaan."""
    from mathutils.bvhtree import BVHTree; from mathutils import Vector
    trees = []
    for q in [o, *others]:
        me = q.data; trees.append(BVHTree.FromPolygons([v.co[:] for v in me.vertices], [p.vertices[:] for p in me.polygons]))
    ds = []
    for i in range(n):
        z = 1 - (2 * i + 1) / n; r = math.sqrt(1 - z * z); a = i * 2.399963; ds.append(Vector((r * math.cos(a), r * math.sin(a), z)))
    kill = set()
    for p in o.data.polygons:
        nr = p.normal; c = p.center + nr * .0012; free = 0
        pts = [c] + [c.lerp(o.data.vertices[v].co + nr * .0012, .6) for v in p.vertices[:4]]
        for i, d in enumerate(ds):
            if d.dot(nr) < .08: continue
            q = pts[i % len(pts)]
            if all(t.ray_cast(q, d)[0] is None for t in trees):
                free += 1
                if free >= need: break
        if free < need: kill.add(p.index)
    bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table(); bmesh.ops.delete(bm, geom=[bm.faces[i] for i in kill], context='FACES'); bm.to_mesh(o.data); bm.free(); print('onzichtbaar weg', len(kill), 'over', len(o.data.polygons), flush=True)
def tris(o): return sum(len(p.vertices) - 2 for p in o.data.polygons)
def reduce(o, target):
    bpy.context.view_layer.objects.active = o
    d = o.modifiers.new('p', 'DECIMATE'); d.decimate_type = 'DISSOLVE'; d.angle_limit = math.radians(4); bpy.ops.object.modifier_apply(modifier='p')
    n = tris(o)
    if n > target:
        d = o.modifiers.new('c', 'DECIMATE'); d.ratio = target / n; d.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='c')
def unwrap(o, size):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
    while o.data.uv_layers: o.data.uv_layers.remove(o.data.uv_layers[0])
    o.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(62), island_margin=3 / size, area_weight=.2, scale_to_bounds=False)
    try: bpy.ops.uv.pack_islands(margin=3 / size, rotate=True, shape_method='AABB')
    except Exception as e: print('pack', e)
    bpy.ops.object.mode_set(mode='OBJECT')
def bake(high, low, size, ext, out, spp=8, maxray=0):
    S = bpy.context.scene; S.render.engine = 'CYCLES'; S.cycles.device = 'CPU'; S.cycles.samples = spp; S.cycles.use_denoising = False
    S.render.bake.use_selected_to_active = True; S.render.bake.cage_extrusion = ext; S.render.bake.max_ray_distance = maxray; S.render.bake.margin = 6; S.render.bake.use_clear = True
    m = bpy.data.materials.new('low'); m.use_nodes = True; low.data.materials.clear(); low.data.materials.append(m)
    for p in low.data.polygons: p.material_index = 0
    n = m.node_tree.nodes.new('ShaderNodeTexImage'); m.node_tree.nodes.active = n; m['src'] = '__none__'
    bpy.ops.object.select_all(action='DESELECT'); [h.select_set(True) for h in high]; low.select_set(True); bpy.context.view_layer.objects.active = low; R = {}
    for k in ('normal', 'color', 'rough', 'metal', 'emit', 'ao'):
        full = size; sz = size if k == 'color' or size < 2048 else size // 2
        im = bpy.data.images.new(k, sz, sz, float_buffer=True); im.colorspace_settings.name = 'Non-Color'; n.image = im
        S.cycles.samples = {'normal': 6, 'ao': 24, 'color': spp}.get(k, spp)
        if k in ('normal', 'ao'): rewire('orig')
        else: rewire(k)
        bpy.ops.object.bake(type={'normal': 'NORMAL', 'ao': 'AO'}.get(k, 'EMIT'))
        a = np.empty(sz * sz * 4, 'f4'); im.pixels.foreach_get(a); R[k] = a.reshape(sz, sz, 4)[::-1, :, :3].copy(); print('bak', k, flush=True)
    from PIL import Image
    srgb = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.clip(x, 1e-6, None) ** (1 / 2.4) - .055)
    e = np.clip(R['emit'][..., :1], 0, 1); ao = np.clip(R['ao'].mean(-1, keepdims=True), 0, 1)
    if e.shape[0] != size: e, ao = (np.repeat(np.repeat(x, 2, 0), 2, 1) for x in (e, ao))
    c = np.clip(R['color'], 0, 1) * np.where(e > .3, 1, .45 + .55 * ao)
    A = np.concatenate([srgb(c), e], -1); B = np.concatenate([R['normal'][..., :2], np.clip(R['rough'][..., :1], .04, 1), np.clip(R['metal'][..., :1], 0, 1)], -1)
    for nme, x in (('a', A), ('b', B)): Image.fromarray((np.clip(x, 0, 1) * 255 + .5).astype('u1')).save(f'{out}_{nme}.png')
def export(o, out):
    o.data.materials.clear(); bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    if o.parent: o.parent.select_set(True)
    bpy.ops.export_scene.gltf(filepath=out + '.glb', use_selection=True, export_apply=False, export_tangents=False, export_materials='NONE', export_yup=True, export_animations=False, export_skins=bool(o.parent))
