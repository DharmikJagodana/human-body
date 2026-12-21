"""
Shared helpers for the cell / tissue builders (build_cells.py, build_tissues.py).

House style (materials, skin-modifier trees, deformed spheres, glTF export),
plus a bmesh "mesh builder" so thousands of small repeated parts (granules, ribosomes, microvilli,
myosin heads ...) end up merged into ONE mesh per material instead of thousands of objects.

Modelling unit: 1 Blender unit = 1 micrometre (unless a builder says otherwise). Every model is
normalised at export time: centred on the origin and uniformly scaled so its largest dimension is 2.0.
"""
import bpy, bmesh, math, random, json, os, sys, base64
from mathutils import Vector, Matrix, Quaternion, Euler, noise
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, '..', 'public', 'models'))
CATALOG = os.path.join(OUT, 'catalog_cells.json')
os.makedirs(OUT, exist_ok=True)

V = Vector


# ---------------------------------------------------------------- scene / materials
ROT = [Matrix.Identity(4)]  # accumulated whole-scene rotation (labels are given in build coordinates)


def rotate_scene(M):
    for o in bpy.context.scene.objects:
        if o.type == 'MESH' and o.parent is None:
            o.matrix_world = M @ o.matrix_world
    ROT[0] = M @ ROT[0]


def clear():
    ROT[0] = Matrix.Identity(4)
    for o in list(bpy.data.objects):
        bpy.data.objects.remove(o, do_unlink=True)
    for coll in (bpy.data.meshes, bpy.data.materials, bpy.data.curves, bpy.data.metaballs):
        for d in list(coll):
            coll.remove(d)


def hexlin(h):
    return tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5))


def mat(name, hexcol, rough=0.5, alpha=1.0, metal=0.0, emit=None, emit_k=0.6, vc=False, sheen=0.0, coat=0.0):
    """Principled material. vc=True: base colour comes from the per-vertex colour attribute 'Col'
    (exported as COLOR_0) - used for striations / mottling. alpha<1 only for membranes and walls."""
    m = bpy.data.materials.get(name)
    if m:
        return m
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*hexlin(hexcol), 1)
    m.diffuse_color = (*hexlin(hexcol), alpha)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if sheen:
        b.inputs['Sheen Weight'].default_value = sheen
    if coat:
        b.inputs['Coat Weight'].default_value = coat
    if vc:
        ca = nt.nodes.new('ShaderNodeVertexColor')
        ca.layer_name = 'Col'
        nt.links.new(ca.outputs['Color'], b.inputs['Base Color'])
    if alpha < 1:
        b.inputs['Alpha'].default_value = alpha
        try:
            m.surface_render_method = 'BLENDED'
        except Exception:
            pass
    if emit:
        b.inputs['Emission Color'].default_value = (*hexlin(emit), 1)
        b.inputs['Emission Strength'].default_value = emit_k
    m.use_backface_culling = False
    return m


def link(ob):
    bpy.context.scene.collection.objects.link(ob)
    return ob


# ---------------------------------------------------------------- geometry helpers
def rot_to(axis_from, axis_to):
    """Rotation matrix (3x3) turning axis_from onto axis_to."""
    a = V(axis_from).normalized()
    b = V(axis_to).normalized()
    return a.rotation_difference(b).to_matrix()


def frame(z):
    """Orthonormal frame (x, y, z) with given z axis."""
    z = V(z).normalized()
    x = z.orthogonal().normalized()
    y = z.cross(x)
    return x, y, z


def rand_unit(rng=random):
    while True:
        p = V((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1)))
        if 0.01 < p.length <= 1:
            return p.normalized()


def fib_sphere(n, jitter=0.0, rng=random):
    """n roughly even points on a unit sphere."""
    out = []
    ga = math.pi * (3 - math.sqrt(5))
    for i in range(n):
        z = 1 - 2 * (i + 0.5) / n
        r = math.sqrt(max(0, 1 - z * z))
        a = i * ga
        p = V((r * math.cos(a), r * math.sin(a), z))
        if jitter:
            p = (p + rand_unit(rng) * jitter * rng.random()).normalized()
        out.append(p)
    return out


