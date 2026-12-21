// Five cells and a molecule at work, each on its own model's parts.
//   cardiomyocyte  one heartbeat in heart muscle: the action potential crosses the gap junctions, calcium
//                  floods in, the cells shorten; the long plateau (~0.25 s) keeps the heart from cramping.
//   mitochondrion  the electron transport chain pumps H⁺ out of the matrix; H⁺ flows back through ATP
//                  synthase and makes ATP (all at once and nonstop in life: shown here in stages).
//   parietal       a stomach acid cell switched on by a meal: tubulovesicles carrying proton pumps fuse with
//                  the canaliculus, acid pours out, bicarbonate leaves to the blood, then the pumps go back.
//   enterocyte     sugar enters with sodium (SGLT1), leaves through GLUT2; fats are repacked as chylomicrons.
//   myoglobin      muscle's own oxygen store: nearly full until the cell's oxygen falls to a few mmHg
//                  (P50 ≈ 2.8 mmHg), long after haemoglobin (P50 ≈ 26 mmHg) has let its oxygen go.
import { keys, smooth, gauss, centroid } from './kit.js';
import { N_ } from '../i18n/index.js';

const far = (pts, dir, c) => pts.reduce((a, p) => (p.clone().sub(c).dot(dir) > a.clone().sub(c).dot(dir) ? p : a));

// ------------------------------------------------------------------ heart muscle cell
// ventricular action potential: fast upstroke, notch, plateau, repolarisation at ~0.3 s (72 beats a minute)
const AP = keys([[0, -90], [0.02, -90], [0.03, 25], [0.05, 5], [0.12, 8], [0.28, 0], [0.36, -85], [0.42, -90], [1, -90]]);
const CA = keys([[0, 0], [0.04, 0], [0.12, 1], [0.3, 0.5], [0.5, 0.1], [0.6, 0], [1, 0]]);
const FORCE = keys([[0, 0], [0.06, 0], [0.2, 1], [0.38, 0.6], [0.55, 0.05], [0.6, 0], [1, 0]]);

const cardiomyocyte = {
  title: N_('process.cardiomyocyte.one_heartbeat_in_muscle'), rate: 1 / 3, period: 0.83,
  setup(k) {
    const cells = k.find(/cardiomyocyte/), cap = k.find(/capillary/);
    if (!cells.length) return { update() {} };
    const muscle = k.all.filter(m => !cap.includes(m) && m.visible && !m.userData.keep);
    const pts = k.pts(cells, 4000), { center, axes } = k.pca(pts), ax = axes[0].dir;
    const path = k.centreline(pts, 8, far(pts, ax.clone().negate(), center));
    const front = [];
    for (const m of cells) { k.bindPath(m, path); const u = k.glow(m, { wave: true }); u.uGlowCol.value.set('#ffc94d'); u.uWidth.value = 0.14; front.push(u); }
    const gaps = k.find(/gap junction|intercalated/).map(m => ({ u: k.glow(m), s: path.project(k.center(m)) }));
    const fib = k.find(/myofibril/).map(m => k.glow(m));
    const rigs = muscle.map(m => k.rig(m)), D = new k.THREE.Matrix4();
    return {
      update(p) {
        const f = FORCE(p), sweep = (p - 0.02) / 0.04;   // the signal crosses the whole strip in ~30 ms (slowed)
        for (const u of front) { u.uFront.value = sweep > -0.2 && sweep < 1.3 ? sweep : -9; u.uGlow.value = 2.2; }
        for (const g of gaps) g.u.uFlat.value.setRGB(0.9, 0.25, 0.5).multiplyScalar(gauss(sweep, g.s, 0.12));
        for (const u of fib) u.uFlat.value.setRGB(0.35, 0.3, 0.9).multiplyScalar(0.45 * CA(p));
        k.stretchAbout(center, ax, 1 - 0.1 * f, 1 + 0.045 * f, D);   // shorter and a little fatter
        for (const r of rigs) r.set(D);
      },
      readout: {
        key: [{ label: N_('process.key.electrical_signal'), color: '#ffc94d' }, { label: N_('process.key.calcium'), color: '#9d8fff' }],
        note: N_('process.heart.72_beats_minute'),
        series: [
          { label: N_('process.cardiomyocyte.voltage_mv'), color: '#ff6b9d', fn: AP, min: -100, max: 35 },
          { label: N_('process.cardiomyocyte.calcium_inside'), color: '#9d8fff', fn: CA, min: -0.05, max: 1.15 },
          { label: N_('process.cardiomyocyte.force'), color: '#ffc94d', fn: FORCE, min: -0.05, max: 1.15, alpha: 0.8 },
        ],
        guides: [{ y: -90, label: N_('process.cardiomyocyte.rest_90_mv') }],
        status: p => (p < 0.02 ? N_('process.cardiomyocyte.resting_90_mv')
          : p < 0.06 ? N_('process.cardiomyocyte.signal_crosses_gap_junctions')
            : p < 0.2 ? N_('process.cardiomyocyte.calcium_floods_cells_shorten')
              : p < 0.36 ? N_('process.cardiomyocyte.plateau_no_cramp')
                : N_('process.cardiomyocyte.calcium_pumped_away_relax')),
      },
    };
  },
};

