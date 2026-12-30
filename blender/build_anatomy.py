"""
Real whole-body anatomy from BodyParts3D (DBCLS, CC BY 4.0), assembled in Blender.

  BodyParts3D, (c) The Database Center for Life Science, licensed under CC Attribution 4.0 International.

Run first (once):   python3 -I tools/index_bodyparts.py && python3 -I tools/classify_bodyparts.py
Then:  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python blender/build_anatomy.py
Only some organs, from the saved full-body file:  ANAT_ORGANS=thymus,hand Blender -b --factory-startup --python blender/build_anatomy.py

Produces
  blender/output/human_body_full.blend   every part at full resolution, one collection per body system
  models/anat_<system>.glb               decimated + Draco-compressed systems for the web app
  models/organ_<organ>.glb               full-resolution organ groups (heart, brain, lungs, ...)
  models/catalog_anatomy.json            systems and organs
  models/catalog_parts.json              every part's name/system/centroid (glTF coords, metres)

All coordinates stay in body space (metres, feet on the floor at y=0, facing +Z in glTF) so every file lines up.
Lungs, liver and thyroid are missing from the BodyParts3D 4.0 IS-A set; they are reconstructed as volumes that
wrap the real airway / hepatic vessel trees (voxel remesh of the trees, smoothed) and marked "reconstructed".
"""
import bpy, bmesh, json, os, re, math, sys, time
from mathutils import Vector, Matrix

ROOT = os.path.normpath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
D = os.path.join(ROOT, 'data', 'bodyparts3d')
OBJ = os.path.join(D, 'obj', 'isa_BP3D_4.0_obj_99')
OUT = os.path.join(ROOT, 'public', 'models')
FULL = os.path.join(ROOT, 'blender', 'output', 'human_body_full.blend')
os.makedirs(os.path.dirname(FULL), exist_ok=True)
T0 = time.time()
def log(*a): print(f'[{time.time() - T0:6.1f}s]', *a, flush=True)

idx = {h['id']: h for h in json.load(open(os.path.join(D, 'index.json')))}
systems = json.load(open(os.path.join(D, 'systems.json')))

# ------------------------------------------------------------------ materials
def hexlin(h): return tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5))
MATS = {}
def mat(key, hexcol, rough=0.55, alpha=1.0, metal=0.0, sheen=0.0):
    if key in MATS: return MATS[key]
    m = bpy.data.materials.new(key)
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*hexlin(hexcol), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        try: m.surface_render_method = 'BLENDED'
        except Exception: pass
    m.diffuse_color = (*hexlin(hexcol), alpha)
    MATS[key] = m
    return m

# (regex on lower-case name, material key, colour, roughness, alpha) — first match wins
PALETTE = [
    (r'^skin$', 'skin', '#d9a58a', 0.5, 0.25),
    (r'hair|eyebrow', 'hair', '#3a2a20', 0.8, 1),
    (r'cavity of (left|right) (atrium|ventricle)', 'blood_cavity', '#7a0f14', 0.3, 0.6),
    (r'cusp|leaflet|chordae', 'valve', '#ead9b5', 0.45, 1),
    (r'papillary', 'heart_muscle', '#8e2222', 0.45, 1),
    (r'wall of (left|right) atrium', 'atrium_wall', '#b0403e', 0.45, 1),
    (r'wall of ventricle', 'ventricle_wall', '#8e2222', 0.45, 1),
    (r'coronary|interventricular branch|septal branch|right anterior branch|conus branch|posterior interventricular', 'coronary_artery', '#e0b020', 0.4, 1),
    (r'cardiac vein|coronary sinus|vein of left ventricle', 'cardiac_vein', '#4a6fd0', 0.4, 1),
    (r'pulmonary (artery|trunk)|segmental pulmonary artery|subsegmental pulmonary', 'pulmonary_artery', '#3f63c8', 0.4, 1),
    (r'pulmonary vein', 'pulmonary_vein', '#d23a3a', 0.4, 1),
    (r'portal vein|portal', 'portal_vein', '#5a4fb0', 0.4, 1),
    (r'tooth', 'tooth', '#f3eee0', 0.25, 1),
    (r'\bbone\b', 'bone', '#e8dfc8', 0.6, 1),   # bones filed outside the skeleton system (palatine, hyoid)
    (r'tongue', 'tongue', '#c8606a', 0.5, 1),
    (r'gingiva|lip', 'gum', '#d97f85', 0.5, 1),
    (r'liver|caudate lobe', 'liver', '#6e2420', 0.35, 1),
    (r'biliary|bile|cystic duct|hepatic duct|gallbladder', 'bile', '#4f8f3f', 0.4, 1),
    (r'pancrea', 'pancreas', '#e3c07a', 0.6, 1),
    (r'stomach', 'stomach', '#d9887a', 0.5, 1),
    (r'esophag|oesophag|pharyn', 'esophagus', '#d48a86', 0.5, 1),
    (r'colon|cecum|caecum|rectum|appendix|\banal\b|taenia|mesocolon|mesoappendix', 'colon', '#c48868', 0.55, 1),   # \b: not "canaliculus"
    (r'duodenum|jejunum|ileum|ileocecal|mesentery|intestin', 'small_intestine', '#e3a28a', 0.5, 1),
    (r'salivary|parotid|submandibular gland|sublingual gland', 'gland', '#e2b28a', 0.6, 1),
    (r'kidney', 'kidney', '#8c2f2a', 0.4, 1),
    (r'adrenal|suprarenal', 'adrenal', '#d7a03a', 0.55, 1),
    (r'ureter|urethra', 'ureter', '#e0c890', 0.5, 1),
    (r'bladder', 'bladder', '#e2b2a0', 0.55, 1),
    (r'spleen', 'spleen', '#6c2c4a', 0.45, 1),
    (r'thymus|thyroid gland|lymph', 'gland_pink', '#e7b9a6', 0.6, 1),
    (r'testis|epididym|penis|prostate|deferent|seminal|scrot|spermatic', 'reproductive', '#d58d8d', 0.55, 1),
    (r'white matter|corpus callosum|internal capsule|fornix|commissure|cerebral peduncle|peduncle', 'white_matter', '#efe4d6', 0.6, 1),
    (r'\bretina\b', 'retina', '#c84a4a', 0.5, 1),   # not "retinaculum"
    (r'vitreous|anterior chamber|lens|cornea', 'eye_clear', '#cfe8f0', 0.05, 0.35),
    (r'iris', 'iris', '#5a3e24', 0.5, 1),
    (r'choroid plexus', 'choroid_plexus', '#c9737a', 0.5, 1),
    (r'sclera|eyeball|choroid(?! plexus)|ciliary (body|process|muscle)|ciliaris', 'sclera', '#f2eee6', 0.4, 1),
    (r'lacrimal', 'lacrimal', '#e8c0b0', 0.5, 1),
    (r'ventricle of brain|lateral ventricle|third ventricle|fourth ventricle|aqueduct|central canal', 'csf', '#9fd0e6', 0.2, 0.5),
    (r'spinal cord|medulla oblongata|pons|midbrain|thalam|hypothal|mammillary|tuber cinereum|habenula|pineal|pituitary|geniculate|colliculus', 'deep_brain', '#e2c2b8', 0.55, 1),
    (r'nerve|ganglion|plexus|olfactory|optic chiasm|optic tract', 'nerve', '#f0cf48', 0.45, 1),
    (r'gyrus|lobe|cortex|cerebell|hippocamp|amygdal|insula|cuneus|precuneus|caudate|putamen|globus|claustrum|cerebr|brain|septum of telencephalon|stria|lamina terminalis', 'gray_matter', '#d6a4a0', 0.55, 1),
    (r'bronch|trachea', 'airway', '#efd6c6', 0.5, 1),
    (r'cartilage|meniscus|disc|epiglott|tarsal plate|articular|trochlea', 'cartilage', '#bdd6dc', 0.35, 1),
    (r'diaphragm', 'diaphragm', '#b0443c', 0.5, 1),
    (r'tendon|aponeurosis|ligament|fascia|retinaculum|tract|membrane|raphe|linea alba|tendinous|ring', 'tendon', '#e9dfc6', 0.4, 1),
]
SYS_DEFAULT = {
    'skeleton': ('bone', '#e8dfc8', 0.6, 1), 'muscles': ('muscle', '#a8352f', 0.5, 1), 'arteries': ('artery', '#c8262c', 0.35, 1),
    'veins': ('vein', '#2f5bb8', 0.35, 1), 'nervous': ('gray_matter', '#d6a4a0', 0.55, 1), 'digestive': ('small_intestine', '#e3a28a', 0.5, 1),
    'respiratory': ('larynx_muscle', '#b5443e', 0.5, 1), 'heart': ('heart_muscle', '#8e2222', 0.45, 1), 'urinary': ('kidney', '#8c2f2a', 0.4, 1),
    'lymphoid': ('gland_pink', '#e7b9a6', 0.6, 1), 'reproductive': ('reproductive', '#d58d8d', 0.55, 1), 'skin': ('skin', '#d9a58a', 0.5, 0.25),
    'other': ('other', '#bbbbbb', 0.6, 1),
}
def material_for(name, sysname):
    n = name.lower()
    if sysname in ('skeleton',) and not re.search(r'cartilage|meniscus|disc|membrane|tarsal plate', n):
        return mat(*SYS_DEFAULT['skeleton'])
    if sysname == 'arteries' and not re.search(r'pulmonary|coronary', n): return mat(*SYS_DEFAULT['arteries'])
    if sysname == 'veins' and not re.search(r'pulmonary|portal|cardiac', n): return mat(*SYS_DEFAULT['veins'])
    if sysname == 'muscles' and not re.search(r'tendon|aponeurosis|ligament|fascia|retinaculum|tract|membrane|raphe|linea alba|tendinous|ring', n):
        return mat(*SYS_DEFAULT['muscles'])
    for rx, key, col, rough, alpha in PALETTE:
        if re.search(rx, n): return mat(key, col, rough, alpha)
    return mat(*SYS_DEFAULT.get(sysname, SYS_DEFAULT['other']))