def catmull(pts, per=8, closed=False):
    P = [V(p) for p in pts]
    out = []
    n = len(P)
    rng = range(n) if closed else range(n - 1)
    for i in rng:
        p0 = P[(i - 1) % n] if closed else P[max(i - 1, 0)]
        p1 = P[i]
        p2 = P[(i + 1) % n] if closed else P[i + 1]
        p3 = P[(i + 2) % n] if closed else P[min(i + 2, n - 1)]
        for k in range(per):
            t = k / per
            t2, t3 = t * t, t * t * t
            v = 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
            out.append(v)
    if not closed:
        out.append(P[-1])
    return out


def resample(pts, step):
    P = [V(p) for p in pts]
    out = [P[0]]
    acc = 0.0
    for i in range(1, len(P)):
        a, b = P[i - 1], P[i]
        seg = (b - a).length
        while acc + seg >= step and seg > 1e-12:
            t = (step - acc) / seg
            a = a.lerp(b, t)
            out.append(a)
            seg = (b - a).length
            acc = 0.0
        acc += seg
    if (out[-1] - P[-1]).length > step * 0.3:
        out.append(P[-1])
    return out


def path_len(pts):
    return sum((V(pts[i]) - V(pts[i - 1])).length for i in range(1, len(pts)))


class MB:
    """bmesh mesh builder: add many primitives, then emit ONE object (optionally multi-material)."""

    def __init__(self, colors=False):
        self.bm = bmesh.new()
        self.mi = 0  # current material index
        self.last_rows = []
        if colors:  # create the colour layer up-front (adding layers later invalidates BMVert references)
            self.bm.verts.layers.float_color.new('Col')

    def color(self, verts, rgb):
        """Per-vertex colour (sRGB 0-1 tuple or hex) stored in point attribute 'Col'."""
        lay = self.bm.verts.layers.float_color.get('Col') or self.bm.verts.layers.float_color.new('Col')
        if isinstance(rgb, str):
            rgb = tuple(int(rgb[k:k + 2], 16) / 255 for k in (1, 3, 5))
        lin = tuple(c ** 2.2 for c in rgb) + (1.0,)
        for v in verts:
            v[lay] = lin

    # -- internal
    def _faces_of(self, verts):
        fs = set()
        for v in verts:
            fs.update(v.link_faces)
        for f in fs:
            f.material_index = self.mi
        return fs

    # -- primitives
    def sphere(self, c, r, rot=None, seg=16, ring=10, deform=None, rough=0.0, freq=2.0, seed=0):
        """Deformed UV sphere; r scalar or (rx, ry, rz). rot: 3x3 Matrix / Euler / Quaternion."""
        res = bmesh.ops.create_uvsphere(self.bm, u_segments=seg, v_segments=ring, radius=1.0)
        R = _rotm(rot)
        rr = (r, r, r) if not isinstance(r, (tuple, list, Vector)) else r
        off = V((seed * 3.1, seed * 1.7, seed * 2.3))
        for v in res['verts']:
            p = v.co.copy()
            if deform:
                p = V(deform(p))
            if rough:
                p = p + p.normalized() * noise.noise(p * freq + off) * rough
            p = V((p.x * rr[0], p.y * rr[1], p.z * rr[2]))
            v.co = R @ p + V(c)
        self._faces_of(res['verts'])
        return res['verts']

    def ico(self, c, r, subd=1, rot=None):
        res = bmesh.ops.create_icosphere(self.bm, subdivisions=subd, radius=1.0)
        R = _rotm(rot)
        rr = (r, r, r) if not isinstance(r, (tuple, list, Vector)) else r
        for v in res['verts']:
            p = v.co
            v.co = R @ V((p.x * rr[0], p.y * rr[1], p.z * rr[2])) + V(c)
        self._faces_of(res['verts'])
        return res['verts']

    def cyl(self, p0, p1, r0, r1=None, seg=8, caps=True):
        r1 = r0 if r1 is None else r1
        p0, p1 = V(p0), V(p1)
        d = p1 - p0
        L = d.length
        if L < 1e-9:
            return []
        res = bmesh.ops.create_cone(self.bm, cap_ends=caps, cap_tris=False, segments=seg, radius1=r0, radius2=r1, depth=L)
        M = Matrix.Translation((p0 + p1) / 2) @ rot_to((0, 0, 1), d).to_4x4()
        bmesh.ops.transform(self.bm, matrix=M, verts=res['verts'])
        self._faces_of(res['verts'])
        return res['verts']

    def torus(self, c, normal, R, r, seg=24, rseg=8, wobble=0.0, seed=0):
        x, y, z = frame(normal)
        verts = []
        rows = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            ca, sa = math.cos(a), math.sin(a)
            RR = R * (1 + wobble * noise.noise(V((ca * 2 + seed, sa * 2, seed * 0.7))))
            ring = []
            for j in range(rseg):
                b = 2 * math.pi * j / rseg
                rad = RR + r * math.cos(b)
                p = V(c) + x * (ca * rad) + y * (sa * rad) + z * (r * math.sin(b))
                ring.append(self.bm.verts.new(p))
            rows.append(ring)
            verts += ring
        for i in range(seg):
            a, b = rows[i], rows[(i + 1) % seg]
            for j in range(rseg):
                f = self.bm.faces.new((a[j], b[j], b[(j + 1) % rseg], a[(j + 1) % rseg]))
                f.material_index = self.mi
        return verts

    def sweep(self, pts, radii, seg=8, caps=True, closed=False, twist=0.0, ellipse=None):
        """Tube along a polyline with parallel-transport frames. radii: float, list, or callable(t)."""
        P = [V(p) for p in pts]
        n = len(P)
        if n < 2:
            return []
        if callable(radii):
            R = [radii(i / (n - 1)) for i in range(n)]
        elif isinstance(radii, (int, float)):
            R = [radii] * n
        else:
            R = list(radii)
        T = []
        for i in range(n):
            if closed:
                t = P[(i + 1) % n] - P[i - 1]
            else:
                t = P[min(i + 1, n - 1)] - P[max(i - 1, 0)]
            T.append(t.normalized() if t.length > 1e-12 else V((0, 0, 1)))
        N = [T[0].orthogonal().normalized()]
        for i in range(1, n):
            q = T[i - 1].rotation_difference(T[i])
            N.append((q @ N[-1]).normalized())
        rows = []
        for i in range(n):
            nn = N[i]
            bb = T[i].cross(nn)
            r = R[i]
            ring = []
            for j in range(seg):
                a = 2 * math.pi * j / seg + twist * i
                if ellipse:
                    off = nn * (math.cos(a) * r * ellipse[0]) + bb * (math.sin(a) * r * ellipse[1])
                else:
                    off = nn * (math.cos(a) * r) + bb * (math.sin(a) * r)
                ring.append(self.bm.verts.new(P[i] + off))
            rows.append(ring)
        self.last_rows = rows
        allv = [v for r_ in rows for v in r_]
        m = n if closed else n - 1
        for i in range(m):
            a, b = rows[i], rows[(i + 1) % n]
            for j in range(seg):
                f = self.bm.faces.new((a[j], a[(j + 1) % seg], b[(j + 1) % seg], b[j]))
                f.material_index = self.mi
        if caps and not closed:
            for ring, rev in ((rows[0], True), (rows[-1], False)):
                c = self.bm.verts.new(sum((v.co for v in ring), V()) / seg)
                allv.append(c)
                for j in range(seg):
                    q = (ring[j], ring[(j + 1) % seg], c) if not rev else (ring[(j + 1) % seg], ring[j], c)
                    f = self.bm.faces.new(q)
                    f.material_index = self.mi
        return allv

    def poly(self, pts, thickness=0.0, normal=None):
        """Planar polygon (list of points), optionally extruded both ways to a thin plate."""
        vs = [self.bm.verts.new(V(p)) for p in pts]
        f = self.bm.faces.new(vs)
        f.material_index = self.mi
        if thickness:
            nrm = V(normal) if normal else f.normal.copy()
            res = bmesh.ops.extrude_face_region(self.bm, geom=[f])
            nv = [e for e in res['geom'] if isinstance(e, bmesh.types.BMVert)]
            for v in vs:
                v.co -= nrm * thickness / 2
            for v in nv:
                v.co += nrm * thickness / 2
            vs = vs + nv
            self._faces_of(vs)
            bmesh.ops.recalc_face_normals(self.bm, faces=list({f for v in vs for f in v.link_faces}))
        return vs

    def grid_surface(self, fn, nu, nv, closed_u=False, closed_v=False):
        """Parametric surface fn(u, v)->point with u,v in [0,1]."""
        cu = nu if closed_u else nu + 1
        cv = nv if closed_v else nv + 1
        rows = []
        for i in range(cu):
            row = []
            for j in range(cv):
                row.append(self.bm.verts.new(V(fn(i / nu, j / nv))))
            rows.append(row)
        for i in range(nu):
            for j in range(nv):
                a, b = rows[i], rows[(i + 1) % cu]
                f = self.bm.faces.new((a[j], b[j], b[(j + 1) % cv], a[(j + 1) % cv]))
                f.material_index = self.mi
        return [v for r in rows for v in r]

    def add_bm(self, other, matrix=None, keep_mi=False):
        """Merge another bmesh (consumed) into this one."""
        me = bpy.data.meshes.new('_tmp')
        if matrix is not None:
            other.transform(matrix)
        if not keep_mi:
            for f in other.faces:
                f.material_index = self.mi
        other.to_mesh(me)
        other.free()
        self.bm.from_mesh(me)
        bpy.data.meshes.remove(me)

    # -- whole-mesh operations
    def cut(self, planes, solid_cap=False, cap_mi=None):
        """Remove the region lying on the positive side of ALL planes [(co, no), ...]."""
        bm = self.bm
        for co, no in planes:
            geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
            bmesh.ops.bisect_plane(bm, geom=geom, plane_co=V(co), plane_no=V(no), dist=1e-6)
        dead = []
        for f in bm.faces:
            c = f.calc_center_median()
            if all((c - V(co)).dot(V(no)) > 1e-7 for co, no in planes):
                dead.append(f)
        bmesh.ops.delete(bm, geom=dead, context='FACES')
        loose = [v for v in bm.verts if not v.link_faces]
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
        if solid_cap:
            edges = [e for e in bm.edges if e.is_boundary]
            if edges:
                bmesh.ops.split_edges(bm, edges=edges)
                edges = [e for e in bm.edges if e.is_boundary]
                fl = bm.faces.layers.int.get('flat') or bm.faces.layers.int.new('flat')
                edges = [e for e in bm.edges if e.is_boundary]
                res = bmesh.ops.holes_fill(bm, edges=edges, sides=0)
                fs = res['faces']
                res2 = bmesh.ops.triangulate(bm, faces=fs)
                for f in res2['faces']:
                    f.material_index = self.mi if cap_mi is None else cap_mi
                    f[fl] = 1
        return self

    def solidify(self, t):
        bmesh.ops.solidify(self.bm, geom=self.bm.faces[:], thickness=t)
        return self

    def obj(self, name, mats, smooth=True, sharp=None, colorfn=None):
        """Emit the object. mats: material or list. sharp: angle (deg) above which edges are sharp."""
        mats = mats if isinstance(mats, (list, tuple)) else [mats]
        bm = self.bm
        bm.normal_update()
        if sharp is not None:
            lim = math.radians(sharp)
            for e in bm.edges:
                if len(e.link_faces) == 2 and e.calc_face_angle(0) > lim:
                    e.smooth = False
        fl = bm.faces.layers.int.get('flat')
        for f in bm.faces:
            f.smooth = smooth and not (fl is not None and f[fl])
        if fl is not None:
            bm.faces.layers.int.remove(fl)
        me = bpy.data.meshes.new(name)
        bm.to_mesh(me)
        bm.free()
        for m in mats:
            me.materials.append(m)
        ob = link(bpy.data.objects.new(name, me))
        if 'Col' in me.color_attributes:
            me.color_attributes.active_color = me.color_attributes['Col']
            me.color_attributes.render_color_index = list(me.color_attributes).index(me.color_attributes['Col'])
        if colorfn:
            paint(ob, colorfn)
        return ob


