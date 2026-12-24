// The pancreas and the spleen at work, on the real BodyParts3D parts.
import { keys, centroid, smooth } from './kit.js';
import { N_ } from '../i18n/index.js';

const far = (k, m, from) => k.center(m).clone().sub(from).multiplyScalar(3).add(from);   // a point well beyond a vessel's outer end
const nearest = (pts, q) => pts.reduce((a, p) => (p.distanceToSquared(q) < a.distanceToSquared(q) ? p : a));

// ---------------------------------------------------------------- pancreas
// Acinar cells all through the gland secrete juice into tiny ducts that join the main pancreatic duct, which
// runs from the tail through the head into the duodenum (with the bile duct, at the ampulla). Between meals
// there is only a trickle. When acid chyme reaches the duodenum, secretin calls for a flood of bicarbonate-rich
// juice and CCK for the enzymes: ~1.5 L a day in all. The bicarbonate takes the chyme from pH ~2 to ~6–7.
// Meanwhile the islets release insulin into the veins, which drain to the portal vein and the liver.
const MEAL = 0.4;
const JUICE = keys([[0, 0.15], [MEAL, 0.15], [MEAL + 0.08, 1], [0.85, 1], [0.97, 0.15], [1, 0.15]], false);
const CHYME = keys([[0, 0], [MEAL - 0.02, 0], [MEAL + 0.04, 1], [0.85, 1], [0.95, 0], [1, 0]], false);
const INSULIN = keys([[0, 0.15], [MEAL + 0.05, 0.15], [0.7, 1], [0.9, 0.6], [1, 0.15]], false);
const PH = keys([[0, 6.5], [MEAL - 0.02, 6.5], [MEAL + 0.03, 2.5], [MEAL + 0.2, 6], [0.9, 6.5], [1, 6.5]], false);   // just past the ampulla
const P_STATE = p => p < MEAL ? N_('process.pancreas.between_meals_trickle')
  : p < MEAL + 0.08 ? N_('process.pancreas.acid_chyme_arrives_secretin_cck')
  : p < 0.85 ? N_('process.pancreas.juice_floods_bicarbonate_neutralises') : N_('process.pancreas.meal_passes_flow_slows');

