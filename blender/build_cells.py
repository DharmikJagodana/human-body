"""
Builds the CELL-level models (blood cells, generic cell, mitochondrion, neuron, synapse, muscle cells)
and merges their entries into models/catalog_cells.json.  Tissue-level models live in build_tissues.py.

Run headless (all, or only some ids):
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python blender/build_cells.py
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python blender/build_cells.py -- rbc platelet

Unit while modelling: 1 Blender unit = 1 micrometre; models are normalised (largest dimension 2.0) on export.
Shapes/dimensions follow published values: Evans & Fung (1972) RBC profile, standard histology texts
(Ross & Pawlina, Junqueira) for leukocytes, organelles, sarcomere, synapse and myelin dimensions.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import importlib
import cellkit
importlib.reload(cellkit)
from cellkit import *

# =====================================================================================================
# shared bits
# =====================================================================================================
QUARTER = [((0, 0, 0), (1, 0, 0)), ((0, 0, 0), (0, -1, 0))]  # removes the x>0, y<0 quarter (faces the camera)


def in_quarter(p, c=(0, 0, 0), m=0.0):
    return p[0] - c[0] > -m and p[1] - c[1] < m


def rotate_all(rx=0.0, ry=0.0, rz=0.0):
    rotate_scene(Euler((math.radians(rx), math.radians(ry), math.radians(rz))).to_matrix().to_4x4())


def membrane_shell(name, material, R, rough=0.04, freq=4.0, seed=0, seg=96, ring=64, bumps=(), cut=QUARTER,
                   thick=0.12, center=(0, 0, 0), extra=None, colorfn=None):
    """Cell membrane: deformed sphere (R scalar or xyz) with gaussian bumps [(dir, amp, width)], cut open."""
    mb = MB()
    rr = R if isinstance(R, (tuple, list)) else (R, R, R)
    bl = [(V(d).normalized(), a, w) for d, a, w in bumps]

    def deform(p):
        k = 1.0
        for d, a, w in bl:
            k += a * math.exp(-((p - d).length / w) ** 2)
        if extra:
            k *= extra(p)
        return p * k

    mb.sphere(center, rr, seg=seg, ring=ring, deform=deform, rough=rough, freq=freq, seed=seed)
    if cut:
        mb.cut([(V(center) + V(co), no) for co, no in cut])
    if thick:
        mb.solidify(thick)
    mats = material if isinstance(material, (list, tuple)) else [material]
    if len(mats) > 1:  # inner surface gets the cytoplasm colour
        cc = V(center)
        mb.bm.normal_update()
        for f in mb.bm.faces:
            fc = f.calc_center_median()
            f.material_index = 1 if f.normal.dot((fc - cc).normalized()) < -0.3 else 0
    return mb.obj(name, mats, sharp=70, colorfn=colorfn)


def scatter_in(n, R, center=(0, 0, 0), avoid=None, keep=None, rng=random, tries=40):
    """Random points inside an ellipsoid R (xyz), rejecting avoid(p) True or keep(p) False."""
    out = []
    c = V(center)
    for _ in range(n * tries):
        if len(out) >= n:
            break
        p = V((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1)))
        if p.length > 1:
            continue
        q = c + V((p.x * R[0], p.y * R[1], p.z * R[2]))
        if avoid and avoid(q):
            continue
        if keep and not keep(q):
            continue
        out.append(q)
    return out


def _capsule(p):
    """unit sphere -> rounded cylinder (flat-sided middle) for mitochondria."""
    s = abs(p.z)
    k = math.sqrt(max(0, 1 - s ** 6)) / max(1e-3, math.sqrt(max(1e-6, 1 - s * s)))
    return V((p.x * min(k, 3.0), p.y * min(k, 3.0), p.z))


def mito_into(parts, c, axis, L, r, cut_dir=None, cristae=8, seed=0, knobs=False, extras=False, bend=0.0):
    """Mitochondrion into builders parts={'outer':MB, 'inner':MB, ['atp':MB, 'granules':MB, 'dna':MB, 'ribo':MB]}.
    Whole capsule if cut_dir is None; otherwise the half facing cut_dir is removed and the inner boundary
    membrane + lamellar cristae (shelf-like folds, alternating sides) are shown."""
    rng = random.Random(seed)
    axis = V(axis).normalized()
    if cut_dir is not None:
        cd = V(cut_dir)
        x = (cd - axis * cd.dot(axis)).normalized()
    else:
        x = axis.orthogonal().normalized()
    y = axis.cross(x)
    M = Matrix.Translation(V(c)) @ Matrix((x, y, axis)).transposed().to_4x4()

    def bent(b):
        if bend:
            for v in b.verts:
                v.co.x += bend * (v.co.z / (L / 2)) ** 2 * r
        b.transform(M)
        return b

    ob = MB()
    hi = 1.6 if knobs else 1.0
    ob.sphere((0, 0, 0), (r, r, L / 2), seg=int(32 * hi) if cut_dir is not None else 20, ring=int(24 * hi) if cut_dir is not None else 14,
              deform=_capsule, rough=0.03, freq=3, seed=seed)
    if cut_dir is None:
        parts['outer'].add_bm(bent(ob.bm))
        return
    ob.cut([((0, 0, 0), (1, 0, 0))]).solidify(r * 0.05)
    parts['outer'].add_bm(bent(ob.bm))
    ri = r * 0.86
    Li = L / 2 - r * 0.14
    ib = MB()
    ib.sphere((0, 0, 0), (ri, ri, Li), seg=int(32 * hi), ring=int(24 * hi), deform=_capsule, seed=seed + 1)
    ib.cut([((r * 0.01, 0, 0), (1, 0, 0))]).solidify(r * 0.04)
    cb = MB()
    t = r * 0.08
    ang = rng.uniform(0, 6.28)
    zs = []
    for k in range(cristae):
        zc = (-0.5 + (k + 0.5) / cristae) * (2 * Li - 0.9 * ri) + rng.uniform(-0.1, 0.1) * Li / cristae
        s_ = abs(zc) / Li
        rad = ri * 0.97 * (math.sqrt(max(0.0, 1 - s_ ** 6)) if s_ < 1 else 0)
        if rad < ri * 0.3:
            continue
        ang = ang + math.pi + rng.uniform(-0.7, 0.7)
        A = math.acos(-rng.uniform(0.2, 0.55))  # depth of the fold into the matrix
        n = 18
        pts = []
        for j in range(n + 1):
            a = ang - A + 2 * A * j / n
            pts.append(V((rad * math.cos(a), rad * math.sin(a), zc)))
        pm = MB()
        pm.poly(pts, thickness=t, normal=(0, 0, 1))
        # rounded free edge
        pm.sweep([pts[0].lerp(pts[-1], u / 8) for u in range(9)], t * 0.55, seg=6, caps=True)
        for v in pm.bm.verts:  # gentle undulation
            v.co.z += r * 0.06 * math.sin(v.co.x / r * 4 + k) * math.cos(v.co.y / r * 3)
        pm.cut([((0, 0, 0), (1, 0, 0))])
        cb.add_bm(pm.bm)
        zs.append((zc, rad, ang, A))
        if knobs and 'atp' in parts:
            ab = parts['atp']
            chord = math.cos(A) * rad
            for _ in range(int(70 * (rad / ri) ** 2)):
                aa = rng.uniform(0, 2 * math.pi)
                rr = math.sqrt(rng.random()) * rad * 0.95
                q = V((rr * math.cos(aa), rr * math.sin(aa), zc))
                nv = V((math.cos(ang), math.sin(ang), 0))
                if q.dot(nv) < chord + t or q.x > -t:
                    continue
                q.z += r * 0.06 * math.sin(q.x / r * 4 + k) * math.cos(q.y / r * 3)
                side = 1 if rng.random() < 0.5 else -1
                base = q + V((0, 0, side * t / 2))
                head = base + V((0, 0, side * r * 0.05))
                ab.cyl(M @ base, M @ head, r * 0.008, seg=4, caps=False)
                ab.ico(M @ head, r * 0.022, 0)
    parts['inner'].add_bm(bent(ib.bm))
    parts['inner'].add_bm(bent(cb.bm))
    if extras:
        gb, db, rb = parts.get('granules'), parts.get('dna'), parts.get('ribo')

        def free_pt():
            for _ in range(200):
                q = V((rng.uniform(-ri, -0.1 * ri), rng.uniform(-ri, ri), rng.uniform(-Li * 0.8, Li * 0.8)))
                if q.x ** 2 + q.y ** 2 > (ri * 0.85) ** 2:
                    continue
                if any(abs(q.z - zc) < t * 1.6 + 0.07 * r and q.x * math.cos(a_) + q.y * math.sin(a_) > math.cos(A_) * rad - t
                       for zc, rad, a_, A_ in zs):
                    continue
                return q
            return None
        if gb:
            for _ in range(22):
                q = free_pt()
                if q:
                    gb.ico(M @ q, r * rng.uniform(0.025, 0.04), 1)
        if db:
            for _ in range(4):
                q = free_pt()
                if q:
                    nrm = rand_unit(rng)
                    db.torus(M @ q, M.to_3x3() @ nrm, r * 0.06, r * 0.009, seg=40, rseg=5, wobble=0.35, seed=rng.randint(0, 99))
        if rb:
            for _ in range(60):
                q = free_pt()
                if q:
                    rb.ico(M @ q, r * 0.018, 0)


# =====================================================================================================
# BLOOD CELLS
# =====================================================================================================
def build_rbc():
    m_mem = mat('rbc_membrane', '#c8242c', 0.38, sheen=0.3)
    m_hb = mat('hemoglobin_cytoplasm', '#8a0f19', 0.6)
    m_rim = mat('spectrin_skeleton', '#f0b5b0', 0.5)
    R = 3.91
    th0 = math.radians(10)
    span = math.radians(270)

    def k(rho):
        return 0.5 * (0.81 + 7.83 * rho * rho - 4.39 * rho ** 4)

    def surf(u, v):
        th = th0 + span * u
        phi = math.pi * v
        rho = math.sin(phi)
        return (R * rho * math.cos(th), R * rho * math.sin(th), math.cos(phi) * k(rho))

    mb = MB()
    mb.grid_surface(surf, 96, 64)
    bmesh.ops.remove_doubles(mb.bm, verts=mb.bm.verts[:], dist=1e-5)
    mem = mb.obj('membrane', m_mem)
    # cut faces (dumbbell cross-section)
    cap = MB()
    for th in (th0, th0 + span):
        pts = []
        for j in range(65):
            phi = math.pi * j / 64
            rho = math.sin(phi)
            pts.append(V((R * rho * math.cos(th), R * rho * math.sin(th), math.cos(phi) * k(rho))) * 0.997)
        ring = pts[:-1]
        cap.poly(ring)
    bmesh.ops.triangulate(cap.bm, faces=cap.bm.faces[:])
    cap.obj('hemoglobin', m_hb, smooth=False)
    # spectrin network shown as a thin lattice just under the membrane on the cut edge
    sp = MB()
    for th in (th0 + 0.002, th0 + span - 0.002):
        pts = []
        for j in range(65):
            phi = math.pi * j / 64
            rho = math.sin(phi)
            pts.append(V((R * rho * math.cos(th), R * rho * math.sin(th), math.cos(phi) * k(rho))))
        sp.sweep(pts[1:-1], 0.035, seg=6)
    sp.obj('spectrin_skeleton', m_rim)
    rotate_all(rx=40)
    return [Lab('Biconcave dimple (thin centre ~0.8 µm)', 'membrane', near=(-1.0, 1.0, 1.4)),
            Lab('Thick rim ~2.6 µm', 'membrane', near=(-3.0, -2.0, 1.8)),
            Lab('Hemoglobin-packed cytoplasm (no nucleus)', 'hemoglobin', near=(2.2, 0.4, 0.3)),
            Lab('Membrane + spectrin skeleton', 'spectrin_skeleton', near=(3.2, 0.56, 1.4))]


def leukocyte(kind, simple=False, center=(0, 0, 0), seed=0, prefix=''):
    """Builds one white blood cell. simple=True: closed (uncut), lighter mesh for the blood scene."""
    rng = random.Random(seed + 7)
    c = V(center)
    cut = None if simple else QUARTER
    seg, ring = (48, 32) if simple else (128, 84)
    if kind == 'neutrophil':
        R = 6.0
        m_mem = [mat('neutrophil_membrane', '#ead7df', 0.55, sheen=0.4), mat('neutrophil_cytoplasm', '#e9c6d6', 0.7)]
        m_nuc = mat('neutrophil_nucleus', '#4e2f86', 0.5)
        m_gr = mat('neutrophil_granules', '#c48bb8', 0.45)
        bumps = [((1, 0.3, -0.2), 0.16, 0.6), ((-0.6, 0.8, -0.5), 0.12, 0.45), ((0.1, 0.9, 0.6), 0.08, 0.35)]
        mem = membrane_shell(prefix + 'membrane' if not simple else prefix + 'neutrophil', m_mem[0] if simple else m_mem, R, rough=0.07, freq=5.5,
                             seed=seed, seg=seg, ring=ring, bumps=bumps, cut=cut, thick=0 if simple else 0.15,
                             center=c, extra=lambda p: 1 + 0.03 * math.sin(p.x * 23) * math.sin(p.y * 19) * math.sin(p.z * 21))
        if simple:
            return mem
        # 4 lobes in a C-shaped chain joined by thin chromatin strands
        nb = MB()
        lobes = []
        for i in range(4):
            a = math.radians(-120 + i * 75)
            p = c + V((2.6 * math.cos(a) - 0.6, 2.6 * math.sin(a) + 0.4, 0.7 * math.sin(i * 1.7)))
            lobes.append(p)
            nb.sphere(p, (1.45, 1.2, 1.1), rot=(rng.uniform(0, 3), rng.uniform(0, 3), a), seg=28, ring=18, rough=0.12, freq=1.6, seed=i)
        for i in range(3):
            a, b = lobes[i], lobes[i + 1]
            mid = (a + b) / 2 + V((rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), 0.3))
            nb.sweep(catmull([a, mid, b], 6), lambda t: 0.22 + 0.25 * abs(t - 0.5) ** 2, seg=8)
        nb.obj(prefix + 'nucleus', m_nuc)
        gb = MB()
        pts = scatter_in(900, (R * 0.9, R * 0.9, R * 0.9), c, avoid=lambda q: in_quarter(q, c, 0.3) or
                         min((q - l).length for l in lobes) < 1.5, rng=rng)
        for q in pts:
            gb.ico(q, rng.uniform(0.11, 0.2), 1)
        gb.obj(prefix + 'granules', m_gr)
        return lobes
    if kind in ('eosinophil', 'basophil'):
        eos = kind == 'eosinophil'
        R = 6.5 if eos else 5.5
        m_mem = [mat(kind + '_membrane', '#f1dfd7' if eos else '#e4d8e8', 0.55, sheen=0.4), mat(kind + '_cytoplasm', '#f2cfc0' if eos else '#d8c8e6', 0.7)]
        m_nuc = mat(kind + '_nucleus', '#4a2c7e' if eos else '#5a3c8c', 0.5)
        m_gr = mat(kind + '_granules', '#e8562a' if eos else '#2e1a5e', 0.35 if eos else 0.4, coat=0.3)
        mem = membrane_shell(prefix + 'membrane', m_mem, R, rough=0.05, freq=4.5, seed=seed, seg=seg, ring=ring,
                             bumps=[((0.8, 0.4, -0.4), 0.08, 0.5)], cut=cut, thick=0.15, center=c)
        nb = MB()
        if eos:
            lobes = [c + V((-2.1, 0.6, 0.2)), c + V((1.7, 1.0, -0.3))]
            for i, p in enumerate(lobes):
                nb.sphere(p, (1.9, 1.6, 1.5), rot=(0.3, 0.2, 0.4 * i), seg=28, ring=18, rough=0.1, freq=1.5, seed=i + 3)
            nb.sweep(catmull([lobes[0], c + V((-0.2, 1.6, 0.1)), lobes[1]], 6), lambda t: 0.35 + 0.6 * abs(t - 0.5) ** 2, seg=10)
        else:
            # S-shaped / bilobed nucleus
            path = catmull([c + V((-2.6, -0.4, 0.2)), c + V((-1.2, 1.4, 0.0)), c + V((0.6, 0.2, -0.2)), c + V((1.6, -1.4, 0.1)),
                            c + V((2.6, 0.1, 0.2))], 6)
            nb.sweep(path, lambda t: 1.0 + 0.45 * math.sin(t * math.pi * 2) ** 2, seg=16)
            lobes = path[::6]
        nb.obj(prefix + 'nucleus', m_nuc)
        gb = MB()
        n = 260 if eos else 220
        if eos:
            pts = scatter_in(n, (R * 0.86,) * 3, c, avoid=lambda q: in_quarter(q, c, 0.5) or
                             min((q - l).length for l in lobes) < 1.9, rng=rng)
        else:  # basophil granules also cover the nucleus
            pts = scatter_in(n, (R * 0.86,) * 3, c, avoid=lambda q: in_quarter(q, c, 0.5), rng=rng)
        for q in pts:
            r = rng.uniform(0.32, 0.5) if eos else rng.uniform(0.28, 0.55)
            gb.sphere(q, r if eos else (r, r * 0.9, r * 0.8), rot=(rng.uniform(0, 3), 0, rng.uniform(0, 3)),
                      seg=12, ring=8, rough=0.0 if eos else 0.15, freq=3, seed=rng.randint(0, 99))
        gb.obj(prefix + 'granules', m_gr)
        return lobes
    if kind == 'lymphocyte':
        R = 4.0
        m_mem = [mat('lymphocyte_membrane', '#b9cbe8', 0.5, sheen=0.4), mat('lymphocyte_cytoplasm', '#8fb0e6', 0.7)]
        m_nuc = mat('lymphocyte_nucleus', '#33205e', 0.55)
        m_mv = mat('lymphocyte_microvilli', '#a9bde0', 0.5)
        m_mi = mat('lymphocyte_mitochondria', '#e58a3e', 0.45)
        if simple:
            mem = membrane_shell(prefix + 'lymphocyte', m_mem[0], R, rough=0.04, freq=4, seed=seed, seg=seg, ring=ring, cut=None,
                                 thick=0, center=c)
            mv = MB()
            for d in fib_sphere(70, 0.3, rng):
                p = c + d * R
                mv.cyl(p - d * 0.1, p + d * 0.45, 0.09, 0.07, seg=5)
            mv.obj(prefix + 'lymphocyte_microvilli', m_mv)
            return mem
        membrane_shell(prefix + 'membrane', m_mem, R, rough=0.04, freq=4, seed=seed, seg=seg, ring=ring, cut=cut, thick=0.1, center=c)
        nb = MB()
        nb.sphere(c + V((0.25, 0.25, 0.05)), (3.25, 3.15, 3.1), seg=48, ring=32, rough=0.06, freq=2.5, seed=4,
                  deform=lambda p: p * (1 - 0.12 * math.exp(-((p - V((0.9, -0.3, 0.2))).length / 0.5) ** 2)))
        nb.obj(prefix + 'nucleus', m_nuc)
        mv = MB()
        for d in fib_sphere(260, 0.35, rng):
            p = c + d * R
            if in_quarter(p, c, 0.4):
                continue
            L = rng.uniform(0.3, 0.6)
            mv.cyl(p - d * 0.1, p + d * L, 0.07, 0.055, seg=6)
            mv.ico(p + d * L, 0.055, 1)
        mv.obj(prefix + 'microvilli', m_mv)
        mm = MB()
        for q in scatter_in(4, (R * 0.9,) * 3, c, avoid=lambda q: in_quarter(q, c, 0.4) or (q - c - V((0.25, 0.25, 0.05))).length < 3.4, rng=rng):
            mm.sphere(q, (0.25, 0.25, 0.5), rot=(rng.uniform(0, 3), rng.uniform(0, 3), 0), seg=12, ring=8)
        mm.obj(prefix + 'mitochondria', m_mi)
        return [c]
    if kind == 'monocyte':
        R = 8.5
        m_mem = [mat('monocyte_membrane', '#cfd6e6', 0.55, sheen=0.4), mat('monocyte_cytoplasm', '#b9c6de', 0.7)]
        m_nuc = mat('monocyte_nucleus', '#6a4c9c', 0.55)
        m_vac = mat('monocyte_vacuoles', '#eef3f8', 0.15, coat=0.4)
        m_gr = mat('monocyte_granules', '#b77fb4', 0.45)
        bumps = [((1, -0.2, 0.3), 0.14, 0.5), ((-0.7, 0.6, -0.4), 0.1, 0.4), ((0.2, 0.7, 0.8), 0.1, 0.35), ((-0.3, -0.2, -1), 0.08, 0.4)]
        membrane_shell(prefix + 'membrane', m_mem, R, rough=0.08, freq=5, seed=seed, seg=seg, ring=ring, bumps=bumps, cut=cut,
                       thick=0.18, center=c, extra=lambda p: 1 + 0.025 * math.sin(p.x * 17 + p.z * 9) * math.sin(p.y * 15))
        # kidney / horseshoe nucleus: a fat sausage bent along an arc of ~220 degrees
        path = []
        for i in range(25):
            a = math.radians(-200 + 220 * i / 24)
            path.append(c + V((3.4 * math.cos(a) - 0.8, 3.4 * math.sin(a) + 1.2, 0.5 * math.sin(i / 3))))
        nb = MB()
        nb.sweep(path, lambda t: 2.0 * (0.75 + 0.25 * math.sin(t * math.pi)) * (1 - 0.15 * (math.sin(t * 9) ** 2)), seg=18,
                 ellipse=(1.0, 0.8))
        bmesh.ops.subdivide_edges(nb.bm, edges=nb.bm.edges[:], cuts=1, use_grid_fill=True, smooth=0.6)
        nb.obj(prefix + 'nucleus', m_nuc)
        vb = MB()
        avoid = lambda q: in_quarter(q, c, 0.8) or min((q - p).length for p in path) < 2.4
        for q in scatter_in(16, (R * 0.8,) * 3, c, avoid=avoid, rng=rng):
            vb.sphere(q, rng.uniform(0.35, 0.8), seg=14, ring=10)
        vb.obj(prefix + 'vacuoles', m_vac)
        gb = MB()
        for q in scatter_in(400, (R * 0.88,) * 3, c, avoid=lambda q: in_quarter(q, c, 0.3) or min((q - p).length for p in path) < 2.2, rng=rng):
            gb.ico(q, rng.uniform(0.07, 0.13), 1)
        gb.obj(prefix + 'granules', m_gr)
        return path


def build_neutrophil():
    lobes = leukocyte('neutrophil', seed=1)
    return [Lab('Nucleus: 3-5 lobes joined by thin strands', 'nucleus', near=lobes[3] + V((2, -4, 2))),
            Lab('Granules (enzymes & antimicrobials)', 'granules', near=(4, -6, 0)),
            Lab('Ruffled membrane / pseudopod', 'membrane', dir=(1, 0.5, -0.2)),
            Lab('Cut-away view of the cytoplasm', 'membrane', dir=(-0.3, -1, 0.9))]


def build_eosinophil():
    leukocyte('eosinophil', seed=2)
    return [Lab('Bilobed nucleus', 'nucleus', near=(1, -5, 3)),
            Lab('Large orange-red granules (major basic protein)', 'granules', near=(5, -6, -2)),
            Lab('Cell membrane', 'membrane', dir=(-0.5, 0.4, 1))]


def build_basophil():
    leukocyte('basophil', seed=3)
    return [Lab('Dark granules: histamine & heparin', 'granules', near=(4, -5, 2)),
            Lab('Bilobed / S-shaped nucleus (hidden by granules)', 'nucleus', near=(0, -5, 4)),
            Lab('Cell membrane', 'membrane', dir=(-0.5, 0.4, 1))]


def build_lymphocyte():
    leukocyte('lymphocyte', seed=4)
    return [Lab('Large round nucleus (dense chromatin)', 'nucleus', near=(3, -4, 2)),
            Lab('Thin rim of cytoplasm', 'membrane', dir=(-0.6, -0.4, 1)),
            Lab('Surface microvilli', 'microvilli', dir=(-1, 0.2, 0.2)),
            Lab('Mitochondrion', 'mitochondria', dir=(0.3, -0.8, 0.5))]


def build_monocyte():
    path = leukocyte('monocyte', seed=5)
    return [Lab('Kidney / horseshoe-shaped nucleus', 'nucleus', near=(4, -7, 4)),
            Lab('Vacuoles', 'vacuoles', near=(5, -6, -3)),
            Lab('Fine granules (lysosomes)', 'granules', near=(6, -2, -4)),
            Lab('Ruffled membrane', 'membrane', dir=(-0.6, 0.3, 1))]


def platelet_into(mbm, c, scale=1.0, axis=(0, 0, 1), seg=40, ring=24):
    """Resting discoid platelet (lens ~3 x 0.9 um) into a builder."""
    def lens(p):
        return V((p.x, p.y, p.z * (0.55 + 0.45 * (1 - p.x * p.x - p.y * p.y))))
    return mbm.sphere(c, (1.5 * scale, 1.4 * scale, 0.45 * scale), rot=rot_to((0, 0, 1), axis), seg=seg, ring=ring, deform=lens,
                      rough=0.03, freq=2.5)


def build_platelet():
    rng = random.Random(9)
    m_mem = mat('platelet_membrane', '#d7a6cf', 0.5, sheen=0.4)
    m_alpha = mat('alpha_granules', '#e7bf4f', 0.45)
    m_dense = mat('dense_granules', '#2a1f2e', 0.35)
    m_mt = mat('marginal_microtubules', '#3fb6a8', 0.45)
    m_ocs = mat('open_canalicular_system', '#c2e2f0', 0.4)
    m_mito = mat('platelet_mitochondria', '#e58a3e', 0.45)
    m_act = mat('activated_platelet', '#c98fbe', 0.5, sheen=0.4)
    # resting platelet, cut away
    def lens(p):
        return V((p.x, p.y, p.z * (0.55 + 0.45 * (1 - p.x * p.x - p.y * p.y))))
    mb = MB()
    mb.sphere((0, 0, 0), (1.5, 1.4, 0.45), seg=72, ring=48, deform=lens, rough=0.02, freq=2.5, seed=2)
    mb.cut(QUARTER)
    mb.solidify(0.05)
    mb.bm.normal_update()
    for f in mb.bm.faces:
        f.material_index = 1 if f.normal.dot(f.calc_center_median().normalized()) < -0.3 else 0
    mb.obj('membrane', [m_mem, mat('platelet_cytoplasm', '#e8c9e0', 0.7)], sharp=70)
    inside = lambda q: (q.x / 1.35) ** 2 + (q.y / 1.25) ** 2 + (q.z / 0.3) ** 2 < 1 and not in_quarter(q, (0, 0, 0), 0.1)
    ab = MB()
    for q in scatter_in(55, (1.3, 1.2, 0.25), keep=inside, rng=rng):
        ab.sphere(q, rng.uniform(0.1, 0.16), seg=12, ring=8)
    ab.obj('alpha_granules', m_alpha)
    db = MB()
    for q in scatter_in(7, (1.1, 1.0, 0.2), keep=inside, rng=rng):
        db.ico(q, 0.08, 2)
    db.obj('dense_granules', m_dense)
    # marginal band: coiled microtubule bundle at the rim
    mt = MB()
    for k in range(4):
        pts = []
        for i in range(161):
            a = math.radians(90 + 270 * i / 160)
            rr = 1.33 + 0.025 * math.sin(i * 0.8 + k * 1.6)
            pts.append(V((rr * math.cos(a) * 1.0, rr * math.sin(a) * 0.93, 0.025 * math.cos(i * 0.8 + k * 1.6))))
        mt.sweep(pts, 0.018, seg=5)
    mt.obj('marginal_microtubule_band', m_mt)
    oc = MB()
    for k in range(6):
        p = V((rng.uniform(-0.9, 0.4), rng.uniform(-0.2, 0.9), 0))
        pts = [p]
        d = rand_unit(rng); d.z *= 0.1
        for i in range(10):
            d = (d + rand_unit(rng) * 0.6); d.z *= 0.1; d.normalize()
            q = pts[-1] + d * 0.12
            if not inside(q):
                break
            pts.append(q)
        if len(pts) > 2:
            oc.sweep(catmull(pts, 3), 0.035, seg=6)
    oc.obj('open_canalicular_system', m_ocs)
    mm = MB()
    for q in [V((-0.7, 0.5, 0.02)), V((0.4, 0.8, -0.02))]:
        mm.sphere(q, (0.16, 0.11, 0.1), seg=12, ring=8)
    mm.obj('mitochondria', m_mito)
    # activated platelet: spread body with filopodia
    ac = V((4.4, 0.0, 0.0))
    am = MB()
    am.sphere(ac, (1.25, 1.2, 0.75), seg=48, ring=32, rough=0.15, freq=2.5, seed=5,
              deform=lambda p: V((p.x, p.y, p.z * (1 - 0.25 * abs(p.z)))))
    for d in fib_sphere(18, 0.5, rng):
        d = V((d.x, d.y, d.z * 0.5)).normalized()
        L = rng.uniform(1.4, 3.0)
        bend = rand_unit(rng) * 0.4
        pts = [ac + d * 0.8, ac + d * (0.9 + L * 0.5) + bend * L * 0.2, ac + d * (0.9 + L) + bend * L * 0.4]
        am.sweep(catmull(pts, 5), lambda t: 0.16 * (1 - t) + 0.035, seg=6)
    am.obj('activated', m_act)
    rotate_all(rx=40, rz=-10)
    return [Lab('Resting disc ~2-3 µm', 'membrane', dir=(-1, 0.3, 0.4)),
            Lab('Alpha granules (clotting proteins)', 'alpha_granules', near=(0.8, -0.6, 0.8)),
            Lab('Dense granules (ADP, calcium, serotonin)', 'dense_granules', near=(0.5, -1.0, 1.0)),
            Lab('Marginal microtubule band keeps the disc shape', 'marginal_microtubule_band', dir=(0.6, -0.8, 0.2)),
            Lab('Activated platelet with spiky filopodia', 'activated', dir=(0.6, -0.3, 1.0))]


def build_blood():
    rng = random.Random(21)
    m_wall = mat('vessel_wall', '#e7a3a6', 0.45, alpha=0.38)
    m_endo = mat('endothelial_nuclei', '#8a5aa8', 0.5)
    m_plasma = mat('plasma', '#f3d98a', 0.2, alpha=0.1)
    m_rbc = mat('rbc', '#c4222b', 0.38, sheen=0.3)
    m_neu = mat('neutrophil_membrane', '#ead7df', 0.55, sheen=0.4)
    m_lym = mat('lymphocyte_membrane', '#b9cbe8', 0.5, sheen=0.4)
    m_plt = mat('platelets', '#d7a6cf', 0.5)
    Rv, Lh = 14.5, 30.0
    # vessel wall: tube along x, front-top quarter cut open
    wb = MB()
    wb.grid_surface(lambda u, v: (-Lh + 2 * Lh * u, Rv * math.cos(2 * math.pi * v), Rv * math.sin(2 * math.pi * v)), 60, 96, closed_v=True)
    wb.cut([((0, 0, 0), (0, -1, 0)), ((0, 0, 0), (0, 0, 1))])
    wb.solidify(1.0)
    wb.obj('vessel_wall', m_wall, sharp=60)
    eb = MB()
    for i in range(14):
        a = rng.uniform(0, 2 * math.pi)
        x = rng.uniform(-Lh + 4, Lh - 4)
        p = V((x, Rv * math.cos(a), Rv * math.sin(a)))
        if p.y < 0 and p.z > 0:
            continue
        n = V((0, math.cos(a), math.sin(a)))
        eb.sphere(p - n * 0.55, (3.2, 1.4, 0.55), rot=rot_to((0, 0, 1), n) @ Matrix.Rotation(0, 3, 'Z'), seg=16, ring=10)
    eb.obj('endothelial_cell_nuclei', m_endo)
    pb = MB()
    pb.grid_surface(lambda u, v: (-Lh + 2 * Lh * u, (Rv - 1.3) * math.cos(2 * math.pi * v), (Rv - 1.3) * math.sin(2 * math.pi * v)), 4, 64, closed_v=True)
    pb.cut([((0, 0, 0), (0, -1, 0)), ((0, 0, 0), (0, 0, 1))])
    pb.obj('plasma', m_plasma)
    # white cells (neutrophil rolling on the back wall, lymphocyte in the stream)
    wbc_c = [V((-11.0, Rv - 7.0, -3.0)), V((15.0, 4.0, -2.0))]
    leukocyte('neutrophil', simple=True, center=wbc_c[0], seed=31)
    leukocyte('lymphocyte', simple=True, center=wbc_c[1], seed=32)
    view = V((0.55, -0.85, 0.42)).normalized()

    def blocks_view(p):  # keep a line of sight from the camera to the white cells
        for wc, r in ((wbc_c[0], 7.5), (wbc_c[1], 6.0)):
            d = p - wc
            t = d.dot(view)
            if t > 0 and (d - view * t).length < r:
                return True
        return False
    # platelets
    placed = [(wbc_c[0], 6.4), (wbc_c[1], 4.6)]
    plt = MB()
    plt_c = []
    while len(plt_c) < 9:
        p = V((rng.uniform(-Lh + 2, Lh - 2), rng.uniform(-11, 11), rng.uniform(-11, 11)))
        if p.y ** 2 + p.z ** 2 > (Rv - 3) ** 2 or any((p - q).length < r + 2 for q, r in placed) or blocks_view(p):
            continue
        platelet_into(plt, p, 0.9, rand_unit(rng), seg=16, ring=10)
        placed.append((p, 1.6))
        plt_c.append(p)
    plt.obj('platelets', m_plt)
    # red cells: rouleaux stacks + free cells
    rb = MB()
    rou = []
    for k, (c0, ax) in enumerate(((V((2, 3, -6)), V((1, 0.3, 0.2))), (V((-20, -2, 2)), V((0.6, 0.8, 0.3))), (V((22, -3, -7)), V((0.9, -0.3, 0.6))))):
        ax = ax.normalized()
        n = 6 + k
        for i in range(n):
            p = c0 + ax * (i - (n - 1) / 2) * 1.75
            rbc_into(rb, p, ax, 1.0, seg=20, ring=12, spin=rng.uniform(0, 6))
        placed.append((c0, 1.75 * n / 2 + 3.2))
        rou.append(c0 + ax * 1.75 * (n - 1) / 2)
    discs = []  # (centre, axis) for an oriented overlap test

    def disc_hits(p, ax):
        rimpts = [p]
        x, y, _ = frame(ax)
        for k in range(12):
            a = k * math.pi / 6
            for rr in (2.0, 3.9):
                rimpts.append(p + (x * math.cos(a) + y * math.sin(a)) * rr)
        for q, bx in discs:
            if (q - p).length > 8.2:
                continue
            for r_ in rimpts:
                d = r_ - q
                h = d.dot(bx)
                if abs(h) < 1.45 and (d - bx * h).length < 4.0:
                    return True
        return False

    for k in range(len(rou)):
        pass
    count = 0
    tries = 0
    while count < 150 and tries < 200000:
        tries += 1
        p = V((rng.uniform(-Lh + 1, Lh - 1), rng.uniform(-Rv + 4, Rv - 4), rng.uniform(-Rv + 4, Rv - 4)))
        if p.y ** 2 + p.z ** 2 > (Rv - 4.0) ** 2:
            continue
        if blocks_view(p) or any((p - q).length < r + 1.6 for q, r in placed if (p - q).length < 30):
            continue
        ax = rand_unit(rng)
        ax = (ax + V((0.9, 0, 0)) * rng.uniform(0, 1)).normalized()  # flow tends to align the discs
        if disc_hits(p, ax):
            continue
        x_, y_, _ = frame(ax)
        if any(((p + (x_ * math.cos(a) + y_ * math.sin(a)) * 3.9).yz.length > Rv - 1.6) for a in (0, 1.57, 3.14, 4.71, 0.78, 2.36, 3.93, 5.5)):
            continue
        discs.append((p, ax))
        rbc_into(rb, p, ax, 1.0, seg=20, ring=12)
        count += 1
    print('RBC free', count, 'rouleaux', len(rou))
    rb.obj('red_blood_cells', m_rbc)
    rotate_all(rz=0)
    return [Lab('Red blood cells (~45% of blood volume)', 'red_blood_cells', near=(0, -3, 12)),
            Lab('Rouleau: red cells stacked like coins', 'red_blood_cells', near=tuple(rou[0] + V((0, -2, 6)))),
            Lab('Neutrophil rolling along the wall', 'neutrophil', near=tuple(wbc_c[0] + V((0, -8, 4)))),
            Lab('Lymphocyte', 'lymphocyte', near=tuple(wbc_c[1] + V((0, -6, 4)))),
            Lab('Platelet', 'platelets', near=tuple(plt_c[0] + V((0, -3, 3)))),
            Lab('Plasma (~55%: water, proteins, salts)', 'plasma', near=(-26, 8, 10)),
            Lab('Vessel wall (endothelium)', 'vessel_wall', dir=(0, 0.6, 1)),
            Lab('Endothelial cell nucleus', 'endothelial_cell_nuclei', near=(5, 10, -14))]


# =====================================================================================================
# ORGANELLES / GENERIC CELL
# =====================================================================================================
def build_mitochondrion():
    m_out = mat('outer_membrane', '#e9853a', 0.45)
    m_in = mat('inner_membrane_cristae', '#f5b46a', 0.5)
    m_atp = mat('atp_synthase', '#f4e08a', 0.4)
    m_gr = mat('matrix_granules', '#5a2a1a', 0.5)
    m_dna = mat('mtdna', '#4fa3e0', 0.4)
    m_rib = mat('mito_ribosomes', '#6b3f8f', 0.5)
    P = {k: MB() for k in ('outer', 'inner', 'atp', 'granules', 'dna', 'ribo')}
    mito_into(P, (0, 0, 0), (1, 0, 0), 2.0, 0.42, cut_dir=(0, -1, 0.35), cristae=11, seed=4, knobs=True, extras=True)
    P['outer'].obj('outer_membrane', m_out, sharp=70)
    P['inner'].obj('inner_membrane_cristae', m_in, sharp=70)
    P['atp'].obj('atp_synthase', m_atp)
    P['granules'].obj('matrix_granules', m_gr)
    P['dna'].obj('mtdna', m_dna)
    P['ribo'].obj('mito_ribosomes', m_rib)
    return [Lab('Outer membrane', 'outer_membrane', dir=(0.2, 0.3, 1)),
            Lab('Inner membrane folded into cristae', 'inner_membrane_cristae', near=(0.3, -0.6, 0.0)),
            Lab('ATP synthase "knobs" on the cristae', 'atp_synthase', near=(-0.35, -0.6, 0.1)),
            Lab('Matrix granules (calcium phosphate)', 'matrix_granules', near=(0.6, -0.6, -0.1)),
            Lab('Mitochondrial DNA loop', 'mtdna', near=(-0.6, -0.6, 0.0)),
            Lab('Intermembrane space', 'outer_membrane', near=(0.95, -0.5, 0.25))]


def build_cell():
    rng = random.Random(17)
    m_mem = [mat('plasma_membrane', '#f0b59a', 0.5, sheen=0.3), mat('cytosol', '#f6dcc4', 0.75)]
    m_ne = [mat('nuclear_envelope', '#7d5bbd', 0.45), mat('nucleoplasm', '#c4ade6', 0.7)]
    m_pore = mat('nuclear_pores', '#2f1d5a', 0.45)
    m_nl = mat('nucleolus', '#3a2170', 0.55)
    m_chr = mat('chromatin', '#6a46ad', 0.55)
    m_rer = mat('rough_er', '#4f7bd0', 0.5)
    m_rib = mat('ribosomes', '#1d2a66', 0.5)
    m_ser = mat('smooth_er', '#5fb6d9', 0.45)
    m_go = mat('golgi_apparatus', '#e2608c', 0.45)
    m_gv = mat('golgi_vesicles', '#f3a3bf', 0.4)
    m_mo = mat('mito_outer', '#e8853a', 0.45)
    m_mi = mat('mito_inner', '#f5b46a', 0.5)
    m_ly = mat('lysosomes', '#86bd55', 0.45)
    m_px = mat('peroxisomes', '#d9c84c', 0.45)
    m_cen = mat('centrioles', '#2fae98', 0.4)
    m_mt = mat('microtubules', '#6fd0c0', 0.45)
    m_act = mat('actin_filaments', '#d8676b', 0.5)
    m_if = mat('intermediate_filaments', '#c8a46a', 0.5)
    m_sv = mat('secretory_vesicles', '#f2d36b', 0.4)
    CR = (10.0, 9.0, 7.5)
    inside = lambda q, m=0.0: (q.x / (CR[0] - 0.6)) ** 2 + (q.y / (CR[1] - 0.6)) ** 2 + (q.z / (CR[2] - 0.6)) ** 2 < 1 and not in_quarter(q, (0, 0, 0), m)
    membrane_shell('plasma_membrane', m_mem, CR, rough=0.03, freq=2.0, seed=3, seg=128, ring=80, thick=0.18)
    # ---- nucleus: double membrane (outer+inner) with pores, cut away with the cell
    NC = V((-0.8, 1.0, 0.2))
    NR = (3.6, 3.4, 3.2)
    nb = MB()
    for k, sc in enumerate((1.0, 0.93)):
        nb.mi = 0
        sub = MB()
        sub.sphere(NC, tuple(r_ * sc for r_ in NR), seg=72, ring=44, rough=0.02, freq=2, seed=11)
        sub.cut([(V(NC) + V((0, 0, 0)), (1, 0, 0)), (V(NC), (0, -1, 0))]).solidify(0.06)
        sub.bm.normal_update()
        for f in sub.bm.faces:
            f.material_index = 1 if (k == 1 and f.normal.dot((f.calc_center_median() - NC).normalized()) < -0.3) else 0
        me = bpy.data.meshes.new('_t'); sub.bm.to_mesh(me); sub.bm.free(); nb.bm.from_mesh(me); bpy.data.meshes.remove(me)
    nb.obj('nuclear_envelope', m_ne, sharp=70)
    pb = MB()
    for d in fib_sphere(140, 0.25, rng):
        p = NC + V((d.x * NR[0], d.y * NR[1], d.z * NR[2])) * 0.965
        if in_quarter(p, NC, 0.35):
            continue
        pb.torus(p, d, 0.14, 0.05, seg=10, rseg=5)
        pb.cyl(p - d * 0.06, p + d * 0.06, 0.07, seg=8)
    pb.obj('nuclear_pores', m_pore)
    nl = MB()
    nl.sphere(NC + V((0.4, 0.3, 0.6)), (1.2, 1.05, 1.0), seg=32, ring=20, rough=0.18, freq=2.2, seed=5)
    nl.obj('nucleolus', m_nl)
    ch = MB()
    for k in range(10):
        p = NC + rand_unit(rng) * 1.8
        pts = [p]
        d = rand_unit(rng)
        for i in range(40):
            d = (d + rand_unit(rng) * 0.8).normalized()
            q = pts[-1] + d * 0.25
            qq = q - NC
            if (qq.x / 3.1) ** 2 + (qq.y / 2.9) ** 2 + (qq.z / 2.7) ** 2 > 1 or in_quarter(q, NC, 0.1):
                d = -d
                q = pts[-1] + d * 0.25
            pts.append(q)
        ch.sweep(catmull(pts, 2), 0.07, seg=5)
    for d in fib_sphere(40, 0.3, rng):  # heterochromatin patches under the envelope
        p = NC + V((d.x * NR[0], d.y * NR[1], d.z * NR[2])) * 0.86
        if in_quarter(p, NC, 0.5):
            continue
        ch.sphere(p, (0.55, 0.45, 0.16), rot=rot_to((0, 0, 1), d), seg=12, ring=8, rough=0.2, freq=3, seed=rng.randint(0, 50))
    ch.obj('chromatin', m_chr)
    # ---- rough ER: stacked, wavy cisternae wrapping the nucleus, studded with ribosomes
    rer = MB()
    rib_pts = []
    for k, rad in enumerate((4.4, 5.1, 5.8, 6.5)):
        def sheet(u, v, rad=rad, k=k):
            th = math.radians(100 + 200 * u)     # around z (left/back side of the nucleus)
            ph = math.radians(-55 + 105 * v)
            w = 1 + 0.045 * math.sin(th * 7 + k) * math.cos(ph * 5 + k * 0.7)
            return NC + V((math.cos(th) * math.cos(ph) * rad * w, math.sin(th) * math.cos(ph) * rad * 0.95 * w, math.sin(ph) * rad * 0.8 * w))
        sub = MB()
        sub.grid_surface(sheet, 56, 22)
        sub.cut(QUARTER)
        sub.solidify(0.12)
        for v in sub.bm.verts:
            if rng.random() < 0.09:
                rib_pts.append(v.co.copy())
        rer.add_bm(sub.bm)
    rer.obj('rough_er', m_rer, sharp=70)
    rb = MB()
    for p in rib_pts:
        q = p + rand_unit(rng) * 0.08
        if inside(q, 0.1):
            rb.ico(q, 0.07, 0)
    for q in scatter_in(250, (CR[0] - 1, CR[1] - 1, CR[2] - 1), keep=lambda q: inside(q, 0.2) and (q - NC).length > 4.2, rng=rng):
        rb.ico(q, 0.06, 0)  # free ribosomes / polysomes
    rb.obj('ribosomes', m_rib)
    # ---- smooth ER: branching tubular network (lower-left region)
    se = MB()
    starts = [NC + V((-4.6, -1.0, -2.2)), NC + V((-3.5, 2.5, -3.0)), NC + V((-5.0, 1.5, 1.6))]
    for s0 in starts:
        stack = [(s0, rand_unit(rng), 0)]
        while stack:
            p, d, depth = stack.pop()
            pts = [p]
            for i in range(6):
                d = (d + rand_unit(rng) * 0.5).normalized()
                q = pts[-1] + d * 0.45
                if not inside(q, 0.4) or (q - NC).length < 4.0:
                    break
                pts.append(q)
            if len(pts) > 2:
                se.sweep(catmull(pts, 3), 0.11, seg=6)
                if depth < 4:
                    for _ in range(2):
                        stack.append((pts[-1], (d + rand_unit(rng)).normalized(), depth + 1))
    se.obj('smooth_er', m_ser)
    # ---- Golgi apparatus: 6 curved cisternae with dilated rims + budding vesicles
    GC = V((4.6, 3.2, 1.2))
    gax = (GC - NC).normalized()  # cis face toward the nucleus
    gx, gy, gz = frame(gax)
    go = MB()
    gv = MB()
    for k in range(6):
        off = (k - 2.5) * 0.36
        a, b = 2.4 - abs(k - 2.5) * 0.18, 1.35 - abs(k - 2.5) * 0.08
        def cist(u, v, off=off, a=a, b=b):
            ang = 2 * math.pi * u
            rr = v
            x_, y_ = a * rr * math.cos(ang), b * rr * math.sin(ang)
            z_ = off - 0.32 * ((x_ / 2.4) ** 2 + (y_ / 1.4) ** 2) * 2.2
            return GC + gx * x_ + gy * y_ + gz * z_
        sub = MB()
        sub.grid_surface(cist, 40, 6, closed_u=True)
        bmesh.ops.remove_doubles(sub.bm, verts=sub.bm.verts[:], dist=1e-4)
        sub.solidify(0.09)
        go.add_bm(sub.bm)
        rim = [cist(i / 60, 1.0) for i in range(60)]
        go.sweep(rim, lambda t: 0.1 + 0.05 * math.sin(t * 37) ** 2, seg=6, closed=True)
        for i in range(5):
            u = rng.random()
            p = cist(u, 1.0)
            out = (p - (GC + gz * off)).normalized()
            gv.sphere(p + out * rng.uniform(0.25, 0.45), rng.uniform(0.13, 0.2), seg=10, ring=7)
    for q in scatter_in(26, (2.8, 2.8, 2.8), GC + gax * 1.8, keep=lambda q: inside(q, 0.3), rng=rng):
        gv.sphere(q, rng.uniform(0.14, 0.22), seg=10, ring=7)
    go.obj('golgi_apparatus', m_go)
    gv.obj('golgi_vesicles', m_gv)
    sv = MB()
    for q in scatter_in(14, (CR[0] - 1.2, CR[1] - 1.2, CR[2] - 1.2), keep=lambda q: inside(q, 0.4) and (q - GC).length < 6.5 and (q - NC).length > 4.5, rng=rng):
        sv.sphere(q, rng.uniform(0.25, 0.38), seg=12, ring=8)
    sv.obj('secretory_vesicles', m_sv)
    # ---- mitochondria: whole ones + two opened ones facing the viewer
    P = {'outer': MB(), 'inner': MB()}
    W = {'outer': MB()}
    view = V((0.55, -0.85, 0.42)).normalized()
    placed = [(NC, 4.6), (GC, 2.8)]
    cut_spots = [(V((2.2, 2.6, -3.3)), V((1, 0.15, 0.2))), (V((-4.5, -2.6, -2.0)), V((0.2, 0.3, 1)))]
    for c0, ax in cut_spots:
        mito_into(P, c0, ax, 2.6, 0.55, cut_dir=view, cristae=8, seed=rng.randint(0, 99))
        placed.append((c0, 1.6))
    n = 0
    while n < 16:
        q = V((rng.uniform(-9, 9), rng.uniform(-8, 8), rng.uniform(-6.5, 6.5)))
        ax = rand_unit(rng)
        Lm = rng.uniform(1.8, 3.0)
        if not all(inside(q + ax * (Lm / 2 + 0.6) * s_, 1.0) for s_ in (-1, 0, 1)) or any((q - p).length < r_ + 1.4 for p, r_ in placed):
            continue
        mito_into(W, q, ax, Lm, rng.uniform(0.35, 0.5), seed=n, bend=rng.uniform(-0.8, 0.8))
        placed.append((q, 1.5))
        n += 1
    W['outer'].obj('mitochondria', m_mo)
    j = P['outer'].obj('_mo', m_mo, sharp=70)
    k = P['inner'].obj('_mi', m_mi, sharp=70)
    join('mitochondrion_cutaway', [j, k])
    # ---- lysosomes & peroxisomes
    ly = MB()
    for q in scatter_in(9, (8, 7.5, 6), keep=lambda q: inside(q, 0.8) and all((q - p).length > r_ + 0.8 for p, r_ in placed), rng=rng):
        ly.sphere(q, rng.uniform(0.35, 0.6), seg=16, ring=10, rough=0.08, freq=3, seed=rng.randint(0, 50))
        placed.append((q, 0.7))
    ly.obj('lysosomes', m_ly)
    px = MB()
    for q in scatter_in(7, (8, 7.5, 6), keep=lambda q: inside(q, 0.8) and all((q - p).length > r_ + 0.6 for p, r_ in placed), rng=rng):
        px.sphere(q, rng.uniform(0.28, 0.38), seg=14, ring=9)
        px.mi = 0
        placed.append((q, 0.5))
    px.obj('peroxisomes', m_px)
    # ---- centrosome: two orthogonal centrioles, each 9 triplets of microtubules (shown ~2x for visibility)
    CC = V((1.6, 1.0, -3.4))
    ce = MB()
    for axis in (V((0, 0, 1)), V((1, 0, 0))):
        x_, y_, z_ = frame(axis)
        base = CC + (axis * 0.0 if axis.z else V((0.55, 0, 0.55)))
        for i in range(9):
            a = 2 * math.pi * i / 9
            radial = x_ * math.cos(a) + y_ * math.sin(a)
            tang = -x_ * math.sin(a) + y_ * math.cos(a)
            for t in range(3):  # A, B, C tubules, blade tilted ~30-40 degrees
                off = radial * (0.21 + t * 0.045) + tang * (t * 0.035)
                ce.cyl(base + off - axis * 0.45, base + off + axis * 0.45, 0.026, seg=8)
    ce.obj('centrioles', m_cen)
    mt = MB()
    for d in fib_sphere(36, 0.3, rng):
        pts = [CC]
        dd = d
        for i in range(30):
            dd = (dd + rand_unit(rng) * 0.15).normalized()
            q = pts[-1] + dd * 0.45
            if not inside(q, 0.2):
                break
            if (q - NC).length < 3.9:
                dd = (q - NC).normalized()
                q = pts[-1] + dd * 0.45
            pts.append(q)
        if len(pts) > 3:
            mt.sweep(catmull(pts, 2), 0.035, seg=5)
    mt.obj('microtubules', m_mt)
    ac = MB()
    for d in fib_sphere(900, 0.5, rng):  # cortical actin mesh just under the membrane
        p = V((d.x * (CR[0] - 0.35), d.y * (CR[1] - 0.35), d.z * (CR[2] - 0.35)))
        if in_quarter(p, (0, 0, 0), 0.5):
            continue
        t_ = d.cross(rand_unit(rng)).normalized()
        ac.cyl(p - t_ * 0.45, p + t_ * 0.45, 0.022, seg=4, caps=False)
    ac.obj('actin_filaments', m_act)
    inf = MB()
    for d in fib_sphere(22, 0.4, rng):
        p0 = NC + V((d.x * NR[0], d.y * NR[1], d.z * NR[2]))
        p1 = V((d.x * (CR[0] - 0.4), d.y * (CR[1] - 0.4), d.z * (CR[2] - 0.4)))
        mid = p0.lerp(p1, 0.5) + rand_unit(rng) * 0.8
        if in_quarter(p0, (0, 0, 0), 0.2) or in_quarter(mid, (0, 0, 0), 0.2) or in_quarter(p1, (0, 0, 0), 0.2):
            continue
        inf.sweep(catmull([p0, mid, p1], 6), 0.04, seg=5)
    inf.obj('intermediate_filaments', m_if)
    return [Lab('Plasma membrane', 'plasma_membrane', dir=(-0.4, -0.5, 1)),
            Lab('Nucleus (double nuclear envelope)', 'nuclear_envelope', near=NC + V((0, -1, 5))),
            Lab('Nuclear pore', 'nuclear_pores', near=NC + V((-3, -3, 2))),
            Lab('Nucleolus (makes ribosomes)', 'nucleolus', near=NC + V((3, -3, 2))),
            Lab('Rough ER with ribosomes', 'rough_er', near=NC + V((-3, -6, -2))),
            Lab('Golgi apparatus', 'golgi_apparatus', near=GC + V((2, -4, 2))),
            Lab('Mitochondrion (cut open: cristae)', 'mitochondrion_cutaway', near=cut_spots[0][0] + V((1, -3, 0))),
            Lab('Centrosome: 2 centrioles at right angles', 'centrioles', near=CC + V((1, -3, -1)))]


# =====================================================================================================
# NEURON & SYNAPSE
# =====================================================================================================
def build_neuron():
    rng = random.Random(3)
    m_soma = [mat('neuron_membrane', '#c792d9', 0.45, sheen=0.3), mat('neuron_cytoplasm', '#e7c9ef', 0.7)]
    m_nuc = mat('neuron_nucleus', '#f1e6f6', 0.5)
    m_nl = mat('neuron_nucleolus', '#4a2a7a', 0.5)
    m_nis = mat('nissl_bodies', '#3d3f9e', 0.55)
    m_den = mat('dendrites', '#bb82d0', 0.5)
    m_sp = mat('dendritic_spines', '#d39be6', 0.45)
    m_ax = mat('axon', '#d8a6ea', 0.4)
    m_my = mat('myelin_sheath', '#f6f1e4', 0.35, sheen=0.3)
    m_sw = mat('schwann_cell_nuclei', '#7d6bb0', 0.5)
    m_node = mat('nodes_of_ranvier', '#f2c443', 0.4, emit='#f2c443', emit_k=0.25)
    m_bt = mat('synaptic_terminals', '#ef9f45', 0.4)
    m_ves = mat('terminal_vesicles', '#fff1b8', 0.35)
    SR = (14.0, 12.5, 11.5)
    hill = V((1, 0, 0))
    dend_dirs = [V(d).normalized() for d in ((-1, 0.2, 0.5), (-0.7, -0.3, -0.8), (-0.3, 0.6, 1), (0.1, -0.5, 1), (0.2, 0.6, -1),
                                            (-0.9, 0.8, -0.1), (-0.5, -0.9, 0.2), (0.4, 0.4, 1))]
    bumps = [(d, 0.35, 0.35) for d in dend_dirs] + [(hill, 0.25, 0.45)]
    membrane_shell('soma', m_soma, SR, rough=0.04, freq=2.5, seed=8, seg=112, ring=72, bumps=bumps, thick=0.35)
    nb = MB()
    NC = V((-1.0, 0.8, 0.5))
    nb.sphere(NC, (5.6, 5.3, 5.2), seg=48, ring=32, rough=0.03, seed=2)
    nb.obj('nucleus', m_nuc)
    nl = MB()
    nl.sphere(NC + V((1.0, -1.8, 1.2)), 1.8, seg=24, ring=16, rough=0.1, freq=2, seed=3)
    nl.obj('nucleolus', m_nl)
    ni = MB()
    for q in scatter_in(70, (SR[0] * 0.85, SR[1] * 0.85, SR[2] * 0.85), avoid=lambda q: in_quarter(q, (0, 0, 0), 0.8) or (q - NC).length < 6.8
                        or (q.x > 4 and abs(q.y) < 4 and abs(q.z) < 4), rng=rng):
        ni.sphere(q, (rng.uniform(0.9, 1.6), rng.uniform(0.6, 1.1), rng.uniform(0.25, 0.4)), rot=(rng.uniform(0, 3), rng.uniform(0, 3), rng.uniform(0, 3)),
                  seg=12, ring=8, rough=0.25, freq=2, seed=rng.randint(0, 99))
    ni.obj('nissl_bodies', m_nis)
    # ---- dendritic trees (skin modifier) with spines
    spines = MB()
    trees = []
    for k, d in enumerate(dend_dirs):
        start = V((d.x * SR[0], d.y * SR[1], d.z * SR[2])) * 0.85
        pts, radii, edges = [start], [3.4], []

        def grow(i0, d, L, r, depth):
            p0 = V(pts[i0])
            mid = p0 + (d + rand_unit(rng) * 0.25).normalized() * L * 0.5
            p1 = mid + (d + rand_unit(rng) * 0.25).normalized() * L * 0.5
            for q, rr in ((mid, r * 1.05), (p1, r)):
                pts.append(q); radii.append(rr); edges.append((len(pts) - 2 if q is p1 else i0, len(pts) - 1))
            if depth >= 1:
                for t in (0.25, 0.5, 0.75, 1.0):
                    pass
            if depth <= 2:  # spines on the thinner branches
                seg_pts = [p0.lerp(mid, t / 4) for t in range(4)] + [mid.lerp(p1, t / 4) for t in range(5)]
                for q in resample(seg_pts, 2.6)[1:]:
                    n = rand_unit(rng)
                    tdir = (p1 - p0).normalized()
                    n = (n - tdir * n.dot(tdir)).normalized()
                    base = q + n * r * 0.8
                    tip = base + n * rng.uniform(0.9, 1.6)
                    spines.cyl(base, tip, 0.13, 0.11, seg=5, caps=False)
                    spines.ico(tip + n * 0.15, rng.uniform(0.3, 0.42), 0)
            if depth == 0:
                return
            for s_ in (-1, 1):
                nd = (Matrix.Rotation(s_ * rng.uniform(0.35, 0.6), 3, d.orthogonal()) @ d + rand_unit(rng) * 0.2).normalized()
                grow(len(pts) - 1, nd, L * 0.78, r * 0.68, depth - 1)
        grow(0, d, 10.0, 2.6, 4)
        trees.append(skin_tree(f'_dend{k}', m_den, pts, radii, edges, subdiv=1))
    join('dendrites', trees)
    spines.obj('dendritic_spines', m_sp)
    # ---- axon: hillock -> initial segment -> myelinated internodes -> terminal arbor
    ax_r = 1.4
    axpath = [V((SR[0] * 0.6, 0, 0)), V((SR[0] + 6, 0, 0))]
    x = SR[0] + 6
    internode, gap = 24.0, 1.6
    xs = []
    x0 = SR[0] + 14.0
    for i in range(4):
        xs.append((x0 + i * (internode + gap), x0 + i * (internode + gap) + internode))
    xend = xs[-1][1] + 6
    wav = lambda x_: V((x_, 1.2 * math.sin(x_ / 23.0), -8.0 * (1 - math.cos(max(0.0, x_ - 20.0) / 60.0))))
    axpts = [V((SR[0] * 0.5, 0, 0))] + [wav(t) for t in [SR[0] + 2 + i * 2.0 for i in range(int((xend - SR[0] - 2) / 2.0) + 1)]]
    am = MB()
    am.sweep(axpts, lambda t: ax_r, seg=12)
    # hillock cone
    am.sweep([V((SR[0] * 0.55, 0, 0)), V((SR[0] + 1.0, 0, 0)), V((SR[0] + 5, 0.1, 0.1)), wav(SR[0] + 9)],
             [4.2, 3.0, 1.9, ax_r], seg=16)
    am.obj('axon', m_ax)
    hb = MB()
    hb.sweep([V((SR[0] + 0.8, 0, 0)), V((SR[0] + 5, 0.1, 0.1)), wav(SR[0] + 9)], [3.15, 2.0, ax_r * 1.08], seg=16, caps=False)
    hb.obj('axon_hillock', mat('axon_hillock', '#e7b8f2', 0.4))
    my = MB()
    sw = MB()
    nodes = MB()
    for i, (a, b) in enumerate(xs):
        pts = [wav(a + (b - a) * t / 40) for t in range(41)]
        prof = lambda t: ax_r + 1.5 * min(1.0, (min(t, 1 - t) / 0.06)) ** 0.5
        if i == 1:  # cut-open internode: concentric lamellae of the Schwann cell membrane wrapped around the axon
            for k in range(5):
                rk = ax_r + 0.15 + k * 0.28
                sub = MB()
                sub.sweep(pts, lambda t, rk=rk: min(rk, ax_r + 0.15 + (rk - ax_r) * min(1.0, (min(t, 1 - t) / 0.06)) ** 0.5), seg=32, caps=False)
                sub.cut([((0, 0, 0), (0, -1, 0)), ((0, 0, 0), (0, 0, 1))])
                sub.solidify(0.08)
                my.add_bm(sub.bm)
        else:
            my.sweep(pts, prof, seg=24)
        mid = wav((a + b) / 2)
        if i != 1:
            sw.sphere(mid + V((0, 0, ax_r + 1.45)), (6.0, 1.8, 0.7), seg=20, ring=12, rough=0.05, seed=i)
        else:
            sw.sphere(mid + V((0, ax_r + 1.4, 0.4)), (6.0, 0.7, 1.8), seg=20, ring=12, rough=0.05, seed=i)
        if i < len(xs) - 1:
            nx = b + gap / 2
            nodes.sweep([wav(nx - gap * 0.45), wav(nx + gap * 0.45)], ax_r * 1.12, seg=16)
    my.obj('myelin_sheath', m_my, sharp=70)
    sw.obj('schwann_cell_nuclei', m_sw)
    nodes.obj('nodes_of_ranvier', m_node)
    # terminal arbor
    tb = MB()
    tv = MB()
    end = wav(xend)
    tips = []
    for j in range(4):
        a = math.radians(-50 + j * 33)
        d = V((math.cos(a), 0.35 * math.sin(j * 2.1), math.sin(a)))
        mid = end + d * 7 + rand_unit(rng) * 1.5
        tip = mid + (d + rand_unit(rng) * 0.3).normalized() * 6
        tb.sweep(catmull([end, mid, tip], 6), lambda t: 0.9 - 0.4 * t, seg=10)
        tips.append(tip)
    for j, t in enumerate(tips):
        if j == 1:  # one bouton opened to show synaptic vesicles
            sub = MB()
            sub.sphere(t, 2.4, seg=32, ring=20)
            sub.cut([(t, (0, -1, 0))]).solidify(0.15)
            tb.add_bm(sub.bm)
            for q in scatter_in(60, (2.0, 2.0, 2.0), t, keep=lambda q: q.y - t.y > 0.2, rng=rng):
                tv.ico(q, 0.25, 1)
        else:
            tb.sphere(t, 2.4, seg=24, ring=16, rough=0.05, seed=j)
    tb.obj('synaptic_terminals', m_bt, sharp=70)
    tv.obj('synaptic_vesicles', m_ves)
    xm = xs[1]
    return [Lab('Cell body (soma)', 'soma', dir=(-0.3, 0.3, 1)),
            Lab('Nucleus with large nucleolus', 'nucleolus', near=(3, -10, 6)),
            Lab('Nissl bodies (rough ER: protein factories)', 'nissl_bodies', near=(4, -9, -4)),
            Lab('Dendrites with spines (inputs)', 'dendritic_spines', near=(-40, -5, 25)),
            Lab('Axon hillock (impulse starts here)', 'axon_hillock', near=(SR[0] + 3, -3, 4)),
            Lab('Myelin sheath (Schwann cell, cut open)', 'myelin_sheath', near=tuple(wav((xs[1][0] + xs[1][1]) / 2) + V((0, -6, 6)))),
            Lab('Node of Ranvier', 'nodes_of_ranvier', near=tuple(wav(xs[0][1] + gap / 2) + V((0, -4, 4)))),
            Lab('Synaptic terminals (outputs)', 'synaptic_terminals', near=tuple(tips[2] + V((2, -3, 3))))]


def build_synapse():
    rng = random.Random(44)
    m_pre = [mat('presynaptic_membrane', '#e9a04f', 0.45), mat('presynaptic_cytoplasm', '#f6d8b0', 0.7)]
    m_post = [mat('postsynaptic_membrane', '#a989d6', 0.45), mat('postsynaptic_cytoplasm', '#ddd0f0', 0.7)]
    m_ves = mat('synaptic_vesicles', '#fff0b0', 0.3, coat=0.3)
    m_nt = mat('neurotransmitter', '#3fd0e0', 0.3, emit='#3fd0e0', emit_k=0.4)
    m_psd = mat('postsynaptic_density', '#3b2a6e', 0.6)
    m_rec = mat('receptors', '#2fb36d', 0.4)
    m_ca = mat('calcium_channels', '#e0453a', 0.4)
    m_az = mat('active_zone', '#8a4b20', 0.6)
    m_mo = mat('mito_outer', '#e8853a', 0.45)
    m_mi = mat('mito_inner', '#f5b46a', 0.5)
    m_ast = mat('astrocyte_process', '#9fd6c8', 0.5, alpha=0.45)
    cleft = 0.020   # 20 nm
    # presynaptic bouton: rounded bulb whose underside is flattened against the cleft (z = +cleft/2)
    zb = cleft / 2

    def bouton(p):
        q = V((p.x * 0.62, p.y * 0.62, p.z * 0.5 + 0.5))
        return q

    pb = MB()
    pb.sphere((0, 0, 0), 1.0, seg=96, ring=64)
    for v in pb.bm.verts:
        p = bouton(v.co)
        p.z = max(p.z, 0.2) - 0.2 + zb
        v.co = p
    # axon stalk on top
    stalk = MB()
    stalk.sweep([V((0.0, 0.0, 0.62)), V((0.05, 0.0, 1.05)), V((0.2, 0.05, 1.5))], [0.3, 0.17, 0.15], seg=24, caps=False)
    pb.add_bm(stalk.bm)
    pb.cut([((0, 0, 0), (0, -1, 0))]).solidify(0.008)
    pb.bm.normal_update()
    cc = V((0, 0, 0.5))
    for f in pb.bm.faces:
        c = f.calc_center_median()
        f.material_index = 1 if f.normal.dot((c - V((0, 0, max(0.3, min(c.z, 1.5))))).normalized()) < -0.3 else 0
    pb.obj('presynaptic_bouton', m_pre, sharp=70)
    # postsynaptic spine head + neck + dendrite shaft
    sp = MB()
    sp.sphere((0, 0, 0), 1.0, seg=96, ring=64)
    for v in sp.bm.verts:
        p = V((v.co.x * 0.55, v.co.y * 0.55, v.co.z * 0.33 - 0.33))
        p.z = min(p.z, -0.1) + 0.1 - zb
        v.co = p
    neck = MB()
    neck.sweep([V((0, 0, -0.4)), V((0.0, 0.0, -0.8)), V((0.03, 0, -1.22))], [0.25, 0.12, 0.2], seg=24, caps=False)
    sp.add_bm(neck.bm)
    sh = MB()
    sh.sweep([V((-1.1, 0.0, -1.6)), V((0, 0.0, -1.55)), V((1.1, 0, -1.6))], 0.38, seg=40)
    sp.add_bm(sh.bm)
    sp.cut([((0, 0, 0), (0, -1, 0))]).solidify(0.008)
    sp.bm.normal_update()
    for f in sp.bm.faces:
        c = f.calc_center_median()
        ref = V((0, 0, -0.3)) if c.z > -0.6 else (V((0, 0, c.z)) if c.z > -1.2 else V((c.x, 0, -1.7)))
        f.material_index = 1 if f.normal.dot((c - ref).normalized()) < -0.3 else 0
    sp.obj('postsynaptic_spine', m_post, sharp=70)
    # PSD: thick dark plaque under the postsynaptic membrane
    psd = MB()
    psd.sphere((0, 0, -zb - 0.03), (0.3, 0.3, 0.025), seg=40, ring=12)
    psd.cut([((0, 0, 0), (0, -1, 0))], solid_cap=True)
    psd.obj('postsynaptic_density', m_psd, sharp=70)
    # receptors (AMPA/NMDA-type ion channels) spanning the postsynaptic membrane
    rc = MB()
    for _ in range(70):
        a = rng.uniform(0, 2 * math.pi); rr = math.sqrt(rng.random()) * 0.27
        x, y = rr * math.cos(a), rr * math.sin(a)
        if y < 0.005:
            continue
        b = V((x, y, -zb - 0.006))
        rc.cyl(b, b + V((0, 0, 0.014)), 0.0065, 0.0055, seg=6)
        rc.torus(b + V((0, 0, 0.0145)), (0, 0, 1), 0.0045, 0.0018, seg=8, rseg=4)
    rc.obj('receptors', m_rec)
    # vesicles (~40 nm): cluster near the active zone, a few docked, two fusing (omega figures)
    vb = MB()
    vr = 0.02
    placed = []
    for _ in range(4000):
        if len(placed) >= 210:
            break
        q = V((rng.gauss(0, 0.22), abs(rng.gauss(0.0, 0.22)) + 0.025, zb + 0.03 + abs(rng.gauss(0, 0.22))))
        qq = V((q.x / 0.58, q.y / 0.58, (q.z - 0.3) / 0.48))
        if qq.length > 0.93 or q.z < zb + vr + 0.008 or (q - V((0.05, 0.2, 0.5))).length < 0.32:
            continue
        if any((q - p).length < 2 * vr + 0.004 for p in placed):
            continue
        placed.append(q)
        vb.sphere(q, vr, seg=12, ring=8)
    docked = []
    for _ in range(400):
        if len(docked) >= 9:
            break
        a = rng.uniform(0, math.pi); rr = rng.uniform(0.05, 0.25)
        q = V((rr * math.cos(a), rr * math.sin(a) + 0.02, zb + 0.006 + vr + 0.002))
        if any((q - p).length < 2 * vr + 0.004 for p in placed + docked):
            continue
        docked.append(q)
        vb.sphere(q, vr, seg=12, ring=8)
    fusing = [V((-0.09, 0.07, zb + 0.004)), V((0.12, 0.12, zb + 0.004))]
    for q in fusing:  # omega shape: vesicle opened into the cleft
        sub = MB()
        sub.sphere(q + V((0, 0, vr * 0.55)), vr * 1.05, seg=16, ring=12)
        sub.cut([(q + V((0, 0, 0.002)), (0, 0, -1))])
        sub.torus(q + V((0, 0, 0.001)), (0, 0, 1), vr * 0.95, 0.0035, seg=16, rseg=5)
        vb.add_bm(sub.bm)
    vb.obj('synaptic_vesicles', m_ves)
    nt = MB()
    for q in fusing:
        for _ in range(70):
            d = rand_unit(rng)
            p = q + V((d.x * rng.uniform(0, 0.09), d.y * rng.uniform(0, 0.09), -abs(d.z) * rng.uniform(0, cleft * 0.9)))
            if p.y < 0.003:
                continue
            p.z = max(-zb + 0.002, min(zb - 0.001, p.z))
            nt.ico(p, 0.0022, 0)
    nt.obj('neurotransmitter', m_nt)
    az = MB()  # dense projections of the active zone + voltage-gated Ca2+ channels
    for i in range(7):
        a = rng.uniform(0.1, math.pi - 0.1); rr = rng.uniform(0.03, 0.24)
        p = V((rr * math.cos(a), rr * math.sin(a) + 0.01, zb + 0.008))
        az.cyl(p, p + V((0, 0, 0.05)), 0.018, 0.006, seg=8)
    az.obj('active_zone', m_az)
    ca = MB()
    for i in range(30):
        a = rng.uniform(0.05, math.pi - 0.05); rr = rng.uniform(0.04, 0.28)
        p = V((rr * math.cos(a), rr * math.sin(a), zb - 0.003))
        ca.cyl(p, p + V((0, 0, 0.012)), 0.006, seg=6)
    ca.obj('calcium_channels', m_ca)
    # mitochondrion in the bouton (cut open)
    P = {'outer': MB(), 'inner': MB()}
    mito_into(P, (0.05, 0.2, 0.5), (1, 0.1, 0.3), 0.5, 0.1, cut_dir=(0, -1, 0.2), cristae=6, seed=3)
    j = P['outer'].obj('_mo', m_mo, sharp=70)
    k = P['inner'].obj('_mi', m_mi, sharp=70)
    join('mitochondrion', [j, k])
    # astrocyte process wrapping the synapse from behind (tripartite synapse)
    rotate_all(rz=0)
    return [Lab('Presynaptic bouton (axon terminal)', 'presynaptic_bouton', dir=(-0.6, 0.3, 0.6)),
            Lab('Synaptic vesicles (~40 nm, full of transmitter)', 'synaptic_vesicles', near=(0.25, -0.3, 0.35)),
            Lab('Vesicle fusing: exocytosis', 'synaptic_vesicles', near=(0.14, -0.2, 0.05)),
            Lab('Synaptic cleft ~20 nm', 'neurotransmitter', near=(0.3, -0.4, 0.0)),
            Lab('Receptors (ligand-gated ion channels)', 'receptors', near=(0.2, -0.2, -0.05)),
            Lab('Postsynaptic density', 'postsynaptic_density', near=(-0.35, -0.3, -0.08)),
            Lab('Mitochondrion (supplies ATP)', 'mitochondrion', near=(0.4, -0.3, 0.75)),
            Lab('Postsynaptic dendritic spine', 'postsynaptic_spine', near=(0.5, -0.3, -0.4))]


# =====================================================================================================
# MUSCLE
# =====================================================================================================
SARC = 2.5  # resting sarcomere length, um


def band_of(x, x0=0.0, L=SARC):
    """Material index for a myofibril position: 0 A band, 1 I band, 2 Z line, 3 H zone (+M line)."""
    u = ((x - x0) / L) % 1.0  # 0 = Z line
    d = min(u, 1 - u) * L     # distance to nearest Z line
    if d < 0.05:
        return 2
    if d < 0.45:
        return 1
    if abs(u - 0.5) * L < 0.03:
        return 2
    if abs(u - 0.5) * L < 0.2:
        return 3
    return 0


def band_edges(x0, x1, L=SARC):
    """Ring x positions along a myofibril so each band is a separate run of faces."""
    xs = set([x0, x1])
    k0 = math.floor(x0 / L) - 1
    for k in range(k0, int(x1 / L) + 2):
        base = k * L
        for off in (-0.05, 0.05, 0.45, L / 2 - 0.2, L / 2 - 0.03, L / 2 + 0.03, L / 2 + 0.2, L - 0.45):
            x = base + off
            if x0 < x < x1:
                xs.add(x)
    return sorted(xs)


def myofibril_into(mb, y, z, x0, x1, r, seg=8, L=SARC):
    xs = band_edges(x0, x1, L)
    rows = []
    for x in xs:
        ring = []
        for j in range(seg):
            a = 2 * math.pi * j / seg
            ring.append(mb.bm.verts.new((x, y + r * math.cos(a), z + r * math.sin(a))))
        rows.append(ring)
    for i in range(len(xs) - 1):
        mi = band_of((xs[i] + xs[i + 1]) / 2, 0, L)
        for j in range(seg):
            f = mb.bm.faces.new((rows[i][j], rows[i][(j + 1) % seg], rows[i + 1][(j + 1) % seg], rows[i + 1][j]))
            f.material_index = mi
    for ring, rev, x in ((rows[0], True, xs[0]), (rows[-1], False, xs[-1])):
        f = mb.bm.faces.new(list(reversed(ring)) if rev else ring)
        f.material_index = band_of(x - 0.01 if not rev else x + 0.01, 0, L)


def band_mats(prefix=''):
    return [mat(prefix + 'a_band', '#a8323f', 0.5), mat(prefix + 'i_band', '#f1c3c3', 0.5),
            mat(prefix + 'z_line', '#3a2260', 0.5), mat(prefix + 'h_zone', '#cf6a74', 0.5)]


def build_skeletal_fiber():
    rng = random.Random(12)
    m_sl = [mat('sarcolemma', '#d98d8d', 0.45, sheen=0.3), mat('sarcoplasm', '#f0c9c4', 0.7)]
    m_nuc = mat('fiber_nuclei', '#5a3a96', 0.5)
    m_sr = mat('sarcoplasmic_reticulum', '#5fb2dc', 0.4)
    m_tt = mat('t_tubules', '#f2d04a', 0.4)
    m_mito = mat('fiber_mitochondria', '#e8853a', 0.45)
    m_ep = mat('endomysium', '#f4ead8', 0.6)
    FR = 8.0
    X0, X1 = -15.0, 15.0
    sx = 0.6  # sarcomere phase offset
    # sarcolemma: cylinder, front-top quarter removed over the right part
    sb = MB()
    sb.grid_surface(lambda u, v: (X0 + (X1 - X0) * u, FR * math.cos(2 * math.pi * v) * (1 + 0.012 * math.sin(7 * 2 * math.pi * v)),
                                  FR * math.sin(2 * math.pi * v)), 60, 64, closed_v=True)
    sb.cut([((-6, 0, 0), (1, 0, 0)), ((0, 0, 0), (0, -1, 0)), ((0, 0, 0), (0, 0, 1))])
    sb.solidify(0.25)
    sb.bm.normal_update()
    for f in sb.bm.faces:
        c = f.calc_center_median()
        f.material_index = 1 if f.normal.dot(V((0, c.y, c.z)).normalized()) < -0.3 else 0
    sb.mi = 0
    sb.cyl(V((X0 - 0.12, 0, 0)), V((X0 + 0.12, 0, 0)), FR, seg=72)
    sb.obj('sarcolemma', m_sl, sharp=70)
    # myofibrils in a hexagonal-ish packing; protruding at the right end with staggered lengths
    mf = MB()
    rf, sp = 0.55, 1.3
    fibs = []
    for i in range(-8, 9):
        for j in range(-8, 9):
            y = (i + 0.5 * (j % 2)) * sp
            z = j * sp * 0.866
            if y * y + z * z < (FR - 1.1) ** 2:
                fibs.append((y, z))
    quarter = lambda y, z, m=0.0: y < m and z > -m
    for y, z in fibs:
        outer_q = quarter(y, z, 0.7)
        ext = rng.uniform(0.0, 4.5) if quarter(y, z) or y * y + z * z > 30 else rng.uniform(0, 2.0)
        # fibrils hidden behind the intact sarcolemma only need their exposed right-hand ends
        x_start = X0 + 0.2 if outer_q else X1 - 3.5
        myofibril_into(mf, y, z, x_start, X1 + ext, rf, seg=6)
    mf.obj('myofibrils', band_mats())
    # mitochondria between myofibrils at the I bands (paired either side of each Z line)
    mm = MB()
    for y, z in fibs:
        if not quarter(y, z, 0.7):
            continue
        for k in range(-7, 7):
            if rng.random() < 0.7:
                continue
            yy, zz = y + sp * 0.5, z + sp * 0.29
            if yy * yy + zz * zz > (FR - 1.3) ** 2:
                continue
            xz = k * SARC
            for s_ in (-1, 1):
                xc = xz + s_ * 0.3
                if X0 + 1 < xc < X1 - 0.5:
                    mm.sphere((xc, yy, zz), (0.28, 0.2, 0.2), seg=8, ring=5)
    mm.obj('mitochondria', m_mito)
    # SR sleeves + T-tubule triads around the outer (visible) myofibrils near the cut
    sr = MB()
    tt = MB()
    vis = [(y, z) for y, z in fibs if quarter(y, z, 0.3) and y * y + z * z > (FR - 2.2) ** 2]
    for y, z in vis:
        for k in range(-6, 7):
            # A-I junctions: triad = T-tubule flanked by two terminal cisternae of the SR
            for xx in (k * SARC + 0.45, (k + 1) * SARC - 0.45):
                if not (-5.5 < xx < X1 - 0.3):
                    continue
                tt.torus((xx, y, z), (1, 0, 0), rf + 0.13, 0.045, seg=10, rseg=4)
                for d in (-0.13, 0.13):
                    sr.torus((xx + d, y, z), (1, 0, 0), rf + 0.12, 0.07, seg=10, rseg=4)
            # longitudinal SR tubules across the A band (between the two triads of this sarcomere)
            xa, xb = k * SARC + 0.45 + 0.15, (k + 1) * SARC - 0.45 - 0.15
            if -5.5 < xa and xb < X1 - 0.3:
                for a in range(5):
                    ang = 2 * math.pi * a / 5 + k
                    yy, zz = y + (rf + 0.1) * math.cos(ang), z + (rf + 0.1) * math.sin(ang)
                    mid_ang = ang + 0.35
                    sr.sweep([V((xa, yy, zz)), V(((xa + xb) / 2, y + (rf + 0.14) * math.cos(mid_ang), z + (rf + 0.14) * math.sin(mid_ang))),
                              V((xb, yy, zz))], 0.03, seg=4)
    # T-tubule openings on the sarcolemma
    for k in range(-6, 7):
        for xx in (k * SARC + 0.45, (k + 1) * SARC - 0.45):
            if X0 + 0.5 < xx < -6:
                for a in range(0, 360, 30):
                    ang = math.radians(a)
                    tt.torus((xx, FR * math.cos(ang) * 1.01, FR * math.sin(ang) * 1.01), (0, math.cos(ang), math.sin(ang)), 0.12, 0.04, seg=8, rseg=4)
    sr.obj('sarcoplasmic_reticulum', m_sr)
    tt.obj('t_tubules', m_tt)
    # peripheral nuclei, flattened under the sarcolemma
    nb = MB()
    for i in range(9):
        ang = rng.uniform(0, 2 * math.pi)
        x = X0 + 2 + i * 3.3 + rng.uniform(-0.6, 0.6)
        n = V((0, math.cos(ang), math.sin(ang)))
        p = V((x, 0, 0)) + n * (FR - 0.75)
        if n.y < 0 and n.z > 0 and x > -6:
            ang = ang + math.pi; n = -n; p = V((x, 0, 0)) + n * (FR - 0.75)
        nb.sphere(p, (2.6, 0.95, 0.45), rot=rot_to((0, 0, 1), n) @ Matrix.Rotation(0, 3, 'Z') if False else
                  Matrix((V((1, 0, 0)), n.cross(V((1, 0, 0))), n)).transposed(), seg=20, ring=12, rough=0.04, seed=i)
    nb.obj('nuclei', m_nuc)
    # endomysium: thin connective tissue sheath patch with collagen fibrils at the left
    ep = MB()
    for k in range(14):
        a0 = rng.uniform(0, 2 * math.pi)
        pts = [V((X0 + 0.3 + t * 0.6, (FR + 0.35) * math.cos(a0 + t * 0.06), (FR + 0.35) * math.sin(a0 + t * 0.06))) for t in range(15)]
        ep.sweep(pts, 0.09, seg=5)
    ep.obj('endomysium', m_ep)
    rotate_all(rz=-8)
    return [Lab('Sarcolemma (cell membrane)', 'sarcolemma', dir=(-0.6, -0.3, 0.8)),
            Lab('Myofibrils with striations', 'myofibrils', near=(X1 + 4, -3, 3)),
            Lab('A band (dark: myosin)', 'myofibrils', near=(4 * SARC / 2 + 0.6 + 1.25 + 2.5, -6, 6)),
            Lab('Z line', 'myofibrils', near=(2 * SARC, -5, 6.5)),
            Lab('Peripheral nuclei (one fibre, many nuclei)', 'nuclei', dir=(-0.5, 0.2, 1)),
            Lab('T-tubule + SR triad', 't_tubules', near=(5, -2, 9)),
            Lab('Sarcoplasmic reticulum (stores Ca2+)', 'sarcoplasmic_reticulum', near=(0, -9, 3)),
            Lab('Mitochondria between myofibrils', 'mitochondria', near=(-3, -6, 6))]


def build_sarcomere():
    rng = random.Random(7)
    m_z = mat('z_disc', '#5a2d8c', 0.45)
    m_my = mat('myosin_thick', '#d3393f', 0.45)
    m_head = mat('myosin_heads', '#ef6a5a', 0.4)
    m_ac = mat('actin_thin', '#3f8fd8', 0.4)
    m_ti = mat('titin', '#f2c94c', 0.45)
    m_m = mat('m_line', '#f0c6f4', 0.45)
    HL = SARC / 2          # half sarcomere 1.25 um
    THICK = 0.8            # half length of thick filament (1.6 um)
    BARE = 0.08
    THIN = 1.0             # thin filament length from Z disc
    d = 0.085              # (exaggerated) lattice spacing for visibility
    thick = []
    for i in range(-3, 4):
        for j in range(-3, 4):
            y = (i + 0.5 * j) * d
            z = j * d * 0.866
            if math.hypot(y, z) <= 2.05 * d:
                thick.append(V((0, y, z)))
    # thin filaments at the trigonal positions
    thin = set()
    for t in thick:
        for k in range(6):
            a = math.radians(30 + 60 * k)
            p = t + V((0, d / math.sqrt(3) * math.cos(a), d / math.sqrt(3) * math.sin(a)))
            thin.add((round(p.y, 4), round(p.z, 4)))
    thin = [V((0, y, z)) for y, z in thin if math.hypot(y, z) <= 2.3 * d]
    LAT = max(math.hypot(p.y, p.z) for p in thin) + 0.06
    # Z discs (both ends; the app scales/translates them during contraction)
    zb = MB()
    for s_ in (-1, 1):
        zb.cyl(V((s_ * HL - 0.03, 0, 0)), V((s_ * HL + 0.03, 0, 0)), LAT, seg=48)
        for p in thin:  # alpha-actinin anchors
            zb.cyl(V((s_ * HL - 0.045, p.y, p.z)), V((s_ * HL + 0.045, p.y, p.z)), 0.012, seg=6)
    zb.obj('z_disc', m_z)
    # M line
    mb_ = MB()
    for t in thick:  # M-protein bridges linking neighbouring thick filaments
        for u in thick:
            if 0.01 < (u - t).length < d * 1.05 and (u.y, u.z) > (t.y, t.z):
                mb_.cyl(t + V((0, 0, 0)), u, 0.006, seg=5)
                mb_.cyl(t + V((-0.03, 0, 0)), u + V((-0.03, 0, 0)), 0.004, seg=4)
                mb_.cyl(t + V((0.03, 0, 0)), u + V((0.03, 0, 0)), 0.004, seg=4)
        mb_.cyl(t + V((-0.035, 0, 0)), t + V((0.035, 0, 0)), 0.018, seg=8)
    mb_.obj('m_line', m_m)
    # thick filaments (backbone) + myosin heads (3 per crown, every ~43 nm shown)
    tb = MB()
    hb = MB()
    for t in thick:
        tb.cyl(t + V((-THICK, 0, 0)), t + V((THICK, 0, 0)), 0.011, seg=8)
        tb.ico(t + V((-THICK, 0, 0)), 0.011, 1)
        tb.ico(t + V((THICK, 0, 0)), 0.011, 1)
        phase = rng.uniform(0, 6.28)
        for s_ in (-1, 1):
            n = 0
            x = BARE
            while x < THICK - 0.02:
                for c in range(3):
                    a = phase + n * math.radians(40) + c * 2 * math.pi / 3
                    rdir = V((0, math.cos(a), math.sin(a)))
                    base = t + V((s_ * x, 0, 0)) + rdir * 0.011
                    tip = base + rdir * 0.022 + V((s_ * 0.012, 0, 0))   # heads lean toward the Z disc
                    hb.cyl(base, tip, 0.004, seg=4, caps=False)
                    hb.sphere(tip, (0.011, 0.007, 0.007), rot=rot_to((1, 0, 0), (tip - base)), seg=5, ring=3)
                n += 1
                x += 0.043
    tb.obj('myosin', m_my)
    hb.obj('myosin_heads', m_head)
    # thin filaments: two twisted strands of beaded F-actin
    for side, name in ((-1, 'actin_left'), (1, 'actin_right')):
        ab = MB()
        for p in thin:
            x0 = side * HL
            x1 = side * (HL - THIN)
            npts = 40
            ph = rng.uniform(0, 6.28)
            for strand in (0, math.pi):
                pts = []
                for i in range(npts + 1):
                    x = x0 + (x1 - x0) * i / npts
                    a = ph + strand + (x / 0.072) * math.pi
                    pts.append(V((x, p.y + 0.0045 * math.cos(a), p.z + 0.0045 * math.sin(a))))
                ab.sweep(pts, lambda t: 0.0052 + 0.0013 * math.cos(t * npts * 2 * math.pi / 2.0), seg=4)
        ab.obj(name, m_ac)
    # titin: from Z disc to M line; coiled spring across the I band then along the thick filament
    ti = MB()
    for t in thick:
        for s_ in (-1, 1):
            a0 = rng.uniform(0, 6.28)
            off = V((0, 0.016 * math.cos(a0), 0.016 * math.sin(a0)))
            pts = []
            xz, xt = s_ * HL, s_ * THICK
            for i in range(50):
                u = i / 49
                x = xz + (xt - xz) * u
                coil = V((0, 0.007 * math.cos(u * 40), 0.007 * math.sin(u * 40)))
                pts.append(t + off * (1.6 - 0.6 * u) + coil + V((x, 0, 0)))
            for i in range(1, 12):
                u = i / 11
                pts.append(t + off + V((xt * (1 - u), 0, 0)))
            ti.sweep(pts, 0.0035, seg=4)
    ti.obj('titin', m_ti)
    return [Lab('Z disc', 'z_disc', near=(-HL, -0.1, LAT + 0.1)),
            Lab('Thin filament (actin)', 'actin_left', near=(-0.9, -0.05, 0.3)),
            Lab('Thick filament (myosin)', 'myosin', near=(0.5, -0.1, 0.3)),
            Lab('Myosin heads (cross-bridges)', 'myosin_heads', near=(0.55, -0.3, 0.2)),
            Lab('M line', 'm_line', near=(0, -0.1, 0.3)),
            Lab('Titin (molecular spring)', 'titin', near=(1.05, -0.2, 0.25))], {'actin': ['actin_left', 'actin_right']}


def build_cardiomyocyte():
    rng = random.Random(31)
    m_cell = mat('cardiomyocyte_sarcolemma', '#ffffff', 0.5, vc=True, sheen=0.3)
    m_in = mat('cardiomyocyte_sarcoplasm', '#f3d4cf', 0.7)
    m_icd = mat('intercalated_discs', '#3c2a7a', 0.45)
    m_gj = mat('gap_junctions', '#3fd2c0', 0.35, emit='#3fd2c0', emit_k=0.3)
    m_nuc = mat('cm_nucleus', '#5c3c98', 0.5)
    m_mito = mat('cm_mitochondria', '#e8853a', 0.45)
    m_cap = mat('capillary', '#d8484b', 0.45)
    band = lambda s: '#b44850' if band_of(s, 0.3, 2.0) in (0,) else ('#d98f92' if band_of(s, 0.3, 2.0) == 1 else ('#7a3a62' if band_of(s, 0.3, 2.0) == 2 else '#c4666d'))
    ELL = (1.0, 0.8)
    RC = 7.0
    # cell axes: (name, path pts) ; ends meet at intercalated discs
    J1, J2, J3 = V((-18, 0, 0)), V((22, 2, -1)), V((26, 1, 17))
    cells = {
        'cell_a': [V((-62, -2, 2)), V((-40, -1, 1)), J1],
        'cell_b': [J1, V((0, 1, -1)), J2],
        'cell_b_branch': [V((2, 1, 0)), V((14, 1, 8)), J3],
        'cell_c': [J2, V((44, 3, -3)), V((66, 2, -4))],
        'cell_d': [J3, V((46, 0, 24)), V((64, -1, 27))],
    }

    def tube(mb, pts, cap_ends=True, rscale=1.0, open_top=False):
        P = resample(catmull(pts, 8), 0.35)
        s0 = 0
        allv = mb.sweep(P, lambda t: RC * rscale * (0.92 + 0.08 * math.sin(t * 9.0)), seg=28, caps=cap_ends, ellipse=ELL)
        rows = mb.last_rows
        mb.color(allv, '#9c3a43')
        acc = 0.0
        for i, row in enumerate(rows):
            if i:
                acc += (P[i] - P[i - 1]).length
            mb.color(row, band(acc))
        return P
    mb = MB(True)
    paths = {}
    for k in ('cell_a', 'cell_c', 'cell_d'):
        paths[k] = tube(mb, cells[k])
    mb.obj('cardiomyocytes', m_cell)
    # middle cell opened from the top to show myofibrils, central nucleus and mitochondria
    ob = MB(True)
    pb = tube(ob, cells['cell_b'])
    pbb = tube(ob, cells['cell_b_branch'])
    ob.cut([((-15, 0, 0), (1, 0, 0)), ((17, 0, 0), (-1, 0, 0)), ((0, 0, 0.6), (0, 0, 1))])
    ob.solidify(0.25)
    ob.bm.normal_update()
    for f in ob.bm.faces:
        c = f.calc_center_median()
        f.material_index = 1 if f.normal.z < -0.3 and -15.5 < c.x < 17.5 and c.z > -1 else 0
    ob.obj('cardiomyocyte_cutaway', [m_cell, m_in], sharp=70)
    # internal: myofibril bundles (striated) + central nucleus + rows of mitochondria
    mf = MB()
    for y in (-4.0, -2.6, -1.2, 1.2, 2.6, 4.0):
        for z in (-3.3, -1.8, -0.3):
            if (y / (RC * ELL[0] - 1)) ** 2 + (z / (RC * ELL[1] - 1)) ** 2 > 1:
                continue
            if abs(y) < 2 and abs(z) < 2.6:
                continue  # perinuclear space
            myofibril_into(mf, y + 0.6, z - 0.3, -14.5, 14.5, 0.5, seg=8, L=2.0)
    mf.obj('myofibrils', band_mats('cm_'))
    nb = MB()
    nb.sphere(V((0, 0.6, -0.8)), (4.2, 1.6, 1.6), seg=32, ring=18, rough=0.03, seed=2)
    nb.obj('nucleus', m_nuc)
    mm = MB()
    for y in (-3.3, -1.9, -0.5, 1.9, 3.3):
        for z in (-2.6, -1.0, 0.5):
            if (y / (RC * ELL[0] - 1)) ** 2 + (z / (RC * ELL[1] - 1)) ** 2 > 1 or (abs(y) < 2 and abs(z) < 2.6):
                continue
            x = -14.0
            while x < 14.0:
                mm.sphere(V((x, y + 0.6, z - 0.3)), (0.75, 0.32, 0.32), seg=10, ring=6)
                x += rng.uniform(1.7, 2.3)
    mm.obj('mitochondria', m_mito)
    # intercalated discs: stepped plates at the cell-cell junctions, with gap junction plaques
    ic = MB()
    gj = MB()
    for J, nxt in ((J1, cells['cell_a'][1]), (J2, cells['cell_c'][1]), (J3, cells['cell_d'][1])):
        ax = (J - nxt).normalized()
        x_, y_, z_ = frame(ax)

        def plate(u, v, J=J, x_=x_, y_=y_, z_=z_):
            a = 2 * math.pi * u
            rr = v * RC * 1.05
            yy, zz = rr * math.cos(a) * ELL[0], rr * math.sin(a) * ELL[1]
            step = 0.9 * (1 if math.sin(yy * 0.75) > 0 else -1)  # stair-step profile
            return J + x_ * yy + y_ * zz + z_ * step
        ic.grid_surface(plate, 64, 10, closed_u=True)
        for _ in range(14):
            a = rng.uniform(0, 2 * math.pi); rr = rng.uniform(0.2, 0.85) * RC
            yy, zz = rr * math.cos(a) * ELL[0], rr * math.sin(a) * ELL[1]
            step = 0.9 * (1 if math.sin(yy * 0.75) > 0 else -1)
            c = J + x_ * yy + y_ * zz + z_ * step
            gj.cyl(c - z_ * 0.12, c + z_ * 0.12, 0.45, seg=10)
    bmesh.ops.remove_doubles(ic.bm, verts=ic.bm.verts[:], dist=1e-4)
    ic.solidify(0.35)
    ic.obj('intercalated_discs', m_icd, sharp=60)
    gj.obj('gap_junctions', m_gj)
    # a capillary running alongside (every cardiomyocyte touches at least one)
    cp = MB()
    cp.sweep(catmull([V((-62, 9, -6)), V((-20, 8.5, -5)), V((20, 9, -6)), V((62, 9, -5))], 8), 2.6, seg=16)
    cp.obj('capillary', m_cap)
    rotate_all(rx=20)
    return [Lab('Cardiac muscle cell (cardiomyocyte)', 'cardiomyocytes', near=(-45, -8, 6)),
            Lab('Intercalated disc (cells join end to end)', 'intercalated_discs', near=(-18, -9, 6)),
            Lab('Gap junctions pass the electrical signal', 'gap_junctions', near=(22, -8, 6)),
            Lab('Branching cell', 'cardiomyocyte_cutaway', near=(14, -3, 14)),
            Lab('Central nucleus', 'nucleus', near=(0, -2, 6)),
            Lab('Striated myofibrils', 'myofibrils', near=(-8, -3, 5)),
            Lab('Mitochondria (~30% of cell volume)', 'mitochondria', near=(8, -4, 4)),
            Lab('Capillary', 'capillary', near=(40, 14, -6))]


# =====================================================================================================
# catalog specs
# =====================================================================================================
S = {}
S['rbc'] = dict(id='rbc', level='cell', title='Red blood cell (erythrocyte)', size='~7.8 µm wide, ~2.6 µm thick at the rim', scale_m=7.8e-6,
    summary='Red blood cells carry oxygen from the lungs to every tissue and help bring carbon dioxide back. '
            'A mature red cell has no nucleus or mitochondria, so almost all of its space is packed with hemoglobin. '
            'Its biconcave disc shape gives a large surface for gas exchange and lets it fold to squeeze through capillaries narrower than itself.',
    facts=[['~25 trillion', 'red cells in an adult, about 84% of all the cells in the body'],
           ['~120 days', 'lifespan before the spleen and liver recycle it'],
           ['~270 million', 'hemoglobin molecules in each red cell'],
           ['~2 million per second', 'new red cells released by the bone marrow']],
    parts=[('membrane', 'Cell membrane'), ('hemoglobin', 'Hemoglobin-filled cytoplasm'), ('spectrin_skeleton', 'Spectrin membrane skeleton')],
    parent='blood', children=['hemoglobin', 'heme', 'aquaporin'], anim='spin')
S['neutrophil'] = dict(id='neutrophil', level='cell', title='Neutrophil', size='~12–15 µm across', scale_m=12e-6,
    summary='Neutrophils are the most common white blood cells and the first responders to infection. '
            'They squeeze out of blood vessels, crawl toward bacteria using pseudopods and swallow them (phagocytosis). '
            'Their granules are full of enzymes and antimicrobial proteins, and the lobed nucleus helps the cell squeeze through tight gaps.',
    facts=[['~50–70%', 'of all white blood cells'], ['3–5 lobes', 'in the nucleus of a mature neutrophil'],
           ['~100 billion', 'neutrophils made by the bone marrow every day'], ['hours to ~1 day', 'time spent circulating in blood']],
    parts=[('membrane', 'Cell membrane'), ('nucleus', 'Multi-lobed nucleus'), ('granules', 'Granules')],
    parent='blood', children=['antibody'], anim='spin')
S['eosinophil'] = dict(id='eosinophil', level='cell', title='Eosinophil', size='~12–17 µm across', scale_m=13e-6,
    summary='Eosinophils are white blood cells that fight parasites such as worms and take part in allergic reactions and asthma. '
            'Their large granules stain orange-red with the dye eosin and contain toxic proteins they release onto targets too big to swallow.',
    facts=[['~1–4%', 'of all white blood cells'], ['2 lobes', 'in the typical eosinophil nucleus'],
           ['~8–12 hours', 'in blood before moving into tissues'], ['major basic protein', 'the main toxic protein in the granule core']],
    parts=[('membrane', 'Cell membrane'), ('nucleus', 'Bilobed nucleus'), ('granules', 'Eosinophilic granules')],
    parent='blood', children=['antibody'], anim='spin')
S['basophil'] = dict(id='basophil', level='cell', title='Basophil', size='~10–14 µm across', scale_m=11e-6,
    summary='Basophils are the rarest white blood cells. Their dark purple granules store histamine and heparin. '
            'When triggered, for example by an allergen bound to IgE antibodies, they release these chemicals, which widen blood vessels and cause inflammation and allergy symptoms.',
    facts=[['<1%', 'of all white blood cells'], ['histamine', 'widens and leaks blood vessels'],
           ['heparin', 'an anticoagulant also stored in the granules'], ['2 lobes', 'nucleus, often hidden by the granules']],
    parts=[('membrane', 'Cell membrane'), ('nucleus', 'Bilobed nucleus'), ('granules', 'Basophilic granules')],
    parent='blood', children=['antibody'], anim='spin')
S['lymphocyte'] = dict(id='lymphocyte', level='cell', title='Lymphocyte', size='~7–10 µm across (small lymphocyte)', scale_m=8e-6,
    summary='B and T lymphocytes are the cells of adaptive immunity: B cells become plasma cells that make antibodies, and T cells kill infected cells and coordinate the response. NK cells are innate lymphocytes that destroy virus-infected and tumour cells. '
            'A small lymphocyte is mostly nucleus with only a thin rim of cytoplasm. Memory lymphocytes can survive for years and remember past infections.',
    facts=[['~20–40%', 'of all white blood cells'], ['B, T and NK', 'the three main kinds'],
           ['years to decades', 'possible lifespan of memory cells'], ['~7–10 µm', 'diameter, about the size of a red cell']],
    parts=[('membrane', 'Cell membrane'), ('nucleus', 'Round nucleus'), ('microvilli', 'Surface microvilli'), ('mitochondria', 'Mitochondria')],
    parent='blood', children=['antibody', 'dna'], anim='spin')
S['monocyte'] = dict(id='monocyte', level='cell', title='Monocyte', size='~15–20 µm across', scale_m=18e-6,
    summary='Monocytes are the largest white blood cells. They circulate for a few days and then move into tissues, where they become macrophages and dendritic cells that eat microbes, dead cells and debris and show pieces of invaders to T cells. '
            'Their nucleus is typically kidney- or horseshoe-shaped.',
    facts=[['~2–8%', 'of all white blood cells'], ['~1–3 days', 'circulating before entering tissues'],
           ['largest', 'white blood cell, up to ~20 µm'], ['macrophages', 'what they turn into inside tissues']],
    parts=[('membrane', 'Cell membrane'), ('nucleus', 'Kidney-shaped nucleus'), ('vacuoles', 'Vacuoles'), ('granules', 'Fine granules (lysosomes)')],
    parent='blood', children=['antibody'], anim='spin')
S['platelet'] = dict(id='platelet', level='cell', title='Platelet (thrombocyte)', size='~2–3 µm wide resting disc', scale_m=3e-6,
    summary='Platelets are tiny cell fragments pinched off from huge bone-marrow cells called megakaryocytes. '
            'At rest they are smooth discs held in shape by a ring of microtubules. When a vessel is damaged they become activated: they grow spiky filopodia, stick to the wound and to each other, and release granules that call in more platelets; their surface is where the clotting cascade builds a fibrin mesh.',
    facts=[['150,000–400,000', 'platelets per microlitre of blood'], ['~7–10 days', 'lifespan in the circulation'],
           ['~100 billion', 'platelets made every day'], ['no nucleus', 'they are fragments of megakaryocytes']],
    parts=[('membrane', 'Plasma membrane'), ('alpha_granules', 'Alpha granules'), ('dense_granules', 'Dense granules'),
           ('marginal_microtubule_band', 'Marginal microtubule band'), ('open_canalicular_system', 'Open canalicular system'),
           ('mitochondria', 'Mitochondria'), ('activated', 'Activated platelet')],
    parent='blood', children=[], anim='spin')
S['blood'] = dict(id='blood', level='tissue', title='Blood flowing in a small vessel', size='vessel ~30 µm wide', scale_m=60e-6,
    summary='Blood is a liquid tissue: cells suspended in plasma. Red cells, which carry oxygen, vastly outnumber white cells (defence) and platelets (clotting). '
            'Here a small vessel is cut open: red cells tumble in the stream and sometimes stack into rouleaux, a neutrophil rolls along the wall, and platelets drift near the edge.',
    facts=[['~5 litres', 'of blood in an adult'], ['~45% / ~55%', 'cells / plasma by volume (hematocrit ~40–45%)'],
           ['~5 million', 'red cells per microlitre, versus ~4,000–11,000 white cells'],
           ['pH 7.35–7.45', 'tightly controlled acidity of blood']],
    parts=[('red_blood_cells', 'Red blood cells'), ('neutrophil', 'Neutrophil'), ('lymphocyte', 'Lymphocyte'), ('platelets', 'Platelets'),
           ('plasma', 'Plasma'), ('vessel_wall', 'Vessel wall'), ('endothelial_cell_nuclei', 'Endothelial cell nuclei')],
    parent='blood_vessels', children=['rbc', 'neutrophil', 'lymphocyte', 'platelet', 'monocyte', 'eosinophil', 'basophil', 'water', 'glucose'], anim='flow')


S['cell'] = dict(id='cell', level='cell', title='Animal cell (cut-away)', size='~20 µm across (typical cells 10–30 µm)', scale_m=20e-6,
    summary='Every tissue is built from cells like this one. The nucleus stores DNA and controls the cell; ribosomes on the rough ER make proteins, '
            'which the Golgi apparatus sorts and packages into vesicles. Mitochondria release energy from food as ATP, lysosomes digest waste, '
            'and a skeleton of microtubules and filaments gives the cell its shape and moves cargo around.',
    facts=[['~30–37 trillion', 'cells in an adult human body'], ['~2 metres', 'of DNA packed inside each nucleus if stretched out'],
           ['~2,000–4,000', 'nuclear pores in the envelope of a typical mammalian nucleus'],
           ['9 triplets', 'of microtubules form the wall of each centriole']],
    parts=[('plasma_membrane', 'Plasma membrane'), ('nuclear_envelope', 'Nuclear envelope'), ('nuclear_pores', 'Nuclear pores'),
           ('nucleolus', 'Nucleolus'), ('chromatin', 'Chromatin'), ('rough_er', 'Rough endoplasmic reticulum'), ('ribosomes', 'Ribosomes'),
           ('smooth_er', 'Smooth endoplasmic reticulum'), ('golgi_apparatus', 'Golgi apparatus'), ('golgi_vesicles', 'Golgi vesicles'),
           ('secretory_vesicles', 'Secretory vesicles'), ('mitochondria', 'Mitochondria'), ('mitochondrion_cutaway', 'Mitochondrion (cut open)'),
           ('lysosomes', 'Lysosomes'), ('peroxisomes', 'Peroxisomes'), ('centrioles', 'Centrioles (centrosome)'),
           ('microtubules', 'Microtubules'), ('actin_filaments', 'Actin filaments'), ('intermediate_filaments', 'Intermediate filaments')],
    parent='skin', children=['mitochondrion', 'dna', 'nucleosome', 'atp', 'aquaporin', 'k_channel', 'na_k_pump'], anim='spin')
S['mitochondrion'] = dict(id='mitochondrion', level='cell', title='Mitochondrion (cut open)', size='~0.5–1 µm wide, ~1–2 µm long', scale_m=2e-6,
    summary='Mitochondria are the power stations of the cell. Enzymes in the matrix break down fuel from food, and that energy is used to pump protons (H⁺) across the '
            'folded inner membrane (the electron transport chain); as they flow back through ATP synthase, the enzyme spins and makes ATP. '
            'The cristae folds pack far more inner membrane, and so more ATP synthase, into a small space. Mitochondria have their own small circular DNA, inherited from the mother.',
    facts=[['16,569 base pairs', 'in human mitochondrial DNA, coding 37 genes'], ['3 ATP', 'made per full turn of ATP synthase'],
           ['about your body weight', 'in ATP is made and recycled every day'], ['hundreds to thousands', 'mitochondria in a liver or heart muscle cell']],
    parts=[('outer_membrane', 'Outer membrane'), ('inner_membrane_cristae', 'Inner membrane & cristae'), ('atp_synthase', 'ATP synthase'),
           ('matrix_granules', 'Matrix granules'), ('mtdna', 'Mitochondrial DNA'), ('mito_ribosomes', 'Mitochondrial ribosomes')],
    parent='cell', children=['atp_synthase', 'atp', 'dna', 'glucose'], anim='spin')


S['neuron'] = dict(id='neuron', level='cell', title='Motor neuron', size='cell body ~50–70 µm; axon up to ~1 m long (shown shortened)', scale_m=250e-6,
    summary='A motor neuron carries commands from the spinal cord to a muscle. Dendrites and the cell body collect signals from other neurons; '
            'if enough input adds up where the axon starts (the axon hillock), the cell fires an electrical pulse, an action potential, down the axon. Myelin made by Schwann cells insulates the axon, '
            'so the impulse jumps from one node of Ranvier to the next, and the synaptic terminals release neurotransmitter onto the muscle.',
    facts=[['~86 billion', 'neurons in the human brain'], ['up to ~120 m/s', 'conduction speed in large myelinated motor axons'],
           ['~1 metre', 'length of the longest axons, from spinal cord to the toes'], ['~ -70 mV', 'typical resting membrane potential']],
    parts=[('soma', 'Cell body (soma)'), ('nucleus', 'Nucleus'), ('nucleolus', 'Nucleolus'), ('nissl_bodies', 'Nissl bodies'),
           ('dendrites', 'Dendrites'), ('dendritic_spines', 'Dendritic spines'), ('axon_hillock', 'Axon hillock'), ('axon', 'Axon'),
           ('myelin_sheath', 'Myelin sheath'), ('schwann_cell_nuclei', 'Schwann cell nuclei'), ('nodes_of_ranvier', 'Nodes of Ranvier'),
           ('synaptic_terminals', 'Synaptic terminals'), ('synaptic_vesicles', 'Synaptic vesicles')],
    parent='brain', children=['synapse', 'nmj', 'k_channel', 'na_k_pump', 'atp'], anim='spin')
S['synapse'] = dict(id='synapse', level='cell', title='Chemical synapse', size='bouton ~1 µm; cleft ~20 nm', scale_m=1.5e-6,
    summary='A synapse is where one neuron passes its message to the next. When an impulse reaches the bouton, calcium channels open and synaptic vesicles fuse with the membrane, '
            'releasing neurotransmitter into the narrow cleft. The transmitter binds receptor channels held in the postsynaptic density, which open and change the voltage of the receiving cell. '
            'A mitochondrion in the bouton supplies the ATP needed to refill and recycle vesicles.',
    facts=[['~20 nm', 'width of the synaptic cleft'], ['~40 nm', 'diameter of a synaptic vesicle'],
           ['~0.5 ms', 'synaptic delay from impulse arrival to postsynaptic response'], ['~100 trillion', 'synapses in the human brain (estimates vary)']],
    parts=[('presynaptic_bouton', 'Presynaptic bouton'), ('synaptic_vesicles', 'Synaptic vesicles'), ('neurotransmitter', 'Neurotransmitter'),
           ('active_zone', 'Active zone'), ('calcium_channels', 'Voltage-gated Ca2+ channels'), ('receptors', 'Receptors'),
           ('postsynaptic_density', 'Postsynaptic density'), ('postsynaptic_spine', 'Postsynaptic spine'), ('mitochondrion', 'Mitochondrion')],
    parent='neuron', children=['k_channel', 'atp'], anim='none')
S['skeletal_fiber'] = dict(id='skeletal_fiber', level='cell', title='Skeletal muscle fibre', size='~10–100 µm wide (segment ~30 µm long shown)', scale_m=30e-6,
    summary='A skeletal muscle fibre is one giant cell formed by the fusion of many precursor cells, so it has many nuclei pressed under its membrane. '
            'It is packed with myofibrils whose repeating sarcomeres give the striped look. T-tubules carry the electrical signal deep inside, where the sarcoplasmic reticulum releases calcium '
            'that lets myosin pull on actin, and mitochondria between the myofibrils supply ATP.',
    facts=[['~10–100 µm', 'diameter of a fibre; it can run several centimetres along the muscle'], ['~2.5 µm', 'length of a resting sarcomere'],
           ['hundreds', 'of nuclei can share one long fibre'], ['~40%', 'of body mass is skeletal muscle']],
    parts=[('sarcolemma', 'Sarcolemma'), ('myofibrils', 'Myofibrils'), ('nuclei', 'Peripheral nuclei'), ('t_tubules', 'T-tubules'),
           ('sarcoplasmic_reticulum', 'Sarcoplasmic reticulum'), ('mitochondria', 'Mitochondria'), ('endomysium', 'Endomysium')],
    parent='muscle', children=['sarcomere', 'actin', 'myosin', 'myoglobin', 'atp'], anim='spin')
S['sarcomere'] = dict(id='sarcomere', level='cell', title='Sarcomere', size='~2.5 µm long at rest (lattice spacing exaggerated)', scale_m=2.5e-6,
    summary='The sarcomere is the basic contracting unit of muscle. Thin actin filaments anchored to the Z discs overlap thick myosin filaments held in the middle by the M line. '
            'Using ATP, the myosin heads grab actin, pull and release, sliding the thin filaments toward the centre so the Z discs move closer and the muscle shortens. '
            'The giant spring protein titin keeps the thick filaments centred and makes stretched muscle spring back.',
    facts=[['~1.6 µm', 'length of a thick (myosin) filament'], ['~1 µm', 'length of each thin (actin) filament'],
           ['~5–10 nm', 'distance moved per myosin power stroke'], ['~34,000 amino acids', 'in titin, the largest known human protein']],
    parts=[('z_disc', 'Z discs'), ('actin', 'Thin filaments (actin)'), ('actin_left', 'Actin (left half)'), ('actin_right', 'Actin (right half)'),
           ('myosin', 'Thick filaments (myosin)'), ('myosin_heads', 'Myosin heads'), ('titin', 'Titin'), ('m_line', 'M line')],
    parent='skeletal_fiber', children=['actin', 'myosin', 'atp'], anim='contract')
S['cardiomyocyte'] = dict(id='cardiomyocyte', level='cell', title='Cardiac muscle cells', size='each cell ~100 µm long, ~10–25 µm wide (shortened here)', scale_m=130e-6,
    summary='Heart muscle is made of short, branched, striated cells joined end to end by intercalated discs. Desmosomes in the discs hold the cells together while every beat pulls on them, '
            'and gap junctions let the electrical signal pass straight from cell to cell so the heart contracts as one. Each cell usually has one or two central nuclei and is packed with mitochondria, because the heart never rests.',
    facts=[['~100,000', 'heartbeats per day'], ['~30%', 'of a cardiomyocyte volume is mitochondria'],
           ['1–2', 'central nuclei per cell'], ['~0.5–1% per year', 'of heart muscle cells are renewed in adults']],
    parts=[('cardiomyocytes', 'Cardiomyocytes'), ('cardiomyocyte_cutaway', 'Branched cell (opened)'), ('intercalated_discs', 'Intercalated discs'),
           ('gap_junctions', 'Gap junctions'), ('nucleus', 'Central nucleus'), ('myofibrils', 'Myofibrils'), ('mitochondria', 'Mitochondria'),
           ('capillary', 'Capillary')],
    parent='heart', children=['sarcomere', 'actin', 'myosin', 'myoglobin', 'atp'], anim='beat')

REGISTRY = [
    (S['rbc'], build_rbc), (S['neutrophil'], build_neutrophil), (S['eosinophil'], build_eosinophil), (S['basophil'], build_basophil),
    (S['lymphocyte'], build_lymphocyte), (S['monocyte'], build_monocyte), (S['platelet'], build_platelet), (S['blood'], build_blood),
    (S['cell'], build_cell), (S['mitochondrion'], build_mitochondrion), (S['neuron'], build_neuron), (S['synapse'], build_synapse),
    (S['skeletal_fiber'], build_skeletal_fiber), (S['sarcomere'], build_sarcomere), (S['cardiomyocyte'], build_cardiomyocyte),
]

if __name__ == '__main__':
    run(REGISTRY)
