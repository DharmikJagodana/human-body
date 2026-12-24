// Quiet breathing on the real lungs: the diaphragm contracts and its dome drops, the lungs expand mostly
// downward and forward, and air moves down the trachea into the bronchial tree and back out.
// About 15 breaths a minute; breathing in takes about 40% of each breath, breathing out (passive) the rest.
import { keys, centroid } from './kit.js';
import { N_, t } from '../i18n/index.js';

const VOL = keys([[0, 0], [0.4, 1], [0.6, 0.42], [0.8, 0.1], [1, 0]]);   // fraction of a 500 mL breath

export default {
  title: N_('process.breathing.breathing'), rate: 1, period: 4,
  setup(k) {
    const { V } = k;
    const lungs = k.find(/\blung\b/i).filter(m => !/bronch|segment/i.test(k.item.id + m.userData.label));
    const trachea = k.one(/^Trachea/), dia = k.one(/^Diaphragm/);
    const tp = k.pts(trachea, 2000), tc = centroid(tp);
    const yMax = Math.max(...tp.map(p => p.y)), yMin = Math.min(...tp.map(p => p.y));
    const top = centroid(tp.filter(p => p.y > yMax - 0.01)), carina = centroid(tp.filter(p => p.y < yMin + 0.01));
    const side = m => (k.center(m).x > tc.x ? 'L' : 'R');

    // each lung grows about its apex (the top stays put under the collarbone)
    const S = {};
    for (const m of lungs) {
      const pts = k.pts(m, 3000), ym = Math.max(...pts.map(p => p.y)), yb = Math.min(...pts.map(p => p.y));
      S[side(m)] = { apex: centroid(pts.filter(p => p.y > ym - 0.02)), h: ym - yb, rigs: [] };
    }
    const fixed = /trachea|pulmonary trunk|pulmonary valve|aorta|diaphragm/i;
    for (const m of k.all) {
      if (fixed.test(m.userData.label || m.name) || !S.L || !S.R) continue;
      if (k.center(m).y > carina.y + 0.005 && !/lung/i.test(m.userData.label)) continue;   // above the carina: not in the chest
      S[side(m)].rigs.push(k.rig(m));
    }
    // the diaphragm's dome flattens and drops; its rim stays fixed to the ribs
    const dp = k.pts(dia, 3000), dMin = Math.min(...dp.map(p => p.y)), dMax = Math.max(...dp.map(p => p.y));
    const rim = centroid(dp); rim.y = dMin;
    const dRig = k.rig(dia);
    k.tissue(dia, 0.4, 0.9);
    for (const m of lungs) k.tissue(m, 0.14, 0.7);
    for (const m of k.find(/trachea|bronch/i)) if (!/artery|arteries|vein/i.test(m.userData.label)) k.tissue(m, 0.3, 0.8);   // glassy airways: the air shows inside

    // air: each puff follows the trachea, a main bronchus and ends deep in that lung's bronchial tree
    const R = k.rng(3), N = 160;
    const ends = { L: [], R: [] };
    for (const m of k.find(/bronchial tree/i)) ends[side(m)].push(...k.pts(m, 300));
    const bronchus = { L: k.one(/Left main bronchus/), R: k.one(/Right main bronchus/) };
    const routes = [];
    for (let i = 0; i < N; i++) {
      const s = i % 2 ? 'L' : 'R', pool = ends[s].length ? ends[s] : [carina];
      const via = bronchus[s] ? k.centreline(k.pts(bronchus[s], 800), 3, carina).pts : [];
      routes.push({ s, path: new k.Path([top, carina, ...via, pool[Math.floor(R() * pool.length)]]), off: R() * 0.3, j: V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.004) });
    }
    // the airway drawn as a line on each side: trachea, main bronchus, into the lung
    for (const s of ['L', 'R']) { const r = routes.find(q => q.s === s); if (r && ends[s].length) k.trail([...r.path.pts.slice(0, -1), centroid(ends[s])], 0x0aa5e0, { radius: 0.0035, speed: 0.35, dash: 0.025, opacity: 0.9 }); }
    const sw = k.swarm(N, new k.THREE.SphereGeometry(0.0045, 8, 6), 0x46d0ff, { emissive: 1.4 });
    const pos = V(), M = new k.THREE.Matrix4();

    return {
      update(p) {
        const v = VOL(p);
        for (const s of ['L', 'R']) {
          const L = S[s]; if (!L) continue;
          k.scaleAbout(L.apex, 1 + 0.035 * v, 1 + 0.075 * v, 1 + 0.045 * v, M);
          for (const r of L.rigs) r.set(M);
        }
        const drop = 0.075 * v * ((S.L?.h || 0.2) + (S.R?.h || 0.2)) / 2;
        dRig.set(k.scaleAbout(rim, 1, Math.max(0.3, 1 - drop / (dMax - dMin)), 1));
        // a column of air moves in and out with the volume of the lungs
        routes.forEach((r, i) => {
          const u = Math.min(1, Math.max(0, v * 1.3 - r.off));
          if (u < 0.01) return sw.hide(i);
          r.path.at(u, pos).add(r.j);
          if (S[r.s] && u > 0.35) pos.applyMatrix4(k.scaleAbout(S[r.s].apex, 1 + 0.035 * v, 1 + 0.075 * v, 1 + 0.045 * v, M));
          sw.set(i, pos);
        });
        sw.commit();
      },
      readout: {
        key: [{ label: N_('process.key.air'), color: '#46d0ff' }],
        note: N_('process.breathing.15_breaths_minute'),
        series: [{ label: N_('process.breathing.air_breathed_in_0_500'), color: '#9d8fff', fn: VOL, min: -0.05, max: 1.1 }],
        status: p => (p < 0.4 ? N_('process.breathing.breathing_in_diaphragm_contracts_moves')
          : N_('process.breathing.breathing_out_diaphragm_relaxes_stretched')),
        windows: { 0: [0, 0.4], 1: [0, 0.4], 2: [0, 0.4], 4: [0, 1], 5: [0.4, 1] },
      },
    };
  },
};