# ------------------------------------------------------------------ OBJ reading
def read_obj(path):
    V, F = [], []
    with open(path, errors='ignore') as fh:
        for line in fh:
            if line.startswith('v '):
                p = line.split(); V.append((float(p[1]), float(p[2]), float(p[3])))
            elif line.startswith('f '):
                F.append([int(t.split('/')[0]) - 1 for t in line.split()[1:]])
    return V, F

# body-space transform: mm -> m, centre x/y on the skin, feet on the floor
def body_transform():
    sk = [i for i, h in idx.items() if h.get('name') == 'Skin']
    mins, maxs = [1e9] * 3, [-1e9] * 3
    for i in sk:
        V, _ = read_obj(os.path.join(OBJ, i + '.obj'))
        for v in V:
            for k in range(3): mins[k] = min(mins[k], v[k]); maxs[k] = max(maxs[k], v[k])
    cx, cy = (mins[0] + maxs[0]) / 2, (mins[1] + maxs[1]) / 2
    log('skin bounds mm', mins, maxs)
    return Matrix.Translation((-cx * 0.001, -cy * 0.001, -mins[2] * 0.001)) @ Matrix.Scale(0.001, 4)

def safe(n):
    n = re.sub(r'[^A-Za-z0-9]+', '_', n).strip('_')
    return n[:60] or 'part'

# ------------------------------------------------------------------ build scene
def clear():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    for c in list(bpy.data.collections): bpy.data.collections.remove(c)
    for m in list(bpy.data.meshes): bpy.data.meshes.remove(m)

def collection(name):
    c = bpy.data.collections.get(name)
    if not c:
        c = bpy.data.collections.new(name); bpy.context.scene.collection.children.link(c)
    return c

def make_obj(name, verts, faces, M, sysname, label, fma='', reconstructed=False):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.validate(clean_customdata=False)
    me.transform(M)
    for p in me.polygons: p.use_smooth = True
    ob = bpy.data.objects.new(name, me)
    collection(sysname).objects.link(ob)
    me.materials.append(material_for(label, sysname))
    ob['label'] = label; ob['system'] = sysname; ob['fma'] = fma
    if reconstructed: ob['reconstructed'] = True
    return ob

def import_all(M):
    used = {}
    n = 0
    for i, h in sorted(idx.items()):
        s = systems.get(i, 'other')
        if s == 'other' or not h.get('name'): continue
        V, F = read_obj(os.path.join(OBJ, i + '.obj'))
        if not V or not F: continue
        nm = safe(h['name'])
        if nm in used: used[nm] += 1; nm = f'{nm[:56]}_{used[nm]}'
        else: used[nm] = 0
        ob = make_obj(nm, V, F, M, s, h['name'][0].upper() + h['name'][1:], h.get('fma', ''))
        ob['bp3d'] = i
        n += 1
        if n % 300 == 0: log('imported', n)
    log('imported total', n)