const pancreas = {
  title: N_('process.pancreas.juice_and_insulin'), rate: 1, period: 20, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    // i18n-ignore: BodyParts3D part names used to find meshes (part names stay in English)
    const gland = k.byLabel('Parenchyma of pancreas') || k.byLabel('Pancreas'), duct = k.byLabel('Pancreatic duct'), duo = k.byLabel('Duodenum');
    if (!gland || !duct || !duo) return { update() {} };
    const gp = k.pts(gland, 4000), gc = centroid(gp), dp = k.pts(duo, 5000);
    // the ampulla: where the duct comes closest to the duodenum
    const ductPts = k.pts(duct, 1500);
    let amp = ductPts[0], best = Infinity;
    for (const q of ductPts) for (let i = 0; i < dp.length; i += 7) { const d = q.distanceToSquared(dp[i]); if (d < best) { best = d; amp = q; } }
    const dPath = k.tube(duct, amp, { toward: true, segs: 12 }), tail = dPath.pts[0];
    // the duodenum's own route: from the pylorus end (farther from the tail) round the C to the jejunum
    let cl = k.centreline(dp, 16);
    if (cl.pts[0].distanceTo(tail) < cl.pts.at(-1).distanceTo(tail)) cl = cl.reversed();
    const ampU = cl.project(amp);
    k.bindPath(duo, cl, { squeeze: true });
    const ug = k.glow(duo, { wave: true, squeeze: true });
    ug.uGlowCol.value.set('#ff6b9d'); ug.uWidth.value = 0.06; ug.uSq.value = 0.35;
    for (const m of [k.byLabel('Pancreas'), k.byLabel('Parenchyma of pancreas')].filter(Boolean)) k.opacity(m, 0.28);   // i18n-ignore: part names, matched not shown
    k.opacity(duo, 0.45);
    for (const m of k.find(/pancreatic duct tree/i)) k.opacity(m, 0.6);
    k.trail(dPath, 0x1fae6b, { radius: 0.0012, speed: 0.15, dash: 0.01, opacity: 0.95 });
    k.trail(cl, 0xe08a2b, { radius: 0.0016, speed: 0.08, dash: 0.015, opacity: 0.7 });

    // blood: arteries into the gland, the vein out (carrying insulin)
    const arts = k.find(/pancrea.*artery/i).map(m => k.tube(m, far(k, m, gc)));
    const veins = k.find(/pancreaticoduodenal vein/i).map(m => k.tube(m, gc));
    const sA = k.stream(arts, 0xff2b45, { n: 40, size: 0.0011, speed: 0.03, seed: 2 });
    const sV = k.stream(veins, 0x4a63ff, { n: 24, size: 0.0011, speed: 0.025, seed: 3 });
    const sI = k.stream(veins, 0xffc61a, { n: 14, size: 0.0009, speed: 0.025, emissive: 1, seed: 4 });

    // juice: made all through the gland, drains into the duct, down it and into the duodenum
    const R = k.rng(11), NJ = 90, juice = k.swarm(NJ, new THREE.SphereGeometry(0.0011, 8, 6), 0x2fd98a, { emissive: 0.9 });
    const newDrop = () => { const a = gp[Math.floor(R() * gp.length)].clone().lerp(gc, 0.25 * R()); const u = dPath.project(a); return { s: 0, a, u, t: 0, b: dPath.at(u) }; };
    const drops = Array.from({ length: NJ }, () => { const d = newDrop(); d.t = R(); return d; });
    // chyme: acid (orange) until it passes the ampulla, then neutral (tan)
    const NC = 36, acid = k.swarm(NC, new THREE.SphereGeometry(0.0022, 8, 6), 0xff6a1a, { emissive: 0.5 }), neut = k.swarm(NC, new THREE.SphereGeometry(0.0022, 8, 6), 0xd9b36b, { emissive: 0.3 });
    const chy = Array.from({ length: NC }, (_, i) => ({ u: i / NC, o: V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.006) }));
    const P = V();
    return {
      update(p, T, dt) {
        const j = JUICE(p);
        sA.step(dt, 0.6 + 0.6 * j); sV.step(dt, 0.6 + 0.6 * j); sI.step(dt, INSULIN(p), INSULIN(p) > 0.2 ? 1 : 0);
        for (let i = 0; i < NJ; i++) {
          const d = drops[i];
          if (d.s === 0) { d.t += dt * 0.5 * j; if (d.t >= 1) { d.s = 1; } P.copy(d.a).lerp(d.b, smooth(Math.min(1, d.t))); }
          else if (d.s === 1) { d.u += dt * 0.05 * j / dPath.len; if (d.u >= 1) { d.s = 2; d.u = ampU; } dPath.at(Math.min(1, d.u), P); }
          else { d.u += dt * 0.03 / cl.len; if (d.u > Math.min(1, ampU + 0.25)) Object.assign(d, newDrop()); cl.at(Math.min(1, d.u), P); }
          juice.set(i, P, j > 0.05 || d.s ? 1 : 0.6);
        }
        juice.commit();
        const c = CHYME(p);
        ug.uFront.value = c > 0.05 ? ((T * 0.12) % 1.3) - 0.15 : -9; ug.uGlow.value = 0.7 * c;
        for (let i = 0; i < NC; i++) {
          const b = chy[i]; b.u = (b.u + dt * 0.025 / cl.len) % 1;
          cl.at(b.u, P).add(b.o);
          const show = c * (b.u < (p - MEAL + 0.02) * 4 ? 1 : 0) > 0.05;   // the meal arrives from the pylorus end
          const past = b.u > ampU;
          acid.set(i, P, show && !past ? 1 : 0); neut.set(i, P, show && past ? 1 : 0);
        }
        acid.commit(); neut.commit();
      },
      readout: {
        key: [{ label: N_('process.pancreas.pancreatic_juice'), color: '#2fd98a' }, { label: N_('process.pancreas.acid_chyme'), color: '#ff6a1a' },
          { label: N_('process.pancreas.neutralised_chyme'), color: '#d9b36b' }, { label: N_('process.pancreas.insulin'), color: '#ffc61a' }],
        note: N_('process.pancreas.about_1_5_l_juice_a_day'),
        xLabel: N_('process.liver.one_meal'),
        series: [
          { label: N_('process.pancreas.juice_flow'), color: '#2fd98a', fn: JUICE, min: -0.05, max: 1.1 },
          { label: N_('process.pancreas.duodenal_ph'), color: '#ff6a1a', fn: PH, min: 1.5, max: 7.5 },
        ],
        status: P_STATE,
        windows: { 1: [MEAL + 0.08, 0.85], 2: [MEAL + 0.08, 0.85], 3: [MEAL, 0.85], 4: [0.5, 0.9] },
      },
    };
  },
};

