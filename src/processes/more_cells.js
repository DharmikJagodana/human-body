// Four more cells at work, each on its own model.
//   cell            a protein is made and shipped out: mRNA leaves the nucleus through the pores, ribosomes on
//                   the rough ER build the protein into it, vesicles carry it to the Golgi, which finishes and
//                   packs it; a secretory vesicle fuses with the membrane and releases it (~30–60 min in all).
//   skeletal_fiber  a nerve impulse runs along the fibre and down the T-tubules; the sarcoplasmic reticulum
//                   releases calcium, the myofibrils shorten; calcium is pumped back and the fibre relaxes.
//   hepatocyte      after a meal, glucose from the sinusoid blood is stored as glycogen; albumin and other
//                   proteins go out into the blood; bile is secreted into the canaliculus on the other side.
//   podocyte        blood pressure pushes water and small molecules out of the capillary, through its basement
//                   membrane and the slits between the foot processes; albumin and blood cells stay in.
import { keys, smooth, centroid, window01 } from './kit.js';
import { N_ } from '../i18n/index.js';

const pick = (R, pts) => pts[Math.floor(R() * pts.length)];
const near = (pts, q) => pts.reduce((a, p) => (p.distanceToSquared(q) < a.distanceToSquared(q) ? p : a));

// ---------------------------------------------------------------- a typical cell
const cell = {
  title: N_('process.cell.making_and_exporting_a_protein'), rate: 1, period: 16, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const env = k.find(/nuclear_envelope|nuclear envelope/), pores = k.find(/nuclear_pores|nuclear pores/), rer = k.find(/rough_er|rough er/);
    const golgi = k.find(/golgi_apparatus|golgi apparatus/), pm = k.find(/plasma_membrane|plasma membrane/);
    if (!env.length || !rer.length || !golgi.length || !pm.length) return { update() {} };
    for (const m of pm) k.opacity(m, 0.22);
    for (const m of env) k.opacity(m, 0.55);
    const nucC = k.center(env), poreP = k.pts(pores.length ? pores : env, 1500), rerP = k.pts(rer, 2000), gP = k.pts(golgi, 1500), gC = centroid(gP);
    const pmP = k.pts(pm, 4000), R = k.rng(3), size = k.size(pm);
    // the outward face of the Golgi (trans side) points toward the membrane nearest it
    const exitPts = pmP.filter(q => q.clone().sub(gC).dot(gC.clone().sub(nucC)) > 0);
    const N = 26, jobs = Array.from({ length: N }, (_, i) => {
      const pore = pick(R, poreP), site = near(rerP, pore.clone().lerp(gC, 0.25 + 0.2 * R())), g1 = pick(R, gP), out = pick(R, exitPts.length ? exitPts : pmP);
      return { t0: (i / N) * 0.55, way: new k.Path([nucC.clone().lerp(pore, 0.6), pore, site, site.clone().lerp(g1, 0.5), g1, g1.clone().lerp(out, 0.5), out]) };
    });
    const rad = size * 0.008;
    const mrna = k.swarm(N, new THREE.CapsuleGeometry(rad * 0.45, rad * 3, 3, 6), 0x46b4ff, { emissive: 0.9 });
    const prot = k.swarm(N, new THREE.SphereGeometry(rad * 1.3, 10, 8), 0xffb21a, { emissive: 0.7 });
    const ves = k.swarm(N, new THREE.SphereGeometry(rad * 2.2, 12, 8), 0x7ad97a, { emissive: 0.25, opacity: 0.55 });
    const ug = golgi.map(m => k.glow(m)), ur = rer.map(m => k.glow(m)), P = V(), Q = new THREE.Quaternion();
    // stops along the way: [start, end] of each leg as a fraction of the job
    const LEG = [0, 0.12, 0.3, 0.45, 0.62, 0.8, 1];
    return {
      update(p, T) {
        let inR = 0, inG = 0;
        jobs.forEach((j, i) => {
          const t = (p - j.t0) / 0.42;   // each protein's trip takes 42% of the cycle
          if (t < 0 || t > 1) { mrna.hide(i); prot.hide(i); ves.hide(i); return; }
          // which leg: 0 nucleus→pore, 1 pore→ER, 2 in ER (translation), 3 ER→Golgi, 4 Golgi, 5 →membrane
          let leg = 0; while (leg < 5 && t > LEG[leg + 1]) leg++;
          const f = (t - LEG[leg]) / (LEG[leg + 1] - LEG[leg]), u = (leg + smooth(f)) / 6;
          j.way.at(u, P);
          if (leg < 2) { Q.setFromAxisAngle(V(0, 0, 1), T + i); mrna.set(i, P, 1, Q); prot.hide(i); ves.hide(i); }
          else if (leg === 2) { mrna.set(i, P, 1 - f, Q); prot.set(i, P, f); ves.hide(i); inR++; }
          else if (leg === 4) { mrna.hide(i); prot.set(i, P); ves.hide(i); inG++; }
          else { mrna.hide(i); prot.set(i, P, leg === 5 && f > 0.85 ? 1.6 : 1); ves.set(i, P, leg === 5 && f > 0.85 ? 1 - (f - 0.85) / 0.15 : 1); }
        });
        mrna.commit(); prot.commit(); ves.commit();
        for (const u of ur) u.uFlat.value.setRGB(0.1, 0.25, 0.5).multiplyScalar(Math.min(1, inR / 4) * 0.6);
        for (const u of ug) u.uFlat.value.setRGB(0.5, 0.35, 0.05).multiplyScalar(Math.min(1, inG / 4) * 0.6);
      },
      readout: {
        key: [{ label: N_('process.cell.mrna'), color: '#46b4ff' }, { label: N_('process.cell.protein'), color: '#ffb21a' }, { label: N_('process.cell.vesicle'), color: '#7ad97a' }],
        note: N_('process.cell.about_30_60_minutes'),
        status: p => p < 0.1 ? N_('process.cell.mrna_leaves_nucleus') : p < 0.25 ? N_('process.cell.ribosomes_on_er_build')
          : p < 0.45 ? N_('process.cell.vesicles_to_golgi') : p < 0.7 ? N_('process.cell.golgi_finishes_packs') : N_('process.cell.vesicle_fuses_releases'),
      },
    };
  },
};

