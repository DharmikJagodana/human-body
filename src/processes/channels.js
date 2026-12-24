// Three membrane machines, each shown on its real structure.
// K⁺ channel (KcsA-type): ions cross the selectivity filter in single file, alternating with water. Each new
//   ion entering from the cavity knocks the row on by one, about 100 million ions a second (Morais-Cabral 2001).
// Aquaporin-1: water molecules in single file through each of the 4 pores, about 3 billion a second per pore.
//   In the middle (the NPA motif) each water flips over, which stops protons hopping through (Murata 2000).
// Na⁺/K⁺ pump: per ATP, 3 Na⁺ out and 2 K⁺ in (the Post–Albers cycle), about 100 cycles a second.
import { centroid, smooth, pca, clamp01 } from './kit.js';
import { N_, t } from '../i18n/index.js';

const K_COL = 0x9d8fff, NA_COL = 0xffb347;

// the membrane normal, the protein's centre, and which way is the cell's inside
function frame(k, protein, insideHint) {
  const mem = k.find(/membrane/), ax = pca(k.pts(mem.length ? mem : protein, 4000)).axes[2].dir.clone();
  const c = k.center(protein);
  if (insideHint && insideHint.clone().sub(c).dot(ax) < 0) ax.negate();   // ax now points into the cell
  return { ax, c, mem };
}
const lateral = ax => { const t = Math.abs(ax.x) < 0.9 ? ax.clone().set(1, 0, 0) : ax.clone().set(0, 1, 0); return t.cross(ax).normalize(); };

// ---------------------------------------------------------------- K⁺ channel
const kChannel = {
  title: N_('process.channels.k_ions_in_single_file'), rate: 1e-8, period: 1e-8,
  setup(k) {
    const { V, THREE } = k;
    const subs = k.find(/subunit/), ions = k.one(/k ions/);
    if (!subs.length) return { update() {} };
    const ax = pca(k.pts(subs, 4000)).axes[0].dir.clone(), c = k.center(subs), H = k.size(subs) * 0.5;
    const comps = ions ? k.components(ions).map(q => q.center.clone().applyMatrix4(k.rel(ions))) : [];
    // the filter sits toward the outside of the cell: orient ax to point outward
    if (comps.length && centroid(comps).sub(c).dot(ax) < 0) ax.negate();
    const s = comps.map(p => p.clone().sub(c).dot(ax)).sort((a, b) => a - b);
    const d = s.length > 1 ? (s.at(-1) - s[0]) / (s.length - 1) : H * 0.09;   // ion spacing in the filter (ion, water, ion…)
    const f0 = s.length ? s[0] : H * 0.3, f1 = f0 + d * 2;                     // the filter: ions sit here in the knock-on
    if (ions) { ions.visible = false; k.onDispose(() => { ions.visible = true; }); }
    for (const m of subs) k.opacity(m, 0.36);
    for (const m of k.find(/membrane/)) k.opacity(m, 0.35);
    const path = new k.Path([c.clone().addScaledVector(ax, -H), c.clone().addScaledVector(ax, H)]);
    const us = subs.map(m => { k.bindPath(m, path); const u = k.glow(m, { wave: true }); u.uGlowCol.value.set('#9d8fff'); u.uWidth.value = 0.06; return u; });
    const r = (ions ? k.size([ions]) / Math.max(3, comps.length) : H * 0.05) * 0.42;
    const N = 14, sw = k.swarm(N, new THREE.SphereGeometry(r, 16, 12), K_COL, { emissive: 0.7 });
    const side = lateral(ax), side2 = ax.clone().cross(side), R = k.rng(7);
    const jit = Array.from({ length: N }, () => [R() - 0.5, R() - 0.5]);
    const P = V();
    const hop = p => smooth((p - 0.35) / 0.25);   // the whole row shifts by one ion during each knock-on
    return {
      update(p, T) {
        const n = Math.floor(T / 1e-8);
        for (let i = 0; i < N; i++) {
          // ion i: slot (i - 6) relative to the lowest filter ion, moving up one slot per cycle
          const slot = i - 7 + hop(p), sAx = f0 + slot * d;
          const out = Math.max(0, sAx - f1) / H, inn = Math.max(0, f0 - d - sAx) / H;   // how far into the solution
          const spread = (out + inn) * H * 1.1;
          const j = jit[(i + n) % N];
          P.copy(c).addScaledVector(ax, sAx).addScaledVector(side, j[0] * spread).addScaledVector(side2, j[1] * spread);
          const fade = 1 - smooth((Math.max(out, inn) - 0.55) / 0.35);
          if (fade <= 0.01) sw.hide(i); else sw.set(i, P, fade);
        }
        sw.commit();
        const g = Math.exp(-(((p - 0.47) / 0.12) ** 2));
        for (const u of us) { u.uFront.value = clamp01(0.5 + (f0 + d) / (2 * H)); u.uGlow.value = 0.25 + 0.6 * g; }
      },
      readout: {
        windows: { 1: [0.3, 0.65] },
        key: [{ label: N_('process.key.potassium'), color: '#9d8fff' }],
        note: N_('process.channels.about_100_million_ions_second'),
        status: p => (p > 0.3 && p < 0.65 ? N_('process.channels.new_k_enters_filter_cavity')
          : N_('process.channels.k_ions_sit_in_narrow')),
      },
    };
  },
};

