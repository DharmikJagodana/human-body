// Five tissues at work, each on its own model.
//   artery_wall  each heartbeat stretches the wall (pressure 80 → 120 mmHg); its elastic laminae store the
//                stretch and recoil in diastole, which keeps blood moving between beats.
//   bone         an osteon is living tissue: blood in its central canal feeds the osteocytes through tiny
//                canaliculi; red marrow sends new blood cells into the veins (~2 million red cells a second).
//   colon_crypt  stem cells at the bottom divide; their daughters climb the crypt and are shed at the top
//                ~5 days later. Goblet cells keep the surface covered in mucus; water is absorbed.
//   skin         keeping 37 °C: when hot, sweat glands pour sweat onto the surface and the capillary loops
//                open to lose heat; when cold, the loops close and arrector pili muscles lift the hairs.
//   spleen_pulp  blood from the central arteriole runs into the red pulp cords and must squeeze between the
//                ring fibres into the sinusoids; old, stiff red cells get stuck and macrophages eat them.
import { keys, smooth, centroid, window01, rbcGeometry } from './kit.js';
import { N_ } from '../i18n/index.js';

const pick = (R, pts) => pts[Math.floor(R() * pts.length)];
const near = (pts, q) => pts.reduce((a, p) => (p.distanceToSquared(q) < a.distanceToSquared(q) ? p : a));
const ext = (pts, f) => pts.reduce((a, p) => (f(p) > f(a) ? p : a));

// ---------------------------------------------------------------- artery wall
const PRESS = keys([[0, 80], [0.08, 80], [0.2, 120], [0.35, 105], [0.4, 95], [0.45, 98], [1, 80]]);
const artery = {
  title: N_('process.artery.wall_with_each_beat'), rate: 1 / 3, period: 0.83,
  setup(k) {
    const { V, THREE } = k;
    const endo = k.find(/endothelium/).filter(m => !/nuclei/.test(m.name)), lam = k.find(/elastic lamina/);
    const wall = k.all.filter(m => m.visible && !m.userData.keep && !/vasa vasorum|nervi/.test(m.userData.label + ' ' + m.name.replace(/_/g, ' ')));
    if (!endo.length) return { update() {} };
    const all = k.pts(wall, 4000), eP = k.pts(endo, 1500), size = k.size(wall);
    const xIn = centroid(eP).x, xOut = ext(all, p => p.x).x, c = centroid(all);
    let y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (const q of all) { y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); z0 = Math.min(z0, q.z); z1 = Math.max(z1, q.z); }
    const rigs = wall.map(m => k.rig(m)), D = new THREE.Matrix4(), M = new THREE.Matrix4();
    const ul = lam.map(m => k.glow(m)), R = k.rng(3), NB = 140;
    // the lumen: blood beside the endothelium, flowing along the vessel (y)
    const blood = k.swarm(NB, rbcGeometry(size * 0.03), 0xd0202e, { emissive: 0.12 });   // red cells: biconcave discs that tumble as they go
    const bs = Array.from({ length: NB }, () => ({ u: R(), x: xIn - size * (0.03 + 0.25 * R()), z: z0 + (z1 - z0) * R(),
      q: new THREE.Quaternion().setFromEuler(new THREE.Euler(R() * 6.3, R() * 6.3, 0)), spin: new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), w: 0.5 + R() }));
    const Q = new THREE.Quaternion();
    const vv = [k.find(/vasa vasorum artery/), k.find(/vasa vasorum vein/)];
    const sA = k.stream(vv[0].map(m => k.tube(m, V(xOut, c.y, c.z))), 0xff2b45, { n: 20, size: size * 0.005, speed: size * 0.05, seed: 2 });
    const sV = k.stream(vv[1].map(m => k.tube(m, V(xIn, c.y, c.z))), 0x4a63ff, { n: 20, size: size * 0.005, speed: size * 0.05, seed: 3 });
    const P = V(); let u = 0;
    return {
      update(p, T, dt) {
        const s = (PRESS(p) - 80) / 40;
        // the lumen widens: the inner layers move outward and the wall thins (~10% at each beat)
        k.stretchAbout(V(xOut, c.y, c.z), V(1, 0, 0), 1 - 0.1 * s, 1 + 0.01 * s, D); rigs.forEach(r => r.set(D));
        for (const g of ul) g.uFlat.value.setRGB(0.55, 0.45, 0.05).multiplyScalar(0.7 * s);
        u += dt * (0.3 + 1.6 * s);   // blood surges in systole and keeps moving in diastole (the recoil)
        bs.forEach((b, i) => blood.set(i, P.set(b.x - size * 0.03 * s, y0 + (y1 - y0) * ((b.u + u * 0.25) % 1), b.z), 1, Q.setFromAxisAngle(b.spin, u * b.w).premultiply(b.q)));
        blood.commit(); sA.step(dt * 3); sV.step(dt * 3);
      },
      readout: {
        key: [{ label: N_('process.artery.elastic_stretch'), color: '#e0c020' }],
        note: N_('process.heart.72_beats_minute'),
        series: [{ label: N_('process.artery.pressure_mmhg'), color: '#ff6b6b', fn: PRESS, min: 70, max: 130 }],
        status: p => p < 0.08 ? N_('process.artery.between_beats') : p < 0.25 ? N_('process.artery.beat_stretches_wall') : N_('process.artery.laminae_recoil'),
      },
    };
  },
};