def _rotm(rot):
    if rot is None:
        return Matrix.Identity(3)
    if isinstance(rot, Matrix):
        return rot.to_3x3()
    if isinstance(rot, Quaternion):
        return rot.to_matrix()
    if isinstance(rot, (Euler, tuple, list)):
        return Euler(rot).to_matrix()
    return Matrix.Identity(3)


def paint(ob, fn):
    """Per-vertex colour (attribute 'Col', sRGB hex or rgb tuple 0-1) from fn(co, normal)."""
    me = ob.data
    if 'Col' in me.color_attributes:
        me.color_attributes.remove(me.color_attributes['Col'])
    at = me.color_attributes.new('Col', 'BYTE_COLOR', 'POINT')
    for i, v in enumerate(me.vertices):
        c = fn(ob.matrix_world @ v.co, v.normal)
        if isinstance(c, str):
            c = tuple(int(c[k:k + 2], 16) / 255 for k in (1, 3, 5))
        at.data[i].color_srgb = (c[0], c[1], c[2], 1.0)
    me.color_attributes.active_color = at
    try:
        me.color_attributes.render_color_index = list(me.color_attributes).index(at)
    except Exception:
        pass


def mix(a, b, t):
    if isinstance(a, str):
        a = tuple(int(a[k:k + 2], 16) / 255 for k in (1, 3, 5))
    if isinstance(b, str):
        b = tuple(int(b[k:k + 2], 16) / 255 for k in (1, 3, 5))
    t = max(0.0, min(1.0, t))
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def apply_mods(ob):
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    ob.modifiers.clear()
    old = ob.data
    ob.data = me
    bpy.data.meshes.remove(old)
    for p in me.polygons:
        p.use_smooth = True
    return ob