# ------------------------------------------------------------------ reconstructed organs
def wrap_volume(name, sources, sysname, label, voxel=0.006, radius=0.018, smooth_iter=12, limit=None, keep=None):
    """Organ volume that wraps a set of real trees: spheres on their vertices -> voxel remesh -> smooth."""
    bm = bmesh.new()
    pts = []
    allv = sum(len(o.data.vertices) for o in sources)
    step = max(1, allv // 12000)
    for ob in sources:
        mw = ob.matrix_world
        vs = ob.data.vertices
        pts += [mw @ vs[k].co for k in range(0, len(vs), step)]
    log('wrap', name, len(sources), 'sources', len(pts), 'points')
    if keep: pts = [p for p in pts if keep(p)]
    proto = bmesh.new(); bmesh.ops.create_icosphere(proto, subdivisions=1, radius=radius)
    pv = [v.co.copy() for v in proto.verts]; pf = [[v.index for v in f.verts] for f in proto.faces]; proto.free()
    V, F = [], []
    for p in pts:
        b = len(V); V += [p + c for c in pv]; F += [[b + i for i in f] for f in pf]
    bm.free(); bm = None
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in V], [], F)
    ob = bpy.data.objects.new(name, me); collection(sysname).objects.link(ob)
    rm = ob.modifiers.new('remesh', 'REMESH'); rm.mode = 'VOXEL'; rm.voxel_size = voxel
    sm = ob.modifiers.new('smooth', 'LAPLACIANSMOOTH'); sm.iterations = smooth_iter; sm.lambda_factor = 1.5
    dg = bpy.context.evaluated_depsgraph_get()
    me2 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear(); ob.data = me2
    for p in me2.polygons: p.use_smooth = True
    me2.materials.clear(); me2.materials.append(material_for(label, sysname))
    ob['label'] = label; ob['system'] = sysname; ob['reconstructed'] = True
    log('reconstructed', name, len(me2.vertices), 'verts from', len(pts), 'points')
    return ob

def reconstruct():
    objs = list(bpy.data.objects)
    by = lambda rx: [o for o in objs if re.search(rx, o['label'], re.I)]
    trees_r = by(r'^right .*bronchial tree|^(lateral|medial) segmental bronchial tree|right main bronchus')
    trees_l = by(r'^left .*bronchial tree|lingular bronchial tree|left main bronchus')
    pul = by(r'pulmonary (artery|vein)|segmental pulmonary|subsegmental pulmonary')
    def side(o):  # mean x of mesh (body x: +x = patient's left)
        vs = o.data.vertices; st = max(1, len(vs) // 50); xs = [(o.matrix_world @ vs[k].co).x for k in range(0, len(vs), st)]
        return sum(xs) / max(1, len(xs))
    trees_r = [o for o in trees_r if side(o) < 0] + [o for o in pul if side(o) < -0.03]
    trees_l = trees_l + [o for o in pul if side(o) > 0.03]
    mat('lung', '#e7a3a3', 0.6, 0.45)
    PALETTE.insert(0, (r'lung', 'lung', '#e7a3a3', 0.6, 0.45))
    lr = wrap_volume('Right_lung', trees_r, 'respiratory', 'Right lung (reconstructed)', radius=0.03, voxel=0.007, smooth_iter=20)
    ll = wrap_volume('Left_lung', trees_l, 'respiratory', 'Left lung (reconstructed)', radius=0.03, voxel=0.007, smooth_iter=20)
    PALETTE.insert(0, (r'liver', 'liver', '#6e2420', 0.35, 1))
    liv = by(r'hepatic|portal vein|caudate lobe|biliary')
    liv = [o for o in liv if o['system'] != 'arteries' or 'hepatic' in o['label'].lower()]
    liver_shape(liv)
    # thyroid: butterfly below thyroid cartilage
    tc = [o for o in objs if o['label'] == 'Thyroid cartilage']
    if tc:
        c = sum((tc[0].matrix_world @ v.co for v in tc[0].data.vertices), Vector()) / len(tc[0].data.vertices)
        bm = bmesh.new()
        for sgn in (-1, 1):
            r = bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=1.0)
            for v in r['verts']: v.co = Vector((v.co.x * 0.011 + sgn * 0.017, v.co.y * 0.009 - 0.004, v.co.z * 0.024 - 0.035))
        r = bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1.0)
        for v in r['verts']: v.co = Vector((v.co.x * 0.012, v.co.y * 0.006 - 0.011, v.co.z * 0.007 - 0.045))
        me = bpy.data.meshes.new('Thyroid_gland'); bm.to_mesh(me); bm.free(); me.transform(Matrix.Translation(c))
        for p in me.polygons: p.use_smooth = True
        ob = bpy.data.objects.new('Thyroid_gland', me); collection('lymphoid').objects.link(ob)
        me.materials.append(mat('thyroid', '#c9645a', 0.5)); ob['label'] = 'Thyroid gland (reconstructed)'; ob['system'] = 'lymphoid'; ob['reconstructed'] = True

def liver_shape(vessels):
    """Wedge-shaped liver sized to the intrahepatic vessel trees: thick right lobe, thin left lobe, domed
    diaphragmatic surface, flatter visceral surface that rises to the left."""
    pts = []
    for o in vessels:
        if not re.search(r'hepatic vein|portal vein|biliary|caudate|hepatic artery|branch of (left|right)', o['label'], re.I): continue
        vs = o.data.vertices; st = max(1, len(vs) // 300)
        pts += [o.matrix_world @ vs[k].co for k in range(0, len(vs), st)]
    def pct(a, q): a = sorted(a); return a[int(q * (len(a) - 1))]
    lo = Vector([pct([p[i] for p in pts], 0.03) for i in range(3)]); hi = Vector([pct([p[i] for p in pts], 0.97) for i in range(3)])
    c = (lo + hi) / 2; h = (hi - lo) / 2
    h = Vector((max(h.x * 1.25, 0.10), max(h.y * 1.3, 0.06), max(h.z * 1.35, 0.075)))
    c.x -= h.x * 0.08; c.z += h.z * 0.1
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=72, v_segments=40, radius=1.0)
    for v in bm.verts:
        u, w, z = v.co.x, v.co.y, v.co.z          # u: -1 = patient's right, +1 = left
        t = 1.0 - 0.72 * max(0.0, (u + 1) / 2) ** 1.4     # thickness falls toward the left lobe
        zz = z * (1.0 if z > 0 else 0.55)          # domed top, flatter underside
        zz = zz * t + 0.35 * ((u + 1) / 2) * (1 - t) * 0.6 - 0.05 * u
        ww = w * (0.55 + 0.45 * t)
        v.co = Vector((c.x + u * h.x, c.y + ww * h.y, c.z + zz * h.z))
    me = bpy.data.meshes.new('Liver'); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    ob = bpy.data.objects.new('Liver', me); collection('digestive').objects.link(ob)
    sm = ob.modifiers.new('s', 'LAPLACIANSMOOTH'); sm.iterations = 6
    dg = bpy.context.evaluated_depsgraph_get(); me2 = bpy.data.meshes.new_from_object(ob.evaluated_get(dg)); ob.modifiers.clear(); ob.data = me2
    for p in me2.polygons: p.use_smooth = True
    me2.materials.clear(); me2.materials.append(mat('liver_glass', '#8a2e26', 0.35, 0.55))
    ob['label'] = 'Liver (reconstructed)'; ob['system'] = 'digestive'; ob['reconstructed'] = True
    log('liver', [round(x, 3) for x in c], [round(x, 3) for x in h])