// ---------------------------------------------------------------- bone
const bone = {
  title: N_('process.bone.living_bone'), rate: 1, period: 10, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const art = k.find(/blood vessels artery/), vein = k.find(/blood vessels vein/), cn = k.find(/canaliculi/), oc = k.find(/osteocytes/), mar = k.find(/red marrow/);
    if (!art.length) return { update() {} };
    const size = k.size(k.all.filter(m => m.visible)), R = k.rng(7);
    const top = V(0, 10, 0);
    // vessels run along the canals: arteries carry blood in from the periosteum end, veins out
    // each vessel mesh holds several separate vessels: one route per piece, so lines don't jump between them
    const pieces = ms => ms.flatMap(m => k.split(m)).filter(q => k.size([q]) > size * 0.05);
    const aM = pieces(art), vM = pieces(vein);
    const aP = aM.map(m => k.tube(m, top)), vP = vM.map(m => k.tube(m, top, { toward: true }));
    for (const q of aP) if (q) k.trail(q, 0xff1f3d, { radius: size * 0.004, speed: 0.4, dash: size * 0.03, opacity: 0.8 });
    for (const q of vP) if (q) k.trail(q, 0x2f4dff, { radius: size * 0.004, speed: 0.4, dash: size * 0.03, opacity: 0.8 });
    const sA = k.stream(aP, 0xff2b45, { n: 40, size: size * 0.006, speed: size * 0.08, seed: 2 });
    const sV = k.stream(vP, 0x4a63ff, { n: 40, size: size * 0.006, speed: size * 0.08, seed: 3 });
    // nutrients and oxygen: from the canal out through the canaliculi to each osteocyte
    const cP = k.pts(oc.length ? oc : cn, 3000), vesP = k.pts(aM.length + vM.length ? [...aM, ...vM] : [...art, ...vein], 2000), NN = 90;
    const nut = k.swarm(NN, new THREE.SphereGeometry(size * 0.006, 6, 4), 0xffd23f, { emissive: 1.2 });
    const ns = Array.from({ length: NN }, () => { const b = pick(R, cP); return { a: near(vesP, b), b, t: R() }; });
    // red marrow: new blood cells into the veins
    const mP = k.pts(mar, 1500), NM = 30;
    const cells = k.swarm(NM, rbcGeometry(size * 0.018), 0xd0202e, { emissive: 0.15 });
    const ms = Array.from({ length: NM }, () => { const a = pick(R, mP); return { a, b: near(vesP, a), t: R() }; });
    const uo = oc.map(m => k.glow(m)), P = V();
    return {
      update(p, T, dt) {
        sA.step(dt); sV.step(dt);
        ns.forEach((n, i) => { n.t = (n.t + dt * 0.3) % 1; nut.set(i, P.copy(n.a).lerp(n.b, n.t), 1 - 0.5 * n.t); }); nut.commit();
        ms.forEach((m, i) => { m.t = (m.t + dt * 0.2) % 1; cells.set(i, P.copy(m.a).lerp(m.b, smooth(m.t))); }); cells.commit();
        for (const u of uo) u.uFlat.value.setRGB(0.4, 0.3, 0.05).multiplyScalar(0.3 + 0.2 * Math.sin(T * 2));
      },
      readout: {
        key: [{ label: N_('process.key.oxygen_rich_blood'), color: '#ff2b45' }, { label: N_('process.bone.nutrients'), color: '#ffd23f' }, { label: N_('process.bone.new_blood_cells'), color: '#e8303f' }],
        note: N_('process.bone.renewed_every_10_years'),
        status: () => N_('process.bone.canals_feed_osteocytes'),
      },
    };
  },
};

