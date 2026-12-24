// Eight molecules at work, each on its own model.
//   water       hydrogen bonds between neighbours break and re-form about every picosecond; the molecules
//               rock in place (shown slowed ~10¹² times).
//   glucose     dissolving: water molecules cling to its five –OH groups by hydrogen bonds and swap often.
//   atp         the energy coin: water splits off the last phosphate (ATP → ADP + Pi), releasing ~30 kJ/mol;
//               ATP synthase joins it back on. Each of us recycles about our own weight of ATP a day.
//   dna         transcription: RNA polymerase opens ~14 base pairs at a time, reads one strand and builds a
//               matching mRNA, ~40 bases a second.
//   nucleosome  acetyl groups added to the histones loosen their grip, so the DNA wrapped around them can be
//               read; removing them packs it tight again.
//   actin       a filament grows: ATP-actin subunits join the barbed end, each turned ~167° and 2.75 nm on
//               from the last; inside the filament their ATP is split to ADP.
//   collagen    molecules line up side by side, each shifted a quarter of its length (67 nm), and are
//               cross-linked into a fibril: the 67 nm bands seen in tendons.
//   antibody    the two arms catch two copies of a germ's antigen; the stem (Fc) then flags the germ to
//               phagocytes and complement.
import { smooth, centroid, window01, blobGeometry } from './kit.js';
import { N_ } from '../i18n/index.js';

const ext = (pts, f) => pts.reduce((a, p) => (f(p) > f(a) ? p : a));
const visibleMeshes = k => k.all.filter(m => m.visible && !m.userData.keep);
// all of the model's meshes moved together by one matrix (to make room for copies of it)
function rigAll(k) { const rs = visibleMeshes(k).map(m => k.rig(m)); return D => { for (const r of rs) r.set(D); }; }
// a copy of the whole molecule, placed by a matrix (in model space)
function copyOf(k, meshes, own = null) {
  const g = new k.THREE.Group();
  for (const m of meshes) {
    const c = m.clone(); c.matrixAutoUpdate = false;
    c.matrix.copy(k.rel(m)); if (own && own(m)) c.material = m.material.clone();
    c.raycast = () => {}; g.add(c);
  }
  g.matrixAutoUpdate = false; k.add(g);
  return g;
}

// ---------------------------------------------------------------- water
const water = {
  title: N_('process.water.hydrogen_bonds_flicker'), rate: 1e-12 / 10, period: 1e-12 * 2, timeText: N_('process.water.slowed_billions'),
  setup(k) {
    const { V, THREE } = k;
    const mols = k.find(/water molecules/), hb = k.find(/hydrogen bonds/);
    if (!mols.length) return { update() {} };
    // atoms → molecules: pieces closer than about half the typical neighbour gap belong together
    const atoms = mols.flatMap(m => k.split(m)), cs = atoms.map(a => a.position.clone());
    const nn = cs.map((c, i) => cs.reduce((d, q, j) => (j !== i ? Math.min(d, c.distanceTo(q)) : d), Infinity));
    const lim = [...nn].sort((a, b) => a - b)[Math.floor(nn.length / 2)] * 1.6;
    const grp = cs.map((_, i) => i);
    const root = i => (grp[i] === i ? i : (grp[i] = root(grp[i])));
    for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) if (cs[i].distanceTo(cs[j]) < lim) grp[root(i)] = root(j);
    const groups = new Map(); atoms.forEach((a, i) => { const r = root(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(a); });
    const R = k.rng(2);
    const wm = [...groups.values()].map(list => ({ list, c: centroid(list.map(a => a.position)), home: list.map(a => ({ p: a.position.clone(), q: a.quaternion.clone() })), ax: V(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), ph: R() * 6, f: 0.7 + 0.6 * R() }));
    const bonds = hb.flatMap(m => k.split(m)).map(b => ({ b, s0: b.scale.clone(), ph: R(), on: 0.5 + 0.4 * R() }));
    const Q = new THREE.Quaternion();
    return {
      update(p, T) {
        const t = T / 1e-12;   // picoseconds
        for (const w of wm) {
          Q.setFromAxisAngle(w.ax, 0.25 * Math.sin(t * 2 * Math.PI * w.f + w.ph));
          w.list.forEach((a, i) => { a.position.copy(w.home[i].p).sub(w.c).applyQuaternion(Q).add(w.c); a.quaternion.copy(Q).multiply(w.home[i].q); });
        }
        // each bond lives for about a picosecond, then breaks and another forms
        for (const b of bonds) { const x = (t * 0.7 + b.ph) % 1, s = x < b.on ? 1 : 0.001; b.b.scale.copy(b.s0).multiplyScalar(s); }
      },
      readout: {
        key: [{ label: N_('process.water.hydrogen_bond'), color: '#9ad0ff' }],
        note: N_('process.water.bond_lasts_1_ps'),
        status: () => N_('process.water.bonds_break_and_form'),
      },
    };
  },
};