# ------------------------------------------------------------------ export helpers
def to3(p): return [round(p[0], 4), round(p[2], 4), round(-p[1], 4)]

def centroid(o):
    vs = o.data.vertices; step = max(1, len(vs) // 200)
    s = Vector(); k = 0
    for i in range(0, len(vs), step): s += o.matrix_world @ vs[i].co; k += 1
    return s / max(1, k)

def bounds(objs):
    mn = Vector((1e9,) * 3); mx = Vector((-1e9,) * 3)
    for o in objs:
        for c in o.bound_box:
            w = o.matrix_world @ Vector(c)
            mn = Vector(map(min, mn, w)); mx = Vector(map(max, mx, w))
    return mn, mx

def export(objs, fname, target_verts=None, min_keep=400):
    for o in bpy.data.objects: o.select_set(False)
    total = sum(len(o.data.vertices) for o in objs)
    ratio = 1.0 if not target_verts else min(1.0, target_verts / max(1, total))
    mods = []
    for o in objs:
        o.select_set(True)
        if ratio < 0.999 and len(o.data.vertices) > min_keep:
            r = max(ratio, min(1.0, min_keep / len(o.data.vertices)))
            m = o.modifiers.new('dec', 'DECIMATE'); m.ratio = r; mods.append((o, m))
    bpy.context.view_layer.objects.active = objs[0]
    path = os.path.join(OUT, fname)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_yup=True,
                              export_extras=True, export_draco_mesh_compression_enable=True,
                              export_draco_mesh_compression_level=6, export_draco_position_quantization=12,
                              export_draco_normal_quantization=8)
    for o, m in mods: o.modifiers.remove(m)
    log('exported', fname, f'{os.path.getsize(path) / 1e6:.2f} MB', 'from', total, 'verts, ratio', round(ratio, 3))