// ---------------------------------------------------------------- aquaporin
const aquaporin = {
  title: N_('process.channels.water_through_aquaporin'), rate: 1e-9, period: 1e-8,
  setup(k) {
    const { V, THREE } = k;
    const mons = k.find(/aqp1/);
    if (!mons.length) return { update() {} };
    const { ax } = frame(k, mons);
    for (const m of mons) k.opacity(m, 0.55);
    for (const m of k.find(/membrane/)) k.opacity(m, 0.35);
    const H = k.size(mons) * 0.42, NW = 30, d = (2 * H) / NW, r = d * 0.36;
    const pores = mons.map(m => k.center(m));
    const n = pores.length * NW;
    const O = k.swarm(n, new THREE.SphereGeometry(r, 12, 10), 0xff5a5a, { emissive: 0.5 });
    const Hs = k.swarm(n * 2, new THREE.SphereGeometry(r * 0.6, 8, 6), 0xf4f1ff, { emissive: 0.4 });
    const side = lateral(ax), side2 = ax.clone().cross(side), R = k.rng(3);
    const jit = Array.from({ length: n }, () => [R() - 0.5, R() - 0.5]);
    const P = V(), Q = V();
    const pore = H * 0.45;   // the single-file stretch
    return {
      update(p) {
        let idx = 0;
        pores.forEach(pc => {
          for (let i = 0; i < NW; i++, idx++) {
            const u = ((i + p * NW) % NW) / NW, sAx = -H + u * 2 * H;   // from outside (−) to inside (+)
            const free = Math.max(0, Math.abs(sAx) - pore) / (H - pore);
            const j = jit[idx], spread = free * H * 0.9;
            P.copy(pc).addScaledVector(ax, sAx).addScaledVector(side, j[0] * spread).addScaledVector(side2, j[1] * spread);
            const fade = 1 - smooth((free - 0.55) / 0.45);
            if (fade < 0.02) { O.hide(idx); Hs.hide(2 * idx); Hs.hide(2 * idx + 1); continue; }
            O.set(idx, P, fade);
            // the hydrogens point away from the middle of the pore: each water flips over at the centre
            const sg = Math.abs(sAx) < pore ? Math.sign(sAx) || 1 : (j[0] > 0 ? 1 : -1), tilt = free > 0 ? 0.6 : 0.8;
            for (const s of [1, -1]) Hs.set(2 * idx + (s > 0 ? 0 : 1), Q.copy(P).addScaledVector(side, s * r * 1.1).addScaledVector(ax, sg * r * tilt * 1.3), fade);
          }
        });
        O.commit(); Hs.commit();
      },
      readout: {
        key: [{ label: N_('process.key.water'), color: '#ff5a5a' }],
        note: N_('process.channels.about_3_billion_water_molecules'),
        status: () => N_('process.channels.water_crosses_single_file_through'),
      },
    };
  },
};