// ---------------------------------------------------------------- glucose
const glucose = {
  title: N_('process.glucose.dissolving_in_water'), rate: 1e-12 / 10, period: 1e-12 * 3, timeText: N_('process.water.slowed_billions'),
  setup(k) {
    const { V, THREE } = k;
    const oh = k.find(/hydroxyl/), ring = k.find(/carbon ring/);
    if (!oh.length) return { update() {} };
    const parts = k.components(oh[0]).map(q => q.center.clone().applyMatrix4(k.rel(oh[0])));
    const all = k.pts(visibleMeshes(k), 3000), c = centroid(all), size = k.size(visibleMeshes(k)), R = k.rng(5);
    // the oxygens of the –OH groups: the pieces farthest out
    const sites = parts.sort((a, b) => b.distanceTo(c) - a.distanceTo(c)).slice(0, 5);
    const N = 10, O = k.swarm(N, new THREE.SphereGeometry(size * 0.03, 14, 10), 0xff4d4d, { emissive: 0.3 });
    const H = k.swarm(N * 2, new THREE.SphereGeometry(size * 0.018, 12, 8), 0xf2f2f2, { emissive: 0.2 });
    const ws = Array.from({ length: N }, (_, i) => ({ s: sites[i % sites.length], d: V(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), ph: R(), ax: V(R() - 0.5, R() - 0.5, R() - 0.5).normalize() }));
    const rigs = visibleMeshes(k).map(m => k.rig(m)), D = new THREE.Matrix4(), P = V(), Q = new THREE.Quaternion(), hA = V(), hB = V();
    const uo = oh.map(m => k.glow(m));
    return {
      update(p, T) {
        const t = T / 1e-12;
        k.rotAbout(c, V(0.3, 1, 0.2).normalize(), 0.05 * Math.sin(t * 3), D); for (const r of rigs) r.set(D);
        let bound = 0;
        ws.forEach((w, i) => {
          const x = (t * 0.45 + w.ph) % 1, near = window01(x, 0.15, 0.7, 0.12); bound += near;
          // out in the bulk water, then held ~2.8 Å from an –OH oxygen by a hydrogen bond
          const out = w.s.clone().sub(c).normalize().add(w.d.clone().multiplyScalar(0.6)).normalize();
          P.copy(w.s).addScaledVector(out, size * (0.09 + 0.3 * (1 - near)));
          Q.setFromAxisAngle(w.ax, t * 2 + i);
          O.set(i, P);
          hA.set(size * 0.035, size * 0.025, 0).applyQuaternion(Q).add(P); hB.set(-size * 0.035, size * 0.025, 0).applyQuaternion(Q).add(P);
          H.set(2 * i, hA); H.set(2 * i + 1, hB);
        });
        O.commit(); H.commit();
        for (const u of uo) u.uFlat.value.setRGB(0.15, 0.3, 0.5).multiplyScalar(0.4 * bound / N);
      },
      readout: {
        key: [{ label: N_('process.glucose.water_molecule'), color: '#ff4d4d' }],
        status: () => N_('process.glucose.water_clings_to_oh'),
      },
    };
  },
};

