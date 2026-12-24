// Insulin: stored, released, active.
// Insulin hexamer: in the beta cell's granules insulin is packed as hexamers (six insulins around two zinc
//   ions). Once released into the blood it is diluted; the zinc leaves and the hexamer falls apart into dimers
//   and then single insulins, the form that binds the insulin receptor. Not to time (seconds to minutes).
// Pancreatic islet: after a meal blood glucose rises; beta cells release insulin in two phases (a quick burst
//   of ready granules, then a slower second phase that follows glucose). When glucose falls below fasting,
//   alpha cells release glucagon. Time course: a standard meal, about 3 hours (oral glucose tolerance data).
import { smooth, keys, centroid, clamp01 } from './kit.js';
import { N_, t } from '../i18n/index.js';

// ---------------------------------------------------------------- hexamer → monomers
const stage = p => (p < 0.14 ? 0 : p < 0.3 ? 1 : p < 0.52 ? 2 : p < 0.88 ? 3 : 4);
const STATUS = [
  N_('process.insulin.in_beta_cell_s_granule'),
  N_('process.insulin.released_into_blood_hexamer_diluted'),
  N_('process.insulin.without_zinc_comes_apart_into'),
  N_('process.insulin.dimers_split_into_single_insulins'),
  N_('process.insulin.starting_again'),
];

const hexamer = {
  title: N_('process.insulin.hexamer_monomers'), rate: 1, period: 12, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const zinc = k.one(/zinc/), chains = k.find(/insulin/);
    const byMon = new Map();
    for (const m of chains) { const id = (m.name.match(/insulin_(\d+)/) || [])[1] || m.name; if (!byMon.has(id)) byMon.set(id, []); byMon.get(id).push(m); }
    const mons = [...byMon.values()].map(ms => ({ ms, c: k.center(ms), rigs: ms.map(m => k.rig(m)) }));
    if (mons.length < 2) return { update() {} };
    const size = k.size(chains), c = centroid(mons.map(m => m.c));
    // the 3-fold axis runs through the two zincs
    let ax = V(0, 0, 1);
    if (zinc) { const zc = k.components(zinc).map(q => q.center.clone().applyMatrix4(k.rel(zinc))); if (zc.length > 1) ax = zc[1].clone().sub(zc[0]).normalize(); }
    // pair each insulin with its dimer partner (the nearest)
    const left = [...mons], dimers = [];
    while (left.length > 1) {
      const a = left.shift(); let bi = 0;
      left.forEach((m, i) => { if (m.c.distanceTo(a.c) < left[bi].c.distanceTo(a.c)) bi = i; });
      const b = left.splice(bi, 1)[0], dc = a.c.clone().add(b.c).multiplyScalar(0.5);
      const out = dc.clone().sub(c); out.addScaledVector(ax, -out.dot(ax)).normalize();
      dimers.push({ a, b, out, sep: b.c.clone().sub(a.c).normalize() });
    }
    const zs = zinc ? k.split(zinc).map(z => ({ z, p0: z.position.clone(), s: Math.sign(z.position.clone().sub(c).dot(ax)) || 1 })) : [];
    const M = new THREE.Matrix4(), D = V();
    return {
      update(p) {
        const back = smooth((p - 0.88) / 0.1);
        const zOut = smooth((p - 0.14) / 0.16) * (1 - back), dOut = smooth((p - 0.3) / 0.22) * (1 - back), mOut = smooth((p - 0.52) / 0.22) * (1 - back);
        for (const z of zs) { z.z.position.copy(z.p0).addScaledVector(ax, z.s * zOut * size * 0.35); z.z.scale.setScalar(1 - 0.6 * zOut); }
        for (const d of dimers) for (const [m, s] of [[d.a, -1], [d.b, 1]]) {
          D.copy(d.out).multiplyScalar(dOut * size * 0.07).addScaledVector(d.sep, s * mOut * size * 0.05).addScaledVector(ax, s * mOut * size * 0.025);   // apart, but still in view
          M.makeTranslation(D.x, D.y, D.z);
          for (const r of m.rigs) r.set(M);
        }
      },
      readout: {
        series: [{ label: N_('process.insulin.separate_pieces'), color: '#ff6b9d', fn: p => [1, 1, 3, 6, 1][stage(p)], min: 0, max: 7 }],
        xLabel: N_('process.insulin.hexamer_dimers_single_insulins'),
        status: p => STATUS[stage(p)],
      },
    };
  },
};

// ---------------------------------------------------------------- the islet over a meal
const GLU = keys([[0, 5], [0.06, 5], [0.2, 7.8], [0.3, 8.2], [0.45, 6.6], [0.6, 5.1], [0.72, 4.5], [0.85, 4.8], [1, 5]]);
// After a meal insulin rises within minutes (gut hormones help) and peaks at 30-60 min; the sharp separate first
// phase is seen when glucose rises suddenly (an IV glucose test), so here it is only a shoulder.
const INS = keys([[0, 0.08], [0.06, 0.08], [0.1, 0.5], [0.13, 0.45], [0.28, 0.95], [0.4, 0.7], [0.55, 0.25], [0.65, 0.08], [1, 0.08]]);
// glucagon is held down while glucose is high and creeps back as it returns to fasting; a large rise needs real hypoglycaemia
const GCG = keys([[0, 0.25], [0.1, 0.12], [0.55, 0.12], [0.7, 0.36], [0.8, 0.33], [0.95, 0.27], [1, 0.25]]);