// ---------------------------------------------------------------- skeletal muscle fibre
const AP = keys([[0, -90], [0.04, -90], [0.06, 30], [0.1, -90], [1, -90]]);
const CA = keys([[0, 0], [0.07, 0], [0.14, 1], [0.45, 0.8], [0.7, 0.05], [1, 0]]);
const FORCE = keys([[0, 0], [0.1, 0], [0.25, 1], [0.5, 0.85], [0.75, 0.05], [1, 0]]);
const fiber = {
  title: N_('process.fiber.one_twitch'), rate: 1 / 4, period: 0.2,
  setup(k) {
    const { V, THREE } = k;
    const sl = k.find(/sarcolemma/), tt = k.find(/t_tubules|t tubules/), sr = k.find(/sarcoplasmic/), mf = k.find(/myofibrils/);
    if (!mf.length) return { update() {} };
    const all = k.all.filter(m => m.visible && !m.userData.keep), pts = k.pts(all, 4000), c = centroid(pts), ax = V(1, 0, 0);
    let x0 = Infinity, x1 = -Infinity; for (const q of pts) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); }
    const path = new k.Path([V(x0, c.y, c.z), V(x1, c.y, c.z)]);
    for (const m of sl) k.opacity(m, 0.3);
    const wave = sl.map(m => { k.bindPath(m, path); const u = k.glow(m, { wave: true }); u.uGlowCol.value.set('#ffc94d'); u.uWidth.value = 0.08; return u; });
    const ut = tt.map(m => k.glow(m)), us = sr.map(m => k.glow(m)), um = mf.map(m => k.glow(m));
    const rigs = all.map(m => k.rig(m)), D = new THREE.Matrix4();
    const srP = k.pts(sr.length ? sr : mf, 3000), mfP = k.pts(mf, 3000), R = k.rng(5), N = 160, size = k.size(all);
    const ca = k.swarm(N, new THREE.SphereGeometry(size * 0.008, 6, 4), 0x9d8fff, { emissive: 1.2 });
    const cs = Array.from({ length: N }, () => { const a = pick(R, srP); return { a, b: near(mfP, a.clone().add(V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(size * 0.05))) }; });
    const P = V();
    return {
      update(p) {
        const sweep = (p - 0.04) / 0.08;
        for (const u of wave) { u.uFront.value = sweep > -0.2 && sweep < 1.3 ? sweep : -9; u.uGlow.value = 2; }
        for (const u of ut) u.uFlat.value.setRGB(0.6, 0.45, 0.05).multiplyScalar(window01(p, 0.06, 0.13, 0.02));
        const cv = CA(p), f = FORCE(p);
        for (const u of us) u.uFlat.value.setRGB(0.3, 0.25, 0.7).multiplyScalar(0.5 * cv);
        for (const u of um) u.uFlat.value.setRGB(0.5, 0.15, 0.15).multiplyScalar(0.35 * f);
        k.stretchAbout(c, ax, 1 - 0.12 * f, 1 + 0.055 * f, D);   // shorter and fatter: the volume stays the same
        for (const r of rigs) r.set(D);
        for (let i = 0; i < N; i++) {
          const q = cs[i], out = smooth((p - 0.07) / 0.07), back = smooth((p - 0.45) / 0.3);
          if (cv < 0.04) { ca.hide(i); continue; }
          ca.set(i, P.copy(q.a).lerp(q.b, out * (1 - back)).applyMatrix4(D));
        }
        ca.commit();
      },
      readout: {
        key: [{ label: N_('process.key.electrical_signal'), color: '#ffc94d' }, { label: N_('process.key.calcium'), color: '#9d8fff' }],
        series: [
          { label: N_('process.fiber.calcium'), color: '#9d8fff', fn: CA, min: -0.05, max: 1.15 },
          { label: N_('process.fiber.force'), color: '#ff6b6b', fn: FORCE, min: -0.05, max: 1.15 },
        ],
        status: p => p < 0.05 ? N_('process.fiber.nerve_signal_arrives') : p < 0.12 ? N_('process.fiber.impulse_runs_down_t_tubules')
          : p < 0.3 ? N_('process.fiber.calcium_released_shortens') : p < 0.7 ? N_('process.fiber.calcium_pumped_back') : N_('process.fiber.relaxed'),
      },
    };
  },
};