// ---------------------------------------------------------------- ATP
const atp = {
  title: N_('process.atp.spending_and_remaking'), rate: 1, period: 8, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const ph = k.find(/phosphates/);
    if (!ph.length) return { update() {} };
    const pieces = ph.flatMap(m => k.split(m)), size = k.size(pieces.concat(visibleMeshes(k)));
    const xs = pieces.map(q => q.position.x), x0 = Math.min(...xs), x1 = Math.max(...xs);
    const gamma = pieces.filter(q => q.position.x > x1 - (x1 - x0) * 0.3).map(q => ({ m: q, home: q.position.clone() }));
    for (const g of gamma) g.m.material = g.m.material.clone();   // its own material, so only the last phosphate glows
    const out = V(1, 0.15, 0).normalize(), gc = centroid(gamma.map(g => g.home));
    const wO = k.swarm(1, new THREE.SphereGeometry(size * 0.04, 14, 10), 0xff4d4d, { emissive: 0.3 }), wH = k.swarm(2, new THREE.SphereGeometry(size * 0.025, 10, 8), 0xf2f2f2);
    const NE = 40, en = k.swarm(NE, new THREE.SphereGeometry(size * 0.012, 6, 4), 0xffd23f, { emissive: 1.4 }), R = k.rng(3);
    const es = Array.from({ length: NE }, () => V(R() - 0.5, R() - 0.5, R() - 0.5).normalize());
    const ug = gamma.map(g => k.glow(g.m)), P = V();
    return {
      update(p) {
        const come = smooth(p / 0.2), split = smooth((p - 0.22) / 0.12), back = smooth((p - 0.65) / 0.2);
        const off = size * 0.13 * split * (1 - back);
        for (const g of gamma) g.m.position.copy(g.home).addScaledVector(out, off);
        for (const u of ug) u.uFlat.value.setRGB(0.6, 0.45, 0.05).multiplyScalar(window01(p, 0.2, 0.32, 0.03));
        // a water molecule comes in to the last phosphate's bond and is used up splitting it
        if (p < 0.3) { P.copy(gc).add(V(0, size * (0.5 - 0.35 * come), size * 0.1)); wO.set(0, P, 1 - smooth((p - 0.24) / 0.06)); wH.set(0, P.clone().add(V(size * 0.05, size * 0.04, 0))); wH.set(1, P.clone().add(V(-size * 0.05, size * 0.04, 0))); }
        else { wO.hide(0); wH.hide(0); wH.hide(1); }
        if (p > 0.85) { wO.hide(0); }
        wO.commit(); wH.commit();
        const burst = (p - 0.25) / 0.25;
        es.forEach((d, i) => { if (burst < 0 || burst > 1) en.hide(i); else en.set(i, P.copy(gc).addScaledVector(out, size * 0.08).addScaledVector(d, size * 0.3 * burst), 1 - burst); });
        en.commit();
      },
      readout: {
        key: [{ label: N_('process.atp.energy_released'), color: '#ffd23f' }, { label: N_('process.glucose.water_molecule'), color: '#ff4d4d' }],
        note: N_('process.atp.own_weight_a_day'),
        status: p => p < 0.22 ? N_('process.atp.water_attacks_last_phosphate') : p < 0.65 ? N_('process.atp.adp_plus_pi_energy') : N_('process.atp.synthase_rejoins'),
      },
    };
  },
};

