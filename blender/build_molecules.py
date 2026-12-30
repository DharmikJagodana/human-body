"""
Builds the MOLECULAR level of the body explorer from real experimental coordinates.

Run (headless):
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python blender/build_molecules.py
  (optional: MOL_ONLY=water,hemoglobin  to rebuild a subset; the catalog is then merged with the existing one)

Inputs : data/pdb/*.cif (mmCIF, PDB entries) and data/pdb/*_ideal.sdf (RCSB ideal ligand coordinates).
         Files are parsed as plain data only.
Outputs: models/mol_<id>.glb  (one per molecule, centred, largest dimension = 2.0 units, glTF Y-up)
         models/catalog_molecules.json

Styles
  * small molecules  -> ball-and-stick with real bonds, CPK colours (double bonds drawn as two sticks)
  * macromolecules   -> Goodsell / PDB-101 style: union of van-der-Waals spheres per chain, voxel-remeshed
                        into one smooth surface per chain, decimated for the web, two-tone shaded by element
                        through vertex colours (carbon light, N/O darker).  Very large complexes use a
                        coarser "blob" surface.  Membranes are a translucent slab.
"""
import bpy, bmesh, math, json, os, re, sys, random
import numpy as np
from mathutils import Vector, Matrix, kdtree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..'))
OUT = os.path.join(ROOT, 'public', 'models')
PDB = os.path.join(ROOT, 'data', 'pdb')
os.makedirs(OUT, exist_ok=True)
ONLY = [s for s in os.environ.get('MOL_ONLY', '').split(',') if s]
CATALOG = []


# ====================================================================== generic Blender helpers
def to3(p):
    """Blender Z-up -> glTF/three Y-up."""
    return [round(float(p[0]), 4), round(float(p[2]), 4), round(-float(p[1]), 4)]


def clear():
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.meshes):
        bpy.data.meshes.remove(m)
    for m in list(bpy.data.materials):
        bpy.data.materials.remove(m)


def hexlin(h):
    return tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5))


def mat(name, hexcol, rough=0.55, alpha=1.0, metal=0.0, emit=None, emit_strength=0.6):
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*hexlin(hexcol), 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        try:
            m.surface_render_method = 'BLENDED'
        except Exception:
            pass
    if emit:
        b.inputs['Emission Color'].default_value = (*hexlin(emit), 1)
        b.inputs['Emission Strength'].default_value = emit_strength
    return m


def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


def from_bm(name, bm, materials, smooth=True):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    for m in (materials if isinstance(materials, (list, tuple)) else [materials]):
        me.materials.append(m)
    return link(bpy.data.objects.new(name, me))


def apply_mods(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear()
    old = ob.data
    ob.data = me
    bpy.data.meshes.remove(old)
    me.validate(clean_customdata=False)  # drop degenerate faces left by decimation
    for p in me.polygons:
        p.use_smooth = True
    return ob


def export(fname, vcol=True):
    bpy.context.view_layer.update()
    path = os.path.join(OUT, fname)
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_apply=True, export_yup=True,
                              export_vertex_color='ACTIVE' if vcol else 'MATERIAL')
    print('EXPORTED', path, len(bpy.data.objects), 'objects', os.path.getsize(path) // 1024, 'KB')
    return path


# unit icosphere templates (numpy) for fast merged sphere meshes
def _ico(subd):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subd, radius=1.0)
    V = np.array([v.co[:] for v in bm.verts], dtype=np.float64)
    F = np.array([[v.index for v in f.verts] for f in bm.faces], dtype=np.int64)
    bm.free()
    return V, F


ICO = {1: _ico(1), 2: _ico(2), 3: _ico(3)}


def sphere_mesh(name, xyz, radii, subd=1, mat_ids=None, materials=()):
    """Many spheres merged into ONE mesh (never one object per atom)."""
    xyz = np.asarray(xyz, dtype=np.float64).reshape(-1, 3)
    radii = np.broadcast_to(np.asarray(radii, dtype=np.float64), (len(xyz),))
    V0, F0 = ICO[subd]
    nv, nf = len(V0), len(F0)
    V = (V0[None, :, :] * radii[:, None, None] + xyz[:, None, :]).reshape(-1, 3)
    F = (F0[None, :, :] + (np.arange(len(xyz)) * nv)[:, None, None]).reshape(-1, 3)
    me = bpy.data.meshes.new(name)
    me.from_pydata(V, [], F)
    me.update()
    for m in materials:
        me.materials.append(m)
    if mat_ids is not None:
        mi = np.repeat(np.asarray(mat_ids, dtype=np.int32), nf)
        me.polygons.foreach_set('material_index', mi)
    me.polygons.foreach_set('use_smooth', np.ones(len(me.polygons), dtype=bool))
    return link(bpy.data.objects.new(name, me))


def surface(name, xyz, radii, material, voxel=0.8, faces=20000, smooth=0, shade_els=None):
    """Goodsell-style molecular surface: union of spheres -> voxel remesh -> (smooth) -> decimate."""
    ob = sphere_mesh(name, xyz, radii, subd=1)
    r = ob.modifiers.new('remesh', 'REMESH')
    r.mode = 'VOXEL'
    r.voxel_size = voxel
    r.adaptivity = 0.0
    r.use_smooth_shade = True
    apply_mods(ob)
    if smooth:
        s = ob.modifiers.new('smooth', 'SMOOTH')
        s.factor = 0.6
        s.iterations = smooth
        apply_mods(ob)
    n = len(ob.data.polygons)
    if n > faces:
        d = ob.modifiers.new('dec', 'DECIMATE')
        d.decimate_type = 'COLLAPSE'
        d.ratio = faces / n
        apply_mods(ob)
    ob.data.materials.clear()
    ob.data.materials.append(material)
    if shade_els is not None:
        shade_by_atoms(ob, xyz, shade_els)
    return ob


SHADE = {'C': 1.0, 'N': 0.70, 'O': 0.62, 'S': 1.0, 'P': 0.8}


def shade_by_atoms(ob, xyz, els):
    """Two-tone Goodsell shading through a vertex colour multiplier (carbon light, N/O darker)."""
    me = ob.data
    kd = kdtree.KDTree(len(xyz))
    for i, p in enumerate(xyz):
        kd.insert(Vector(p), i)
    kd.balance()
    cols = np.ones((len(me.vertices), 4), dtype=np.float32)
    for v in me.vertices:
        _, i, _ = kd.find(v.co)
        f = SHADE.get(els[i], 0.85)
        cols[v.index, :3] = f
    at = me.color_attributes.new('Color', 'BYTE_COLOR', 'POINT')
    at.data.foreach_set('color', cols.ravel())
    me.color_attributes.active_color = at
    try:
        me.color_attributes.render_color_index = me.color_attributes.active_color_index
    except Exception:
        pass


def join_objects(name, obs):
    """Join several objects (keeps all material slots and colour attributes)."""
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    ob.data.name = name
    return ob


def disc(name, material, center, radius, half_h, seg=72):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=radius, radius2=radius,
                          depth=2 * half_h, matrix=Matrix.Translation(Vector(center)))
    ob = from_bm(name, bm, material, smooth=False)
    # smooth the rim only
    for p in ob.data.polygons:
        p.use_smooth = abs(p.normal.z) < 0.5
    return ob


# ====================================================================== data parsing (plain text only)
_TOK = re.compile(r"'(?:[^']|'(?!\s))*'(?=\s|$)|\"(?:[^\"]|\"(?!\s))*\"(?=\s|$)|\S+")


def _tok(line):
    out = []
    for t in _TOK.findall(line):
        if len(t) >= 2 and t[0] == t[-1] and t[0] in '\'"':
            t = t[1:-1]
        out.append(t)
    return out


def cif_category(path, cat):
    """Return list of dict rows for an mmCIF category (loop or key-value form)."""
    lines = open(path, encoding='utf-8', errors='replace').read().split('\n')
    pre = '_' + cat + '.'
    i, n = 0, len(lines)
    while i < n:
        if lines[i].startswith(pre):
            break
        i += 1
    if i >= n:
        return []
    is_loop = i > 0 and lines[i - 1].strip() == 'loop_'
    if not is_loop:
        row = {}
        while i < n and lines[i].startswith(pre):
            t = _tok(lines[i])
            row[t[0][len(pre):]] = t[1] if len(t) > 1 else ''
            i += 1
        return [row]
    cols = []
    while i < n and lines[i].startswith(pre):
        cols.append(lines[i].strip()[len(pre):])
        i += 1
    toks = []
    while i < n:
        l = lines[i]
        if l.startswith('#') or l.startswith('loop_') or l.startswith('_'):
            break
        if l.startswith(';'):
            buf = [l[1:]]
            i += 1
            while i < n and not lines[i].startswith(';'):
                buf.append(lines[i])
                i += 1
            toks.append('\n'.join(buf))
        else:
            toks += _tok(l)
        i += 1
    k = len(cols)
    return [dict(zip(cols, toks[j:j + k])) for j in range(0, len(toks) - k + 1, k)]


POLY_HET = {'HYP', 'HIC', 'MLY', 'ACE', 'MSE', 'SEP', 'TPO', 'PCA'}


def read_atoms(code):
    """mmCIF _atom_site -> list of dict atoms (model 1, first altloc, no water)."""
    path = os.path.join(PDB, code + '.cif')
    rows = cif_category(path, 'atom_site')
    atoms = []
    for r in rows:
        if r.get('pdbx_PDB_model_num', '1') != '1':
            continue
        alt = r.get('label_alt_id', '.')
        if alt not in ('.', '?', 'A'):
            continue
        comp = r['label_comp_id']
        if comp == 'HOH':
            continue
        el = r['type_symbol'].upper()
        if el in ('H', 'D'):
            continue
        seq = r.get('auth_seq_id', '.')
        try:
            seq = int(seq)
        except ValueError:
            seq = 0
        atoms.append(dict(
            el=el, name=r['label_atom_id'], comp=comp, chain=r['auth_asym_id'], asym=r['label_asym_id'],
            seq=seq, het=r['group_PDB'] == 'HETATM',
            poly=(r.get('label_seq_id', '.') not in ('.', '?')) or comp in POLY_HET,
            xyz=(float(r['Cartn_x']), float(r['Cartn_y']), float(r['Cartn_z']))))
    print(code, len(atoms), 'heavy atoms read')
    return atoms


def assembly_ops(code, oper_ids):
    ops = {}
    for r in cif_category(os.path.join(PDB, code + '.cif'), 'pdbx_struct_oper_list'):
        M = np.array([[float(r['matrix[%d][%d]' % (i, j)]) for j in (1, 2, 3)] for i in (1, 2, 3)])
        t = np.array([float(r['vector[%d]' % i]) for i in (1, 2, 3)])
        ops[r['id']] = (M, t)
    return [ops[o] for o in oper_ids]


def read_sdf(name):
    lines = open(os.path.join(PDB, name), encoding='utf-8', errors='replace').read().split('\n')
    na, nb = int(lines[3][0:3]), int(lines[3][3:6])
    atoms, bonds = [], []
    for l in lines[4:4 + na]:
        x, y, z = float(l[0:10]), float(l[10:20]), float(l[20:30])
        el = l[31:34].strip().upper()
        atoms.append((el, (x, y, z)))
    for l in lines[4 + na:4 + na + nb]:
        a, b, o = int(l[0:3]) - 1, int(l[3:6]) - 1, int(l[6:9])
        bonds.append((a, b, o))
    return atoms, bonds


COV = {'H': 0.31, 'C': 0.76, 'N': 0.71, 'O': 0.66, 'P': 1.07, 'S': 1.05, 'FE': 1.32}


def infer_bonds(atoms):
    """Fallback when no bonds are given: covalent-radius distance criterion."""
    out = []
    for i in range(len(atoms)):
        for j in range(i + 1, len(atoms)):
            d = (Vector(atoms[i][1]) - Vector(atoms[j][1])).length
            if d < COV.get(atoms[i][0], 0.8) + COV.get(atoms[j][0], 0.8) + 0.4:
                out.append((i, j, 1))
    return out


# ====================================================================== geometry / frame helpers
def arr(atoms):
    return np.array([a['xyz'] for a in atoms], dtype=np.float64)


def unit(v):
    v = np.asarray(v, dtype=np.float64)
    return v / (np.linalg.norm(v) + 1e-12)


def pca_axes(xyz):
    c = xyz.mean(0)
    _, _, vt = np.linalg.svd(xyz - c, full_matrices=False)
    return c, vt  # rows: largest -> smallest variance


def plane_normal(points):
    p = np.asarray(points, dtype=np.float64)
    _, _, vt = np.linalg.svd(p - p.mean(0))
    return vt[2]


def make_R(up, side=None, face=None):
    """Rotation whose rows are display axes: ez = up, and either ex = side or (-ey) = face (toward viewer).
    The default three.js camera looks along glTF -Z = Blender +Y, so a face toward the viewer is Blender -Y."""
    ez = unit(up)
    if face is not None:
        ey = -unit(np.asarray(face) - np.dot(face, ez) * ez)
        ex = np.cross(ey, ez)
    else:
        s = np.asarray(side, dtype=np.float64)
        ex = unit(s - np.dot(s, ez) * ez)
        ey = np.cross(ez, ex)
    return np.array([ex, ey, ez])


class Frame:
    """PDB coordinates -> display coordinates (Angstrom, Blender axes)."""

    def __init__(self, center, R):
        self.c = np.asarray(center, dtype=np.float64)
        self.R = np.asarray(R, dtype=np.float64)

    def __call__(self, xyz):
        xyz = np.asarray(xyz, dtype=np.float64)
        return (xyz - self.c) @ self.R.T


def surf_point(xyz_part, xyz_all, push=2.5, direction=None):
    """A point on the outside of a part: the part atom furthest out along (part centroid - whole centroid)."""
    ca = xyz_all.mean(0)
    d = unit(direction if direction is not None else xyz_part.mean(0) - ca)
    if np.linalg.norm(xyz_part.mean(0) - ca) < 1e-3 and direction is None:
        d = np.array([0, 0, 1.0])
    k = np.argmax((xyz_part - ca) @ d)
    return xyz_part[k] + d * push


# ====================================================================== scene finalisation
class Model:
    def __init__(self, mid):
        self.id = mid
        self.labels = []   # (text, display-frame point in Angstrom)
        self.parts = []    # (object name, text)

    def label(self, text, p):
        self.labels.append((text, np.asarray(p, dtype=np.float64)))

    def part(self, name, text):
        self.parts.append({'name': name, 'text': text})


def finalize(model, extent_override=None):
    """Centre all meshes at origin, scale so the largest dimension is 2.0. Returns (units_per_nm, size_nm)."""
    obs = [o for o in bpy.data.objects if o.type == 'MESH']
    allv = np.concatenate([np.array([v.co[:] for v in o.data.vertices]) for o in obs])
    lo, hi = allv.min(0), allv.max(0)
    c = (lo + hi) / 2
    s = 2.0 / (hi - lo).max()
    M = Matrix.Scale(s, 4) @ Matrix.Translation(Vector(-c))
    for o in obs:
        o.data.transform(M)
        o.data.update()
    labels = [{'text': t, 'pos': to3((p - c) * s)} for t, p in model.labels]
    return s * 10.0, labels