# ------------------------------------------------------------------ organ groups (full resolution)
def organ_groups():
    objs = [o for o in bpy.data.objects if o.type == 'MESH']
    L = lambda o: o['label'].lower()
    S = lambda o: o['system']
    heart = [o for o in objs if S(o) == 'heart']
    hmn, hmx = bounds(heart)
    pad = Vector((0.03, 0.03, 0.05))
    def near(o, mn, mx):
        c = centroid(o); return all(mn[k] - pad[k] <= c[k] <= mx[k] + pad[k] for k in range(3))
    def inside(o, mn, mx, pad=0.06):
        b0, b1 = bounds([o]); return all(mn[k] - pad <= b0[k] and b1[k] <= mx[k] + pad for k in range(3))
    great = [o for o in objs if S(o) in ('arteries', 'veins') and inside(o, hmn, hmx) and re.search(r'aorta|pulmonary trunk|vena cava|pulmonary vein|pulmonary artery|brachiocephalic|subclavian|common carotid', L(o))]
    head = [o for o in objs if S(o) == 'nervous' and centroid(o).z > 1.45 and not re.search(r'nerve|eye|retina|iris|vitreous|chamber|lacrimal|choroid$|ciliaris|ciliary ganglion|cornea|trochlea|tendinous ring|sclera|lens', L(o))]
    cer_art = [o for o in objs if S(o) == 'arteries' and re.search(r'cerebr|basilar|vertebral|communicating|cerebellar|callosomarginal|pericallosal|insular|choroidal|internal carotid', L(o)) and centroid(o).z > 1.42]
    R = lambda rx, systems=None: [o for o in objs if re.search(rx, L(o)) and (systems is None or S(o) in systems)]
    lungs = [o for o in objs if S(o) == 'respiratory' and not re.search(r'arytenoid|crico|thyro|epiglott|hyo|diaphragm', L(o))] + \
            [o for o in R(r'pulmonary') if not re.search(r'cusp|valve', L(o))] + R(r'^trachea$') + R(r'^diaphragm$')   # the pulmonary valve is the heart's
    larynx = R(r'arytenoid|crico|thyro|epiglott|vocal|aryepiglott|hyoid bone|thyrohyoid|conus elasticus') + R(r'thyroid gland') + \
             [o for o in R(r'^trachea$')]
    liver = R(r'^liver|hepatic|caudate lobe|biliary|gallbladder|cystic duct|bile duct|portal vein') 
    liver = [o for o in liver if not re.search(r'pancrea', L(o))]
    stomach = R(r'^stomach$|^esophagus$|gastric|gastro-?epiploic|gastroomental') 
    stomach = [o for o in stomach if not re.search(r'epigastric|digastric', L(o))]
    pancreas = R(r'pancrea|^duodenum$')
    spleen = R(r'^spleen$|splenic')
    small = R(r'duodenum|jejun|ileum|ileal|ileocecal|mesentery of small|superior mesenteric')
    small = [o for o in small if not re.search(r'ileocolic|artery|vein', L(o)) or re.search(r'superior mesenteric', L(o))]
    large = R(r'colon|cecum|caecum|^appendix$|mesoappendix|rectum|anal sphincter|taenia|mesocolon|ileocecal|sigmoid', ('digestive',))
    kid = [o for o in objs if S(o) == 'urinary'] + [o for o in objs if S(o) in ('arteries', 'veins') and re.search(r'renal|suprarenal|abdominal aorta|inferior vena cava|common iliac', L(o))]
    eye = [o for o in objs if re.search(r'^right .*(eye|retina|iris|vitreous|choroid|ciliaris|lacrimal|sclera|lens|cornea)|anterior chamber of right eyeball|right optic nerve|right (superior|inferior|medial|lateral) rectus|right (superior|inferior) oblique$|trochlea of right', L(o)) and centroid(o).z > 1.45 and not re.search(r'choroidal artery', L(o))]   # those supply the brain
    # Limbs are chosen by name as well as position: the hand hangs at hip height, and muscle names often read
    # "Long head of right biceps brachii" rather than starting with "Right".
    HAND = r'finger|thumb|pollicis|of right hand|carp|metacarp|palmar|hamate|capitate|lunate|pisiform|scaphoid|trapezi|triquetral|forearm|brachi|ulna|radius|humer|cubital|elbow|wrist'
    limb_sys = ('skeleton', 'muscles', 'arteries', 'veins', 'nervous')
    side_r = lambda o: re.search(r'\bright\b', L(o)) or not re.search(r'\bleft\b', L(o))
    arm = [o for o in objs if re.search(r'\bright\b', L(o)) and S(o) in limb_sys and centroid(o).x < -0.1
           and (0.6 < centroid(o).z < 1.45 and centroid(o).x < -0.16 or re.search(HAND + r'|deltoid|biceps brachii|triceps brachii|coracobrachialis|teres|supraspinatus|infraspinatus|subscapularis', L(o)))] + R(r'^right (clavicle|scapula)$')
    in_arm = set(id(o) for o in arm)
    PELVIC = r'cecal|appendic|internal iliac|rectal|vesical|uterine|prostat|ovarian|testicular|sacral|^set of dorsal digital arteries$'
    leg = [o for o in objs if centroid(o).z < 1.0 and centroid(o).x < -0.02 and S(o) in limb_sys
           and side_r(o) and id(o) not in in_arm and not re.search(HAND + '|' + PELVIC, L(o))]
    mouth = R(r'tooth|tongue|gingiva|mandible|maxilla|palatine bone|hyoid bone')
    skull = R(r'^(frontal|occipital|sphenoid|ethmoid)( bone)?$|^(left|right) (parietal|temporal|zygomatic|nasal|maxilla|lacrimal|palatine|inferior nasal concha)( bone)?$|^mandible$|^vomer$|tooth')
    # organs of their own that the groups above only show as part of something bigger
    limb_x = lambda o: centroid(o).x
    trachea = R(r'^trachea$|main bronchus|bronchial tree|^bronchial (artery|branch)')
    diaphragm = R(r'^diaphragm$|phrenic')
    thyroid = R(r'thyroid gland|thyroid artery|^thyroid cartilage$|^cricoid cartilage$|cricothyroid')
    thymus = R(r'thymus')
    tongue = R(r'^tongue$|genioglossus|hyoglossus|geniohyoid|mylohyoid|sublingual gland|^hyoid bone$')
    oesophagus = R(r'^esophagus$|pharyngeal constrictor|palatopharyngeus|pharyngeal raphe|stylopharyngeus|salpingopharyngeus|esophageal artery|oesophageal branches')
    gall = R(r'gallbladder|cystic duct|hepatic duct|biliary tree|bile duct|cystic artery')
    adrenal = R(r'adrenal gland|suprarenal (artery|vein)')
    bladder = R(r'urinary bladder|ureter$|^urethra$')
    male = [o for o in objs if S(o) == 'reproductive'] + R(r'^urethra$|testicular (artery|vein)|of penis')
    spine = R(r'vertebra$|^atlas$|^axis$|^sacrum$|^coccyx$|intervertebral dis[ck]', ('skeleton',))
    ribcage = R(r'\brib$|costal cartilage|^body of sternum$|^manubrium$|^xiphoid process$|thoracic vertebra$|intervertebral disk of .*thoracic', ('skeleton',))
    pelvis = R(r'hip bone|^sacrum$|^coccyx$|levator ani|coccygeus')
    # the right hand hangs beside the thigh: below the wrist (the scaphoid sits at ~0.88 m) and outside the leg
    # and nothing that reaches far up the forearm or the shin (long muscles and vessels that only centre low)
    top = lambda o: bounds([o])[1].z
    hand = [o for o in objs if S(o) in limb_sys and limb_x(o) < -0.19 and 0.6 < centroid(o).z < 0.895 and top(o) < 0.93 and not re.search(r'\bleft\b', L(o))]
    foot = [o for o in objs if S(o) in limb_sys and limb_x(o) < -0.02 and centroid(o).z < 0.085 and top(o) < 0.13 and not re.search(r'\bleft\b|metacarpal', L(o))]
    u = lambda x: list(dict.fromkeys(x))
    return {'heart': u(heart + great), 'brain': u(head + cer_art), 'lungs': u(lungs), 'larynx': u(larynx), 'liver': u(liver),
            'stomach': u(stomach), 'pancreas': u(pancreas), 'spleen': u(spleen), 'small_intestine': u(small),
            'large_intestine': u(large), 'kidneys': u(kid), 'eye': eye, 'skull': u(skull), 'mouth': u(mouth), 'arm': u(arm), 'leg': leg,
            'trachea': u(trachea), 'diaphragm': u(diaphragm), 'thyroid': u(thyroid), 'thymus': u(thymus), 'tongue': u(tongue),
            'oesophagus': u(oesophagus), 'gallbladder': u(gall), 'adrenal_glands': u(adrenal), 'bladder': u(bladder),
            'male_reproductive': u(male), 'spine': u(spine), 'ribcage': u(ribcage), 'pelvis': u(pelvis), 'hand': u(hand), 'foot': u(foot)}