// ---------------------------------------------------------------- Na⁺/K⁺ pump
const NA_B = p => (p < 0.03 ? 0 : p < 0.17 ? 3 * smooth((p - 0.03) / 0.14) : p < 0.36 ? 3 : p < 0.5 ? 3 * (1 - smooth((p - 0.36) / 0.14)) : 0);
const K_B = p => (p < 0.5 ? 0 : p < 0.62 ? 2 * smooth((p - 0.5) / 0.12) : p < 0.8 ? 2 : p < 0.94 ? 2 * (1 - smooth((p - 0.8) / 0.14)) : 0);
const OPEN = p => (p < 0.25 ? -1 : p < 0.33 ? -1 + 2 * smooth((p - 0.25) / 0.08) : p < 0.72 ? 1 : p < 0.8 ? 1 - 2 * smooth((p - 0.72) / 0.08) : -1);   // −1 open to the inside, +1 to the outside
const STAGE = p => p < 0.17 ? N_('process.channels.3_na_bind_inside_cell')
  : p < 0.25 ? N_('process.channels.atp_hands_phosphate_pump_which')
  : p < 0.36 ? N_('process.channels.pump_flips_face_outside')
  : p < 0.5 ? N_('process.channels.3_na_released_outside_cell')
  : p < 0.62 ? N_('process.channels.2_k_bind_outside')
  : p < 0.67 ? N_('process.channels.phosphate_released_locking_k_in')
  : p < 0.72 ? N_('process.channels.new_atp_binds')   // ATP binding drives the flip back and K⁺ release (Post-Albers cycle)
  : p < 0.8 ? N_('process.channels.pump_flips_back_face_inside')
  : N_('process.channels.2_k_released_inside_cell');