// ---------------------------------------------------------------- colon crypt
const crypt = {
  title: N_('process.crypt.cells_climb_and_shed'), rate: 432000 / 10, period: 432000,
  setup(k) {
    const { V, THREE } = k;
    const stem = k.find(/stem cells/), epi = k.find(/colonocytes|goblet cells/), mouths = k.find(/goblet mouths/), mucus = k.find(/mucus layer/), surf = k.find(/surface epithelium/);
    if (!stem.length || !epi.length) return { update() {} };
    const sP = k.pts(stem, 1500), eP = k.pts(epi, 6000), size = k.size(k.all.filter(m => m.visible)), R = k.rng(5);
    let yTop = -Infinity; for (const q of eP) yTop = Math.max(yTop, q.y);
    // a path for each new cell: from a stem cell straight up the crypt wall, step by step
    const NB = 10, bins = Array.from({ length: NB }, (_, i) => i);
    const yS = centroid(sP).y, way = s => new k.Path([s, ...bins.map(i => near(eP, V(s.x, yS + (yTop - yS) * (i + 1) / NB, s.z)))]);
    const NC = 80, cells = k.swarm(NC, new THREE.SphereGeometry(size * 0.012, 10, 8), 0x46c8a0, { emissive: 0.5 });
    const cs = Array.from({ length: NC }, () => ({ w: way(pick(R, sP)), t0: R() }));
    const mP = k.pts(mouths.length ? mouths : surf, 1500), NM = 90;
    let yMu = yTop; for (const q of k.pts(mucus, 300)) yMu = Math.max(yMu, q.y);
    const muc = k.swarm(NM, new THREE.SphereGeometry(size * 0.01, 6, 4), 0x9ad0ff, { emissive: 0.6, opacity: 0.8 });
    const ms = Array.from({ length: NM }, () => { const a = pick(R, mP); return { a, b: V(a.x + (R() - 0.5) * size * 0.06, yMu + size * 0.03 * R(), a.z + (R() - 0.5) * size * 0.06), t: R() }; });
    const us = stem.map(m => k.glow(m)), P = V();
    return {
      update(p, T, dt) {
        for (const u of us) u.uFlat.value.setRGB(0.1, 0.5, 0.35).multiplyScalar(0.3 + 0.3 * Math.max(0, Math.sin(p * Math.PI * 16)));
        cs.forEach((c, i) => {
          const t = (p + c.t0) % 1;   // ~5 days from birth to shedding
          c.w.at(Math.min(1, t / 0.92), P);
          if (t > 0.92) P.y += size * 0.25 * (t - 0.92) / 0.08;   // shed into the gut
          cells.set(i, P, t > 0.92 ? 1 - (t - 0.92) / 0.08 : Math.min(1, t / 0.05));
        });
        cells.commit();
        ms.forEach((m, i) => { m.t = (m.t + dt * 4e-6) % 1; muc.set(i, P.copy(m.a).lerp(m.b, smooth(m.t))); }); muc.commit();
      },
      readout: {
        key: [{ label: N_('process.crypt.new_cell'), color: '#46c8a0' }, { label: N_('process.crypt.mucus'), color: '#9ad0ff' }],
        note: N_('process.crypt.lining_renewed_5_days'),
        status: p => p < 0.3 ? N_('process.crypt.stem_cells_divide') : p < 0.8 ? N_('process.crypt.daughters_climb_mature') : N_('process.crypt.shed_at_top'),
      },
    };
  },
};