ORGAN_INFO = {
    'heart': ('Heart', 'A fist-sized muscular pump in the middle of the chest, tilted to the left. Four chambers, four one-way valves and its own coronary arteries, shown with the great vessels leaving it.',
              [['~300 g', 'typical adult heart mass'], ['4', 'chambers: 2 atria receive, 2 ventricles pump'], ['~100,000', 'beats a day'], ['~5 L/min', 'blood pumped at rest']]),
    'brain': ('Brain', 'About 1.4 kg with ~86 billion neurons. The folded outer layer (cerebral cortex) is grey matter; beneath it white matter wires regions together. Arteries form a ring (circle of Willis) at its base.',
              [['~1.4 kg', 'about 2% of body weight'], ['~20%', "of the body's energy at rest"], ['~86 billion', 'neurons'], ['~750 mL/min', 'blood flow']]),
    'lungs': ('Lungs and airways', 'The trachea splits into two main bronchi and then about 23 generations of branches, ending in ~480 million alveoli. Pulmonary arteries carry oxygen-poor blood beside every airway; pulmonary veins bring it back red.',
              [['~6 L', 'total lung capacity, adult'], ['~70 m²', 'gas-exchange surface'], ['3 + 2', 'lobes: right lung 3, left lung 2'], ['~11,000 L', 'air breathed a day']]),
    'larynx': ('Larynx and thyroid', 'The voice box: a frame of cartilages (thyroid, cricoid, arytenoids, epiglottis) with tiny muscles that open, close and tense the vocal folds. The butterfly-shaped thyroid gland wraps the windpipe just below.',
               [['~100–220 Hz', 'typical speaking pitch (lower in men)'], ['9', 'cartilages in the larynx'], ['~20 g', 'thyroid gland mass'], ['T4 and T3', 'thyroid hormones that set metabolic rate']]),
    'liver': ('Liver and gallbladder', 'The largest internal organ, under the right ribs. It receives ~75% of its blood from the portal vein (straight from the gut) and ~25% from the hepatic artery, cleans and processes it, and makes bile that the gallbladder stores.',
              [['~1.5 kg', 'adult liver mass'], ['~1.5 L/min', 'blood flow, about a quarter of cardiac output'], ['~500', 'functions often quoted'], ['~0.5–1 L', 'bile made a day']]),
    'stomach': ('Stomach and oesophagus', 'A J-shaped muscular bag fed by the oesophagus. Its lining makes hydrochloric acid and pepsin; three muscle layers churn food into chyme, released bit by bit through the pylorus.',
                [['~1–1.5 L', 'comfortable full capacity'], ['pH 1.5–3.5', 'gastric acid'], ['~2–4 h', 'to empty a meal'], ['~2 L', 'gastric juice a day']]),
    'pancreas': ('Pancreas and duodenum', 'A soft gland lying behind the stomach, its head cupped by the duodenum. 98% of it makes digestive enzymes that flow down the pancreatic duct; scattered islets make insulin and glucagon.',
                 [['~80 g', 'pancreas mass'], ['~1.5 L', 'pancreatic juice a day'], ['~1 million', 'islets of Langerhans'], ['~1–2%', 'of the pancreas is islets']]),
    'spleen': ('Spleen', 'A fist-sized organ under the left ribs that filters blood: red pulp removes old and damaged red cells, white pulp is lymphoid tissue that starts immune responses to blood-borne germs.',
               [['~150 g', 'adult spleen mass'], ['~12 cm', 'length'], ['~120 days', 'red cell life before removal'], ['~5%', 'of cardiac output flows through it']]),
    'small_intestine': ('Small intestine', 'Duodenum, jejunum and ileum: a coiled tube where almost all digestion finishes and nutrients are absorbed. Folds, villi and microvilli multiply its inner surface.',
                        [['~6–7 m', 'length measured after death; about 3–5 m in the living body, where muscle tone shortens it'], ['~30 m²', 'absorptive surface'], ['~3–5 h', 'transit time'], ['~90%', 'of nutrient absorption happens here']]),
    'large_intestine': ('Large intestine', 'Caecum with appendix, ascending, transverse, descending and sigmoid colon, and rectum. It absorbs water and salts, and houses trillions of bacteria that ferment fibre.',
                        [['~1.5 m', 'length'], ['~1.5 L', 'fluid entering a day, most reabsorbed'], ['~38 trillion', 'bacteria in the gut, mostly here'], ['~12–48 h', 'transit time']]),
    'kidneys': ('Kidneys and urinary tract', 'Two bean-shaped kidneys high at the back of the abdomen. Renal arteries straight off the aorta bring ~20% of cardiac output; ureters carry urine to the bladder.',
                [['~150 g', 'each kidney'], ['~1 million', 'nephrons per kidney'], ['~180 L', 'filtered a day'], ['~1.5 L', 'urine a day']]),
    'eye': ('Eye', 'A ~24 mm sphere. The cornea and lens focus light on the retina, whose ~120 million rods and ~6 million cones turn it into nerve signals for the optic nerve. Six muscles aim each eye.',
            [['~24 mm', 'eyeball diameter'], ['~126 million', 'photoreceptors per retina'], ['6', 'muscles move each eye'], ['~1 million', 'fibres in the optic nerve']]),
    'skull': ('Skull', 'Twenty-two bones: eight form the cranium that encloses the brain, fourteen form the face. Most meet at interlocking joints called sutures; only the mandible moves.',
              [['22', 'skull bones (excluding ear bones)'], ['8', 'cranial bones'], ['~1,400 cm³', 'cranial capacity, adult'], ['1', 'movable bone: the mandible']]),
    'mouth': ('Teeth and jaws', 'Thirty-two adult teeth set in the maxilla and mandible, with the tongue. Enamel, a tooth\'s outer layer, is the hardest substance in the body.',
              [['32', 'adult (secondary) teeth'], ['~96%', 'of enamel is mineral (hydroxyapatite)'], ['~700 N', 'molar bite force, about'], ['8', 'muscles in the tongue']]),
    'arm': ('Right arm', 'Shoulder blade, collarbone, humerus, radius, ulna and the hand, with their muscles, vessels and nerves. Rotating the radius around the ulna turns the palm up and down.',
            [['~27', 'bones in each hand'], ['3', 'nerves run the hand: median, ulnar, radial'], ['~30', 'muscles move the hand and fingers'], ['~180°', 'shoulder elevation range']]),
    'leg': ('Right leg', 'Bones, muscles, arteries, veins and nerves of the right lower limb. The femur is the longest bone; the quadriceps and hamstrings move the knee; the calf muscles drive push-off.',
            [['~45–50 cm', 'femur length, adult'], ['~30', 'bones in each leg and foot'], ['~3×', 'body weight through the knee when walking'], ['~1 m', 'length of the sciatic nerve path']]),
    'trachea': ('Windpipe and bronchi', 'The trachea is a tube about 10–12 cm long, held open by C-shaped rings of cartilage. At its lower end it splits into the left and right main bronchi, which branch again and again into the bronchial trees that carry air deep into each lung.',
                [['~10–12 cm', 'trachea length, adult'], ['16–20', 'C-shaped cartilage rings'], ['~2 cm', 'trachea width'], ['~23', 'generations of branching down to the air sacs']]),
    'diaphragm': ('Diaphragm', 'A dome of muscle and tendon between the chest and the abdomen. When it contracts it flattens, the chest gets taller and air is drawn into the lungs; when it relaxes, air flows out. Shown with the phrenic arteries and veins that supply it.',
                  [['~75%', 'of the air moved in a quiet breath'], ['~1–2 cm', 'how far the dome drops in a quiet breath, up to ~10 cm in a deep one'], ['C3–C5', 'spinal nerve roots of the phrenic nerve that drives it'], ['3', 'large openings: for the aorta, the oesophagus and the inferior vena cava']]),
    'thyroid': ('Thyroid gland', 'A butterfly-shaped gland wrapped around the front of the windpipe, just below the voice box. Its two lobes take up iodine from food to make the hormones T4 and T3, which set how fast cells all over the body use energy. The gland itself is reconstructed around the real cartilages and arteries.',
                [['~15–25 g', 'thyroid mass, adult'], ['~80%', 'of its hormone output is T4; most of the rest is T3'], ['~150 µg', 'iodine an adult needs a day'], ['2', 'lobes joined by a narrow bridge, the isthmus']]),
    'thymus': ('Thymus', 'A soft gland behind the breastbone where young T cells, a kind of white blood cell, mature. Each one is tested: cells that cannot recognise germs, or that would attack the body itself, are removed. It is largest around puberty and is then slowly replaced by fat.',
               [['~30–40 g', 'mass around puberty, its largest'], ['~95%', 'of young T cells fail the tests and are removed'], ['2', 'lobes'], ['after puberty', 'it slowly turns to fat but keeps working at a lower level']]),
    'tongue': ('Tongue', 'A muscular organ that moves food while you chew, pushes it back to swallow and shapes the sounds of speech. Its surface carries the taste buds. Shown with the muscles that anchor it to the jaw and to the hyoid bone, and the sublingual salivary glands beneath it.',
               [['8', 'muscles in each half of the tongue'], ['~2,000–8,000', 'taste buds'], ['5', 'basic tastes: sweet, sour, salty, bitter, umami'], ['~10 cm', 'length, adult']]),
    'oesophagus': ('Throat and oesophagus', 'Swallowing starts in the throat: three pairs of constrictor muscles squeeze food down past the windpipe. The oesophagus, a muscular tube about 25 cm long, then carries it through the diaphragm to the stomach in waves of contraction called peristalsis.',
                   [['~25 cm', 'oesophagus length, adult'], ['~5–10 s', 'for swallowed food to reach the stomach'], ['3', 'pairs of throat constrictor muscles'], ['2', 'sphincters, one at each end, keep it closed between swallows']]),
    'gallbladder': ('Gallbladder and bile ducts', 'A small pear-shaped sac under the liver that stores bile and concentrates it. After a fatty meal it squeezes the bile down the bile duct into the duodenum, where it helps break fat into tiny droplets. Shown with the bile-duct trees that drain the liver.',
                    [['~7–10 cm', 'gallbladder length'], ['~30–50 mL', 'bile it holds'], ['~5–10×', 'how much it concentrates bile'], ['~10–15%', 'of adults in Western countries have gallstones']]),
    'adrenal_glands': ('Adrenal glands', 'Two small glands, one on top of each kidney. The outer cortex makes cortisol, which helps the body handle stress, and aldosterone, which keeps salt and blood pressure in balance. The inner medulla releases adrenaline for the fight-or-flight response.',
                       [['~4–5 g', 'each gland'], ['~5 cm', 'length of each gland'], ['3', 'layers in the cortex, each making different hormones'], ['~80%', "of the medulla's output is adrenaline"]]),
    'bladder': ('Bladder, ureters and urethra', 'Each ureter carries urine from a kidney down to the bladder in small waves of muscle contraction. The bladder is a stretchy muscular bag that stores it until you choose to empty it through the urethra, which in this male body runs through the prostate and the penis.',
                [['~400–600 mL', 'bladder capacity, adult'], ['~25–30 cm', 'length of each ureter'], ['~20 cm', 'urethra length in a man (about 4 cm in a woman)'], ['~1–5', 'waves a minute push urine down each ureter']]),
    'male_reproductive': ('Male reproductive organs', 'The testes make sperm and the hormone testosterone. Sperm mature in the coiled epididymis, then travel up the deferent ducts to the prostate, where the seminal vesicles and the prostate add the fluid of semen. The dataset is of an adult male, so female organs are not shown.',
                          [['~15–25 mL', 'volume of each testis'], ['~1,500', 'sperm made every second'], ['~20 g', 'prostate mass'], ['~2–3 °C', 'cooler than the body, the temperature sperm need']]),
    'spine': ('Spine', 'A column of vertebrae that carries the head and trunk and protects the spinal cord in its canal. Seven cervical, twelve thoracic and five lumbar vertebrae sit on the sacrum, with a disc between each pair. The spinal cord and the small coccyx are not in the dataset.',
              [['33', 'vertebrae at birth; about 26 bones in adults, after the sacrum and coccyx fuse'], ['7 · 12 · 5', 'cervical, thoracic and lumbar vertebrae'], ['~70 cm', 'length, adult man'], ['23', 'discs between the vertebrae']]),
    'ribcage': ('Ribcage', 'Twelve pairs of ribs, the breastbone and the thoracic vertebrae form a cage that protects the heart and lungs and moves with every breath. The upper seven pairs join the breastbone directly through cartilage; the lowest two, the floating ribs, do not reach it.',
                [['12', 'pairs of ribs'], ['7', 'pairs of true ribs joined straight to the breastbone'], ['2', 'pairs of floating ribs'], ['~20,000', 'breaths a day lift it']]),
    'pelvis': ('Pelvis', 'Two hip bones and the sacrum form a strong ring that carries the weight of the upper body onto the legs and holds the bladder and rectum. A bowl of pelvic floor muscles closes it from below. A male pelvis is narrower and taller than a female one.',
               [['3', 'bones fused into each hip bone: ilium, ischium and pubis'], ['~15–17 years', 'age when they finish fusing'], ['3', 'joints in the ring: 2 sacroiliac joints and the pubic symphysis'], ['~60%', 'of body weight (head, arms and trunk) rests on it when standing']]),
    'hand': ('Right hand', 'Twenty-seven bones: eight in the wrist, five in the palm and fourteen in the fingers. Small muscles in the palm make fine movements, while strong forearm muscles pull on long tendons. The thumb can turn to touch each fingertip, which makes a precise grip possible.',
             [['27', 'bones: 8 carpal, 5 metacarpal, 14 phalanges'], ['~34', 'muscles move the fingers and thumb, most of them in the forearm'], ['~17,000', 'touch receptors in the skin of the palm'], ['3', 'nerves run the hand: median, ulnar, radial']]),
    'foot': ('Right foot', 'Twenty-six bones: seven in the ankle and heel, five in the middle of the foot and fourteen in the toes. Ligaments and muscles hold them in arches that act like springs, absorbing each step and helping push the body forward.',
             [['26', 'bones: 7 tarsal, 5 metatarsal, 14 phalanges'], ['3', 'arches: medial, lateral and transverse'], ['~20', 'muscles inside the foot itself'], ['~1.2×', 'body weight through each foot at every walking step']]),
}
# the order organs are listed in: by body region, head to feet
ORGAN_ORDER = ['brain', 'eye', 'skull', 'mouth', 'tongue', 'larynx', 'thyroid', 'oesophagus', 'heart', 'lungs', 'trachea', 'thymus', 'diaphragm',
               'ribcage', 'liver', 'gallbladder', 'stomach', 'pancreas', 'spleen', 'small_intestine', 'large_intestine', 'kidneys',
               'adrenal_glands', 'bladder', 'male_reproductive', 'spine', 'pelvis', 'arm', 'hand', 'leg', 'foot']
