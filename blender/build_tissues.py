"""
Builds the TISSUE-level models (alveoli, villi, enterocyte, artery wall, capillary, glomerulus, bone, skin,
neuromuscular junction, podocyte) and merges their entries into models/catalog_cells.json
(the same catalog that build_cells.py writes; each script only replaces its own ids).

Run headless (all, or only some ids):
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python blender/build_tissues.py
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python blender/build_tissues.py -- bone skin

Units while modelling are noted per builder (µm unless stated); models are normalised (largest dimension 2.0) on export.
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
from build_cells import (QUARTER, in_quarter, rotate_all, membrane_shell, scatter_in, mito_into, myofibril_into, band_mats,
                         leukocyte, SARC)


def metaball_mesh(name, balls, res=4.0, thresh=0.6, material=None):
    """balls: [(type, co, radius, size_x or None, rot quaternion or None)] -> mesh object (union surface)."""
    mb = bpy.data.metaballs.new(name + '_mb')
    mb.resolution = res
    mb.render_resolution = res
    mb.threshold = thresh
    for typ, co, r, sx, q in balls:
        e = mb.elements.new(type=typ)
        e.co = co
        e.radius = r
        e.stiffness = 2.0
        if sx is not None:
            e.size_x = sx
        if q is not None:
            e.rotation = q
    ob = link(bpy.data.objects.new(name + '_tmp', mb))
    bpy.context.view_layer.update()
    dg = bpy.context.evaluated_depsgraph_get()
    me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    bpy.data.objects.remove(ob, do_unlink=True)
    bpy.data.metaballs.remove(mb)
    out = link(bpy.data.objects.new(name, me))
    if material:
        me.materials.append(material)
    return out


def slab(mb, f_lo, f_hi, x0, x1, y0, y1, nx, ny):
    """Closed block between two height fields z=f_lo(x,y) and z=f_hi(x,y)."""
    bm = mb.bm
    top, bot = [], []
    for i in range(nx + 1):
        rt, rb = [], []
        for j in range(ny + 1):
            x = x0 + (x1 - x0) * i / nx
            y = y0 + (y1 - y0) * j / ny
            rt.append(bm.verts.new((x, y, f_hi(x, y))))
            rb.append(bm.verts.new((x, y, f_lo(x, y))))
        top.append(rt); bot.append(rb)
    for i in range(nx):
        for j in range(ny):
            bm.faces.new((top[i][j], top[i + 1][j], top[i + 1][j + 1], top[i][j + 1])).material_index = mb.mi
            bm.faces.new((bot[i][j], bot[i][j + 1], bot[i + 1][j + 1], bot[i + 1][j])).material_index = mb.mi
    for i in range(nx):  # y0 and y1 walls
        bm.faces.new((bot[i][0], bot[i + 1][0], top[i + 1][0], top[i][0])).material_index = mb.mi
        bm.faces.new((top[i][ny], top[i + 1][ny], bot[i + 1][ny], bot[i][ny])).material_index = mb.mi
    for j in range(ny):  # x0 and x1 walls
        bm.faces.new((top[0][j], top[0][j + 1], bot[0][j + 1], bot[0][j])).material_index = mb.mi
        bm.faces.new((bot[nx][j], bot[nx][j + 1], top[nx][j + 1], top[nx][j])).material_index = mb.mi


def half(mb, y=0.0, cap=True, cap_mi=None):
    """Cut away everything in front of the plane y (y < y0), capping the section."""
    return mb.cut([((0, y, 0), (0, -1, 0))], solid_cap=cap, cap_mi=cap_mi)


# =====================================================================================================
# ALVEOLI  (µm)
# =====================================================================================================
def build_alveolus():
    rng = random.Random(5)
    m_wall = [mat('alveolar_wall', '#eba0a6', 0.55, sheen=0.4), mat('type_i_pneumocytes', '#f6cfcf', 0.65)]
    m_n1 = mat('type_i_nuclei', '#8b5aa8', 0.5)
    m_t2 = mat('type_ii_pneumocytes', '#8fd0e0', 0.5)
    m_mac = mat('alveolar_macrophage', '#d8c08a', 0.55)
    m_cap = mat('capillary_wall', '#c44a5a', 0.4, alpha=0.55)
    m_rbc = mat('rbc', '#c4222b', 0.4)
    m_br = mat('bronchiole', '#e3b4a0', 0.5)
    m_sm = mat('bronchiole_smooth_muscle', '#b9474b', 0.5)
    R = 100.0
    centres = []
    for ring, z in enumerate((-140.0, 10.0, 160.0)):
        n = 6
        for k in range(n):
            a = 2 * math.pi * (k + 0.5 * ring) / n + rng.uniform(-0.12, 0.12)
            d = 150 + rng.uniform(-8, 8)
            centres.append(V((d * math.cos(a), d * math.sin(a), z + rng.uniform(-15, 15))))
    centres += [V((0, 0, 290)), V((80, 60, 260)), V((-80, 50, 265))]  # terminal sac at the top
    balls = [('BALL', c, R * 1.18, None, None) for c in centres]
    balls += [('CAPSULE', V((0, 0, 60)), 62, 230.0, Quaternion((0, 1, 0), math.pi / 2))]  # alveolar duct
    balls += [('CAPSULE', V((0, 0, -300)), 38, 70.0, Quaternion((0, 1, 0), math.pi / 2))]  # respiratory bronchiole
    sac = metaball_mesh('_sac', balls, res=9.0, thresh=0.6)
    mb = bm_of(sac)
    bmesh.ops.remove_doubles(mb.bm, verts=mb.bm.verts[:], dist=0.5)
    # open the front-top quarter
    mb.cut([((0, 0, -60), (0, 0, 1)), ((0, 0, 0), (0, -1, 0))])
    mb.solidify(5.0)
    mb.bm.normal_update()
    cen = V((0, 0, 40))
    for f in mb.bm.faces:
        c = f.calc_center_median()
        # inner (air-facing) surface: normal points toward the nearest alveolus centre / duct axis
        near = min(centres + [V((0, 0, c.z))], key=lambda q: (q - c).length)
        f.material_index = 1 if f.normal.dot((near - c).normalized()) > 0.3 else 0
    wall = mb.obj('alveolar_wall', m_wall, sharp=70)
    decimate(wall, 0.4)
    # sample the inner surface for cells
    bm = bmesh.new(); bm.from_mesh(wall.data); bm.normal_update()
    inner = [(f.calc_center_median(), f.normal.copy()) for f in bm.faces if f.material_index == 1]
    outer = [(f.calc_center_median(), f.normal.copy()) for f in bm.faces if f.material_index == 0]
    bm.free()
    vis = lambda p: p.y > 4 or p.z < -55
    n1 = MB(); t2 = MB()
    for p, n in rng.sample(inner, min(len(inner), 2500))[:140]:
        n1.sphere(p + n * 1.0, (7.0, 4.0, 1.6), rot=rot_to((0, 0, 1), n) @ Matrix.Rotation(rng.uniform(0, 6), 3, 'Z'), seg=10, ring=6)
    n1.obj('type_i_nuclei', m_n1)
    # type II cells: cuboidal domes, preferring the crests between alveoli
    t2c = []
    for p, n in rng.sample(inner, min(len(inner), 3000)):
        if len(t2c) >= 34:
            break
        dists = sorted((p - c).length for c in centres)
        if dists[1] - dists[0] < 40 and all((p - q).length > 50 for q in t2c):
            t2c.append(p)
            t2.sphere(p + n * 2, (8.0, 8.0, 6.5), rot=rot_to((0, 0, 1), n), seg=16, ring=10, rough=0.08, freq=3, seed=len(t2c))
            for k in range(14):  # apical microvilli tuft
                d = (n + rand_unit(rng) * 0.6).normalized()
                q = p + n * 2 + d * 6.0
                t2.cyl(q, q + d * 2.0, 0.5, seg=4)
    t2.obj('type_ii_pneumocytes', m_t2)
    # alveolar macrophage crawling on the inner wall of an opened alveolus
    mp, mn = min(inner, key=lambda pn: (pn[0] - V((60, 40, 120))).length)
    mc = MB()
    c = mp + mn * 9
    mc.sphere(c, (13, 11, 8), rot=rot_to((0, 0, 1), mn), seg=32, ring=20, rough=0.25, freq=2.5, seed=7)
    for k in range(6):
        d = (rand_unit(rng) - mn * 0.5).normalized()
        mc.sweep(catmull([c, c + d * 12 + rand_unit(rng) * 3, c + d * 22 + rand_unit(rng) * 4 - mn * 4], 4),
                 lambda t: 3.5 * (1 - t) + 0.6, seg=8)
    mc.obj('alveolar_macrophage', m_mac)
    # capillary network hugging the outside of the walls (random walks projected onto the outer surface) + red cells
    dg = bpy.context.evaluated_depsgraph_get()
    bvh = BVHTree.FromObject(wall, dg)
    cp = MB(); rb = MB()
    starts = [pn for pn in outer if vis(pn[0])]
    for w in range(150):
        p, n = rng.choice(starts)
        d = (rand_unit(rng)).cross(n).normalized()
        pts = []
        for i in range(36):
            loc, nrm, idx, dist = bvh.find_nearest(p)
            if loc is None:
                break
            if nrm.dot(n) < 0:
                nrm = -nrm
            q = loc + nrm * 4.2
            if not vis(q) and len(pts) > 2:
                break
            pts.append(q)
            n = nrm
            d = (d - n * d.dot(n) + rand_unit(rng) * 0.35).normalized()
            p = q + d * 7.0
        if len(pts) > 4:
            cc = pts
            cp.sweep(cc, 3.4, seg=5)
            if rng.random() < 0.25:
                rr = resample(cc, 8.5)
                for i in range(1, len(rr) - 1, 2):
                    rbc_into(rb, rr[i], (rr[i + 1] - rr[i - 1]), 0.75, seg=10, ring=5, cup=0.05)
    cp.obj('capillaries', m_cap)
    rb.obj('red_blood_cells', m_rbc)
    # respiratory bronchiole wall with smooth muscle bands at the bottom
    bb = MB()
    bb.sweep([V((0, 0, -380)), V((0, 0, -300)), V((0, 0, -250))], 40, seg=32, caps=False)
    bb.cut([((0, 0, -60), (0, 0, 1)), ((0, 0, 0), (0, -1, 0))]).solidify(6)
    bb.obj('bronchiole', m_br)
    sm = MB()
    for z in range(-375, -255, 14):
        sm.torus((0, 0, z), (0, 0, 1), 47, 3.0, seg=32, rseg=6)
    sm.obj('smooth_muscle', m_sm)
    rotate_all(rz=0)
    return [Lab('Alveolus (opened air sac)', 'alveolar_wall', near=(110, -40, 80)),
            Lab('Type I pneumocytes: ultra-thin gas-exchange lining', 'type_i_nuclei', near=(-60, -30, 120)),
            Lab('Type II pneumocyte (makes surfactant)', 'type_ii_pneumocytes', near=(40, -60, 40)),
            Lab('Alveolar macrophage (dust cell)', 'alveolar_macrophage', near=(60, -20, 140)),
            Lab('Capillary network', 'capillaries', near=(-60, -220, -200)),
            Lab('Red blood cells in capillaries', 'red_blood_cells', near=(150, -150, -200)),
            Lab('Respiratory bronchiole', 'bronchiole', near=(-40, -40, -330))]


# =====================================================================================================
# VILLI  (µm)
# =====================================================================================================
def villus_surface(c, H, Rv, flat=0.75, lean=(0, 0), seed=0):
    def fn(u, v):
        a = 2 * math.pi * u
        z = v * H
        v0 = 1 - Rv / H
        if v > v0:
            k = (v - v0) / (1 - v0)
            rr = Rv * math.sqrt(max(0.0, 1 - k * k))
            z = v0 * H + k * Rv
        else:
            rr = Rv * (1.0 + 0.12 * (1 - v / v0) ** 3)
        w = 1 + 0.04 * noise.noise(V((math.cos(a) * 2, math.sin(a) * 2, z / 80 + seed)))
        x = rr * math.cos(a) * w
        y = rr * math.sin(a) * flat * w
        return (c[0] + x + lean[0] * (z / H) ** 2, c[1] + y + lean[1] * (z / H) ** 2, c[2] + z)
    return fn


def build_villus():
    rng = random.Random(8)
    m_epi = [mat('enterocytes', '#e79a92', 0.55, sheen=0.6), mat('lamina_propria', '#f6d6c4', 0.7)]
    m_bb = mat('brush_border', '#f7c9c0', 0.6, sheen=0.8)
    m_gob = mat('goblet_cells', '#eef2f7', 0.3, coat=0.4)
    m_nuc = mat('epithelial_nuclei', '#6b4aa0', 0.5)
    m_lac = mat('lacteal', '#f6edc8', 0.4)
    m_art = mat('arteriole', '#d9333a', 0.4)
    m_ven = mat('venule', '#3d62c9', 0.4)
    m_cap = mat('capillary_network', '#c0444f', 0.45)
    m_sm = mat('smooth_muscle', '#b5524f', 0.5)
    m_base = [mat('mucosa', '#efc0b0', 0.6), mat('mucosa_cut', '#f3d2c3', 0.7)]
    m_crypt = [mat('crypts', '#e7a59c', 0.55), mat('crypt_lumen', '#b86a6a', 0.7)]
    m_pan = mat('paneth_cells', '#d6463e', 0.45)
    m_mm = mat('muscularis_mucosae', '#b9474b', 0.5)
    H, Rv = 480.0, 55.0
    sites = [V((-150, 60, 0)), V((0, 90, 0)), V((150, 60, 0)), V((-75, -50, 0)), V((75, -50, 0)), V((-220, -40, 0)), V((220, -40, 0))]
    epi = MB(); gob = MB()
    cut_c = sites[3] * 0 + V((0, -40, 0))
    sites[3] = V((-110, -50, 0)); sites[4] = V((110, -50, 0))
    sites.append(cut_c)
    for i, c in enumerate(sites):
        fn = villus_surface(c, H * rng.uniform(0.85, 1.05) if i != 7 else H, Rv * rng.uniform(0.9, 1.1), lean=(rng.uniform(-30, 30), rng.uniform(-20, 20)) if i != 7 else (0, 0), seed=i)
        sub = MB()
        sub.grid_surface(fn, 40, 36, closed_u=True)
        bmesh.ops.remove_doubles(sub.bm, verts=sub.bm.verts[:], dist=0.5)
        if i == 7:  # the opened villus: epithelium shell, front half removed
            sub.cut([((0, c.y, 0), (0, -1, 0))])
            sub.solidify(24.0)
            sub.bm.normal_update()
            for f in sub.bm.faces:
                cc = f.calc_center_median()
                ax = V((c.x, c.y, cc.z))
                f.material_index = 1 if f.normal.dot((ax - cc).normalized()) > 0.3 else 0
        epi.add_bm(sub.bm, keep_mi=(i == 7))
        # goblet cells: pale goblets opening on the surface
        for k in range(16):
            u, v = rng.random(), rng.uniform(0.05, 0.85)
            p = V(fn(u, v)); q = V(fn(u + 0.01, v)); r_ = V(fn(u, v + 0.01))
            n = (q - p).cross(r_ - p).normalized()
            if (p - V((c.x, c.y, p.z))).dot(n) < 0:
                n = -n
            if i == 7 and p.y < c.y + 5:
                continue
            gob.sphere(p - n * 6.0, (6.0, 6.0, 9.0), rot=rot_to((0, 0, 1), n), seg=12, ring=8)
            gob.torus(p + n * 2.4, n, 2.6, 1.0, seg=10, rseg=4)
    epi.obj('enterocytes', m_epi, sharp=70)
    gob.obj('goblet_cells', m_gob)
    # cut villus: palisade of columnar-cell nuclei in the epithelium + lacteal + vessels + smooth muscle
    c = cut_c
    fn = villus_surface(c, H, Rv, seed=7)
    nu = MB()
    for v in [i / 60 for i in range(2, 60)]:
        for side in (0.0, 0.5):
            p = V(fn(side, v)); p.y = c.y + 0.5
            out = (p - V((c.x, c.y, p.z)))
            if out.length < 1:
                continue
            out.normalize()
            nu.sphere(p - out * 14, (2.5, 2.5, 6.0), rot=rot_to((0, 0, 1), out), seg=8, ring=6)
    nu.obj('epithelial_nuclei', m_nuc)
    lc = MB()
    lc.sweep([c + V((0, 6, -40)), c + V((0, 6, 100)), c + V((0, 6, 250)), c + V((0, 6, 360))], lambda t: 13 if t < 0.94 else 13 * math.sqrt(max(0.05, (1 - t) / 0.06)), seg=16)
    lc.obj('lacteal', m_lac)
    ar = MB(); vn = MB(); cn = MB()
    rin = Rv - 30
    art = [c + V((-rin * 0.9, 10, -60)), c + V((-rin * 0.85, 12, 150)), c + V((-rin * 0.6, 14, 400)), c + V((0, 16, 440))]
    ven = [c + V((rin * 0.9, 10, -60)), c + V((rin * 0.85, 12, 150)), c + V((rin * 0.6, 14, 400)), c + V((0, 16, 440))]
    ar.sweep(catmull(art, 6), 6.0, seg=10)
    vn.sweep(catmull(ven, 6), 7.5, seg=10)
    for k in range(9):  # fountain of capillaries from the tip down the sides, cross-linked
        a = math.pi * (0.05 + 0.9 * k / 8)
        pts = [c + V((rin * math.cos(a) * 0.95, rin * 0.75 * math.sin(a) + 6, z)) for z in range(420, -20, -40)]
        cn.sweep(catmull(pts, 3), 3.0, seg=6)
    for z in range(20, 420, 45):
        pts = [c + V((rin * math.cos(math.pi * t / 12), rin * 0.75 * math.sin(math.pi * t / 12) + 6, z + 12 * math.sin(t))) for t in range(13)]
        cn.sweep(catmull(pts, 3), 2.5, seg=6)
    ar.obj('arteriole', m_art); vn.obj('venule', m_ven); cn.obj('capillary_network', m_cap)
    sm = MB()
    for k in range(4):
        a = math.pi * (0.2 + 0.2 * k)
        sm.sweep([c + V((14 * math.cos(a), 14 * math.sin(a) + 10, z)) for z in (-30, 120, 300)], 2.2, seg=6)
    sm.obj('smooth_muscle', m_sm)
    # mucosa base with crypts of Lieberkuhn (cut at the front face)
    X0, X1, Y0, Y1 = -300, 300, -120, 180
    base = MB()
    slab(base, lambda x, y: -230, lambda x, y: -2, X0, X1, Y0 + 4, Y1, 30, 15)
    base.obj('mucosa', m_base[0])
    mm = MB()
    slab(mm, lambda x, y: -290, lambda x, y: -230, X0, X1, Y0, Y1, 20, 10)
    mm.obj('muscularis_mucosae', m_mm)
    cr = MB(); pan = MB()
    cxs = [(-250, Y0), (-170, Y0), (-45, Y0), (45, Y0), (170, Y0), (250, Y0)]
    cxs += [(-220, 40), (-75, 10), (75, 10), (220, 40), (-30, 150), (30, -100)]
    for k, (x, y) in enumerate(cxs):
        sub = MB()
        top, bot = V((x, y, 0)), V((x + rng.uniform(-15, 15), y, -205))
        sub.sweep([top, top.lerp(bot, 0.5) + V((rng.uniform(-8, 8), 0, 0)), bot], lambda t: 24 + 4 * t, seg=20, caps=False)
        sub.sphere(bot, 28, seg=20, ring=12)
        if y == Y0:
            sub.cut([((0, Y0, 0), (0, -1, 0))])
            sub.solidify(-14)
            sub.bm.normal_update()
            for f in sub.bm.faces:
                cc = f.calc_center_median()
                f.material_index = 1 if f.normal.y > 0.2 and (V((cc.x - x, 0, 0))).length < 10 else 0
            for z in range(-200, -150, 12):  # Paneth cells with red granules at the crypt base
                for s_ in (-1, 1):
                    pan.sphere(V((x + s_ * 17, Y0 + 3, z)), 3.2, seg=8, ring=6)
        else:
            sub.cut([((0, 0, -3), (0, 0, 1))])
        cr.add_bm(sub.bm)
    cr.obj('crypts', m_crypt, sharp=70)
    pan.obj('paneth_cells', m_pan)
    return [Lab('Villus (finger-like fold, ~0.5–1 mm tall)', 'enterocytes', near=(150, 0, 520)),
            Lab('Enterocytes with brush border', 'enterocytes', near=(-180, -40, 300)),
            Lab('Goblet cells (mucus)', 'goblet_cells', near=(-110, -120, 200)),
            Lab('Central lacteal (absorbs fats)', 'lacteal', near=(0, -90, 250)),
            Lab('Capillary network (absorbs sugars, amino acids)', 'capillary_network', near=(30, -90, 380)),
            Lab('Arteriole', 'arteriole', near=(-40, -60, 100)),
            Lab('Crypt of Lieberkühn (new cells made here)', 'crypts', near=(45, -160, -120)),
            Lab('Paneth cells (antimicrobial granules)', 'paneth_cells', near=(-170, -160, -190))]


# =====================================================================================================
# ENTEROCYTE  (µm)
# =====================================================================================================
def build_enterocyte():
    rng = random.Random(4)
    m_mem = [mat('enterocyte_membrane', '#ec9f97', 0.5, sheen=0.3), mat('enterocyte_cytoplasm', '#f7dccf', 0.7)]
    m_mv = mat('microvilli', '#f2b2a8', 0.45)
    m_gly = mat('glycocalyx', '#9fd8c8', 0.5)
    m_core = mat('actin_core_rootlets', '#d8676b', 0.5)
    m_tj = mat('tight_junction', '#f2c443', 0.35, emit='#f2c443', emit_k=0.2)
    m_aj = mat('adherens_junction', '#e08a3a', 0.45)
    m_ds = mat('desmosomes', '#6b4aa0', 0.45)
    m_nuc = mat('nucleus', '#7656b8', 0.45)
    m_nl = mat('nucleolus', '#3a2170', 0.5)
    m_mi = mat('mitochondria', '#e8853a', 0.45)
    m_go = mat('golgi', '#e2608c', 0.45)
    m_er = mat('er', '#4f7bd0', 0.5)
    m_lip = mat('chylomicron_vesicles', '#f7e9a8', 0.3)
    m_bm = mat('basement_membrane', '#c9b9a6', 0.6)
    W, Ht = 4.2, 24.0

    def prism(u, v):
        a = 2 * math.pi * u
        k = 1 + 0.07 * math.cos(6 * a)    # rounded hexagon
        z = Ht * v
        taper = 1.0 - 0.08 * (1 - v)
        return (W * k * math.cos(a) * taper, W * k * math.sin(a) * taper, z)
    sb = MB()
    sb.grid_surface(prism, 48, 48, closed_u=True)
    # caps
    for zc, rev in ((0.0, True), (Ht, False)):
        ring = [v for v in sb.bm.verts if abs(v.co.z - zc) < 1e-4]
        ring.sort(key=lambda v: math.atan2(v.co.y, v.co.x))
        cvert = sb.bm.verts.new((0, 0, zc))
        for i in range(len(ring)):
            a, b = ring[i], ring[(i + 1) % len(ring)]
            sb.bm.faces.new((b, a, cvert) if rev else (a, b, cvert))
    bmesh.ops.recalc_face_normals(sb.bm, faces=sb.bm.faces[:])
    sb.cut(QUARTER).solidify(0.12)
    sb.bm.normal_update()
    for f in sb.bm.faces:
        cc = f.calc_center_median()
        f.material_index = 1 if f.normal.dot((V((0, 0, min(max(cc.z, 1.0), Ht - 1.0))) - cc).normalized()) > 0.3 else 0
    sb.obj('membrane', m_mem, sharp=60)
    # brush border: microvilli ~1 µm tall, ~0.1 µm wide, hexagonally packed on the apex
    mv = MB(); core = MB()
    sp = 0.2
    for i in range(-30, 31):
        for j in range(-30, 31):
            x = (i + 0.5 * (j % 2)) * sp
            y = j * sp * 0.866
            a = math.atan2(y, x)
            if math.hypot(x, y) > W * (1 + 0.07 * math.cos(6 * a)) - 0.15:
                continue
            L = rng.uniform(0.95, 1.1)
            b = V((x, y, Ht))
            mv.cyl(b, b + V((0, 0, L)), 0.05, seg=6, caps=False)
            mv.ico(b + V((0, 0, L)), 0.05, 1)
            if in_quarter(b, (0, 0, 0), 0.6) or (abs(x) < 0.5 or abs(y) < 0.5):
                core.cyl(b + V((0, 0, -0.5)), b + V((0, 0, L * 0.95)), 0.018, seg=4, caps=False)
    mv.obj('microvilli', m_mv)
    gl = MB()  # glycocalyx: fuzzy sugar coat on the microvillus tips
    for i in range(-24, 25):
        for j in range(-24, 25):
            x, y = i * 0.17 + rng.uniform(-0.05, 0.05), j * 0.17 + rng.uniform(-0.05, 0.05)
            if math.hypot(x, y) > W - 0.2 or rng.random() < 0.5:
                continue
            b = V((x, y, Ht + 1.0 + rng.uniform(0.0, 0.1)))
            gl.cyl(b, b + V((rng.uniform(-0.05, 0.05), rng.uniform(-0.05, 0.05), 0.18)), 0.012, seg=3, caps=False)
    gl.obj('glycocalyx', m_gly)
    for z in (Ht - 0.6, Ht - 0.8):   # terminal web
        for k in range(14):
            a = rng.uniform(0, math.pi)
            d = V((math.cos(a), math.sin(a), 0))
            o = V((rng.uniform(-2, 2), rng.uniform(-2, 2), z))
            p0, p1 = o - d * 3, o + d * 3
            if not in_quarter(p0, (0, 0, 0), 0.2) and not in_quarter(p1, (0, 0, 0), 0.2):
                core.cyl(p0, p1, 0.02, seg=4, caps=False)
    core.obj('actin_core_rootlets', m_core)
    # junctional complex
    def belt(name, m, z0, z1, rr):
        b = MB()
        b.grid_surface(lambda u, v: (W * rr * (1 + 0.07 * math.cos(12 * math.pi * u)) * math.cos(2 * math.pi * u),
                                     W * rr * (1 + 0.07 * math.cos(12 * math.pi * u)) * math.sin(2 * math.pi * u), z0 + (z1 - z0) * v), 48, 2, closed_u=True)
        b.cut(QUARTER).solidify(0.15)
        b.obj(name, m)
    belt('tight_junction', m_tj, Ht - 0.55, Ht - 0.15, 1.035)
    belt('adherens_junction', m_aj, Ht - 1.3, Ht - 0.7, 1.03)
    ds = MB()
    for k in range(18):
        a = rng.uniform(0, 2 * math.pi); z = rng.uniform(2, Ht - 3)
        p = V((W * (1 + 0.07 * math.cos(6 * a)) * math.cos(a) * 1.02, W * (1 + 0.07 * math.cos(6 * a)) * math.sin(a) * 1.02, z))
        if in_quarter(p, (0, 0, 0), 0.3):
            continue
        n = V((math.cos(a), math.sin(a), 0))
        ds.cyl(p - n * 0.08, p + n * 0.12, 0.28, seg=10)
    ds.obj('desmosomes', m_ds)
    # interior: basal nucleus, supranuclear Golgi, mitochondria, ER, lipid (chylomicron) vesicles
    nb = MB(); nb.sphere((0.2, 0.6, 7.0), (2.3, 2.2, 3.6), seg=32, ring=20, rough=0.03, seed=1); nb.obj('nucleus', m_nuc)
    nl = MB(); nl.sphere((0.9, 0.0, 7.6), 0.7, seg=16, ring=10, rough=0.1, seed=2); nl.obj('nucleolus', m_nl)
    go = MB()
    for k in range(4):
        go.sphere((0.3, 0.8, 12.2 + k * 0.32), (1.8 - abs(k - 1.5) * 0.2, 1.1, 0.1), seg=20, ring=8,
                  deform=lambda p: V((p.x, p.y, p.z - 0.6 * (p.x * p.x))))
    go.obj('golgi', m_go)
    er = MB()
    for k in range(5):
        p = V((rng.uniform(-2.5, 1), rng.uniform(-1, 2.5), rng.uniform(13, 20)))
        pts = [p]
        for i in range(8):
            q = pts[-1] + V((rng.uniform(-0.6, 0.6), rng.uniform(-0.6, 0.6), rng.uniform(-0.4, 0.4)))
            if math.hypot(q.x, q.y) < W - 0.6 and not in_quarter(q, (0, 0, 0), 0.3):
                pts.append(q)
        if len(pts) > 2:
            er.sweep(catmull(pts, 3), 0.12, seg=6)
    er.obj('er', m_er)
    mi = MB()
    n = 0
    while n < 22:
        q = V((rng.uniform(-3.4, 3.4), rng.uniform(-3.4, 3.4), rng.choice((rng.uniform(1.5, 3.5), rng.uniform(14, 22)))))
        if math.hypot(q.x, q.y) > W - 1.0 or in_quarter(q, (0, 0, 0), 0.5):
            continue
        mi.sphere(q, (0.3, 0.3, 0.9), rot=(rng.uniform(-0.3, 0.3), rng.uniform(-0.3, 0.3), 0), seg=12, ring=8)
        n += 1
    mi.obj('mitochondria', m_mi)
    lp = MB()
    for q in scatter_in(14, (3, 3, 4), (0, 0, 14.5), keep=lambda q: math.hypot(q.x, q.y) < W - 0.8 and not in_quarter(q, (0, 0, 0), 0.4), rng=rng):
        lp.sphere(q, rng.uniform(0.2, 0.35), seg=10, ring=6)
    lp.obj('chylomicron_vesicles', m_lip)
    bmb = MB()
    bmb.cyl(V((0, 0, -0.35)), V((0, 0, -0.1)), W * 1.25, seg=48)
    bmb.obj('basement_membrane', m_bm)
    return [Lab('Brush border: microvilli ~1 µm tall', 'microvilli', near=(-3, -2, Ht + 3)),
            Lab('Tight junction (seals the gut lining)', 'tight_junction', near=(-5, -3, Ht - 0.4)),
            Lab('Desmosome', 'desmosomes', near=(-5, 1, 10)),
            Lab('Nucleus (basal)', 'nucleus', near=(3, -3, 7)),
            Lab('Mitochondria (power absorption pumps)', 'mitochondria', near=(3, -3, 18)),
            Lab('Golgi (packs fats into chylomicrons)', 'golgi', near=(3, -3, 13)),
            Lab('Basement membrane', 'basement_membrane', near=(5, -5, -0.2))]


# =====================================================================================================
# ARTERY WALL  (µm; small muscular artery, lumen radius 1 mm)
# =====================================================================================================
def sector(mb, r_in, r_out, th0, th1, z0, z1, nth=40, nz=8, fin=None, fout=None):
    """Closed annular-sector block. fin/fout(theta, z) -> radius offsets for wavy surfaces."""
    def P(r, th, z):
        return V((r * math.cos(th), r * math.sin(th), z))
    bm = mb.bm
    grid = {}
    for side, r in (('i', r_in), ('o', r_out)):
        for i in range(nth + 1):
            for j in range(nz + 1):
                th = th0 + (th1 - th0) * i / nth
                z = z0 + (z1 - z0) * j / nz
                rr = r + ((fin if side == 'i' else fout)(th, z) if (fin if side == 'i' else fout) else 0)
                grid[(side, i, j)] = bm.verts.new(P(rr, th, z))
    F = lambda *vs: bm.faces.new(vs)
    for i in range(nth):
        for j in range(nz):
            F(grid[('o', i, j)], grid[('o', i + 1, j)], grid[('o', i + 1, j + 1)], grid[('o', i, j + 1)]).material_index = mb.mi
            F(grid[('i', i, j)], grid[('i', i, j + 1)], grid[('i', i + 1, j + 1)], grid[('i', i + 1, j)]).material_index = mb.mi
    for i in range(nth):
        F(grid[('i', i, 0)], grid[('i', i + 1, 0)], grid[('o', i + 1, 0)], grid[('o', i, 0)]).material_index = mb.mi
        F(grid[('i', i, nz)], grid[('o', i, nz)], grid[('o', i + 1, nz)], grid[('i', i + 1, nz)]).material_index = mb.mi
    for j in range(nz):
        F(grid[('i', 0, j)], grid[('o', 0, j)], grid[('o', 0, j + 1)], grid[('i', 0, j + 1)]).material_index = mb.mi
        F(grid[('i', nth, j)], grid[('i', nth, j + 1)], grid[('o', nth, j + 1)], grid[('o', nth, j)]).material_index = mb.mi
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])


def build_artery_wall():
    rng = random.Random(2)
    m_endo = mat('endothelium', '#f3b3b0', 0.45)
    m_endo_n = mat('endothelial_nuclei', '#7b4fa8', 0.5)
    m_sub = mat('subendothelial_layer', '#f5d9cc', 0.6)
    m_iel = mat('internal_elastic_lamina', '#f2d260', 0.35)
    m_med = mat('tunica_media', '#c75c5f', 0.55)
    m_smc = mat('smooth_muscle_cells', '#d4676a', 0.5)
    m_smc_n = mat('smc_nuclei', '#5d3a8a', 0.5)
    m_eel = mat('external_elastic_lamina', '#e9c95a', 0.4)
    m_adv = mat('tunica_externa', '#efdcc0', 0.65)
    m_col = mat('collagen_fibres', '#f8f0dc', 0.5)
    m_va = mat('vasa_vasorum_artery', '#d22f36', 0.4)
    m_vv = mat('vasa_vasorum_vein', '#3a5fc8', 0.4)
    m_nv = mat('nervi_vasorum', '#f2d24a', 0.4)
    m_fb = mat('fibroblasts', '#a47cc4', 0.5)
    R0 = 1000.0
    th0, th1 = math.radians(-18), math.radians(18)
    Z0, Z1 = 0.0, 380.0
    r_endo, r_sub, r_iel, r_med, r_eel, r_adv = R0, R0 + 4, R0 + 12, R0 + 20, R0 + 260, R0 + 268
    r_out = R0 + 470
    wav_iel = lambda th, z: 2.5 * math.sin(th * R0 / 6.0)
    m = MB(); sector(m, r_endo, r_endo + 3.5, th0, th1, Z0, Z1, 60, 10); m.obj('endothelium', m_endo)
    m = MB(); sector(m, r_sub, r_iel - 0.5, th0, th1, Z0, Z1, 30, 6); m.obj('subendothelial_layer', m_sub)
    m = MB(); sector(m, r_iel, r_iel + 6, th0, th1, Z0, Z1, 220, 6, fin=wav_iel, fout=wav_iel); m.obj('internal_elastic_lamina', m_iel)
    m = MB(); sector(m, r_med, r_eel, th0, th1, Z0, Z1 - 26, 40, 8); m.obj('tunica_media', m_med)
    m = MB(); sector(m, r_eel, r_eel + 5, th0, th1, Z0, Z1, 180, 6, fin=wav_iel, fout=wav_iel); m.obj('external_elastic_lamina', m_eel)
    m = MB(); sector(m, r_adv, r_out, th0, th1, Z0, Z1 - 12, 40, 8, fout=lambda th, z: 8 * noise.noise(V((th * 30, z / 60, 0.3)))); m.obj('tunica_externa', m_adv)
    # endothelial nuclei bulging into the lumen (cells elongated along the flow)
    en = MB()
    for k in range(70):
        th = rng.uniform(th0 + 0.01, th1 - 0.01); z = rng.uniform(10, Z1 - 10)
        en.sphere(V(((r_endo + 0.5) * math.cos(th), (r_endo + 0.5) * math.sin(th), z)), (3.5, 6.0, 14.0),
                  rot=rot_to((1, 0, 0), (math.cos(th), math.sin(th), 0)) if False else Matrix(((math.cos(th), -math.sin(th), 0), (math.sin(th), math.cos(th), 0), (0, 0, 1))),
                  seg=12, ring=8)
    en.obj('endothelial_nuclei', m_endo_n)
    # media: circumferential spindle-shaped smooth muscle cells in layers (front slab shows them)
    sm = MB(); smn = MB()
    layers = 12
    for L in range(layers):
        r = r_med + 8 + L * (r_eel - r_med - 16) / (layers - 1)
        for zrow in range(4):
            z = Z1 - 4 - zrow * 7.5
            th = th0 + rng.uniform(0, 0.02)
            while th < th1:
                length = rng.uniform(90, 140) / r   # radians
                c_th = min(th + length / 2, th1)
                cc = V((r * math.cos(c_th), r * math.sin(c_th), z))
                tang = V((-math.sin(c_th), math.cos(c_th), 0))
                Mx = Matrix((tang, V((math.cos(c_th), math.sin(c_th), 0)), V((0, 0, 1)))).transposed()
                sm.sphere(cc, (length * r / 2, 6.5, 4.0), rot=Mx, seg=12, ring=8,
                          deform=lambda p: V((p.x, p.y * (1 - 0.6 * abs(p.x)), p.z * (1 - 0.6 * abs(p.x)))))
                if zrow == 0:
                    smn.sphere(cc + V((0, 0, 2.6)), (14, 2.0, 1.8), rot=Mx, seg=10, ring=6)
                th += length * rng.uniform(0.75, 0.95)
    sm.obj('smooth_muscle_cells', m_smc)
    smn.obj('smc_nuclei', m_smc_n)
    # adventitia: wavy collagen bundles + fibroblasts + vasa vasorum + nerves
    co = MB()
    for k in range(60):
        r = rng.uniform(r_adv + 15, r_out - 10)
        th = rng.uniform(th0, th1)
        z0 = rng.uniform(Z0, Z1 - 60)
        pts = []
        for i in range(14):
            z = z0 + i * 18
            if z > Z1 - 13:
                break
            pts.append(V(((r + 6 * math.sin(i * 1.3 + k)) * math.cos(th + 0.004 * math.sin(i + k)),
                          (r + 6 * math.sin(i * 1.3 + k)) * math.sin(th + 0.004 * math.sin(i + k)), z)))
        if len(pts) > 2:
            co.sweep(catmull(pts, 3), rng.uniform(3, 6), seg=6)
    for k in range(40):  # circumferential bundles seen on the front face
        r = rng.uniform(r_adv + 12, r_out - 8)
        pts = [V((r * math.cos(t), r * math.sin(t), Z1 - 12 + 4 * math.sin(t * 90 + k))) for t in [th0 + (th1 - th0) * i / 20 for i in range(21)]]
        co.sweep(pts, rng.uniform(2.5, 5), seg=6)
    co.obj('collagen_fibres', m_col)
    fb = MB()
    for k in range(25):
        r = rng.uniform(r_adv + 20, r_out - 20); th = rng.uniform(th0, th1)
        fb.sphere(V((r * math.cos(th), r * math.sin(th), Z1 - 10 + rng.uniform(-4, 4))), (10, 3, 2.5),
                  rot=(0, 0, th + math.pi / 2), seg=10, ring=6)
    fb.obj('fibroblasts', m_fb)
    va = MB(); vv = MB(); nv = MB()
    for k, th in enumerate((math.radians(-9), math.radians(6))):
        for mb_, rr, off in ((va, 9, 0.0), (vv, 12, 0.012)):
            t = th + off
            r = r_out - 40
            main = [V((r * math.cos(t), r * math.sin(t), z)) for z in (Z0 + 5, Z1 * 0.5, Z1 - 5)]
            mb_.sweep(main, rr, seg=10)
            for zb in (120, 250):  # branches dipping into the outer media
                p0 = V((r * math.cos(t), r * math.sin(t), zb))
                p1 = V(((r_eel - 30) * math.cos(t + 0.02), (r_eel - 30) * math.sin(t + 0.02), zb + 40))
                mb_.sweep(catmull([p0, p0.lerp(p1, 0.5) + V((0, 0, 20)), p1], 5), rr * 0.5, seg=8)
        nv.sweep([V(((r_out - 25) * math.cos(th + 0.03), (r_out - 25) * math.sin(th + 0.03), z)) for z in (Z0 + 5, Z1 * 0.5, Z1 - 5)], 4, seg=8)
    va.obj('vasa_vasorum_artery', m_va); vv.obj('vasa_vasorum_vein', m_vv); nv.obj('nervi_vasorum', m_nv)
    rotate_all(rx=90)
    return [Lab('Tunica intima: endothelium', 'endothelium', near=(R0 - 80, 0, 200)),
            Lab('Internal elastic lamina', 'internal_elastic_lamina', near=(R0 - 40, -150, Z1 + 30)),
            Lab('Tunica media: smooth muscle rings', 'smooth_muscle_cells', near=(R0 + 140, -150, Z1 + 40)),
            Lab('External elastic lamina', 'external_elastic_lamina', near=(r_eel, 160, Z1 + 30)),
            Lab('Tunica externa (adventitia): collagen', 'collagen_fibres', near=(r_out - 60, 100, Z1 + 30)),
            Lab('Vasa vasorum (vessels of the vessel)', 'vasa_vasorum_artery', near=(r_out + 60, -200, 200)),
            Lab('Nerve fibres (nervi vasorum)', 'nervi_vasorum', near=(r_out + 60, 140, 100))]


# =====================================================================================================
# CAPILLARY  (µm)
# =====================================================================================================
def build_capillary():
    rng = random.Random(6)
    m_end = [mat('endothelial_cells', '#eaa0a6', 0.45, sheen=0.3), mat('capillary_lumen_side', '#f3c7c7', 0.6)]
    m_jn = mat('cell_junctions', '#7a3a6a', 0.45)
    m_en = mat('endothelial_nucleus', '#7b4fa8', 0.5)
    m_bm = mat('basement_membrane', '#d9d0b8', 0.5, alpha=0.3)
    m_per = mat('pericyte', '#8cc0a0', 0.5)
    m_pn = mat('pericyte_nucleus', '#3f7a5a', 0.5)
    m_rbc = mat('rbc', '#c4222b', 0.4, sheen=0.3)
    m_cav = mat('caveolae', '#f6dfe6', 0.4)
    Rl, Lh = 3.2, 22.0
    path = [V((x, 0.6 * math.sin(x / 9.0), 0.4 * math.sin(x / 13.0))) for x in [-Lh + i * 0.5 for i in range(int(2 * Lh / 0.5) + 1)]]
    wb = MB()
    wb.sweep(path, Rl + 0.25, seg=48, caps=False)
    wb.cut([((0, 0, 0), (0, -1, 0)), ((0, 0, 0), (0, 0, 1)), ((-12, 0, 0), (1, 0, 0))])
    wb.solidify(0.35)
    wb.bm.normal_update()
    for f in wb.bm.faces:
        cc = f.calc_center_median()
        ax = V((cc.x, 0.6 * math.sin(cc.x / 9.0), 0.4 * math.sin(cc.x / 13.0)))
        f.material_index = 1 if f.normal.dot((ax - cc).normalized()) > 0.3 else 0
    wb.obj('endothelial_cells', m_end, sharp=70)
    # junction seams where the endothelial cells meet (helical overlaps)
    jn = MB()
    for k in range(2):
        pts = []
        for p in path[::2]:
            a = k * math.pi + p.x / 7.0
            q = p + V((0, math.cos(a), math.sin(a))) * (Rl + 0.62)
            pts.append(q)
        segs, cur = [], []
        for q in pts:
            rel = q - V((q.x, 0, 0))
            if q.x > -12 and rel.y < 0 and rel.z > 0:
                if len(cur) > 1:
                    segs.append(cur)
                cur = []
            else:
                cur.append(q)
        if len(cur) > 1:
            segs.append(cur)
        for s_ in segs:
            jn.sweep(s_, 0.12, seg=5)
    jn.obj('cell_junctions', m_jn)
    en = MB()
    en.sphere(V((-17, 0.3, Rl + 0.4)), (4.5, 2.2, 0.8), seg=20, ring=12, rough=0.04, seed=1)
    en.sphere(V((8, Rl + 0.4, -1.0)), (4.5, 0.8, 2.2), seg=20, ring=12, rough=0.04, seed=2)
    en.obj('endothelial_nucleus', m_en)
    bm_ = MB()
    bm_.sweep(path, Rl + 0.85, seg=48, caps=False)
    bm_.cut([((0, 0, 0), (0, -1, 0)), ((0, 0, 0), (0, 0, 1)), ((-14, 0, 0), (1, 0, 0))])
    bm_.obj('basement_membrane', m_bm)
    # pericyte: cell body on the back/bottom, primary processes along the vessel, secondary ones wrapping it
    pc = MB()
    body = V((-4, 2.0, -Rl - 1.4))
    pc.sphere(body, (3.5, 2.4, 1.3), seg=24, ring=14, rough=0.05, seed=3)
    for s_ in (-1, 1):
        prim = [body + V((s_ * t * 3, 0.2 * math.sin(t), 0.2 * t * 0)) for t in range(6)]
        prim = [p + (V((0, p.y, p.z)) - V((0, 0, 0))).normalized() * 0 for p in prim]
        pc.sweep(catmull(prim, 3), lambda t: 0.6 - 0.35 * t, seg=6)
        for t in (1.5, 3.0, 4.5):
            x = body.x + s_ * t * 3
            for dirn in (1, -1):
                pts = []
                for i in range(10):
                    a = -math.pi / 2 + dirn * i * 0.16 + 0.25
                    pts.append(V((x + i * 0.05 * s_, (Rl + 1.1) * math.cos(a) + 0.6 * math.sin(x / 9), (Rl + 1.1) * math.sin(a))))
                pts = [q for q in pts if not (q.y < 0 and q.z > 0 and q.x > -12)]
                if len(pts) > 2:
                    pc.sweep(pts, 0.28, seg=5)
    pc.obj('pericyte', m_per)
    pn = MB(); pn.sphere(body + V((0, 0, -1.0)), (2.2, 1.4, 0.6), seg=16, ring=10); pn.obj('pericyte_nucleus', m_pn)
    # red cells squeezing through single-file, bent into parachute shapes
    rb = MB()
    for x in (-15.5, -7.5, 0.5, 8.5, 16.5):
        c = V((x, 0.6 * math.sin(x / 9.0), 0.4 * math.sin(x / 13.0)))
        rbc_into(rb, c, (1, 0.05, 0), 0.82, seg=32, ring=20, cup=0.11, spin=x)
    rb.obj('red_blood_cells', m_rbc)
    cv = MB()
    for k in range(120):
        x = rng.uniform(-Lh + 1, Lh - 1); a = rng.uniform(0, 2 * math.pi)
        n = V((0, math.cos(a), math.sin(a)))
        if n.y < 0 and n.z > 0 and x > -12:
            continue
        side = rng.choice((Rl + 0.05, Rl + 0.55))
        cv.ico(V((x, 0.6 * math.sin(x / 9.0), 0.4 * math.sin(x / 13.0))) + n * side, 0.09, 1)
    cv.obj('caveolae', m_cav)
    return [Lab('Endothelial cell (wall is one cell thick)', 'endothelial_cells', near=(-18, -3, 4)),
            Lab('Endothelial nucleus', 'endothelial_nucleus', near=(-17, 0, 6)),
            Lab('Red cells in single file (bent "parachutes")', 'red_blood_cells', near=(4, -4, 3)),
            Lab('Pericyte wrapping the capillary', 'pericyte', near=(-4, 3, -7)),
            Lab('Basement membrane', 'basement_membrane', near=(16, 3, 5)),
            Lab('Cell junction', 'cell_junctions', near=(-20, 4, -2))]


# =====================================================================================================
# GLOMERULUS / RENAL CORPUSCLE  (µm)
# =====================================================================================================
def podocytes_on(pod, feet, path, r_cap, rng, n_cells=2, side=V((0, 0, 1))):
    """Podocyte bodies with primary processes along a capillary and interdigitating foot processes."""
    P = resample(path, 0.6)
    if len(P) < 6:
        return
    for cidx in range(n_cells):
        i0 = int(len(P) * (0.25 + 0.5 * cidx / max(1, n_cells - 1))) if n_cells > 1 else len(P) // 2
        p = P[i0]
        t = (P[min(i0 + 1, len(P) - 1)] - P[i0 - 1]).normalized()
        up = (side - t * side.dot(t)).normalized()
        pod.sphere(p + up * (r_cap + 3.2), (4.2, 3.4, 2.6), rot=rot_to((0, 0, 1), up), seg=16, ring=10, rough=0.08, seed=cidx)
        for s_ in (-1, 1):
            prim = []
            for k in range(0, 10):
                j = i0 + s_ * k
                if 0 <= j < len(P):
                    tj = (P[min(j + 1, len(P) - 1)] - P[max(j - 1, 0)]).normalized()
                    uj = (side - tj * side.dot(tj)).normalized()
                    prim.append(P[j] + uj * (r_cap + 0.9))
            if len(prim) > 2:
                pod.sweep(prim, lambda tt: 1.0 - 0.5 * tt, seg=6)
                # foot processes: short arcs wrapping the capillary, alternating cells -> interdigitation
                for j in range(len(prim) - 1):
                    k_ = i0 + s_ * j
                    if not (1 <= k_ < len(P) - 1):
                        continue
                    tj = (P[k_ + 1] - P[k_ - 1]).normalized()
                    uj = (side - tj * side.dot(tj)).normalized()
                    vj = tj.cross(uj)
                    for f in range(2):
                        off = (f / 2.0 + (0.25 if cidx % 2 else 0)) * 0.6
                        base = P[k_] + tj * off
                        for dirn in (1, -1):
                            arc = []
                            for a in range(6):
                                ang = dirn * (0.15 + a * 0.22)
                                arc.append(base + (uj * math.cos(ang) + vj * math.sin(ang)) * (r_cap + 0.45))
                            feet.sweep(arc, 0.17, seg=4)


def build_glomerulus():
    rng = random.Random(14)
    m_cap = mat('glomerular_capillaries', '#d23a45', 0.4)
    m_aff = mat('afferent_arteriole', '#d8282e', 0.4)
    m_eff = mat('efferent_arteriole', '#b32a4a', 0.4)
    m_bow = [mat('bowman_capsule', '#e8c4a8', 0.5), mat('bowman_capsule_inner', '#f4dcc8', 0.6)]
    m_pod = mat('podocytes', '#8fc4e8', 0.45)
    m_feet = mat('podocyte_foot_processes', '#b3dcf5', 0.45)
    m_mes = mat('mesangial_cells', '#c9a0d8', 0.5)
    m_pct = [mat('proximal_tubule', '#e6a75e', 0.5), mat('proximal_tubule_inner', '#f3cf9c', 0.6)]
    m_jg = mat('juxtaglomerular_cells', '#f0d24a', 0.4)
    m_md = mat('macula_densa', '#9a6ad0', 0.45)
    G = V((0, 0, 0))
    RB = 100.0
    pole = V((0, 0, RB * 0.92))
    # afferent + efferent arterioles at the vascular pole
    aff_path = catmull([V((-150, 10, 190)), V((-70, 5, 140)), V((-12, 0, 104)), V((-6, 0, 70))], 6)
    eff_path = catmull([V((8, 0, 70)), V((14, 0, 104)), V((60, 10, 135)), V((140, 25, 170))], 6)
    a = MB(); a.sweep(aff_path, lambda t: 10 - 2 * t, seg=20); a.obj('afferent_arteriole', m_aff)
    e = MB(); e.sweep(eff_path, lambda t: 7 + 0.5 * t, seg=20); e.obj('efferent_arteriole', m_eff)
    # capillary tuft: 5 lobules of looping capillaries
    cap = MB()
    pod = MB(); feet = MB()
    loops = []
    for L in range(5):
        a_ = 2 * math.pi * L / 5 + 0.3
        lc = V((50 * math.cos(a_), 50 * math.sin(a_), -12 + 25 * math.sin(L * 1.7)))
        for k in range(4):
            p = V((-6 + k * 3, 0, 68))
            pts = [p]
            d = (lc - p).normalized()
            for i in range(30):
                tgt = lc if i < 21 else V((6, 0, 70))
                d = (d * 0.6 + (tgt - pts[-1]).normalized() * 0.4 + rand_unit(rng) * 0.55).normalized()
                q = pts[-1] + d * 7.5
                if (q - G).length > RB * 0.86:
                    d = (G - q).normalized(); q = pts[-1] + d * 7.5
                pts.append(q)
            cc = catmull(pts, 3)
            cap.sweep(cc, 4.2, seg=10)
            loops.append(cc)
    cap.obj('glomerular_capillaries', m_cap)
    # podocytes on the loops facing the viewer
    view = V((0.55, -0.85, 0.42)).normalized()
    for cc in loops:
        mid = cc[len(cc) // 2]
        if mid.dot(view) > 10 or rng.random() < 0.25:
            podocytes_on(pod, feet, cc, 4.2, rng, n_cells=2, side=(mid - G).normalized())
    pod.obj('podocytes', m_pod)
    feet.obj('podocyte_foot_processes', m_feet)
    ms = MB()
    for k in range(14):
        ms.sphere(V((rng.uniform(-25, 25), rng.uniform(-25, 25), rng.uniform(10, 55))), (5, 4, 3.5), rot=(rng.random() * 3, rng.random() * 3, 0),
                  seg=12, ring=8, rough=0.1, seed=k)
    ms.obj('mesangial_cells', m_mes)
    # Bowman's capsule (parietal layer), front half cut away, opening at the vascular pole and urinary pole
    bw = MB()
    bw.sphere(G, (RB, RB, RB * 0.95), seg=72, ring=48, rough=0.02, seed=4)
    bw.cut([((0, 0, RB * 0.8), (0, 0, 1))])
    bw.cut([((0, 0, 0), (0, -1, 0))])
    bw.solidify(5)
    bw.bm.normal_update()
    for f in bw.bm.faces:
        f.material_index = 1 if f.normal.dot((G - f.calc_center_median()).normalized()) > 0.3 else 0
    bw.obj('bowman_capsule', m_bow, sharp=70)
    pt = MB()
    pt.sweep(catmull([V((20, 10, -RB * 0.85)), V((40, 15, -140)), V((110, 30, -170)), V((170, 10, -140)), V((200, 30, -60))], 6), 26, seg=24, caps=False)
    pt.cut([((0, 0, 0), (0, -1, 0))]).solidify(11)
    pt.bm.normal_update()
    pt.obj('proximal_tubule', m_pct[0], sharp=70)
    jg = MB()
    for t in (0.55, 0.62, 0.7, 0.78):
        i = int(len(aff_path) * t)
        p = aff_path[i]
        for k in range(5):
            ang = 2 * math.pi * k / 5
            tt = (aff_path[i + 1] - aff_path[i - 1]).normalized()
            x_, y_, _ = frame(tt)
            jg.sphere(p + (x_ * math.cos(ang) + y_ * math.sin(ang)) * 10.5, 3.2, seg=10, ring=6)
    jg.obj('juxtaglomerular_cells', m_jg)
    md = MB()
    dct = catmull([V((-60, 60, 210)), V((-5, 40, 135)), V((50, 60, 175))], 6)
    md.sweep(dct, 16, seg=20)
    md.obj('macula_densa', m_md)
    return [Lab("Glomerulus: tuft of capillaries (filters blood)", 'glomerular_capillaries', near=(-40, -80, -30)),
            Lab('Podocyte (cell body)', 'podocytes', near=(50, -90, 20)),
            Lab('Interdigitating foot processes (filtration slits)', 'podocyte_foot_processes', near=(20, -90, -40)),
            Lab("Bowman's capsule", 'bowman_capsule', near=(-110, 40, -20)),
            Lab('Afferent arteriole (blood in)', 'afferent_arteriole', near=(-120, -20, 190)),
            Lab('Efferent arteriole (blood out)', 'efferent_arteriole', near=(110, -10, 180)),
            Lab('Proximal tubule (filtrate leaves)', 'proximal_tubule', near=(150, -20, -180)),
            Lab('Macula densa (senses salt)', 'macula_densa', near=(-20, 20, 165))]


def build_podocyte():
    """Single podocyte draped over three glomerular capillaries (µm)."""
    rng = random.Random(9)
    m_cap = mat('glomerular_capillaries', '#d23a45', 0.4)
    m_pod = mat('podocyte_cell_body', '#8fc4e8', 0.45)
    m_feet = mat('podocyte_foot_processes', '#b3dcf5', 0.45)
    m_feet2 = mat('neighbour_foot_processes', '#7fb3a8', 0.45)
    m_gbm = mat('glomerular_basement_membrane', '#f0e2b0', 0.5)
    m_nuc = mat('podocyte_nucleus', '#4d3a8a', 0.5)
    caps = [catmull([V((-28, y, -6 + 3 * math.sin(y))), V((0, y + 2, -7)), V((28, y - 1, -6))], 8) for y in (-11, 0, 11)]
    cb = MB(); gb = MB()
    for c in caps:
        cb.sweep(c, 4.0, seg=24)
        gb.sweep(c, 4.35, seg=24, caps=False)
    cb.obj('glomerular_capillaries', m_cap)
    gb.cut([((0, 0, -7), (0, 0, -1))])
    gb.obj('glomerular_basement_membrane', m_gbm)
    pod = MB(); feet = MB(); feet2 = MB()
    body = V((0, 0, 6))
    pod.sphere(body, (6.5, 5.5, 4.0), seg=32, ring=20, rough=0.1, seed=2)
    feet_mb = [feet, feet2]
    for ci, c in enumerate(caps):
        P = resample(c, 0.55)
        for i in range(2, len(P) - 2):
            t = (P[i + 1] - P[i - 1]).normalized()
            up = V((0, 0, 1)); up = (up - t * up.dot(t)).normalized(); vv = t.cross(up)
            for k, mbx in enumerate(feet_mb):
                off = 0.275 * k
                base = P[i] + t * off
                for dirn in (1, -1):
                    arc = [base + (up * math.cos(dirn * (0.1 + a * 0.24)) + vv * math.sin(dirn * (0.1 + a * 0.24))) * 4.75 for a in range(8)]
                    mbx.sweep(arc, 0.14, seg=4)
        prim = [p + V((0, 0, 5.0)) for p in P[2:-2:3]]
        pod.sweep(prim, 0.9, seg=8)
        pod.sweep(catmull([body + V((0, 0, -2)), (body + prim[len(prim) // 2]) / 2 + V((0, 0, 1)), prim[len(prim) // 2]], 4), 1.4, seg=8)
    pod.obj('podocyte_cell_body', m_pod)
    feet.obj('podocyte_foot_processes', m_feet)
    feet2.obj('neighbour_foot_processes', m_feet2)
    nb = MB(); nb.sphere(body + V((0, 0, 0.6)), (3.5, 3.0, 2.2), seg=20, ring=12); nb.obj('podocyte_nucleus', m_nuc)
    return [Lab('Podocyte cell body', 'podocyte_cell_body', dir=(0, -0.3, 1)),
            Lab('Primary processes', 'podocyte_cell_body', near=(18, -12, 8)),
            Lab('Foot processes interlock (filtration slits ~25–40 nm)', 'podocyte_foot_processes', near=(-20, -16, 0)),
            Lab("Neighbouring podocyte's feet", 'neighbour_foot_processes', near=(20, 14, 0)),
            Lab('Glomerular capillary', 'glomerular_capillaries', near=(-30, -11, -8)),
            Lab('Glomerular basement membrane', 'glomerular_basement_membrane', near=(26, 0, -2))]


# =====================================================================================================
# COMPACT + SPONGY BONE  (µm)
# =====================================================================================================
def annulus(mb, c, r0, r1, z0, z1, seg=48):
    bm = mb.bm
    rows = []
    for r, z in ((r0, z0), (r1, z0), (r1, z1), (r0, z1)):
        rows.append([bm.verts.new((c.x + r * math.cos(2 * math.pi * k / seg), c.y + r * math.sin(2 * math.pi * k / seg), z)) for k in range(seg)])
    for a in range(4):
        A, B = rows[a], rows[(a + 1) % 4]
        for k in range(seg):
            f = bm.faces.new((A[k], A[(k + 1) % seg], B[(k + 1) % seg], B[k]))
            f.material_index = mb.mi
    return rows


def build_bone():
    rng = random.Random(10)
    m_lam = [mat('lamellae_light', '#efe3c8', 0.55), mat('lamellae_dark', '#e2d1ae', 0.55)]
    m_mat = mat('interstitial_lamellae', '#e8dcc0', 0.6)
    m_circ = [mat('circumferential_lamellae', '#ebdfc4', 0.6), mat('circumferential_lamellae_dark', '#dccaa6', 0.6)]
    m_per = mat('periosteum', '#d9a08a', 0.55)
    m_lac = mat('osteocytes_in_lacunae', '#6b4a3a', 0.5)
    m_can = mat('canaliculi', '#8a6a55', 0.6)
    m_art = mat('haversian_arteries', '#d22f36', 0.4)
    m_vein = mat('haversian_veins', '#3a5fc8', 0.4)
    m_nerve = mat('nerves', '#f2d24a', 0.4)
    m_spg = mat('spongy_bone_trabeculae', '#eadcbc', 0.6)
    m_mar = mat('red_marrow', '#b8404a', 0.6)
    Wx, Dy, Hz = 1000.0, 900.0, 600.0
    CY1 = 480.0  # compact bone depth (y from 0 at periosteum)
    # osteons (vertical), telescoping lamellae above the top face
    osteons = []
    for i in range(6):
        for j in range(3):
            x = 110 + i * 175 + (87 if j % 2 else 0) + rng.uniform(-10, 10)
            y = 150 + j * 150 + rng.uniform(-10, 10)
            if x < 90 or x > Wx - 90 or y > CY1 - 60:
                continue
            osteons.append(V((x, y, 0)))
    lam = MB()
    lac = MB(); can = MB(); art = MB(); vein = MB(); nerve = MB()
    for oi, c in enumerate(osteons):
        R = rng.uniform(85, 100)
        rings = 7
        rc = 24.0
        step = (R - rc) / rings
        for k in range(rings):
            r0, r1 = rc + k * step, rc + (k + 1) * step
            top = Hz + 30 + (rings - k) * 7 + (oi % 3) * 14
            lam.mi = k % 2
            annulus(lam, c, r0, r1, 0, top, seg=48)
            # osteocytes in lacunae on the top face, at the lamella boundary, with radiating canaliculi
            if k < rings - 1:
                n = int(2 * math.pi * r1 / 45)
                for q in range(n):
                    a = 2 * math.pi * (q + rng.random() * 0.5) / n
                    p = V((c.x + r1 * math.cos(a), c.y + r1 * math.sin(a), top + 0.5 - 8 * 0))
                    pt = V((c.x + r1 * math.cos(a), c.y + r1 * math.sin(a), Hz + 30 + (rings - k - 1) * 7 + (oi % 3) * 14 + 0.6))
                    lac.sphere(pt, (9, 4, 2.5), rot=(0, 0, a + math.pi / 2), seg=10, ring=6)
                    radial = V((math.cos(a), math.sin(a), 0))
                    for s_ in (-1, 1):
                        for w in (-0.35, 0.35):
                            d = (radial * s_ + V((-math.sin(a), math.cos(a), 0)) * w).normalized()
                            can.cyl(pt + d * 3, pt + d * 13, 0.8, seg=4, caps=False)
        # Haversian canal contents: artery, vein, nerve rising out of the canal
        topz = Hz + 30 + rings * 7 + (oi % 3) * 14 + 60
        art.sweep([c + V((-9, 4, -5)), c + V((-9, 4, Hz)), c + V((-12, 6, topz))], 6.5, seg=10)
        vein.sweep([c + V((8, -2, -5)), c + V((8, -2, Hz)), c + V((11, -6, topz))], 8.5, seg=10)
        nerve.sweep([c + V((0, -11, -5)), c + V((0, -11, Hz)), c + V((1, -14, topz - 10))], 3.0, seg=8)
    lam.obj('osteons', m_lam)
    lac.obj('osteocytes_in_lacunae', m_lac)
    can.obj('canaliculi', m_can)
    # Volkmann's canals: horizontal vessels from the periosteum into the Haversian system
    for k, oc in enumerate(osteons[:3]):
        z = 180 + k * 120
        art.sweep(catmull([V((oc.x - 9, -60, z)), V((oc.x - 9, oc.y * 0.5, z + 10)), V((oc.x - 9, oc.y + 4, z + 30))], 5), 5.5, seg=8)
        vein.sweep(catmull([V((oc.x + 8, -60, z - 15)), V((oc.x + 8, oc.y * 0.5, z - 5)), V((oc.x + 8, oc.y - 2, z + 15))], 5), 7.0, seg=8)
    art.obj('blood_vessels_artery', m_art)
    vein.obj('blood_vessels_vein', m_vein)
    nerve.obj('nerves', m_nerve)
    # interstitial matrix of the compact bone (block) and outer circumferential lamellae
    mt = MB()
    slab(mt, lambda x, y: 0, lambda x, y: Hz, 0, Wx, 60, CY1, 20, 10)
    mt.obj('interstitial_lamellae', m_mat)
    ci = MB()
    for k in range(5):
        ci.mi = k % 2
        slab(ci, lambda x, y: 0, lambda x, y, k=k: Hz + 8 - k * 3, 0, Wx, k * 12, k * 12 + 12, 20, 1)
    ci.obj('circumferential_lamellae', m_circ)
    # periosteum peeled back at the top-left corner
    pe = MB()
    def peri(u, v):
        x = Wx * u
        z = Hz * 0.75 * v
        curl = max(0.0, (u - 0.55) / 0.45) * max(0.0, (v - 0.6) / 0.4)
        return (x, -14 - 220 * curl ** 1.5, z + 60 * curl)
    pe.grid_surface(peri, 30, 16)
    pe.solidify(14)
    pe.obj('periosteum', m_per, sharp=70)
    # spongy (cancellous) bone: trabecular lattice behind the compact layer
    pts, radii, edges = [], [], []
    grid = {}
    sp_ = 110
    for i in range(10):
        for j in range(4):
            for k in range(6):
                p = V((40 + i * sp_ + rng.uniform(-30, 30), CY1 + 40 + j * sp_ + rng.uniform(-30, 30), 40 + k * sp_ + rng.uniform(-25, 25)))
                if p.y > Dy - 20 or p.z > Hz - 10 or p.x > Wx - 20:
                    continue
                grid[(i, j, k)] = len(pts)
                pts.append(p); radii.append(rng.uniform(14, 26))
    for (i, j, k), a in grid.items():
        for di, dj, dk in ((1, 0, 0), (0, 1, 0), (0, 0, 1), (1, 1, 0), (0, 1, 1)):
            b = grid.get((i + di, j + dj, k + dk))
            if b is not None and rng.random() < (0.55 if (di + dj + dk) == 1 else 0.2):
                edges.append((a, b))
    for (i, j, k), a in grid.items():  # anchor trabeculae to the inner compact surface
        if j == 0 and rng.random() < 0.7:
            pts.append(pts[a] + V((0, -60, 0))); radii.append(20); edges.append((a, len(pts) - 1))
    used = set(x for e in edges for x in e)
    remap = {old: n for n, old in enumerate(sorted(used))}
    tb = skin_tree('spongy_bone', m_spg, [pts[i] for i in sorted(used)], [radii[i] for i in sorted(used)],
                   [(remap[a], remap[b]) for a, b in edges], subdiv=1)
    decimate(tb, 0.5)
    mr = MB()
    for q in scatter_in(26, (Wx / 2 - 60, (Dy - CY1) / 2 - 60, Hz / 2 - 60), V((Wx / 2, (Dy + CY1) / 2 + 20, Hz / 2)), rng=rng):
        mr.sphere(q, rng.uniform(25, 40), seg=12, ring=8, rough=0.3, freq=2, seed=rng.randint(0, 50))
    mr.obj('red_marrow', m_mar)
    rotate_all(rz=-60)   # three-quarter view: periosteum on the left, the cut face shows compact then spongy bone
    o = osteons[0]
    return [Lab('Osteon (Haversian system)', 'osteons', near=(osteons[4].x + 60, osteons[4].y - 120, Hz + 160)),
            Lab('Concentric lamellae', 'osteons', near=(osteons[1].x - 70, osteons[1].y - 90, Hz + 130)),
            Lab('Haversian canal: artery, vein, nerve', 'blood_vessels_artery', near=(osteons[2].x, osteons[2].y - 40, Hz + 260)),
            Lab('Osteocytes in lacunae + canaliculi', 'osteocytes_in_lacunae', near=(o.x + 50, o.y - 60, Hz + 160)),
            Lab("Volkmann's canal", 'blood_vessels_vein', near=(osteons[1].x + 10, -100, 300)),
            Lab('Periosteum (peeled back)', 'periosteum', near=(Wx * 0.85, -260, Hz * 0.8)),
            Lab('Spongy bone trabeculae', 'spongy_bone', near=(Wx * 0.8, Dy - 100, Hz + 80)),
            Lab('Circumferential lamellae', 'circumferential_lamellae', near=(120, -40, Hz + 40))]


# =====================================================================================================
# SKIN  (mm)
# =====================================================================================================
def build_skin():
    rng = random.Random(23)
    X0, X1, Y0, Y1 = -1.2, 1.2, 0.0, 1.4
    DEJ = lambda x, y: -0.02 + 0.03 * math.sin(x * 22) * math.sin(y * 18 + 0.5)
    SURF = lambda x, y: 0.16 + 0.006 * noise.noise(V((x * 12, y * 12, 0.3))) - 0.01 * max(0, math.cos(x * 9 + y * 3)) ** 12
    m_cor = mat('stratum_corneum', '#f0d8c4', 0.75)
    m_gra = mat('stratum_granulosum', '#d9a58f', 0.6)
    m_spi = mat('stratum_spinosum', '#e8b49e', 0.6)
    m_bas = mat('stratum_basale', '#9c5a48', 0.55)
    m_pap = mat('papillary_dermis', '#f2c4b8', 0.65)
    m_ret = mat('reticular_dermis', '#ecb5a6', 0.65)
    m_hyp = mat('hypodermis', '#f3dc98', 0.6)
    m_fat = [mat('adipocytes', '#f8e6a0', 0.35, coat=0.2), mat('adipocytes_cut', '#fbeec0', 0.5)]
    m_hair = mat('hair_shaft', '#4a3326', 0.4)
    m_fol = [mat('hair_follicle', '#d9a58f', 0.55), mat('hair_follicle_cut', '#efc6b0', 0.6)]
    m_pap2 = mat('dermal_papilla', '#c44a5a', 0.5)
    m_seb = [mat('sebaceous_gland', '#f0d070', 0.5), mat('sebaceous_gland_cut', '#f7e3a0', 0.5)]
    m_sw = [mat('sweat_gland', '#86b8de', 0.5), mat('sweat_gland_cut', '#bcdcf2', 0.5)]
    m_apm = mat('arrector_pili_muscle', '#c0504d', 0.5)
    m_art = mat('arteries', '#d22f36', 0.4)
    m_vein = mat('veins', '#3a5fc8', 0.4)
    m_cap = mat('capillary_loops', '#e0505a', 0.4)
    m_nerve = mat('nerves', '#f2d24a', 0.4)
    m_mei = mat('meissner_corpuscle', '#f5e07a', 0.45)
    m_pac = [mat('pacinian_corpuscle', '#f4e6b0', 0.45), mat('pacinian_lamellae', '#e2c96a', 0.5)]
    m_col = mat('collagen_bundles', '#f6d8cc', 0.6)
    # epidermis strata as stacked height-field slabs
    nx, ny = 80, 46
    lay = [('stratum_basale', m_bas, DEJ, lambda x, y: DEJ(x, y) + 0.014),
           ('stratum_spinosum', m_spi, lambda x, y: DEJ(x, y) + 0.014, lambda x, y: 0.105 + 0.25 * (DEJ(x, y) + 0.02)),
           ('stratum_granulosum', m_gra, lambda x, y: 0.105 + 0.25 * (DEJ(x, y) + 0.02), lambda x, y: 0.125 + 0.1 * (DEJ(x, y) + 0.02)),
           ('stratum_corneum', m_cor, lambda x, y: 0.125 + 0.1 * (DEJ(x, y) + 0.02), SURF)]
    for name, m, lo, hi in lay:
        s = MB(); slab(s, lo, hi, X0, X1, Y0, Y1, nx, ny); s.obj(name, m, sharp=50)
    for name, m, lo, hi, n_ in (('papillary_dermis', m_pap, lambda x, y: -0.28, DEJ, (nx, ny)),
                                ('reticular_dermis', m_ret, lambda x, y: -1.8, lambda x, y: -0.28, (12, 8)),
                                ('hypodermis', m_hyp, lambda x, y: -2.9, lambda x, y: -1.8, (12, 8))):
        s = MB(); slab(s, lo, hi, X0, X1, Y0 + 0.006, Y1, *n_); s.obj(name, m, sharp=50)
    # fat cells in lobules (cut at the front face)
    ft = MB()
    placed = []
    for _ in range(4000):
        if len(placed) > 170:
            break
        p = V((rng.uniform(X0 + 0.06, X1 - 0.06), rng.uniform(-0.03, 0.07), rng.uniform(-2.85, -1.86)))
        r = rng.uniform(0.045, 0.07)
        if any((p - q).length < r + rq + 0.008 for q, rq in placed):
            continue
        if abs(math.sin(p.x * 4.0 + p.z * 2.5)) < 0.12:  # connective-tissue septa between lobules
            continue
        placed.append((p, r))
        ft.sphere(p, r, seg=14, ring=10)
    ft.mi = 0
    half(ft, cap_mi=1)
    ft.obj('adipocytes', m_fat, sharp=70)
    # hair follicle (longitudinal section) + shaft above the surface
    bulb, exitp = V((-0.55, 0.0, -1.55)), V((-0.22, 0.0, 0.16))
    ax = (exitp - bulb).normalized()
    fo = MB()
    fpts = [bulb.lerp(exitp, t / 30) for t in range(31)]
    fo.sweep(fpts, lambda t: 0.075 if t > 0.08 else 0.075 + (0.08 - t) * 1.0, seg=28)
    fo.sphere(bulb, (0.12, 0.12, 0.12), seg=28, ring=18)
    half(fo, cap_mi=1)
    fo.obj('hair_follicle', m_fol, sharp=70)
    dp = MB(); dp.sphere(bulb - ax * 0.02, (0.045, 0.045, 0.06), rot=rot_to((0, 0, 1), ax), seg=16, ring=10); half(dp, y=-0.003); dp.obj('dermal_papilla', m_pap2, sharp=70)
    hs = MB()
    shaft = [bulb + ax * 0.06] + [bulb.lerp(exitp, t / 10) for t in range(1, 11)] + [exitp + ax * 0.2 + V((0.05, 0, 0.0)), exitp + ax * 0.45 + V((0.18, 0, -0.02)), exitp + ax * 0.65 + V((0.36, 0.02, -0.08))]
    hs.sweep(catmull(shaft, 4), 0.032, seg=12)
    hs.cut([((0, -0.004, -10), (0, -1, 0)), ((0, 0, SURF(-0.22, 0) - 0.01), (0, 0, -1))], solid_cap=False)
    for k in range(6):  # more hairs emerging elsewhere
        x, y = rng.uniform(X0 + 0.2, X1 - 0.2), rng.uniform(0.3, Y1 - 0.2)
        b = V((x, y, SURF(x, y) - 0.05))
        d = V((rng.uniform(0.2, 0.5), rng.uniform(-0.2, 0.2), 1)).normalized()
        hs.sweep(catmull([b, b + d * 0.25, b + d * 0.5 + V((0.1, 0, -0.05)), b + d * 0.7 + V((0.25, 0, -0.15))], 5), lambda t: 0.028 * (1 - 0.6 * t), seg=8)
    hs.obj('hair_shaft', m_hair)
    # arrector pili: from the follicle bulge up to the papillary dermis
    ap = MB()
    a0 = bulb.lerp(exitp, 0.45) + V((0.06, 0, 0))
    ap.sweep(catmull([a0, a0 + V((0.15, 0.01, 0.2)), V((0.05, 0.02, -0.12))], 6), 0.028, seg=10)
    half(ap)
    ap.obj('arrector_pili_muscle', m_apm, sharp=70)
    # sebaceous gland: lobules beside the follicle with a duct into it
    sg = MB()
    sc_ = bulb.lerp(exitp, 0.72) + V((-0.12, 0, 0))
    for k in range(6):
        sg.sphere(sc_ + V((rng.uniform(-0.07, 0.05), rng.uniform(-0.03, 0.04), rng.uniform(-0.1, 0.08))), rng.uniform(0.05, 0.075), seg=16, ring=10, rough=0.08, seed=k)
    sg.sweep([sc_ + V((0.03, 0, 0.05)), bulb.lerp(exitp, 0.8) + V((-0.04, 0, 0))], 0.02, seg=8)
    half(sg, cap_mi=1)
    sg.obj('sebaceous_gland', m_seb, sharp=70)
    # eccrine sweat gland: coiled secretory tube in the deep dermis + duct spiralling to a surface pore
    sw = MB()
    cc = V((0.55, 0.03, -1.65))
    coil = []
    for i in range(140):
        t = i / 139
        a = t * 2 * math.pi * 5.5
        coil.append(cc + V((0.11 * math.cos(a) + 0.03 * math.sin(a * 3.1), 0.09 * math.sin(a) + 0.03 * math.cos(a * 2.3), -0.08 + 0.16 * t + 0.02 * math.sin(a * 1.7))))
    duct = [coil[-1]]
    pore = V((0.7, 0.0, SURF(0.7, 0.0)))
    for i in range(1, 40):
        t = i / 39
        p = coil[-1].lerp(pore, t)
        spiral = 0.025 if p.z > -0.02 else 0.008
        duct.append(p + V((spiral * math.cos(t * 40), spiral * math.sin(t * 40), 0)))
    sw.sweep(catmull(coil + duct[1:], 2), 0.022, seg=10)
    half(sw, cap_mi=1)
    sw.obj('sweat_gland', m_sw, sharp=70)
    # vessels: deep (cutaneous) and superficial (subpapillary) plexus + capillary loops into the papillae
    ar = MB(); vn = MB(); cp = MB()
    for z, r in ((-1.78, 0.035), (-0.3, 0.018)):
        ar.sweep(catmull([V((X0, 0.02, z)), V((-0.3, 0.06, z + 0.03)), V((0.4, 0.02, z - 0.02)), V((X1, 0.05, z))], 6), r, seg=12)
        vn.sweep(catmull([V((X0, 0.09, z - 0.05)), V((-0.3, 0.12, z - 0.03)), V((0.4, 0.1, z - 0.07)), V((X1, 0.12, z - 0.05))], 6), r * 1.3, seg=12)
    for x in (-0.95, 0.15, 0.95):
        ar.sweep([V((x, 0.02, -1.78)), V((x + 0.05, 0.03, -1.0)), V((x, 0.05, -0.3))], 0.015, seg=8)
        vn.sweep([V((x + 0.06, 0.1, -1.83)), V((x + 0.1, 0.1, -1.0)), V((x + 0.06, 0.12, -0.32))], 0.019, seg=8)
    for x in [X0 + 0.07 + k * 0.143 for k in range(17)]:  # hairpin capillary loops up into the dermal papillae
        y = 0.012
        top = DEJ(x, y) - 0.012
        if top < -0.03:
            continue
        cp.sweep(catmull([V((x - 0.015, y, -0.3)), V((x - 0.012, y, top - 0.05)), V((x, y, top)), V((x + 0.012, y, top - 0.05)), V((x + 0.015, y, -0.3))], 4), 0.006, seg=6)
    for m_, name in ((ar, 'arteries'), (vn, 'veins'), (cp, 'capillary_loops')):
        half(m_)
    ar.obj('arteries', m_art, sharp=70); vn.obj('veins', m_vein, sharp=70); cp.obj('capillary_loops', m_cap, sharp=70)
    # nerves: trunk, free nerve endings into the epidermis, Meissner and Pacinian corpuscles
    nv = MB()
    nv.sweep(catmull([V((X0, 0.05, -1.9)), V((-0.2, 0.06, -1.75)), V((0.3, 0.04, -1.2)), V((0.25, 0.03, -0.35)), V((-0.1, 0.02, -0.25))], 6), 0.02, seg=10)
    for x in (-0.05, 0.05, 0.4):
        nv.sweep(catmull([V((0.25, 0.03, -0.35)), V((x, 0.02, -0.12)), V((x + 0.01, 0.02, DEJ(x, 0.02) + 0.06))], 5), 0.004, seg=5)
    mei_x = min([X0 + 0.07 + k * 0.143 for k in range(17)], key=lambda x: abs(x - 0.38))
    nv.sweep([V((0.25, 0.03, -0.35)), V((mei_x + 0.04, 0.03, -0.1))], 0.006, seg=6)
    half(nv)
    nv.obj('nerves', m_nerve, sharp=70)
    me = MB(); me.sphere(V((mei_x + 0.04, 0.012, DEJ(mei_x + 0.04, 0.012) - 0.035)), (0.018, 0.018, 0.04), seg=16, ring=10,
                         deform=lambda p: V((p.x * (1 + 0.15 * math.sin(p.z * 18)), p.y * (1 + 0.15 * math.sin(p.z * 18)), p.z)))
    half(me); me.obj('meissner_corpuscle', m_mei, sharp=70)
    pa = MB()
    pc = V((0.15, 0.0, -2.25))
    for k in range(6):  # onion-like lamellae
        s = 1 - k * 0.15
        pa.mi = k % 2
        pa.sphere(pc, (0.24 * s, 0.11 * s, 0.11 * s), rot=(0, 0.3, 0), seg=28, ring=16)
    half(pa, cap_mi=None)
    pa.obj('pacinian_corpuscle', m_pac, sharp=70)
    # wavy collagen bundles on the reticular dermis face
    co = MB()
    for k in range(26):
        z = rng.uniform(-1.7, -0.35); x0 = rng.uniform(X0, X1 - 0.5)
        pts = [V((x0 + i * 0.06, 0.004, z + 0.02 * math.sin(i * 1.1 + k))) for i in range(10)]
        pts = [p for p in pts if p.x < X1 - 0.02 and not (abs(p.x - 0.55) < 0.2 and p.z < -1.4) and not (-0.75 < p.x < -0.1 and p.z > -1.6)]
        if len(pts) > 2:
            co.sweep(pts, 0.014, seg=6)
    half(co)
    co.obj('collagen_bundles', m_col, sharp=70)
    return [Lab('Epidermis: stratum corneum (dead keratin cells)', 'stratum_corneum', near=(-0.9, -0.2, 0.3)),
            Lab('Stratum basale (dividing cells, melanocytes)', 'stratum_basale', near=(1.0, -0.2, 0.05)),
            Lab('Hair follicle and shaft', 'hair_follicle', near=(-0.6, -0.2, -0.8)),
            Lab('Sebaceous gland (oil)', 'sebaceous_gland', near=(-0.5, -0.2, -0.3)),
            Lab('Sweat gland coil', 'sweat_gland', near=(0.75, -0.2, -1.6)),
            Lab('Capillary loops in dermal papillae', 'capillary_loops', near=(1.05, -0.2, -0.05)),
            Lab('Pacinian corpuscle (pressure, vibration)', 'pacinian_corpuscle', near=(0.3, -0.2, -2.3)),
            Lab('Subcutaneous fat (hypodermis)', 'adipocytes', near=(-0.9, -0.2, -2.6))]


# =====================================================================================================
# NEUROMUSCULAR JUNCTION  (µm)
# =====================================================================================================
def build_nmj():
    rng = random.Random(30)
    m_fib = [mat('muscle_fibre', '#ffffff', 0.5, vc=True, sheen=0.3), mat('sarcoplasm', '#e8b0aa', 0.7)]
    m_ax = mat('motor_axon', '#d8a6ea', 0.4)
    m_my = mat('myelin', '#f6f1e4', 0.35)
    m_bt = [mat('axon_terminal', '#ef9f45', 0.45), mat('axon_terminal_inner', '#f8d7a8', 0.65)]
    m_ves = mat('ach_vesicles', '#fff0b0', 0.35)
    m_mi = mat('terminal_mitochondria', '#c9602a', 0.45)
    m_jf = mat('junctional_folds', '#b24a7a', 0.45)
    m_ach = mat('ach_receptors', '#2fb36d', 0.4, emit='#2fb36d', emit_k=0.25)
    m_sch = mat('terminal_schwann_cell', '#c8e0f0', 0.4, alpha=0.4)
    m_nuc = mat('fibre_nuclei', '#5a3a96', 0.5)
    FR, FL = 15.0, 42.0
    zc = -FR
    band = lambda x: '#b44850' if build_cells.band_of(x, 0.3) == 0 else ('#d98f92' if build_cells.band_of(x, 0.3) == 1 else ('#6a2f62' if build_cells.band_of(x, 0.3) == 2 else '#c4666d'))
    fb = MB(True)
    fb.sweep([V((x, 0, zc)) for x in [-FL + i * 0.4 for i in range(int(2 * FL / 0.4) + 1)]], FR, seg=48)
    for i, row in enumerate(fb.last_rows):
        fb.color(row, band(-FL + i * 0.4))
    lay = fb.bm.verts.layers.float_color.get('Col')
    for v in fb.bm.verts:
        if v[lay][3] == 0:
            v[lay] = (0.45, 0.15, 0.17, 1)
    fb.cut([((-15, 0, 0), (1, 0, 0)), ((16, 0, 0), (-1, 0, 0)), ((0, 0, 0), (0, -1, 0)), ((0, 0, -12), (0, 0, 1))])
    fb.solidify(0.4)
    fb.bm.normal_update()
    for f in fb.bm.faces:
        cc = f.calc_center_median()
        f.material_index = 1 if f.normal.dot((V((cc.x, 0, zc)) - cc).normalized()) > 0.3 else 0
    fb.obj('muscle_fibre', m_fib, sharp=70)
    # inner myofibrils visible in the opened window
    mf = MB()
    for y in (-12.0, -10.6, -9.2, -7.8, -6.4, -5.0, -3.6, -2.2, -0.8):
        for z in (-3.5, -5.0, -6.5, -8.0, -9.5, -11.0):
            if (y * y + (z - zc) ** 2) < (FR - 1.2) ** 2:
                myofibril_into(mf, y + 0.5, z, -14.5, 15.5, 0.6, seg=6)
    mf.obj('myofibrils', band_mats('nmj_'))
    # motor axon from above, myelin ending before the terminal
    ax = MB()
    apath = catmull([V((-40, 18, 40)), V((-20, 10, 22)), V((-6, 3, 6)), V((-2, 1.5, 2.2))], 8)
    ax.sweep(apath, 1.6, seg=16)
    ax.obj('motor_axon', m_ax)
    my = MB()
    my.sweep(apath[:int(len(apath) * 0.55)], lambda t: 3.0 if t < 0.9 else 3.0 - (t - 0.9) * 12, seg=20)
    my.obj('myelin', m_my)
    # terminal branches with boutons lying in synaptic gutters on the fibre surface
    bt = MB(); ves = MB(); mi = MB(); jf = MB(); ach = MB()
    branches = [[V((-2, 1.5, 1.2)), V((-8, 2, 0.9)), V((-14, 0.5, 0.9))], [V((-2, 1.5, 1.2)), V((5, 0.0, 0.9)), V((13, 0.0, 0.9))],
                [V((-2, 1.5, 1.2)), V((-1, 7, 0.4)), V((4, 11, -0.6))]]
    for bi, br in enumerate(branches):
        pts = catmull(br, 10)
        sub = MB()
        sub.sweep(pts, lambda t: 1.6 + 0.5 * math.sin(t * math.pi * 3) ** 2, seg=24)
        if bi == 1:  # the branch along y=0 is opened to show its contents
            sub.cut([((0, 0, 0), (0, -1, 0))]).solidify(0.12)
            sub.bm.normal_update()
            for f in sub.bm.faces:
                cc = f.calc_center_median()
                near = min(pts, key=lambda p: (p - cc).length)
                f.material_index = 1 if f.normal.dot((near - cc).normalized()) > 0.3 else 0
            for q in pts[2:-1]:
                for _ in range(22):
                    p = q + V((rng.uniform(-0.4, 0.4), rng.uniform(0.15, 1.4), rng.uniform(-1.2, 1.1)))
                    if (p - q).length < 1.45:
                        ves.ico(p, 0.13, 1)
            for x in (3.0, 7.5, 11.0):
                mi.sphere(V((x, 0.7, 1.5)), (0.9, 0.4, 0.4), seg=12, ring=8)
            # junctional folds: postsynaptic membrane invaginations under the bouton, ACh receptors on the crests
            for x in [1.2 + 0.55 * k for k in range(22)]:
                jf.poly([V((x, 0.0, -0.9)), V((x, 0.0, -2.2)), V((x, 2.2, -2.2)), V((x, 2.2, -0.9))], thickness=0.16, normal=(1, 0, 0))
                for yy in (0.3, 0.9, 1.5, 2.0):
                    ach.cyl(V((x + 0.28, yy, -0.92)), V((x + 0.28, yy, -0.62)), 0.09, seg=6)
        bt.add_bm(sub.bm)
    bt.obj('axon_terminal', m_bt, sharp=70)
    ves.obj('ach_vesicles', m_ves)
    mi.obj('terminal_mitochondria', m_mi)
    jf.obj('junctional_folds', m_jf)
    ach.obj('ach_receptors', m_ach)
    sc = MB()
    sc.sphere(V((-1, 3, 0.8)), (17, 11, 4.0), seg=48, ring=24, rough=0.05, seed=3)
    sc.cut([((0, 0, -0.2), (0, 0, -1))])
    sc.cut([((0, 0, 0), (0, -1, 0))])
    sc.obj('terminal_schwann_cell', m_sch)
    nb = MB()
    for p in (V((-10, 6, -1.6)), V((8, 8, -1.8)), V((-3, 12, -2.2))):
        nb.sphere(p, (3.0, 1.8, 1.0), seg=16, ring=10)
    nb.obj('fibre_nuclei', m_nuc)
    return [Lab('Motor axon (myelinated)', 'myelin', near=(-30, 0, 40)),
            Lab('Axon terminal (bouton)', 'axon_terminal', near=(-12, -6, 6)),
            Lab('Synaptic vesicles full of acetylcholine', 'ach_vesicles', near=(9, -6, 4)),
            Lab('Junctional folds (secondary clefts)', 'junctional_folds', near=(6, -6, -3)),
            Lab('ACh receptors on the fold crests', 'ach_receptors', near=(12, -5, -0.5)),
            Lab('Terminal Schwann cell (cap)', 'terminal_schwann_cell', near=(-6, 14, 6)),
            Lab('Muscle fibre (striated)', 'muscle_fibre', near=(-32, -25, -10)),
            Lab('Mitochondria in the terminal', 'terminal_mitochondria', near=(4, -6, 4))]


# =====================================================================================================
# catalog specs
# =====================================================================================================
T = {}
T['alveolus'] = dict(id='alveolus', level='tissue', title='Alveoli: where gas exchange happens', size='each alveolus ~0.2 mm across', scale_m=700e-6,
    summary='At the end of the smallest airways the lungs open into grape-like clusters of alveoli. Their walls are lined mostly by extremely thin type I cells lying against a dense net of capillaries, '
            'so oxygen and carbon dioxide only have to cross about half a micrometre. Type II cells make surfactant that stops the alveoli collapsing, and macrophages patrol the surface eating dust and microbes.',
    facts=[['~480 million', 'alveoli in an adult\'s two lungs'], ['~70 m²', 'gas-exchange surface, about a quarter of a doubles tennis court; some estimates are higher'],
           ['~0.5 µm', 'thickness of the air-blood barrier'], ['~95%', 'of the alveolar surface is covered by type I cells']],
    parts=[('alveolar_wall', 'Alveolar wall'), ('type_i_nuclei', 'Type I pneumocytes'), ('type_ii_pneumocytes', 'Type II pneumocytes'),
           ('alveolar_macrophage', 'Alveolar macrophage'), ('capillaries', 'Capillaries'), ('red_blood_cells', 'Red blood cells'),
           ('bronchiole', 'Respiratory bronchiole'), ('smooth_muscle', 'Smooth muscle')],
    parent='lungs', children=['rbc', 'hemoglobin', 'water', 'aquaporin'], anim='spin')
T['villus'] = dict(id='villus', level='tissue', title='Small-intestine villi', size='villi ~0.5–1 mm tall', scale_m=800e-6,
    summary='The lining of the small intestine is covered in millions of finger-like villi. Each villus is covered by enterocytes with a brush border of microvilli that absorb nutrients, plus goblet cells that make protective mucus. '
            'Sugars and amino acids pass into the capillary network, while fats go into the central lacteal, a lymph vessel. New cells are made in the crypts and move up the villus, being replaced every few days.',
    facts=[['~30 m²', 'total absorptive surface of the small intestine'], ['~0.5–1 mm', 'height of a villus'],
           ['~3–5 days', 'lifespan of an enterocyte before it is shed'], ['~600x', 'area gain from folds, villi and microvilli (older textbooks say ~600x; newer measurements ~60–120x)']],
    parts=[('enterocytes', 'Enterocytes (epithelium)'), ('goblet_cells', 'Goblet cells'), ('epithelial_nuclei', 'Epithelial nuclei'),
           ('lacteal', 'Lacteal'), ('capillary_network', 'Capillary network'), ('arteriole', 'Arteriole'), ('venule', 'Venule'),
           ('smooth_muscle', 'Smooth muscle'), ('crypts', 'Crypts of Lieberkühn'), ('paneth_cells', 'Paneth cells'),
           ('mucosa', 'Mucosa (lamina propria)'), ('muscularis_mucosae', 'Muscularis mucosae')],
    parent='small_intestine', children=['enterocyte', 'glucose', 'water'], anim='spin')
T['enterocyte'] = dict(id='enterocyte', level='cell', title='Enterocyte (absorptive cell)', size='~20–25 µm tall, ~8 µm wide', scale_m=25e-6,
    summary='Enterocytes are the tall cells that line the villi and absorb digested food. Their top surface carries thousands of microvilli, forming a brush border that hugely increases the area and holds digestive enzymes. '
            'Tight junctions seal neighbouring cells together so that most nutrients must pass through the cell, and many mitochondria power the pumps that move them into the blood. Fats are packed into chylomicrons by the ER and Golgi.',
    facts=[['~1 µm', 'height of each microvillus (~0.1 µm wide)'], ['thousands', 'of microvilli on one enterocyte'],
           ['~3–5 days', 'from birth in the crypt to being shed at the villus tip'], ['~20x', 'surface gain from the microvilli alone']],
    parts=[('membrane', 'Cell membrane'), ('microvilli', 'Microvilli (brush border)'), ('glycocalyx', 'Glycocalyx'),
           ('actin_core_rootlets', 'Actin cores & terminal web'), ('tight_junction', 'Tight junction'), ('adherens_junction', 'Adherens junction'),
           ('desmosomes', 'Desmosomes'), ('nucleus', 'Nucleus'), ('nucleolus', 'Nucleolus'), ('golgi', 'Golgi apparatus'), ('er', 'Endoplasmic reticulum'),
           ('mitochondria', 'Mitochondria'), ('chylomicron_vesicles', 'Chylomicron vesicles'), ('basement_membrane', 'Basement membrane')],
    parent='villus', children=['glucose', 'water', 'aquaporin', 'na_k_pump', 'atp'], anim='spin')
T['artery_wall'] = dict(id='artery_wall', level='tissue', title='Wall of a muscular artery', size='wall ~0.5 mm thick (lumen ~2 mm wide)', scale_m=600e-6,
    summary='An artery wall has three layers. The inner lining (tunica intima) is a smooth layer of endothelial cells on a wavy internal elastic lamina. The thick muscle layer (tunica media) is made of rings of smooth muscle that tighten or relax to control blood flow and pressure. '
            'The tough outer coat (tunica externa, or adventitia) is collagen that anchors the vessel and carries its own small blood vessels (vasa vasorum) and nerves.',
    facts=[['3 layers', 'intima, media and externa (adventitia)'], ['~120/80 mmHg', 'typical pressure the arterial wall withstands'],
           ['up to ~40', 'layers of smooth muscle in the media of large muscular arteries'], ['1 cell thick', 'endothelium lining every blood vessel']],
    parts=[('endothelium', 'Endothelium'), ('endothelial_nuclei', 'Endothelial nuclei'), ('subendothelial_layer', 'Subendothelial layer'),
           ('internal_elastic_lamina', 'Internal elastic lamina'), ('tunica_media', 'Tunica media'), ('smooth_muscle_cells', 'Smooth muscle cells'),
           ('smc_nuclei', 'Smooth muscle nuclei'), ('external_elastic_lamina', 'External elastic lamina'), ('tunica_externa', 'Tunica externa'),
           ('collagen_fibres', 'Collagen fibres'), ('fibroblasts', 'Fibroblasts'), ('vasa_vasorum_artery', 'Vasa vasorum (arteriole)'),
           ('vasa_vasorum_vein', 'Vasa vasorum (venule)'), ('nervi_vasorum', 'Nervi vasorum')],
    parent='artery', children=['collagen', 'capillary'], anim='spin')
T['capillary'] = dict(id='capillary', level='tissue', title='Capillary', size='~5–10 µm wide', scale_m=45e-6,
    summary='Capillaries are the smallest blood vessels and the place where blood actually exchanges oxygen, nutrients and waste with the tissues. '
            'The wall is a single thin layer of endothelial cells on a basement membrane, often hugged by a pericyte. Capillaries are so narrow that red cells pass in single file and bend into parachute shapes.',
    facts=[['~5–10 µm', 'inner diameter, about one red cell wide'], ['~0.5 µm', 'thickness of the endothelial wall'],
           ['~1 second', 'time a red cell spends in a capillary'], ['single file', 'red cells squeeze through one at a time']],
    parts=[('endothelial_cells', 'Endothelial cells'), ('cell_junctions', 'Cell junctions'), ('endothelial_nucleus', 'Endothelial nucleus'),
           ('basement_membrane', 'Basement membrane'), ('pericyte', 'Pericyte'), ('pericyte_nucleus', 'Pericyte nucleus'),
           ('red_blood_cells', 'Red blood cells'), ('caveolae', 'Caveolae (transport vesicles)')],
    parent='blood_vessels', children=['rbc', 'water', 'glucose', 'aquaporin'], anim='flow')
T['glomerulus'] = dict(id='glomerulus', level='tissue', title='Renal corpuscle (glomerulus)', size='~0.2 mm across', scale_m=300e-6,
    summary='Each nephron begins with a renal corpuscle: a knot of capillaries (the glomerulus) inside the cup of Bowman\'s capsule. Blood pressure pushes water and small molecules out through the capillary wall, the basement membrane and the slits between the podocytes\' interlocking foot processes, '
            'while blood cells and most proteins stay behind. The filtrate then flows into the proximal tubule.',
    facts=[['~1 million', 'glomeruli in each kidney'], ['~180 litres', 'of filtrate made per day (~125 mL/min)'],
           ['~99%', 'of the filtrate is reabsorbed further down the nephron'], ['~0.2 mm', 'diameter of a renal corpuscle']],
    parts=[('glomerular_capillaries', 'Glomerular capillaries'), ('podocytes', 'Podocytes'), ('podocyte_foot_processes', 'Podocyte foot processes'),
           ('mesangial_cells', 'Mesangial cells'), ('bowman_capsule', "Bowman's capsule"), ('afferent_arteriole', 'Afferent arteriole'),
           ('efferent_arteriole', 'Efferent arteriole'), ('proximal_tubule', 'Proximal tubule'), ('juxtaglomerular_cells', 'Juxtaglomerular cells'),
           ('macula_densa', 'Macula densa')],
    parent='kidney', children=['podocyte', 'water', 'glucose', 'aquaporin'], anim='spin')
T['podocyte'] = dict(id='podocyte', level='cell', title='Podocyte', size='cell body ~10 µm; foot processes ~0.25 µm wide', scale_m=60e-6,
    summary='Podocytes are octopus-like cells that wrap the glomerular capillaries. Their primary processes branch into thousands of tiny foot processes that interlock with those of neighbouring podocytes, '
            'leaving narrow filtration slits bridged by the slit diaphragm. Water and small solutes pass through; proteins such as albumin are held back.',
    facts=[['~25–40 nm', 'width of the filtration slits'], ['~0.25 µm', 'width of a foot process'],
           ['albumin', 'is kept in the blood by the slit diaphragm and basement membrane'], ['3 layers', 'of the filter: endothelium, basement membrane, podocyte slits']],
    parts=[('podocyte_cell_body', 'Podocyte cell body & processes'), ('podocyte_nucleus', 'Nucleus'), ('podocyte_foot_processes', 'Foot processes'),
           ('neighbour_foot_processes', "Neighbour's foot processes"), ('glomerular_capillaries', 'Capillaries'),
           ('glomerular_basement_membrane', 'Glomerular basement membrane')],
    parent='glomerulus', children=['water', 'aquaporin'], anim='spin')
T['bone'] = dict(id='bone', level='tissue', title='Compact and spongy bone', size='osteons ~0.2 mm wide', scale_m=1.2e-3,
    summary='Compact bone is built from osteons: cylinders of concentric lamellae around a Haversian canal that carries blood vessels and nerves. Osteocytes live trapped in small lacunae between the lamellae and talk to each other through tiny canaliculi. '
            'Volkmann\'s canals link the osteons to the periosteum on the surface, and inside the bone a lattice of spongy-bone trabeculae holds red marrow, where blood cells are made.',
    facts=[['~0.2 mm', 'typical diameter of an osteon'], ['~42 billion', 'osteocytes in the adult skeleton'],
           ['~10% per year', 'of the skeleton is remodelled'], ['about two-thirds', 'of bone\'s weight is mineral (hydroxyapatite)']],
    parts=[('osteons', 'Osteons (lamellae)'), ('osteocytes_in_lacunae', 'Osteocytes in lacunae'), ('canaliculi', 'Canaliculi'),
           ('blood_vessels_artery', 'Arteries'), ('blood_vessels_vein', 'Veins'), ('nerves', 'Nerves'), ('interstitial_lamellae', 'Interstitial lamellae'),
           ('circumferential_lamellae', 'Circumferential lamellae'), ('periosteum', 'Periosteum'), ('spongy_bone', 'Spongy bone'), ('red_marrow', 'Red marrow')],
    parent='femur', children=['collagen'], anim='spin')
T['skin'] = dict(id='skin', level='tissue', title='Skin', size='~2.4 mm wide block, ~3 mm deep', scale_m=3e-3,
    summary='Skin has two layers, the epidermis and the dermis, on a layer of fat beneath it. The epidermis is a stack of keratinocytes made in the stratum basale that flatten, fill with keratin and die as they rise, forming the tough stratum corneum. '
            'The dermis holds collagen, blood vessels, nerve endings, hair follicles, oil (sebaceous) glands and sweat glands. Below it the hypodermis stores fat that insulates and cushions the body.',
    facts=[['~1.5–2 m²', 'area of an adult\'s skin, the largest organ'], ['about a month', 'for the epidermis to renew itself'],
           ['~2–4 million', 'sweat glands'], ['~0.1 mm', 'thickness of the epidermis over most of the body']],
    parts=[('stratum_corneum', 'Stratum corneum'), ('stratum_granulosum', 'Stratum granulosum'), ('stratum_spinosum', 'Stratum spinosum'),
           ('stratum_basale', 'Stratum basale'), ('papillary_dermis', 'Papillary dermis'), ('reticular_dermis', 'Reticular dermis'),
           ('hypodermis', 'Hypodermis'), ('adipocytes', 'Fat cells'), ('hair_follicle', 'Hair follicle'), ('hair_shaft', 'Hair shaft'),
           ('dermal_papilla', 'Hair papilla'), ('arrector_pili_muscle', 'Arrector pili muscle'), ('sebaceous_gland', 'Sebaceous gland'),
           ('sweat_gland', 'Sweat gland'), ('arteries', 'Arteries'), ('veins', 'Veins'), ('capillary_loops', 'Capillary loops'),
           ('nerves', 'Nerves'), ('meissner_corpuscle', 'Meissner corpuscle'), ('pacinian_corpuscle', 'Pacinian corpuscle'), ('collagen_bundles', 'Collagen bundles')],
    parent='skin_organ', children=['collagen', 'water'], anim='spin')
T['nmj'] = dict(id='nmj', level='tissue', title='Neuromuscular junction', size='end plate ~30 µm across', scale_m=50e-6,
    summary='The neuromuscular junction is the synapse between a motor neuron and a skeletal muscle fibre. When an impulse arrives, the axon terminal releases acetylcholine from its vesicles. '
            'It crosses the cleft and opens acetylcholine receptors packed on the crests of the junctional folds, starting an action potential in the muscle fibre. Acetylcholinesterase in the cleft then breaks the transmitter down within milliseconds.',
    facts=[['1 junction', 'per muscle fibre'], ['~5,000–10,000', 'acetylcholine molecules in each vesicle'],
           ['~50 nm', 'width of the primary synaptic cleft'], ['~1 µm', 'depth of the junctional folds']],
    parts=[('motor_axon', 'Motor axon'), ('myelin', 'Myelin'), ('axon_terminal', 'Axon terminal'), ('ach_vesicles', 'Acetylcholine vesicles'),
           ('terminal_mitochondria', 'Mitochondria'), ('junctional_folds', 'Junctional folds'), ('ach_receptors', 'ACh receptors'),
           ('terminal_schwann_cell', 'Terminal Schwann cell'), ('muscle_fibre', 'Muscle fibre'), ('myofibrils', 'Myofibrils'), ('fibre_nuclei', 'Fibre nuclei')],
    parent='muscle', children=['skeletal_fiber', 'synapse', 'k_channel', 'atp'], anim='spin')

# =====================================================================================================
# RETINA  (µm) — a block cut across the retina, light arriving from the top (the vitreous side)
# =====================================================================================================
def box(mb, x0, x1, y0, y1, z0, z1):
    res = bmesh.ops.create_cube(mb.bm, size=1.0)
    bmesh.ops.transform(mb.bm, matrix=Matrix.Translation(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)) @ Matrix.Diagonal((x1 - x0, y1 - y0, z1 - z0, 1)), verts=res['verts'])
    mb._faces_of(res['verts'])


def build_retina():
    """Layers, bottom to top: choriocapillaris, Bruch's membrane, pigment epithelium, rods and cones (outer then
    inner segments), outer nuclear layer, outer plexiform layer, inner nuclear layer (horizontal, bipolar and amacrine
    cells), inner plexiform layer, ganglion cells, nerve fibre layer, inner limiting membrane. ~210 µm thick."""
    rng = random.Random(41)
    X, Y = 100.0, 36.0
    M = dict(cap=mat('choriocapillaris', '#c8323e', 0.4), bruch=mat('bruchs_membrane', '#e9d9a6', 0.5),
             rpe=mat('pigment_epithelium', '#5a3a2a', 0.55), ros=mat('rod_outer_segments', '#b36ad6', 0.35),
             cos=mat('cone_outer_segments', '#3f8fe0', 0.35), ris=mat('rod_inner_segments', '#e3c7ef', 0.45),
             cis=mat('cone_inner_segments', '#b9d8f5', 0.45), onl=mat('photoreceptor_nuclei', '#4a3c8c', 0.5),
             fib=mat('photoreceptor_fibres', '#d9cfee', 0.5), term=mat('photoreceptor_terminals', '#f2b25c', 0.45),
             hor=mat('horizontal_cells', '#58b8a0', 0.45), bip=mat('bipolar_cells', '#e8708a', 0.45),
             ama=mat('amacrine_cells', '#9bc25a', 0.45), gan=mat('ganglion_cells', '#f08a3c', 0.45),
             nfl=mat('nerve_fibres', '#f3d36b', 0.45), mul=mat('muller_cells', '#cfe8f0', 0.5, alpha=0.55),
             ilm=mat('inner_limiting_membrane', '#dfe9f2', 0.5, alpha=0.35))
    mb = MB(); [mb.sweep([V((-2, y, -8)), V((X + 2, y, -8))], 3.6, seg=14) for y in (6, 18, 30)]; mb.obj('choriocapillaris', M['cap'])
    mb = MB(); box(mb, 0, X, 0, Y, -3.4, -2.6); mb.obj('bruchs_membrane', M['bruch'], smooth=False)
    mb = MB()
    for j in range(4):
        for i in range(9):
            x = 6 + i * 12 + (6 if j % 2 else 0); y = 2 + j * 10.5
            if x > X - 4:
                continue
            mb.cyl((x, y, -2.4), (x, y, 9.5), 6.3, 6.3, seg=6)
    mb.obj('pigment_epithelium', M['rpe'], smooth=False)
    rods_os, cones_os, rods_is, cones_is, nuc, fibs, terms = MB(), MB(), MB(), MB(), MB(), MB(), MB()
    cols = []
    for i in range(25):
        for j in range(9):
            x = 2 + i * 4 + rng.uniform(-0.4, 0.4); y = 2 + j * 4 + rng.uniform(-0.4, 0.4)
            cone = (i * 7 + j * 3) % 8 == 0
            cols.append((x, y, cone))
            if cone:
                cones_os.cyl((x, y, 16), (x, y, 34), 0.6, 1.8, seg=10)
                cones_is.sphere((x, y, 44), (2.3, 2.3, 9.5), seg=12, ring=8)
                nuc.sphere((x, y, 61), (2.6, 2.6, 3.0), seg=10, ring=6)
                fibs.cyl((x, y, 63), (x, y, 100), 0.45, 0.45, seg=5)
                terms.sphere((x, y, 101.5), (2.6, 2.6, 1.6), seg=10, ring=6)   # cone pedicle
            else:
                rods_os.cyl((x, y, 10.5), (x, y, 38), 0.9, 0.9, seg=8)
                rods_is.cyl((x, y, 38), (x, y, 57), 1.0, 0.8, seg=8)
                z = rng.uniform(64, 93)
                nuc.sphere((x, y, z), (2.0, 2.0, 2.6), seg=8, ring=6)
                fibs.cyl((x, y, 57), (x, y, 100), 0.35, 0.35, seg=4)
                terms.sphere((x, y, 101), 1.2, seg=8, ring=6)   # rod spherule
    rods_os.obj('rod_outer_segments', M['ros']); cones_os.obj('cone_outer_segments', M['cos'])
    rods_is.obj('rod_inner_segments', M['ris']); cones_is.obj('cone_inner_segments', M['cis'])
    nuc.obj('photoreceptor_nuclei', M['onl']); fibs.obj('photoreceptor_fibres', M['fib']); terms.obj('photoreceptor_terminals', M['term'])
    hb = MB()
    for x, y in ((20, 10), (62, 26), (88, 8)):
        hb.sphere((x, y, 112), (5, 5, 2.4), seg=14, ring=8)
        for a in range(5):
            ang = a * 2 * math.pi / 5 + rng.uniform(-0.3, 0.3)
            hb.sweep(catmull([V((x, y, 112)), V((x + 9 * math.cos(ang), y + 6 * math.sin(ang), 108)), V((x + 16 * math.cos(ang), y + 10 * math.sin(ang), 104))], 4), 0.5, seg=5)
    hb.obj('horizontal_cells', M['hor'])
    bb = MB(); bip_pts = []
    for i in range(12):
        for j in range(3):
            x = 5 + i * 8.2 + rng.uniform(-1, 1); y = 6 + j * 12 + rng.uniform(-1, 1)
            z = 122 + rng.uniform(-4, 4)
            bip_pts.append((x, y, z))
            bb.sphere((x, y, z), (2.4, 2.4, 3.8), seg=10, ring=6)
            for d in range(3):
                bb.sweep([V((x, y, z + 3)), V((x + rng.uniform(-3, 3), y + rng.uniform(-3, 3), 103))], 0.35, seg=4)
            zt = 150 + rng.uniform(-6, 14)
            bb.sweep([V((x, y, z - 3)), V((x + rng.uniform(-1, 1), y, zt))], 0.45, seg=4)
            bb.sphere((x, y, zt), 1.3, seg=8, ring=6)
    bb.obj('bipolar_cells', M['bip'])
    ab = MB()
    for x, y in ((14, 28), (44, 8), (74, 20), (96, 30)):
        ab.sphere((x, y, 136), (3.2, 3.2, 3.0), seg=12, ring=8)
        for a in range(4):
            ang = a * math.pi / 2 + 0.4
            ab.sweep(catmull([V((x, y, 138)), V((x + 7 * math.cos(ang), y + 5 * math.sin(ang), 148)), V((x + 13 * math.cos(ang), y + 8 * math.sin(ang), 158))], 4), 0.35, seg=4)
    ab.obj('amacrine_cells', M['ama'])
    gb = MB(); gpts = []
    for i in range(5):
        for j in range(2):
            x = 10 + i * 20 + rng.uniform(-2, 2); y = 9 + j * 18 + rng.uniform(-2, 2)
            gpts.append((x, y))
            gb.sphere((x, y, 180), (6.5, 6.5, 5.5), seg=16, ring=10, rough=0.3, seed=i + j)
            for d in range(4):
                ang = d * math.pi / 2 + rng.uniform(-0.4, 0.4)
                gb.sweep(catmull([V((x, y, 176)), V((x + 5 * math.cos(ang), y + 5 * math.sin(ang), 166)), V((x + 9 * math.cos(ang), y + 8 * math.sin(ang), 152))], 4), 0.55, seg=5)
            gb.sweep(catmull([V((x, y, 185)), V((x + 2, y, 192)), V((x + 8, y, 196))], 4), 0.8, seg=6)   # axon up into the fibre layer
    gb.obj('ganglion_cells', M['gan'])
    nb = MB()
    for j in range(11):
        y = 2 + j * 3.3
        for z in (195.5, 199):
            nb.sweep([V((-1, y, z + rng.uniform(-0.6, 0.6))), V((X + 1, y, z + rng.uniform(-0.6, 0.6)))], 0.75, seg=6)
    nb.obj('nerve_fibres', M['nfl'])
    mu = MB()
    for x, y in ((30, 18), (70, 6), (52, 32)):
        mu.sweep([V((x, y, 60)), V((x, y, 130)), V((x, y, 200))], lambda t: 0.9 + 2.0 * t ** 6, seg=6)
    mu.obj('muller_cells', M['mul'])
    ib = MB(); box(ib, 0, X, 0, Y, 203, 204); ib.obj('inner_limiting_membrane', M['ilm'], smooth=False)
    return [Lab('Light arrives from the vitreous, on this side', 'inner_limiting_membrane', dir=(0, -0.3, 1)),
            Lab('Nerve fibre layer (to the optic nerve)', 'nerve_fibres', near=(X, -2, 197)),
            Lab('Ganglion cells (send the spikes)', 'ganglion_cells', near=(30, -4, 180)),
            Lab('Amacrine cell', 'amacrine_cells', near=(44, -2, 136)),
            Lab('Bipolar cells', 'bipolar_cells', near=(60, -4, 122)),
            Lab('Horizontal cell', 'horizontal_cells', near=(88, -2, 112)),
            Lab('Rod and cone nuclei', 'photoreceptor_nuclei', near=(10, -4, 80)),
            Lab('Rods: outer segments full of rhodopsin', 'rod_outer_segments', near=(50, -2, 25)),
            Lab('Cones: colour and sharp detail', 'cone_outer_segments', near=(X, 4, 25)),
            Lab('Pigment epithelium', 'pigment_epithelium', near=(20, -6, 4)),
            Lab('Choriocapillaris (feeds the rods and cones)', 'choriocapillaris', near=(80, -4, -8)),
            Lab('Müller glial cell', 'muller_cells', near=(52, 34, 150))]


T['retina'] = dict(id='retina', level='tissue', title='Retina', size='~0.2 mm thick (block ~0.1 mm wide)', scale_m=250e-6,
    summary='The retina is a thin sheet of nerve tissue lining the back of the eye. Oddly, it is built back to front: light passes through the nerve cells first and is caught by the rods and cones at the very back, '
            'next to the pigment epithelium that feeds them and soaks up stray light. Rods and cones turn light into electrical signals, bipolar cells pass them on, and ganglion cells send spikes along their axons, which gather into the optic nerve. '
            'Horizontal and amacrine cells link neighbours sideways, sharpening edges and contrast before anything reaches the brain.',
    facts=[['~92 million', 'rods (dim light, black and white)'], ['~4.6 million', 'cones (colour, sharp detail; packed in the fovea)'],
           ['~1.2 million', 'ganglion-cell axons in each optic nerve'], ['~0.2 mm', 'thickness of the retina']],
    parts=[('rod_outer_segments', 'Rod outer segments'), ('cone_outer_segments', 'Cone outer segments'), ('rod_inner_segments', 'Rod inner segments'),
           ('cone_inner_segments', 'Cone inner segments'), ('photoreceptor_nuclei', 'Rod and cone nuclei'), ('photoreceptor_fibres', 'Photoreceptor fibres'),
           ('photoreceptor_terminals', 'Photoreceptor terminals'), ('horizontal_cells', 'Horizontal cells'), ('bipolar_cells', 'Bipolar cells'),
           ('amacrine_cells', 'Amacrine cells'), ('ganglion_cells', 'Ganglion cells'), ('nerve_fibres', 'Nerve fibre layer'), ('muller_cells', 'Müller glial cells'),
           ('inner_limiting_membrane', 'Inner limiting membrane'), ('pigment_epithelium', 'Pigment epithelium'), ('bruchs_membrane', "Bruch's membrane"),
           ('choriocapillaris', 'Choriocapillaris')],
    parent='eye', children=['rhodopsin', 'neuron'], anim='spin')


# ---------------------------------------------------------------------- ear (organ)
def build_ear():
    """Right ear in mm. x: outside (-) to inside (+); y: back (-) to front (+); z: up. The canal runs in along x to
    the eardrum at the origin; the ossicles bridge the middle ear to the oval window; the cochlea and the
    semicircular canals sit in the inner ear, and the vestibulocochlear nerve leaves medially for the brainstem."""
    M = dict(skin=mat('auricle', '#e8b39a', 0.6), canal=mat('ear_canal', '#e39f8c', 0.6, alpha=0.4),
             drum=mat('eardrum', '#d9d2c4', 0.4, alpha=0.85), bone=mat('ossicles', '#f1e7cf', 0.45),
             cav=mat('middle_ear', '#f0b9b0', 0.6, alpha=0.14), tube=mat('eustachian_tube', '#e7a49a', 0.6, alpha=0.45),
             lab=mat('labyrinth', '#e9e1f3', 0.45), coch=mat('cochlea', '#c9b8f0', 0.4, vc=True),
             rw=mat('round_window', '#f08aa0', 0.4), nerve=mat('nerve', '#f3d36b', 0.45))
    # auricle: a funnel from the canal opening out to the ear's outline, flaring outwards, with a rolled rim
    C0 = V((0.0, 3.0))                  # canal opening in (y, z)
    def outline(t):
        a = 2 * math.pi * t
        b = 23 if math.sin(a) > 0 else 19   # taller above the canal than below (lobule)
        return V((-5 + 13 * math.cos(a), 8 + b * math.sin(a)))
    def shell(u, v):
        a = 2 * math.pi * u
        h = C0 + V((3.6 * math.cos(a), 3.6 * math.sin(a)))
        o = outline(u)
        q = h.lerp(o, v)
        x = -25.5 - 9 * v ** 1.6 - 1.5 * math.sin(math.pi * v)
        return (x, q.x, q.y)
    mb = MB(); mb.grid_surface(shell, 56, 12, closed_u=True); mb.solidify(1.4)
    rim = [V(shell(i / 64, 1.0)) + V((-0.8, 0, 0)) for i in range(64)]
    mb.sweep(rim, 2.0, seg=10, closed=True)
    mb.sphere((-26.5, 6.2, 2.0), (2.2, 2.6, 3.0), seg=12, ring=8)      # tragus
    mb.obj('auricle', M['skin'])
    canal = [V((-26, 0, 3)), V((-18, 0.8, 3.8)), V((-10, -0.4, 1.6)), V((-1.4, 0, 0.2))]
    mb = MB(); mb.sweep(catmull(canal, 8), lambda t: 3.7 - 0.6 * t, seg=20, caps=False); mb.obj('ear_canal', M['canal'])
    # eardrum: a shallow cone, tilted (it faces out, down and forward); the umbo points inwards
    n = V((1, 0.15, -0.6)).normalized()
    e1 = n.cross(V((0, 0, 1))).normalized(); e2 = n.cross(e1).normalized()
    if e2.z < 0:
        e2 = -e2
    R = 4.4
    def drum(u, v):
        a = 2 * math.pi * u
        return tuple(V((0, 0, 0)) + (e1 * math.cos(a) + e2 * math.sin(a)) * (R * v) + n * (1.6 * (1 - v)))
    mb = MB(); mb.grid_surface(drum, 40, 8, closed_u=True); mb.solidify(0.25); mb.obj('eardrum', M['drum'])
    umbo = n * 1.5
    # ossicles
    head = V((2.2, 0.6, 6.6))
    mb = MB()
    mb.sweep(catmull([umbo, e2 * 2.2 + n * 0.9, e2 * 3.9 + n * 0.5, V((1.7, 0.4, 5.0)), head], 6), lambda t: 0.4 + 0.35 * t, seg=10)
    mb.sphere(head, (1.5, 1.3, 1.7), seg=14, ring=10)
    mb.cyl(V((1.7, 0.4, 5.0)), V((1.2, 2.6, 5.3)), 0.25, 0.15, seg=6)   # anterior process
    mb.obj('malleus', M['bone'])
    inc = V((3.7, -0.7, 6.7))
    mb = MB()
    mb.sphere(inc, (1.6, 1.4, 1.8), seg=14, ring=10)
    mb.sweep([inc, V((3.6, -2.4, 7.0)), V((3.5, -3.6, 7.1))], lambda t: 0.8 - 0.5 * t, seg=8)   # short process
    lent = V((4.4, 0.0, 1.8))
    mb.sweep(catmull([inc, V((3.9, -0.8, 5.2)), V((4.2, -0.5, 3.2)), lent], 6), lambda t: 0.65 - 0.25 * t, seg=8)
    mb.sphere(lent, 0.45, seg=8, ring=6)
    mb.obj('incus', M['bone'])
    foot = V((7.5, 0.0, 1.3))
    mb = MB()
    mb.sphere(V((4.9, 0, 1.6)), 0.45, seg=8, ring=6)
    for s in (1, -1):
        mb.sweep(catmull([V((4.9, 0, 1.6)), V((6.0, 0.9 * s, 1.5)), V((7.3, 1.25 * s, 1.3))], 6), 0.22, seg=6)
    mb.cyl(foot - V((0.15, 0, 0)), foot + V((0.15, 0, 0)), 1.0, seg=16)
    vs = [v for v in mb.bm.verts if v.co.x > foot.x - 0.3]
    for v in vs:   # oval footplate
        d = v.co - foot; v.co = foot + V((d.x, d.y * 1.5, d.z * 0.7))
    mb.obj('stapes', M['bone'])
    mb = MB(); mb.sphere(V((3.4, 0.6, 3.2)), (3.6, 5.0, 7.2), seg=24, ring=16); mb.obj('middle_ear', M['cav'])
    mb = MB(); mb.sweep(catmull([V((3.6, 3.5, -2.8)), V((9, 13, -8)), V((13, 22, -13)), V((15, 30, -17))], 8), lambda t: 1.1 + 1.3 * t, seg=14); mb.obj('eustachian_tube', M['tube'])
    # inner ear: vestibule, three semicircular canals, cochlea
    Vc = V((9.4, 0.0, 1.8))
    mb = MB()
    mb.sphere(Vc, (2.1, 2.6, 2.2), seg=18, ring=12)
    for c, nn in ((Vc + V((0.6, -3.9, 1.3)), (0, 0, 1)), (Vc + V((1.2, -0.6, 4.4)), (0.6, 0.8, 0)), (Vc + V((1.3, -3.6, 3.4)), (0.8, -0.6, 0))):
        mb.torus(c, nn, 3.0, 0.45, seg=40, rseg=8)
        mb.sphere(c + (Vc - c).normalized() * 3.0 * 0.0 + (Vc - c) * 0.55, 0.85, seg=10, ring=6)   # ampulla, toward the vestibule
    mb.obj('semicircular_canals', M['lab'])
    A = V((-0.25, 0.92, -0.3)).normalized()
    f1 = A.cross(V((0, 0, 1))).normalized(); f2 = A.cross(f1)
    start = V((9.7, 2.3, -0.9)); C = start - f1 * 4.2
    sp = []
    for i in range(161):
        t = i / 160; th = 2 * math.pi * 2.6 * t; r = 4.2 - 3.0 * t
        sp.append(C + (f1 * math.cos(th) + f2 * math.sin(th)) * r + A * (4.0 * t))
    # colour runs base -> apex (high -> low pitch); its red channel also tells the animation how far along the
    # spiral each vertex is: sRGB red = 0.55 + 0.38 t
    mb = MB(colors=True); mb.sweep([Vc + V((0.2, 1.2, -1.0))] + sp, lambda t: 1.35 - 0.8 * t, seg=14)
    rows = mb.last_rows
    for i, row in enumerate(rows):
        t = max(0, i - 1) / (len(rows) - 2)
        mb.color(row, (0.55 + 0.38 * t, 0.45 + 0.25 * t, 0.93 - 0.15 * t))
    for v in mb.bm.verts:   # the two cap centres
        if not any(v in r for r in rows):
            mb.color([v], (0.55, 0.45, 0.93) if (v.co - sp[0]).length < (v.co - sp[-1]).length else (0.93, 0.7, 0.78))
    mb.obj('cochlea', M['coch'])
    mb = MB(); mb.sphere(V((8.0, 1.6, -1.7)), (0.25, 0.9, 0.8), seg=12, ring=8); mb.obj('round_window', M['rw'])
    mod = C + A * 1.2
    mb = MB()
    mb.sweep(catmull([mod, mod + V((4, -1.5, 1.0)), V((22, -1.6, 2.6)), V((33, -2.2, 3.8))], 8), lambda t: 0.9 + 0.6 * t, seg=12)
    mb.sweep(catmull([Vc + V((1.5, -0.6, 0.4)), V((15, -1.6, 2.4)), V((22, -1.8, 2.8))], 6), 0.6, seg=8)
    mb.obj('vestibulocochlear_nerve', M['nerve'])
    return [Lab('Outer ear (auricle): gathers sound', 'auricle', near=(-34, -12, 26)),
            Lab('Ear canal', 'ear_canal', near=(-16, 0, 8)),
            Lab('Eardrum', 'eardrum', near=(0, 0, -5)),
            Lab('Malleus (hammer)', 'malleus', near=(2, 2, 9)),
            Lab('Incus (anvil)', 'incus', near=(4, -3, 9)),
            Lab('Stapes (stirrup) in the oval window', 'stapes', near=(6, 0, 0)),
            Lab('Cochlea: turns vibration into nerve signals', 'cochlea', near=(12, 10, -2)),
            Lab('Semicircular canals: balance', 'semicircular_canals', near=(11, -6, 9)),
            Lab('Round window', 'round_window', near=(7, 2, -3)),
            Lab('Eustachian tube (to the throat)', 'eustachian_tube', near=(15, 30, -17)),
            Lab('Vestibulocochlear nerve (to the brainstem)', 'vestibulocochlear_nerve', near=(33, -2, 4))]


T['ear'] = dict(id='ear', level='organ', title='Ear', size='~7 cm (outer ear to brainstem nerve)', scale_m=0.07,
    summary='The ear turns tiny pressure waves in the air into nerve signals. The outer ear funnels sound down the ear canal to the eardrum, which vibrates. '
            'Three of the smallest bones in the body, the malleus, incus and stapes, carry the vibration across the air-filled middle ear and press it into the fluid of the inner ear through the oval window, '
            'boosting the pressure about 20 times. In the snail-shaped cochlea a wave runs along the basilar membrane and peaks at a place set by the pitch, where hair cells turn it into signals for the auditory nerve. '
            'The semicircular canals next to it sense head turns for balance.',
    facts=[['20 Hz–20 kHz', 'range of pitches a young adult hears'], ['~3 mm', 'length of the stapes, the smallest bone in the body'],
           ['~20×', 'pressure gain from the eardrum and ossicles'], ['~3,500', 'inner hair cells in each cochlea (plus ~12,000 outer hair cells)']],
    parts=[('auricle', 'Outer ear (auricle)'), ('ear_canal', 'Ear canal'), ('eardrum', 'Eardrum (tympanic membrane)'), ('malleus', 'Malleus (hammer)'),
           ('incus', 'Incus (anvil)'), ('stapes', 'Stapes (stirrup)'), ('middle_ear', 'Middle ear (tympanic cavity)'), ('eustachian_tube', 'Eustachian tube'),
           ('cochlea', 'Cochlea'), ('round_window', 'Round window'), ('semicircular_canals', 'Vestibule and semicircular canals'),
           ('vestibulocochlear_nerve', 'Vestibulocochlear nerve')],
    parent='body', children=['organ_of_corti', 'neuron'], anim='spin')


# ---------------------------------------------------------------------- organ of Corti (tissue)
def build_corti():
    """Cross-section of one cochlear turn in µm, extruded 60 µm along the duct (y). x: towards the modiolus (-) and
    outwards (+); z: up into the scala media. Hair cells sit on the basilar membrane under the tectorial membrane."""
    Y = 60.0
    M = dict(bm=mat('basilar_membrane', '#a9c4dd', 0.45), lam=mat('spiral_lamina', '#efe3c8', 0.55), limb=mat('spiral_limbus', '#efc2c7', 0.55),
             tm=mat('tectorial_membrane', '#c9b6f2', 0.4, alpha=0.5), ihc=mat('inner_hair_cells', '#f08a5c', 0.45), ohc=mat('outer_hair_cells', '#e8708a', 0.45),
             cil=mat('stereocilia', '#fff1b8', 0.35), pil=mat('pillar_cells', '#9fd9c4', 0.5), dei=mat('deiters_cells', '#bfe3d6', 0.55),
             hen=mat('hensens_cells', '#d7ecf2', 0.55, alpha=0.8), rl=mat('reticular_lamina', '#e8f0f8', 0.5, alpha=0.5),
             fib=mat('auditory_nerve_fibres', '#f3d36b', 0.45), gang=mat('spiral_ganglion', '#e0a640', 0.45))
    mb = MB(); box(mb, 0, 190, 0, Y, -4, 0); mb.obj('basilar_membrane', M['bm'], smooth=False)
    mb = MB(); box(mb, -150, 2, 0, Y, -12, -4); mb.obj('spiral_lamina', M['lam'], smooth=False)
    mb = MB()
    prof = [(-70, -4), (5, -4), (12, 10), (8, 30), (-10, 40), (-70, 40)]
    mb.poly([(x, Y / 2, z) for x, z in prof], thickness=Y, normal=(0, 1, 0)); mb.obj('spiral_limbus', M['limb'], smooth=False)
    mb = MB()
    tm = [(-40, 40), (0, 45), (40, 60), (150, 61), (158, 67), (100, 74), (40, 74), (0, 56), (-40, 48)]
    mb.poly([(x, Y / 2, z) for x, z in tm], thickness=Y, normal=(0, 1, 0)); mb.obj('tectorial_membrane', M['tm'], smooth=False)
    ihc, ohc, cil, pil, dei, fib = MB(), MB(), MB(), MB(), MB(), MB()
    for y in [5 + 10 * i for i in range(6)]:
        ihc.sphere((48, y, 37), (7.5, 4.5, 14), seg=14, ring=10)
        for r_, (dx, h) in enumerate(((-3, 3.5), (0, 5.5), (3, 8))):   # staircase, tallest toward the outside
            for dy in (-2, 0, 2):
                cil.cyl((48 + dx, y + dy, 51), (48 + dx, y + dy, 51 + h), 0.6, seg=5)
        pil.cyl((62, y, 0), (82, y, 48), 2.6, 2.0, seg=8); pil.cyl((104, y, 0), (85, y, 48), 2.6, 2.0, seg=8); pil.sphere((83.5, y, 49), (4, 3, 2.2), seg=10, ring=6)
        fib.sweep(catmull([V((48, y, 24)), V((28, y, 6)), V((0, y, -8)), V((-100, y, -8)), V((-135, y, -22))], 6), 0.9, seg=6)
        for k, x in enumerate((112, 126, 140)):
            yy = y + (3.3 * k) % 10 - 3
            ohc.cyl((x + 3, yy, 16), (x, yy, 52), 3.4, 3.4, seg=12)
            for dx, h in ((-2, 3), (0, 5), (2, 8)):
                for dy in (-1.8, 0, 1.8):
                    cil.cyl((x + dx, yy + dy, 52.5), (x + dx, yy + dy, 52.5 + h), 0.5, seg=5)
            dei.cyl((x + 3, yy, 0), (x + 3, yy, 16), 3.2, 3.6, seg=10); dei.cyl((x + 3, yy, 15), (x - 6, yy, 52), 0.7, seg=5)
            fib.sweep(catmull([V((x + 3, yy, 15)), V((x - 10, yy, 7)), V((70, yy, 7)), V((30, yy, 2)), V((0, yy, -7))], 6), 0.45, seg=5)
    ihc.obj('inner_hair_cells', M['ihc']); ohc.obj('outer_hair_cells', M['ohc']); cil.obj('stereocilia', M['cil'])
    pil.obj('pillar_cells', M['pil']); dei.obj('deiters_cells', M['dei']); fib.obj('auditory_nerve_fibres', M['fib'])
    mb = MB(); mb.sphere((172, Y / 2, 18), (22, 31, 27), seg=20, ring=12); mb.obj('hensens_cells', M['hen'])
    mb = MB(); box(mb, 40, 152, 0, Y, 52, 53.2); mb.obj('reticular_lamina', M['rl'], smooth=False)
    mb = MB()
    for y in (8, 22, 38, 52):
        mb.sphere((-140, y, -24), (7, 6, 6), seg=12, ring=8)
        mb.cyl((-146, y, -26), (-175, y, -32), 0.9, seg=6)
    mb.obj('spiral_ganglion', M['gang'])
    return [Lab('Tectorial membrane', 'tectorial_membrane', near=(100, -4, 76)),
            Lab('Inner hair cell: sends the signal', 'inner_hair_cells', near=(40, -4, 30)),
            Lab('Outer hair cells: amplify', 'outer_hair_cells', near=(126, -4, 34)),
            Lab('Stereocilia (hair bundles)', 'stereocilia', near=(48, -4, 60)),
            Lab('Basilar membrane: vibrates with sound', 'basilar_membrane', near=(150, -4, -4)),
            Lab('Tunnel of Corti (pillar cells)', 'pillar_cells', near=(83, -4, 30)),
            Lab('Auditory nerve fibres', 'auditory_nerve_fibres', near=(-60, -4, -8)),
            Lab('Spiral ganglion (nerve cell bodies)', 'spiral_ganglion', near=(-140, -4, -24)),
            Lab('Endolymph (scala media), rich in K⁺', 'tectorial_membrane', pos=(60, 0, 95)),
            Lab('Perilymph (scala tympani)', 'basilar_membrane', pos=(90, 0, -30))]


T['organ_of_corti'] = dict(id='organ_of_corti', level='tissue', title='Organ of Corti', size='~0.35 mm across (60 µm slice of the cochlear duct)', scale_m=350e-6,
    summary='The organ of Corti is the sensory strip that runs the length of the cochlea, sitting on the basilar membrane. One row of inner hair cells and three rows of outer hair cells carry bundles of stereocilia, '
            'whose tips touch the jelly-like tectorial membrane above. When sound makes the basilar membrane move up and down, the bundles are bent; tip links pull open channels and potassium flows in from the endolymph. '
            'The inner hair cells then release glutamate onto the auditory nerve fibres, while the outer hair cells change length to amplify the vibration, which is what makes hearing so sensitive and sharp.',
    facts=[['~3,500', 'inner hair cells per cochlea, carrying ~95% of what the nerve hears'], ['~12,000', 'outer hair cells: the amplifier'],
           ['~0.3 nm', 'bundle movement at the quietest sounds, about the width of an atom'], ['~30,000', 'auditory nerve fibres per ear']],
    parts=[('inner_hair_cells', 'Inner hair cells'), ('outer_hair_cells', 'Outer hair cells'), ('stereocilia', 'Stereocilia'), ('tectorial_membrane', 'Tectorial membrane'),
           ('basilar_membrane', 'Basilar membrane'), ('pillar_cells', 'Pillar cells (tunnel of Corti)'), ('deiters_cells', "Deiters' cells"), ('hensens_cells', "Hensen's cells"),
           ('reticular_lamina', 'Reticular lamina'), ('spiral_limbus', 'Spiral limbus'), ('spiral_lamina', 'Osseous spiral lamina'),
           ('auditory_nerve_fibres', 'Auditory nerve fibres'), ('spiral_ganglion', 'Spiral ganglion')],
    parent='ear', children=['neuron'], anim='spin')

REGISTRY = [
    (T['alveolus'], build_alveolus), (T['villus'], build_villus), (T['enterocyte'], build_enterocyte), (T['artery_wall'], build_artery_wall),
    (T['capillary'], build_capillary), (T['glomerulus'], build_glomerulus), (T['podocyte'], build_podocyte), (T['bone'], build_bone),
    (T['skin'], build_skin), (T['nmj'], build_nmj), (T['retina'], build_retina),
    (T['ear'], build_ear), (T['organ_of_corti'], build_corti),
]

if __name__ == '__main__':
    run(REGISTRY)