// ---------------------------------------------------------------- skin
const HOT = keys([[0, 0], [0.05, 0], [0.12, 1], [0.42, 1], [0.5, 0], [1, 0]]);
const COLD = keys([[0, 0], [0.55, 0], [0.62, 1], [0.9, 1], [0.97, 0], [1, 0]]);
const TEMP = p => 37 + 0.6 * HOT(p) - 0.5 * COLD(p);
const skin = {
  title: N_('process.skin.keeping_37'), rate: 1, period: 20, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const sweat = k.find(/sweat gland/), caps = k.find(/capillary loops/), arr = k.find(/arrector/), hair = k.find(/hair shaft|hair follicle|sebaceous|dermal papilla/);
    const art = k.find(/arteries/), vein = k.find(/veins/), corn = k.find(/stratum corneum/);
    if (!sweat.length) return { update() {} };
    const size = k.size(k.all.filter(m => m.visible)), R = k.rng(6);
    const swP = k.pts(sweat, 2000), surfY = ext(k.pts(corn.length ? corn : sweat, 1000), p => p.y).y;
    const duct = swP.filter(q => q.y > ext(swP, p => -p.y).y + size * 0.15), coil = swP.filter(q => !duct.includes(q));
    const top = ext(swP, p => p.y), NS = 80;
    const drops = k.swarm(NS, new THREE.SphereGeometry(size * 0.008, 8, 6), 0x46b4ff, { emissive: 0.8 });
    const ds = Array.from({ length: NS }, () => ({ a: pick(R, coil.length ? coil : swP), t: R(), o: V((R() - 0.5) * size * 0.2, 0, (R() - 0.5) * size * 0.05) }));
    const ductPath = new k.Path([...duct].sort((a, b) => a.y - b.y).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 12)) === 0).concat([V(top.x, surfY + size * 0.01, top.z)]));
    // goosebumps: the arrector pili pulls the follicle upright, about its top at the surface
    const hP = k.pts(hair, 3000), fol = k.pts(k.find(/hair follicle/), 1000);
    const pivot = fol.length ? ext(fol, p => p.y) : ext(hP, p => p.y), deep = fol.length ? ext(fol, p => -p.y) : centroid(hP);
    const lean = deep.clone().sub(pivot).normalize(), axis = lean.clone().cross(V(0, -1, 0)).normalize();
    const rigs = [...hair, ...arr].map(m => k.rig(m)), D = new THREE.Matrix4();
    const uc = caps.map(m => k.glow(m)), ua = arr.map(m => k.glow(m));
    const sA = k.stream(art.map(m => k.tube(m, V(0, -10, 0))), 0xff2b45, { n: 30, size: size * 0.006, speed: size * 0.06, seed: 2 });
    const sV = k.stream(vein.map(m => k.tube(m, V(0, -10, 0), { toward: true })), 0x4a63ff, { n: 30, size: size * 0.006, speed: size * 0.06, seed: 3 });
    const P = V();
    return {
      update(p, T, dt) {
        const h = HOT(p), c = COLD(p);
        ds.forEach((d, i) => {
          d.t = (d.t + dt * 0.35) % 1;
          if (h < 0.05) { drops.hide(i); return; }
          if (d.t < 0.2) P.copy(d.a); else if (d.t < 0.8) ductPath.at((d.t - 0.2) / 0.6, P); else P.copy(ductPath.at(1)).addScaledVector(d.o, (d.t - 0.8) / 0.2);
          drops.set(i, P, h);
        });
        drops.commit();
        for (const u of uc) u.uFlat.value.setRGB(0.6, 0.05, 0.1).multiplyScalar(0.7 * h - 0.0 * c);
        for (const u of ua) u.uFlat.value.setRGB(0.6, 0.2, 0.1).multiplyScalar(0.8 * c);
        if (axis.lengthSq() > 0.1) { k.rotAbout(pivot, axis, 0.35 * c, D); rigs.forEach(r => r.set(D)); }
        sA.step(dt, 0.4 + 1.2 * h - 0.3 * c); sV.step(dt, 0.4 + 1.2 * h - 0.3 * c);
      },
      readout: {
        key: [{ label: N_('process.skin.sweat'), color: '#46b4ff' }],
        series: [{ label: N_('process.skin.core_temperature'), color: '#ff6b6b', fn: TEMP, min: 36.2, max: 37.8 }],
        status: p => p < 0.05 ? N_('process.skin.comfortable') : p < 0.5 ? N_('process.skin.hot_sweat_loops_open')
          : p < 0.55 ? N_('process.skin.comfortable') : p < 0.95 ? N_('process.skin.cold_loops_close_hairs_rise') : N_('process.skin.comfortable'),
      },
    };
  },
};