SYS_INFO = {
    'skin': ('Skin', 'The largest organ: about 2 m² and ~4 kg, it waterproofs, protects, senses and cools the body.'),
    'skeleton': ('Skeleton', 'About 206 bones plus cartilage: the frame that supports, protects organs, stores calcium and makes blood cells in its marrow.'),
    'muscles': ('Muscles', 'About 600 skeletal muscles that move bones by pulling on tendons, plus the tendons, ligaments and fascia shown in white.'),
    'arteries': ('Arteries', 'Vessels that carry blood away from the heart under high pressure: from the 2.5 cm aorta down to tiny arterioles.'),
    'veins': ('Veins', 'Vessels that return blood to the heart at low pressure, helped by valves and squeezing muscles.'),
    'heart': ('Heart', 'The four-chambered pump with its valves and coronary vessels.'),
    'respiratory': ('Respiratory system', 'Larynx, trachea, bronchial tree, lungs and diaphragm.'),
    'nervous': ('Nervous system', 'Brain, spinal cord, nerves and the eyes.'),
    'digestive': ('Digestive system', 'From teeth and tongue through stomach and intestines, with liver and pancreas.'),
    'urinary': ('Urinary system', 'Kidneys, ureters, bladder and urethra (with the adrenal glands on top of the kidneys).'),
    'lymphoid': ('Lymphoid & endocrine', 'Spleen, thymus and thyroid.'),
    'reproductive': ('Reproductive system', 'Male reproductive organs (the dataset is based on an adult male).'),
}
WEB_BUDGET = {'skin': 90000, 'skeleton': 260000, 'muscles': 320000, 'arteries': 140000, 'veins': 110000, 'nervous': 220000,
              'digestive': 150000, 'respiratory': 120000, 'heart': 80000, 'urinary': 20000, 'lymphoid': 20000, 'reproductive': 20000}

