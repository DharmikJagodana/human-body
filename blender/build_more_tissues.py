"""
Builds the third batch of tissue and cell models (cartilage, fat tissue, smooth muscle, tendon, nerve, hair follicle,
sperm, egg, osteocyte, melanocyte) and merges their entries into public/models/catalog_cells.json (same catalog as
build_cells.py / build_tissues.py / build_organ_tissues.py; each script only replaces its own ids).

Run headless (all, or only some ids):
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python blender/build_more_tissues.py
  /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup --python blender/build_more_tissues.py -- sperm egg

Everything is procedural; 1 unit = 1 µm while modelling. Models are normalised (largest dimension 2.0) on export.
Then compress and preview as for the other cell models (blender/draco_compress.py, blender/render_thumbs.py).
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import importlib
import cellkit
importlib.reload(cellkit)
from cellkit import *
from build_tissues import slab
from build_cells import QUARTER, in_quarter, membrane_shell, rotate_all

cellkit.ORDER += ['cartilage', 'adipose', 'smooth_muscle', 'tendon', 'nerve', 'hair_follicle', 'osteocyte', 'melanocyte', 'sperm', 'egg']


def jitter(rng, a):
    return V((rng.uniform(-a, a), rng.uniform(-a, a), rng.uniform(-a, a)))


def spindle(t):
    """Radius profile of a spindle-shaped cell, 0 at both ends."""
    return max(0.06, math.sin(math.pi * t)) ** 0.8


def tube_shells(name, mats, p0, p1, r, cut=True, seg=48):
    """Open cylinder from p0 to p1 (a sheath), cut along the camera-facing quarter."""
    mb = MB()
    mb.cyl(p0, p1, r, seg=seg, caps=False)
    if cut:
        mb.cut(QUARTER)
    mb.solidify(0.8)
    return mb.obj(name, mats, sharp=70)


# =====================================================================================================
# cartilage
# =====================================================================================================
def build_cartilage():
    rng = random.Random(11)
    X, Y, ZB, ZT = 150, 100, -80, 60
    m_matrix = mat('cartilage_matrix', '#b9d6e2', 0.25, alpha=0.38, coat=0.4)
    m_terr = mat('territorial_matrix', '#9cbfd4', 0.35, alpha=0.22)
    m_cell = mat('chondrocyte', '#c9608f', 0.5, sheen=0.3)
    m_nuc = mat('chondrocyte_nucleus', '#5b3a7a', 0.45)
    m_peri = mat('perichondrium', '#e8d6b8', 0.6)
    m_fib = mat('perichondrium_fibroblast', '#a8704e', 0.5)
    mb = MB()
    slab(mb, lambda x, y: ZB, lambda x, y: ZT, -X, X, -Y, Y, 6, 4)
    mb.obj('matrix', m_matrix, smooth=False)
    groups = []
    for _ in range(400):
        if len(groups) >= 34:
            break
        c = V((rng.uniform(-X + 22, X - 22), rng.uniform(-Y + 22, Y - 22), rng.uniform(ZB + 20, ZT - 30)))
        if all((c - g).length > 42 for g in groups):
            groups.append(c)
    tm, cm, nm = MB(), MB(), MB()
    for gi, g in enumerate(groups):
        n = rng.choice((1, 2, 2, 2, 3, 4, 4))
        ax = rand_unit(rng)
        near_top = g.z > ZT - 45            # young cells under the perichondrium are flatter and single
        if near_top:
            n = 1
        pos = [g + ax * ((k - (n - 1) / 2) * 13) for k in range(n)]
        span = max((p - g).length for p in pos)
        tm.sphere(g, (span + 14, 15, 14) if n > 1 else 13, rot=rot_to((1, 0, 0), ax), seg=24, ring=14, rough=0.08, freq=2.5, seed=gi)
        for k, p in enumerate(pos):
            rr = (8.5, 7, 6.5) if not near_top else (10, 7, 3.5)
            rot = rot_to((1, 0, 0), ax) if not near_top else Euler((0, 0, rng.uniform(0, 3.14))).to_matrix()
            cm.sphere(p, rr, rot=rot, seg=18, ring=12, rough=0.12, freq=3, seed=gi * 7 + k)
            nm.sphere(p + jitter(rng, 1), (3.6, 3.2, 3.0) if not near_top else (4, 3, 1.8), rot=rot, seg=12, ring=8, rough=0.05, seed=k)
    tm.obj('territorial_matrix', m_terr)
    cm.obj('chondrocytes', m_cell)
    nm.obj('chondrocyte_nuclei', m_nuc)
    pm = MB()
    slab(pm, lambda x, y: ZT, lambda x, y: ZT + 12 + 1.5 * math.sin(x / 17) * math.cos(y / 23), -X, X, -Y, Y, 30, 20)
    pm.obj('perichondrium', m_peri)
    fm = MB()
    for k in range(40):
        p = V((rng.uniform(-X + 10, X - 10), rng.uniform(-Y + 10, Y - 10), ZT + 6))
        fm.sphere(p, (12, 3.5, 1.6), rot=Euler((0, 0, rng.uniform(-0.3, 0.3))).to_matrix(), seg=12, ring=8, rough=0.1, seed=k)
    fm.obj('fibroblasts', m_fib)
    rotate_all(rx=-12)
    return [Lab('Matrix: collagen in a water-holding gel', 'matrix', dir=(-1, -0.6, 0.2)),
            Lab('Chondrocytes in their lacunae', 'chondrocytes', near=(60, -100, 0)),
            Lab('Cells from one parent (isogenous group)', 'territorial_matrix', near=(-60, -100, -20)),
            Lab('Perichondrium', 'perichondrium', dir=(0.4, -0.5, 1)),
            Lab('Flattened young chondrocytes', 'chondrocytes', near=(-100, -100, 40))]


# =====================================================================================================
# fat tissue
# =====================================================================================================
def build_adipose():
    rng = random.Random(12)
    s = 92.0
    m_lip = mat('lipid_droplet', '#f2d27a', 0.18, coat=0.6)
    m_mem = mat('adipocyte_membrane', '#f6e7c8', 0.4, alpha=0.35)
    m_nuc = mat('adipocyte_nucleus', '#5e4596', 0.45)
    m_cap = mat('adipose_capillary', '#c62f39', 0.35)
    m_col = mat('reticular_fibres', '#f4efe4', 0.5)
    centres = []
    for k in range(3):
        for j in range(4):
            for i in range(4):
                c = V((i * s + (j % 2) * s / 2 + (k % 2) * s / 2, j * s * 0.866 + (k % 2) * s * 0.29, k * s * 0.816)) + jitter(rng, 7)
                centres.append(c)
    mid = sum(centres, V()) / len(centres)
    centres = [c - mid for c in centres]
    lp, mm, nm = MB(), MB(), MB()
    for n, c in enumerate(centres):
        R = s * 0.47 * rng.uniform(0.9, 1.05)
        cut_open = c.x > 30 and c.y < -40 and c.z > 20   # one cell shown opened
        lp.sphere(c, R * 0.95, seg=32, ring=20, rough=0.06, freq=1.6, seed=n)
        if cut_open:
            lp.cut([(c, (0, -1, 0))])
        mm.sphere(c, R, seg=32, ring=20, rough=0.06, freq=1.6, seed=n)
        d = rand_unit(rng)
        d.y = abs(d.y) * 0.4 - 0.6 if c.y < 0 else d.y
        d.normalize()
        nm.sphere(c + d * (R * 0.97), (11, 9, 2.6), rot=rot_to((0, 0, 1), d), seg=14, ring=10, rough=0.05, seed=n)
    lp.obj('lipid_droplets', m_lip)
    mm.obj('cell_membranes', m_mem)
    nm.obj('nuclei', m_nuc)
    cm = MB()
    for k in range(7):
        a = rng.choice(centres)
        pts = [a + V((s * 0.5, s * 0.25, s * 0.4))]
        d = rand_unit(rng)
        for i in range(14):
            d = (d + rand_unit(rng) * 0.6).normalized()
            pts.append(pts[-1] + d * 22)
        cm.sweep(catmull(pts, 4), 3.4, seg=8)
    cm.obj('capillaries', m_cap)
    fb = MB()
    for k in range(40):
        a = rng.choice(centres) + rand_unit(rng) * s * 0.52
        d = rand_unit(rng)
        fb.sweep(catmull([a, a + d * 30 + jitter(rng, 8), a + d * 60 + jitter(rng, 12)], 4), 0.9, seg=5)
    fb.obj('reticular_fibres', m_col)
    return [Lab('One big fat droplet fills each cell', 'lipid_droplets', near=(70, -200, 80)),
            Lab('Nucleus squeezed to the edge', 'nuclei', dir=(-0.6, -1, 0.4)),
            Lab('Cell membrane', 'cell_membranes', dir=(-1, -0.4, 0.6)),
            Lab('Capillary', 'capillaries', dir=(0.6, -0.8, 0.3)),
            Lab('Supporting reticular fibres', 'reticular_fibres', dir=(-0.4, -0.9, -0.6))]


# =====================================================================================================
# smooth muscle
# =====================================================================================================
def build_smooth_muscle():
    rng = random.Random(13)
    L, R = 170.0, 4.2
    m_cell = mat('smooth_muscle_cell', '#c8726a', 0.5, sheen=0.3)
    m_nuc = mat('smooth_muscle_nucleus', '#4b3270', 0.45)
    m_db = mat('dense_body', '#2e1f2c', 0.4)
    m_cap = mat('sm_capillary', '#c62f39', 0.35)
    m_ct = mat('endomysium', '#efe4cf', 0.6, alpha=0.5)
    cm, nm, dm = MB(), MB(), MB()
    cells = []
    for jz in range(11):
        for jy in range(9):
            for rep in (0, 1):
                y = (jy - 4) * 8.6 + (jz % 2) * 4.3
                z = (jz - 5) * 7.6
                x = rep * L * 0.95 - L * 0.48 + ((jy + jz) % 3) * L / 3 - L / 3 + rng.uniform(-10, 10)
                cells.append(V((x, y, z)))
    for n, c in enumerate(cells):
        rr = R * rng.uniform(0.85, 1.1)
        pts = [V((c.x - L / 2 + L * i / 30, c.y + 0.8 * math.sin(i / 4 + n), c.z)) for i in range(31)]
        cm.sweep(pts, lambda t, rr=rr: rr * spindle(t), seg=10)
        nm.sphere(c + V((0, 0.8 * math.sin(15 / 4 + n), 0)), (11, rr * 0.42, rr * 0.42), seg=14, ring=8, rough=0.05, seed=n)
        if c.y < -12 and c.z > 20:
            for k in range(26):
                t = rng.uniform(0.2, 0.8)
                rad = rr * spindle(t) * 0.7 * math.sqrt(rng.random())
                a = rng.uniform(0, 6.28)
                dm.ico(V((c.x - L / 2 + L * t, c.y + rad * math.cos(a), c.z + rad * math.sin(a))), 0.45, 1)
    box = [((0, -16, 0), (0, -1, 0)), ((0, 0, 22), (0, 0, 1))]   # open the front-top edge of the sheet
    cm.cut(box)
    cm.obj('smooth_muscle_cells', m_cell)
    nm.obj('nuclei', m_nuc)
    dm.obj('dense_bodies', m_db)
    xs = [c.x for c in cells]
    x0, x1 = min(xs) - L / 2, max(xs) + L / 2
    cp = MB()
    cp.sweep([V((x, 6 + 3 * math.sin(x / 40), 48)) for x in [x0 + (x1 - x0) * i / 40 for i in range(41)]], 3.2, seg=10)
    cp.obj('capillary', m_cap)
    em = MB()
    slab(em, lambda x, y: -46, lambda x, y: -43, x0, x1, -44, 44, 10, 4)
    em.obj('endomysium', m_ct)
    return [Lab('Spindle-shaped muscle cells', 'smooth_muscle_cells', dir=(-0.8, -0.6, 0.5)),
            Lab('One central nucleus per cell', 'nuclei', near=(0, -30, 24)),
            Lab('Dense bodies (anchor the actin)', 'dense_bodies', near=(60, -40, 26)),
            Lab('Capillary', 'capillary', dir=(0.6, 0, 1)),
            Lab('Connective tissue sheet', 'endomysium', dir=(0.5, -0.6, -1))]


# =====================================================================================================
# tendon
# =====================================================================================================
def build_tendon():
    rng = random.Random(14)
    X0, X1, RF = -150.0, 150.0, 24.0
    m_epi = mat('epitenon', '#e9dcc4', 0.5, alpha=0.5)
    m_endo = mat('endotenon', '#d8c8a6', 0.5, alpha=0.45)
    m_col = mat('tendon_collagen', '#f4efe2', 0.35, sheen=0.4)
    m_teno = mat('tenocyte', '#7a4f9a', 0.45)
    m_ves = mat('tendon_vessel', '#c62f39', 0.35)
    fasc = [V((0, 0, 0))] + [V((0, 51 * math.cos(a), 51 * math.sin(a))) for a in [k * math.pi / 3 + 0.3 for k in range(6)]]
    col, ten = MB(), MB()
    for fi, f in enumerate(fasc):
        xend = X1 + 25 + rng.uniform(0, 30)
        for i in range(-6, 7):
            for j in range(-6, 7):
                y, z = i * 4.4 + (j % 2) * 2.2, j * 3.8
                if y * y + z * z > (RF - 3) ** 2:
                    continue
                ph = rng.uniform(0, 6.28)
                ex = xend + rng.uniform(-6, 6)
                pts = [V((X0 + (ex - X0) * k / 45, f.y + y + 1.4 * math.sin((X0 + (ex - X0) * k / 45) / 9 + ph * 0.15), f.z + z)) for k in range(46)]
                col.sweep(pts, 1.75, seg=6)
        for k in range(10):   # tenocytes in rows between the fibres
            a = rng.uniform(0, 6.28); rad = rng.uniform(4, RF - 5)
            x = rng.uniform(X0 + 20, X1 - 20)
            ten.sphere(V((x, f.y + rad * math.cos(a), f.z + rad * math.sin(a))), (16, 2.2, 0.9),
                       rot=Euler((a, 0, 0)).to_matrix(), seg=12, ring=6, rough=0.1, seed=fi * 10 + k)
    col.obj('collagen_fibres', m_col)
    ten.obj('tenocytes', m_teno)
    en = MB()
    for f in fasc:
        en.cyl((X0, f.y, f.z), (X1, f.y, f.z), RF + 1.5, seg=40, caps=False)
    en.cut(QUARTER)
    en.solidify(0.8)
    en.obj('endotenon', m_endo)
    tube_shells('epitenon', m_epi, (X0, 0, 0), (X1 - 40, 0, 0), 82)
    vs = MB()
    for k in range(3):
        a = k * 2.1 + 0.9
        vs.sweep([V((x, 66 * math.cos(a) + 2 * math.sin(x / 30), 66 * math.sin(a))) for x in [X0 + (X1 - 40 - X0) * i / 30 for i in range(31)]], 3, seg=8)
    vs.obj('blood_vessels', m_ves)
    rotate_all(rz=-28, rx=10)
    return [Lab('Wavy (crimped) collagen fibres', 'collagen_fibres', dir=(1, -0.3, 0.2)),
            Lab('Fascicle wrapped in endotenon', 'endotenon', near=(0, -60, 40)),
            Lab('Tenocytes (tendon cells)', 'tenocytes', near=(-60, -10, 60)),
            Lab('Epitenon sheath', 'epitenon', dir=(-0.8, 0.2, 1)),
            Lab('Blood vessel', 'blood_vessels', dir=(-1, 0.2, -0.4))]


# =====================================================================================================
# peripheral nerve
# =====================================================================================================
def build_nerve():
    rng = random.Random(15)
    X0, X1 = -110.0, 80.0
    m_epi = mat('epineurium', '#efe2c4', 0.55, alpha=0.45)
    m_peri = mat('perineurium', '#d9b56a', 0.45, alpha=0.6)
    m_ax = mat('axon', '#e7a93a', 0.4)
    m_my = mat('myelin', '#f6f3ec', 0.3, sheen=0.4)
    m_un = mat('unmyelinated_axon', '#b9a48a', 0.5)
    m_sn = mat('schwann_nucleus', '#6a4fa0', 0.45)
    m_ves = mat('nerve_vessel', '#c62f39', 0.35)
    m_fat = mat('epineurial_fat', '#f2d27a', 0.25)
    fasc = [(V((0, -22, 18)), 27), (V((0, 30, 14)), 24), (V((0, 4, -30)), 26), (V((0, -42, -26)), 16), (V((0, 44, -30)), 15)]
    ax, my, un, sn = MB(), MB(), MB(), MB()
    for fi, (f, RF) in enumerate(fasc):
        placed = []
        for _ in range(900):
            r = rng.choice((1.2, 1.5, 1.8, 2.2, 2.6, 3.2))
            y, z = rng.uniform(-RF, RF), rng.uniform(-RF, RF)
            R_out = r * 1.7
            if math.hypot(y, z) > RF - R_out - 1 or any(math.hypot(y - py, z - pz) < R_out + pr + 0.6 for py, pz, pr in placed):
                continue
            placed.append((y, z, R_out))
            xe = X1 + rng.uniform(4, 26)
            node = rng.random() < 0.25
            pts = [V((X0 + (xe - X0) * k / 24, f.y + y, f.z + z)) for k in range(25)]
            ax.sweep(pts, r, seg=8)
            xm = xe - 1.5
            if node:      # a node of Ranvier: a short bare gap in the myelin
                xn = xm - rng.uniform(25, 60)
                my.sweep([V((X0, f.y + y, f.z + z)), V((xn - 1.5, f.y + y, f.z + z))], R_out, seg=10, caps=False)
                my.sweep([V((xn + 1.5, f.y + y, f.z + z)), V((xm, f.y + y, f.z + z))], R_out, seg=10, caps=False)
            else:
                my.sweep([V((X0, f.y + y, f.z + z)), V((xm, f.y + y, f.z + z))], R_out, seg=10, caps=False)
            if rng.random() < 0.3:
                d = V((0, y, z)).normalized() if (y or z) else V((0, 1, 0))
                sn.sphere(V((rng.uniform(X0 + 20, X1 - 10), f.y + y + d.y * R_out, f.z + z + d.z * R_out)), (6, 0.9, 0.9) if True else 1,
                          seg=10, ring=6, seed=len(placed))
        for _ in range(60):   # small unmyelinated axons in bundles
            y, z = rng.uniform(-RF, RF), rng.uniform(-RF, RF)
            if math.hypot(y, z) > RF - 2 or any(math.hypot(y - py, z - pz) < pr + 0.6 for py, pz, pr in placed):
                continue
            placed.append((y, z, 0.5))
            un.sweep([V((X0, f.y + y, f.z + z)), V((X1 + 2, f.y + y, f.z + z))], 0.45, seg=5)
    ax.obj('axons', m_ax)
    my.obj('myelin_sheaths', m_my)
    un.obj('unmyelinated_axons', m_un)
    sn.obj('schwann_cell_nuclei', m_sn)
    pe = MB()
    for f, RF in fasc:
        pe.cyl((X0, f.y, f.z), (X1, f.y, f.z), RF + 1.2, seg=48, caps=False)
    pe.solidify(1.0)
    pe.obj('perineurium', m_peri)
    tube_shells('epineurium', m_epi, (X0, 0, 0), (X1 - 30, 0, 0), 80)
    vs = MB()
    for k, (y, z) in enumerate([(-62, 20), (58, 34), (8, 64), (-20, -66)]):
        vs.sweep([V((x, y + 2 * math.sin(x / 25 + k), z)) for x in [X0 + (X1 - 30 - X0) * i / 24 for i in range(25)]], 3.2 - 0.5 * (k % 2), seg=8)
    vs.obj('blood_vessels', m_ves)
    fm = MB()
    for k in range(14):
        a = rng.uniform(0, 6.28)
        p = V((rng.uniform(X0 + 15, X1 - 45), 68 * math.cos(a), 68 * math.sin(a)))
        if not in_quarter(p, (0, 0, 0), 4):
            fm.sphere(p, rng.uniform(7, 10), seg=16, ring=10, rough=0.05, seed=k)
    fm.obj('fat_cells', m_fat)
    rotate_all(rz=-35, rx=8)
    return [Lab('Axon', 'axons', dir=(1, -0.3, 0.3)),
            Lab('Myelin sheath (Schwann cell)', 'myelin_sheaths', near=(80, -30, 30)),
            Lab('Fascicle wrapped in perineurium', 'perineurium', near=(0, 30, 40)),
            Lab('Epineurium (outer wrapping)', 'epineurium', dir=(-0.8, 0.3, 1)),
            Lab('Node of Ranvier', 'myelin_sheaths', near=(30, -40, -10)),
            Lab('Blood vessel', 'blood_vessels', dir=(-1, 0.2, 0.6))]


# =====================================================================================================
# hair follicle (with a sweat gland)
# =====================================================================================================
def build_hair_follicle():
    rng = random.Random(16)
    X, Y, ZD = 340.0, 220.0, -1150.0
    m_epi = mat('hf_epidermis', '#e7b49b', 0.55)
    m_der = mat('hf_dermis', '#f1cdb9', 0.6, alpha=0.15)
    m_hair = mat('hair_shaft', '#3b2518', 0.35, coat=0.5)
    m_sheath = mat('root_sheath', '#d99c78', 0.5)
    m_bulb = mat('hair_bulb', '#a8664a', 0.5)
    m_pap = mat('dermal_papilla', '#d0505a', 0.45)
    m_seb = mat('sebaceous_gland', '#f2d27a', 0.35)
    m_ap = mat('arrector_pili', '#b5443e', 0.45)
    m_sw = mat('sweat_gland', '#8ec3e6', 0.35)
    m_ves = mat('hf_vessels', '#c62f39', 0.35)
    m_nrv = mat('hf_nerve', '#f0cf48', 0.4)
    top = V((0, 0, 0)); bot = V((160, 0, -930))
    axis = (bot - top).normalized()
    along = lambda t: top + (bot - top) * t
    em = MB()
    slab(em, lambda x, y: -85 + 10 * math.sin(x / 40) * math.cos(y / 50), lambda x, y: 0, -X, X, -Y, Y, 40, 26)
    em.obj('epidermis', m_epi)
    dm = MB()
    slab(dm, lambda x, y: ZD, lambda x, y: -85 + 10 * math.sin(x / 40) * math.cos(y / 50), -X, X, -Y, Y, 8, 6)
    dm.obj('dermis', m_der, smooth=False)
    sh = MB()
    sh.sweep([along(t) for t in [i / 30 * 0.93 for i in range(31)]], lambda t: 70 - 12 * t, seg=24, caps=False)
    sh.cut([((0, 0, 0), (0, -1, 0))])
    sh.solidify(3)
    sh.obj('root_sheath', m_sheath)
    bb = MB()
    bb.sphere(bot, (95, 95, 105), rot=rot_to((0, 0, 1), axis), seg=32, ring=20, rough=0.03, seed=1)
    bb.cut([((0, 0, 0), (0, -1, 0))])
    bb.solidify(3)
    bb.obj('hair_bulb', m_bulb)
    pp = MB()
    pp.sphere(bot + axis * 25, (40, 40, 55), rot=rot_to((0, 0, 1), axis), seg=24, ring=16, rough=0.05, seed=2)
    pp.obj('dermal_papilla', m_pap)
    hs = MB()
    above = [top - axis * 0 + V((0, 0, 0))]
    pts = [along(t) for t in [0.9 - i / 30 * 0.9 for i in range(31)]]
    d = -axis
    p = V(pts[-1])
    for i in range(12):
        d = (d + V((0.07, 0, -0.02))).normalized()
        p = p + d * 28
        pts.append(V(p))
    hs.sweep(pts, lambda t: 30 if t > 0.05 else 30 * (0.6 + 8 * t), seg=16)
    hs.obj('hair_shaft', m_hair)
    sg = MB()
    for k in range(9):
        c = along(0.25 + rng.uniform(-0.04, 0.05)) + V((75 + rng.uniform(0, 60), rng.uniform(-45, 45), rng.uniform(-50, 50)))
        sg.sphere(c, rng.uniform(32, 44), seg=20, ring=12, rough=0.1, freq=2, seed=k)
    sg.obj('sebaceous_gland', m_seb)
    ap = MB()
    a0 = along(0.45) + V((65, 0, 0)); a1 = V((300, 0, -100))
    ap.sweep(catmull([a0, (a0 + a1) / 2 + V((0, 10, -40)), a1], 6), lambda t: 10 + 12 * math.sin(math.pi * t), seg=12)
    ap.obj('arrector_pili', m_ap)
    sw = MB()
    cc = V((-200, 30, -960))
    coil = []
    for i in range(220):
        a = i * 0.42
        coil.append(cc + V((38 * math.cos(a) + rng.uniform(-6, 6), 38 * math.sin(a) + rng.uniform(-6, 6), (i % 44) * 2.4 - 50 + 18 * math.sin(i / 9))))
    duct = [coil[-1] + V((0, 0, 20))]
    for i in range(30):
        z = duct[-1].z + 30
        duct.append(V((-210 + 22 * math.cos(i * 0.9), 10 + 22 * math.sin(i * 0.9), min(z, 0))))
        if z >= 0:
            break
    sw.sweep(coil + duct, 14, seg=8)
    sw.obj('sweat_gland', m_sw)
    vs = MB()
    for k in range(5):
        a = k * 1.25
        pts = [bot + V((90 * math.cos(a), 90 * math.sin(a), -120))]
        for i in range(9):
            pts.append(pts[-1] + V((rng.uniform(-30, 30), rng.uniform(-30, 30), 90)))
        vs.sweep(catmull(pts, 4), 6, seg=8)
    vs.obj('blood_vessels', m_ves)
    nv = MB()
    for k in range(3):
        c = along(0.5 + k * 0.05)
        nv.torus(c, axis, 84 + k * 4, 3.5, seg=48, rseg=6, wobble=0.08, seed=k)
    nv.obj('nerve_endings', m_nrv)
    rotate_all(rz=-20)
    return [Lab('Hair shaft (dead keratin cells)', 'hair_shaft', dir=(0.4, -0.4, 1)),
            Lab('Root sheath', 'root_sheath', near=(80, -60, -500)),
            Lab('Hair bulb: where the hair grows', 'hair_bulb', dir=(0.5, -1, -0.6)),
            Lab('Dermal papilla (feeds the bulb)', 'dermal_papilla', near=(160, -100, -900)),
            Lab('Sebaceous (oil) gland', 'sebaceous_gland', dir=(1, -0.5, 0.2)),
            Lab('Arrector pili muscle (goosebumps)', 'arrector_pili', dir=(1, -0.3, 0.5)),
            Lab('Sweat gland', 'sweat_gland', dir=(-1, -0.5, -0.3)),
            Lab('Epidermis', 'epidermis', dir=(-1, -0.6, 0.6))]


# =====================================================================================================
# sperm and egg
# =====================================================================================================
def sperm_into(mbs, M=None, wave=1.0, ph=0.0):
    """One sperm along +x from the tip of the head (x=0). mbs: dict of builders by part. Returns nothing."""
    T = M if M is not None else Matrix.Identity(4)
    def tr(p):
        return T @ V(p)
    def lens(p):
        return V((p.x, p.y, p.z * (0.55 + 0.45 * max(0.0, 1 - p.x * p.x))))
    head_c = (2.5, 0, 0)
    vs = mbs['nucleus'].sphere(head_c, (2.45, 1.5, 0.55), seg=24, ring=16, deform=lens)
    for v in vs:
        v.co = T @ v.co
    vs = mbs['acrosome'].sphere(head_c, (2.6, 1.62, 0.66), seg=24, ring=16, deform=lens)
    for v in vs:
        v.co = T @ v.co
    # keep only the front ~60% of the acrosome shell
    vs = mbs['centriole'].cyl(tr((4.9, 0, 0)), tr((5.6, 0, 0)), 0.32, seg=10)
    pts, r = [], []
    for i in range(160):
        a = i / 159 * 2 * math.pi * 11
        x = 5.6 + 4.2 * i / 159
        pts.append(tr((x, 0.42 * math.cos(a), 0.42 * math.sin(a))))
    mbs['midpiece'].sweep(pts, 0.17, seg=6)
    mbs['midpiece_core'].cyl(tr((5.6, 0, 0)), tr((9.8, 0, 0)), 0.3, seg=10)
    tail = []
    for i in range(80):
        t = i / 79
        x = 9.8 + 45 * t
        tail.append(tr((x, wave * 3.2 * t * math.sin(t * 2 * math.pi * 1.6 + ph), 0.6 * wave * t * math.cos(t * 2 * math.pi * 1.6 + ph))))
    mbs['tail'].sweep(tail, lambda t: 0.4 - 0.3 * t, seg=8)


def sperm_mats():
    return {'nucleus': mat('sperm_nucleus', '#4b3a8a', 0.4), 'acrosome': mat('acrosome', '#86c3ea', 0.3, alpha=0.6),
            'centriole': mat('sperm_neck', '#e7d07a', 0.4), 'midpiece': mat('sperm_mitochondria', '#e58a3e', 0.4),
            'midpiece_core': mat('sperm_midpiece_core', '#dfe6ee', 0.4), 'tail': mat('flagellum', '#dfe6ee', 0.35, sheen=0.3)}


SPERM_NAMES = {'nucleus': 'nucleus', 'acrosome': 'acrosome', 'centriole': 'neck_centriole', 'midpiece': 'mitochondrial_sheath',
               'midpiece_core': 'midpiece', 'tail': 'tail'}


def build_sperm():
    mbs = {k: MB() for k in SPERM_NAMES}
    sperm_into(mbs)
    mbs['acrosome'].cut([((3.1, 0, 0), (1, 0, 0))])   # the cap covers the front of the head
    M = sperm_mats()
    for k, mb in mbs.items():
        mb.obj(SPERM_NAMES[k], M[k])
    rotate_all(rx=-25, rz=-12)
    return [Lab('Acrosome: enzymes to get through the egg coat', 'acrosome', dir=(-1, -0.6, 0.5)),
            Lab('Head: tightly packed DNA', 'nucleus', dir=(-0.2, -1, 0.6)),
            Lab('Neck with centriole', 'neck_centriole', dir=(0, -1, 0.8)),
            Lab('Midpiece: spiral of mitochondria', 'mitochondrial_sheath', dir=(0.2, -1, 0.4)),
            Lab('Tail (flagellum) beats to swim', 'tail', dir=(1, -0.6, 0.3))]


def build_egg():
    rng = random.Random(18)
    R = 55.0
    m_zona = mat('zona_pellucida', '#dfe6f6', 0.2, alpha=0.45, coat=0.4)
    m_cor = mat('corona_cell', '#e2b38c', 0.5)
    m_mem = mat('egg_membrane', '#f4d9c4', 0.45, sheen=0.3)
    m_cyto = mat('egg_cytoplasm', '#f7e8da', 0.6)
    m_cg = mat('cortical_granule', '#bd6fae', 0.4)
    m_mito = mat('egg_mitochondria', '#e58a3e', 0.45)
    m_sp = mat('meiotic_spindle', '#5fb8a8', 0.45)
    m_chr = mat('egg_chromosomes', '#4b2f72', 0.4)
    m_pb = mat('polar_body', '#efc8b2', 0.45)
    membrane_shell('membrane', [m_mem, m_cyto], R, rough=0.015, freq=3, seg=96, ring=64, thick=0.8)
    zb = MB()
    zb.sphere((0, 0, 0), R + 11, seg=96, ring=64, rough=0.01)
    zb.cut(QUARTER)
    zb.solidify(7)
    zb.obj('zona_pellucida', m_zona)
    cr = MB()
    for n, d in enumerate(fib_sphere(420, 0.4, rng)):
        d = V(d)
        layer = rng.choice((0, 0, 1))
        p = d * (R + 25 + layer * 15 + rng.uniform(-2, 2))
        if in_quarter(p, (0, 0, 0), 2):
            continue
        cr.sphere(p, (5, 5, 11), rot=rot_to((0, 0, 1), d), seg=12, ring=8, rough=0.12, freq=3, seed=n)
    cr.obj('corona_radiata', m_cor)
    inside = lambda q: q.length < R - 2 and not in_quarter(q, (0, 0, 0), 1.5)
    cg = MB()
    for n, d in enumerate(fib_sphere(900, 0.6, rng)):
        q = V(d) * (R - 2.2)
        if inside(q):
            cg.ico(q, 0.8, 1)
    cg.obj('cortical_granules', m_cg)
    mi = MB()
    k = 0
    while k < 500:
        q = V((rng.uniform(-R, R), rng.uniform(-R, R), rng.uniform(-R, R)))
        if q.length < R - 6 and not in_quarter(q, (0, 0, 0), 1.5):
            mi.sphere(q, (1.2, 0.8, 0.8), rot=rot_to((1, 0, 0), rand_unit(rng)), seg=8, ring=6)
            k += 1
    mi.obj('mitochondria', m_mito)
    pole = V((0.35, -0.55, 0.76)).normalized()      # spindle just under the surface, in the opened quarter's view
    c_sp = pole * (R - 9)
    t = pole.orthogonal().normalized()
    sp, ch = MB(), MB()
    for i in range(18):
        a = 2 * math.pi * i / 18
        u = (t * math.cos(a) + pole.cross(t) * math.sin(a))
        pts = [c_sp - t * 0 + (t.cross(pole)) * 0 + u * 0 - pole.cross(u) * 0 + (pole.cross(t)).cross(pole) * 0 + (t * -7)]
        p0 = c_sp + t * -8; p1 = c_sp + t * 8
        mid = c_sp + u * 3.2
        mid = mid - t * (u.dot(t) * 3.2)
        sp.sweep(catmull([p0, (p0 + mid) / 2 + (mid - c_sp) * 0.3, mid, (p1 + mid) / 2 + (mid - c_sp) * 0.3, p1], 4), 0.2, seg=5)
    for i in range(23):
        a = 2 * math.pi * i / 23
        u = pole * math.cos(a) + pole.cross(t) * math.sin(a)
        ch.sphere(c_sp + u * rng.uniform(0.5, 3), (0.5, 0.5, 1.4), rot=rot_to((0, 0, 1), rand_unit(rng)), seg=8, ring=6)
    sp.obj('meiotic_spindle', m_sp)
    ch.obj('chromosomes', m_chr)
    pb = MB()
    pb.sphere(pole * (R + 6) + t * 14, 6.5, seg=24, ring=16, rough=0.05)
    pb.obj('polar_body', m_pb)
    mbs = {k: MB() for k in SPERM_NAMES}
    for d, ph in ((V((-0.55, -0.6, 0.58)), 0.4), (V((-0.85, 0.05, -0.5)), 2.0), (V((0.15, 0.2, -0.97)), 1.1)):
        d = d.normalized()
        tip = d * (R + 12)
        rot = rot_to((1, 0, 0), d)
        M = Matrix.Translation(tip) @ rot.to_4x4()
        sperm_into(mbs, M, wave=0.8, ph=ph)
    M = sperm_mats()
    for k, mb in mbs.items():
        mb.obj('sperm_' + SPERM_NAMES[k], M[k])
    return [Lab('Corona radiata (follicle cells)', 'corona_radiata', dir=(-0.8, -0.4, 0.6)),
            Lab('Zona pellucida (protein coat)', 'zona_pellucida', near=(40, -50, -30)),
            Lab('Egg cell membrane', 'membrane', near=(30, -30, -40)),
            Lab('Meiotic spindle holding the chromosomes', 'meiotic_spindle', near=(20, -60, 60)),
            Lab('Polar body', 'polar_body', dir=(0.3, -1, 0.8)),
            Lab('Cortical granules', 'cortical_granules', near=(50, -10, 20)),
            Lab('Sperm reaching the egg', 'sperm_tail', dir=(-1, -0.7, 0.5))]


# =====================================================================================================
# osteocyte
# =====================================================================================================
def build_osteocyte():
    rng = random.Random(19)
    X, Y, Z = 55.0, 38.0, 30.0
    m_bone = mat('osteocyte_bone', '#eadfc4', 0.4, alpha=0.3, coat=0.3)
    m_lac = mat('lacuna', '#c9b48c', 0.4, alpha=0.4)
    m_cell = mat('osteocyte_cell', '#c9866a', 0.5, sheen=0.3)
    m_nuc = mat('osteocyte_nucleus', '#5b3a7a', 0.45)
    m_dend = mat('osteocyte_dendrites', '#b8735a', 0.45)
    m_can = mat('canaliculi', '#a8916a', 0.4, alpha=0.35)
    m_vs = mat('haversian_canal', '#c62f39', 0.35)
    m_lam = mat('lamellae', '#d8caa6', 0.5, alpha=0.18)
    bm = MB()
    slab(bm, lambda x, y: -Z, lambda x, y: Z, -X, X, -Y, Y, 6, 4)
    bm.obj('bone_matrix', m_bone, smooth=False)
    lm = MB()
    for k in range(5):
        slab(lm, lambda x, y, k=k: -Z + 2 + k * 12, lambda x, y, k=k: -Z + 2.6 + k * 12, -X, X, -Y, Y, 2, 2)
    lm.obj('lamellae', m_lam, smooth=False)
    main = (V((0, 0, 0)), (11, 5.5, 4), 0.0)
    cells = [main, (V((-36, 18, 6)), (9, 4.5, 3.4), 0.5), (V((38, -14, -8)), (9, 4.5, 3.4), -0.4), (V((26, 24, 14)), (8, 4, 3), 0.9)]
    canal = V((-62, -20, 0))
    lc, ce, nu = MB(), MB(), MB()
    for i, (c, r, a) in enumerate(cells):
        rot = Euler((0, 0, a)).to_matrix()
        lc.sphere(c, (r[0] + 1.2, r[1] + 1.2, r[2] + 1.0), rot=rot, seg=24, ring=14, rough=0.08, seed=i)
        ce.sphere(c, r, rot=rot, seg=24, ring=14, rough=0.1, freq=3, seed=i + 5)
        nu.sphere(c, (r[0] * 0.45, r[1] * 0.55, r[2] * 0.6), rot=rot, seg=14, ring=10, seed=i)
    lc.cut([((0, 0, 0), (0, -1, 0))])        # open the main lacuna toward the camera
    lc.obj('lacunae', m_lac)
    ce.obj('osteocytes', m_cell)
    nu.obj('nuclei', m_nuc)
    dd, cn = MB(), MB()
    def grow(p, d, n, depth, k):
        pts = [p]
        for i in range(n):
            d = (d + rand_unit(rng) * 0.35).normalized()
            q = pts[-1] + d * 2.2
            if abs(q.x) > X or abs(q.y) > Y or abs(q.z) > Z:
                break
            pts.append(q)
        if len(pts) > 2:
            dd.sweep(catmull(pts, 3), 0.28, seg=5)
            cn.sweep(catmull(pts, 3), 0.65, seg=6, caps=False)
        if depth < 2 and len(pts) > 4:
            for _ in range(2):
                grow(pts[len(pts) // 2], (d + rand_unit(rng) * 0.8).normalized(), n // 2, depth + 1, k)
    for ci, (c, r, a) in enumerate(cells):
        for k in range(26 if ci == 0 else 12):
            d = rand_unit(rng)
            d.z *= 0.5
            d.normalize()
            p = c + V((d.x * r[0], d.y * r[1], d.z * r[2])) * 0.95
            grow(p, d, 14, 0, k)
    for k in range(6):   # links from the main cell to the central canal
        p = V((-10, -2 + k * 0.8, rng.uniform(-2, 2)))
        pts = [p]
        for i in range(24):
            q = pts[-1] + ((canal - pts[-1]).normalized() + rand_unit(rng) * 0.3).normalized() * 2.2
            pts.append(q)
            if (q - canal).length < 13 or q.x < -X:
                break
        dd.sweep(catmull(pts, 3), 0.28, seg=5)
        cn.sweep(catmull(pts, 3), 0.65, seg=6, caps=False)
    dd.obj('dendrites', m_dend)
    cn.obj('canaliculi', m_can)
    vm = MB()
    vm.cyl((canal.x, canal.y, -Z - 4), (canal.x, canal.y, Z + 4), 10, seg=32)
    vm.obj('central_canal', m_vs)
    rotate_all(rx=-30, rz=-10)
    return [Lab('Osteocyte (bone cell)', 'osteocytes', dir=(0.2, -1, 0.6)),
            Lab('Lacuna: its space in the bone', 'lacunae', dir=(-0.5, -1, 0.3)),
            Lab('Long processes in canaliculi', 'dendrites', near=(20, -30, 20)),
            Lab('Neighbouring osteocyte', 'osteocytes', near=(38, -30, -8)),
            Lab('Central canal with a blood vessel', 'central_canal', dir=(-1, -0.3, 0.6)),
            Lab('Mineralised bone matrix', 'bone_matrix', dir=(1, -0.4, -0.5))]


# =====================================================================================================
# melanocyte
# =====================================================================================================
def build_melanocyte():
    rng = random.Random(20)
    X, Y = 60.0, 42.0
    m_ker = mat('keratinocyte', '#f0d3bf', 0.55)
    m_kin = mat('keratinocyte_inner', '#f6e2d4', 0.65)
    m_kn = mat('keratinocyte_nucleus', '#6a4fa0', 0.45)
    m_cap = mat('melanin_cap', '#3e2416', 0.4)
    m_mel = mat('melanocyte', '#8a5a3a', 0.5)
    m_ms = mat('melanosome', '#2c180e', 0.4)
    m_bm = mat('basement_membrane', '#c9a2c6', 0.5)
    m_der = mat('mel_dermis', '#f1cdb9', 0.6, alpha=0.5)
    km, kn, cp = MB(), MB(), MB()
    cells = []
    for layer in range(3):
        z = 7 + layer * 11.5
        sx = 11 if layer == 0 else 13
        for i in range(-6, 7):
            for j in range(-4, 5):
                x = i * sx + (j % 2) * sx / 2 + rng.uniform(-1, 1)
                y = j * sx * 0.88 + rng.uniform(-1, 1)
                if abs(x) > X - 4 or abs(y) > Y - 4:
                    continue
                if layer == 0 and math.hypot(x, y) < 10:
                    continue          # room for the melanocyte
                rr = (5.6, 5.6, 7.2) if layer == 0 else (7.0, 7.0, 6.0)
                cells.append((V((x, y, z)), rr, layer))
    for n, (c, rr, layer) in enumerate(cells):
        km.sphere(c, rr, seg=18, ring=12, rough=0.08, freq=2.5, seed=n)
        if c.y < -rr[1]:
            continue          # in the cut-away front half: no floating nuclei
        kn.sphere(c + V((0, 0, -0.5)), (rr[0] * 0.48, rr[1] * 0.48, rr[2] * 0.42), seg=12, ring=8, seed=n)
        if layer < 2 and rng.random() < 0.85:   # melanin cap over the nucleus, on the sun side
            for k in range(14):
                d = rand_unit(rng); d.z = abs(d.z) + 0.6; d.normalize()
                cp.ico(c + V((d.x * rr[0] * 0.5, d.y * rr[1] * 0.5, rr[2] * 0.42 + d.z * 1.2)), 0.55, 1)
    km.cut([((0, -1, 0), (0, -1, 0))])   # open the front half so the melanocyte in the middle shows
    km.bm.normal_update()
    for f in km.bm.faces:
        f.material_index = 0
    km.solidify(0.4)
    km.obj('keratinocytes', [m_ker, m_kin])
    kn.obj('keratinocyte_nuclei', m_kn)
    cp.obj('melanin_caps', m_cap)
    mc, ms = MB(), MB()
    mc.sphere((0, 0, 6), (7, 6, 5.5), seg=24, ring=16, rough=0.1, freq=2, seed=3)
    nd = []
    for k in range(7):
        a = k * 2 * math.pi / 7 + rng.uniform(-0.2, 0.2)
        pts = [V((0, 0, 7))]
        d = V((math.cos(a), math.sin(a), 0.35)).normalized()
        for i in range(12):
            d = (d + V((0, 0, 0.05)) + rand_unit(rng) * 0.25).normalized()
            pts.append(pts[-1] + d * 3.4)
        mc.sweep(catmull(pts, 3), lambda t: 1.6 - 1.2 * t, seg=7)
        for q in pts[2::2]:
            ms.sphere(q + jitter(rng, 0.6), (0.6, 0.35, 0.35), rot=rot_to((1, 0, 0), rand_unit(rng)), seg=8, ring=5)
    for k in range(60):
        q = V((0, 0, 6)) + V((rng.uniform(-5, 5), rng.uniform(-4, 4), rng.uniform(-3.5, 3.5)))
        ms.sphere(q, (0.6, 0.35, 0.35), rot=rot_to((1, 0, 0), rand_unit(rng)), seg=8, ring=5)
    mc.obj('melanocyte', m_mel)
    ms.obj('melanosomes', m_ms)
    bb = MB()
    slab(bb, lambda x, y: -0.6, lambda x, y: 0.4, -X, X, -Y, Y, 12, 8)
    bb.obj('basement_membrane', m_bm)
    dm = MB()
    slab(dm, lambda x, y: -22, lambda x, y: -0.6, -X, X, -Y, Y, 6, 4)
    dm.obj('dermis', m_der, smooth=False)
    rotate_all(rx=-18)
    return [Lab('Melanocyte (pigment cell)', 'melanocyte', dir=(0.3, -1, 0.2)),
            Lab('Dendrites hand out pigment', 'melanocyte', near=(25, -15, 20)),
            Lab('Melanosomes (melanin packets)', 'melanosomes', near=(-12, -14, 18)),
            Lab('Melanin cap shields the nucleus', 'melanin_caps', near=(-30, -40, 20)),
            Lab('Keratinocytes', 'keratinocytes', dir=(-1, -0.4, 0.7)),
            Lab('Basement membrane', 'basement_membrane', dir=(1, -0.6, -0.3))]


# =====================================================================================================
O = {}
O['cartilage'] = dict(id='cartilage', level='tissue', title='Hyaline cartilage', size='~0.3 mm wide block', scale_m=0.3e-3,
    summary='Cartilage is a firm, slightly springy tissue with no blood vessels. Its cells, chondrocytes, sit in small spaces called lacunae, '
            'often in pairs or small groups that came from one parent cell. Around them is a matrix of fine collagen fibres in a gel that holds a lot of water, '
            'so it resists squeezing. Hyaline cartilage covers the ends of bones in joints and forms the rings of the windpipe and the cartilage of the ribs and nose. '
            'Nutrients reach the cells only by soaking in, from the perichondrium on the surface or from the joint fluid, so damaged cartilage heals slowly.',
    facts=[['~65–80%', 'of hyaline cartilage is water'], ['0', 'blood vessels inside it'], ['~1–5%', 'of its volume is cells'], ['2–4 mm', 'thickness of the cartilage on the end of the thigh bone at the knee']],
    parts=[('matrix', 'Matrix'), ('territorial_matrix', 'Territorial matrix (around each group)'), ('chondrocytes', 'Chondrocytes'),
           ('chondrocyte_nuclei', 'Chondrocyte nuclei'), ('perichondrium', 'Perichondrium'), ('fibroblasts', 'Fibroblasts of the perichondrium')],
    parent='ribcage', children=['collagen', 'cell'], anim='spin')
O['adipose'] = dict(id='adipose', level='tissue', title='Fat tissue (white adipose tissue)', size='~0.35 mm wide block', scale_m=0.36e-3,
    summary='White fat stores energy. Each fat cell, an adipocyte, is filled almost completely by one big droplet of fat (triglycerides), '
            'which pushes the nucleus and a thin rim of cytoplasm against the cell membrane. The cells are among the largest in the body and are packed together with capillaries '
            'and fine supporting fibres between them. Fat also cushions organs, keeps heat in and releases hormones such as leptin, which signals how much energy is stored.',
    facts=[['~50–150 µm', 'across a typical fat cell'], ['~90%', 'of a fat cell\'s volume is its fat droplet'], ['~9 kcal', 'stored in each gram of fat, about twice as much as in carbohydrate'],
           ['~10%', 'of the body\'s fat cells are replaced each year']],
    parts=[('lipid_droplets', 'Fat (lipid) droplets'), ('cell_membranes', 'Cell membranes'), ('nuclei', 'Nuclei'), ('capillaries', 'Capillaries'),
           ('reticular_fibres', 'Reticular fibres')],
    parent='body', children=['triglyceride', 'cell'], anim='spin')
O['smooth_muscle'] = dict(id='smooth_muscle', level='tissue', title='Smooth muscle', size='cells ~0.15–0.2 mm long, ~5–8 µm wide', scale_m=0.32e-3,
    summary='Smooth muscle works without our thinking about it. It lines the walls of the stomach and intestines, blood vessels, the airways and the bladder. '
            'Its cells are long spindles with one nucleus in the middle and no stripes, because their actin and myosin filaments are not lined up in sarcomeres. '
            'Instead the actin is anchored to dense bodies scattered through the cell, so when the filaments slide the whole cell shortens and twists. '
            'It contracts slowly but can stay contracted for a long time using little energy.',
    facts=[['~5–8 µm', 'width of a smooth muscle cell'], ['1', 'nucleus per cell, in the middle'], ['seconds', 'a contraction can take, compared with milliseconds for skeletal muscle'],
           ['~300×', 'less energy than skeletal muscle to hold the same force']],
    parts=[('smooth_muscle_cells', 'Smooth muscle cells'), ('nuclei', 'Nuclei'), ('dense_bodies', 'Dense bodies'), ('capillary', 'Capillary'),
           ('endomysium', 'Connective tissue')],
    parent='stomach', children=['actin', 'myosin', 'cell'], anim='spin')
O['tendon'] = dict(id='tendon', level='tissue', title='Tendon', size='a ~0.3 mm bundle of a tendon', scale_m=0.32e-3,
    summary='Tendons tie muscles to bones. They are made almost entirely of collagen fibres lying side by side along the line of pull, grouped into fascicles that are wrapped in thin '
            'connective tissue (endotenon) and the whole tendon in an outer sheath (epitenon). Relaxed, the fibres have a small wave, the crimp, that straightens out first when the muscle pulls. '
            'Long, flat tendon cells (tenocytes) sit in rows between the fibres and slowly maintain them. Tendons have few blood vessels, so they heal slowly.',
    facts=[['~1,000 kg', 'per square centimetre: about what a tendon can bear before it breaks'], ['~4–8%', 'stretch a tendon can take before damage'],
           ['~1 year', 'for a badly injured tendon to regain most of its strength'], ['~85%', 'of the dry weight of a tendon is collagen']],
    parts=[('collagen_fibres', 'Collagen fibres'), ('endotenon', 'Endotenon (around each fascicle)'), ('tenocytes', 'Tenocytes'),
           ('epitenon', 'Epitenon (outer sheath)'), ('blood_vessels', 'Blood vessels')],
    parent='leg', children=['collagen', 'cell'], anim='spin')
O['nerve'] = dict(id='nerve', level='tissue', title='Nerve (cross-section)', size='~0.2 mm across: a small nerve', scale_m=0.2e-3,
    summary='A nerve is a cable of many axons, the long fibres of nerve cells, carrying signals between the spinal cord or brain and the body. '
            'Most large axons are wrapped in myelin made by Schwann cells, which insulates them so signals jump from one gap in the myelin (a node of Ranvier) to the next. '
            'Axons are grouped into fascicles, each wrapped in perineurium, and the whole nerve is held in a tough outer epineurium with its own blood vessels and fat.',
    facts=[['~120 m/s', 'top speed of a signal along a thick myelinated axon'], ['~1 m/s', 'along a thin unmyelinated one'],
           ['~1 mm', 'between two nodes of Ranvier on a large axon'], ['~1 mm a day', 'roughly how fast a cut axon can regrow']],
    parts=[('axons', 'Axons'), ('myelin_sheaths', 'Myelin sheaths'), ('unmyelinated_axons', 'Unmyelinated axons'), ('schwann_cell_nuclei', 'Schwann cell nuclei'),
           ('perineurium', 'Perineurium'), ('epineurium', 'Epineurium'), ('blood_vessels', 'Blood vessels'), ('fat_cells', 'Fat cells')],
    parent='arm', children=['neuron', 'na_k_pump', 'k_channel'], anim='spin')
O['hair_follicle'] = dict(id='hair_follicle', level='tissue', title='Hair follicle and sweat gland', size='~1.2 mm deep piece of scalp skin', scale_m=1.3e-3,
    summary='A hair grows from a follicle, a pocket of skin that reaches down into the dermis. At its base, the bulb, fast-dividing cells around a dermal papilla full of blood vessels '
            'make the hair, which hardens with keratin as it is pushed up. A sebaceous gland empties oil into the follicle, and a tiny arrector pili muscle can pull the hair upright '
            '(goosebumps). Nearby, a coiled sweat gland deep in the skin sends sweat up a spiral duct to a pore on the surface.',
    facts=[['~100,000', 'hair follicles on the scalp'], ['~1 cm', 'a scalp hair grows in a month'], ['2–7 years', 'a scalp hair keeps growing before it rests and falls out'],
           ['~2–4 million', 'sweat glands in the skin']],
    parts=[('epidermis', 'Epidermis'), ('dermis', 'Dermis'), ('hair_shaft', 'Hair shaft'), ('root_sheath', 'Root sheath'), ('hair_bulb', 'Hair bulb'),
           ('dermal_papilla', 'Dermal papilla'), ('sebaceous_gland', 'Sebaceous gland'), ('arrector_pili', 'Arrector pili muscle'), ('sweat_gland', 'Sweat gland'),
           ('blood_vessels', 'Blood vessels'), ('nerve_endings', 'Nerve endings')],
    parent='skin', children=['keratin', 'melanocyte', 'cell'], anim='spin')
O['osteocyte'] = dict(id='osteocyte', level='cell', title='Osteocyte (bone cell)', size='cell body ~20 µm long', scale_m=0.11e-3,
    summary='Osteocytes are bone-building cells that have walled themselves in. Each sits in a small space, a lacuna, inside hard mineralised bone, and sends out dozens of long, thin processes '
            'through tiny channels (canaliculi) to touch its neighbours and reach the blood vessel in the central canal. Together they form a network that senses how the bone is being loaded '
            'and signals other cells to add bone where it is needed and remove it where it is not.',
    facts=[['~42 billion', 'osteocytes in an adult skeleton'], ['~50', 'processes from one osteocyte'], ['~90–95%', 'of the cells in bone are osteocytes'],
           ['decades', 'an osteocyte can live']],
    parts=[('bone_matrix', 'Bone matrix'), ('lamellae', 'Lamellae (bone layers)'), ('lacunae', 'Lacunae'), ('osteocytes', 'Osteocytes'), ('nuclei', 'Nuclei'),
           ('dendrites', 'Processes'), ('canaliculi', 'Canaliculi'), ('central_canal', 'Central canal (blood vessel)')],
    parent='bone', children=['collagen', 'cell'], anim='spin')
O['melanocyte'] = dict(id='melanocyte', level='cell', title='Melanocyte (pigment cell)', size='~7 µm cell body, dendrites ~40 µm', scale_m=0.12e-3,
    summary='Melanocytes give skin and hair their colour. They sit in the deepest layer of the epidermis, about one for every ten basal cells, and make the pigment melanin inside small packets '
            'called melanosomes. Through long branches (dendrites) each melanocyte hands melanosomes to about 36 keratinocytes around it, which gather them as a cap over the sunny side of their '
            'nucleus to shield the DNA from ultraviolet light. Darker skin has about the same number of melanocytes as lighter skin; they just make more, larger melanosomes.',
    facts=[['~1 in 10', 'cells in the basal layer of the epidermis is a melanocyte'], ['~36', 'keratinocytes supplied by one melanocyte'],
           ['about the same', 'number of melanocytes in light and dark skin'], ['2', 'kinds of melanin: brown-black eumelanin and red-yellow pheomelanin']],
    parts=[('melanocyte', 'Melanocyte'), ('melanosomes', 'Melanosomes'), ('keratinocytes', 'Keratinocytes'), ('keratinocyte_nuclei', 'Keratinocyte nuclei'),
           ('melanin_caps', 'Melanin caps'), ('basement_membrane', 'Basement membrane'), ('dermis', 'Dermis')],
    parent='skin', children=['cell', 'dna'], anim='spin')
O['sperm'] = dict(id='sperm', level='cell', title='Sperm cell', size='~55 µm long; head ~5 µm', scale_m=55e-6,
    summary='A sperm cell is built to deliver one set of the father\'s chromosomes to an egg. Its flat head is almost all tightly packed DNA, capped by the acrosome, a bag of enzymes that '
            'helps it get through the coat around the egg. The midpiece is wrapped in a spiral of mitochondria that make ATP to power the long tail, which beats with a whip-like wave to swim.',
    facts=[['~55 µm', 'total length, most of it tail'], ['23', 'chromosomes: half a set'], ['~3 mm a minute', 'typical swimming speed'],
           ['~64–74 days', 'to make a sperm from start to finish']],
    parts=[('acrosome', 'Acrosome'), ('nucleus', 'Head (nucleus)'), ('neck_centriole', 'Neck and centriole'), ('mitochondrial_sheath', 'Mitochondrial sheath'),
           ('midpiece', 'Midpiece'), ('tail', 'Tail (flagellum)')],
    parent='male_reproductive', children=['mitochondrion', 'atp', 'dna'], anim='spin')
O['egg'] = dict(id='egg', level='cell', title='Egg cell (oocyte)', size='~0.12 mm across, ~0.2 mm with its coats', scale_m=0.2e-3,
    summary='The human egg is one of the largest cells in the body, just visible to the eye. When released it is surrounded by a clear protein coat, the zona pellucida, '
            'and a cloud of follicle cells, the corona radiata. Its chromosomes wait on a spindle just under the surface, and a small polar body holds the set it has already discarded. '
            'When one sperm gets through, cortical granules under the membrane release their contents and harden the zona so no other sperm can enter.',
    facts=[['~0.1–0.12 mm', 'across, about the width of a hair'], ['~100,000s', 'mitochondria, all passed on to the child'], ['12–24 hours', 'the egg can be fertilised after release'],
           ['~400', 'eggs released in a lifetime, out of 1–2 million present at birth']],
    parts=[('corona_radiata', 'Corona radiata'), ('zona_pellucida', 'Zona pellucida'), ('membrane', 'Cell membrane'), ('cortical_granules', 'Cortical granules'),
           ('mitochondria', 'Mitochondria'), ('meiotic_spindle', 'Meiotic spindle'), ('chromosomes', 'Chromosomes'), ('polar_body', 'Polar body'),
           ('sperm_tail', 'Sperm')],
    parent='body', children=['sperm', 'mitochondrion', 'dna'], anim='spin')

REGISTRY = [(O['cartilage'], build_cartilage), (O['adipose'], build_adipose), (O['smooth_muscle'], build_smooth_muscle),
            (O['tendon'], build_tendon), (O['nerve'], build_nerve), (O['hair_follicle'], build_hair_follicle),
            (O['osteocyte'], build_osteocyte), (O['melanocyte'], build_melanocyte), (O['sperm'], build_sperm), (O['egg'], build_egg)]

if __name__ == '__main__':
    run(REGISTRY)
