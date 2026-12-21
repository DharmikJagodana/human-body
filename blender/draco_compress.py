"""Re-export models/{mol,cell,tissue}_*.glb with Draco compression (in place). Run after the builders:
   Blender -b --factory-startup --python blender/draco_compress.py
"""
import bpy, os, glob
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'public', 'models')
props = {p.identifier for p in bpy.ops.export_scene.gltf.get_rna_type().properties}
for path in sorted(glob.glob(os.path.join(OUT, '*.glb'))):
    fn = os.path.basename(path)
    if not fn.startswith(('mol_', 'cell_', 'tissue_')): continue
    with open(path, 'rb') as f:
        if b'KHR_draco_mesh_compression' in f.read(200000): continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    before = os.path.getsize(path)
    kw = dict(filepath=path, export_format='GLB', export_yup=True, export_extras=True,
              export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
              export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_color_quantization=8)
    if 'export_vertex_color' in props: kw['export_vertex_color'] = 'ACTIVE'
    if 'export_all_vertex_colors' in props: kw['export_all_vertex_colors'] = True
    bpy.ops.export_scene.gltf(**kw)
    print('DRACO', fn, f'{before/1e6:.2f} -> {os.path.getsize(path)/1e6:.2f} MB', flush=True)