// ---------------------------------------------------------------- spleen red pulp
const spleenPulp = {
  title: N_('process.spleen.filtering_red_cells'), rate: 1, period: 12, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const art = k.find(/central arteriole/), pen = k.find(/penicillar/), sin = k.find(/sinusoids/), mac = k.find(/macrophages/), rbcM = k.find(/red blood cells/);
    if (!art.length || !sin.length) return { update() {} };
    for (const m of rbcM) m.visible = false;
    k.onDispose(() => { for (const m of rbcM) m.visible = true; });
    for (const m of sin) k.opacity(m, 0.45);
    const size = k.size(k.all.filter(m => m.visible)), R = k.rng(9);
    const aP = k.pts(art, 1500), pP = k.pts(pen.length ? pen : art, 1500), sP = k.pts(sin, 3000), mP = k.pts(mac, 2000);
    const cords = k.pts(k.find(/reticular fibres/), 2000);
    const start = ext(aP, p => -p.x);
    const newCell = () => {
      const p1 = pick(R, pP), a1 = near(aP, p1), c1 = pick(R, cords.length ? cords : sP).clone().lerp(p1, 0.3), s1 = near(sP, c1), s2 = pick(R, sP);
      return { old: R() < 0.15, way: new k.Path([start, a1, p1, c1, s1, s1.clone().lerp(s2, 0.3)]), m: near(mP, c1), u: 0 };
    };
    const N = 70, cs = Array.from({ length: N }, () => { const c = newCell(); c.u = R(); return c; });
    const geo = rbcGeometry(size * 0.036);
    const young = k.swarm(N, geo, 0xe8303f, { emissive: 0.35 }), old = k.swarm(N, geo, 0x5a1428, { emissive: 0.2 });
    const um = mac.map(m => k.glow(m)), P = V(), Q = new THREE.Quaternion();
    return {
      update(p, T, dt) {
        let eating = 0;
        cs.forEach((c, i) => {
          // slow in the cords and the slits between ring fibres (u 0.5–0.85)
          c.u += dt * 0.12 * (c.u > 0.45 && c.u < 0.85 ? 0.35 : 1);
          Q.setFromAxisAngle(V(Math.sin(i), Math.cos(i), 0.3).normalize(), T * 0.7 + i);
          if (c.old && c.u > 0.6) {   // stuck at a slit: a macrophage takes it in and breaks it down
            const e = (c.u - 0.6) / 0.25; eating++;
            old.set(i, P.copy(c.way.at(0.6)).lerp(c.m, smooth(e)), Math.max(0, 1 - e), Q); young.hide(i);
            if (e >= 1) Object.assign(c, newCell());
            return;
          }
          if (c.u >= 1) Object.assign(c, newCell());
          c.way.at(Math.min(1, c.u), P);
          (c.old ? old : young).set(i, P, 1, Q); (c.old ? young : old).hide(i);
        });
        young.commit(); old.commit();
        for (const u of um) u.uFlat.value.setRGB(0.5, 0.25, 0.05).multiplyScalar(Math.min(1, eating / 3) * 0.5);
      },
      readout: {
        key: [{ label: N_('process.spleen.healthy_red_cell'), color: '#e8303f' }, { label: N_('process.spleen.old_red_cell'), color: '#5a1428' }],
        status: p => p < 0.5 ? N_('process.spleen.red_cells_squeeze_through_pulp') : N_('process.spleen.old_cells_caught_iron_out'),
      },
    };
  },
};

export default { artery, bone, crypt, skin, spleenPulp };