def tally(obs):
    """Triangle count (what ends up in the GLB)."""
    n = 0
    for o in obs:
        t = np.zeros(len(o.data.polygons), dtype=np.int32)
        o.data.polygons.foreach_get('loop_total', t)
        n += int((t - 2).sum())
    return n


# ====================================================================== ball-and-stick
CPK = {'C': '#4a4a4a', 'O': '#e8312a', 'N': '#3a5cf2', 'H': '#f2f2f2', 'P': '#ff8a00', 'S': '#ffd02a',
       'FE': '#c0682a'}
BS_R = {'C': 0.36, 'O': 0.36, 'N': 0.36, 'H': 0.24, 'P': 0.46, 'S': 0.44, 'FE': 0.62}


def el_mat(el):
    return mat('atom_' + el, CPK.get(el, '#cc88cc'), rough=0.35,
               emit=('#ff7a1a' if el == 'FE' else None), emit_strength=0.5)


def ball_and_stick(atoms, bonds, part_of, part_names, bond_r=0.11, atom_scale=1.0, sphere_subd=2, seg=14):
    """atoms [(el,xyz)], bonds [(i,j,order)], part_of[i] -> part index.  One object per part,
    material slot per element; bonds are split in two halves coloured by their atoms."""
    P = [Vector(a[1]) for a in atoms]
    nb = {i: [] for i in range(len(atoms))}
    for a, b, o in bonds:
        nb[a].append(b)
        nb[b].append(a)
    obs = []
    for pi, pname in enumerate(part_names):
        bm = bmesh.new()
        mats = []

        def mi(el):
            m = el_mat(el)
            if m not in mats:
                mats.append(m)
            return mats.index(m)

        for i, (el, xyz) in enumerate(atoms):
            if part_of[i] != pi:
                continue
            res = bmesh.ops.create_icosphere(bm, subdivisions=sphere_subd, radius=BS_R.get(el, 0.4) * atom_scale)
            bmesh.ops.translate(bm, vec=P[i], verts=res['verts'])
            k = mi(el)
            for f in {f for v in res['verts'] for f in v.link_faces}:
                f.material_index = k
        for a, b, order in bonds:
            d = P[b] - P[a]
            L = d.length
            rot = d.normalized().to_track_quat('Z', 'Y').to_matrix().to_4x4()
            offs = [Vector((0, 0, 0))]
            r = bond_r
            if order == 2:
                # offset in the plane of a neighbour so the double bond lies in the molecular plane
                ref = None
                for n in nb[a] + nb[b]:
                    if n not in (a, b):
                        ref = P[n] - P[a]
                        break
                if ref is None:
                    ref = Vector((0, 0, 1))
                perp = (ref - d.normalized() * ref.dot(d.normalized()))
                if perp.length < 1e-4:
                    perp = d.orthogonal()
                perp.normalize()
                offs = [perp * 0.1, -perp * 0.1]
                r = bond_r * 0.62
            for idx, (atom, t0, t1) in enumerate(((a, 0.0, 0.5), (b, 0.5, 1.0))):
                if part_of[atom] != pi:
                    continue
                k = mi(atoms[atom][0])
                for off in offs:
                    mid = P[a] + d * ((t0 + t1) / 2) + off
                    res = bmesh.ops.create_cone(bm, cap_ends=False, cap_tris=False, segments=seg, radius1=r,
                                                radius2=r, depth=L * (t1 - t0),
                                                matrix=Matrix.Translation(mid) @ rot)
                    for f in {f for v in res['verts'] for f in v.link_faces}:
                        f.material_index = k
        if len(bm.verts) == 0:
            bm.free()
            continue
        obs.append(from_bm(pname, bm, mats))
    return obs


def find_rings(n, bonds, max_size=6):
    adj = {i: set() for i in range(n)}
    for a, b, _ in bonds:
        adj[a].add(b)
        adj[b].add(a)
    rings = []
    for a, b, _ in bonds:
        # shortest path a->b avoiding the direct bond
        prev = {a: None}
        q = [a]
        while q:
            nq = []
            for u in q:
                for v in adj[u]:
                    if (u == a and v == b) or v in prev:
                        continue
                    prev[v] = u
                    nq.append(v)
            q = nq
            if b in prev:
                break
        if b in prev:
            path = [b]
            while prev[path[-1]] is not None:
                path.append(prev[path[-1]])
            if len(path) <= max_size and set(path) not in rings:
                rings.append(set(path))
    return rings, adj


# ====================================================================== SMALL MOLECULES
def build_water():
    clear()
    m = Model('water')
    rng = random.Random(7)
    a = 4 * 2.76 / math.sqrt(3)  # cubic-ice lattice with 2.76 A O...O
    basis = [np.zeros(3), np.full(3, 0.25)]
    pts = []
    for i in range(-2, 3):
        for j in range(-2, 3):
            for k in range(-2, 3):
                for s, b in enumerate(basis):
                    p = (np.array([i, j, k]) + b) * a
                    for f in ([0, 0, 0], [0, .5, .5], [.5, 0, .5], [.5, .5, 0]):
                        q = p + np.array(f) * a
                        pts.append((q, s))
    # unique, sorted by distance
    uniq = {}
    for q, s in pts:
        uniq[tuple(np.round(q, 3))] = s
    pts = sorted(((np.array(k), s) for k, s in uniq.items()), key=lambda t: np.linalg.norm(t[0]))
    first = [p for p in pts if 0.1 < np.linalg.norm(p[0]) < 3.0]
    second = [p for p in pts if 3.0 < np.linalg.norm(p[0]) < 4.7]
    # pick 7 second-shell waters spread around (deterministic)
    second.sort(key=lambda t: math.atan2(t[0][1], t[0][0]) + 0.37 * t[0][2])
    sel2 = (second[::2] + second[1::4])[:7]
    Os = [pts[0]] + first + sel2
    O = [p for p, _ in Os]
    sub = [s for _, s in Os]
    tet0 = [unit(v) for v in ([1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1])]
    n = len(O)
    edges = [(i, j) for i in range(n) for j in range(i + 1, n) if np.linalg.norm(O[i] - O[j]) < 3.0]
    edges.sort(key=lambda e: min(np.linalg.norm(O[e[0]]), np.linalg.norm(O[e[1]])))
    don = {i: [] for i in range(n)}
    acc = {i: 0 for i in range(n)}
    hbonds = []
    for i, j in edges:
        a_, b_ = (i, j) if np.linalg.norm(O[i]) <= np.linalg.norm(O[j]) else (j, i)
        if i == 0 or j == 0:
            # central water: donates twice, accepts twice
            if len(don[0]) < 2:
                a_, b_ = 0, (j if i == 0 else i)
            else:
                a_, b_ = (j if i == 0 else i), 0
        if len(don[a_]) < 2 and acc[b_] < 2:
            don[a_].append(unit(O[b_] - O[a_])); acc[b_] += 1; hbonds.append((a_, b_))
        elif len(don[b_]) < 2 and acc[a_] < 2:
            don[b_].append(unit(O[a_] - O[b_])); acc[a_] += 1; hbonds.append((b_, a_))
    # remaining H -> dangling along free tetrahedral directions
    for i in range(n):
        tet = tet0 if sub[i] == 0 else [-t for t in tet0]
        used = [unit(O[j] - O[i]) for j in range(n) if j != i and np.linalg.norm(O[j] - O[i]) < 3.0]
        free = [t for t in tet if all(np.dot(t, u) < 0.9 for u in used)]
        rng.shuffle(free)
        while len(don[i]) < 2 and free:
            don[i].append(free.pop())
    # small thermal jitter of whole molecules (liquid-like, keeps exact internal geometry)
    atoms, bonds, part_of = [], [], []
    Hpos = {}
    half = math.radians(104.5) / 2
    for i in range(n):
        d1, d2 = don[i][0], don[i][1]
        b = unit(d1 + d2)
        w = unit(d1 - d2)
        o = O[i] + (np.array([rng.uniform(-.12, .12) for _ in range(3)]) if i else 0)
        h1 = o + 0.957 * (math.cos(half) * b + math.sin(half) * w)
        h2 = o + 0.957 * (math.cos(half) * b - math.sin(half) * w)
        k = len(atoms)
        atoms += [('O', tuple(o)), ('H', tuple(h1)), ('H', tuple(h2))]
        bonds += [(k, k + 1, 1), (k, k + 2, 1)]
        part_of += [0 if i == 0 else 1] * 3
        Hpos[i] = (k + 1, k + 2, d1, d2)
        O[i] = o
    obs = ball_and_stick(atoms, bonds, part_of, ['water_center', 'water_molecules'], bond_r=0.13,
                         atom_scale=1.25)
    # hydrogen bonds: dashed translucent sticks from H to acceptor O
    hb = mat('hydrogen_bond', '#8fd0ff', rough=0.4, alpha=0.75, emit='#5ab8ff', emit_strength=0.4)
    bm = bmesh.new()
    mids = []
    for dnr, acp in hbonds:
        k1, k2, d1, d2 = Hpos[dnr]
        dv = unit(O[acp] - O[dnr])
        hk = k1 if np.dot(unit(np.array(atoms[k1][1]) - O[dnr]), dv) > np.dot(unit(np.array(atoms[k2][1]) - O[dnr]), dv) else k2
        A = Vector(atoms[hk][1])
        B = Vector(O[acp])
        d = B - A
        L = d.length
        dn = d.normalized()
        A2, L2 = A + dn * 0.32, L - 0.32 - 0.45
        rot = dn.to_track_quat('Z', 'Y').to_matrix().to_4x4()
        nd = 4
        step = L2 / nd
        for s in range(nd):
            c = A2 + dn * (step * (s + 0.5))
            bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=8, radius1=0.055, radius2=0.055,
                                  depth=step * 0.55, matrix=Matrix.Translation(c) @ rot)
        mids.append((dnr, acp, (A + B) / 2))
    obs.append(from_bm('hydrogen_bonds', bm, hb))
    m.part('water_center', 'One water molecule (H₂O)')
    m.part('water_molecules', 'Neighbouring water molecules')
    m.part('hydrogen_bonds', 'Hydrogen bonds')
    # labels
    o0 = np.array(atoms[0][1]); h0 = np.array(atoms[1][1])
    m.label('Oxygen (slightly negative, δ−)', o0 + np.array([0, -0.6, 0.6]))
    m.label('Hydrogen (slightly positive, δ+)', h0 + unit(h0 - o0) * 0.4)
    hbm = [p for d_, a_, p in mids if d_ == 0 or a_ == 0]
    m.label('Hydrogen bond', np.array(hbm[0][:]) if hbm else np.array(mids[0][2][:]))
    m.label('104.5° H–O–H angle', o0 + unit((np.array(atoms[1][1]) + np.array(atoms[2][1])) / 2 - o0) * 0.5)
    upn, labels = finalize(m)
    export('mol_water.glb', vcol=False)
    ext = (np.max([a[1] for a in atoms], 0) - np.min([a[1] for a in atoms], 0)).max() / 10
    CATALOG.append(dict(
        id='water', file='mol_water.glb', level='molecule', title='Water',
        size='~0.28 nm per molecule (cluster shown ~%.1f nm, %d molecules)' % (ext, n),
        scale_m=2.8e-10, units_per_nm=round(upn, 4),
        source='Built from measured gas-phase geometry (O–H 0.957 Å, H–O–H 104.5°); cluster on an ice-like lattice',
        summary=('Water is the most common molecule in your body: one oxygen atom sharing electrons with two '
                 'hydrogen atoms in a bent shape. Oxygen pulls the shared electrons towards itself, so the '
                 'oxygen end is slightly negative and the hydrogen ends slightly positive. Neighbouring '
                 'molecules attract each other through these charges, forming the dashed hydrogen bonds shown. '
                 'Those bonds make water an excellent solvent for blood plasma and cells and let it absorb '
                 'a lot of heat, which helps keep body temperature steady.'),
        facts=[['~60%', 'of adult body mass is water'],
               ['104.5°', 'angle between the two O–H bonds'],
               ['0.096 nm', 'length of each O–H bond (0.957 Å)'],
               ['up to 4', 'hydrogen bonds per molecule (2 given, 2 received)']],
        labels=labels,
        parts=m.parts, parent='plasma', children=[], anim='spin'))


def small_molecule(mid, sdf, title, groups_fn, meta):
    clear()
    m = Model(mid)
    atoms, bonds = read_sdf(sdf)
    if not bonds:
        bonds = infer_bonds(atoms)
    part_of, names, texts, labels = groups_fn(atoms, bonds)
    xyz = np.array([a[1] for a in atoms])
    c, vt = pca_axes(xyz)
    # largest axis horizontal (screens are wide), flattest axis toward the viewer
    fr = Frame(c, make_R(vt[1], side=vt[0]))
    D = fr(xyz)
    atoms = [(el, tuple(D[i])) for i, (el, _) in enumerate(atoms)]
    ball_and_stick(atoms, bonds, part_of, names)
    for nme, t in zip(names, texts):
        m.part(nme, t)
    for t, idx, push in labels:
        p = D[idx].mean(0)
        dirv = unit(p - D.mean(0)) if np.linalg.norm(p - D.mean(0)) > 0.3 else np.array([0, -1.0, 0])
        m.label(t, p + dirv * push)
    ext = (D.max(0) - D.min(0)).max()
    upn, labs = finalize(m)
    export('mol_%s.glb' % mid, vcol=False)
    heavy = sum(1 for a in atoms if a[0] != 'H')
    item = dict(id=mid, file='mol_%s.glb' % mid, level='molecule', title=title,
                size=meta['size'].replace('{nm}', '%.1f' % (ext / 10 + 0.3)).replace('{n}', str(len(atoms))),
                scale_m=float('%.2g' % ((ext + 3.0) * 1e-10)), units_per_nm=round(upn, 4))
    item.update({k: v for k, v in meta.items() if k not in ('size', 'flat')})
    item['labels'] = labs
    item['parts'] = m.parts
    CATALOG.append(item)


def glucose_groups(atoms, bonds):
    rings, adj = find_rings(len(atoms), bonds)
    ring = set().union(*rings)
    part = []
    for i, (el, _) in enumerate(atoms):
        if el == 'O' and i not in ring:
            part.append(1)
        elif el == 'H' and any(atoms[j][0] == 'O' and j not in ring for j in adj[i]):
            part.append(1)
        else:
            part.append(0)
    ringO = [i for i in ring if atoms[i][0] == 'O']
    OH = [i for i in range(len(atoms)) if part[i] == 1 and atoms[i][0] == 'O']
    # C6 = carbon not in ring
    C6 = [i for i, a in enumerate(atoms) if a[0] == 'C' and i not in ring]
    labels = [('Ring oxygen', ringO, 0.6),
              ('Hydroxyl (–OH) groups make glucose dissolve in blood', OH[:1], 0.6),
              ('Six-membered ring (5 carbons + 1 oxygen)', sorted(ring), 0.0),
              ('CH₂OH group (carbon 6)', C6, 0.7)]
    return part, ['carbon_ring', 'hydroxyl_groups'], ['Sugar ring with carbon backbone', 'Hydroxyl (–OH) groups'], labels