// ------------------------------------------------------------------ mitochondrion
const GRAD = keys([[0, 0.15], [0.42, 1], [0.5, 1], [0.92, 0.15], [1, 0.15]]);
const MADE = keys([[0, 0], [0.5, 0], [0.92, 1], [0.97, 1], [1, 0]], false);

const mitochondrion = {
  title: N_('process.mitochondrion.making_atp'), rate: 1, period: 10, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const inner = k.one(/inner membrane|cristae/), synth = k.one(/atp synthase/), outer = k.one(/outer membrane/);
    if (!inner || !synth) return { update() {} };
    if (outer) k.opacity(outer, 0.35);
    const ip = k.pts(inner, 3000), sp = k.pts(synth, 1500), c = centroid(ip), size = k.size([inner]), R = k.rng(8);
    const N = 70, hs = [];
    for (let i = 0; i < N; i++) {
      const at = ip[Math.floor(R() * ip.length)];
      const to = sp.reduce((b, q) => (q.distanceToSquared(at) < b.distanceToSquared(at) ? q : b));
      hs.push({ at, to, from: c.clone().lerp(at, 0.55 + R() * 0.3), t0: R() * 0.3, t1: 0.5 + R() * 0.32, j: V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(size * 0.012) });
    }
    const r = size * 0.013;
    const el = k.swarm(N, new THREE.SphereGeometry(r * 0.7, 8, 6), 0x46d0ff, { emissive: 1.4 });
    const hp = k.swarm(N, new THREE.SphereGeometry(r, 8, 6), 0xffc94d, { emissive: 1.1 });
    const atp = k.swarm(N, new THREE.IcosahedronGeometry(r * 1.5, 0), 0xff9f43, { emissive: 0.9 });
    const ui = k.glow(inner), us = k.glow(synth), P = V();
    return {
      update(p, T) {
        ui.uFlat.value.setRGB(0.1, 0.35, 0.6).multiplyScalar(0.5 * smooth(1 - Math.abs(p - 0.21) / 0.22));
        us.uFlat.value.setRGB(0.8, 0.5, 0.1).multiplyScalar(0.6 * smooth(1 - Math.abs(p - 0.71) / 0.22));
        hs.forEach((h, i) => {
          // an electron arrives at the membrane, and an H⁺ is pumped across
          const e = (p - h.t0) / 0.08;
          if (e >= 0 && e < 1) el.set(i, P.copy(h.from).lerp(h.at, e)); else el.hide(i);
          const wob = Math.sin(T * 7 + i) * 0.4;
          if (p >= h.t0 + 0.08 && p < h.t1) hp.set(i, P.copy(h.at).addScaledVector(h.j, 1 + wob));
          else if (p >= h.t1 && p < h.t1 + 0.06) hp.set(i, P.copy(h.at).add(h.j).lerp(h.to, (p - h.t1) / 0.06));
          else hp.hide(i);
          // every few H⁺ through the rotor, one ATP leaves into the matrix
          const a = (p - h.t1 - 0.06) / 0.12;
          if (i % 3 === 0 && a >= 0 && a < 1) atp.set(i, P.copy(h.to).lerp(c, a * 0.35), 1 - a * 0.4); else atp.hide(i);
        });
        el.commit(); hp.commit(); atp.commit();
      },
      readout: {
        key: [{ label: N_('process.key.electrons'), color: '#46d0ff' }, { label: N_('process.key.protons'), color: '#ffc94d' }, { label: N_('process.key.atp'), color: '#ff9f43' }],
        series: [
          { label: N_('process.mitochondrion.h_gradient'), color: '#ffc94d', fn: GRAD, min: 0, max: 1.1 },
          { label: N_('process.mitochondrion.atp_made'), color: '#ff9f43', fn: MADE, min: -0.05, max: 1.1 },
        ],
        status: p => (p < 0.42 ? N_('process.mitochondrion.electrons_pump_h_out')
          : p < 0.5 ? N_('process.mitochondrion.gradient_like_dam')
            : p < 0.93 ? N_('process.mitochondrion.h_flows_back_atp')
              : N_('process.mitochondrion.oxygen_takes_electrons')),
      },
    };
  },
};