def skin_tree(name, material, pts, radii, edges=None, subdiv=1):
    """Skin-modifier tube/tree (house style). radii per vertex (float or (rx, ry))."""
    if edges is None:
        edges = [(i, i + 1) for i in range(len(pts) - 1)]
    me = bpy.data.meshes.new(name)
    me.from_pydata([V(p) for p in pts], edges, [])
    ob = link(bpy.data.objects.new(name, me))
    sk = ob.modifiers.new('skin', 'SKIN')
    sk.use_smooth_shade = True
    lay = me.skin_vertices[0].data
    for i, r in enumerate(radii):
        lay[i].radius = r if isinstance(r, (tuple, list)) else (r, r)
        lay[i].use_root = False
    adj = {i: [] for i in range(len(pts))}
    for a, b in edges:
        adj[a].append(b)
        adj[b].append(a)
    seen = set()
    for i in range(len(pts)):
        if i in seen:
            continue
        lay[i].use_root = True
        stack = [i]
        while stack:
            k = stack.pop()
            if k in seen:
                continue
            seen.add(k)
            stack += adj[k]
    if subdiv:
        s = ob.modifiers.new('sub', 'SUBSURF')
        s.levels = subdiv
        s.render_levels = subdiv
    me.materials.append(material)
    return apply_mods(ob)