// ---------------------------------------------------------------- DNA
const dna = {
  title: N_('process.dna.transcription'), rate: 1, period: 10, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const bases = k.find(/base [ACGT]/), bb = k.find(/backbone/);
    if (!bases.length) return { update() {} };
    const pts = k.pts([...bases, ...bb], 4000), { center: c, axes } = k.pca(pts), ax = axes[0].dir.clone();
    if (ax.y < 0) ax.negate();
    let s0 = Infinity, s1 = -Infinity; for (const q of pts) { const s = q.clone().sub(c).dot(ax); s0 = Math.min(s0, s); s1 = Math.max(s1, s); }
    const A = c.clone().addScaledVector(ax, s0), B = c.clone().addScaledVector(ax, s1), path = new k.Path([A, B]), size = k.size([...bases, ...bb]);
    const ub = bases.map(m => { k.bindPath(m, path); const u = k.glow(m, { wave: true }); u.uGlowCol.value.set('#ffffff'); u.uWidth.value = 0.09; return u; });
    // RNA polymerase: a large enzyme clamped around the DNA, see-through so the bubble it opens shows
    const pol = new THREE.Mesh(blobGeometry(size * 0.2, { seed: 7 }), new THREE.MeshStandardMaterial({ color: 0x8e5cff, transparent: true, opacity: 0.42, depthWrite: false, roughness: 0.7 }));
    pol.scale.set(1, 0.8, 1); pol.renderOrder = 4; k.add(pol);
    // the new mRNA peels off behind it
    const NR = 60, rna = k.swarm(NR, new THREE.SphereGeometry(size * 0.018, 8, 6), 0xff8a2a, { emissive: 0.8 });
    const side = axes[1].dir.clone(), P = V();
    return {
      update(p, T) {
        const u = 0.05 + 0.9 * smooth(p / 0.95);
        for (const g of ub) { g.uFront.value = u; g.uGlow.value = 1.4; }
        path.at(u, pol.position);
        const len = Math.floor(NR * (u - 0.05) / 0.9);
        for (let i = 0; i < NR; i++) {
          if (i >= len || p > 0.97) { rna.hide(i); continue; }
          const back = (len - i) * (path.len * 0.9 / NR);   // a base laid down every step, trailing behind
          P.copy(pol.position).addScaledVector(ax, -Math.min(back, size * 0.15)).addScaledVector(side, size * (0.12 + Math.max(0, back - size * 0.15) * 0.9 / size * 0.5));
          P.addScaledVector(ax, -Math.max(0, back - size * 0.15) * 0.6);
          P.add(V(Math.sin(i * 0.9 + T), Math.cos(i * 0.7), Math.sin(i * 1.3)).multiplyScalar(size * 0.015));
          rna.set(i, P);
        }
        rna.commit();
      },
      readout: {
        key: [{ label: N_('process.dna.rna_polymerase'), color: '#8e5cff' }, { label: N_('process.cell.mrna'), color: '#ff8a2a' }],
        note: N_('process.dna.40_bases_a_second'),
        status: p => p < 0.1 ? N_('process.dna.polymerase_opens_helix') : p < 0.9 ? N_('process.dna.reads_one_strand_builds_mrna') : N_('process.dna.mrna_leaves_to_ribosomes'),
      },
    };
  },
};

// ---------------------------------------------------------------- nucleosome
const nucleosome = {
  title: N_('process.nucleosome.loosening_to_read'), rate: 1, period: 10, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const dnaM = k.find(/dna/), his = k.all.filter(m => /^H[234]/.test(m.name) && m.visible);
    if (!dnaM.length || !his.length) return { update() {} };
    const hP = k.pts(his, 3000), c = centroid(hP), size = k.size([...dnaM, ...his]), R = k.rng(4);
    // the tails: the histone points farthest from the core
    const tails = [...hP].sort((a, b) => b.distanceTo(c) - a.distanceTo(c)).filter((_, i) => i % 7 === 0).slice(0, 16);
    const rd = dnaM.map(m => k.rig(m)), D = new THREE.Matrix4();
    const ac = k.swarm(16, new THREE.TetrahedronGeometry(size * 0.035, 0), 0x46d0a0, { emissive: 0.9 });
    const as = tails.map(t => ({ t, from: t.clone().sub(c).setLength(size * 0.9).add(c), d: R() * 0.2 }));
    const uh = his.map(m => k.glow(m)), P = V();
    return {
      update(p, T) {
        const on = smooth((p - 0.1) / 0.25) * (1 - smooth((p - 0.7) / 0.2));
        as.forEach((a, i) => { const t = smooth((p - 0.05 - a.d) / 0.15), off = smooth((p - 0.7 - a.d * 0.5) / 0.15); ac.set(i, P.copy(a.from).lerp(a.t, t).lerp(a.from, off), p > 0.98 ? 0 : 1); });
        ac.commit();
        // the DNA loosens: it lifts away from the core a little and wobbles
        const s = 1 + 0.12 * on + 0.01 * Math.sin(T * 6) * on;
        k.scaleAbout(c, s, s, s, D); for (const r of rd) r.set(D);
        for (const u of uh) u.uFlat.value.setRGB(0.05, 0.35, 0.25).multiplyScalar(0.5 * on);
      },
      readout: {
        key: [{ label: N_('process.nucleosome.acetyl_group'), color: '#46d0a0' }],
        status: p => p < 0.3 ? N_('process.nucleosome.enzymes_add_acetyl') : p < 0.7 ? N_('process.nucleosome.dna_loosens_readable') : N_('process.nucleosome.acetyl_removed_packs'),
      },
    };
  },
};