def main():
    clear()
    M = body_transform()
    import_all(M)
    reconstruct()
    bpy.ops.wm.save_as_mainfile(filepath=FULL, compress=True)
    log('saved', FULL, f'{os.path.getsize(FULL) / 1e6:.1f} MB')
    cat = {'credit': 'BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International',
           'note': 'Lungs, liver and thyroid gland are reconstructed around the real airway and vessel trees.',
           'systems': [], 'organs': [], 'parts': []}
    for s in WEB_BUDGET:
        objs = [o for o in bpy.data.objects if o.type == 'MESH' and o['system'] == s]
        if not objs: continue
        fn = f'anat_{s}.glb'
        export(objs, fn, WEB_BUDGET[s])
        mn, mx = bounds(objs)
        cat['systems'].append({'id': s, 'file': fn, 'title': SYS_INFO[s][0], 'summary': SYS_INFO[s][1], 'count': len(objs),
                               'min': to3(mn), 'max': to3(mx)})
        for o in objs:
            cat['parts'].append({'name': o.name, 'label': o['label'], 'system': s, 'c': to3(centroid(o)),
                                 **({'reconstructed': True} if o.get('reconstructed') else {})})
    for k, objs in organ_groups().items():
        if not objs: continue
        fn = f'organ_{k}.glb'
        export(objs, fn, 400000 if k in ('leg', 'brain') else None)
        mn, mx = bounds(objs)
        t, summ, facts = ORGAN_INFO[k]
        cat['organs'].append({'id': k, 'file': fn, 'title': t, 'summary': summ, 'facts': facts, 'count': len(objs),
                              'min': to3(mn), 'max': to3(mx), 'parts': [o.name for o in objs]})
    cat['organs'].sort(key=lambda o: ORGAN_ORDER.index(o['id']))
    # every part's name, system and centre is only needed by the 3D view, so it is a file of its own
    with open(os.path.join(OUT, 'catalog_parts.json'), 'w') as f:
        json.dump({'parts': cat.pop('parts')}, f, separators=(',', ':'))
    with open(os.path.join(OUT, 'catalog_anatomy.json'), 'w') as f:
        json.dump(cat, f, separators=(',', ':'))
    log('DONE', len(cat['parts']), 'parts')

def organs_only(ids):
    """Export only these organ groups from the saved full-body file and add them to catalog_anatomy.json
    (the rest of the catalog is kept as it is; organs are listed in ORGAN_ORDER)."""
    bpy.ops.wm.open_mainfile(filepath=FULL)
    p = os.path.join(OUT, 'catalog_anatomy.json')
    cat = json.load(open(p))
    groups = organ_groups()
    for k in ids:
        objs = groups[k]
        fn = f'organ_{k}.glb'
        export(objs, fn)
        mn, mx = bounds(objs)
        t, summ, facts = ORGAN_INFO[k]
        entry = {'id': k, 'file': fn, 'title': t, 'summary': summ, 'facts': facts, 'count': len(objs),
                 'min': to3(mn), 'max': to3(mx), 'parts': [o.name for o in objs]}
        cat['organs'] = [o for o in cat['organs'] if o['id'] != k] + [entry]
        log(k, len(objs), 'parts')
    cat['organs'].sort(key=lambda o: ORGAN_ORDER.index(o['id']))
    with open(p, 'w') as f: json.dump(cat, f, separators=(',', ':'))

ONLY = [s for s in os.environ.get('ANAT_ORGANS', '').split(',') if s]
organs_only(ONLY) if ONLY else main()