const pump = {
  title: N_('process.channels.sodium_potassium_pump'), rate: 1 / 800, period: 0.01,
  setup(k) {
    const { V, THREE } = k;
    const alpha = k.one(/alpha/), beta = k.one(/beta/), naM = k.one(/na ions/), adp = k.find(/adp/);
    if (!alpha) return { update() {} };
    const { ax, c: c0 } = frame(k, [alpha, beta].filter(Boolean), adp.length ? k.center(adp) : null);   // ax: into the cell
    const site = naM ? k.center(naM) : c0, H = k.size([alpha]) * 0.55;
    const sites = naM ? k.components(naM).map(q => q.center.clone().applyMatrix4(k.rel(naM))).sort((a, b) => a.distanceTo(site) - b.distanceTo(site)).slice(0, 3) : [];
    while (sites.length < 3) sites.push(site.clone().addScaledVector(lateral(ax), (sites.length - 1) * H * 0.06));
    if (naM) { naM.visible = false; k.onDispose(() => { naM.visible = true; }); }
    for (const m of k.find(/membrane/)) k.opacity(m, 0.35);
    k.opacity(alpha, 0.4); if (beta) k.opacity(beta, 0.6);
    const path = new k.Path([site.clone().addScaledVector(ax, H), site.clone().addScaledVector(ax, -H)]);   // inside → outside
    k.bindPath(alpha, path);
    const ua = k.glow(alpha, { wave: true }); ua.uWidth.value = 0.09; ua.uGlowCol.value.set('#7cc6ff');
    const ud = adp.map(m => k.glow(m));
    const r = H * 0.07, side = lateral(ax), side2 = ax.clone().cross(side), R = k.rng(11);
    const na = k.swarm(3, new THREE.SphereGeometry(r, 14, 10), NA_COL, { emissive: 1 });
    const kk = k.swarm(2, new THREE.SphereGeometry(r * 1.15, 14, 10), K_COL, { emissive: 1 });
    const ph = k.swarm(1, new THREE.TetrahedronGeometry(r * 1.1), 0xffe066, { emissive: 0.9 });
    const far = (s, i, sgn) => s.clone().addScaledVector(ax, sgn * H * 1.1).addScaledVector(side, (i - 1) * H * 0.25).addScaledVector(side2, (R() - 0.5) * 0.0);
    const naIn = sites.map((s, i) => far(s, i, 1)), naOut = sites.map((s, i) => far(s, i, -1));
    const kIn = sites.slice(0, 2).map((s, i) => far(s, i + 0.5, 1)), kOut = sites.slice(0, 2).map((s, i) => far(s, i + 0.5, -1));
    const atpSite = adp.length ? k.center(adp) : site.clone().addScaledVector(ax, H * 0.6);
    const P = V(), M = new THREE.Matrix4(), rig = k.rig(alpha);
    const tiltAx = side.clone();
    return {
      update(p) {
        // sodium: in from the inside, held, out to the outside
        sites.forEach((s, i) => {
          const a = clamp01((p - 0.03 - i * 0.035) / 0.1), b = clamp01((p - 0.38 - i * 0.03) / 0.1);
          if (p < 0.03 + i * 0.035 || b >= 1) return na.hide(i);
          if (b > 0) P.copy(s).lerp(naOut[i], smooth(b)); else P.copy(naIn[i]).lerp(s, smooth(a));
          na.set(i, P, b > 0.7 ? 1 - (b - 0.7) / 0.3 : a < 0.3 ? 0.3 + a * 2.3 : 1);
        });
        // potassium: in from the outside, held, out to the inside
        for (let i = 0; i < 2; i++) {
          const s = sites[i], a = clamp01((p - 0.5 - i * 0.03) / 0.1), b = clamp01((p - 0.81 - i * 0.03) / 0.1);
          if (p < 0.5 + i * 0.03 || b >= 1) { kk.hide(i); continue; }
          if (b > 0) P.copy(s).lerp(kIn[i], smooth(b)); else P.copy(kOut[i]).lerp(s, smooth(a));
          kk.set(i, P, b > 0.7 ? 1 - (b - 0.7) / 0.3 : a < 0.3 ? 0.3 + a * 2.3 : 1);
        }
        na.commit(); kk.commit();
        // the phosphate: on the pump from ATP (0.17) until it is let go (0.65)
        if (p > 0.17 && p < 0.72) { P.copy(atpSite).addScaledVector(ax, p > 0.62 ? (p - 0.62) * H * 6 : 0); ph.set(0, P, p > 0.66 ? (0.72 - p) / 0.06 : 1); } else ph.hide(0);
        ph.commit();
        const o = OPEN(p);
        ua.uFront.value = o < 0 ? 0.3 : 0.7; ua.uGlow.value = 0.35 + 0.25 * Math.abs(o);
        rig.set(k.rotAbout(site, tiltAx, 0.025 * o, M));
        const atp = p > 0.67 || p < 0.2 ? 0.6 : 0;   // bound from just before the flip back until it hands over its phosphate
        for (const u of ud) u.uFlat.value.setRGB(atp * 0.6, atp * 0.45, atp * 0.1);
      },
      readout: {
        key: [{ label: N_('process.key.sodium'), color: '#ffb347' }, { label: N_('process.key.potassium'), color: '#9d8fff' }, { label: N_('process.key.phosphate'), color: '#ffe066' }],
        note: N_('process.channels.about_100_cycles_second'),
        xLabel: N_('process.channels.one_cycle_one_atp'),
        series: [
          { label: N_('process.channels.na_held'), color: '#ffb347', fn: NA_B, min: -0.3, max: 3.3 },
          { label: N_('process.channels.k_held'), color: '#9d8fff', fn: K_B, min: -0.3, max: 3.3 },
        ],
        status: STAGE,
      },
    };
  },
};

export default { kChannel, aquaporin, pump };