def atp_groups(atoms, bonds):
    rings, adj = find_rings(len(atoms), bonds)
    els = [a[0] for a in atoms]
    base = set()
    sugar = set()
    for r in rings:
        if any(els[i] == 'N' for i in r):
            base |= r
        elif any(els[i] == 'O' for i in r):
            sugar |= r
    phos = {i for i, e in enumerate(els) if e == 'P'}
    phos |= {j for i in list(phos) for j in adj[i] if els[j] == 'O'}
    part = [None] * len(atoms)
    for i in base: part[i] = 0
    for i in sugar: part[i] = 1
    for i in phos: part[i] = 2
    changed = True
    while changed:  # grow heavy-atom groups through unassigned atoms (N6, C5', O2', O3'...)
        changed = False
        for i in range(len(atoms)):
            if part[i] is None and els[i] != 'H':
                g = [part[j] for j in adj[i] if part[j] is not None]
                if g:
                    part[i] = min(g, key=lambda x: (x == 2, x))
                    changed = True
    for i in range(len(atoms)):
        if part[i] is None:
            g = [part[j] for j in adj[i] if part[j] is not None]
            part[i] = g[0] if g else 1
    # P gamma: the P with exactly one bridging O to another P and no O-C bond
    Ps = [i for i, e in enumerate(els) if e == 'P']

    def bridging(p):
        return [o for o in adj[p] if els[o] == 'O' and any(els[q] == 'P' and q != p for q in adj[o])]

    pg = [p for p in Ps if len(bridging(p)) == 1 and not any(els[q] == 'C' for o in adj[p] for q in adj[o])]
    pb = [p for p in Ps if len(bridging(p)) == 2]
    hb = [o for o in bridging(pg[0]) if o in bridging(pb[0])] if pg and pb else []
    labels = [('Adenine (base)', sorted(base), 1.0), ('Ribose (sugar)', sorted(sugar), 1.0),
              ('Three phosphate groups', [p for p in Ps], 1.2),
              ('Last phosphate: splitting it off with water releases energy', hb or pg, 0.9)]
    return part, ['adenine', 'ribose', 'phosphates'], ['Adenine (base)', 'Ribose (sugar)',
                                                      'Triphosphate tail (α, β, γ)'], labels


def heme_groups(atoms, bonds):
    rings, adj = find_rings(len(atoms), bonds, max_size=5)
    els = [a[0] for a in atoms]
    ringset = set()
    for r in rings:
        if any(els[i] == 'N' for i in r):
            ringset |= r
    fe = [i for i, e in enumerate(els) if e == 'FE']
    meso = {i for i, e in enumerate(els) if e == 'C' and i not in ringset and
            sum(1 for j in adj[i] if j in ringset) >= 2}
    core = ringset | meso
    part = []
    for i, e in enumerate(els):
        if e == 'FE':
            part.append(0)
        elif i in core:
            part.append(1)
        elif e == 'H' and any(j in core for j in adj[i]):
            part.append(1)
        else:
            part.append(2)
    # propionate carboxylate oxygens
    carbO = [i for i, e in enumerate(els) if e == 'O']
    labels = [('Iron ion – binds one O₂', fe, 0.0), ('Porphyrin ring (4 linked pyrroles)', sorted(ringset)[:5], 0.8),
              ('Propionate side chains', carbO, 0.6), ('Nitrogen atoms hold the iron', [i for i in ringset if els[i] == 'N'][:1], 0.5)]
    return part, ['iron', 'porphyrin_ring', 'side_chains'], ['Iron atom (Fe²⁺)', 'Porphyrin ring',
                                                            'Methyl, vinyl and propionate side groups'], labels


# ====================================================================== MACROMOLECULES
VDW = {'C': 1.7, 'N': 1.55, 'O': 1.52, 'S': 1.8, 'P': 1.8, 'SE': 1.9}
ION_R = {'K': 1.5, 'NA': 1.25, 'ZN': 1.35, 'MG': 1.2, 'CA': 1.35, 'MN': 1.3, 'FE': 1.9}
ION_COL = {'K': '#9b4dff', 'NA': '#b98cff', 'ZN': '#8fa3b8', 'MG': '#6ddf5a', 'CA': '#e0e0e0', 'MN': '#c37bd0',
           'FE': '#ff7a1a'}


class Group:
    def __init__(self, name, text, color, atoms, mode='fine', extra=0.0, smooth=0, rough=0.6):
        self.name, self.text, self.color, self.atoms = name, text, color, atoms
        self.mode, self.extra, self.smooth, self.rough = mode, extra, smooth, rough


def build_groups(groups, fr, budget, voxel_fine=0.7, voxel_blob=1.6):
    """Make one surface object per group. Returns {name: (object, display xyz)}."""
    tot = sum(len(g.atoms) for g in groups)
    out = {}
    for g in groups:
        xyz = fr(arr(g.atoms))
        els = [a['el'] for a in g.atoms]
        target = max(1200, int(budget * len(g.atoms) / tot))
        if g.mode == 'spacefill':  # direct spheres (small ligands)
            mats, ids = [], []
            for el in els:
                mm = mat(re.sub(r'_\d+$', '', g.name) + '_' + el, ION_COL[el] if el in ION_COL and el != 'FE' else
                         ('#ff8c1a' if el == 'FE' else g.color), rough=0.35 if el in ION_COL else g.rough,
                         emit=('#ff6a00' if el == 'FE' else (ION_COL[el] if el in ION_COL else None)),
                         emit_strength=0.5)
                if mm not in mats:
                    mats.append(mm)
                ids.append(mats.index(mm))
            radii = [ION_R.get(el, VDW.get(el, 1.7)) * (1.0 if el in ION_R else 0.92) for el in els]
            ob = sphere_mesh(g.name, xyz, radii, subd=2 if len(xyz) <= 12 else 1, mat_ids=ids, materials=mats)
        else:
            m = mat(g.name, g.color, rough=g.rough)
            if g.mode == 'fine':
                radii = [VDW.get(e, 1.7) + g.extra for e in els]
                ob = surface(g.name, xyz, radii, m, voxel=voxel_fine, faces=target, smooth=g.smooth,
                             shade_els=els)
            else:  # blob
                radii = [VDW.get(e, 1.7) + g.extra for e in els]
                ob = surface(g.name, xyz, radii, m, voxel=voxel_blob, faces=target, smooth=g.smooth or 2)
        out[g.name] = (ob, xyz)
    return out


def membrane(fr_xyz_all, zc, half=20.0, pad=12.0, name='membrane'):
    """Lipid bilayer: two translucent head-group layers around a fainter hydrophobic core (~4 nm thick)."""
    near = fr_xyz_all[np.abs(fr_xyz_all[:, 2] - zc) < half]
    if len(near) == 0:
        near = fr_xyz_all
    rad = np.sqrt(near[:, 0] ** 2 + near[:, 1] ** 2).max() + pad
    heads = mat('membrane_heads', '#e8c170', rough=0.7, alpha=0.30)
    core = mat('membrane_core', '#f7ecd0', rough=0.9, alpha=0.10)
    head_t = 7.0
    obs = [disc(name + '_top', heads, (0, 0, zc + half - head_t / 2), rad, head_t / 2),
           disc(name + '_core', core, (0, 0, zc), rad, half - head_t),
           disc(name + '_bot', heads, (0, 0, zc - half + head_t / 2), rad, head_t / 2)]
    return join_objects(name, obs)


HYDROPHOBIC = {'LEU', 'ILE', 'VAL', 'PHE', 'MET', 'ALA', 'TRP'}


def hydrophobic_center(atoms, fr, window=30.0):
    """Membrane centre along display z: the 3 nm slab where Calpha atoms are most hydrophobic."""
    ca = [a for a in atoms if a['name'] == 'CA']
    z = fr(arr(ca))[:, 2]
    hyd = np.array([a['comp'] in HYDROPHOBIC for a in ca], dtype=float)
    best, bz = -1, 0.0
    for zc in np.arange(z.min() + window / 2, z.max() - window / 2, 1.0):
        msk = np.abs(z - zc) < window / 2
        if msk.sum() < 40:
            continue
        f = hyd[msk].mean()
        if f > best:
            best, bz = f, zc
    return bz


def macro_item(mid, title, pdb, size, n_heavy, upn, ext_nm, labels, parts, meta):
    item = dict(id=mid, file='mol_%s.glb' % mid, level='molecule', title=title,
                size=size.replace('{nm}', '%.1f' % ext_nm).replace('{atoms}', '{:,}'.format(int(float('%.2g' % n_heavy)))),
                scale_m=float('%.2g' % (ext_nm * 1e-9)), units_per_nm=round(upn, 4), source='PDB ' + pdb)
    item.update(meta)
    item['labels'] = labels
    item['parts'] = parts
    CATALOG.append(item)


FACE_CAP = 125000


def finish_macro(m, groups_out, pdb, title, size, meta, extra_objs=(), protein_xyz=None):
    allx = np.concatenate([x for _, x in groups_out.values()]) if protein_xyz is None else protein_xyz
    ext_nm = (allx.max(0) - allx.min(0)).max() / 10
    obs = [o for o in bpy.data.objects if o.type == 'MESH']
    tot = tally(obs)
    if tot > FACE_CAP:  # keep every GLB inside the ~3 MB web budget
        big = [o for o in obs if len(o.data.polygons) > 3000 and o.name != 'membrane']
        nb = tally(big)
        ratio = max(0.05, (FACE_CAP - (tot - nb)) / nb)
        for o in big:
            # ratio is relative to triangles; decimate counts the same triangulated faces
            d = o.modifiers.new('dec', 'DECIMATE')
            d.decimate_type = 'COLLAPSE'
            d.use_collapse_triangulate = True
            d.ratio = ratio
            apply_mods(o)
    print(m.id, 'faces', tot, '->', tally(obs))
    upn, labels = finalize(m)
    export('mol_%s.glb' % m.id)
    n_heavy = sum(len(x) for _, x in groups_out.values())
    macro_item(m.id, title, pdb, size, n_heavy, upn, ext_nm, labels, m.parts, meta)


def sel(atoms, chain=None, poly=True, comp=None, seq=None):
    out = []
    for a in atoms:
        if chain is not None and a['chain'] not in (chain if isinstance(chain, (list, tuple, set)) else [chain]):
            continue
        if poly is not None and a['poly'] != poly:
            continue
        if comp is not None and a['comp'] not in (comp if isinstance(comp, (list, tuple, set)) else [comp]):
            continue
        if seq is not None and not any(lo <= a['seq'] <= hi for lo, hi in seq):
            continue
        out.append(a)
    return out


def default_frame(xyz):
    c, vt = pca_axes(xyz)
    return Frame(c, make_R(vt[0], side=vt[1]))


# ---------------------------------------------------------------------- haemoglobin
def build_hemoglobin():
    clear()
    m = Model('hemoglobin')
    A = read_atoms('4HHB')
    prot = sel(A, poly=True)
    fr = default_frame(arr(prot))
    G = [Group('alpha_1', 'α chain 1', '#f08aa0', sel(A, 'A')),
         Group('beta_1', 'β chain 1', '#d64560', sel(A, 'B')),
         Group('alpha_2', 'α chain 2', '#f6b3c2', sel(A, 'C')),
         Group('beta_2', 'β chain 2', '#b8304f', sel(A, 'D'))]
    for k, ch in enumerate('ABCD'):
        G.append(Group('heme_%d' % (k + 1), 'Heme %d (with iron)' % (k + 1), '#ffcf3a',
                       sel(A, ch, poly=False, comp='HEM'), mode='spacefill', rough=0.4))
    out = build_groups(G, fr, budget=95000, voxel_fine=0.65)
    for g in G:
        m.part(g.name, g.text)
    allx = np.concatenate([out[g.name][1] for g in G[:4]])
    m.label('α chain', surf_point(out['alpha_1'][1], allx))
    m.label('β chain', surf_point(out['beta_1'][1], allx))
    hx = out['heme_2'][1]
    fe = [i for i, a in enumerate(G[5].atoms) if a['el'] == 'FE']
    m.label('Heme with iron (binds O₂)', hx[fe[0]] if fe else hx.mean(0))
    m.label('Central cavity (2,3-BPG binds here)', np.array([0, 0, allx[:, 2].max() * 0.15]))
    finish_macro(m, out, '4HHB', 'Haemoglobin', '~{nm} nm across, 4 subunits, ~{atoms} heavy atoms', dict(
        summary=('Haemoglobin fills your red blood cells and carries oxygen from the lungs to every tissue. '
                 'It is built from four protein chains – two α and two β – and each chain holds a flat heme '
                 'group with an iron atom at its centre that binds one O₂ molecule. When one iron binds oxygen '
                 'the whole molecule shifts shape, making it easier for the others to bind – so haemoglobin '
                 'loads oxygen efficiently in the lungs and releases it where oxygen is low.'),
        facts=[['4', 'O₂ molecules carried, one per heme iron'],
               ['~270 million', 'haemoglobin molecules in one red blood cell'],
               ['~64,500 Da', 'molecular mass (about 64.5 kDa)'],
               ['141 + 146', 'amino acids in each α and β chain']],
        parent='rbc', children=['heme'], anim='spin'))


# ---------------------------------------------------------------------- myoglobin
def build_myoglobin():
    clear()
    m = Model('myoglobin')
    A = read_atoms('1MBN')
    prot = sel(A, poly=True)
    c, vt = pca_axes(arr(prot))
    face = arr(sel(A, poly=False, comp='HEM')).mean(0) - c
    fr = Frame(c, make_R(vt[0], face=face))
    G = [Group('globin', 'Globin protein chain (8 α-helices)', '#e8736b', prot),
         Group('heme', 'Heme with iron', '#ffcf3a', sel(A, poly=False, comp='HEM'), mode='spacefill', rough=0.4)]
    out = build_groups(G, fr, budget=60000, voxel_fine=0.55)
    for g in G:
        m.part(g.name, g.text)
    px = out['globin'][1]
    hx = out['heme'][1]
    fe = [i for i, a in enumerate(G[1].atoms) if a['el'] == 'FE']
    m.label('Heme with iron (binds O₂)', hx[fe[0]])
    m.label('Globin chain (153 amino acids)', surf_point(px, px, direction=[0, 0, 1]))
    m.label('Oxygen-binding pocket', surf_point(px, px, direction=hx.mean(0) - px.mean(0)))
    finish_macro(m, out, '1MBN', 'Myoglobin', '~{nm} nm across, 1 chain, ~{atoms} heavy atoms', dict(
        summary=('Myoglobin is the oxygen store of muscle cells – it gives red meat and heart muscle their colour. '
                 'It is a single protein chain folded into eight α-helices that cradle one heme group with an '
                 'iron atom. Myoglobin grips oxygen more tightly than haemoglobin, so it takes O₂ from the blood '
                 'and holds it until a hard-working muscle fibre needs it.'),
        facts=[['1', 'O₂ molecule bound per myoglobin'],
               ['153', 'amino acids in the chain'],
               ['~17,000 Da', 'molecular mass (about 17 kDa)'],
               ['1958', 'first protein structure ever solved (John Kendrew, sperm-whale myoglobin)']],
        parent='skeletal_fiber', children=['heme'], anim='spin'))