def join(name, obs):
    """Join objects (any materials) into one object."""
    bm = bmesh.new()
    mats = []
    for ob in obs:
        me = ob.data
        tmp = bmesh.new()
        tmp.from_mesh(me)
        tmp.transform(ob.matrix_world)
        remap = []
        for m in me.materials:
            if m not in mats:
                mats.append(m)
            remap.append(mats.index(m))
        for f in tmp.faces:
            if remap:
                f.material_index = remap[min(f.material_index, len(remap) - 1)]
        me2 = bpy.data.meshes.new('tmp')
        tmp.to_mesh(me2)
        tmp.free()
        bm.from_mesh(me2)
        bpy.data.meshes.remove(me2)
        bpy.data.objects.remove(ob, do_unlink=True)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    return link(bpy.data.objects.new(name, me))


def bm_of(ob):
    """Take an object's mesh (world space) into a new MB, deleting the object."""
    mb = MB()
    mb.bm.from_mesh(ob.data)
    mb.bm.transform(ob.matrix_world)
    bpy.data.objects.remove(ob, do_unlink=True)
    return mb


def decimate(ob, ratio):
    m = ob.modifiers.new('dec', 'DECIMATE')
    m.ratio = ratio
    smooth = [p.use_smooth for p in ob.data.polygons]
    apply_mods(ob)
    return ob


