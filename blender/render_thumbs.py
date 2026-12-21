"""Render a small preview image of every catalog model -> models/thumbs.json ({id: "data:image/jpeg;base64,..."}).

  Blender -b --factory-startup --python blender/render_thumbs.py [-- id1 id2 ...]   (ids: only re-render these)
"""
import bpy, os, sys, json, glob, base64, math
from mathutils import Vector

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
M = os.path.join(ROOT, 'public', 'models')
TMP = os.path.join(ROOT, 'blender', 'output', 'thumbs'); os.makedirs(TMP, exist_ok=True)
only = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

items = []
for cat in ('catalog_anatomy.json', 'catalog_cells.json', 'catalog_molecules.json'):
    p = os.path.join(M, cat)
    if not os.path.exists(p): continue
    d = json.load(open(p))
    for it in d.get('organs', []) + d.get('items', []):
        items.append((it['id'], it['file']))
items.append(('body', None))

out_path = os.path.join(M, 'thumbs.json')
thumbs = json.load(open(out_path)) if os.path.exists(out_path) else {}

def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
    try: sc.eevee.taa_render_samples = 24
    except Exception: pass
    sc.render.resolution_x, sc.render.resolution_y = 360, 270
    sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 82
    sc.view_settings.view_transform = 'AgX' if 'AgX' in [v.identifier for v in sc.view_settings.bl_rna.properties['view_transform'].enum_items] else 'Filmic'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
    bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.012, 0.018, 0.022, 1); bg.inputs[1].default_value = 1.0
    for loc, e, col in (((-3, -4, 5), 4.0, (1, 0.97, 0.93)), ((4, 2, 2), 2.0, (0.65, 0.8, 1.0)), ((0, 5, -1), 1.5, (1, 1, 1))):
        L = bpy.data.lights.new('l', 'SUN'); L.energy = e; L.color = col
        o = bpy.data.objects.new('l', L); sc.collection.objects.link(o)
        o.rotation_euler = (Vector((0, 0, 0)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return sc

def frame(sc, objs):
    mn = Vector((1e9,) * 3); mx = Vector((-1e9,) * 3)
    for o in objs:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c); mn = Vector(map(min, mn, w)); mx = Vector(map(max, mx, w))
    c = (mn + mx) / 2; size = (mx - mn)
    cam = bpy.data.cameras.new('c'); cam.lens = 50
    co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co
    d = Vector((0.35, -1.0, 0.3)).normalized()
    r = max(size.x * 0.75, size.z, size.y * 0.6) * 0.5
    dist = r / math.tan(cam.angle_y / 2) * 1.15 + size.y * 0.5
    co.location = c + d * dist
    co.rotation_euler = (c - co.location).to_track_quat('-Z', 'Y').to_euler()
    cam.clip_end = dist * 10; cam.clip_start = dist / 1000

def render(id_, files):
    sc = setup()
    for f in files:
        bpy.ops.import_scene.gltf(filepath=os.path.join(M, f))
    objs = [o for o in sc.objects if o.type == 'MESH']
    for o in objs:   # the body thumbnail: hide skin; keep it soft
        for m in o.data.materials:
            if m and m.name.startswith('skin'): o.hide_render = True
    frame(sc, [o for o in objs if not o.hide_render])
    p = os.path.join(TMP, id_ + '.jpg'); sc.render.filepath = p
    bpy.ops.render.render(write_still=True)
    thumbs[id_] = 'data:image/jpeg;base64,' + base64.b64encode(open(p, 'rb').read()).decode()
    print('THUMB', id_, os.path.getsize(p), flush=True)

for id_, f in items:
    if only and id_ not in only: continue
    if id_ == 'body':
        files = [os.path.basename(x) for x in sorted(glob.glob(os.path.join(M, 'anat_*.glb'))) if not x.endswith(('anat_skin.glb', 'anat_muscles.glb'))]
    else:
        files = [f]
    try: render(id_, files)
    except Exception as e: print('FAIL', id_, e, flush=True)
    json.dump(thumbs, open(out_path, 'w'))
print('DONE', len(thumbs))