// ------------------------------------------------------------------ parietal (acid) cell
const ACID = keys([[0, 0.05], [0.08, 0.05], [0.3, 1], [0.65, 1], [0.85, 0.08], [1, 0.05]]);
const FUSE = keys([[0, 0], [0.08, 0], [0.28, 1], [0.68, 1], [0.88, 0], [1, 0]]);

const parietal = {
  title: N_('process.parietal.switching_on_acid'), rate: 360, period: 3600,
  setup(k) {
    const { V, THREE } = k;
    const can = k.one(/intracellular canaliculus/), tv = k.one(/tubulovesicle/);
    if (!can || !tv) return { update() {} };
    const cp = k.pts(can, 2500), all = k.pts(k.all.filter(m => m.visible), 6000);
    const top = all.reduce((a, q) => (q.y > a.y ? q : a)), bottom = all.reduce((a, q) => (q.y < a.y ? q : a));
    const size = k.size(k.all.filter(m => m.visible)), R = k.rng(12);
    const ves = k.split(tv).map(m => ({ m, home: m.position.clone(), to: cp.reduce((b, q) => (q.distanceToSquared(m.position) < b.distanceToSquared(m.position) ? q : b)) }));
    const pumps = k.find(/proton pump/).map(m => k.glow(m)), mito = k.find(/mitochondri/).map(m => k.glow(m)), vil = k.find(/canalicular microvilli/).map(m => k.glow(m));
    const NH = 80, acid = Array.from({ length: NH }, () => ({ a: cp[Math.floor(R() * cp.length)], o: R(), v: 0.6 + R() * 0.8 }));
    const base = all.filter(q => q.y < bottom.y + (top.y - bottom.y) * 0.15);
    const NB = 30, bic = Array.from({ length: NB }, () => ({ a: base[Math.floor(R() * base.length)] || bottom, o: R() }));
    const r = size * 0.008;
    const sA = k.swarm(NH, new THREE.SphereGeometry(r, 8, 6), 0xff4d4d, { emissive: 1 });
    const sB = k.swarm(NB, new THREE.SphereGeometry(r * 1.1, 8, 6), 0x5bc8ff, { emissive: 0.8 });
    for (const m of k.all.filter(m => /^membrane/.test(m.name))) k.opacity(m, Math.min(m.material.opacity, 0.45));
    const P = V(), down = V(0, -1, 0);
    return {
      update(p, T) {
        const f = FUSE(p), a = ACID(p);
        for (const v of ves) { v.m.position.copy(v.home).lerp(v.to, f); v.m.scale.setScalar(Math.max(0.05, 1 - 0.85 * f)); }
        for (const u of pumps) u.uFlat.value.setRGB(1, 0.25, 0.25).multiplyScalar(0.6 * a);
        for (const u of vil) u.uFlat.value.setRGB(1, 0.3, 0.3).multiplyScalar(0.3 * a);
        for (const u of mito) u.uFlat.value.setRGB(0.9, 0.55, 0.1).multiplyScalar(0.3 * a);
        // acid streams up the canaliculus and out of the cell's top; more of it while the cell is on
        acid.forEach((h, i) => {
          if (h.o > a) return sA.hide(i);
          const u = ((T / 240) * h.v + h.o) % 1;
          sA.set(i, P.copy(h.a).lerp(top, u * u));
        });
        bic.forEach((h, i) => {
          if (h.o > a) return sB.hide(i);
          const u = ((T / 300) + h.o) % 1;
          sB.set(i, P.copy(h.a).addScaledVector(down, u * size * 0.12), 1 - u * 0.6);
        });
        sA.commit(); sB.commit();
      },
      readout: {
        key: [{ label: N_('process.key.acid'), color: '#ff4d4d' }, { label: N_('process.key.bicarbonate'), color: '#5bc8ff' }],
        note: N_('process.parietal.one_hour_meal'),
        series: [{ label: N_('process.gut.acid_output'), color: '#ff4d4d', fn: ACID, min: -0.05, max: 1.15 }],
        status: p => (p < 0.08 ? N_('process.parietal.resting_pumps_stored')
          : p < 0.3 ? N_('process.parietal.meal_tubulovesicles_fuse')
            : p < 0.68 ? N_('process.parietal.pumps_swap_h_for_k')
              : N_('process.parietal.pumps_pulled_back')),
        windows: { 0: [0.08, 0.3], 1: [0.2, 0.7], 2: [0.3, 0.68], 3: [0.3, 0.68] },
      },
    };
  },
};