# ---------------------------------------------------------------------- DNA
def build_dna():
    clear()
    m = Model('dna')
    A = read_atoms('1BNA')
    poly = sel(A, poly=True)
    c, vt = pca_axes(arr(poly))
    fr = Frame(c, make_R(vt[0], side=vt[1]))
    BB = {"P", "OP1", "OP2", "OP3", "O5'", "C5'", "C4'", "O4'", "C3'", "O3'", "C2'", "C1'"}
    bases = {'DA': ('base_A', 'Adenine (A)', '#e2463f'), 'DT': ('base_T', 'Thymine (T)', '#f5cf3c'),
             'DG': ('base_G', 'Guanine (G)', '#45b24f'), 'DC': ('base_C', 'Cytosine (C)', '#3b78e0')}
    G = [Group('backbone_1', 'Sugar–phosphate backbone (strand 1)', '#f39c32',
               [a for a in poly if a['chain'] == 'A' and a['name'] in BB]),
         Group('backbone_2', 'Sugar–phosphate backbone (strand 2)', '#e07b28',
               [a for a in poly if a['chain'] == 'B' and a['name'] in BB])]
    for comp, (nm, txt, col) in bases.items():
        G.append(Group(nm, txt, col, [a for a in poly if a['comp'] == comp and a['name'] not in BB]))
    out = build_groups(G, fr, budget=80000, voxel_fine=0.45)
    for g in G:
        m.part(g.name, g.text)
    allx = np.concatenate([x for _, x in out.values()])
    m.label('Sugar–phosphate backbone', surf_point(out['backbone_1'][1], allx, direction=[1, -1, 0.3]))
    # an A-T and a G-C base pair mid-helix (residue numbers: chain A 1-12, chain B 13-24)
    def pair_point(seqA, seqB):
        p = [a for a in poly if (a['chain'] == 'A' and a['seq'] == seqA) or (a['chain'] == 'B' and a['seq'] == seqB)]
        p = [a for a in p if a['name'] not in BB]
        return fr(arr(p)).mean(0)
    pAT = pair_point(6, 19)   # A6 : T19
    pGC = pair_point(3, 22)   # G3 : C22  (C1-G24, G2-C23, C3-G22, G4-C21)
    m.label('A–T base pair (2 hydrogen bonds)', pAT + np.array([0, -4.0, 0]))
    m.label('G–C base pair (3 hydrogen bonds)', pGC + np.array([0, -4.0, 0]))
    m.label('Phosphate (negative charge)', surf_point(fr(arr([a for a in poly if a['name'] == 'P' and a['chain'] == 'B'])), allx, direction=[-1, -1, -0.2]))
    finish_macro(m, out, '1BNA', 'DNA double helix', '~{nm} nm long × 2 nm wide, 12 base pairs, ~{atoms} heavy atoms', dict(
        summary=('DNA stores the genetic instructions in every cell nucleus. Two sugar–phosphate backbones '
                 '(orange) wind around each other, and the bases in the middle pair up: A always with T and G '
                 'always with C, held by hydrogen bonds. The order of these bases spells out genes; because each '
                 'strand determines its partner, DNA can be copied exactly when a cell divides. This piece is the '
                 'classic 12-base-pair "Dickerson dodecamer", the first B-DNA crystal structure.'),
        facts=[['~3.2 billion', 'base pairs in one copy of the human genome'],
               ['0.34 nm', 'rise per base pair along the helix'],
               ['~10.5', 'base pairs per full helical turn'],
               ['~2 m', 'of DNA in each human cell nucleus, if stretched out']],
        parent='nucleosome', children=[], anim='spin'))


# ---------------------------------------------------------------------- nucleosome
def build_nucleosome():
    clear()
    m = Model('nucleosome')
    A = read_atoms('1AOI')
    poly = sel(A, poly=True)
    dna = [a for a in poly if a['chain'] in 'IJ']
    c, vt = pca_axes(arr(dna))
    # disc face toward viewer: smallest DNA axis -> face
    fr = Frame(arr(poly).mean(0), make_R(vt[0], face=vt[2]))
    H = [('A', 'H3_1', 'Histone H3', '#4f86d9'), ('E', 'H3_2', 'Histone H3', '#7aa6ea'),
         ('B', 'H4_1', 'Histone H4', '#43b06b'), ('F', 'H4_2', 'Histone H4', '#71cb92'),
         ('C', 'H2A_1', 'Histone H2A', '#f2c53d'), ('G', 'H2A_2', 'Histone H2A', '#f7d86f'),
         ('D', 'H2B_1', 'Histone H2B', '#e3574b'), ('H', 'H2B_2', 'Histone H2B', '#ee8278')]
    G = [Group(n, t + (' (copy %s)' % n[-1]), col, sel(A, ch), extra=0.3) for ch, n, t, col in H]
    G += [Group('dna_1', 'DNA strand 1', '#efe6cf', sel(A, 'I'), extra=0.3),
          Group('dna_2', 'DNA strand 2', '#d8c7a0', sel(A, 'J'), extra=0.3)]
    out = build_groups(G, fr, budget=105000, voxel_fine=1.0)
    for g in G:
        m.part(g.name, g.text)
    allx = np.concatenate([x for _, x in out.values()])
    dx = np.concatenate([out['dna_1'][1], out['dna_2'][1]])
    m.label('DNA wraps ~1.7 turns', surf_point(dx, allx, direction=[1, -0.6, 0.4]))
    hx = np.concatenate([out[g.name][1] for g in G[:8]])
    m.label('Histone H3', surf_point(out['H3_1'][1], hx, direction=out['H3_1'][1].mean(0) - hx.mean(0) + np.array([0, -12, 0])))
    m.label('Histone H4', surf_point(out['H4_1'][1], hx, direction=out['H4_1'][1].mean(0) - hx.mean(0) + np.array([0, -12, 0])))
    m.label('Histone H2A', surf_point(out['H2A_1'][1], hx, direction=out['H2A_1'][1].mean(0) - hx.mean(0) + np.array([0, -12, 0])))
    m.label('Histone H2B', surf_point(out['H2B_1'][1], hx, direction=out['H2B_1'][1].mean(0) - hx.mean(0) + np.array([0, -12, 0])))
    m.label('Histone tail', surf_point(out['H3_2'][1], allx, direction=[0, 0, -1]))
    finish_macro(m, out, '1AOI', 'Nucleosome', '~{nm} nm across, 8 histones + ~147 bp DNA, ~{atoms} heavy atoms', dict(
        summary=('A nucleosome is the basic packing unit of DNA in the nucleus. About 147 base pairs of DNA wrap '
                 'about 1.7 times around a core of eight histone proteins (two each of H2A, H2B, H3 and H4), '
                 'like thread on a spool. Strings of nucleosomes fold further into chromatin and chromosomes, '
                 'which is how about 2 m of DNA fits into a nucleus a few micrometres wide; loosening or '
                 'tightening this wrap helps switch genes on and off.'),
        facts=[['8', 'histone proteins in the core (2 × H2A, H2B, H3, H4)'],
               ['~147', 'base pairs of DNA wrapped around each core'],
               ['~1.7', 'turns of DNA around the histone spool'],
               ['~30 million', 'nucleosomes in one human cell']],
        parent='cell', children=['dna'], anim='spin'))