// ---------------------------------------------------------------- spleen
// Blood (~5% of the heart's output) arrives in the splenic artery. In the red pulp it leaves the vessels and
// must squeeze through slits only ~0.5–1 µm wide to get back into the venous sinuses. Healthy red cells bend
// and pass; old, stiff ones (~120 days) get stuck and are eaten by macrophages, and the iron from their
// haemoglobin leaves in the splenic vein for the liver and bone marrow to reuse.
const S_STATE = p => p < 0.5 ? N_('process.spleen.red_cells_squeeze_through_pulp') : N_('process.spleen.old_cells_caught_iron_out');
const spleen = {
  title: N_('process.spleen.filtering_red_cells'), rate: 1, period: 10, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const spl = k.byLabel('Spleen'); if (!spl) return { update() {} };   // i18n-ignore: part names, matched not shown
    const sp = k.pts(spl, 4000), sc = centroid(sp);
    const artMs = k.find(/splenic artery/i), veinMs = k.find(/splenic vein/i);
    const arts = artMs.map(m => k.tube(m, far(k, m, sc))), veins = veinMs.map(m => k.tube(m, sc));
    const hil = artMs.length ? nearest(k.pts(artMs, 2000), sc) : sc.clone(), out = veinMs.length ? nearest(k.pts(veinMs, 2000), sc) : sc.clone();
    k.opacity(spl, 0.3);
    for (const a of arts) k.trail(a, 0xff1f3d, { radius: 0.0012, speed: 0.3, dash: 0.012, opacity: 0.9 });
    for (const v of veins) k.trail(v, 0x2f4dff, { radius: 0.0014, speed: 0.3, dash: 0.012, opacity: 0.9 });
    const sA = k.stream(arts, 0xff2b45, { n: 50, size: 0.0016, speed: 0.04, seed: 2 });
    const sV = k.stream(veins, 0x7a1f3a, { n: 50, size: 0.0016, speed: 0.04, seed: 3 });
    const sFe = k.stream(veins, 0xffb21a, { n: 10, size: 0.0011, speed: 0.04, emissive: 1, seed: 4 });
    // red cells through the pulp: in at the hilum, a winding way through, out to the vein; ~1 in 6 is old and is caught
    const R = k.rng(6), N = 60;
    const inside = () => sc.clone().lerp(sp[Math.floor(R() * sp.length)], 0.25 + 0.55 * R());
    const newCell = () => { const old = R() < 0.17; return { old, way: new k.Path([hil, inside(), inside(), out]), u: 0, eat: 0 }; };
    const cells = Array.from({ length: N }, () => { const c = newCell(); c.u = R(); return c; });
    const young = k.swarm(N, new THREE.SphereGeometry(0.0022, 10, 8), 0xe8303f, { emissive: 0.4 });
    const oldS = k.swarm(N, new THREE.SphereGeometry(0.0022, 10, 8), 0x5a1428, { emissive: 0.2 });
    const iron = k.swarm(N, new THREE.SphereGeometry(0.001, 8, 6), 0xffb21a, { emissive: 1 });
    const P = V();
    return {
      update(p, T, dt) {
        sA.step(dt); sV.step(dt); sFe.step(dt);
        for (let i = 0; i < N; i++) {
          const c = cells[i];
          if (c.old && c.u > 0.62) {   // stuck at a slit: eaten over ~2 s, its iron set free
            c.eat += dt * 0.5;
            c.way.at(0.62, P);
            oldS.set(i, P, Math.max(0, 1 - c.eat)); young.hide(i);
            iron.set(i, P.clone().lerp(out, smooth(Math.max(0, c.eat - 0.6) / 0.8)), c.eat > 0.6 && c.eat < 1.4 ? 1 : 0);
            if (c.eat > 1.4) Object.assign(cells[i], newCell());
            continue;
          }
          c.u += dt * 0.12 * (c.u > 0.3 && c.u < 0.75 ? 0.45 : 1);   // slow through the narrow slits
          if (c.u >= 1) Object.assign(cells[i], newCell());
          c.way.at(c.u, P);
          (c.old ? oldS : young).set(i, P); (c.old ? young : oldS).hide(i); iron.hide(i);
        }
        young.commit(); oldS.commit(); iron.commit();
      },
      readout: {
        key: [{ label: N_('process.spleen.healthy_red_cell'), color: '#e8303f' }, { label: N_('process.spleen.old_red_cell'), color: '#5a1428' },
          { label: N_('process.spleen.iron'), color: '#ffb21a' }],
        note: N_('process.spleen.about_5_percent_of_output'),
        status: S_STATE,
        windows: {},
      },
    };
  },
};

export default { pancreas, spleen };
