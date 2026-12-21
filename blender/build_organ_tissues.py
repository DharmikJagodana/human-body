"""
Builds the ORGAN-TISSUE models of the second batch (liver lobule, hepatocyte, gastric pit, parietal cell,
pancreatic islet, colon crypt, spleen pulp) and merges their entries into models/catalog_cells.json
(same catalog as build_cells.py / build_tissues.py; each script only replaces its own ids).

Run headless (all, or only some ids):
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python blender/build_organ_tissues.py
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python blender/build_organ_tissues.py -- liver_lobule hepatocyte

Everything is procedural (bmesh primitives, sweeps, metaballs, booleans); 1 unit = 1 µm while modelling.
Models are normalised (largest dimension 2.0) on export by cellkit.finalize.
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import importlib
import cellkit
importlib.reload(cellkit)
from cellkit import *
import build_cells
importlib.reload(build_cells)
from mathutils.bvhtree import BVHTree
from mathutils import kdtree
from build_tissues import slab, metaball_mesh
from build_cells import QUARTER, in_quarter, rotate_all, membrane_shell, scatter_in, mito_into, _capsule


def mito_whole(mb, c, ax, L, r, seed=0, seg=10, ring=8):
    """Low-poly whole mitochondrion (capsule) for crowded cells."""
    return mb.sphere(c, (r, r, L / 2), rot=rot_to((0, 0, 1), ax), seg=seg, ring=ring, deform=_capsule, rough=0.04, freq=3, seed=seed)


# =====================================================================================================
# shared helpers
# =====================================================================================================
def colrot(t, v, d):
    """3x3 matrix whose columns are t, v, d (local x, y, z -> t, v, d)."""
    return Matrix((t, v, d)).transposed()


def hsweep(mb, pts, a_fn, b, zc, seg=10, caps=True):
    """Horizontal tube along an xy polyline: elliptical section, half-width a_fn(i/(n-1)) across, half-height b, centred at zc."""
    P = [V((p[0], p[1], 0)) for p in pts]
    n = len(P)
    rows = []
    for i in range(n):
        t = (P[min(i + 1, n - 1)] - P[max(i - 1, 0)])
        t = t.normalized() if t.length > 1e-9 else V((1, 0, 0))
        s = V((-t.y, t.x, 0))
        a = a_fn(i / max(1, n - 1))
        ring = []
        for j in range(seg):
            ang = 2 * math.pi * j / seg
            ring.append(mb.bm.verts.new(P[i] + s * (a * math.cos(ang)) + V((0, 0, zc + b * math.sin(ang)))))
        rows.append(ring)
    for i in range(n - 1):
        A, B = rows[i], rows[i + 1]
        for j in range(seg):
            mb.bm.faces.new((A[j], A[(j + 1) % seg], B[(j + 1) % seg], B[j])).material_index = mb.mi
    if caps:
        for ring, rev in ((rows[0], True), (rows[-1], False)):
            c = mb.bm.verts.new(sum((v.co for v in ring), V()) / seg)
            for j in range(seg):
                q = (ring[j], ring[(j + 1) % seg], c) if not rev else (ring[(j + 1) % seg], ring[j], c)
                mb.bm.faces.new(q).material_index = mb.mi
    return rows


def bool_diff(target, cutters):
    """Exact boolean: target minus the union of cutters (objects). Cutters are deleted. Returns an MB of the result."""
    coll = bpy.data.collections.new('_cutters')
    bpy.context.scene.collection.children.link(coll)
    for c in cutters:
        for uc in list(c.users_collection):
            uc.objects.unlink(c)
        coll.objects.link(c)
    m = target.modifiers.new('bool', 'BOOLEAN')
    m.operation = 'DIFFERENCE'
    m.operand_type = 'COLLECTION'
    m.collection = coll
    m.solver = 'EXACT'
    m.use_self = True
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(target.evaluated_get(dg))
    mb = MB()
    mb.bm.from_mesh(me)
    mb.bm.transform(target.matrix_world)
    bpy.data.meshes.remove(me)
    bpy.data.objects.remove(target, do_unlink=True)
    for c in cutters:
        bpy.data.objects.remove(c, do_unlink=True)
    bpy.data.collections.remove(coll)
    return mb


def cell_into(mb, c, t, v, d, r, taper=0.0, seg=10, ring=6, rough=0.06, seed=0):
    """Ellipsoidal cell (radii r=(across, vertical, radial)) oriented by frame (t, v, d); taper>0 = wider at +d (basal)."""
    def deform(p):
        k = 1 + taper * p.z
        return V((p.x * k, p.y * (1 + 0.3 * taper * p.z), p.z))
    return mb.sphere(c, r, rot=colrot(t, v, d), seg=seg, ring=ring, deform=deform if taper else None, rough=rough, freq=2.5, seed=seed)


def super_box(p, n=6.0):
    """Unit-sphere point -> rounded box (superellipsoid) of half-size 1."""
    k = (abs(p.x) ** n + abs(p.y) ** n + abs(p.z) ** n) ** (-1.0 / n)
    return p * k


def gland(bins, nuc, kind_fn, axis_fn, z_top, z_bot, Y0, rng, lumen=5.0, Rg=24.0, dz=12.0, per_ring=9, shape=None,
          nuc_r=2.6, extra=None):
    """Tubular gland / crypt cut lengthwise by the plane y = Y0 (front half removed later by the caller).
    axis_fn(z) -> (x, y) of the gland axis; kind_fn(f, rng) -> cell kind for depth fraction f (0 top .. 1 base).
    Cells go into bins[kind] (MB); nuclei of cells straddling the cut plane go into nuc. shape[kind] = (across, vertical,
    radial, taper, radial_offset). extra(kind, c, t, v, d, near_cut) may add granules etc. Returns cell centres."""
    out = []
    zs = []
    z = z_top
    while z > z_bot:
        zs.append((z, 0.0))
        z -= dz
    # rounded blind end (hemisphere of cells)
    for k in range(1, 5):
        phi = math.radians(18 * k)
        zs.append((z_bot, phi))
    for i, (z, phi) in enumerate(zs):
        x0, y0 = axis_fn(z)
        n = max(3, int(round(per_ring * math.cos(phi))))
        off = (i % 2) * math.pi / n + rng.uniform(-0.15, 0.15)
        f = min(1.0, (z_top - z) / max(1.0, z_top - z_bot))
        for j in range(n):
            a = off + 2 * math.pi * j / n
            d = V((math.cos(a) * math.cos(phi), math.sin(a) * math.cos(phi), -math.sin(phi)))
            if d.y < -0.32:
                continue  # fully in the removed front half
            kind = kind_fn(f if phi == 0 else 1.0, rng)
            across, vert, rad, taper, roff = shape[kind]
            t = V((-math.sin(a), math.cos(a), 0))
            v = d.cross(t).normalized()
            lum = lumen(z) if callable(lumen) else lumen
            c = V((x0, y0, z)) + d * (lum + rad + roff)
            cell_into(bins[kind], c, t, v, d, (across * rng.uniform(0.9, 1.1), vert * rng.uniform(0.9, 1.1), rad), taper=taper,
                      seed=rng.randint(0, 999), seg=8, ring=6)
            near_cut = abs(c.y - Y0) < across * 0.9
            if near_cut and nuc is not None:
                np_ = nuc_pos(kind, c, d, rad)
                nuc.sphere(V((np_.x, Y0 - 0.05, np_.z)) if abs(np_.y - Y0) < nuc_r else np_, (nuc_r, nuc_r * 0.8, nuc_r * 1.15),
                           rot=colrot(t, v, d), seg=10, ring=6)
            if extra:
                extra(kind, c, t, v, d, near_cut)
            out.append((kind, c, d))
    return out


_NUC_BASAL = {'chief_cells': 0.45, 'surface_mucous_cells': 0.5, 'mucous_neck_cells': 0.55, 'goblet_cells': 0.6,
              'colonocytes': 0.45, 'stem_cells': 0.2}


def nuc_pos(kind, c, d, rad):
    k = _NUC_BASAL.get(kind, 0.0)
    return c + d * (rad * k)


# =====================================================================================================
# LIVER LOBULE  (µm)
# =====================================================================================================
def hex_edge_r(th, R):
    a = R * math.cos(math.pi / 6)
    t = (th % (math.pi / 3)) - math.pi / 6
    return a / math.cos(t)


def build_liver_lobule():
    rng = random.Random(21)
    m_hep = mat('hepatocytes', '#c98a6a', 0.55, sheen=0.3)
    m_hn = mat('hepatocyte_nuclei', '#6b4a9c', 0.5)
    m_sin = mat('sinusoid_endothelium', '#e07a86', 0.45, alpha=0.38)
    m_rbc = mat('lobule_rbc', '#c4222b', 0.4)
    m_kup = mat('kupffer_cells', '#e0b040', 0.5)
    m_bc = mat('bile_canaliculi', '#4fb24a', 0.4, emit='#4fb24a', emit_k=0.25)
    m_cv = [mat('central_vein', '#5b5fc9', 0.45), mat('central_vein_lumen', '#2e2f6e', 0.6)]
    m_pv = [mat('portal_venule', '#4a56c4', 0.45), mat('portal_venule_lumen', '#262a66', 0.6)]
    m_ha = [mat('hepatic_arteriole', '#d8333b', 0.4), mat('hepatic_arteriole_lumen', '#6a1418', 0.6)]
    m_bd = [mat('bile_ductule', '#3f9e5a', 0.45), mat('bile_ductule_lumen', '#1f4a2a', 0.6)]
    m_pt = mat('portal_tract', '#d6b49c', 0.8)
    R, H, T = 380.0, 100.0, 24.0  # hexagon circumradius, slab height, plate thickness
    CV = 46.0
    corners = [V((R * math.cos(math.pi / 3 * k), R * math.sin(math.pi / 3 * k), 0)) for k in range(6)]

    def end_r(th):
        r_e = hex_edge_r(th, R) - 6
        # stop short of the portal tracts at the corners
        r = CV + 4
        while r < r_e:
            p = V((r * math.cos(th), r * math.sin(th), 0))
            if min((p - c).length for c in corners) < 72:
                return r
            r += 4
        return r_e

    # ---- plate layout: 8 plates from the vein, 8 more from r=110, 16 more from r=215
    plates = []
    for k in range(8):
        plates.append((2 * math.pi * k / 8 + math.radians(7), CV + 6))
    for k in range(8):
        plates.append((2 * math.pi * (k + 0.5) / 8 + math.radians(7), 112))
    for k in range(16):
        plates.append((2 * math.pi * (k + 0.5) / 16 + math.radians(7), 218))
    ang_of = lambda th0, r, i: th0 + 0.045 * math.sin(r / 38.0 + i * 1.7) * min(1, (r - CV) / 60)
    # cross-section of a plate (across, height): 4 stacked cells with grooves between them, rounded top
    NL = 4
    cs = [(T / 2 * 0.75, 0.0)]
    for k in range(NL):
        z0 = H * k / NL
        cs += [(T / 2, z0 + H / NL * 0.5), (T / 2 * (0.86 if k < NL - 1 else 0.7), z0 + H / NL * (1.0 if k < NL - 1 else 0.97))]
    cs += [(T / 4, H + 1.2), (0, H + 0.6), (-T / 4, H + 1.2)]
    cs += [(-a, z) for a, z in reversed(cs[1:-3])] + [(-T / 2 * 0.75, 0.0), (0, -0.8)]
    pl = MB()
    hn = MB()
    bc = MB()
    plate_paths = []
    for i, (th0, r0) in enumerate(plates):
        r1 = end_r(th0)
        if r1 - r0 < 30:
            continue
        L = r1 - r0
        ncell = max(2, int(L / 25.0))
        cl = L / ncell
        nr = ncell * 3
        rows = []
        path = []
        for s in range(nr + 1):
            r = r0 + L * s / nr
            th = ang_of(th0, r, i)
            P = V((r * math.cos(th), r * math.sin(th), 0))
            path.append(P)
        plate_paths.append(path)
        for s, P in enumerate(path):
            tg = (path[min(s + 1, nr)] - path[max(s - 1, 0)]).normalized()
            sd = V((-tg.y, tg.x, 0))
            pinch = 0.86 if s % 3 == 0 else 1.0
            endk = 1.0
            if s == 0 or s == nr:
                endk = 0.7
            ring = []
            for a, z in cs:
                zz = z - (1.6 if (s % 3 == 0 and z > H - 1) else 0)
                ring.append(pl.bm.verts.new(P + sd * (a * pinch * endk) + V((0, 0, zz))))
            rows.append(ring)
        m = len(cs)
        for s in range(nr):
            A, B = rows[s], rows[s + 1]
            for j in range(m):
                pl.bm.faces.new((A[j], B[j], B[(j + 1) % m], A[(j + 1) % m]))
        for ring, rev in ((rows[0], False), (rows[-1], True)):
            c = pl.bm.verts.new(sum((v.co for v in ring), V()) / m)
            for j in range(m):
                q = (ring[j], ring[(j + 1) % m], c) if not rev else (ring[(j + 1) % m], ring[j], c)
                pl.bm.faces.new(q)
        # nuclei of the top layer of cells (some binucleate), bile canaliculus along the plate midline
        for k in range(ncell):
            P = path[3 * k + 1].lerp(path[3 * k + 2], 0.5)
            tg = (path[3 * k + 2] - path[3 * k + 1]).normalized()
            if rng.random() < 0.2:
                for sgn in (-1, 1):
                    hn.sphere(P + tg * (5 * sgn) + V((0, 0, H + 0.2)), (3.4, 3.4, 2.4), seg=8, ring=5)
            else:
                hn.sphere(P + V((rng.uniform(-2, 2), rng.uniform(-2, 2), H + 0.3)), (4.4, 4.4, 2.8), seg=8, ring=5)
        bc.sweep([p + V((0, 0, H + 0.9)) for p in path[1:-1]], 1.6, seg=5)
        bc.sweep([path[-2] + V((0, 0, H + 0.9)), path[-1] + V((0, 0, H + 0.9)) + (path[-1] - path[-2]).normalized() * 6, path[-1] + (path[-1] - path[-2]).normalized() * 9 + V((0, 0, H * 0.6))], 1.6, seg=5)
    pl.obj('hepatocyte_plates', m_hep, sharp=60)
    hn.obj('hepatocyte_nuclei', m_hn)
    # ---- sinusoids: a converging tree of channels between the plates (blood flows inward to the central vein)
    sn = MB()
    rb = MB()
    kp = MB()
    sin_paths = []

    def gap_at(r, n):  # half-width of the gap between plates when n plates share the circle
        return max(4.0, (2 * math.pi * r / n - T) / 2 - 1.5)

    levels = [(8, CV + 2, 118, 0), (16, 112, 224, 1), (32, 218, None, 2)]
    for n, ra, rb_, lev in levels:
        for k in range(n):
            th = 2 * math.pi * (k + 0.5) / n + math.radians(7)
            if lev == 2:
                th = 2 * math.pi * (k + 0.5) / 32 + math.radians(7)
            r_end = rb_ if rb_ else end_r(th) - 4
            if r_end - ra < 15:
                continue
            pts = []
            steps = max(4, int((r_end - ra) / 10))
            for s in range(steps + 1):
                r = ra + (r_end - ra) * s / steps
                pts.append(V((r * math.cos(th), r * math.sin(th), 0)))
            sin_paths.append((pts, n))
            hsweep(sn, pts, lambda u, ra=ra, r_end=r_end, n=n: gap_at(ra + (r_end - ra) * u, n), H / 2 + 0.5, H / 2, seg=10, caps=False)
    sn.obj('sinusoids', m_sin, sharp=80)
    for pts, n in sin_paths:
        L = path_len(pts)
        for q in resample(pts, 24)[1:]:
            r = q.length
            g = gap_at(r, n)
            c = q + V((0, 0, rng.uniform(14, H - 14))) + V((-q.y, q.x, 0)).normalized() * rng.uniform(-g * 0.3, g * 0.3)
            rbc_into(rb, c, rand_unit(rng), 0.95, seg=10, ring=5)
            if rng.random() < 0.12:  # Kupffer cell anchored to the sinusoid lining
                sd = V((-q.y, q.x, 0)).normalized() * (1 if rng.random() < 0.5 else -1)
                kc = q + sd * (g - 3) + V((0, 0, rng.uniform(H * 0.55, H - 8)))
                kp.sphere(kc, (7.5, 5, 5), rot=rot_to((0, 0, 1), sd), seg=12, ring=8, rough=0.3, freq=2.5, seed=rng.randint(0, 99))
                for _ in range(4):
                    dd = (rand_unit(rng) - sd * 0.6).normalized()
                    kp.sweep([kc, kc + dd * 8 + rand_unit(rng) * 2, kc + dd * 14 + rand_unit(rng) * 3], lambda t: 2.4 * (1 - t) + 0.5, seg=5)
    rb.obj('red_blood_cells', m_rbc)
    kp.obj('kupffer_cells', m_kup)
    bc.obj('bile_canaliculi', m_bc)
    # ---- central vein (opened tube)
    cv = MB()
    cv.sweep([V((0, 0, -30)), V((0, 0, H / 2)), V((0, 0, H + 30))], CV, seg=48, caps=False)
    cv.solidify(4)
    cv.bm.normal_update()
    for f in cv.bm.faces:
        c = f.calc_center_median()
        f.material_index = 1 if f.normal.dot(V((-c.x, -c.y, 0)).normalized()) > 0.3 else 0
    cv.obj('central_vein', m_cv, sharp=70)
    # ---- portal triads at the six corners
    pt = MB(); pv = MB(); ha = MB(); bd = MB()

    def vessel(mb, c, r, wall, z0, z1, branch=None):
        sub = MB()
        sub.sweep([c + V((0, 0, z0)), c + V((0, 0, (z0 + z1) / 2)), c + V((0, 0, z1))], r, seg=28, caps=False)
        sub.solidify(wall)
        sub.bm.normal_update()
        for f in sub.bm.faces:
            cc = f.calc_center_median()
            f.material_index = 1 if f.normal.dot(V((c.x - cc.x, c.y - cc.y, 0)).normalized()) > 0.3 else 0
        mb.add_bm(sub.bm, keep_mi=True)

    for k, c in enumerate(corners):
        inward = -c.normalized()
        sd = V((-inward.y, inward.x, 0))
        sub = MB()
        sub.sphere(c + V((0, 0, H / 2)), (40, 40, H / 2 + 2), seg=28, ring=14, deform=lambda p: V((p.x, p.y, max(-1, min(1, p.z * 1.8)))),
                   rough=0.06, freq=2, seed=k)
        pt.add_bm(sub.bm)
        pvc = c + sd * 14 + inward * 4
        vessel(pv, pvc, 24, 3, -32, H + 32)
        vessel(ha, c - sd * 24 + inward * 18, 8, 4.5, -26, H + 26)
        vessel(bd, c - sd * 26 - inward * 16, 8.5, 5, -22, H + 22)
        # inlet venules feeding the peripheral sinusoids
        for s_ in (-1, 1):
            a = pvc + V((0, 0, H * 0.55))
            b = c + inward * 70 + sd * (s_ * 46) + V((0, 0, H * 0.6))
            pv.mi = 0
            pv.sweep(catmull([a, a.lerp(b, 0.5) + V((0, 0, 6)), b], 6), lambda t: 7 * (1 - t) + 3, seg=8)
    pt.obj('portal_tract', m_pt)
    pv.obj('portal_venules', m_pv, sharp=70)
    ha.obj('hepatic_arterioles', m_ha, sharp=70)
    bd.obj('bile_ductules', m_bd, sharp=70)
    c0 = corners[5]  # lower-right corner faces the default camera
    return [Lab('Central vein (blood leaves the lobule)', 'central_vein', near=(0, -30, H + 30)),
            Lab('Portal triad', 'portal_tract', near=c0 + V((0, -60, H))),
            Lab('Portal venule (nutrient-rich blood from the gut)', 'portal_venules', near=c0 + V((10, -20, H + 32))),
            Lab('Hepatic arteriole (oxygen-rich blood)', 'hepatic_arterioles', near=c0 + V((-30, -30, H + 26))),
            Lab('Bile ductule (bile flows out)', 'bile_ductules', near=c0 + V((30, 10, H + 22))),
            Lab('Hepatocyte plates (one cell thick)', 'hepatocyte_plates', near=(150, -160, H + 5)),
            Lab('Sinusoids (fenestrated endothelium)', 'sinusoids', near=(-120, -150, H + 2)),
            Lab('Kupffer cell (resident macrophage)', 'kupffer_cells', near=(-200, 120, H)),
            Lab('Bile canaliculi between hepatocytes', 'bile_canaliculi', near=(230, 40, H + 2))]


# =====================================================================================================
# HEPATOCYTE  (µm)
# =====================================================================================================
def build_hepatocyte():
    rng = random.Random(22)
    m_mem = [mat('hepatocyte_membrane', '#d9967a', 0.5, sheen=0.3), mat('hepatocyte_cytosol', '#f4dccb', 0.75)]
    m_mv = mat('sinusoidal_microvilli', '#e7a98c', 0.45)
    m_cmv = mat('canalicular_microvilli', '#5cbf5c', 0.45)
    m_tj = mat('tight_junctions', '#f2c443', 0.35, emit='#f2c443', emit_k=0.2)
    m_bc = mat('bile_canaliculus', '#4fb24a', 0.4, emit='#4fb24a', emit_k=0.35)
    m_ne = [mat('nuclear_envelope', '#7d5bbd', 0.45), mat('nucleoplasm', '#c4ade6', 0.7)]
    m_nl = mat('nucleoli', '#3a2170', 0.55)
    m_chr = mat('chromatin', '#6a46ad', 0.55)
    m_mo = mat('mito_outer', '#e8853a', 0.45)
    m_mi = mat('mito_inner', '#f5b46a', 0.5)
    m_rer = mat('rough_er', '#4f7bd0', 0.5)
    m_rib = mat('ribosomes', '#1d2a66', 0.5)
    m_ser = mat('smooth_er', '#5fb6d9', 0.45)
    m_gly = mat('glycogen_rosettes', '#4a3a5a', 0.6)
    m_go = mat('golgi', '#e2608c', 0.45)
    m_px = mat('peroxisomes', '#c9c84c', 0.45)
    m_ly = mat('lysosomes', '#86bd55', 0.45)
    m_lip = mat('lipid_droplets', '#f7e08a', 0.3, coat=0.3)
    m_end = mat('fenestrated_endothelium', '#e98f9a', 0.45, alpha=0.5)
    m_rbc = mat('hep_rbc', '#c4222b', 0.4)
    A = V((12.0, 11.0, 10.0))  # half-size of the cell (x, y lateral; z = sinusoidal faces)
    GZ, GW, GD = 0.0, 0.75, 0.9  # canaliculus groove centre height, half-width, depth

    def surf(u, v):
        lon = 2 * math.pi * u
        s = 2 * v - 1
        s = 0.35 * s + 0.65 * s ** 3  # rows concentrated around the equator (the canalicular belt)
        lat = s * math.pi / 2
        p = V((math.cos(lat) * math.cos(lon), math.cos(lat) * math.sin(lon), math.sin(lat)))
        q = super_box(p, 5.0)
        q = V((q.x * A.x, q.y * A.y, q.z * A.z))
        q += V((0.5 * noise.noise(q * 0.25), 0.5 * noise.noise(q * 0.25 + V((7, 0, 0))), 0))
        lateral = max(0.0, 1 - abs(p.z) * 4)
        g = GD * math.exp(-((q.z - GZ) / GW) ** 2) * lateral
        h = V((q.x, q.y, 0))
        if h.length > 1e-6:
            q -= h.normalized() * g
        return q

    mb = MB()
    mb.grid_surface(surf, 96, 72, closed_u=True)
    bmesh.ops.remove_doubles(mb.bm, verts=mb.bm.verts[:], dist=1e-4)
    mb.cut(QUARTER)
    mb.solidify(0.15)
    mb.bm.normal_update()
    for f in mb.bm.faces:
        c = f.calc_center_median()
        f.material_index = 1 if f.normal.dot(-c.normalized()) > 0.2 else 0
    mb.obj('membrane', m_mem, sharp=75)

    def inside(q, m=0.0):
        return ((abs(q.x) / (A.x - 1 - m)) ** 5 + (abs(q.y) / (A.y - 1 - m)) ** 5 + (abs(q.z) / (A.z - 1 - m)) ** 5) < 1 and not in_quarter(q, (0, 0, 0), m)

    # ---- sinusoidal-face microvilli (top and bottom) projecting into the space of Disse
    mv = MB()
    for zs, step in ((1, 0.56), (-1, 0.95)):
        x = -A.x + 1.0
        while x < A.x - 1.0:
            y = -A.y + 1.0
            while y < A.y - 1.0:
                px, py = x + rng.uniform(-0.12, 0.12), y + rng.uniform(-0.12, 0.12)
                if not in_quarter((px, py, 0), (0, 0, 0), 0.2) and (abs(px / A.x) ** 5 + abs(py / A.y) ** 5) < 0.75:
                    z0 = zs * (A.z - 0.05)
                    mv.cyl(V((px, py, z0)), V((px, py, z0 + zs * rng.uniform(0.45, 0.7))), 0.08, seg=4)
                y += step
            x += step
    mv.obj('sinusoidal_microvilli', m_mv)
    # ---- canalicular belt: groove bottom path, microvilli in the groove, tight junctions on both lips
    belt = []
    for i in range(240):
        u = i / 240
        lon = 2 * math.pi * u
        p = V((math.cos(lon), math.sin(lon), 0))
        q = super_box(p, 5.0)
        q = V((q.x * A.x, q.y * A.y, GZ))
        q += V((0.5 * noise.noise(q * 0.25), 0.5 * noise.noise(q * 0.25 + V((7, 0, 0))), 0))
        belt.append(q)
    segs, cur = [], []
    for q in belt + belt[:1]:
        if in_quarter(q, (0, 0, 0), 0.3):
            if len(cur) > 1:
                segs.append(cur)
            cur = []
        else:
            cur.append(q)
    if len(cur) > 1:
        segs.append(cur)
    cm = MB(); tj = MB(); bcl = MB()
    for sg in segs:
        for k, q in enumerate(resample(sg, 0.3)):
            out = V((q.x, q.y, 0)).normalized()
            base = q - out * (GD - 0.05)
            for zz in (-0.35, 0.0, 0.35):
                d = (out + rand_unit(rng) * 0.25).normalized()
                cm.cyl(base + V((0, 0, zz)), base + V((0, 0, zz)) + d * rng.uniform(0.35, 0.55), 0.06, seg=4)
        for zz in (GW * 1.25, -GW * 1.25):
            tj.sweep([q + V((0, 0, zz)) - V((q.x, q.y, 0)).normalized() * 0.05 for q in sg], 0.11, seg=5)
        bcl.sweep([q - V((q.x, q.y, 0)).normalized() * (GD - 0.1) for q in sg], 0.2, seg=6, ellipse=(1.0, 2.6))
    cm.obj('canalicular_microvilli', m_cmv)
    tj.obj('tight_junctions', m_tj)
    bcl.obj('bile_canaliculus', m_bc)
    # ---- fenestrated sinusoidal endothelium over the top face (sieve plates), and a red cell in the sinusoid
    en = MB()
    ZE = A.z + 1.1
    en.grid_surface(lambda u, v: (-16 + 32 * u, -15 + 30 * v, ZE + 0.25 * math.sin(u * 7) * math.cos(v * 5)), 80, 75)
    holes = []
    for _ in range(26):
        sc = V((rng.uniform(-15, 15), rng.uniform(-14, 14), 0))
        for _ in range(rng.randint(8, 16)):
            holes.append(sc + V((rng.uniform(-1.6, 1.6), rng.uniform(-1.6, 1.6), 0)))
    kd = kdtree.KDTree(len(holes))
    for i, h in enumerate(holes):
        kd.insert(h, i)
    kd.balance()
    dead = []
    for f in en.bm.faces:
        c = f.calc_center_median()
        if kd.find(V((c.x, c.y, 0)))[2] < 0.3:
            dead.append(f)
    bmesh.ops.delete(en.bm, geom=dead, context='FACES')
    en.cut(QUARTER)
    en.obj('fenestrated_endothelium', m_end)
    rb = MB()
    rbc_into(rb, V((-6.5, 5.5, ZE + 2.6)), (0.1, 0.15, 1), 1.0, seg=28, ring=16)
    rb.obj('red_blood_cell', m_rbc)
    # ---- nuclei (binucleate cell): double envelope cut with the cell, nucleoli, chromatin, pores
    placed = []
    nb = MB(); nl = MB(); ch = MB()
    for NC, NR in ((V((4.2, 1.6, 1.2)), 3.4), (V((-1.6, -4.6, -1.6)), 3.2)):
        for k, sc in enumerate((1.0, 0.94)):
            sub = MB()
            sub.sphere(NC, NR * sc, seg=40, ring=26, rough=0.03, freq=2, seed=k)
            sub.cut(QUARTER).solidify(0.06)
            sub.bm.normal_update()
            for f in sub.bm.faces:
                f.material_index = 1 if (k == 1 and f.normal.dot((f.calc_center_median() - NC).normalized()) < -0.3) else 0
            nb.add_bm(sub.bm, keep_mi=True)
        nl.sphere(NC + V((-0.6, 0.4, 0.5)), 0.9, seg=20, ring=12, rough=0.15, freq=2.5, seed=3)
        for d in fib_sphere(26, 0.3, rng):
            p = NC + d * NR * 0.84
            if in_quarter(p, (0, 0, 0), 0.4):
                continue
            ch.sphere(p, (0.5, 0.4, 0.14), rot=rot_to((0, 0, 1), d), seg=10, ring=6, rough=0.2, freq=3, seed=rng.randint(0, 50))
        for d in fib_sphere(50, 0.25, rng):
            p = NC + d * NR * 0.985
            if in_quarter(p, (0, 0, 0), 0.3):
                continue
            nb.mi = 0
            nb.torus(p, d, 0.13, 0.045, seg=8, rseg=4)
        placed.append((NC, NR + 0.5))
    nb.obj('nuclei', m_ne, sharp=70)
    nl.obj('nucleoli', m_nl)
    ch.obj('chromatin', m_chr)
    free = lambda q, r: all((q - p).length > r + rr for p, rr in placed)
    # ---- rough ER: stacked parallel cisternae with ribosomes
    rer = MB(); rbs = MB()
    stacks = [(V((-6.5, 3.0, 2.5)), V((0.4, 0.2, 1)), 4), (V((5.5, 6.5, -4.0)), V((0.2, 1, 0.3)), 4), (V((1.5, -2.5, -5.5)), V((0.6, -0.3, 1)), 3), (V((7, -5.5, 4)), V((1, 0.2, 0.4)), 3)]
    for SC, nrm, n in stacks:
        x_, y_, z_ = frame(nrm)
        for k in range(n):
            off = (k - (n - 1) / 2) * 0.55
            sub = MB()
            sub.grid_surface(lambda u, v: SC + z_ * (off + 0.35 * math.sin(u * 4 + k) * math.cos(v * 3)) + x_ * (-3.2 + 6.4 * u) + y_ * (-2.2 + 4.4 * v), 22, 14)
            for vv in list(sub.bm.verts):
                if not inside(vv.co, 0.3) or not free(vv.co, 0.2):
                    sub.bm.verts.remove(vv)
            if not sub.bm.faces:
                sub.bm.free(); continue
            sub.solidify(0.09)
            for vv in sub.bm.verts:
                if rng.random() < 0.1:
                    rbs.ico(vv.co + rand_unit(rng) * 0.07, 0.065, 0)
            rer.add_bm(sub.bm)
        placed.append((SC, 2.6))
    rer.obj('rough_er', m_rer, sharp=70)
    rbs.obj('ribosomes', m_rib)
    # ---- smooth ER tubules with glycogen rosettes clustered among them (glycogen region, lower left)
    se = MB(); gl = MB()
    GCN = V((-6.0, -2.0, -4.5))
    for s0 in [GCN + rand_unit(rng) * 2.5 for _ in range(7)]:
        stack = [(s0, rand_unit(rng), 0)]
        while stack:
            p, d, depth = stack.pop()
            pts = [p]
            for i in range(6):
                d = (d + rand_unit(rng) * 0.55).normalized()
                q = pts[-1] + d * 0.5
                if not inside(q, 0.4) or not free(q, 0.2) or (q - GCN).length > 5.5:
                    break
                pts.append(q)
            if len(pts) > 2:
                se.sweep(catmull(pts, 2), 0.09, seg=5)
                for q in pts[1:]:
                    for _ in range(1):
                        rc = q + rand_unit(rng) * rng.uniform(0.3, 0.7)
                        if inside(rc, 0.3) and free(rc, 0.1):
                            for _ in range(3):
                                gl.ico(rc + rand_unit(rng) * 0.1, 0.085, 0)
                if depth < 3:
                    for _ in range(2):
                        stack.append((pts[-1], (d + rand_unit(rng)).normalized(), depth + 1))
    se.obj('smooth_er', m_ser)
    gl.obj('glycogen_rosettes', m_gly)
    placed.append((GCN, 4.0))
    # ---- Golgi next to the canaliculus (bile secretion), lysosomes, peroxisomes, lipid droplets
    go = MB()
    GC = V((-8.5, -7.6, 1.2))
    gx, gy, gz = frame(V((-0.6, -0.6, 0.15)))
    for k in range(5):
        off = (k - 2) * 0.28
        a, b = 1.9 - abs(k - 2) * 0.15, 1.0
        go.sphere(GC + gz * off, (a, b, 0.09), rot=colrot(gx, gy, gz), seg=24, ring=10,
                  deform=lambda p: V((p.x, p.y, p.z + 0.9 * (p.x ** 2) * 0.8)))
        for s_ in (-1, 1):
            go.sphere(GC + gz * (off + 0.25) + gx * (a + 0.2) * s_, 0.17, seg=8, ring=5)
    go.obj('golgi', m_go)
    placed.append((GC, 2.2))
    ly = MB(); px = MB(); lp = MB()
    for q in scatter_in(14, (A.x - 2, A.y - 2, A.z - 2), keep=lambda q: inside(q, 0.6) and free(q, 0.6) and abs(q.z) < 4, rng=rng):
        ly.sphere(q, rng.uniform(0.3, 0.5), seg=12, ring=8, rough=0.1, freq=3, seed=rng.randint(0, 50))
        placed.append((q, 0.5))
    for q in scatter_in(40, (A.x - 2, A.y - 2, A.z - 2), keep=lambda q: inside(q, 0.5) and free(q, 0.4), rng=rng):
        px.sphere(q, rng.uniform(0.25, 0.4), seg=10, ring=7)
        px.ico(q + V((0.05, -0.05, 0.05)) * 0, 0.12, 0)
        placed.append((q, 0.4))
    for q in scatter_in(3, (A.x - 3, A.y - 3, A.z - 3), keep=lambda q: inside(q, 1.4) and free(q, 1.3), rng=rng):
        lp.sphere(q, rng.uniform(0.9, 1.3), seg=20, ring=14)
        placed.append((q, 1.3))
    ly.obj('lysosomes', m_ly)
    px.obj('peroxisomes', m_px)
    lp.obj('lipid_droplets', m_lip)
    # ---- mitochondria: very many (~1,000-2,000 in a real hepatocyte); 3 opened to show cristae
    P = {'outer': MB(), 'inner': MB()}
    cuts = [(V((3.0, -0.8, 6.5)), V((1, 0.3, 0.2))), (V((-0.9, -8.0, 5.0)), V((0.3, 1, 0.4))), (V((8.5, -0.8, -5.5)), V((0.9, 0.1, -0.4)))]
    for c0, ax in cuts:
        mito_into(P, c0, ax, 2.8, 0.6, cut_dir=(0.45, -0.85, 0.3), cristae=8, seed=rng.randint(0, 99))
        placed.append((c0, 1.6))
    W = {'outer': MB()}
    n = 0
    tries = 0
    while n < 170 and tries < 20000:
        tries += 1
        q = V((rng.uniform(-A.x, A.x), rng.uniform(-A.y, A.y), rng.uniform(-A.z, A.z)))
        ax = rand_unit(rng)
        Lm = rng.uniform(1.4, 2.4)
        if not all(inside(q + ax * (Lm / 2 + 0.4) * s_, 0.6) for s_ in (-1, 0, 1)) or not free(q, 1.0):
            continue
        mito_whole(W['outer'], q, ax, Lm, rng.uniform(0.32, 0.45), seed=n)
        placed.append((q, 0.95))
        n += 1
    W['outer'].obj('mitochondria', m_mo)
    j = P['outer'].obj('_mo', m_mo, sharp=70)
    k = P['inner'].obj('_mi', m_mi, sharp=70)
    join('mitochondria_cutaway', [j, k])
    return [Lab('Sinusoidal face with microvilli (space of Disse)', 'sinusoidal_microvilli', near=(-8, -6, 12)),
            Lab('Fenestrated endothelium (sieve plates)', 'fenestrated_endothelium', near=(-12, 10, 13)),
            Lab('Bile canaliculus (groove between hepatocytes)', 'bile_canaliculus', near=(-6, -12, 0)),
            Lab('Tight junctions seal the canaliculus', 'tight_junctions', near=(13, 6, 1)),
            Lab('Two nuclei (binucleate cell)', 'nuclei', near=(5, -2, 4)),
            Lab('Mitochondria (~1,000–2,000 per cell)', 'mitochondria_cutaway', near=(4, -3, 7)),
            Lab('Glycogen rosettes with smooth ER', 'glycogen_rosettes', near=(-2, -8, -5)),
            Lab('Rough ER (makes albumin and other plasma proteins)', 'rough_er', near=(2, -6, -6))]


# =====================================================================================================
# shared: mucosa block with glands cut lengthwise at the front plane (gastric pit, colon crypt)
# =====================================================================================================
def mucosa_block(name_lp, m_lp, name_epi, m_epi, X0, X1, Y0, Y1, z_epi, z_bot, front_axes, back_pits, front_cut_r, rng):
    """Lamina propria block (z_bot..z_epi) + surface epithelium layer (z_epi..0) with the front glands' channels and
    the back pits' openings cut out by an exact boolean. front_axes: [(axis_fn, z_end, r)], back_pits: [(x, y, r_top, depth)].
    Front faces sit 0.3 behind the cut plane so cut cells (capped at Y0) never z-fight with them."""
    def cutters_for(zlo):
        cs = []
        for axis_fn, z_end, r_fn in front_axes:
            m = MB()
            zs = [z for z in range(6, int(z_end) - 1, -8)] + [int(z_end)]
            pts = [V((*axis_fn(z), z)) for z in zs]
            m.sweep(pts, [r_fn(z) for z in zs], seg=24, caps=True)
            m.sphere(pts[-1], r_fn(z_end), seg=24, ring=12)
            cs.append(m.obj('_cut', mat('_cutmat', '#ffffff')))
        for x, y, rt, depth in back_pits:
            m = MB()
            zs = [8, 0, -depth * 0.35, -depth * 0.7, -depth]
            rs = [rt * 1.15, rt, rt * 0.55, rt * 0.42, rt * 0.4]
            m.sweep([V((x, y, z)) for z in zs], rs, seg=20, caps=True)
            m.sphere(V((x, y, -depth)), rt * 0.4, seg=16, ring=8)
            cs.append(m.obj('_cut', mat('_cutmat', '#ffffff')))
        return cs

    lp = MB()
    slab(lp, lambda x, y: z_bot, lambda x, y: z_epi, X0, X1, Y0 + 0.3, Y1, 8, 6)
    lpo = lp.obj('_lp', m_lp)
    lpb = bool_diff(lpo, cutters_for(z_bot))
    lpb.obj(name_lp, m_lp, sharp=50)
    ep = MB()
    slab(ep, lambda x, y: z_epi - 0.01, lambda x, y: 0.0, X0, X1, Y0 + 0.3, Y1, 8, 6)
    epo = ep.obj('_ep', m_epi[0])
    epb = bool_diff(epo, cutters_for(z_epi))
    pit_axes = [(axis_fn, r_fn) for axis_fn, z_end, r_fn in front_axes]
    for f in epb.bm.faces:
        c = f.calc_center_median()
        side = abs(c.y - (Y0 + 0.3)) < 0.5 or abs(c.y - Y1) < 0.5 or abs(c.x - X0) < 0.5 or abs(c.x - X1) < 0.5
        lining = c.z < -0.5 and c.z > z_epi + 0.5 and not side
        f.material_index = 1 if lining else 0
    epb.obj(name_epi, m_epi, sharp=50)


def front_halfpipe(mb, pts, r, Y0, seg=10):
    """Vessel lying in the cut face: only the half in front of the face is kept (a ridge on the section)."""
    sub = MB()
    sub.sweep(pts, r, seg=seg, caps=True)
    sub.cut([((0, Y0 + 0.2, 0), (0, 1, 0))])
    mb.add_bm(sub.bm)


# =====================================================================================================
# GASTRIC PIT & GLANDS  (µm)  - oxyntic (body/fundus) mucosa
# =====================================================================================================
def build_gastric_pit():
    rng = random.Random(31)
    m_lp = mat('lamina_propria', '#f2d2c6', 0.75)
    m_epi = [mat('surface_epithelium', '#f3e7ef', 0.5, sheen=0.4), mat('pit_lining', '#e9d3e2', 0.55)]
    m_smc = mat('surface_mucous_cells', '#f1e4ee', 0.45, sheen=0.4)
    m_mnc = mat('mucous_neck_cells', '#cfc6ea', 0.5)
    m_par = [mat('parietal_cells', '#ef8ba0', 0.45), mat('parietal_canaliculi', '#fff1f5', 0.4)]
    m_chf = mat('chief_cells', '#6670c6', 0.5)
    m_zym = mat('zymogen_granules', '#f4c46a', 0.35, emit='#f4c46a', emit_k=0.15)
    m_ee = mat('enteroendocrine_cells', '#f2d27a', 0.45)
    m_nuc = mat('gland_nuclei', '#43297e', 0.5)
    m_cap = mat('capillaries', '#cf3a44', 0.4)
    m_imm = mat('lamina_propria_cells', '#7a4fb0', 0.5)
    m_mm = [mat('muscularis_mucosae', '#b9474b', 0.55), mat('muscularis_mucosae_outer', '#a43c44', 0.55)]
    m_mu = mat('mucus_layer', '#dfe9f6', 0.3, alpha=0.3)
    X0, X1, Y0, Y1 = -230.0, 230.0, -110.0, 130.0
    Z_EPI, Z_BOT, Z_MM = -16.0, -560.0, -605.0
    PIT, GB = -130.0, -520.0  # pit bottom, gland base
    gx = [-150.0, 0.0, 150.0]
    lumen = lambda z: 5.0 + 11.0 * max(0.0, (z - PIT) / -PIT) ** 1.3  # funnel-shaped pit, narrow gland lumen
    rcut = lambda z: lumen(z) + 21.0

    def kind_fn(z, rng):
        r = rng.random()
        if z > PIT:
            return 'surface_mucous_cells'
        if z > -185:
            return 'parietal_cells' if r < 0.35 else 'mucous_neck_cells'
        if z > -300:
            return 'parietal_cells' if r < 0.45 else ('enteroendocrine_cells' if r < 0.5 else 'mucous_neck_cells')
        if z > -430:
            return 'parietal_cells' if r < 0.42 else ('enteroendocrine_cells' if r < 0.48 else 'chief_cells')
        return 'parietal_cells' if r < 0.15 else ('enteroendocrine_cells' if r < 0.24 else 'chief_cells')

    shape = {'surface_mucous_cells': (4.6, 5.8, 10.5, 0.1, 0.0), 'mucous_neck_cells': (5.0, 5.8, 8.5, 0.25, 0.0),
             'parietal_cells': (8.0, 8.0, 9.0, 0.0, 2.5), 'chief_cells': (5.2, 5.8, 9.5, 0.35, 0.0),
             'enteroendocrine_cells': (4.2, 5.2, 9.0, 0.45, 0.0)}
    bins = {k: MB() for k in shape}
    nuc = MB(); zym = MB(); ee_g = MB()
    canal = []

    def extra(kind, c, t, v, d, near):
        if not near:
            return
        if kind == 'chief_cells':  # apical zymogen granules
            for _ in range(9):
                q = c - d * rng.uniform(2.5, 8.5) + t * rng.uniform(-3, 3) + v * rng.uniform(-3.5, 3.5)
                zym.ico(V((q.x, Y0 - 0.1, q.z)), rng.uniform(0.7, 1.0), 1)
        elif kind == 'parietal_cells':  # intracellular canaliculus seen in section: pale clefts around the nucleus
            for k in range(3):
                a0 = rng.uniform(0, 6.3)
                pts = [c + (t * math.cos(a0 + u * 0.35) + v * math.sin(a0 + u * 0.35)) * (3.6 + 1.6 * math.sin(u)) for u in range(6)]
                canal.append([V((p.x, Y0 - 0.12, p.z)) for p in pts])
        elif kind == 'enteroendocrine_cells':  # basal secretory granules
            for _ in range(7):
                q = c + d * rng.uniform(2.5, 7.5) + t * rng.uniform(-2.5, 2.5) + v * rng.uniform(-3, 3)
                ee_g.ico(V((q.x, Y0 - 0.1, q.z)), 0.6, 1)

    front_axes = []
    for k, x0 in enumerate(gx):
        ph = rng.uniform(0, 6)
        axis_fn = lambda z, x0=x0, ph=ph: (x0 + 5 * math.sin(z / 70 + ph) * min(1, -z / 150), Y0)
        gland(bins, nuc, lambda f, rng: kind_fn(0 - f * (0 - GB), rng), axis_fn, -4.0, GB, Y0, rng, lumen=lumen, dz=12.0, per_ring=9,
              shape=shape, nuc_r=2.7, extra=extra)
        front_axes.append((axis_fn, GB, rcut))
    for k, b in bins.items():
        b.cut([((0, Y0, 0), (0, -1, 0))], solid_cap=True)
    for pts in canal:
        bins['parietal_cells'].mi = 1
        bins['parietal_cells'].sweep(catmull(pts, 2), 0.55, seg=5)
    bins['surface_mucous_cells'].obj('surface_mucous_cells', m_smc)
    bins['mucous_neck_cells'].obj('mucous_neck_cells', m_mnc)
    bins['parietal_cells'].obj('parietal_cells', m_par)
    bins['chief_cells'].obj('chief_cells', m_chf)
    ee = bins['enteroendocrine_cells']
    ee.add_bm(ee_g.bm)
    ee.obj('enteroendocrine_cells', m_ee)
    nuc.obj('nuclei', m_nuc)
    zym.obj('zymogen_granules', m_zym)
    # back pits on the gastric surface (each continues into several glands hidden in the block)
    back = []
    for row, (yy, xs) in enumerate(((-15.0, (-190, -95, 0, 95, 190)), (80.0, (-150, -50, 50, 150)))):
        for x in xs:
            back.append((x + rng.uniform(-12, 12), yy + rng.uniform(-10, 10), 22.0, 140.0))
    mucosa_block('lamina_propria', m_lp, 'surface_epithelium', m_epi, X0, X1, Y0, Y1, Z_EPI, Z_BOT, front_axes, back, rcut, rng)
    # mucus gel on the surface
    mu = MB()
    slab(mu, lambda x, y: 0.2, lambda x, y: 7.0 + 1.5 * math.sin(x / 40) * math.cos(y / 35), X0, X1, Y0 + 0.3, Y1, 20, 10)
    mu.obj('mucus_layer', m_mu)
    # muscularis mucosae: inner circular + outer longitudinal smooth muscle
    mm = MB()
    slab(mm, lambda x, y: -582, lambda x, y: Z_BOT, X0, X1, Y0 + 0.3, Y1, 8, 4)
    mm.mi = 1
    slab(mm, lambda x, y: Z_MM, lambda x, y: -582.01, X0, X1, Y0 + 0.3, Y1, 8, 4)
    for z in range(-600, -562, 7):  # spindle-shaped smooth muscle nuclei on the section
        for x in range(int(X0) + 10, int(X1) - 5, 22):
            mm.mi = 0
            mm.sphere(V((x + rng.uniform(-6, 6), Y0 + 0.1, z + rng.uniform(-1.5, 1.5))), (7, 1.2, 1.0), seg=8, ring=4)
    mm.obj('muscularis_mucosae', m_mm, sharp=50)
    # lamina propria capillaries (on the section between the glands) and scattered immune cells
    cp = MB()
    for xc in (-75.0, 75.0, -215.0, 215.0):
        for s_ in (-1, 1):
            pts = [V((xc + s_ * 9 + 3 * math.sin(z / 30.0), Y0, z)) for z in range(-545, -25, 15)]
            front_halfpipe(cp, catmull(pts, 2), 3.2, Y0)
        front_halfpipe(cp, catmull([V((xc - 9, Y0, -25)), V((xc, Y0, -16)), V((xc + 9, Y0, -25))], 4), 3.2, Y0)
    for xc in (-75.0, 75.0):  # a few cross-links
        for z in (-200, -380):
            front_halfpipe(cp, [V((xc - 9, Y0, z)), V((xc, Y0, z - 6)), V((xc + 9, Y0, z))], 2.6, Y0)
    cp.obj('capillaries', m_cap)
    im = MB()
    for _ in range(40):
        x = rng.choice((-75.0, 75.0, -215.0, 215.0)) + rng.uniform(-18, 18)
        z = rng.uniform(-540, -40)
        im.sphere(V((x, Y0 + 0.6, z)), 3.2, seg=10, ring=6, rough=0.1, seed=rng.randint(0, 99))
    im.obj('lamina_propria_cells', m_imm)
    x0 = gx[1]
    return [Lab('Gastric pit (foveola) opening on the surface', 'surface_mucous_cells', near=(x0 + 10, Y0, -30)),
            Lab('Surface mucous cells (protective mucus)', 'surface_epithelium', near=(-110, 0, 0)),
            Lab('Mucous neck cells', 'mucous_neck_cells', near=(x0 - 15, Y0, -240)),
            Lab('Parietal cells (acid + intrinsic factor)', 'parietal_cells', near=(x0 + 20, Y0, -330)),
            Lab('Chief cells (pepsinogen)', 'chief_cells', near=(x0 - 20, Y0, -480)),
            Lab('Enteroendocrine cells (e.g. G cells: gastrin, mainly in the antrum)', 'enteroendocrine_cells', near=(150, Y0, -420)),
            Lab('Lamina propria capillaries', 'capillaries', near=(-75, Y0 - 4, -300)),
            Lab('Muscularis mucosae', 'muscularis_mucosae', near=(-150, Y0, -590))]


# =====================================================================================================
# PARIETAL CELL  (µm)
# =====================================================================================================
def build_parietal_cell():
    rng = random.Random(32)
    m_mem = [mat('parietal_membrane', '#ec8fa2', 0.5, sheen=0.3), mat('parietal_cytosol', '#f8d9df', 0.75)]
    m_can = mat('canaliculus_membrane', '#d8457a', 0.45, alpha=0.6)
    m_mv = mat('canalicular_microvilli', '#ffc4d6', 0.45)
    m_pp = mat('proton_pumps', '#2fc6e0', 0.35, emit='#2fc6e0', emit_k=0.35)
    m_tv = mat('tubulovesicles', '#8fc8ee', 0.4)
    m_ne = [mat('nuclear_envelope', '#7d5bbd', 0.45), mat('nucleoplasm', '#c4ade6', 0.7)]
    m_nl = mat('nucleolus', '#3a2170', 0.55)
    m_chr = mat('chromatin', '#6a46ad', 0.55)
    m_mo = mat('mito_outer', '#e8853a', 0.45)
    m_mi = mat('mito_inner', '#f5b46a', 0.5)
    m_go = mat('golgi', '#e2608c', 0.45)
    m_tj = mat('tight_junction', '#f2c443', 0.35, emit='#f2c443', emit_k=0.2)
    CR = V((11.0, 10.5, 11.5))
    TOP = CR.z * 0.9
    APEX = V((0.0, 0.0, TOP))

    def shape(p):
        k = 1 - 0.13 * p.z  # slightly pyramidal: narrow apical pole on top
        return V((p.x * k, p.y * k, p.z))

    def inside(q, m=0.0):
        k = 1 - 0.13 * max(-1, min(1, q.z / CR.z))
        return (q.x / (CR.x * k - 0.7 - m)) ** 2 + (q.y / (CR.y * k - 0.7 - m)) ** 2 + (q.z / (CR.z - 0.7 - m)) ** 2 < 1 and not in_quarter(q, (0, 0, 0), m)

    mb = MB()
    mb.sphere((0, 0, 0), CR, seg=96, ring=64, deform=shape, rough=0.03, freq=2.0, seed=4)
    dead = [f for f in mb.bm.faces if (f.calc_center_median() - V((0, 0, CR.z))).length < 1.3]
    bmesh.ops.delete(mb.bm, geom=dead, context='FACES')  # apical opening of the canaliculus into the gland lumen
    mb.cut(QUARTER)
    mb.solidify(0.15)
    mb.bm.normal_update()
    for f in mb.bm.faces:
        c = f.calc_center_median()
        f.material_index = 1 if f.normal.dot(-c.normalized()) > 0.2 else 0
    mb.obj('membrane', m_mem, sharp=75)
    tj = MB()
    tj.torus(V((0, 0, CR.z * 0.84)), (0, 0, 1), math.sqrt(1 - 0.84 ** 2) * CR.x * (1 - 0.13 * 0.84) + 0.05, 0.18, seg=48, rseg=5)
    tj.cut(QUARTER)
    tj.obj('tight_junctions', m_tj)
    # ---- nucleus (central, round)
    NC, NR = V((0.4, 0.6, -2.2)), 3.7
    nb = MB(); ch = MB(); nl = MB()
    for k, sc in enumerate((1.0, 0.94)):
        sub = MB()
        sub.sphere(NC, NR * sc, seg=48, ring=30, rough=0.03, freq=2, seed=k)
        sub.cut(QUARTER).solidify(0.06)
        sub.bm.normal_update()
        for f in sub.bm.faces:
            f.material_index = 1 if (k == 1 and f.normal.dot((f.calc_center_median() - NC).normalized()) < -0.3) else 0
        nb.add_bm(sub.bm, keep_mi=True)
    nb.obj('nucleus', m_ne, sharp=70)
    nl.sphere(NC + V((-0.8, 0.9, 0.4)), 1.0, seg=20, ring=12, rough=0.15, freq=2.5, seed=3)
    nl.obj('nucleolus', m_nl)
    for d in fib_sphere(30, 0.3, rng):
        p = NC + d * NR * 0.84
        if in_quarter(p, (0, 0, 0), 0.4):
            continue
        ch.sphere(p, (0.55, 0.45, 0.15), rot=rot_to((0, 0, 1), d), seg=10, ring=6, rough=0.2, freq=3, seed=rng.randint(0, 50))
    ch.obj('chromatin', m_chr)
    # ---- intracellular canaliculus: trunk from the apical opening, a loop around the nucleus, branching side channels
    RC = 0.85
    paths = []
    trunk = catmull([APEX + V((0, 0, 0.8)), V((0.2, 0.1, 7.5)), V((0.6, 0.5, 4.8)), V((1.0, 0.0, 3.0))], 6)
    paths.append(trunk)
    loop = [NC + V((math.cos(a) * 6.3, math.sin(a) * 6.0, 4.6 + 0.9 * math.sin(3 * a))) for a in [2 * math.pi * i / 12 for i in range(12)]]
    loop_c = catmull(loop, 6, closed=True)
    loop_c.append(loop_c[0])
    paths.append(loop_c)
    paths.append(catmull([V((1.0, 0.0, 3.0)), V((3.5, -1.5, 3.6)), loop[11]], 5))
    for k in range(9):
        a = 2 * math.pi * k / 9 + 0.3
        p0 = NC + V((math.cos(a) * 6.3, math.sin(a) * 6.0, 4.6 + 0.9 * math.sin(3 * a)))
        pts = [p0]
        d = V((math.cos(a), math.sin(a), -0.8 if k % 2 else 0.25)).normalized()
        for i in range(7):
            d = (d + rand_unit(rng) * 0.35).normalized()
            q = pts[-1] + d * 0.9
            if not inside(q, 1.4) or (q - NC).length < NR + 1.4:
                break
            pts.append(q)
        if len(pts) > 2:
            paths.append(catmull(pts, 4))
            if rng.random() < 0.6 and len(pts) > 4:  # side branch
                q0 = pts[len(pts) // 2]
                dd = (d.cross(V((0, 0, 1))) + rand_unit(rng) * 0.3).normalized()
                br = [q0]
                for i in range(4):
                    q = br[-1] + dd * 0.9
                    if not inside(q, 1.4) or (q - NC).length < NR + 1.4:
                        break
                    br.append(q)
                if len(br) > 2:
                    paths.append(catmull(br, 4))
    cn = MB(); mv = MB(); pp = MB()
    path_pts = []
    for P in paths:
        R_ = resample(P, 0.25)
        cn.sweep(R_, RC, seg=14, caps=False)
        path_pts += R_
        # microvilli lining the canaliculus (stimulated state) with H+/K+-ATPase pumps
        for i in range(1, len(R_) - 1):
            tg = (R_[i + 1] - R_[i - 1]).normalized()
            x_, y_, _ = frame(tg)
            for j in range(7):
                a = 2 * math.pi * (j + 0.5 * (i % 2)) / 7
                n_ = x_ * math.cos(a) + y_ * math.sin(a)
                base = R_[i] + n_ * RC
                if in_quarter(base, (0, 0, 0), 0.05):
                    continue
                tip = base - (n_ + rand_unit(rng) * 0.2).normalized() * RC * rng.uniform(0.45, 0.7)
                mv.cyl(base, tip, 0.065, seg=4)
                if rng.random() < 0.45:
                    pp.ico(base.lerp(tip, rng.uniform(0.3, 0.9)) + n_ * 0.03, 0.06, 0)
    cn.cut(QUARTER)
    cn.obj('intracellular_canaliculus', m_can)
    mv.obj('canalicular_microvilli', m_mv)
    kd = kdtree.KDTree(len(path_pts))
    for i, p in enumerate(path_pts):
        kd.insert(p, i)
    kd.balance()
    # ---- tubulovesicles: membrane stores of proton pumps crowded around the canaliculus
    tv = MB()
    n = 0
    for _ in range(9000):
        if n >= 420:
            break
        q = V((rng.uniform(-CR.x, CR.x), rng.uniform(-CR.y, CR.y), rng.uniform(-CR.z, CR.z)))
        if not inside(q, 0.3) or (q - NC).length < NR + 0.3:
            continue
        dist = kd.find(q)[2]
        if not (RC + 0.25 < dist < RC + 2.2):
            continue
        ax = rand_unit(rng)
        tv.sphere(q, (0.11, 0.11, rng.uniform(0.25, 0.45)), rot=rot_to((0, 0, 1), ax), seg=6, ring=4)
        if rng.random() < 0.5:
            pp.ico(q + ax.orthogonal().normalized() * 0.12, 0.05, 0)
        n += 1
    tv.obj('tubulovesicles', m_tv)
    pp.obj('proton_pumps', m_pp)
    # ---- Golgi (basal side of the nucleus)
    go = MB()
    GC = V((-3.5, 3.0, -6.8))
    gx, gy, gz = frame(V((0.4, -0.3, 1)))
    for k in range(4):
        go.sphere(GC + gz * ((k - 1.5) * 0.28), (1.6 - abs(k - 1.5) * 0.15, 0.9, 0.08), rot=colrot(gx, gy, gz), seg=20, ring=8,
                  deform=lambda p: V((p.x, p.y, p.z + 0.7 * p.x ** 2)))
    go.obj('golgi', m_go)
    # ---- mitochondria: ~30-40% of the cell volume, packed between the canalicular channels
    placed = [(NC, NR + 0.4), (GC, 2.0)]
    P = {'outer': MB(), 'inner': MB()}
    for c0, ax in ((V((4.5, -0.6, -4.5)), V((1, 0.2, 0.4))), (V((-0.6, -5.5, -5.0)), V((0.2, 1, -0.3))), (V((6.5, -0.6, 2.0)), V((0.3, 0.2, 1)))):
        mito_into(P, c0, ax, 2.6, 0.6, cut_dir=(0.45, -0.85, 0.3), cristae=8, seed=rng.randint(0, 99))
        placed.append((c0, 1.5))
    W = MB()
    n = 0
    for _ in range(40000):
        if n >= 330:
            break
        q = V((rng.uniform(-CR.x, CR.x), rng.uniform(-CR.y, CR.y), rng.uniform(-CR.z, CR.z)))
        ax = rand_unit(rng)
        Lm = rng.uniform(1.3, 2.2)
        if not all(inside(q + ax * (Lm / 2 + 0.3) * s_, 0.3) for s_ in (-1, 0, 1)):
            continue
        if kd.find(q)[2] < RC + 0.8 or not all((q - p).length > r + 0.75 for p, r in placed):
            continue
        mito_whole(W, q, ax, Lm, rng.uniform(0.3, 0.42), seed=n)
        placed.append((q, 0.75))
        n += 1
    W.obj('mitochondria', m_mo)
    j = P['outer'].obj('_mo', m_mo, sharp=70)
    k = P['inner'].obj('_mi', m_mi, sharp=70)
    join('mitochondria_cutaway', [j, k])
    return [Lab('Opening into the gland lumen (apical surface)', 'membrane', near=(0, -1, CR.z + 1)),
            Lab('Intracellular canaliculus', 'intracellular_canaliculus', near=(4, -3, 5)),
            Lab('Microvilli lining the canaliculus', 'canalicular_microvilli', near=(6, -1, 4)),
            Lab('Proton pumps (H+/K+-ATPase)', 'proton_pumps', near=(2, -6, 5)),
            Lab('Tubulovesicles (stored pumps)', 'tubulovesicles', near=(-3, -6, 3)),
            Lab('Mitochondria (~30–40% of the cell volume)', 'mitochondria_cutaway', near=(5, -3, -4)),
            Lab('Nucleus', 'nucleus', near=(1, -3, -2))]


# =====================================================================================================
# PANCREATIC ISLET in exocrine acini  (µm)  - human (intermingled) pattern
# =====================================================================================================
def build_pancreatic_islet():
    rng = random.Random(41)
    m_b = mat('beta_cells', '#69b86c', 0.5)
    m_a = mat('alpha_cells', '#e0535a', 0.5)
    m_d = mat('delta_cells', '#4f86dc', 0.5)
    m_n = mat('islet_nuclei', '#3d2a78', 0.5)
    m_gr = mat('secretory_granules', '#fff1b8', 0.35, emit='#fff1b8', emit_k=0.2)
    m_cap = [mat('capillaries', '#a3202c', 0.4), mat('capillary_lumen', '#5a1018', 0.6)]
    m_rbc = mat('islet_rbc', '#c4222b', 0.4)
    m_ac = mat('acinar_cells', '#ffffff', 0.5, vc=True)
    m_zy = mat('zymogen_granules', '#f6a24a', 0.35, emit='#f6a24a', emit_k=0.15)
    m_an = mat('acinar_nuclei', '#3d2a78', 0.5)
    m_du = [mat('intercalated_duct', '#bfe3ea', 0.45), mat('duct_lumen', '#5f8a96', 0.6)]
    RI = V((78.0, 74.0, 70.0))
    in_islet = lambda p, m=0.0: (p.x / (RI.x - m)) ** 2 + (p.y / (RI.y - m)) ** 2 + (p.z / (RI.z - m)) ** 2 < 1

    def near_cut(p, w):
        # distance to the visible faces of the QUARTER cut (plane x=0 where y<0, plane y=0 where x>0)
        d1 = abs(p.x) if p.y < 0 else 1e9
        d2 = abs(p.y) if p.x > 0 else 1e9
        return min(d1, d2, math.hypot(p.x, p.y) if (p.x > 0 and p.y < 0) else 1e9) < w

    # ---- capillary network: random walks through the islet (islets are ~5-10x more richly vascularised)
    caps = []
    for k in range(16):
        d0 = rand_unit(rng)
        p = V((d0.x * RI.x, d0.y * RI.y, d0.z * RI.z)) * 1.12
        d = -d0
        pts = [p]
        for i in range(40):
            d = (d + rand_unit(rng) * 0.45).normalized()
            q = pts[-1] + d * 9.0
            if len(pts) > 4 and not in_islet(q, -14):
                pts.append(q)
                break
            pts.append(q)
        caps.append(catmull(pts, 3))
    cap_pts = [q for c in caps for q in resample(c, 3.0)]
    kd = kdtree.KDTree(len(cap_pts))
    for i, q in enumerate(cap_pts):
        kd.insert(q, i)
    kd.balance()
    cp = MB(); rb = MB()
    for c in caps:
        sub = MB()
        sub.sweep(c, 3.3, seg=10, caps=True)
        sub.cut(QUARTER)
        sub.solidify(0.6)
        sub.bm.normal_update()
        for f in sub.bm.faces:
            cc = f.calc_center_median()
            co, idx, dist = kd.find(cc)
            f.material_index = 1 if f.normal.dot((co - cc).normalized() if (co - cc).length > 1e-6 else V((0, 0, 1))) > 0.3 else 0
        cp.add_bm(sub.bm, keep_mi=True)
        R_ = resample(c, 9.0)
        for i in range(1, len(R_) - 1, 2):
            if not in_quarter(R_[i], (0, 0, 0), 4.0) and near_cut(R_[i], 6):
                rbc_into(rb, R_[i], R_[i + 1] - R_[i - 1], 0.62, seg=12, ring=6, cup=0.08)
    # ---- endocrine cells on a jittered grid (only those near the opened faces are visible and are built)
    bins = {'alpha': MB(), 'beta': MB(), 'delta': MB()}
    nu = MB(); gr = MB()
    S = 10.5
    n_kind = {'alpha': 0, 'beta': 0, 'delta': 0}
    xs = [i * S for i in range(-8, 9)]
    for x in xs:
        for y in xs:
            for z in xs:
                p = V((x + (z / S % 2) * S / 2, y, z)) + rand_unit(rng) * 1.6
                if not in_islet(p, 4) or in_quarter(p, (0, 0, 0), -4):
                    continue
                if not near_cut(p, 14):
                    continue
                co, idx, dist = kd.find(p)
                if dist < 3.3 + 3.0:
                    continue
                r = rng.random()
                pa = 0.45 if dist < 12 else 0.22
                kind = 'alpha' if r < pa else ('delta' if r < pa + 0.1 else 'beta')
                n_kind[kind] += 1
                bins[kind].sphere(p, (5.9, 5.6, 5.4), rot=Euler((rng.random() * 3, rng.random() * 3, 0)), seg=10, ring=7, rough=0.16, freq=0.35, seed=rng.randint(0, 999))
                if near_cut(p, 5.0):  # nucleus + granules visible on the section
                    if p.y < 0 and abs(p.x) < 5.0:
                        f0, nrm = V((0.25, p.y, p.z)), V((1, 0, 0))
                    else:
                        f0, nrm = V((p.x, -0.25, p.z)), V((0, -1, 0))
                    nu.sphere(f0, (2.6, 2.6, 2.6), seg=10, ring=6)
                    t_, v_, _ = frame(nrm)
                    for _ in range(7):
                        a, rr = rng.uniform(0, 6.3), rng.uniform(3.0, 4.8)
                        gr.ico(f0 + (t_ * math.cos(a) + v_ * math.sin(a)) * rr + nrm * 0.1, 0.42, 0)
    for k, b in bins.items():
        b.cut(QUARTER, solid_cap=True)
    bins['beta'].obj('beta_cells', m_b)
    bins['alpha'].obj('alpha_cells', m_a)
    bins['delta'].obj('delta_cells', m_d)
    nu.obj('islet_nuclei', m_n)
    gr.obj('secretory_granules', m_gr)
    print('ISLET CELLS', n_kind)
    # ---- exocrine acini around the islet
    acini = []
    for d in fib_sphere(70, 0.12, rng):
        c = V((d.x * (RI.x + 27), d.y * (RI.y + 27), d.z * (RI.z + 27)))
        if in_quarter(c, (0, 0, 0), -20):
            continue
        acini.append(c)
    ac = MB(); zy = MB(); an = MB()
    for ci, c in enumerate(acini):
        out = c.normalized()
        for d in fib_sphere(10, 0.35, rng):
            cc = c + d * 13.5
            t_, v_, _ = frame(d)
            cell_into(ac, cc, t_, v_, d, (8.0, 8.0, 10.5), taper=0.35, seg=10, ring=6, rough=0.08, seed=rng.randint(0, 999))
        if near_cut(c, 22):
            # section through the acinus: zymogen granules crowd the apical (central) ends, nuclei basal
            if c.y < 0 and abs(c.x) < 22:
                pl, nrm = 0.0, V((1, 0, 0))
                proj = lambda q: V((0.2, q.y, q.z))
            else:
                pl, nrm = 0.0, V((0, -1, 0))
                proj = lambda q: V((q.x, -0.2, q.z))
            for _ in range(36):
                q = c + rand_unit(rng) * rng.uniform(3.5, 11.0)
                zy.ico(proj(q), rng.uniform(0.7, 1.0), 1)
            for d in fib_sphere(10, 0.35, rng):
                q = c + d * 20.5
                if abs((q - proj(q)).length) < 6:
                    an.sphere(proj(q), 2.6, seg=10, ring=6)
    ac.cut(QUARTER, solid_cap=True)
    aco = ac.obj('acinar_cells', m_ac)
    akd = kdtree.KDTree(len(acini))
    for i, c in enumerate(acini):
        akd.insert(c, i)
    akd.balance()

    def acol(co, n):
        cc, i, dist = akd.find(co)
        return mix('#f3a56e', '#5d4aa8', (dist - 6) / 14)  # apical zymogen (orange-pink) -> basal RER (purple)
    paint(aco, acol)
    zy.obj('zymogen_granules', m_zy)
    an.obj('acinar_nuclei', m_an)
    # ---- intercalated duct draining a few acini, running along the opened face
    vis = [c for c in acini if c.y < 0 and abs(c.x) < 24]
    du = MB()
    if vis:
        a0 = min(vis, key=lambda c: (c - V((0, -80, 55))).length)
        out = a0.normalized()
        pts = [a0, a0 + out * 12 + V((0, 0, 12)), a0 + out * 24 + V((0, 0, 26)), a0 + out * 34 + V((0, 0, 36))]
        pts = [V((-1.0, p.y, p.z)) for p in pts]
        sub = MB()
        sub.sweep(catmull(pts, 6), lambda t: 4.0 + 1.5 * t, seg=16, caps=True)
        sub.cut([((0, 0, 0), (1, 0, 0))])
        sub.solidify(1.2)
        sub.bm.normal_update()
        for f in sub.bm.faces:
            f.material_index = 1 if f.normal.x > 0.5 and f.calc_center_median().x < 0.6 else 0
        du.add_bm(sub.bm, keep_mi=True)
    # exocrine capillaries around the acini
    for k in range(10):
        d0 = rand_unit(rng)
        pts = []
        for i in range(30):
            d0 = (d0 + rand_unit(rng) * 0.25).normalized()
            q = V((d0.x * (RI.x + 43), d0.y * (RI.y + 43), d0.z * (RI.z + 43)))
            if in_quarter(q, (0, 0, 0), 2):
                break
            pts.append(q)
        if len(pts) > 3:
            cp.mi = 0
            cp.sweep(catmull(pts, 3), 3.0, seg=8)
    du.obj('intercalated_duct', m_du)
    cp.obj('capillaries', m_cap)
    rb.obj('red_blood_cells', m_rbc)
    return [Lab('Islet of Langerhans (human pattern: cell types intermingled)', 'beta_cells', near=(10, -30, 72)),
            Lab('Beta cells: insulin (~50–70%)', 'beta_cells', near=(0, -30, -10)),
            Lab('Alpha cells: glucagon (~20–40%)', 'alpha_cells', near=(30, 0, 20)),
            Lab('Delta cells: somatostatin (~10%)', 'delta_cells', near=(0, -50, 30)),
            Lab('Fenestrated capillaries', 'capillaries', near=(0, -40, -40)),
            Lab('Acinar cells (zymogen granules: digestive enzymes)', 'acinar_cells', near=(-40, -100, 40)),
            Lab('Intercalated duct', 'intercalated_duct', near=(0, -110, 110))]


# =====================================================================================================
# COLON CRYPTS  (µm)
# =====================================================================================================
def build_colon_crypt():
    rng = random.Random(51)
    m_lp = mat('lamina_propria', '#f2d2c6', 0.75)
    m_epi = [mat('surface_epithelium', '#eebbb6', 0.5, sheen=0.3), mat('crypt_opening', '#e3d9ea', 0.55)]
    m_col = mat('colonocytes', '#e7a19c', 0.5)
    m_gob = mat('goblet_cells', '#e9f0fb', 0.3, coat=0.3)
    m_st = mat('stem_cells', '#79c497', 0.45)
    m_ee = mat('enteroendocrine_cells', '#f2d27a', 0.45)
    m_nuc = mat('epithelial_nuclei', '#43297e', 0.5)
    m_ly = mat('lymphocytes', '#5a3a9a', 0.45)
    m_pc = mat('plasma_cells', '#8a6ac0', 0.45)
    m_cap = mat('capillaries', '#cf3a44', 0.4)
    m_mm = [mat('muscularis_mucosae', '#b9474b', 0.55), mat('muscularis_mucosae_outer', '#a43c44', 0.55)]
    m_mu = mat('mucus_layer', '#dfe9f6', 0.3, alpha=0.3)
    X0, X1, Y0, Y1 = -205.0, 205.0, -100.0, 130.0
    Z_EPI, Z_BOT, Z_MM = -14.0, -470.0, -505.0
    CB = -440.0  # crypt base
    gx = [-150.0, -50.0, 50.0, 150.0]
    lumen = lambda z: 5.0 + 6.0 * max(0.0, (z + 40) / 40) if z > -40 else 5.0
    rcut = lambda z: lumen(z) + 21.5

    def kind_fn(f, rng):
        r = rng.random()
        if f > 0.9:
            return 'stem_cells' if r < 0.6 else ('enteroendocrine_cells' if r < 0.68 else 'goblet_cells')
        if f < 0.06:
            return 'colonocytes' if r < 0.7 else 'goblet_cells'
        if rng.random() < 0.03:
            return 'enteroendocrine_cells'
        return 'goblet_cells' if r < 0.55 else 'colonocytes'

    shape = {'colonocytes': (4.4, 5.3, 10.5, 0.15, 0.0), 'goblet_cells': (5.6, 5.6, 10.0, -0.35, 0.0),
             'stem_cells': (3.8, 5.3, 10.0, 0.2, 0.0), 'enteroendocrine_cells': (4.0, 5.0, 9.5, 0.45, 0.0)}
    bins = {k: MB() for k in shape}
    nuc = MB()
    front_axes = []
    for k, x0 in enumerate(gx):
        ph = rng.uniform(0, 6)
        axis_fn = lambda z, x0=x0, ph=ph: (x0 + 3 * math.sin(z / 80 + ph), Y0)
        gland(bins, nuc, kind_fn, axis_fn, -3.0, CB, Y0, rng, lumen=lumen, dz=11.0, per_ring=10, shape=shape, nuc_r=2.5)
        front_axes.append((axis_fn, CB, rcut))
    for k, b in bins.items():
        b.cut([((0, Y0, 0), (0, -1, 0))], solid_cap=True)
    bins['colonocytes'].obj('colonocytes', m_col)
    bins['goblet_cells'].obj('goblet_cells', m_gob)
    bins['stem_cells'].obj('stem_cells', m_st)
    bins['enteroendocrine_cells'].obj('enteroendocrine_cells', m_ee)
    nuc.obj('epithelial_nuclei', m_nuc)
    back = []
    for row, yy in enumerate((-5.0, 80.0)):
        for x in ([-100, 0, 100, -195, 195] if row == 0 else [-150, -50, 50, 150]):
            back.append((x + rng.uniform(-6, 6), yy + rng.uniform(-6, 6), 15.0, 90.0))
    mucosa_block('lamina_propria', m_lp, 'surface_epithelium', m_epi, X0, X1, Y0, Y1, Z_EPI, Z_BOT, front_axes, back, rcut, rng)
    # goblet-cell mouths dotted over the surface between crypt openings
    gs = MB()
    for _ in range(260):
        x, y = rng.uniform(X0 + 5, X1 - 5), rng.uniform(Y0 + 8, Y1 - 5)
        if any(math.hypot(x - bx, y - by) < 24 for bx, by, _, _ in back) or any(abs(x - g) < 30 and y < Y0 + 30 for g in gx):
            continue
        gs.sphere(V((x, y, 0.1)), (2.4, 2.4, 0.9), seg=8, ring=4)
    gs.obj('goblet_mouths', m_gob)
    mu = MB()
    slab(mu, lambda x, y: 0.4, lambda x, y: 9.0 + 1.5 * math.sin(x / 40) * math.cos(y / 35), X0, X1, Y0 + 0.3, Y1, 20, 10)
    mu.obj('mucus_layer', m_mu)
    mm = MB()
    slab(mm, lambda x, y: -488, lambda x, y: Z_BOT, X0, X1, Y0 + 0.3, Y1, 8, 4)
    mm.mi = 1
    slab(mm, lambda x, y: Z_MM, lambda x, y: -488.01, X0, X1, Y0 + 0.3, Y1, 8, 4)
    for z in range(-500, -472, 7):
        for x in range(int(X0) + 10, int(X1) - 5, 22):
            mm.mi = 0
            mm.sphere(V((x + rng.uniform(-6, 6), Y0 + 0.1, z + rng.uniform(-1.5, 1.5))), (7, 1.2, 1.0), seg=8, ring=4)
    mm.obj('muscularis_mucosae', m_mm, sharp=50)
    # lamina propria: capillaries (pericryptal net) and immune cells
    cp = MB()
    for xc in (-100.0, 0.0, 100.0, -200.0, 200.0):
        for s_ in (-1, 1):
            if abs(xc + s_ * 9) > 203:
                continue
            pts = [V((xc + s_ * 9 + 3 * math.sin(z / 30.0), Y0, z)) for z in range(-455, -18, 15)]
            front_halfpipe(cp, catmull(pts, 2), 3.0, Y0)
        if abs(xc) < 200:
            front_halfpipe(cp, catmull([V((xc - 9, Y0, -18)), V((xc, Y0, -10)), V((xc + 9, Y0, -18))], 4), 3.0, Y0)
            for z in (-150, -310):
                front_halfpipe(cp, [V((xc - 9, Y0, z)), V((xc, Y0, z - 6)), V((xc + 9, Y0, z))], 2.4, Y0)
    cp.obj('capillaries', m_cap)
    ly = MB(); pc = MB()
    for _ in range(60):
        x = rng.choice((-100.0, 0.0, 100.0, -195.0, 195.0)) + rng.uniform(-16, 16)
        z = rng.uniform(-450, -25)
        if rng.random() < 0.65:
            ly.sphere(V((x, Y0 + 0.8, z)), 3.3, seg=10, ring=6, rough=0.1, seed=rng.randint(0, 99))
        else:
            pc.sphere(V((x, Y0 + 0.8, z)), (4.6, 3.6, 3.6), rot=Euler((0, rng.uniform(0, 3), 0)), seg=10, ring=6, rough=0.1, seed=rng.randint(0, 99))
    ly.obj('lymphocytes', m_ly)
    pc.obj('plasma_cells', m_pc)
    x0 = gx[1]
    return [Lab('Crypt of Lieberkühn (no villi in the colon)', 'colonocytes', near=(x0, Y0, -40)),
            Lab('Goblet cells (mucus)', 'goblet_cells', near=(x0 + 15, Y0, -200)),
            Lab('Colonocytes (absorb water and salt)', 'colonocytes', near=(150, Y0, -60)),
            Lab('Stem cells at the crypt base', 'stem_cells', near=(x0, Y0, -445)),
            Lab('Flat surface with crypt openings', 'surface_epithelium', near=(0, 40, 0)),
            Lab('Lymphocytes in the lamina propria', 'lymphocytes', near=(0, Y0 - 3, -260)),
            Lab('Capillaries', 'capillaries', near=(100, Y0 - 4, -330)),
            Lab('Muscularis mucosae', 'muscularis_mucosae', near=(-100, Y0, -495))]


# =====================================================================================================
# SPLEEN: white pulp and red pulp  (µm)
# =====================================================================================================
def build_spleen_pulp():
    rng = random.Random(61)
    m_art = mat('central_arteriole', '#d8333b', 0.4)
    m_lum = mat('arteriole_lumen', '#6a1418', 0.6)
    m_pals = mat('pals', '#4b5fc0', 0.55)
    m_fol = mat('follicle', '#5a3a9a', 0.55)
    m_gc = mat('germinal_centre', '#b6a3dd', 0.6)
    m_mz = mat('marginal_zone', '#c48ab8', 0.6)
    m_tc = mat('t_cells', '#6c80dc', 0.5)
    m_bc = mat('b_cells', '#7a56b8', 0.5)
    m_gcc = mat('germinal_centre_cells', '#d2c4ee', 0.5)
    m_mzc = mat('marginal_zone_cells', '#d9a2cc', 0.5)
    m_st = mat('sinusoid_stave_cells', '#e7b3b8', 0.45)
    m_rf = mat('ring_fibres', '#f0e2b0', 0.45)
    m_ret = mat('reticular_fibres', '#e6d49a', 0.5)
    m_rbc = mat('spleen_rbc', '#c4222b', 0.4)
    m_mac = mat('macrophages', '#d99a3e', 0.5)
    m_pen = mat('penicillar_arterioles', '#d8333b', 0.4)
    XA, XB = -330.0, 330.0
    ZA, ZB = -230.0, 300.0
    YB = 210.0
    PALS_R, PALS_X1 = 58.0, 170.0
    FC, FR, GCC, GCR = V((30, 0, 175)), 108.0, V((45, 0, 200)), 56.0

    def cut_solid(mb, yoff):
        mb.cut([((0, yoff, 0), (0, -1, 0))], solid_cap=True)
        return mb

    # ---- white pulp: marginal zone (behind), PALS, follicle, germinal centre, central arteriole - layered sections
    mzb = MB()
    mzb.sweep([V((XA, 0, 0)), V(((XA + PALS_X1) / 2, 0, 0)), V((PALS_X1 - 25, 0, 0))], PALS_R + 32, seg=40, caps=True)
    mzb.sphere(V((PALS_X1 - 25, 0, 0)), PALS_R + 32, seg=40, ring=20)
    mzb.sphere(FC, FR + 32, seg=48, ring=28, rough=0.03, freq=2, seed=5)
    cut_solid(mzb, 0.0).obj('marginal_zone', m_mz, sharp=80)
    pa = MB()
    pa.sweep([V((XA, 0, 0)), V(((XA + PALS_X1) / 2, 0, 0)), V((PALS_X1, 0, 0))], PALS_R, seg=40, caps=True)
    pa.cut([((PALS_X1 - 25, 0, 0), (1, 0, 0))], solid_cap=True)
    pa.sphere(V((PALS_X1 - 25, 0, 0)), PALS_R, seg=40, ring=20)
    cut_solid(pa, -0.6).obj('pals', m_pals, sharp=80)
    fo = MB()
    fo.sphere(FC, FR, seg=48, ring=28, rough=0.03, freq=2, seed=2)
    cut_solid(fo, -0.9).obj('follicle', m_fol, sharp=80)
    gc = MB()
    gc.sphere(GCC, GCR, seg=40, ring=24, rough=0.05, freq=2, seed=3)
    cut_solid(gc, -1.2).obj('germinal_centre', m_gc, sharp=80)
    art = MB()
    apath = [V((XA, 0, 0)), V((-100, 0, 2)), V((60, 0, -2)), V((PALS_X1 + 50, 0, -40)), V((XB, 0, -90))]
    ap = catmull(apath, 10)
    art.sweep(ap, 11.0, seg=24, caps=True)
    # follicular arteriole branch into the follicle
    fb = catmull([V((-20, 0, 1)), V((-5, 0, 50)), V((15, 0, 95)), V((25, 0, 140))], 8)
    art.sweep(fb, lambda t: 6.5 - 2.5 * t, seg=16, caps=True)
    cut_solid(art, -1.5).obj('central_arteriole', m_art, sharp=70)
    lu = MB()
    lu.sweep(ap, 6.5, seg=20, caps=True)
    lu.sweep(fb, lambda t: 3.6 - 1.4 * t, seg=12, caps=True)
    cut_solid(lu, -1.8)
    for q in resample(ap, 16)[1:-1]:
        rbc_into(lu, V((q.x, -1.9, q.z)), (0, 1, 0), 0.62, seg=12, ring=6, spin=rng.uniform(0, 3))
    lu.obj('arteriole_lumen', m_lum)
    # lymphocytes on the section (T cells in the PALS, B cells in the follicle, larger blasts in the germinal centre)
    tc = MB(); bc = MB(); gcc = MB(); mzc = MB()
    for x in range(int(XA) + 4, int(XB), 10):
        for z in range(int(ZA), int(ZB), 10):
            p = V((x + rng.uniform(-3, 3), 0, z + rng.uniform(-3, 3)))
            dg = (p - GCC).length
            df = (p - FC).length
            da = abs(p.z) if p.x < PALS_X1 - 25 else (p - V((PALS_X1 - 25, 0, 0))).length
            dart = min((p - q).length for q in ap[::3])
            if dart < 14:
                continue
            if dg < GCR - 3:
                gcc.ico(V((p.x, -1.25, p.z)), 3.2, 0)
            elif df < FR - 3:
                bc.ico(V((p.x, -0.95, p.z)), 2.5, 0)
            elif da < PALS_R - 3:
                tc.ico(V((p.x, -0.65, p.z)), 2.5, 0)
            else:
                # in the marginal zone shell?
                if (da < PALS_R + 30 and p.x > XA) or df < FR + 30:
                    if rng.random() < 0.7:
                        mzc.ico(V((p.x, -0.05, p.z)), 2.7, 0)
    tc.obj('t_cells', m_tc); bc.obj('b_cells', m_bc); gcc.obj('germinal_centre_cells', m_gcc); mzc.obj('marginal_zone_cells', m_mzc)
    wp_dist = lambda p: min(abs(V((0, p.y, p.z)).length - 0) - PALS_R if p.x < PALS_X1 else (p - V((PALS_X1 - 25, 0, 0))).length - PALS_R,
                            (p - FC).length - FR)
    in_red = lambda p, m=0.0: wp_dist(p) > 34 + m and XA + m < p.x < XB - m and -0.5 + m < p.y < YB - m and ZA + m < p.z < ZB - m
    # ---- red pulp: venous sinusoids with stave cells + ring fibres, cut lengthwise where they meet the section
    sinus_paths = [
        [V((XA + 10, 2, -175)), V((-120, 5, -185)), V((60, 2, -168)), V((XB - 10, 4, -190))],
        [V((215, 6, 265)), V((230, 25, 150)), V((205, 6, 60)), V((265, 30, -30))],
        [V((-300, 10, 230)), V((-200, 4, 250)), V((-120, 30, 262))],
        [V((-300, 90, -90)), V((-150, 120, -120)), V((40, 100, -110)), V((200, 130, -140))],
        [V((-260, 140, 120)), V((-160, 170, 160)), V((-80, 150, 240))],
        [V((260, 120, 250)), V((290, 150, 120)), V((240, 170, 10))],
        [V((150, 110, 280)), V((120, 160, 220)), V((150, 190, 140))],
    ]
    stv = MB(); rf = MB(); rbc = MB()
    RS = 17.0
    sinus_axes = []
    for si, sp in enumerate(sinus_paths):
        P = resample(catmull(sp, 12), 8.0)
        sinus_axes += P
        n = len(P)
        T = [(P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized() for i in range(n)]
        N = [T[0].orthogonal().normalized()]
        for i in range(1, n):
            N.append((T[i - 1].rotation_difference(T[i]) @ N[-1]).normalized())
        NS = 14
        cell_len = 11  # samples per stave cell (~88 µm)
        for j in range(NS):
            a = 2 * math.pi * j / NS
            stag = (j * 5) % cell_len
            seg_pts = []
            for i in range(n):
                off = N[i] * math.cos(a) + T[i].cross(N[i]) * math.sin(a)
                q = P[i] + off * RS
                if (i + stag) % cell_len == 0 and seg_pts:
                    if len(seg_pts) > 2:
                        stv.sweep(seg_pts, lambda t: 1.7 * math.sin(math.pi * max(0.08, min(0.92, t))) + 0.2, seg=4, caps=True)
                    seg_pts = []
                seg_pts.append(q)
            if len(seg_pts) > 2:
                stv.sweep(seg_pts, lambda t: 1.7 * math.sin(math.pi * max(0.08, min(0.92, t))) + 0.2, seg=4, caps=True)
        for i in range(1, n - 1, 3):
            rf.torus(P[i], T[i], RS + 1.9, 0.5, seg=24, rseg=4)
        for i in range(2, n - 2, 4):  # red cells in the lumen and squeezing through the slits between staves
            rbc_into(rbc, P[i] + rand_unit(rng) * 6, rand_unit(rng), 1.0, seg=10, ring=5)
            if rng.random() < 0.5:
                a = 2 * math.pi * (rng.randint(0, NS - 1) + 0.5) / NS
                off = N[i] * math.cos(a) + T[i].cross(N[i]) * math.sin(a)
                rbc_into(rbc, P[i] + off * RS, off.cross(T[i]), 0.95, seg=10, ring=5, cup=0.25)
    stv.cut([((0, 0, 0), (0, -1, 0))])
    rf.cut([((0, 0, 0), (0, -1, 0))])
    stv.obj('sinusoids', m_st)
    rf.obj('ring_fibres', m_rf)
    skd = kdtree.KDTree(len(sinus_axes))
    for i, q in enumerate(sinus_axes):
        skd.insert(q, i)
    skd.balance()
    # cords of Billroth: reticular meshwork with red cells and macrophages
    ret = MB(); mac = MB()
    nodes = []
    for _ in range(9000):
        if len(nodes) >= 420:
            break
        p = V((rng.uniform(XA, XB), rng.uniform(0, YB), rng.uniform(ZA, ZB)))
        if in_red(p, 3) and skd.find(p)[2] > RS + 5:
            nodes.append(p)
    nkd = kdtree.KDTree(len(nodes))
    for i, q in enumerate(nodes):
        nkd.insert(q, i)
    nkd.balance()
    for i, p in enumerate(nodes):
        for (q, j, dist) in nkd.find_n(p, 4)[1:]:
            if j > i and dist < 60:
                mid = p.lerp(q, 0.5) + rand_unit(rng) * 4
                ret.sweep([p, mid, q], 0.7, seg=4, caps=False)
    ret.obj('reticular_fibres', m_ret)
    n = 0
    for _ in range(20000):
        if n >= 650:
            break
        p = V((rng.uniform(XA, XB), rng.uniform(1, YB), rng.uniform(ZA, ZB)))
        if not in_red(p, 5) or skd.find(p)[2] < RS + 5:
            continue
        rbc_into(rbc, p, rand_unit(rng), 1.0, seg=8, ring=4)
        n += 1
    rbc.obj('red_blood_cells', m_rbc)
    n = 0
    for _ in range(4000):
        if n >= 26:
            break
        p = V((rng.uniform(XA, XB), rng.uniform(8, YB), rng.uniform(ZA, ZB)))
        if not in_red(p, 12) or skd.find(p)[2] < RS + 14:
            continue
        mac.sphere(p, (11, 9, 8), rot=Euler((rng.random() * 3, rng.random() * 3, 0)), seg=16, ring=10, rough=0.3, freq=1.6, seed=rng.randint(0, 99))
        for _ in range(5):
            d = rand_unit(rng)
            mac.sweep([p + d * 7, p + d * 15 + rand_unit(rng) * 3, p + d * 22 + rand_unit(rng) * 5], lambda t: 3.2 * (1 - t) + 0.6, seg=6)
        n += 1
    mac.obj('macrophages', m_mac)
    # penicillar arterioles leaving the white pulp and opening into the cords (open circulation)
    pen = MB()
    for x0, z0, d in ((-200, -PALS_R, V((0.1, 0.5, -1))), (-40, -PALS_R, V((-0.2, 0.6, -1))), (110, -PALS_R, V((0.3, 0.5, -1))),
                      (FC.x + 80, FC.z + 60, V((0.8, 0.4, 0.6))), (FC.x - 90, FC.z + 50, V((-0.8, 0.5, 0.5)))):
        p = V((x0, 6, z0))
        d = d.normalized()
        pts = [p]
        for i in range(7):
            d = (d + rand_unit(rng) * 0.15).normalized()
            pts.append(pts[-1] + d * 10)
        pen.sweep(catmull(pts, 3), lambda t: 3.2 - 1.2 * t, seg=8)
        for k in range(3):
            dd = (d + rand_unit(rng) * 0.6).normalized()
            pen.sweep(catmull([pts[-1], pts[-1] + dd * 12, pts[-1] + dd * 22 + rand_unit(rng) * 5], 3), lambda t: 1.9 - 0.8 * t, seg=6)
    pen.obj('penicillar_arterioles', m_pen)
    return [Lab('Central arteriole', 'central_arteriole', near=(-160, -5, 0)),
            Lab('PALS: T-cell sheath around the arteriole', 'pals', near=(-240, -5, 35)),
            Lab('Lymphoid follicle (B cells)', 'follicle', near=(-50, -5, 230)),
            Lab('Germinal centre', 'germinal_centre', near=(45, -5, 200)),
            Lab('Marginal zone', 'marginal_zone', near=(150, -5, 230)),
            Lab('Red pulp venous sinusoid (stave cells and ring fibres)', 'sinusoids', near=(0, 0, -190)),
            Lab('Red blood cells in the cords of Billroth', 'red_blood_cells', near=(250, 60, 280)),
            Lab('Red-pulp macrophages (remove old red cells)', 'macrophages', near=(-250, 80, -200))]


# =====================================================================================================
# catalog specs
# =====================================================================================================
O = {}
O['liver_lobule'] = dict(id='liver_lobule', level='tissue', title='Liver lobule', size='~0.7–1 mm across (hexagon), shown as a ~0.1 mm thick slice', scale_m=0.8e-3,
    summary='The liver is built from about a million hexagonal lobules. At every corner sits a portal triad: a branch of the portal vein bringing nutrient-rich blood from the gut, a branch of the hepatic artery bringing oxygen, and a bile ductule. '
            'Blood from both trickles inward through sinusoids between plates of hepatocytes, one cell thick in adults, and drains into the central vein. Bile flows the opposite way, outward through tiny canaliculi between the hepatocytes to the bile ductules.',
    facts=[['~1 million', 'lobules in an adult liver'], ['~75% / ~25%', 'of the liver\'s blood comes from the portal vein / hepatic artery'],
           ['~1.5 litres', 'of blood flow through the liver every minute'], ['opposite directions', 'blood flows to the centre, bile flows out to the triads']],
    parts=[('hepatocyte_plates', 'Hepatocyte plates'), ('hepatocyte_nuclei', 'Hepatocyte nuclei'), ('sinusoids', 'Sinusoids'),
           ('red_blood_cells', 'Red blood cells'), ('kupffer_cells', 'Kupffer cells'), ('bile_canaliculi', 'Bile canaliculi'),
           ('central_vein', 'Central vein'), ('portal_tract', 'Portal tract (connective tissue)'), ('portal_venules', 'Portal venules & inlet venules'),
           ('hepatic_arterioles', 'Hepatic arterioles'), ('bile_ductules', 'Bile ductules')],
    parent='liver', children=['hepatocyte', 'rbc', 'glucose'], anim='spin')
O['hepatocyte'] = dict(id='hepatocyte', level='cell', title='Hepatocyte (liver cell)', size='~20–30 µm across', scale_m=32e-6,
    summary='Hepatocytes do most of the liver\'s chemistry. One side of each liver cell faces the blood: tiny finger-like folds (microvilli) reach through a leaky, sieve-like vessel lining (into the space of Disse) to pick up and release nutrients, proteins and toxins. '
            'Their lateral faces form grooves that join with the neighbouring cell\'s grooves to make bile canaliculi, sealed by tight junctions. Inside are huge numbers of mitochondria, rough ER making plasma proteins such as albumin, '
            'and smooth ER that detoxifies drugs and sits among rosettes of stored glycogen. Many hepatocytes have two nuclei.',
    facts=[['~1,000–2,000', 'mitochondria in one hepatocyte'], ['~25–30%', 'of adult hepatocytes have two nuclei'],
           ['~150–200 days', 'typical hepatocyte lifespan; the liver can regrow after losing much of its mass'], ['~100 nm', 'size of the fenestrae in the endothelium (shown enlarged)']],
    parts=[('membrane', 'Cell membrane'), ('sinusoidal_microvilli', 'Sinusoidal microvilli'), ('fenestrated_endothelium', 'Fenestrated endothelium'),
           ('red_blood_cell', 'Red blood cell (sinusoid)'), ('bile_canaliculus', 'Bile canaliculus'), ('canalicular_microvilli', 'Canalicular microvilli'),
           ('tight_junctions', 'Tight junctions'), ('nuclei', 'Two nuclei'), ('nucleoli', 'Nucleoli'), ('chromatin', 'Chromatin'),
           ('mitochondria', 'Mitochondria'), ('mitochondria_cutaway', 'Mitochondria (opened)'), ('rough_er', 'Rough ER'), ('ribosomes', 'Ribosomes'),
           ('smooth_er', 'Smooth ER'), ('glycogen_rosettes', 'Glycogen rosettes'), ('golgi', 'Golgi apparatus'), ('peroxisomes', 'Peroxisomes'),
           ('lysosomes', 'Lysosomes'), ('lipid_droplets', 'Lipid droplets')],
    parent='liver_lobule', children=['mitochondrion', 'glucose', 'atp', 'dna', 'cell'], anim='spin')

O['gastric_pit'] = dict(id='gastric_pit', level='tissue', title='Gastric pits and glands (stomach lining)', size='mucosa ~0.6 mm deep; pits ~60 µm wide', scale_m=0.62e-3,
    summary='The stomach lining is dotted with millions of gastric pits. Each pit is lined by surface mucous cells and leads down into a few long gastric glands. '
            'Mucous neck cells sit high in the gland, big pink parietal cells make hydrochloric acid and intrinsic factor, and blue-staining chief cells at the base make pepsinogen. '
            'Scattered enteroendocrine cells release hormones; in the antrum these include G cells, which release gastrin. Capillaries in the lamina propria between the glands carry away bicarbonate, and a thin muscularis mucosae lies below.',
    facts=[['~3.5 million', 'gastric pits in the stomach lining'], ['~1.5–2 litres', 'of gastric juice made per day'],
           ['pH ~1.5–3.5', 'typical acidity of the stomach contents'], ['~3–5 days', 'before the surface mucous cells are replaced']],
    parts=[('surface_epithelium', 'Surface epithelium'), ('surface_mucous_cells', 'Surface mucous cells (pit lining)'), ('mucus_layer', 'Mucus layer'),
           ('mucous_neck_cells', 'Mucous neck cells'), ('parietal_cells', 'Parietal cells'), ('chief_cells', 'Chief cells'),
           ('zymogen_granules', 'Zymogen (pepsinogen) granules'), ('enteroendocrine_cells', 'Enteroendocrine cells'), ('nuclei', 'Nuclei'),
           ('lamina_propria', 'Lamina propria'), ('capillaries', 'Capillaries'), ('lamina_propria_cells', 'Immune cells'),
           ('muscularis_mucosae', 'Muscularis mucosae')],
    parent='stomach', children=['parietal_cell', 'cell'], anim='spin')
O['parietal_cell'] = dict(id='parietal_cell', level='cell', title='Parietal cell (acid-making cell)', size='~20–25 µm across', scale_m=25e-6,
    summary='Parietal cells pump hydrochloric acid into the stomach. Each has a deep, branching intracellular canaliculus that opens into the gland lumen. When the cell is stimulated by histamine, gastrin or acetylcholine, '
            'stored bubbles (tubulovesicles) full of acid pumps (H⁺/K⁺-ATPase) merge into the cell's deep channel (the canaliculus), so the pumps can start working. Its surface then bristles with long microvilli covered in pumps. '
            'The pumps swap hydrogen ions for potassium using ATP made by the cell\'s very many mitochondria. Parietal cells also secrete intrinsic factor, needed to absorb vitamin B12.',
    facts=[['~1 million-fold', 'H+ concentration gradient the proton pump works against (pH ~7 vs <1)'], ['~30–40%', 'of the cell volume is mitochondria'],
           ['~1 billion', 'parietal cells in the human stomach'], ['1 ATP', 'swaps 1 H+ out for 1 K+ in at each pump cycle']],
    parts=[('membrane', 'Cell membrane'), ('tight_junctions', 'Tight junctions'), ('intracellular_canaliculus', 'Intracellular canaliculus'),
           ('canalicular_microvilli', 'Canalicular microvilli'), ('proton_pumps', 'Proton pumps (H+/K+-ATPase)'), ('tubulovesicles', 'Tubulovesicles'),
           ('mitochondria', 'Mitochondria'), ('mitochondria_cutaway', 'Mitochondria (opened)'), ('nucleus', 'Nucleus'), ('nucleolus', 'Nucleolus'),
           ('chromatin', 'Chromatin'), ('golgi', 'Golgi apparatus')],
    parent='gastric_pit', children=['mitochondrion', 'atp', 'cell'], anim='spin')

O['pancreatic_islet'] = dict(id='pancreatic_islet', level='tissue', title='Pancreatic islet (islet of Langerhans)', size='islet ~0.15 mm across, in exocrine acini', scale_m=0.32e-3,
    summary='Scattered through the pancreas, among the enzyme-making acini, are about a million small islets of Langerhans, its hormone glands. '
            'Beta cells make insulin, which lowers blood sugar. Alpha cells make glucagon, which raises it, and delta cells make somatostatin, which damps both. '
            'In human islets the three types are mixed together, often with alpha cells along the vessels, rather than forming the beta-cell core seen in rodents. '
            'A dense net of fenestrated capillaries carries the hormones away. Around the islet, acinar cells store digestive enzymes as zymogen granules and release them into tiny intercalated ducts.',
    facts=[['~1 million', 'islets in an adult pancreas'], ['~1–2%', 'of the pancreas is islet tissue; the rest is exocrine'],
           ['~50–70%', 'of human islet cells are insulin-making beta cells'], ['~10%', 'of the pancreas\'s blood flow goes to the islets']],
    parts=[('beta_cells', 'Beta cells (insulin)'), ('alpha_cells', 'Alpha cells (glucagon)'), ('delta_cells', 'Delta cells (somatostatin)'),
           ('islet_nuclei', 'Islet cell nuclei'), ('secretory_granules', 'Hormone granules'), ('capillaries', 'Fenestrated capillaries'),
           ('red_blood_cells', 'Red blood cells'), ('acinar_cells', 'Acinar cells'), ('zymogen_granules', 'Zymogen granules'),
           ('acinar_nuclei', 'Acinar nuclei'), ('intercalated_duct', 'Intercalated duct')],
    parent='pancreas', children=['insulin', 'glucose', 'atp', 'cell'], anim='spin')
O['colon_crypt'] = dict(id='colon_crypt', level='tissue', title='Colon mucosa and crypts', size='crypts ~0.4–0.5 mm deep, ~50–60 µm wide', scale_m=0.52e-3,
    summary='Unlike the small intestine, the colon has no villi. Its flat surface is pitted by straight, tightly packed crypts of Lieberkühn. '
            'The crypts are full of goblet cells, whose mucus lubricates the stool and keeps bacteria away from the lining, and of colonocytes, which absorb water and salt. '
            'Stem cells at the base of each crypt divide continuously; their daughters move up and are shed at the surface within about a week. The lamina propria between the crypts holds capillaries and many immune cells.',
    facts=[['~10 million', 'crypts in the human colon'], ['~2,000', 'cells in a single colonic crypt'],
           ['~5–7 days', 'for the colon lining to renew itself'], ['~1–1.5 litres', 'of water absorbed by the colon each day']],
    parts=[('colonocytes', 'Colonocytes'), ('goblet_cells', 'Goblet cells'), ('goblet_mouths', 'Goblet cell openings'), ('stem_cells', 'Stem cells'),
           ('enteroendocrine_cells', 'Enteroendocrine cells'), ('epithelial_nuclei', 'Nuclei'), ('surface_epithelium', 'Surface epithelium'),
           ('mucus_layer', 'Mucus layer'), ('lamina_propria', 'Lamina propria'), ('capillaries', 'Capillaries'), ('lymphocytes', 'Lymphocytes'),
           ('plasma_cells', 'Plasma cells'), ('muscularis_mucosae', 'Muscularis mucosae')],
    parent='large_intestine', children=['cell', 'lymphocyte'], anim='spin')
O['spleen_pulp'] = dict(id='spleen_pulp', level='tissue', title='Spleen: white pulp and red pulp', size='~0.65 mm wide block', scale_m=0.66e-3,
    summary='The spleen filters the blood. In the white pulp, lymphocytes gather around the central arterioles: T cells form a sheath (the PALS), and B cells form follicles that develop germinal centres when fighting an infection. '
            'A marginal zone rich in B cells and macrophages surrounds the white pulp and samples the blood flowing past. In the red pulp, blood leaves its vessels (into the cords of Billroth) and has to squeeze back in through narrow slits between the rod-like stave cells; old, stiff red cells get stuck and are eaten. '
            'Old or stiff red cells cannot get through and are eaten by macrophages.',
    facts=[['~120 days', 'red-cell lifespan before splenic macrophages recycle the cell'], ['~5%', 'of the cardiac output flows through the spleen'],
           ['<1 µm', 'width (~0.5–1 µm) of the slits between stave cells that a ~7.5 µm red cell must squeeze through'], ['~150 g', 'weight of an adult spleen, about fist-sized']],
    parts=[('central_arteriole', 'Central arteriole'), ('arteriole_lumen', 'Arteriole lumen'), ('pals', 'PALS (T-cell zone)'), ('t_cells', 'T cells'),
           ('follicle', 'Follicle (B-cell zone)'), ('b_cells', 'B cells'), ('germinal_centre', 'Germinal centre'), ('germinal_centre_cells', 'Germinal-centre B cells'),
           ('marginal_zone', 'Marginal zone'), ('marginal_zone_cells', 'Marginal-zone cells'), ('sinusoids', 'Venous sinusoids (stave cells)'),
           ('ring_fibres', 'Ring fibres'), ('reticular_fibres', 'Reticular fibres (cords)'), ('red_blood_cells', 'Red blood cells'),
           ('macrophages', 'Macrophages'), ('penicillar_arterioles', 'Penicillar arterioles')],
    parent='spleen', children=['rbc', 'lymphocyte', 'hemoglobin'], anim='spin')

REGISTRY = [
    (O['liver_lobule'], build_liver_lobule), (O['hepatocyte'], build_hepatocyte),
    (O['gastric_pit'], build_gastric_pit), (O['parietal_cell'], build_parietal_cell),
    (O['pancreatic_islet'], build_pancreatic_islet), (O['colon_crypt'], build_colon_crypt), (O['spleen_pulp'], build_spleen_pulp),
]

if __name__ == '__main__':
    run(REGISTRY)