# ---------------------------------------------------------------------- collagen
def build_collagen():
    clear()
    m = Model('collagen')
    A = read_atoms('1BKV')
    poly = sel(A, poly=True)
    c, vt = pca_axes(arr(poly))
    fr = Frame(c, make_R(vt[1], side=vt[0]))  # long axis horizontal
    G = [Group('strand_1', 'Chain 1', '#f0a830', sel(A, 'A')),
         Group('strand_2', 'Chain 2', '#e0603e', sel(A, 'B')),
         Group('strand_3', 'Chain 3', '#9b6fc4', sel(A, 'C'))]
    out = build_groups(G, fr, budget=60000, voxel_fine=0.5)
    for g in G:
        m.part(g.name, g.text)
    allx = np.concatenate([x for _, x in out.values()])
    m.label('Three chains twist into a triple helix', surf_point(out['strand_1'][1], allx, direction=[0.3, -1, 0.5]))
    gly = fr(arr([a for a in poly if a['comp'] == 'GLY' and a['chain'] == 'B']))
    m.label('Glycine every 3rd residue packs in the centre', gly[len(gly) // 2] + np.array([0, -5, 0]))
    hyp = fr(arr([a for a in poly if a['comp'] == 'HYP' and a['chain'] == 'C']))
    m.label('Hydroxyproline (needs vitamin C) stabilises the helix', hyp[3] + np.array([0, -4, 0]))
    finish_macro(m, out, '1BKV', 'Collagen (triple helix)', '~{nm} nm segment of a ~300 nm molecule, 3 chains, ~{atoms} heavy atoms', dict(
        summary=('Collagen is the most abundant protein in the body – the strong, rope-like fibre of skin, '
                 'tendons, cartilage and bone. Three chains, each with the repeating pattern Gly-X-Y (often '
                 'proline and hydroxyproline), twist around one another into a stiff triple helix. Only the tiny '
                 'glycine fits in the crowded centre. Millions of these molecules line up and cross-link into '
                 'fibrils that resist stretching; this model is a short collagen-like peptide.'),
        facts=[['~25–30%', 'of all protein in the body is collagen'],
               ['3', 'chains wound into one triple helix'],
               ['~300 nm × 1.5 nm', 'size of a full collagen molecule'],
               ['Gly-X-Y', 'repeat: glycine at every third position']],
        parent='bone', children=[], anim='spin'))


# ---------------------------------------------------------------------- actin
def build_actin():
    clear()
    m = Model('actin')
    A = read_atoms('1ATN')
    prot = [a for a in A if a['chain'] == 'A' and a['poly']]
    fr = default_frame(arr(prot))
    SD = {'subdomain_1': ([(1, 32), (70, 144), (338, 375)], 'Subdomain 1', '#7cb8e8'),
          'subdomain_2': ([(33, 69)], 'Subdomain 2 (DNase-I-binding loop)', '#4f8fd6'),
          'subdomain_3': ([(145, 180), (270, 337)], 'Subdomain 3', '#9fd6c6'),
          'subdomain_4': ([(181, 269)], 'Subdomain 4', '#5fb3a3')}
    G = []
    for nm, (rngs, txt, col) in SD.items():
        G.append(Group(nm, txt, col, [a for a in prot if any(lo <= a['seq'] <= hi for lo, hi in rngs)
                                      or (nm == 'subdomain_1' and a['seq'] < 1)]))
    G.append(Group('atp', 'ATP in the central cleft', '#ff9b2e', sel(A, 'A', poly=False, comp='ATP'),
                   mode='spacefill', rough=0.4))
    G.append(Group('calcium', 'Bound calcium ion', '#e0e0e0', sel(A, 'A', poly=False, comp='CA'), mode='spacefill'))
    out = build_groups(G, fr, budget=70000, voxel_fine=0.6)
    for g in G:
        m.part(g.name, g.text)
    allx = np.concatenate([out[g.name][1] for g in G[:4]])
    for nm in ('subdomain_1', 'subdomain_2', 'subdomain_3', 'subdomain_4'):
        m.label(SD[nm][1].split(' (')[0], surf_point(out[nm][1], allx))
    m.label('ATP in the cleft', out['atp'][1].mean(0))
    finish_macro(m, out, '1ATN', 'Actin (G-actin monomer)', '~{nm} nm across, 375 amino acids, ~{atoms} heavy atoms', dict(
        summary=('Actin is one of the most abundant proteins in our cells and the main protein of the thin '
                 'filaments in muscle. Each monomer is folded into four subdomains around a central cleft that '
                 'binds ATP. Monomers join head-to-tail into a twisted double-stranded filament; in muscle, '
                 'myosin heads grab these filaments and pull, which makes the sarcomere shorten.'),
        facts=[['375', 'amino acids in one actin monomer'],
               ['~42,000 Da', 'molecular mass (about 42 kDa)'],
               ['~7 nm', 'diameter of an actin filament (F-actin)'],
               ['~36 nm', 'between crossovers of the filament’s two strands (~13 monomers)']],
        parent='sarcomere', children=['atp'], anim='spin'))


# ---------------------------------------------------------------------- myosin S1
def build_myosin():
    clear()
    m = Model('myosin')
    A = read_atoms('2MYS')
    heavy = [a for a in A if a['chain'] == 'A' and a['poly']]
    allp = [a for a in A if a['poly']]
    fr = default_frame(arr(allp))
    seqs = sorted({a['seq'] for a in heavy})
    print('myosin heavy chain residues', seqs[0], seqs[-1])
    G = [Group('motor_domain', 'Motor domain (binds actin and ATP)', '#5b8fd9', [a for a in heavy if a['seq'] <= 780]),
         Group('lever_arm', 'Lever arm (long α-helix)', '#2fb3a5', [a for a in heavy if a['seq'] > 780]),
         Group('essential_light_chain', 'Essential light chain', '#f2b84b', sel(A, 'B'), mode='blob', extra=2.4, smooth=3),
         Group('regulatory_light_chain', 'Regulatory light chain', '#e76f51', sel(A, 'C'), mode='blob', extra=2.4, smooth=3),
         Group('nucleotide_site', 'Nucleotide (ATP) pocket – sulfate ion marks the site', '#ffd23a',
               sel(A, 'A', poly=False, comp='SO4'), mode='spacefill', rough=0.4)]
    out = build_groups(G, fr, budget=90000, voxel_fine=0.8, voxel_blob=1.3)
    for g in G:
        m.part(g.name, g.text)
    allx = np.concatenate([out[g.name][1] for g in G[:4]])
    m.label('Motor domain', surf_point(out['motor_domain'][1], allx))
    m.label('Lever arm', surf_point(out['lever_arm'][1], allx, direction=[0.5, -1, 0]))
    m.label('Essential light chain', surf_point(out['essential_light_chain'][1], allx))
    m.label('Regulatory light chain', surf_point(out['regulatory_light_chain'][1], allx))
    m.label('ATP-binding pocket', out['nucleotide_site'][1].mean(0))
    abind = fr(arr([a for a in heavy if 529 <= a['seq'] <= 558]))
    m.label('Actin-binding cleft', surf_point(abind, allx))
    finish_macro(m, out, '2MYS', 'Myosin II head (S1)', '~{nm} nm long, heavy chain + 2 light chains, ~{atoms} heavy atoms modelled', dict(
        summary=('Myosin is the motor protein of muscle. Its head (shown here) binds to an actin filament, '
                 'splits one ATP and uses the energy to swing its lever arm – the "power stroke" that slides '
                 'actin along and shortens the sarcomere. Two light chains wrap around and stiffen the lever arm. '
                 'Hundreds of these heads stick out of every thick filament and cycle many times per second while '
                 'a muscle contracts.'),
        facts=[['1', 'ATP split per power-stroke cycle'],
               ['~5–10 nm', 'distance actin is moved per stroke'],
               ['~300', 'myosin molecules in one thick filament'],
               ['~520,000 Da', 'mass of a whole myosin II molecule (2 heavy + 4 light chains)']],
        parent='sarcomere', children=['atp', 'actin'], anim='spin'))


# ---------------------------------------------------------------------- insulin hexamer
def build_insulin():
    clear()
    m = Model('insulin')
    A = read_atoms('4INS')
    ops = assembly_ops('4INS', ['1', '2', '3'])
    axis = np.array([0, 0, 1.0])  # the crystallographic 3-fold (operators rotate about z)
    mono = []
    zn = []
    for k, (M, t) in enumerate(ops):
        for pair in (('A', 'B'), ('C', 'D')):
            chs = []
            for ch in pair:
                at = [dict(a, xyz=tuple(M @ np.array(a['xyz']) + t)) for a in sel(A, ch)]
                chs.append(at)
            mono.append(chs)
        if k == 0:
            zn = [dict(a) for a in A if a['comp'] == 'ZN']
    allp = np.concatenate([arr(c[0] + c[1]) for c in mono])
    c0 = allp.mean(0)
    zc = arr(zn).mean(0)
    c0 = np.array([zc[0], zc[1], c0[2]])
    # 3-fold axis toward the viewer: the hexamer reads as a ring around the zinc ions
    perp = np.cross(axis, [1, 0, 0])
    fr = Frame(c0, make_R(perp, face=axis))
    hues = [('#2f7fd8', '#8fc1f5'), ('#e0475a', '#f4a3ad'), ('#2ea86b', '#8fdcae'),
            ('#e88a1e', '#f7c98a'), ('#8a56c9', '#c8a8ef'), ('#1fa3b0', '#8ed9df')]
    objs = []
    texts = []
    out = {}
    tot = len(allp)
    for i, (ca, cb) in enumerate(mono):
        name = 'insulin_%d' % (i + 1)
        ga = Group(name + '_A', 'A chain', hues[i][0], ca)
        gb = Group(name + '_B', 'B chain', hues[i][1], cb)
        o = build_groups([ga, gb], fr, budget=int(78000 * (len(ca) + len(cb)) / tot), voxel_fine=0.5)
        ob = join_objects(name, [o[ga.name][0], o[gb.name][0]])
        out[name + '_A'] = o[ga.name]
        out[name + '_B'] = o[gb.name]
        m.part(name, 'Insulin molecule %d (dark = A chain, light = B chain)' % (i + 1))
    zg = Group('zinc_ions', 'Zinc ions on the central axis', '#8fa3b8',
               [dict(a, el='ZN') for a in zn], mode='spacefill')
    oz = build_groups([zg], fr, budget=1000)
    out.update(oz)
    m.part('zinc_ions', 'Zinc ions (2) on the 3-fold axis')
    allx = fr(allp)
    m.label('One insulin molecule', surf_point(np.concatenate([out['insulin_1_A'][1], out['insulin_1_B'][1]]), allx))
    m.label('A chain (21 amino acids)', surf_point(out['insulin_2_A'][1], allx, direction=out['insulin_2_A'][1].mean(0) * np.array([1, 0, 1]) + np.array([0, -15, 0])))
    m.label('B chain (30 amino acids)', surf_point(out['insulin_3_B'][1], allx, direction=out['insulin_3_B'][1].mean(0) * np.array([1, 0, 1]) + np.array([0, -15, 0])))
    m.label('Zinc ion holds the hexamer together', oz['zinc_ions'][1][0] + np.array([0, -3, 0]))
    finish_macro(m, out, '4INS', 'Insulin (storage hexamer)', '~{nm} nm across, 6 insulin molecules + 2 Zn²⁺, ~{atoms} heavy atoms', dict(
        summary=('Insulin is the hormone that helps muscle and fat cells take up glucose after a meal and tells the liver to store it. It is made by beta cells '
                 'in the pancreatic islets: each molecule is a small A chain and B chain joined by disulfide '
                 'bridges. Inside the beta cells six insulin molecules pack around two zinc ions into this '
                 'stable hexamer for storage; after release into the blood they separate into single active '
                 'molecules that bind insulin receptors on muscle, fat and liver cells.'),
        facts=[['51', 'amino acids per insulin molecule (A 21 + B 30)'],
               ['3', 'disulfide bridges in each molecule (2 linking A and B)'],
               ['~5,800 Da', 'mass of one insulin molecule'],
               ['1921–22', 'insulin discovered and first used to treat diabetes (Banting, Best, Collip and Macleod)']],
        parent='pancreas', children=['glucose'], anim='spin'))


# ---------------------------------------------------------------------- aquaporin
def build_aquaporin():
    clear()
    m = Model('aquaporin')
    A = read_atoms('1J4N')
    prot = [a for a in A if a['poly']]
    ops = assembly_ops('1J4N', ['1', '2', '3', '4'])
    subs = [[dict(a, xyz=tuple(M @ np.array(a['xyz']) + t)) for a in prot] for M, t in ops]
    cents = [arr(s).mean(0) for s in subs]
    allp = np.concatenate([arr(s) for s in subs])
    nrm = plane_normal(cents)
    # termini (cytoplasmic) point down
    term = [a for a in subs[0] if a['name'] == 'CA']
    tmid = (np.array(term[0]['xyz']) + np.array(term[-1]['xyz'])) / 2
    if np.dot(tmid - allp.mean(0), nrm) > 0:
        nrm = -nrm
    fr = Frame(allp.mean(0), make_R(nrm, side=cents[0] - cents[1]))
    cols = ['#3fa7d6', '#7cc6e8', '#2c86b8', '#9ad8ef']
    G = [Group('aqp1_%d' % (i + 1), 'Aquaporin subunit %d (each has its own water pore)' % (i + 1), cols[i], s)
         for i, s in enumerate(subs)]
    out = build_groups(G, fr, budget=90000, voxel_fine=0.75)
    for g in G:
        m.part(g.name, g.text)
    allx = np.concatenate([x for _, x in out.values()])
    zc = hydrophobic_center([a for s_ in subs for a in s_], fr)
    membrane(allx, zc)
    m.part('membrane', 'Cell membrane (lipid bilayer)')
    npa = [a for a in subs[0] if a['seq'] in (76, 77, 78, 192, 193, 194)]
    pn = fr(arr(npa)).mean(0)
    m.label('Water pore (NPA filter)', pn)
    m.label('Subunit (4 per channel)', surf_point(out['aqp1_2'][1], allx))
    m.label('Cell membrane', np.array([allx[:, 0].max() + 8, 0, 0]))
    m.label('Outside the cell', np.array([0, 0, allx[:, 2].max() + 2]))
    m.label('Cytoplasm', np.array([0, 0, allx[:, 2].min() - 2]))
    finish_macro(m, out, '1J4N', 'Aquaporin-1 (water channel)', '~{nm} nm across, 4 subunits, ~{atoms} heavy atoms', dict(
        summary=('Aquaporins are water channels in cell membranes. Each of the four subunits has its own narrow '
                 'pore that lets water molecules pass in single file while blocking ions and even H⁺. Aquaporin-1 '
                 'is very abundant in the kidney tubules and in red blood cells; it lets the kidney pull '
                 'water back from the filtrate into the blood so that only a little ends up as urine.'),
        facts=[['~3 billion', 'water molecules per second through one pore'],
               ['4', 'subunits, each a separate water pore'],
               ['~180 L', 'of fluid filtered by the kidneys daily – about 99% is reabsorbed'],
               ['2003', 'Nobel Prize in Chemistry to Peter Agre for discovering aquaporins']],
        parent='kidney_cell', children=['water'], anim='spin'), protein_xyz=allx)


# ---------------------------------------------------------------------- potassium channel
def build_k_channel():
    clear()
    m = Model('k_channel')
    A = read_atoms('1BL8')
    prot = [a for a in A if a['poly']]
    chains = ['A', 'B', 'C', 'D']
    cents = [arr(sel(A, ch)).mean(0) for ch in chains]
    nrm = plane_normal(cents)
    filt = arr([a for a in prot if 75 <= a['seq'] <= 79])
    if np.dot(filt.mean(0) - arr(prot).mean(0), nrm) < 0:
        nrm = -nrm
    c = np.array(cents).mean(0)
    fr = Frame(c, make_R(nrm, side=cents[0] - cents[1]))
    cols = ['#5c7fd6', '#8aa6ea', '#3f63bd', '#a9bff2']
    G = [Group('subunit_%d' % (i + 1), 'Subunit %d' % (i + 1), cols[i], sel(A, ch)) for i, ch in enumerate(chains)]
    G.append(Group('k_ions', 'Potassium ions (K⁺) in the pore', '#9b4dff', [a for a in A if a['comp'] == 'K'],
                   mode='spacefill'))
    out = build_groups(G, fr, budget=80000, voxel_fine=0.7)
    for g in G:
        m.part(g.name, g.text)
    allx = np.concatenate([out[g.name][1] for g in G[:4]])
    fz = fr(filt).mean(0)
    # membrane: hydrophobic belt centred a little below the filter
    zc = hydrophobic_center(prot, fr)
    membrane(allx, zc)
    m.part('membrane', 'Cell membrane (lipid bilayer)')
    m.label('Selectivity filter (TVGYG)', fz)
    m.label('K⁺ ions in single file', out['k_ions'][1].mean(0) + np.array([0, 0, -3]))
    m.label('Subunit (4 identical)', surf_point(out['subunit_2'][1], allx))
    m.label('Cell membrane', np.array([allx[:, 0].max() + 8, 0, zc]))
    m.label('Outside the cell', np.array([0, 0, allx[:, 2].max() + 2]))
    finish_macro(m, out, '1BL8', 'Potassium (K⁺) channel', '~{nm} nm tall, 4 subunits, ~{atoms} heavy atoms', dict(
        summary=('Potassium channels let K⁺ ions flow out of cells – this is what resets a nerve cell after each '
                 'electrical signal (action potential). Four identical subunits form a pore through the membrane. '
                 'At its narrowest point, the selectivity filter (amino acids T-V-G-Y-G), backbone oxygen atoms '
                 'exactly fit a K⁺ ion that has lost its water shell, so K⁺ passes very fast while the smaller '
                 'Na⁺ is kept out. This structure, KcsA from a bacterium, is the classic model for the channels in '
                 'our neurons.'),
        facts=[['~100 million', 'K⁺ ions per second through one open channel'],
               ['>1,000×', 'more permeable to K⁺ than to Na⁺ (some estimates ~10,000×)'],
               ['4', 'identical subunits around one central pore'],
               ['2003', 'Nobel Prize in Chemistry to Roderick MacKinnon for this structure']],
        parent='neuron', children=[], anim='spin'), protein_xyz=allx)


# ---------------------------------------------------------------------- rhodopsin
def build_rhodopsin():
    """Bovine rhodopsin (1U19, chain A) in the disc membrane, cytoplasmic side up. The retinal is split at the
    C11=C12 bond that light isomerises: ring end (C1-C11 and the methyls C16-C19) and tail (C12-C15, C20),
    which is bonded to Lys296, so the process can swing the ring from 11-cis to all-trans."""
    clear()
    m = Model('rhodopsin')
    A = read_atoms('1U19')
    prot = sel(A, 'A', poly=True)
    ret = [a for a in A if a['chain'] == 'A' and a['comp'] == 'RET']
    P = arr(prot)
    c, vt = pca_axes(P)
    nrm = vt[0]
    nterm = arr([a for a in prot if a['seq'] <= 30]).mean(0); cterm = arr([a for a in prot if a['seq'] >= 310]).mean(0)
    if np.dot(cterm - nterm, nrm) < 0:
        nrm = -nrm   # the C-terminus and the transducin-binding loops face the cytoplasm: up
    rc = arr(ret).mean(0)
    fr = Frame(c, make_R(nrm, face=rc - c))
    ring_names = {'C%d' % i for i in list(range(1, 12)) + [16, 17, 18, 19]}
    G = [Group('opsin', 'Opsin protein (7 helices through the membrane)', '#9d86d8', prot),
         Group('retinal_ring', 'Retinal: ring end', '#ffcf3a', [a for a in ret if a['name'] in ring_names], mode='spacefill', rough=0.35),
         Group('retinal_tail', 'Retinal: tail, bonded to lysine 296', '#ffa93a', [a for a in ret if a['name'] not in ring_names], mode='spacefill', rough=0.35)]
    out = build_groups(G, fr, budget=70000, voxel_fine=0.6)
    for g in G:
        m.part(g.name, g.text)
    px = out['opsin'][1]
    zc = hydrophobic_center(prot, fr)
    membrane(px, zc)
    m.part('membrane', 'Disc membrane (lipid bilayer)')
    rx = np.concatenate([out['retinal_ring'][1], out['retinal_tail'][1]])
    m.label('Retinal (11-cis): the light switch', rx.mean(0) + np.array([11, -4, -5]))
    m.label('Opsin: 7 helices through the membrane', surf_point(px, px, direction=[1, 0, 0.2]))
    m.label('Cytoplasm side: transducin binds here', np.array([0, 0, px[:, 2].max() + 2]))
    m.label('Inside the disc', np.array([0, 0, px[:, 2].min() - 2]))
    m.label('Disc membrane', np.array([px[:, 0].max() + 8, 0, zc]))
    finish_macro(m, out, '1U19', 'Rhodopsin', '~{nm} nm tall, 1 chain + retinal, ~{atoms} heavy atoms', dict(
        summary=('Rhodopsin is the light detector of the rods. Each rod packs about 100 million of them into the stacked discs '
                 'of its outer segment. The protein part, opsin, threads seven helices through the disc membrane and holds a small '
                 'molecule made from vitamin A, 11-cis retinal, bent at one double bond. A single photon straightens it to all-trans '
                 'in about 200 femtoseconds; the opsin changes shape around it and switches on hundreds of transducin proteins, '
                 'starting the signal that ends with the rod releasing less glutamate.'),
        facts=[['~200 fs', 'for light to flip 11-cis retinal to all-trans, one of the fastest reactions in biology'],
               ['~2 in 3', 'absorbed photons that trigger the switch'],
               ['348', 'amino acids in opsin'],
               ['~100 million', 'rhodopsin molecules in one rod']],
        parent='retina', children=[], anim='spin'), protein_xyz=px)


# ---------------------------------------------------------------------- Na+/K+ pump
def build_na_k_pump():
    clear()
    m = Model('na_k_pump')
    A = read_atoms('3WGU')
    alpha, beta, gam = sel(A, 'A'), sel(A, 'B'), sel(A, 'G')
    prot = alpha + beta + gam
    xyz = arr(prot)
    c, vt = pca_axes(xyz)
    up = vt[0]
    if np.dot(arr(beta).mean(0) - arr(alpha).mean(0), up) < 0:
        up = -up
    na = [a for a in A if a['chain'] == 'A' and a['comp'] == 'NA']
    fr = Frame(c, make_R(up, side=vt[1]))
    G = [Group('alpha', 'α subunit – the pump itself', '#4c8bd8', alpha, mode='blob', extra=0.9),
         Group('beta', 'β subunit (needed to reach the membrane, sugar-coated outside)', '#f0a94a', beta, mode='blob', extra=0.9),
         Group('gamma_fxyd', 'γ subunit (FXYD regulator)', '#d9536b', gam, mode='blob', extra=0.9),
         Group('na_ions', 'Sodium ions (Na⁺) bound inside', '#b98cff', [dict(a, el='NA') for a in na], mode='spacefill'),
         Group('adp', 'ADP + AlF₄⁻ (mimics ATP being split)', '#ffd23a',
               [a for a in A if a['chain'] == 'A' and a['comp'] in ('ADP', 'ALF', 'MG')], mode='spacefill', rough=0.4)]
    out = build_groups(G, fr, budget=90000, voxel_blob=1.1)
    for g in G:
        m.part(g.name, g.text)
    allx = np.concatenate([out[g.name][1] for g in G[:3]])
    zc = hydrophobic_center(prot, fr)
    membrane(allx, zc)
    m.part('membrane', 'Cell membrane (lipid bilayer)')
    m.label('Na⁺ binding sites (3 Na⁺)', out['na_ions'][1].mean(0))
    m.label('ATP site – phosphate is transferred here', out['adp'][1].mean(0))
    m.label('α subunit (pump)', surf_point(out['alpha'][1], allx, direction=[1, -0.5, -0.6]))
    m.label('β subunit', surf_point(out['beta'][1], allx, direction=[0, -0.4, 1]))
    m.label('Outside the cell', np.array([allx[:, 0].min() + 5, 0, zc + 26]))
    m.label('Cytoplasm', np.array([allx[:, 0].min() + 5, 0, zc - 26]))
    finish_macro(m, out, '3WGU', 'Sodium–potassium pump (Na⁺/K⁺-ATPase)', '~{nm} nm tall, 3 subunits, ~{atoms} heavy atoms', dict(
        summary=('The sodium–potassium pump sits in the membrane of almost every cell. Each cycle it splits one '
                 'ATP and uses the energy to push 3 Na⁺ ions out of the cell and bring 2 K⁺ ions in. This keeps '
                 'Na⁺ high outside and K⁺ high inside, creating the voltage that neurons and muscle use for '
                 'signals and the sodium gradient the kidney and gut use to absorb nutrients. This structure '
                 'catches the pump with 3 Na⁺ locked inside, just as ATP is being split.'),
        facts=[['3 Na⁺ out, 2 K⁺ in', 'for every ATP used'],
               ['~1/4–1/3', 'of a typical cell’s resting ATP spent on this pump (more in neurons)'],
               ['~100', 'pump cycles per second, at most'],
               ['1997', 'Nobel Prize in Chemistry to Jens Skou for discovering it']],
        parent='neuron', children=['atp'], anim='spin'), protein_xyz=allx)


# ---------------------------------------------------------------------- ATP synthase
def build_atp_synthase():
    clear()
    m = Model('atp_synthase')
    A = read_atoms('5ARA')
    poly = [a for a in A if a['poly']]
    cring = 'JKLMNOPQ'
    cents = [arr(sel(A, ch)).mean(0) for ch in cring]
    axis = plane_normal(cents)
    f1 = arr(sel(A, list('ABCDEF')))
    cc = np.array(cents).mean(0)
    if np.dot(f1.mean(0) - cc, axis) < 0:
        axis = -axis
    stator = arr(sel(A, ['T', 'S', 'U', 'V']))
    side = stator.mean(0) - cc
    fr = Frame(cc, make_R(axis, face=np.cross(axis, side)))  # peripheral stalk seen from the side
    E = 2.2
    spec = [('alpha_1', 'α subunit 1', '#e05a5a', 'A'), ('alpha_2', 'α subunit 2', '#e05a5a', 'B'),
            ('alpha_3', 'α subunit 3', '#e05a5a', 'C'), ('beta_1', 'β subunit 1 (makes ATP)', '#f4b942', 'D'),
            ('beta_2', 'β subunit 2 (makes ATP)', '#f4b942', 'E'), ('beta_3', 'β subunit 3 (makes ATP)', '#f4b942', 'F'),
            ('gamma', 'γ subunit – central rotating shaft', '#3b7dd8', 'G'), ('delta', 'δ subunit (rotor foot)', '#5fa8e8', 'H'),
            ('epsilon', 'ε subunit (rotor foot)', '#8cc4f0', 'I'),
            ('oscp', 'OSCP – stator cap', '#2fae8f', 'S'), ('stator_b', 'Peripheral stalk subunit b', '#45c4a3', 'T'),
            ('stator_d', 'Peripheral stalk subunit d', '#7ad6bd', 'U'), ('stator_f6', 'Peripheral stalk F6', '#a3e4d2', 'V'),
            ('subunit_a', 'Subunit a – proton path into the membrane', '#7b5cc9', 'W')]
    G = [Group(n, t, col, sel(A, ch), mode='blob', extra=E, smooth=2) for n, t, col, ch in spec]
    G.insert(9, Group('c_ring', 'c-ring rotor (8 c subunits)', '#9a6fd6', sel(A, list(cring)), mode='blob', extra=E, smooth=2))
    # alternate the alpha/beta shades slightly
    out = build_groups(G, fr, budget=110000, voxel_blob=2.0)
    for nm, h in (('alpha_2', '#d94b4b'), ('beta_2', '#eaa833')):
        bpy.data.materials[nm].node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (*hexlin(h), 1)
    for g in G:
        m.part(g.name, g.text)
    allx = np.concatenate([x for _, x in out.values()])
    cx = out['c_ring'][1]
    zc = cx[:, 2].mean()
    membrane(allx, zc, pad=10)
    m.part('membrane', 'Inner mitochondrial membrane')
    m.label('F₁ head – ATP is made here (3 β subunits)', surf_point(out['beta_1'][1], allx, direction=[0, -1, 0.6]))
    m.label('Central shaft (γ) spins inside the head', out['gamma'][1].mean(0))
    m.label('c-ring rotor in the membrane', surf_point(cx, allx, direction=[-1, -0.6, 0]))
    m.label('Peripheral stalk holds the head still', surf_point(out['stator_b'][1], allx, direction=out['stator_b'][1].mean(0) * np.array([1, 1, 0])))
    m.label('H⁺ enter here (subunit a)', surf_point(out['subunit_a'][1], allx, direction=out['subunit_a'][1].mean(0) * np.array([1, 1, 0]) + np.array([0, -10, 0])))
    finish_macro(m, out, '5ARA', 'ATP synthase', '~{nm} nm tall, 22 protein chains (backbone model)', dict(
        summary=('ATP synthase is the rotary motor in the inner membrane of mitochondria that makes most of your '
                 'ATP. Protons (H⁺), pumped out by the respiratory chain, flow back through the membrane part and '
                 'turn the c-ring like a water wheel. The ring spins the central shaft, which squeezes the three '
                 'β subunits in the head one after another so each joins ADP and phosphate into ATP. A side stalk '
                 'stops the head from spinning with the rotor.'),
        facts=[['3', 'ATP made per full turn of the rotor'],
               ['8', 'c subunits in the human/bovine rotor ring → ~8 H⁺ per turn'],
               ['~100+', 'rotations per second at full speed'],
               ['~your body weight', 'of ATP made and recycled every day']],
        parent='cell', children=['atp'], anim='spin'), protein_xyz=allx)


# ---------------------------------------------------------------------- antibody
def build_antibody():
    clear()
    m = Model('antibody')
    A = read_atoms('1IGT')
    L1, H1, L2, H2 = sel(A, 'A'), sel(A, 'B'), sel(A, 'C'), sel(A, 'D')
    gly = [a for a in A if a['chain'] in ('E', 'F') or (not a['poly'] and a['comp'] in ('NAG', 'BMA', 'MAN', 'GAL', 'FUL', 'FUC'))]
    allp = arr(L1 + H1 + L2 + H2)
    fc = arr([a for a in H1 + H2 if a['seq'] >= 240])
    fab1 = arr(L1 + [a for a in H1 if a['seq'] < 225])
    fab2 = arr(L2 + [a for a in H2 if a['seq'] < 225])
    up = (fab1.mean(0) + fab2.mean(0)) / 2 - fc.mean(0)
    fr = Frame(allp.mean(0), make_R(up, side=fab1.mean(0) - fab2.mean(0)))
    G = [Group('heavy_1', 'Heavy chain 1', '#3f7bd6', H1, extra=0.5), Group('heavy_2', 'Heavy chain 2', '#6b9de6', H2, extra=0.5),
         Group('light_1', 'Light chain 1', '#f2b23e', L1, extra=0.5), Group('light_2', 'Light chain 2', '#f6cd72', L2, extra=0.5),
         Group('glycans', 'Sugar chains (glycans) on the Fc stem', '#6cc66c', gly, extra=0.5)]
    out = build_groups(G, fr, budget=100000, voxel_fine=1.1)
    for g in G:
        m.part(g.name, g.text)
    allx = np.concatenate([x for _, x in out.values()])
    cdr = [a for a in L1 if 24 <= a['seq'] <= 34 or 89 <= a['seq'] <= 97] + [a for a in H1 if 95 <= a['seq'] <= 102 or 31 <= a['seq'] <= 35]
    cdx = fr(arr(cdr))
    m.label('Antigen-binding site (tip of each arm)', surf_point(cdx, allx, direction=cdx.mean(0)))
    m.label('Heavy chain', surf_point(out['heavy_2'][1], allx, direction=[-1, -0.6, 0.3]))
    m.label('Light chain', surf_point(out['light_2'][1], allx, direction=out['light_2'][1].mean(0)))
    m.label('Fc stem (signals to immune cells)', surf_point(fr(fc), allx, direction=[0, -0.5, -1]))
    m.label('Flexible hinge', fr(arr([a for a in H1 + H2 if 225 <= a['seq'] <= 240])).mean(0) + np.array([0, -6, 0]))
    finish_macro(m, out, '1IGT', 'Antibody (IgG)', '~{nm} nm across, 2 heavy + 2 light chains, ~{atoms} heavy atoms', dict(
        summary=('Antibodies are Y-shaped proteins made by plasma cells, which develop from B lymphocytes. '
                 'Two heavy chains and two light chains fold into two identical arms and a stem. The tips of '
                 'the arms vary from antibody to antibody and fit a specific target (antigen), such as a '
                 'part of a virus or bacterium; the stem (Fc) signals white blood cells and complement to '
                 'destroy whatever the arms have grabbed.'),
        facts=[['2', 'identical antigen-binding sites per IgG'],
               ['~150,000 Da', 'molecular mass (about 150 kDa)'],
               ['4', 'protein chains: 2 heavy + 2 light, linked by disulfide bonds'],
               ['~75%', 'of the antibodies in blood are IgG']],
        parent='lymphocyte', children=[], anim='spin'), protein_xyz=allx)


# ====================================================================== main

# ---------------------------------------------------------------------- more small molecules (molecules-of-life pages)
def _adj(n, bonds):
    adj = [[] for _ in range(n)]
    for a, b, *_ in bonds:
        adj[a].append(b)
        adj[b].append(a)
    return adj


def _h_follow(atoms, adj, part):
    """Each hydrogen joins the group of the atom it is bonded to."""
    for i, (el, _) in enumerate(atoms):
        if el == 'H':
            j = next((k for k in adj[i] if atoms[k][0] != 'H'), None)
            part[i] = part[j] if j is not None and part[j] is not None else 0
    return part


def _flood(start, adj, allowed, stop=()):
    seen, todo = {start}, [start]
    while todo:
        i = todo.pop()
        for j in adj[i]:
            if j not in seen and j in allowed and j not in stop:
                seen.add(j)
                todo.append(j)
    return seen


def _heavy(atoms):
    return {i for i, (el, _) in enumerate(atoms) if el != 'H'}


def _order(bonds, a, b):
    return next((o for x, y, o in bonds if {x, y} == {a, b}), 0)


def fructose_groups(atoms, bonds):
    rings, adj = find_rings(len(atoms), bonds)
    ring = set().union(*rings)
    part = [None] * len(atoms)
    for i in _heavy(atoms):
        part[i] = 1 if atoms[i][0] == 'O' and i not in ring else 0
    _h_follow(atoms, adj, part)
    for i, (el, _) in enumerate(atoms):   # the H of an -OH belongs with its oxygen
        if el == 'H' and part[next(iter(adj[i]))] == 1:
            part[i] = 1
    ringO = [i for i in ring if atoms[i][0] == 'O']
    OH = [i for i in range(len(atoms)) if part[i] == 1 and atoms[i][0] == 'O']
    return part, ['carbon_ring', 'hydroxyl_groups'], ['Five-sided sugar ring', 'Hydroxyl (–OH) groups'], [
        ('Five-sided ring (4 carbons + 1 oxygen)', sorted(ring), 0.0), ('Ring oxygen', ringO, 0.6),
        ('Same atoms as glucose, C₆H₁₂O₆, in a different shape', OH[:1], 0.7)]


def disaccharide_groups(kind):
    """Sucrose: glucose (6-ring) + fructose (5-ring). Lactose: galactose + glucose, both 6-rings; galactose is the
    ring whose carbon at the bridge is next to its ring oxygen (its C1), glucose joins by its C4."""
    def fn(atoms, bonds):
        rings, adj = find_rings(len(atoms), bonds)
        rings = [r for r in rings if any(atoms[i][0] == 'O' for i in r)]
        heavy = _heavy(atoms)
        allring = set().union(*rings)
        bridge = next(i for i in heavy if atoms[i][0] == 'O' and i not in allring
                      and sum(1 for j in adj[i] if j in allring) == 2)
        units = [_flood(next(j for j in adj[bridge] if j in r), adj, heavy, stop={bridge}) for r in rings]
        if kind == 'sucrose':
            first = 0 if len(rings[0]) == 6 else 1
            names = ['glucose_unit', 'fructose_unit']
            texts = ['Glucose unit', 'Fructose unit']
            labs = ['Glucose (six-sided ring)', 'Fructose (five-sided ring)']
        else:
            def anomeric(r):
                c = next(j for j in adj[bridge] if j in r)
                return any(atoms[k][0] == 'O' and k in r for k in adj[c])
            first = 0 if anomeric(rings[0]) else 1
            names = ['galactose_unit', 'glucose_unit']
            texts = ['Galactose unit', 'Glucose unit']
            labs = ['Galactose', 'Glucose']
        order = [first, 1 - first]
        part = [None] * len(atoms)
        for p, u in enumerate(order):
            for i in units[u]:
                part[i] = p
        part[bridge] = 2
        _h_follow(atoms, adj, part)
        labels = [(labs[0], sorted(rings[order[0]]), 0.0), (labs[1], sorted(rings[order[1]]), 0.0),
                  ('Glycosidic bond: the enzyme ' + ('sucrase' if kind == 'sucrose' else 'lactase') + ' splits it here', [bridge], 0.8)]
        return part, names + ['glycosidic_bond'], texts + ['Oxygen bridge (glycosidic bond)'], labels
    return fn


def cholesterol_groups(atoms, bonds):
    rings, adj = find_rings(len(atoms), bonds)
    ring = set().union(*rings)
    heavy = _heavy(atoms)
    part = [None] * len(atoms)
    oh = next(i for i in heavy if atoms[i][0] == 'O')
    for i in heavy:
        if i in ring:
            part[i] = 0
        elif i == oh:
            part[i] = 1
    # methyls sitting on the rings stay with the rings; the branched chain on the five-sided ring is the tail
    for i in heavy:
        if part[i] is None and sum(1 for j in adj[i] if atoms[j][0] == 'C') == 1 and any(j in ring for j in adj[i]):
            part[i] = 0
    for i in heavy:
        if part[i] is None:
            part[i] = 2
    _h_follow(atoms, adj, part)
    five = next(r for r in rings if len(r) == 5)
    tail = [i for i in heavy if part[i] == 2]
    return part, ['steroid_rings', 'hydroxyl_group', 'side_chain'], [
        'Four joined carbon rings', 'Hydroxyl (–OH) group', 'Carbon side chain'], [
        ('Four joined rings: stiff and flat', sorted(ring), 0.0), ('–OH head: the only part that likes water', [oh], 0.8),
        ('Five-sided ring', sorted(five), 0.6), ('Oily side chain', tail[len(tail) // 2:len(tail) // 2 + 1], 0.8)]


def _esters(atoms, bonds, adj, heavy):
    """Carbonyl carbons of ester groups: C double-bonded to one O and single-bonded to another O."""
    out = []
    for i in heavy:
        if atoms[i][0] != 'C':
            continue
        os_ = [j for j in adj[i] if atoms[j][0] == 'O']
        dbl = [j for j in os_ if _order(bonds, i, j) == 2]
        sgl = [j for j in os_ if _order(bonds, i, j) == 1 and any(atoms[k][0] == 'C' and k != i for k in adj[j])]
        if dbl and sgl:
            out.append((i, dbl[0], sgl[0]))
    return out


def _cis_double(atoms, bonds, idx):
    return [(a, b) for a, b, o in bonds if o == 2 and atoms[a][0] == 'C' and atoms[b][0] == 'C' and a in idx and b in idx]


def triglyceride_groups(atoms, bonds):
    adj = _adj(len(atoms), bonds)
    heavy = _heavy(atoms)
    es = _esters(atoms, bonds, adj, heavy)
    part = [None] * len(atoms)
    chains = []
    for n, (c, o2, o1) in enumerate(es):
        ch = _flood(c, adj, heavy, stop={o1})
        chains.append(ch)
        for i in ch:
            part[i] = n + 1
    for i in heavy:
        if part[i] is None:
            part[i] = 0   # glycerol and the ester oxygens on its side
    _h_follow(atoms, adj, part)
    glyc = [i for i in heavy if part[i] == 0]
    ends = [max(ch, key=lambda i: np.linalg.norm(np.array(atoms[i][1]) - np.array(atoms[es[0][0]][1]))) for ch in chains]
    return part, ['glycerol', 'fatty_acid_1', 'fatty_acid_2', 'fatty_acid_3'], [
        'Glycerol backbone', 'Fatty acid 1', 'Fatty acid 2', 'Fatty acid 3'], [
        ('Glycerol: the small backbone', glyc, 0.9),
        ('Three fatty acid tails (here stearic acid, 18 carbons, saturated)', [ends[1]], 0.8),
        ('Ester bond: lipase cuts the tails off here', [es[0][2]], 0.8)]


def dha_groups(atoms, bonds):
    adj = _adj(len(atoms), bonds)
    heavy = _heavy(atoms)
    cooh_c = next(i for i in heavy if atoms[i][0] == 'C' and sum(1 for j in adj[i] if atoms[j][0] == 'O') == 2)
    part = [None] * len(atoms)
    for i in heavy:
        part[i] = 1 if i == cooh_c or atoms[i][0] == 'O' else 0
    _h_follow(atoms, adj, part)
    # walk the carbon chain from the acid end to the omega (methyl) end
    carbons = [i for i in heavy if atoms[i][0] == 'C']
    path, prev, cur = [cooh_c], None, cooh_c
    while True:
        nxt = [j for j in adj[cur] if atoms[j][0] == 'C' and j != prev]
        if not nxt:
            break
        prev, cur = cur, nxt[0]
        path.append(cur)
    omega = path[-1]
    w3 = path[-3]
    dbl = _cis_double(atoms, bonds, set(carbons))
    return part, ['carbon_chain', 'carboxyl_group'], ['Carbon chain with six double bonds', 'Acid (–COOH) end'], [
        ('Acid (–COOH) end', [cooh_c], 0.8), ('Omega end (the last carbon)', [omega], 0.8),
        ('First double bond 3 carbons from the omega end: omega-3', [w3, path[-4]], 0.8),
        ('Six cis double bonds bend the chain', list(dbl[2]) if len(dbl) > 2 else [path[len(path) // 2]], 0.9)]


def alanine_groups(atoms, bonds):
    adj = _adj(len(atoms), bonds)
    heavy = _heavy(atoms)
    n = next(i for i in heavy if atoms[i][0] == 'N')
    ca = next(j for j in adj[n] if atoms[j][0] == 'C')
    c = next(j for j in adj[ca] if atoms[j][0] == 'C' and any(atoms[k][0] == 'O' for k in adj[j]))
    cb = next(j for j in adj[ca] if atoms[j][0] == 'C' and j != c)
    part = [None] * len(atoms)
    part[n], part[ca], part[cb] = 0, 1, 3
    part[c] = 2
    for o in adj[c]:
        if atoms[o][0] == 'O':
            part[o] = 2
    _h_follow(atoms, adj, part)
    return part, ['amino_group', 'alpha_carbon', 'carboxyl_group', 'side_chain'], [
        'Amino group (–NH₂)', 'Central (alpha) carbon', 'Acid group (–COOH)', 'Side chain (–CH₃)'], [
        ('Amino group (–NH₂)', [n], 0.8), ('Central (alpha) carbon', [ca], 0.0),
        ('Acid group (–COOH)', [c], 0.8), ('Side chain: one methyl in alanine; it differs in each amino acid', [cb], 0.8)]


def phospholipid_groups(atoms, bonds):
    adj = _adj(len(atoms), bonds)
    heavy = _heavy(atoms)
    p = next(i for i in heavy if atoms[i][0] == 'P')
    n = next(i for i in heavy if atoms[i][0] == 'N')
    phos = {p} | {j for j in adj[p] if atoms[j][0] == 'O'}
    es = _esters(atoms, bonds, adj, heavy)
    part = [None] * len(atoms)
    for i in phos:
        part[i] = 1
    for i in _flood(n, adj, heavy, stop=phos):
        part[i] = 0
    for k, (c, o2, o1) in enumerate(es):
        for i in _flood(c, adj, heavy, stop={o1}):
            part[i] = 3 + k
    for i in heavy:
        if part[i] is None:
            part[i] = 2
    _h_follow(atoms, adj, part)
    tails = [i for i in heavy if part[i] >= 3]
    dbl = _cis_double(atoms, bonds, set(tails))
    return part, ['choline', 'phosphate', 'glycerol', 'tail_1', 'tail_2'], [
        'Choline (positive charge)', 'Phosphate (negative charge)', 'Glycerol', 'Fatty acid tail 1', 'Fatty acid tail 2'], [
        ('Head: choline and phosphate, which like water', [n, p], 1.0),
        ('Two oily tails, which avoid water', tails[len(tails) // 2:len(tails) // 2 + 1], 1.0),
        ('A cis double bond puts a kink in the tail', list(dbl[0]) if dbl else tails[:1], 0.9),
        ('Glycerol joins head to tails', [i for i in heavy if part[i] == 2], 0.9)]


def vitamin_c_groups(atoms, bonds):
    rings, adj = find_rings(len(atoms), bonds)
    ring = set().union(*rings)
    heavy = _heavy(atoms)
    part = [None] * len(atoms)
    for i in heavy:
        part[i] = 0 if i in ring or any(j in ring for j in adj[i]) and atoms[i][0] == 'O' else 1
    _h_follow(atoms, adj, part)
    cc = [(a, b) for a, b, o in bonds if o == 2 and atoms[a][0] == 'C' and atoms[b][0] == 'C']
    side = [i for i in heavy if part[i] == 1]
    return part, ['ring', 'side_chain'], ['Five-sided ring', 'Side chain'], [
        ('Five-sided ring', sorted(ring), 0.0),
        ('Two –OH on a double bond: it gives up electrons, so it is an antioxidant', list(cc[0]) if cc else sorted(ring)[:1], 0.9),
        ('Side chain', side[:1], 0.8)]


# ---------------------------------------------------------------------- transfer RNA
def build_trna():
    clear()
    m = Model('trna')
    A = read_atoms('1EHZ')
    poly = sel(A, 'A', poly=True)
    c, vt = pca_axes(arr(poly))
    fr = Frame(c, make_R(vt[1], side=vt[0]))
    arms = [('acceptor_stem', 'Acceptor stem with the CCA end', '#e8913a', [(1, 7), (66, 76)]),
            ('d_arm', 'D arm', '#4fa3d9', [(8, 25)]),
            ('anticodon_arm', 'Anticodon arm', '#9b6fc4', [(26, 33), (37, 43)]),
            ('anticodon', 'Anticodon (3 bases)', '#e8463f', [(34, 36)]),
            ('variable_loop', 'Variable loop', '#8a9aa8', [(44, 48)]),
            ('t_arm', 'T arm', '#45b24f', [(49, 65)])]
    G = [Group(nm, txt, col, sel(poly, seq=rng)) for nm, txt, col, rng in arms]
    out = build_groups(G, fr, budget=70000, voxel_fine=0.5)
    for g in G:
        m.part(g.name, g.text)
    allx = np.concatenate([x for _, x in out.values()])
    a76 = fr(arr(sel(poly, seq=[(76, 76)])))
    m.label('CCA end: the amino acid is attached here', a76.mean(0) + unit(a76.mean(0) - allx.mean(0)) * 6)
    ac = out['anticodon'][1]
    m.label('Anticodon: pairs with a codon on messenger RNA', ac.mean(0) + unit(ac.mean(0) - allx.mean(0)) * 7)
    m.label('D arm', surf_point(out['d_arm'][1], allx))
    m.label('T arm', surf_point(out['t_arm'][1], allx))
    finish_macro(m, out, '1EHZ', 'Transfer RNA (tRNA)', '~{nm} nm across, 76 nucleotides, ~{atoms} heavy atoms', dict(
        summary=('Transfer RNA carries amino acids to the ribosome. Its single strand of 76 nucleotides folds back on '
                 'itself into four short double-stranded arms that pack into an L shape. At one end of the L, the '
                 'amino acid is attached to the CCA tail; at the other, three bases called the anticodon pair with a '
                 'codon on messenger RNA, so the right amino acid is added to the growing protein. This is the tRNA '
                 'for phenylalanine from yeast, the first tRNA whose shape was solved.'),
        facts=[['76', 'nucleotides in this tRNA'],
               ['~7 nm', 'from the amino-acid end to the anticodon'],
               ['GAA', 'anticodon of this tRNA (reads the codon UUC, phenylalanine)'],
               ['4', 'arms folded into an L']],
        parent='cell', children=[], anim='spin'))


# ---------------------------------------------------------------------- keratin
def build_keratin():
    clear()
    m = Model('keratin')
    A = read_atoms('3TNU')
    poly = sel(A, poly=True)
    c, vt = pca_axes(arr(poly))
    fr = Frame(c, make_R(vt[1], side=vt[0]))   # the long coiled coil lies across the screen
    G = [Group('keratin_14', 'Keratin 14 (type I chain)', '#e0a43a', sel(A, 'A')),
         Group('keratin_5', 'Keratin 5 (type II chain)', '#5b8fd6', sel(A, 'B'))]
    out = build_groups(G, fr, budget=60000, voxel_fine=0.55)
    for g in G:
        m.part(g.name, g.text)
    allx = np.concatenate([x for _, x in out.values()])
    m.label('Two helices wind around each other: a coiled coil', surf_point(out['keratin_14'][1], allx, direction=[0.2, -1, 0.4]))
    m.label('Keratin 14', surf_point(out['keratin_14'][1], allx, direction=[-1, -0.6, 0.3]))
    m.label('Keratin 5', surf_point(out['keratin_5'][1], allx, direction=[1, -0.6, 0.3]))
    sg = [a for a in poly if a['comp'] == 'CYS' and a['name'] == 'SG']
    if sg:
        p = fr(arr(sg[:1]))[0]
        m.label('Cysteine: sulphur bridges between chains harden hair and nails', p + unit(p - allx.mean(0)) * 6)
    finish_macro(m, out, '3TNU', 'Keratin (coiled coil)', '~{nm} nm segment, 2 chains, ~{atoms} heavy atoms', dict(
        summary=('Keratin is the tough protein of the outer skin, hair and nails. Two different keratin chains, a type I '
                 'and a type II, each coil into a long alpha helix and then wind around each other into a rope called a '
                 'coiled coil. Thousands of these ropes bundle into filaments that fill skin cells and make them strong. '
                 'This model is part of the rod of keratin 14 and keratin 5 from skin.'),
        facts=[['2', 'chains, one type I and one type II'],
               ['~10 nm', 'width of the filaments that keratin ropes build'],
               ['~54', 'human keratin genes'],
               ['K5 + K14', 'the pair made in the deepest layer of the skin']],
        parent='skin', children=[], anim='spin'))


# ---------------------------------------------------------------------- ribosome
def build_ribosome():
    clear()
    m = Model('ribosome')
    A = read_atoms('6QZP')
    poly = sel(A, poly=True)
    rrna_l = {'L5', 'L7', 'L8'}
    big_r = [a for a in poly if a['chain'] in rrna_l]
    big_p = [a for a in poly if a['chain'][0] == 'L' and a['chain'] not in rrna_l]
    small_r = [a for a in poly if a['chain'] == 'S2']
    trna = [a for a in poly if a['chain'] == 'S6']
    small_p = [a for a in poly if a['chain'][0] == 'S' and a['chain'] not in ('S2', 'S6')]
    L, S = arr(big_r + big_p).mean(0), arr(small_r + small_p).mean(0)
    c, vt = pca_axes(arr(poly))
    d = unit(L - S)
    up = vt[0] - np.dot(vt[0], d) * d
    fr = Frame(c, make_R(up, side=-d))   # small subunit on the right, large on the left, seen across the interface
    E = 1.6
    G = [Group('large_rrna', '28S, 5.8S and 5S ribosomal RNA (large subunit)', '#e9a64a', big_r, mode='blob', extra=E, smooth=2),
         Group('large_proteins', 'Large-subunit proteins (~47)', '#c9663a', big_p, mode='blob', extra=E, smooth=2),
         Group('small_rrna', '18S ribosomal RNA (small subunit)', '#f2d27a', small_r, mode='blob', extra=E, smooth=2),
         Group('small_proteins', 'Small-subunit proteins (~33)', '#5f9fd6', small_p, mode='blob', extra=E, smooth=2),
         Group('trna_e', 'Transfer RNA leaving (E site)', '#9b6fc4', trna, mode='blob', extra=E, smooth=2)]
    out = build_groups(G, fr, budget=118000, voxel_blob=2.4)
    for g in G:
        m.part(g.name, g.text)
    allx = np.concatenate([x for _, x in out.values()])
    lx = np.concatenate([out['large_rrna'][1], out['large_proteins'][1]])
    sx = np.concatenate([out['small_rrna'][1], out['small_proteins'][1]])
    dl = unit(lx.mean(0) - sx.mean(0))
    m.label('Large subunit (60S): joins the amino acids', surf_point(lx, allx, direction=dl + np.array([0, -0.4, 0.8])))
    m.label('Small subunit (40S): reads the messenger RNA', surf_point(sx, allx, direction=-dl + np.array([0, -0.4, 0.8])))
    m.label('Exit tunnel: the new protein comes out here', surf_point(lx, allx, direction=dl + np.array([0, -0.3, -0.5])))
    tx = out['trna_e'][1]
    m.label('A transfer RNA leaving', tx.mean(0) + np.array([0, -1, 0]) * (np.abs(allx[:, 1]).max() + 4 - abs(tx.mean(0)[1])))
    finish_macro(m, out, '6QZP', 'Ribosome (human, 80S)', '~{nm} nm across, 4 RNA strands and ~80 proteins, ~{atoms} heavy atoms', dict(
        summary=('The ribosome is the protein factory of every cell. It reads messenger RNA three bases (one codon) at a '
                 'time, while transfer RNAs bring the matching amino acids. The large subunit links each new amino acid '
                 'to the growing chain, and the new protein leaves through a tunnel in it. More than half of the '
                 'ribosome is RNA, and it is this RNA, not a protein, that makes the bonds. This is a human ribosome '
                 'from a cryo-electron microscopy study, with one transfer RNA on its way out.'),
        facts=[['~80', 'proteins in a human ribosome'],
               ['4', 'ribosomal RNA strands: 28S, 5.8S, 5S and 18S'],
               ['~5', 'amino acids added per second'],
               ['~10 million', 'ribosomes in a growing human cell']],
        parent='cell', children=['trna'], anim='spin'), protein_xyz=allx)


SMALL = {
    'glucose': lambda: small_molecule('glucose', 'GLC_ideal.sdf', 'Glucose', glucose_groups, dict(
        size='~{nm} nm across, C₆H₁₂O₆, {n} atoms', source='RCSB ideal coordinates (GLC, α-D-glucose)',
        summary=('Glucose is the main sugar in your blood and a main fuel for most cells, and almost the only fuel for the brain and red blood cells. It is a ring of five '
                 'carbon atoms and one oxygen atom with –OH groups sticking out, which make it dissolve easily '
                 'in blood plasma. Gut cells absorb it from digested food, insulin helps cells take it in, and '
                 'inside the cell its energy is captured as ATP.'),
        facts=[['C₆H₁₂O₆', 'formula: 6 carbon, 12 hydrogen, 6 oxygen atoms'],
               ['~4–5.5 mmol/L', 'normal fasting blood glucose (~70–100 mg/dL)'],
               ['~30–32', 'ATP made from one glucose with oxygen'],
               ['180 Da', 'molecular mass (180 g/mol)']],
        parent='plasma', children=[], anim='spin')),
    'atp': lambda: small_molecule('atp', 'ATP_ideal.sdf', 'ATP (adenosine triphosphate)', atp_groups, dict(
        size='~{nm} nm long, C₁₀H₁₆N₅O₁₃P₃, {n} atoms', source='RCSB ideal coordinates (ATP)',
        summary=('ATP is the energy currency of every cell. It is made of the base adenine, the sugar ribose and a '
                 'tail of three phosphate groups. Splitting off the last phosphate with water (hydrolysis: ATP → ADP + phosphate) releases energy that '
                 'powers muscle contraction, ion pumps and building new molecules; ATP synthase in the '
                 'mitochondria then adds the phosphate back.'),
        facts=[['3', 'phosphate groups (α, β, γ)'],
               ['~30.5 kJ/mol', 'energy released by ATP → ADP + phosphate (standard conditions)'],
               ['~250 g', 'of ATP in the whole body at any moment'],
               ['~your body weight', 'of ATP recycled every day']],
        parent='cell', children=[], anim='spin')),
    'heme': lambda: small_molecule('heme', 'HEM_ideal.sdf', 'Heme', heme_groups, dict(
        size='~{nm} nm across, C₃₄H₃₂FeN₄O₄, {n} atoms', source='RCSB ideal coordinates (HEM)',
        summary=('Heme is the flat, ring-shaped molecule that gives blood its red colour. Four small rings '
                 '(pyrroles) join into a large porphyrin ring, and their four nitrogen atoms hold one iron atom '
                 'in the centre. In haemoglobin and myoglobin this iron binds an oxygen molecule; heme is also '
                 'the active part of the cytochromes that pass electrons along the chain that powers ATP-making in mitochondria.'),
        facts=[['1', 'iron atom at the centre, binding one O₂'],
               ['4', 'pyrrole rings joined into one porphyrin ring'],
               ['4', 'hemes in each haemoglobin molecule'],
               ['~616 Da', 'molecular mass (616 g/mol)']],
        parent='hemoglobin', children=[], anim='spin')),
    'fructose': lambda: small_molecule('fructose', 'FRU_ideal.sdf', 'Fructose', fructose_groups, dict(
        size='~{nm} nm across, C₆H₁₂O₆, {n} atoms', source='RCSB ideal coordinates (FRU, β-D-fructofuranose)',
        summary=('Fructose is the sugar of fruit and honey. It has exactly the same atoms as glucose, six carbons, twelve '
                 'hydrogens and six oxygens, but they close into a five-sided ring instead of a six-sided one. That '
                 'small change makes it taste sweeter and sends it mainly to the liver, which turns it into glucose, '
                 'glycogen or fat.'),
        facts=[['C₆H₁₂O₆', 'the same formula as glucose'],
               ['5', 'atoms in its ring: 4 carbons and 1 oxygen'],
               ['~1.5×', 'as sweet as table sugar'],
               ['180 Da', 'molecular mass (180 g/mol)']],
        parent='liver', children=[], anim='spin')),
    'sucrose': lambda: small_molecule('sucrose', 'SUC_ideal.sdf', 'Sucrose (table sugar)', disaccharide_groups('sucrose'), dict(
        size='~{nm} nm across, C₁₂H₂₂O₁₁, {n} atoms', source='RCSB ideal coordinates (SUC)',
        summary=('Sucrose is ordinary table sugar, taken from sugar cane and sugar beet. It is two sugars joined '
                 'through one oxygen atom: a glucose ring with six sides and a fructose ring with five. In the small '
                 'intestine the enzyme sucrase breaks that bridge, and the two single sugars are absorbed into the blood.'),
        facts=[['C₁₂H₂₂O₁₁', 'formula: glucose + fructose, minus one water'],
               ['2', 'sugar rings joined by one oxygen bridge'],
               ['~4 g', 'of sugar in one teaspoon'],
               ['342 Da', 'molecular mass (342 g/mol)']],
        parent='small_intestine', children=['glucose', 'fructose'], anim='spin')),
    'lactose': lambda: small_molecule('lactose', 'LAT_ideal.sdf', 'Lactose (milk sugar)', disaccharide_groups('lactose'), dict(
        size='~{nm} nm across, C₁₂H₂₂O₁₁, {n} atoms', source='RCSB ideal coordinates (LAT, β-lactose)',
        summary=('Lactose is the sugar in milk: a galactose ring joined to a glucose ring through an oxygen atom. Babies '
                 'make plenty of the enzyme lactase, which splits that bond in the small intestine. Many adults make '
                 'less, and undigested lactose then feeds gut bacteria, causing gas and bloating.'),
        facts=[['C₁₂H₂₂O₁₁', 'the same formula as sucrose, arranged differently'],
               ['~5%', 'of cow\'s milk is lactose (human milk ~7%)'],
               ['~65%', 'of adults worldwide digest it less well after childhood'],
               ['342 Da', 'molecular mass (342 g/mol)']],
        parent='small_intestine', children=['glucose'], anim='spin')),
    'cholesterol': lambda: small_molecule('cholesterol', 'CLR_ideal.sdf', 'Cholesterol', cholesterol_groups, dict(
        size='~{nm} nm long, C₂₇H₄₆O, {n} atoms', source='RCSB ideal coordinates (CLR)',
        summary=('Cholesterol is a stiff, flat lipid made of four joined carbon rings, with a small –OH head at one end '
                 'and an oily side chain at the other. It sits between the phospholipids of every cell membrane and '
                 'steadies them. The body also turns it into steroid hormones, vitamin D and the bile acids that help '
                 'digest fat.'),
        facts=[['C₂₇H₄₆O', 'formula: 27 carbon atoms, one oxygen'],
               ['4', 'carbon rings joined edge to edge'],
               ['~1 g', 'made by the body each day, mostly in the liver'],
               ['387 Da', 'molecular mass (387 g/mol)']],
        parent='cell', children=[], anim='spin')),
    'triglyceride': lambda: small_molecule('triglyceride', 'TGL_ideal.sdf', 'Fat (triglyceride)', triglyceride_groups, dict(
        size='~{nm} nm long, C₅₇H₁₁₀O₆, {n} atoms', source='RCSB ideal coordinates (TGL, tristearin)',
        summary=('Most fat in food and in the body is triglyceride: a small glycerol backbone holding three long fatty '
                 'acid tails. This one, tristearin, has three straight saturated tails of 18 carbons, so it packs '
                 'tightly and is solid at body temperature. Lipase enzymes cut the tails off during digestion, and fat '
                 'cells store triglyceride as the body\'s largest energy reserve.'),
        facts=[['3', 'fatty acid tails on one glycerol'],
               ['~9 kcal/g', 'energy, more than twice that of sugar or protein'],
               ['18', 'carbons in each stearic acid tail'],
               ['891 Da', 'molecular mass (891 g/mol)']],
        parent='liver', children=[], anim='spin')),
    'dha': lambda: small_molecule('dha', 'HXA_ideal.sdf', 'DHA (an omega-3 fatty acid)', dha_groups, dict(
        size='~{nm} nm long, C₂₂H₃₂O₂, {n} atoms', source='RCSB ideal coordinates (HXA, docosahexaenoic acid)',
        summary=('DHA, docosahexaenoic acid, is an omega-3 fatty acid with a chain of 22 carbons and six double bonds. '
                 'Each double bond is a cis bend, so the chain curls and stays very flexible. It is built into the cell '
                 'membranes of the brain and retina. The body makes only a little, so most comes from oily fish and algae.'),
        facts=[['22', 'carbon atoms in the chain'],
               ['6', 'cis double bonds'],
               ['3', 'carbons from the omega end to the first double bond'],
               ['328 Da', 'molecular mass (328 g/mol)']],
        parent='retina', children=[], anim='spin')),
    'alanine': lambda: small_molecule('alanine', 'ALA_ideal.sdf', 'Alanine (an amino acid)', alanine_groups, dict(
        size='~{nm} nm across, C₃H₇NO₂, {n} atoms', source='RCSB ideal coordinates (ALA, L-alanine)',
        summary=('Alanine shows the shape every amino acid shares: a central carbon holding an amino group, an acid '
                 'group, a hydrogen and a side chain. In alanine the side chain is a single methyl group; in the other '
                 'amino acids it is something else, and that is what makes each one different. Amino acids link acid '
                 'end to amino end to form proteins.'),
        facts=[['20', 'amino acids used to build human proteins'],
               ['C₃H₇NO₂', 'formula of alanine'],
               ['1', 'methyl group as its side chain'],
               ['89 Da', 'molecular mass (89 g/mol)']],
        parent='insulin', children=[], anim='spin')),
    'phospholipid': lambda: small_molecule('phospholipid', 'PCW_ideal.sdf', 'Phospholipid (phosphatidylcholine)', phospholipid_groups, dict(
        size='~{nm} nm long, C₄₄H₈₄NO₈P, {n} atoms', source='RCSB ideal coordinates (PCW, a phosphatidylcholine)',
        summary=('A phospholipid has a head that is attracted to water, made of choline and phosphate, joined through '
                 'glycerol to two oily fatty acid tails. In water these molecules line up tail to tail into a sheet two '
                 'molecules thick, the membrane around every cell. This one has two 18-carbon tails, each kinked by a '
                 'cis double bond, which keeps the membrane fluid.'),
        facts=[['2', 'fatty acid tails, each kinked by one double bond'],
               ['~5 nm', 'thickness of a membrane made of two layers'],
               ['1', 'phosphate with a negative charge, 1 choline with a positive one'],
               ['786 Da', 'molecular mass (786 g/mol)']],
        parent='cell', children=[], anim='spin')),
    'vitamin_c': lambda: small_molecule('vitamin_c', 'ASC_ideal.sdf', 'Vitamin C (ascorbic acid)', vitamin_c_groups, dict(
        size='~{nm} nm across, C₆H₈O₆, {n} atoms', source='RCSB ideal coordinates (ASC, L-ascorbic acid)',
        summary=('Vitamin C is a small ring-shaped molecule related to sugars. Its two –OH groups on a carbon double bond '
                 'give up electrons easily, which lets it protect cells as an antioxidant and keep iron in the form the '
                 'gut can absorb. Enzymes that build collagen need it, which is why a lack of vitamin C causes scurvy. '
                 'Unlike most animals, humans cannot make it.'),
        facts=[['C₆H₈O₆', 'formula: 6 carbon, 8 hydrogen, 6 oxygen atoms'],
               ['5', 'atoms in its ring: 4 carbons and 1 oxygen'],
               ['0', 'made by the human body: it must come from food'],
               ['176 Da', 'molecular mass (176 g/mol)']],
        parent='collagen', children=[], anim='spin')),
}

BUILDERS = [('water', build_water), ('glucose', SMALL['glucose']), ('atp', SMALL['atp']), ('heme', SMALL['heme']),
            ('insulin', build_insulin), ('dna', build_dna), ('myoglobin', build_myoglobin),
            ('hemoglobin', build_hemoglobin), ('actin', build_actin), ('collagen', build_collagen),
            ('k_channel', build_k_channel), ('aquaporin', build_aquaporin), ('nucleosome', build_nucleosome),
            ('antibody', build_antibody), ('myosin', build_myosin), ('na_k_pump', build_na_k_pump),
            ('atp_synthase', build_atp_synthase), ('rhodopsin', build_rhodopsin),
            ('trna', build_trna), ('keratin', build_keratin), ('ribosome', build_ribosome)] + [
            (k, SMALL[k]) for k in ('fructose', 'sucrose', 'lactose', 'cholesterol', 'triglyceride', 'dha', 'alanine', 'phospholipid', 'vitamin_c')]


def main():
    for mid, fn in BUILDERS:
        if ONLY and mid not in ONLY:
            continue
        print('=' * 20, mid)
        fn()
    cat_path = os.path.join(OUT, 'catalog_molecules.json')
    items = CATALOG
    if ONLY and os.path.exists(cat_path):
        old = json.load(open(cat_path))['items']
        new = {i['id']: i for i in CATALOG}
        items = [new.pop(i['id'], i) for i in old] + list(new.values())
    items.sort(key=lambda i: i['scale_m'])
    with open(cat_path, 'w') as f:
        json.dump({'items': items}, f, ensure_ascii=False, indent=1)
    print('CATALOG', cat_path, len(items), 'items')


main()