// ---------------------------------------------------------------- liver cell
const GLY = keys([[0, 0.3], [0.15, 0.3], [0.7, 1], [1, 0.3]]);
const hepatocyte = {
  title: N_('process.hepatocyte.storing_and_making'), rate: 1, period: 14, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const endo = k.find(/fenestrated/), can = k.find(/bile_canaliculus|bile canaliculus/), gly = k.find(/glycogen/), rbc = k.find(/red_blood_cell|red blood cell/);
    const mem = k.find(/^membrane|membrane/).filter(m => !/canalic/.test(m.name));
    if (!endo.length || !can.length) return { update() {} };
    for (const m of mem) k.opacity(m, 0.3);
    const eP = k.pts(endo, 3000), cP = k.pts(can, 1500), gP = k.pts(gly.length ? gly : mem, 2000), rer = k.pts(k.find(/rough_er|rough er/), 1500);
    const size = k.size(k.all.filter(m => m.visible)), R = k.rng(4), rad = size * 0.006;
    // the sinusoid: blood flows along it just past the endothelium
    let xmin = Infinity, xmax = -Infinity, ys = 0; for (const q of eP) { xmin = Math.min(xmin, q.x); xmax = Math.max(xmax, q.x); ys += q.y; } ys /= eP.length;
    const lane = (u, z, out) => out.set(xmin + (xmax - xmin) * u, ys + size * 0.05, z);
    const NB = 50, blood = k.swarm(NB, new THREE.SphereGeometry(rad, 6, 4), 0xff5a6a, { emissive: 0.4 });
    const bl = Array.from({ length: NB }, () => ({ u: R(), z: (R() - 0.5) * size * 0.5 }));
    const rbcR = rbc.map(m => ({ r: k.rig(m), c: k.center(m) })), M = new THREE.Matrix4();
    const mk = (n, col, em, a, b) => ({ sw: k.swarm(n, new THREE.SphereGeometry(rad * 1.1, 8, 6), col, { emissive: em }), js: Array.from({ length: n }, () => ({ a: a(), b: b(), t: R() })) });
    const glu = mk(40, 0xffe14d, 0.8, () => pick(R, eP), () => pick(R, gP));
    const alb = mk(30, 0x7ad97a, 0.7, () => pick(R, rer.length ? rer : gP), () => pick(R, eP));
    const bile = mk(40, 0xb8d41a, 0.9, () => pick(R, gP).clone().lerp(pick(R, cP), 0.3), () => pick(R, cP));
    const ug = gly.map(m => k.glow(m)), uc = can.map(m => k.glow(m)), P = V();
    const move = (g, dt, on, speed = 0.4) => { g.js.forEach((j, i) => { j.t = (j.t + dt * speed) % 1; if (!on) g.sw.hide(i); else g.sw.set(i, P.copy(j.a).lerp(j.b, smooth(j.t))); }); g.sw.commit(); };
    return {
      update(p, T, dt) {
        bl.forEach((b, i) => { b.u = (b.u + dt * 0.12) % 1; blood.set(i, lane(b.u, b.z, P)); }); blood.commit();
        for (const q of rbcR) { M.makeTranslation(((T * 0.12) % 1) * (xmax - xmin) - (q.c.x - xmin), 0, 0); q.r.set(M); }
        const meal = p > 0.1 && p < 0.7;
        move(glu, dt, meal, 0.5); move(alb, dt, true, 0.3); move(bile, dt, true, 0.35);
        for (const u of ug) u.uFlat.value.setRGB(0.45, 0.4, 0.05).multiplyScalar(0.6 * (GLY(p) - 0.3) / 0.7);
        for (const u of uc) u.uFlat.value.setRGB(0.3, 0.4, 0.02).multiplyScalar(0.5 + 0.3 * Math.sin(T * 2));
      },
      readout: {
        windows: { 2: [0.1, 0.7] },
        key: [{ label: N_('process.hepatocyte.glucose'), color: '#ffe14d' }, { label: N_('process.hepatocyte.albumin'), color: '#7ad97a' }, { label: N_('process.liver.bile'), color: '#b8d41a' }],
        series: [{ label: N_('process.hepatocyte.glycogen_store'), color: '#ffe14d', fn: GLY, min: 0, max: 1.1 }],
        status: p => p < 0.1 ? N_('process.hepatocyte.between_meals') : p < 0.7 ? N_('process.hepatocyte.after_meal_glucose_in') : N_('process.hepatocyte.glycogen_released_later'),
      },
    };
  },
};