// ---------------------------------------------------------------- actin filament
const actin = {
  title: N_('process.actin.filament_grows'), rate: 1, period: 12, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const meshes = visibleMeshes(k); if (!meshes.length) return { update() {} };
    const c = k.center(meshes), size = k.size(meshes);
    // real geometry: subunits 5.5 nm wide, each 2.75 nm on and turned −166.6° (two strands twisting slowly)
    const unit = size / 2 / 5.5 * 5.5 * 0.5, rise = unit * 1.0, turn = -166.6 * Math.PI / 180, rad = unit * 0.45, up = V(0, 1, 0);
    const scale = 0.3, S = new THREE.Matrix4().makeScale(scale, scale, scale);
    const place = (n, out) => {
      const R = new THREE.Matrix4().makeRotationAxis(up, n * turn);
      const T = new THREE.Matrix4().makeTranslation(c.x, c.y + (n - 1.5) * rise * scale, c.z);
      return out.copy(T).multiply(S).multiply(R).multiply(new THREE.Matrix4().makeTranslation(rad, 0, 0)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    };
    const own = rigAll(k), M = new THREE.Matrix4(), A = new THREE.Matrix4();
    const isAtp = m => /atp/i.test(m.name);
    const subs = [];
    for (let n = -4; n <= 5; n++) if (n !== 0) subs.push({ n, g: copyOf(k, meshes, isAtp) });
    const adp = new THREE.Color('#c48a3a'), atpC = new THREE.Color('#ffe14d');
    return {
      update(p, T) {
        // subunits −4…0 are already in the filament; 1…5 arrive one after another at the barbed end
        place(0, M); own(M);
        for (const s of subs) {
          const t0 = 0.08 + (s.n - 1) * 0.15, t = s.n <= 0 ? 1 : smooth((p - t0) / 0.12);
          place(s.n, M);
          if (t < 1) { A.makeTranslation(0, unit * 4 * (1 - t), unit * 3 * (1 - t)); M.premultiply(A); }
          s.g.matrix.copy(M); s.g.matrixWorldNeedsUpdate = true;
          s.g.visible = s.n <= 0 || p > t0;
          // ATP is split to ADP a few seconds after joining
          const age = s.n <= 0 ? 1 : smooth((p - t0 - 0.25) / 0.15);
          s.g.traverse(o => { if (o.isMesh && isAtp(o)) o.material.color.copy(atpC).lerp(adp, age); });
        }
      },
      readout: {
        key: [{ label: N_('process.actin.atp_bound'), color: '#ffe14d' }, { label: N_('process.actin.adp_bound'), color: '#c48a3a' }],
        status: p => p < 0.4 ? N_('process.actin.atp_actin_joins_barbed_end') : N_('process.actin.atp_split_to_adp_inside'),
      },
    };
  },
};

// ---------------------------------------------------------------- collagen fibril
const collagen = {
  title: N_('process.collagen.building_a_fibril'), rate: 1, period: 14, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const meshes = visibleMeshes(k); if (!meshes.length) return { update() {} };
    const pts = k.pts(meshes, 3000), c = centroid(pts);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const q of pts) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
    const L = x1 - x0, Dp = L / 4.46, gap = 0.54 * Dp, dy = (y1 - y0) * 1.05, sc = 0.48;
    // rows stacked side by side, each shifted by one D period (quarter stagger); molecules end to end with a gap
    const slots = [];
    for (let r = 0; r < 5; r++) for (let j = -1; j <= 1; j++) slots.push({ r, x: (j * (L + gap) + r * Dp) - Dp * 2, y: (r - 2) * dy });
    const own = rigAll(k), M = new THREE.Matrix4(), S = new THREE.Matrix4().makeScale(sc, sc, sc), A = new THREE.Matrix4();
    const at = (s, out) => out.makeTranslation(c.x + s.x * sc, c.y + s.y * sc, c.z).multiply(S).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    const first = slots.findIndex(s => s.r === 2 && Math.abs(s.x) < L * 0.6);
    const order = slots.map((s, i) => i).filter(i => i !== first);
    const copies = order.map((i, n) => ({ s: slots[i], t0: 0.05 + 0.55 * n / order.length, g: copyOf(k, meshes) }));
    const NX = 24, xl = k.swarm(NX, new THREE.SphereGeometry((y1 - y0) * 0.12 * sc, 8, 6), 0xff5ab4, { emissive: 1 }), R = k.rng(2);
    const xs = Array.from({ length: NX }, () => slots[Math.floor(R() * slots.length)]);
    const P = V();
    return {
      update(p) {
        at(slots[first], M); own(M);
        for (const q of copies) {
          const t = smooth((p - q.t0) / 0.08), gone = smooth((p - 0.93) / 0.05);
          at(q.s, M); A.makeTranslation(0, (y1 - y0) * 1.4 * (1 - t), (y1 - y0) * 1.2 * (1 - t));   // drift in from just above, not past the camera M.premultiply(A);
          q.g.matrix.copy(M); q.g.matrixWorldNeedsUpdate = true; q.g.visible = p > q.t0 && gone < 0.99;
        }
        // lysyl oxidase cross-links the ends of neighbouring molecules, locking the fibril
        const xlOn = window01(p, 0.68, 0.95, 0.04);
        xs.forEach((s, i) => { if (xlOn < 0.05) { xl.hide(i); return; } P.set(c.x + (s.x + (i % 2 ? L / 2 : -L / 2)) * sc, c.y + (s.y + dy / 2) * sc, c.z); xl.set(i, P, xlOn); });
        xl.commit();
      },
      readout: {
        key: [{ label: N_('process.collagen.cross_link'), color: '#ff5ab4' }],
        note: N_('process.collagen.67_nm_bands'),
        status: p => p < 0.65 ? N_('process.collagen.molecules_line_up_quarter') : N_('process.collagen.cross_links_lock'),
      },
    };
  },
};