// ------------------------------------------------------------------ enterocyte
const INSIDE = keys([[0, 0], [0.08, 0], [0.33, 1], [0.66, 1], [0.92, 0], [1, 0]]);

const enterocyte = {
  title: N_('process.enterocyte.absorbing_sugar_fat'), rate: 1, period: 9, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const vis = k.all.filter(m => m.visible), mv = k.one(/microvilli/);
    if (!mv) return { update() {} };
    const all = k.pts(vis, 6000), top = Math.max(...k.pts(mv, 2000).map(q => q.y));
    const ys = all.map(q => q.y), y0 = Math.min(...ys), h = top - y0;
    const c = centroid(all), size = k.size(vis), R = k.rng(21);
    const tips = k.pts(mv, 2000).filter(q => q.y > top - h * 0.03);
    const golgi = k.one(/golgi/), er = k.one(/endoplasmic|\ber\b/);
    const gp = golgi ? k.pts(golgi, 800) : [c], ep = er ? k.pts(er, 800) : [c];
    const half = Math.max(...all.map(q => Math.hypot(q.x - c.x, q.z - c.z))) * 0.75;
    const exit = () => { const a = R() * Math.PI * 2; return V(c.x + Math.cos(a) * half * 0.4, y0 - h * 0.06, c.z + Math.sin(a) * half * 0.4); };
    const side = () => { const a = R() * Math.PI * 2; return V(c.x + Math.cos(a) * half, y0 + h * (0.1 + R() * 0.2), c.z + Math.sin(a) * half); };
    const pick = a => a[Math.floor(R() * a.length)].clone();
    const N = 24;
    const glu = Array.from({ length: N }, () => { const s = pick(tips); return { s, m: V(c.x + (R() - 0.5) * half, y0 + h * (0.25 + R() * 0.4), c.z + (R() - 0.5) * half), e: exit(), o: R() * 0.06 }; });
    const na = glu.map(g => ({ s: g.s.clone().add(V(h * 0.01, 0, 0)), e: side(), o: g.o }));
    const fat = Array.from({ length: 10 }, () => ({ s: pick(tips), m: pick(ep), g: pick(gp), e: side(), o: R() * 0.06 }));
    const r = size * 0.011;
    const sG = k.swarm(N, new THREE.IcosahedronGeometry(r, 0), 0xffe066, { emissive: 0.9 });
    const sN = k.swarm(N, new THREE.SphereGeometry(r * 0.7, 8, 6), 0xffb347, { emissive: 0.9 });
    const sF = k.swarm(fat.length, new THREE.SphereGeometry(r * 1.2, 10, 8), 0xfff7e6, { emissive: 0.6 });
    for (const m of k.all.filter(m => /^membrane/.test(m.name))) k.opacity(m, Math.min(m.material.opacity, 0.35));   // the cell's own membrane, not the basement membrane
    const P = V(), path3 = (a, b, d, u) => (u < 0.5 ? P.copy(a).lerp(b, smooth(u * 2)) : P.copy(b).lerp(d, smooth(u * 2 - 1)));
    return {
      update(p) {
        glu.forEach((g, i) => {
          const u = (p - 0.05 - g.o) / 0.85;
          if (u < 0 || u > 1) return sG.hide(i);
          sG.set(i, path3(g.s, g.m, g.e, u));
          const n = na[i], w = (p - 0.05 - n.o) / 0.85;   // sodium rides in with the sugar, then is pumped out at the side
          if (w < 0 || w > 1) sN.hide(i); else sN.set(i, path3(n.s, g.m, n.e, w));
        });
        fat.forEach((f, i) => {
          const u = (p - 0.05 - f.o) / 0.85;
          if (u < 0 || u > 1) return sF.hide(i);
          const pos = u < 0.33 ? P.copy(f.s).lerp(f.m, smooth(u / 0.33)) : u < 0.66 ? P.copy(f.m).lerp(f.g, smooth((u - 0.33) / 0.33)) : P.copy(f.g).lerp(f.e, smooth((u - 0.66) / 0.34));
          sF.set(i, pos, 0.6 + 0.9 * smooth((u - 0.4) / 0.3));   // packed into bigger chylomicrons in the Golgi
        });
        sG.commit(); sN.commit(); sF.commit();
      },
      readout: {
        key: [{ label: N_('process.key.glucose'), color: '#ffe066' }, { label: N_('process.key.sodium'), color: '#ffb347' }, { label: N_('process.key.fats'), color: '#fff7e6' }],
        series: [{ label: N_('process.enterocyte.taken_up_inside'), color: '#ffe066', fn: INSIDE, min: -0.05, max: 1.15 }],
        status: p => (p < 0.33 ? N_('process.enterocyte.brush_border_sglt1')
          : p < 0.66 ? N_('process.enterocyte.across_er_golgi')
            : N_('process.enterocyte.out_glut2_chylomicrons')),
      },
    };
  },
};

