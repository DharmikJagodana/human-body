// The cardiac cycle on the real BodyParts3D heart: the eleven valve cusps and leaflets swing on hinges found
// from their own geometry, the chambers fill and empty, and blood flows through both sides in order.
// Timing follows Wiggers' diagram for a resting heart at 72 beats a minute (0.83 s a beat).
import { smooth, keys, gauss, centroid, pca } from './kit.js';
import { N_, t } from '../i18n/index.js';

const AV = p => (p < 0.35 ? 1 - smooth((p - 0.15) / 0.025) : smooth((p - 0.55) / 0.025));   // tricuspid, mitral
const SL = p => smooth((p - 0.2) / 0.025) * (1 - smooth((p - 0.47) / 0.025));             // pulmonary, aortic
const VENT = keys([[0, 0.85], [0.15, 1], [0.2, 1], [0.47, 0], [0.55, 0], [0.72, 0.8], [1, 0.85]]);   // 0 = end-systolic, 1 = end-diastolic
const ATR = keys([[0, 0.75], [0.15, 0.3], [0.2, 0.32], [0.55, 1], [0.72, 0.62], [1, 0.75]]);
// ECG: the P wave comes at the end of the previous beat, ~80 ms before the atria squeeze; QRS (peak 75 ms)
// precedes mitral closure; PR ~175 ms, QT ~330 ms (QTc ~360 at 72 bpm), T ending as the aortic valve closes.
const ECG = p => 0.15 * (gauss(p, 0.9, 0.02) + gauss(p, -0.1, 0.02)) - 0.1 * gauss(p, 0.078, 0.006) + 1.05 * gauss(p, 0.09, 0.008)
  - 0.25 * gauss(p, 0.105, 0.007) + 0.3 * gauss(p, 0.4, 0.03);
const STATE = p => p < 0.15 ? N_('process.heart.atria_squeeze_last_blood_into')
  : p < 0.2 ? N_('process.heart.ventricles_start_squeeze_all_four')
  : p < 0.47 ? N_('process.heart.ventricles_push_blood_out_pulmonary')
  : p < 0.55 ? N_('process.heart.ventricles_relax_all_four_valves')
  : N_('process.heart.ventricles_fill_atria_tricuspid_mitral');

const quant = (a, q) => [...a].sort((x, y) => x - y)[Math.floor(q * (a.length - 1))];