// ---------------------------------------------------------------- antibody
const antibody = {
  title: N_('process.antibody.catching_a_germ'), rate: 1, period: 10, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const l1 = k.find(/light 1/), l2 = k.find(/light 2/), hv = k.find(/heavy/), gl = k.find(/glycans/);
    if (!l1.length || !l2.length) return { update() {} };
    const all = visibleMeshes(k), c = k.center(all), size = k.size(all);
    const tip = ms => ext(k.pts(ms, 1500), q => q.clone().sub(c).length() + q.y * 0.5);
    const tips = [tip(l1), tip(l2)], fc = ext(k.pts([...hv, ...gl], 2000), q => -q.y);
    const ag = k.swarm(2, new THREE.DodecahedronGeometry(size * 0.06, 1), 0xffd23f, { emissive: 0.5 });
    const rec = new THREE.Mesh(new THREE.CapsuleGeometry(size * 0.05, size * 0.18, 6, 12), new THREE.MeshStandardMaterial({ color: 0x46b4ff, roughness: 0.5 }));
    k.add(rec);
    const rigs = all.map(m => k.rig(m)), D = new THREE.Matrix4(), uf = [...hv, ...gl].map(m => k.glow(m)), P = V(), Q = new THREE.Quaternion();
    return {
      update(p, T) {
        // the hinge lets the whole molecule flex while it waits
        k.rotAbout(c, V(0, 0, 1), 0.06 * Math.sin(T * 1.7), D); for (const r of rigs) r.set(D);
        tips.forEach((t, i) => {
          const at = t.clone().applyMatrix4(D), b = smooth((p - 0.1 - 0.15 * i) / 0.15), out = at.clone().sub(c).normalize();
          Q.setFromAxisAngle(V(0, 1, 0), T * 0.4 + i);
          ag.set(i, P.copy(at).addScaledVector(out, size * (0.05 + 0.6 * (1 - b))), p > 0.97 ? 0 : 1, Q);
        });
        ag.commit();
        const fcOn = smooth((p - 0.5) / 0.15) * (1 - smooth((p - 0.95) / 0.05));
        for (const u of uf) u.uFlat.value.setRGB(0.1, 0.3, 0.5).multiplyScalar(0.5 * fcOn);
        rec.position.copy(fc).applyMatrix4(D).add(V(0, -size * (0.15 + 0.9 * (1 - smooth((p - 0.55) / 0.2))), 0));
        rec.visible = p > 0.5 && p < 0.97;
      },
      readout: {
        key: [{ label: N_('process.lymphocyte.antigen'), color: '#ffd23f' }, { label: N_('process.antibody.immune_cell_receptor'), color: '#46b4ff' }],
        status: p => p < 0.45 ? N_('process.antibody.arms_catch_antigen') : N_('process.antibody.stem_flags_the_germ'),
      },
    };
  },
};

export default { water, glucose, atp, dna, nucleosome, actin, collagen, antibody };