// ------------------------------------------------------------------ myoglobin
const PO2 = keys([[0, 30], [0.15, 30], [0.35, 10], [0.48, 3], [0.7, 3], [0.85, 25], [1, 30]]);
const MB = p => { const x = PO2(p); return x / (x + 2.8); };
const HB = p => { const x = PO2(p) ** 2.7; return x / (x + 26 ** 2.7); };

const myoglobin = {
  title: N_('process.myoglobin.oxygen_store'), rate: 12, period: 120,
  setup(k) {
    const { V, THREE } = k;
    const heme = k.one(/heme/), glob = k.one(/globin/);
    if (!heme || !glob) return { update() {} };
    const hc = k.center(heme), gc = k.center(glob), out = hc.clone().sub(gc).normalize(), size = k.size([glob]);
    const R = k.rng(3), r = size * 0.05;
    k.opacity(glob, 0.35);   // see the heme and its oxygen inside the folded chain
    const bound = k.swarm(1, new THREE.CapsuleGeometry(r * 0.6, r, 4, 8), 0x46d0ff, { emissive: 1.2 });
    const NA = 10, amb = Array.from({ length: NA }, () => ({ d: V(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), o: R() * 7 }));
    const free = k.swarm(NA, new THREE.CapsuleGeometry(r * 0.6, r, 4, 8), 0x46d0ff, { emissive: 0.8 });
    const ug = k.glow(heme), deep = new THREE.Color(0.9, 0.06, 0.1), dark = new THREE.Color(0.1, 0.02, 0.25);   // bright red with O₂, purple without
    const P = V(), Q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), out), c0 = heme.material.color.clone();
    k.onDispose(() => heme.material.color.copy(c0));
    return {
      update(p, T) {
        const s = MB(p), away = smooth((0.82 - s) / 0.3);   // the O₂ leaves the iron once loading falls well below ~80%
        bound.set(0, P.copy(hc).addScaledVector(out, r * 1.2 + away * size * 0.55), 1, Q); bound.commit();
        heme.material.color.copy(dark).lerp(deep, 1 - away); ug.uFlat.value.copy(heme.material.color).multiplyScalar(0.25);
        const n = Math.round(PO2(p) / 30 * NA);
        amb.forEach((a, i) => {
          if (i >= n) return free.hide(i);
          const w = T * 0.04 + a.o;
          free.set(i, P.copy(gc).addScaledVector(a.d, size * (0.75 + 0.1 * Math.sin(w))).addScaledVector(out, 0.1 * size * Math.cos(w * 1.3)), 0.9);
        });
        free.commit();
      },
      readout: {
        key: [{ label: N_('process.key.oxygen'), color: '#46d0ff' }],
        note: N_('process.myoglobin.two_minutes_exercise'),
        series: [
          { label: N_('process.myoglobin.myoglobin_loaded'), color: '#ff4d5e', fn: MB, min: 0, max: 1.05 },
          { label: N_('process.myoglobin.haemoglobin_loaded'), color: '#9d8fff', fn: HB, min: 0, max: 1.05 },
        ],
        status: p => (p < 0.15 || p >= 0.85 ? N_('process.myoglobin.resting_muscle_loaded')
          : p < 0.45 ? N_('process.myoglobin.exercise_haemoglobin_first')
            : p < 0.72 ? N_('process.myoglobin.hard_work_myoglobin_releases')
              : N_('process.myoglobin.rest_reloads')),
      },
    };
  },
};

export default { cardiomyocyte, mitochondrion, parietal, enterocyte, myoglobin };