// ---------------------------------------------------------------- podocyte
const podocyte = {
  title: N_('process.podocyte.the_kidney_filter'), rate: 1, period: 8, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const cap = k.find(/glomerular_capillaries|glomerular capillaries/), gbm = k.find(/basement/), fp = k.find(/foot_processes|foot processes/), bodyM = k.find(/cell_body|cell body/);
    if (!cap.length) return { update() {} };
    for (const m of bodyM) k.opacity(m, 0.5);
    const capP = k.pts(cap, 3000), fpP = k.pts(fp.length ? fp : gbm, 3000), R = k.rng(6), size = k.size(k.all.filter(m => m.visible));
    let yTop = -Infinity; for (const q of fpP) yTop = Math.max(yTop, q.y);
    const rad = size * 0.006;
    // blood flows along the capillaries (x); filtrate goes up through the barrier into Bowman's space
    const NW = 140, water = k.swarm(NW, new THREE.SphereGeometry(rad * 0.7, 6, 4), 0x46b4ff, { emissive: 0.8 });
    const ws = Array.from({ length: NW }, () => { const a = pick(R, capP); return { a, b: V(a.x + (R() - 0.5) * size * 0.05, yTop + size * (0.03 + 0.15 * R()), a.z), t: R(), v: 0.4 + 0.4 * R() }; });
    const NA = 30, alb = k.swarm(NA, new THREE.SphereGeometry(rad * 1.8, 10, 8), 0xffb21a, { emissive: 0.6 });
    const as = Array.from({ length: NA }, () => ({ a: pick(R, capP), t: R() }));
    const ugb = gbm.map(m => k.glow(m)), P = V();
    return {
      update(p, T, dt) {
        ws.forEach((w, i) => { w.t = (w.t + dt * 0.35 * w.v) % 1; water.set(i, P.copy(w.a).lerp(w.b, w.t)); }); water.commit();
        // albumin is turned back at the basement membrane and slit diaphragm: it bobs against it and stays in
        as.forEach((a, i) => { a.t = (a.t + dt * 0.5) % 1; const up = Math.sin(a.t * Math.PI) * size * 0.04; alb.set(i, P.copy(a.a).add(V(0, up, 0))); }); alb.commit();
        for (const u of ugb) u.uFlat.value.setRGB(0.1, 0.25, 0.45).multiplyScalar(0.35 + 0.15 * Math.sin(T * 3));
      },
      readout: {
        key: [{ label: N_('process.podocyte.water_and_small_molecules'), color: '#46b4ff' }, { label: N_('process.podocyte.albumin_kept_in'), color: '#ffb21a' }],
        note: N_('process.podocyte.180_l_a_day'),
        status: () => N_('process.podocyte.pressure_pushes_through_slits'),
      },
    };
  },
};

export default { cell, fiber, hepatocyte, podocyte };