def rbc_profile_z(rho):
    """Evans-Fung biconcave RBC: half-thickness (um) at normalised radius rho (R = 3.91 um).
    Thickness T(r) = sqrt(1-(r/R)^2) * (C0 + C2 (r/R)^2 + C4 (r/R)^4), C0 0.81, C2 7.83, C4 -4.39 um."""
    s = math.sqrt(max(0.0, 1 - rho * rho))
    r2 = rho * rho
    return 0.5 * s * (0.81 + 7.83 * r2 - 4.39 * r2 * r2)


def rbc_into(mb, c, axis=(0, 0, 1), scale=1.0, seg=24, ring=14, cup=0.0, spin=0.0):
    """Add an Evans-Fung RBC into a builder. cup>0 bends it into a 'parachute' (capillary transit)."""
    R = 3.91 * scale
    res = bmesh.ops.create_uvsphere(mb.bm, u_segments=seg, v_segments=ring, radius=1.0)
    M = rot_to((0, 0, 1), axis) @ Matrix.Rotation(spin, 3, 'Z')
    for v in res['verts']:
        x, y, z = v.co
        rho = math.sqrt(x * x + y * y)
        # sphere z = +-sqrt(1-rho^2): thickness profile without the sqrt term
        k = 0.5 * (0.81 + 7.83 * rho * rho - 4.39 * rho ** 4) * scale
        p = V((x * R, y * R, z * k))
        if cup:
            p.z += cup * (rho * rho) * R
        v.co = M @ p + V(c)
    mb._faces_of(res['verts'])
    return res['verts']


# ---------------------------------------------------------------- labels, normalisation, export, catalog
def to3(p):
    return [round(p[0], 4), round(p[2], 4), round(-p[1], 4)]


class Lab:
    """Label spec resolved at export: nearest surface point of object `part` to `near`
    (or, if near is None, the surface point furthest along `dir`), pushed `push` units outward."""

    def __init__(self, text, part, near=None, dir=(0, -1, 0.3), push=0.0, pos=None):
        self.text, self.part, self.near, self.dir, self.push, self.pos = text, part, near, dir, push, pos