export default {
  title: N_('process.heart.cardiac_cycle'), rate: 1 / 3, period: 0.83,
  setup(k) {
    const { V } = k;
    const one = rx => k.one(rx), C = m => k.center(m);
    const cav = { la: one(/Cavity of left atrium/), lv: one(/Cavity of left ventricle/), ra: one(/Cavity of right atrium/), rv: one(/Cavity of right ventricle/) };
    const wall = { v: one(/Wall of ventricle/), la: one(/Wall of left atrium/), ra: one(/Wall of right atrium/) };
    const c = Object.fromEntries(Object.entries(cav).map(([n, m]) => [n, C(m)]));
    const asc = one(/Ascending aorta/), trunk = one(/Pulmonary trunk/), svc = one(/Superior vena cava/);
    const cAsc = C(asc), cTrunk = C(trunk);

    // see into the heart: walls and great vessels become glassy; the blood in each chamber takes its colour
    for (const m of [wall.v, wall.la, wall.ra]) k.opacity(m, 0.22);
    for (const m of k.find(/aorta|pulmonary trunk|pulmonary artery|pulmonary vein|vena cava/i)) k.opacity(m, 0.3);
    for (const [n, m] of Object.entries(cav)) { k.color(m, n[0] === 'r' ? '#4b5fc9' : '#c9374a'); k.opacity(m, 0.42); }

    // valves: each cusp hinges where it meets the wall, opening downstream
    const valve = (rx, up, down) => {
      const ms = k.find(rx), n = down.clone().sub(up).normalize(), Cv = centroid(k.pts(ms, 3000));
      return {
        center: Cv,
        cusps: ms.map(m => {
          const pts = k.pts(m, 900), r = centroid(pts).sub(Cv); r.addScaledVector(n, -r.dot(n)).normalize();
          const rad = pts.map(p => { const d = p.clone().sub(Cv); d.addScaledVector(n, -d.dot(n)); return d.length(); });
          const thr = quant(rad, 0.8);
          return { rig: k.rig(m), pivot: centroid(pts.filter((_, i) => rad[i] >= thr)), axis: n.clone().cross(r).normalize() };
        }),
      };
    };
    const tri = valve(/leaflet of tricuspid/i, c.ra, c.rv), mit = valve(/leaflet of mitral/i, c.la, c.lv);
    const pul = valve(/cusp of pulmonary valve/i, c.rv, cTrunk), aor = valve(/cusp of aortic valve/i, c.lv, cAsc);

    // the ventricles shorten toward the apex as they squeeze
    const wp = k.pts(wall.v, 4000), cw = centroid(wp), base = mit.center.clone().sub(c.lv).normalize();
    const apex = wp.reduce((a, p) => (p.clone().sub(cw).dot(base) < a.clone().sub(cw).dot(base) ? p : a));
    const vPivot = cw.clone().lerp(apex, 0.55);
    const rigs = {
      v: k.rig(wall.v), la: k.rig(wall.la), ra: k.rig(wall.ra),
      cav: Object.fromEntries(Object.entries(cav).map(([n, m]) => [n, k.rig(m)])),
      pap: k.find(/papillary muscle/i).map(m => k.rig(m)),
    };
    const cla = C(wall.la), cra = C(wall.ra);

    // ---- blood: two routes, gated by the valves
    const size = k.size([wall.v]);
    const end = (m, from, far = true) => { const pts = k.pts(m, 1500); return pts.reduce((a, p) => ((p.distanceToSquared(from) > a.distanceToSquared(from)) === far ? p : a)); };
    const svcTop = end(svc, c.ra), lpa = one(/^Left pulmonary artery/), rpa = one(/^Right pulmonary artery/);
    const branch = m => k.centreline(k.pts(m, 2000), 4, cTrunk).pts.slice(0, 3);
    const arch = one(/Arch of aorta/), desc = one(/Descending thoracic aorta/);
    const archLine = k.centreline(k.pts(arch, 2000), 5, cAsc).pts;
    const descLine = k.centreline(k.pts(desc, 2000), 5, archLine.at(-1)).pts.slice(0, 4);
    const veins = {};
    for (const m of k.find(/pulmonary vein/i)) (veins[m.userData.label] ||= []).push(m);
    const veinStarts = Object.values(veins).map(ms => { const pts = k.pts(ms, 1500); return pts.reduce((a, p) => (p.distanceToSquared(c.la) > a.distanceToSquared(c.la) ? p : a)); });
    const rVent = (c.rv.distanceTo(tri.center) + c.lv.distanceTo(mit.center)) * 0.22;
    const route = (pts, rads, gates) => ({ path: new k.Path(pts), rads, gates });   // gates: [[waypoint index, fn]]
    const toward = (a, b, t) => a.clone().lerp(b, t);
    const routes = [];
    for (const pa of [lpa, rpa]) routes.push({ color: 0x5b78ff, n: 48, ...route(
      [svcTop, C(svc), c.ra, tri.center, c.rv, toward(c.rv, apex, 0.25), pul.center, cTrunk, ...branch(pa)],
      [0.004, 0.005, 0.012, 0.004, rVent, rVent * 0.7, 0.004, 0.005, 0.004, 0.003, 0.003], [[3, AV], [6, SL]]) });
    for (const vs of veinStarts) routes.push({ color: 0xff4d5e, n: 26, ...route(
      [vs, toward(vs, c.la, 0.6), c.la, mit.center, c.lv, toward(c.lv, apex, 0.35), aor.center, cAsc, ...archLine, ...descLine],
      [0.003, 0.004, 0.012, 0.004, rVent, rVent * 0.6, 0.004, 0.006, ...archLine.map(() => 0.005), ...descLine.map(() => 0.004)], [[3, AV], [6, SL]]) });
    // the routes drawn as lines, dashes moving the way the blood goes (shared stretches drawn once)
    const line = (pts, color) => k.trail(pts, color === 0x5b78ff ? 0x2f4dff : 0xff1f3d, { radius: size * 0.009, speed: 1.2, dash: size * 0.08, opacity: 0.95 });
    routes.forEach((r, i) => {
      const first = routes.findIndex(q => q.color === r.color) === i;
      if (first) line(r.path.pts, r.color);
      else if (r.color === 0x5b78ff) line(r.path.pts.slice(-4), r.color);   // the other pulmonary artery
      else line(r.path.pts.slice(0, 3), r.color);                           // another pulmonary vein into the left atrium
    });
    const R = k.rng(7), geo = new k.THREE.SphereGeometry(size * 0.0055, 8, 6);
    const sw = { blue: k.swarm(routes.filter(r => r.color === 0x5b78ff).reduce((a, r) => a + r.n, 0), geo, 0x5b78ff, { emissive: 0.7 }),
      red: k.swarm(routes.filter(r => r.color === 0xff4d5e).reduce((a, r) => a + r.n, 0), geo, 0xff4d5e, { emissive: 0.6 }) };
    const parts = [];
    for (const r of routes) {
      r.gateU = r.gates.map(([i, fn]) => [r.path.cum[i] / r.path.len, fn, (r.path.cum[i] - r.path.cum[i - 1]) / r.path.len]);
      const s = r.color === 0x5b78ff ? sw.blue : sw.red;
      s.used ??= 0;
      for (let i = 0; i < r.n; i++) parts.push({ r, s, i: s.used++, u: R(), hold: 0.03 + R() * 0.75, o: V(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), q: R() });
    }
    const pos = V(), tan = V(), off = V();
    const radAt = (r, u) => { const [i, t] = r.path.seg(u); return r.rads[i - 1] + (r.rads[i] - r.rads[i - 1]) * t; };

    const H = new k.THREE.Matrix4(), W = new k.THREE.Matrix4(), M = new k.THREE.Matrix4();
    return {
      update(p, T, dt) {
        const v = VENT(p), a = ATR(p), av = AV(p), sl = SL(p);
        // chambers
        k.scaleAbout(vPivot, 1 - 0.075 * (1 - v), 1 - 0.075 * (1 - v), 1 - 0.075 * (1 - v), W);
        rigs.v.set(W); for (const r of rigs.pap) r.set(W);
        rigs.la.set(k.scaleAbout(cla, 1 - 0.07 * (1 - a))); rigs.ra.set(k.scaleAbout(cra, 1 - 0.07 * (1 - a)));
        rigs.cav.lv.set(k.scaleAbout(c.lv, 0.74 + 0.26 * v)); rigs.cav.rv.set(k.scaleAbout(c.rv, 0.78 + 0.22 * v));
        rigs.cav.la.set(k.scaleAbout(c.la, 0.8 + 0.2 * a)); rigs.cav.ra.set(k.scaleAbout(c.ra, 0.8 + 0.2 * a));
        // valves (the AV valves ride down with the base of the ventricles)
        for (const cu of [...tri.cusps, ...mit.cusps]) cu.rig.set(M.copy(W).multiply(k.rotAbout(cu.pivot, cu.axis, -0.08 + 0.95 * av, H)));
        for (const cu of [...pul.cusps, ...aor.cusps]) cu.rig.set(k.rotAbout(cu.pivot, cu.axis, -0.05 + 1.05 * sl, H));
        // blood
        const sp = dt / 0.83 * 1.25;
        for (const b of parts) {
          let u = b.u + sp * (0.7 + 0.6 * b.q);
          for (const [ub, fn, seg] of b.r.gateU) { const stop = ub - b.hold * seg; if (fn(p) < 0.5 && b.u <= ub && u > stop) u = Math.max(b.u, stop); }   // queue behind a shut valve
          if (u >= 1) u -= 1;
          b.u = u;
          b.r.path.at(u, pos); b.r.path.tangent(u, tan);
          off.copy(b.o).addScaledVector(tan, -b.o.dot(tan)).normalize().multiplyScalar(radAt(b.r, u) * (0.3 + 0.7 * b.q));
          b.s.set(b.i, pos.add(off));
        }
        sw.blue.commit(); sw.red.commit();
      },
      readout: {
        key: [{ label: N_('process.key.oxygen_poor_blood'), color: '#5b78ff' }, { label: N_('process.key.oxygen_rich_blood'), color: '#ff4d5e' }],
        note: N_('process.heart.72_beats_minute'),
        series: [
          { label: N_('process.heart.ecg'), color: '#ff6b9d', fn: ECG, min: -0.35, max: 1.12 },
          { label: N_('process.heart.left_ventricle_volume'), color: '#9d8fff', fn: p => 50 + 70 * VENT(p), min: 40, max: 130 },
        ],
        status: STATE,
        windows: { 0: [0.55, 1], 1: [0.2, 0.47], 2: [0.55, 1], 3: [0.2, 0.47], 4: [0.47, 1], 5: [0, 1] },
      },
    };
  },
};
