"""
Render EEVEE previews of the exported cell/tissue GLBs (re-imported, so we see what the web app gets).

  Blender -b --factory-startup --python blender/render_cell_previews.py -- [ids...] [--out DIR] [--nolabels] [--view x,y,z]
                                         [--zoom f] [--aim x,y,z (glTF coords offset)]

Label anchors from models/catalog_cells.json are drawn as small magenta dots.
"""
import bpy, os, sys, json, math
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
MODELS = os.path.normpath(os.path.join(HERE, '..', 'public', 'models'))
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
out = '/private/tmp/claude-501/s/685936291421/scratchpad/cell_previews'
view = Vector((0.55, -0.85, 0.42))
labels_on = True
zoom = 1.0
aim = Vector((0, 0, 0))
ids = []
i = 0
while i < len(argv):
    a = argv[i]
    if a == '--out':
        out = argv[i + 1]; i += 2; continue
    if a == '--zoom':
        zoom = float(argv[i + 1]); i += 2; continue
    if a == '--aim':
        aim = Vector([float(x) for x in argv[i + 1].split(',')]); i += 2; continue
    if a == '--nolabels':
        labels_on = False; i += 1; continue
    if a == '--view':
        view = Vector([float(x) for x in argv[i + 1].split(',')]); i += 2; continue
    ids.append(a); i += 1
os.makedirs(out, exist_ok=True)
cat = json.load(open(os.path.join(MODELS, 'catalog_cells.json')))['items']
if ids:
    cat = [c for c in cat if c['id'] in ids]

for it in cat:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x, sc.render.resolution_y = 960, 720
    sc.render.film_transparent = False
    try:
        sc.view_settings.view_transform = 'AgX'
    except Exception:
        pass
    w = bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.16, 0.18, 0.22, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 1.6
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS, it['file']))
    obs = [o for o in sc.objects if o.type == 'MESH']
    lo = Vector((1e9,) * 3); hi = Vector((-1e9,) * 3)
    for o in obs:
        for v in o.data.vertices:
            p = o.matrix_world @ v.co
            for k in range(3):
                lo[k] = min(lo[k], p[k]); hi[k] = max(hi[k], p[k])
    c = (lo + hi) / 2
    rad = (hi - lo).length / 2
    if labels_on:
        mk = bpy.data.materials.new('marker')
        mk.diffuse_color = (1, 0, 1, 1)
        b = mk.node_tree.nodes['Principled BSDF']
        b.inputs['Emission Color'].default_value = (1, 0, 1, 1)
        b.inputs['Emission Strength'].default_value = 5
        for lab in it['labels']:
            x, y, z = lab['pos']
            bpy.ops.mesh.primitive_uv_sphere_add(radius=0.018, location=(x, -z, y))
            bpy.context.active_object.data.materials.append(mk)
    cam_d = bpy.data.cameras.new('cam')
    cam_d.lens = 50
    cam = bpy.data.objects.new('cam', cam_d)
    sc.collection.objects.link(cam)
    d = view.normalized()
    dist = rad / math.sin(math.radians(17)) / zoom
    c = c + Vector((aim.x, -aim.z, aim.y))
    cam.location = c + d * dist
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam
    for nm, loc, e, col in (('key', (-2, -3, 4), 4.0, (1, 1, 1)), ('rim', (3, 4, 1), 2.0, (0.65, 0.8, 1.0)),
                            ('fill', (2, -3, -1), 1.0, (1, 0.95, 0.9))):
        ld = bpy.data.lights.new(nm, 'SUN')
        ld.energy = e
        ld.color = col
        lo_ = bpy.data.objects.new(nm, ld)
        sc.collection.objects.link(lo_)
        lo_.rotation_euler = (-Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    sc.render.filepath = os.path.join(out, it['id'] + '.png')
    bpy.ops.render.render(write_still=True)
    print('RENDERED', sc.render.filepath)