def _resolve(lab):
    R = ROT[0]
    if lab.pos is not None:
        return R @ V(lab.pos)
    ob = bpy.data.objects.get(lab.part)
    if ob is None or ob.type != 'MESH':
        print('WARN label part missing', lab.part)
        return V((0, 0, 0))
    dg = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(ob, dg)
    mw = ob.matrix_world
    inv = mw.inverted()
    pts = [mw @ v.co for v in ob.data.vertices]
    if not pts:
        print('WARN label part empty', lab.part)
        return V((0, 0, 0))
    lo = V((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
    hi = V((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
    size = (hi - lo).length
    if lab.near is not None:
        target = R @ V(lab.near)
    else:
        target = (lo + hi) / 2 + (R.to_3x3() @ V(lab.dir)).normalized() * size * 2
    loc, nrm, idx, dist = bvh.find_nearest(inv @ target)
    if loc is None:
        return (lo + hi) / 2
    p = mw @ loc
    d = (target - p)
    if d.length > 1e-9 and lab.push:
        p = p + d.normalized() * lab.push
    return p


def finalize(fname, labels, groups=None, max_dim=2.0):
    """Normalise (centre, largest dimension = 2), export GLB, return labels in glTF coords."""
    bpy.context.view_layer.update()
    lab_pts = [(l.text, _resolve(l)) for l in labels]
    obs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    for o in obs:
        if o.parent:
            mw = o.matrix_world.copy()
            o.parent = None
            o.matrix_world = mw
    lo = V((1e9, 1e9, 1e9))
    hi = V((-1e9, -1e9, -1e9))
    for o in obs:
        o.data.transform(o.matrix_world)
        o.matrix_world = Matrix.Identity(4)
        for v in o.data.vertices:
            for k in range(3):
                lo[k] = min(lo[k], v.co[k])
                hi[k] = max(hi[k], v.co[k])
    c = (lo + hi) / 2
    s = max_dim / max(hi - lo)
    M = Matrix.Scale(s, 4) @ Matrix.Translation(-c)
    for o in obs:
        o.data.transform(M)
        o.data.update()
    if groups:
        for gname, members in groups.items():
            e = link(bpy.data.objects.new(gname, None))
            for mname in members:
                ob = bpy.data.objects.get(mname)
                if ob:
                    ob.parent = e
    out_labels = [{'text': t, 'pos': to3(M @ p)} for t, p in lab_pts]
    path = os.path.join(OUT, fname)
    bpy.context.view_layer.update()
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_apply=True, export_yup=True,
                              export_texcoords=False, export_cameras=False, export_lights=False,
                              export_animations=False)
    # packed copy for hosts that only serve web file types (see js/app.js loadPacked)
    with open(path, 'rb') as f:
        data = base64.b64encode(f.read()).decode('ascii')
    with open(path[:-4] + '.model.json', 'w') as f:
        json.dump({'format': 'glb-base64', 'data': data}, f)
    nverts = sum(len(o.data.vertices) for o in obs)
    print(f'EXPORTED {fname} {os.path.getsize(path) / 1e6:.2f} MB, {len(obs)} objects, {nverts} verts')
    return out_labels


def object_names():
    return sorted(f'{o.name}:{len(o.data.vertices)}' for o in bpy.context.scene.objects if o.type == 'MESH')


def check_parts(parts):
    names = set(o.name for o in bpy.context.scene.objects)
    for p in parts:
        if p[0] not in names:
            print('WARN part not found:', p[0])


def write_catalog(items, order=None):
    """Merge items into models/catalog_cells.json (by id) so several builders can share it."""
    data = {'items': []}
    if os.path.exists(CATALOG):
        try:
            with open(CATALOG) as f:
                data = json.load(f)
        except Exception:
            pass
    byid = {it['id']: it for it in data.get('items', [])}
    for it in items:
        byid[it['id']] = it
    ids = list(byid.keys())
    if order:
        ids.sort(key=lambda i: order.index(i) if i in order else 999)
    with open(CATALOG, 'w', encoding='utf-8') as f:
        json.dump({'items': [byid[i] for i in ids]}, f, ensure_ascii=False, indent=1)
    print('CATALOG', CATALOG, len(ids), 'items')


ORDER = ['blood', 'rbc', 'neutrophil', 'eosinophil', 'basophil', 'lymphocyte', 'monocyte', 'platelet',
         'cell', 'mitochondrion', 'neuron', 'synapse', 'skeletal_fiber', 'sarcomere', 'cardiomyocyte',
         'alveolus', 'villus', 'enterocyte', 'artery_wall', 'capillary', 'glomerulus', 'podocyte', 'bone', 'skin', 'nmj', 'retina', 'ear', 'organ_of_corti',
         'liver_lobule', 'hepatocyte', 'gastric_pit', 'parietal_cell', 'pancreatic_islet', 'colon_crypt', 'spleen_pulp']


def build_item(spec, builder):
    """Run a builder: clear, build -> (labels, groups), normalise/export, return catalog entry."""
    clear()
    random.seed(hash(spec['id']) & 0xffff)
    res = builder()
    labels, groups = (res if isinstance(res, tuple) else (res, None))
    check_parts(spec['parts'])
    prefix = 'cell_' if spec['level'] == 'cell' else 'tissue_'
    fname = prefix + spec['id'] + '.glb'
    print('OBJECTS', spec['id'], object_names())
    out_labels = finalize(fname, labels, groups)
    item = {
        'id': spec['id'], 'file': fname, 'level': spec['level'], 'title': spec['title'], 'size': spec['size'],
        'scale_m': spec['scale_m'], 'summary': spec['summary'], 'facts': spec['facts'], 'labels': out_labels,
        'parts': [{'name': n, 'text': t} for n, t in spec['parts']], 'parent': spec['parent'],
        'children': spec['children'], 'anim': spec['anim'],
    }
    return item


def run(registry):
    """registry: list of (spec, builder). CLI: blender -b --python build_x.py -- id1 id2 ..."""
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    items = []
    for spec, fn in registry:
        if argv and spec['id'] not in argv:
            continue
        print('BUILDING', spec['id'])
        items.append(build_item(spec, fn))
    write_catalog(items, ORDER)
    print('DONE')
