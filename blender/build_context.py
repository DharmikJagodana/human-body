"""Low-detail copies of the skin and the skeleton, for the see-through body drawn around a single organ.

That body is a faint glass outline behind the organ, so it needs far fewer triangles than the full models, and a phone
downloads about a quarter of the bytes. Object names and extras are kept, so the parts the organ model has itself can
still be left out of the outline (src/modules/explore.js, addBodyContext).

  blender -b -P blender/build_context.py
writes public/models/anat_skin_lo.glb and anat_skeleton_lo.glb from anat_skin.glb and anat_skeleton.glb.
"""
import bpy, os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'models')
JOBS = [('anat_skin', 0.22), ('anat_skeleton', 0.12)]   # share of the vertices kept
MIN_KEEP = 40                                          # tiny bones keep this many vertices, so they keep their shape

for name, ratio in JOBS:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(ROOT, name + '.glb'))
    objs = [o for o in bpy.data.objects if o.type == 'MESH']
    before = sum(len(o.data.vertices) for o in objs)
    for o in objs:
        n = len(o.data.vertices)
        if n > MIN_KEEP:
            m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = max(ratio, min(1.0, MIN_KEEP / n))
    for o in bpy.data.objects: o.select_set(o.type == 'MESH')
    bpy.context.view_layer.objects.active = objs[0]
    out = os.path.join(ROOT, name + '_lo.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                              export_extras=True, export_materials='NONE', export_draco_mesh_compression_enable=True,
                              export_draco_mesh_compression_level=6, export_draco_position_quantization=11,
                              export_draco_normal_quantization=7)
    print('context:', name, before, 'verts ->', f'{os.path.getsize(out) / 1e3:.0f} KB')