const islet = {
  title: N_('process.insulin.blood_sugar_after_meal'), rate: 540, period: 10800,
  setup(k) {
    const { V, THREE } = k;
    const comps = m => (m ? k.components(m).map(q => ({ c: q.center.clone().applyMatrix4(k.rel(m)), r: (q.geometry.computeBoundingSphere(), q.geometry.boundingSphere.radius) })) : []);
    const gm = k.one(/secretory granules/), beta = k.find(/beta cells/), alpha = k.find(/alpha cells/), caps = k.find(/capillar/);
    if (!gm || !beta.length) return { update() {} };
    const bC = beta.flatMap(m => comps(m).map(q => q.c)), aC = alpha.flatMap(m => comps(m).map(q => q.c));
    const capPts = k.pts(caps, 3000);
    const nearest = (p, list) => list.reduce((b, q) => (q.distanceToSquared(p) < b.distanceToSquared(p) ? q : b), list[0]);
    const R = k.rng(5);
    const gr = comps(gm), rMed = gr.map(g => g.r).sort((a, b) => a - b)[gr.length >> 1] * V().setFromMatrixScale(k.rel(gm)).x;
    gm.visible = false; k.onDispose(() => { gm.visible = true; });
    // each granule belongs to its nearest cell: beta (insulin) or alpha (glucagon)
    const G = gr.map(g => {
      const dB = nearest(g.c, bC).distanceTo(g.c), dA = aC.length ? nearest(g.c, aC).distanceTo(g.c) : Infinity;
      const isA = dA < dB, to = nearest(g.c, capPts);
      return { ...g, isA, to, go: R() < 0.45 ? R() : -1 };   // ~45% of them are released over the meal
    });
    // release times follow each hormone's secretion curve (inverse of its running total)
    const cdf = (f, n = 200) => { const c = [0]; for (let i = 1; i <= n; i++) c.push(c[i - 1] + f(i / n)); return u => { const t = u * c[n]; let i = 1; while (i < n && c[i] < t) i++; return i / n; }; };
    const iB = cdf(INS), iA = cdf(p => Math.max(0, GCG(p) - 0.12));
    for (const g of G) if (g.go >= 0) g.t = (g.isA ? iA : iB)(g.go);
    const sB = k.swarm(G.length, new THREE.SphereGeometry(rMed, 8, 6), 0xffe08a, { emissive: 0.5 });
    const ub = beta.map(m => k.glow(m)), ua = alpha.map(m => k.glow(m));
    // glucose in the capillaries: more dots when blood sugar is higher
    const NG = 90, gl = k.swarm(NG, new THREE.IcosahedronGeometry(rMed * 1.3, 0), 0xffffff, { emissive: 0.9 });
    const gPts = Array.from({ length: NG }, () => capPts[Math.floor(R() * capPts.length)]);
    for (const m of caps) k.opacity(m, 0.55);
    for (const m of k.find(/acinar|zymogen/)) k.opacity(m, 0.25);   // see into the islet
    const P = V(), J = V();
    return {
      update(p, T) {
        G.forEach((g, i) => {
          if (g.go < 0 || p < g.t) return sB.set(i, g.c, 1);
          const u = (p - g.t) / 0.05;
          if (u > 1) return sB.hide(i);
          sB.set(i, P.copy(g.c).lerp(g.to, smooth(u)), 1 - 0.7 * u);
        });
        sB.commit();
        const nOn = Math.round(NG * clamp01((GLU(p) - 3.5) / 5));
        for (let i = 0; i < NG; i++) {
          if (i >= nOn) { gl.hide(i); continue; }
          J.set(Math.sin(T * 0.002 + i), Math.cos(T * 0.0017 + i * 1.7), Math.sin(T * 0.0013 + i * 2.3)).multiplyScalar(rMed * 2);
          gl.set(i, P.copy(gPts[i]).add(J));
        }
        gl.commit();
        const ins = INS(p), gcg = GCG(p);
        // each cell type glows in its own colour: beta green, alpha red
        for (const u of ub) u.uFlat.value.setRGB(0.12 * ins, 0.5 * ins, 0.12 * ins);
        for (const u of ua) u.uFlat.value.setRGB(0.6 * gcg, 0.1 * gcg, 0.1 * gcg);
      },
      readout: {
        windows: { 1: [0.06, 0.5], 2: [0.65, 1], 4: [0.06, 0.5] },
        key: [{ label: N_('process.key.glucose'), color: '#ffffff' }, { label: N_('process.key.hormone_granules'), color: '#ffe08a' }],
        note: N_('process.insulin.3_hours_after_meal'),
        xLabel: N_('process.insulin.meal_3_hours'),
        series: [
          { label: N_('process.insulin.glucose_mmol_l'), color: '#ffffff', fn: GLU, min: 3.5, max: 9 },
          { label: N_('process.insulin.insulin'), color: '#ffc94d', fn: INS, min: 0, max: 1.1 },
          { label: N_('process.insulin.glucagon'), color: '#ff7a7a', fn: GCG, min: 0, max: 1.1 },
        ],
        status: p => p < 0.06 ? N_('process.insulin.fasting_glucose_about_5_mmol')
          : p < 0.15 ? N_('process.insulin.glucose_meal_arrives_beta_cells')
          : p < 0.5 ? N_('process.insulin.second_phase_insulin_keeps_flowing')
          : p < 0.65 ? N_('process.insulin.glucose_back_near_5_mmol')
          : N_('process.insulin.glucose_dips_little_alpha_cells'),
      },
    };
  },
};

export default { hexamer, islet };
