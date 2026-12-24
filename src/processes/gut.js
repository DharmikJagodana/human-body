// Digestion, from the gut wall down to its cells.
// Small intestine: after a meal the wall mostly does segmentation, rings of muscle that contract and relax in
//   place, alternating with the bands between them, to mix food with enzymes. About 12 a minute in the
//   duodenum, falling to about 8 in the ileum (the basic electrical rhythm).
// Large intestine: the haustra churn slowly; a few times a day a mass movement sweeps the contents from the
//   transverse colon into the descending colon and toward the rectum.
// Villus: sugars and amino acids cross the enterocytes into the capillaries; fats, packed as chylomicrons,
//   enter the central lacteal. The villus shortens now and then, which pumps the lacteal.
// Gastric pit: parietal cells pour acid (H⁺ and Cl⁻) into the gland, chief cells pepsinogen; surface cells
//   make mucus. Over a meal the food first buffers the acid, then acid secretion brings the pH back down.
// Liver lobule: blood from the portal veins and hepatic arteries flows inward along the sinusoids to the
//   central vein (about 10 s); bile flows outward in the canaliculi to the bile ductules.
import { smooth, keys, centroid, clamp01 } from './kit.js';
import { N_, t } from '../i18n/index.js';

const PINK = '#ff6b9d';

// ---------------------------------------------------------------- small intestine: segmentation
const SEG = { duodenum: 6, jejunum: 5, ileum: 4 };   // contractions per 30 s cycle
const small = {
  title: N_('process.gut.segmentation_mixing_meal'), rate: 1, period: 30,
  setup(k) {
    const segs = k.find(/duodenum|jejunum|ileum|ileocecal/i), R = k.rng(9);
    const parts = segs.map(m => {
      const pts = k.pts(m, 1600), s = k.size([m]);
      const path = k.centreline(pts, Math.max(4, Math.min(24, Math.round(s / 0.012))));
      k.bindPath(m, path, { squeeze: true });
      const u = k.glow(m, { wave: true, squeeze: true });
      u.uGlowCol.value.set(PINK); u.uRings.value = Math.max(1, path.len / 0.022); u.uSq.value = 0.42; u.uGlow.value = 0.8;
      const lab = (m.userData.label || '').toLowerCase();
      k.opacity(m, 0.5);   // see the chyme inside
      return { u, path, ringN: u.uRings.value, f: lab.includes('duoden') ? SEG.duodenum : lab.includes('jejun') ? SEG.jejunum : SEG.ileum, ph: R() };
    });
    if (!parts.length) return { update() {} };
    // chyme: lumps between the rings, pushed back and forth as the rings take turns (mixing), creeping on slowly
    const { V, THREE } = k, tot = parts.reduce((a, q) => a + q.path.len, 0), NC = 160;
    const chyme = k.swarm(NC, new THREE.SphereGeometry(0.0028, 8, 6), 0xd9a35b, { emissive: 0.3 });
    const lumps = Array.from({ length: NC }, (_, i) => { let r = (i + 0.5) / NC * tot, q = parts[0]; for (const x of parts) { q = x; if ((r -= x.path.len) <= 0) break; } return { q, u: R(), o: V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(0.006) }; });
    // blood: in down the superior mesenteric artery, out up the vein with what was absorbed (to the liver)
    const top = V(0, 1e3, 0), sma = k.find(/superior mesenteric artery/i), smv = k.find(/superior mesenteric vein/i);
    const aP = sma.map(m => k.tube(m, top)), vP = smv.map(m => k.tube(m, top, { toward: true }));
    for (const m of [...sma, ...smv]) k.opacity(m, 0.4);
    for (const q of aP) if (q) k.trail(q, 0xff1f3d, { radius: 0.0015, speed: 0.4, dash: 0.015, opacity: 0.9 });
    for (const q of vP) if (q) k.trail(q, 0x7a4dff, { radius: 0.0015, speed: 0.4, dash: 0.015, opacity: 0.9 });
    const sA = k.stream(aP, 0xff2b45, { n: 30, size: 0.002, speed: 0.04, seed: 3 });
    const sV = k.stream(vP, 0x8e5cff, { n: 30, size: 0.002, speed: 0.035, seed: 4 });
    const P = V();
    return {
      update(p, T, dt) {
        for (const q of parts) {
          const s = Math.sin(2 * Math.PI * (p * q.f + q.ph));
          q.u.uRingA.value = Math.max(0, s); q.u.uRingB.value = Math.max(0, -s);
          q.s = s;
        }
        for (let i = 0; i < NC; i++) {
          const b = lumps[i], q = b.q, n = Math.max(1, q.ringN);
          b.u = (b.u + dt * 0.002 / q.path.len) % 1;   // net forward ~2 mm a second of this cycle (really ~1 cm a minute)
          // a lump sits between rings: squeezed toward the set that is relaxed (half a ring spacing each way)
          const cell = Math.floor(b.u * n), x = b.u * n - cell, shift = 0.25 * q.s * Math.sign(x - 0.5 || 1);
          const u = (cell + Math.min(0.95, Math.max(0.05, x + shift * Math.abs(Math.sin(Math.PI * x))))) / n;
          chyme.set(i, q.path.at(Math.min(1, u), P).add(b.o));
        }
        chyme.commit(); sA.step(dt); sV.step(dt);
      },
      readout: {
        note: N_('process.gut.12_minute_in_duodenum_8'),
        xLabel: N_('process.gut.30_seconds'),
        series: [
          { label: N_('process.gut.duodenum'), color: '#ff6b9d', fn: p => Math.max(0, Math.sin(2 * Math.PI * p * 6)), min: -0.1, max: 1.1 },
          { label: N_('process.gut.ileum'), color: '#9d8fff', fn: p => Math.max(0, Math.sin(2 * Math.PI * p * 4)), min: -0.1, max: 1.1 },
        ],
        status: () => N_('process.gut.rings_muscle_squeeze_in_place'),
      },
    };
  },
};

// ---------------------------------------------------------------- large intestine: haustra and a mass movement
const MASS = p => smooth((p - 0.42) / 0.46);
const large = {
  title: N_('process.gut.churning_mass_movement'), rate: 1, period: 12, timeText: N_('common.not_time'),
  setup(k) {
    const { THREE } = k;
    const order = [/ascending colon/i, /transverse colon/i, /descending colon/i, /rectum/i].map(rx => k.find(rx).find(m => !/meso/i.test(m.userData.label || ''))).filter(Boolean);
    if (order.length < 2) return { update() {} };
    let prev = null;
    const segs = order.map((m, i) => {
      const pts = k.pts(m, 3000);
      const start = prev || pts.reduce((a, q) => (q.y < a.y ? q : a));   // the ascending colon starts low, at the caecum
      const path = k.centreline(pts, i === 1 ? 20 : 12, start);
      prev = path.pts.at(-1);
      k.bindPath(m, path, { squeeze: true });
      const u = k.glow(m, { wave: true, squeeze: true });
      u.uGlowCol.value.set(PINK); u.uRings.value = Math.max(1, path.len / 0.05); u.uWidth.value = 0.07;
      k.opacity(m, 0.6);
      return { m, path, u, L: path.len, i };
    });
    k.trail(segs.flatMap((s, i) => (i ? s.path.pts.slice(1) : s.path.pts)), 0x8a5a2b, { radius: 0.003, speed: 0.06, dash: 0.03, opacity: 0.9 });
    // the mass movement runs from the transverse colon to the rectum
    const run = segs.slice(1), Ltot = run.reduce((a, s) => a + s.L, 0);
    const r = Math.sqrt(segs[1].L * 0.002) * 0.6;
    const N = 7, sw = k.swarm(N, new THREE.SphereGeometry(Math.min(0.012, r), 12, 10), 0x8a5a2b, { emissive: 0.2 });
    const P = k.V();
    return {
      update(p) {
        const mass = MASS(p), on = mass > 0 && mass < 1 ? 1 : 0;
        const h = Math.sin(2 * Math.PI * p * 2) * (1 - on);
        let d = mass * Ltot, where = null;
        for (const s of segs) {
          s.u.uRingA.value = Math.max(0, h) * 0.8; s.u.uRingB.value = Math.max(0, -h) * 0.8; s.u.uSq.value = 0.3; s.u.uGlow.value = 0.55;
          s.u.uFront.value = -9;
          if (s.i === 0 || !on) continue;
          if (d >= 0 && d <= s.L) { s.u.uFront.value = d / s.L; s.u.uSq.value = 0.45; s.u.uGlow.value = 0.7; where = s; }
          d -= s.L;
        }
        // the contents ride just ahead of the contraction
        for (let i = 0; i < N; i++) {
          if (!where) { sw.hide(i); continue; }
          const u = clamp01(where.u.uFront.value + 0.03 + i * 0.012);
          sw.set(i, where.path.at(u, P), 1);
        }
        sw.commit();
      },
      readout: {
        windows: { 1: [0, 0.42], 2: [0, 0.42], 3: [0.42, 0.88] },
        series: [{ label: N_('process.gut.mass_movement'), color: '#ff6b9d', fn: p => (MASS(p) > 0 && MASS(p) < 1 ? 1 : 0), min: -0.1, max: 1.2 }],
        status: p => (MASS(p) > 0 && MASS(p) < 1
          ? N_('process.gut.mass_movement_long_strong_contraction')
          : N_('process.gut.pouches_haustra_churn_slowly_about')),
      },
    };
  },
};

// ---------------------------------------------------------------- villus: absorption
const villus = {
  title: N_('process.gut.absorbing_meal'), rate: 1, period: 8, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const lact = k.one(/lacteal/), ven = k.one(/venule/), capN = k.one(/capillary network/), ent = k.find(/enterocytes/);
    if (!lact || !ven || !ent.length) return { update() {} };
    const lp = k.pts(lact, 1500), top = lp.reduce((a, q) => (q.y > a.y ? q : a)), bot = lp.reduce((a, q) => (q.y < a.y ? q : a));
    const lPath = k.centreline(lp, 10, top), vPath = k.centreline(k.pts(ven, 1500), 10, top);
    const capPts = capN ? k.pts(capN, 2000) : vPath.pts;
    const axisAt = (y, out) => lPath.at(clamp01((top.y - y) / (top.y - bot.y)), out);
    const ep = k.pts(ent, 4000).filter(q => q.y > bot.y + (top.y - bot.y) * 0.15);
    const size = k.size(ent), R = k.rng(13), N = 70, A = V(), P = V();
    const nearest = (p, list) => list.reduce((b, q) => (q.distanceToSquared(p) < b.distanceToSquared(p) ? q : b), list[0]);
    const parts = Array.from({ length: N }, (_, i) => {
      const at = ep[Math.floor(R() * ep.length)], fat = i % 5 < 2;
      const out = at.clone().sub(axisAt(at.y, A)).normalize();
      const from = at.clone().addScaledVector(out, size * 0.08);
      const to = fat ? lPath.at(lPath.project(at)) : nearest(at, capPts);
      const path = fat ? lPath : vPath, u0 = path.project(to);
      return { fat, from, at, to, path, u0, off: R() };
    });
    const sugar = k.swarm(N, new THREE.IcosahedronGeometry(size * 0.006, 0), 0xffe066, { emissive: 0.9 });
    const fats = k.swarm(N, new THREE.SphereGeometry(size * 0.009, 10, 8), 0xfff7e6, { emissive: 0.6 });
    for (const m of ent) k.opacity(m, 0.5);
    for (const m of k.find(/goblet|epithelial nuclei/)) k.opacity(m, 0.5);
    k.opacity(lact, 0.6);
    // the villus shortens now and then (muscle in its core), squeezing the lacteal
    const base = V(top.x, bot.y, top.z), rigs = k.all.filter(m => !/crypt|mucosa|muscularis|paneth/i.test(m.userData.label || m.name)).map(m => k.rig(m));
    const M = new THREE.Matrix4(), PUMP = keys([[0, 0], [0.4, 0], [0.5, 1], [0.62, 0], [1, 0]]);
    return {
      update(p) {
        parts.forEach((q, i) => {
          const t = (p + q.off) % 1, sw = q.fat ? fats : sugar, other = q.fat ? sugar : fats;
          other.hide(i);
          if (t < 0.3) P.copy(q.from).lerp(q.at, smooth(t / 0.3));
          else if (t < 0.5) P.copy(q.at).lerp(q.to, smooth((t - 0.3) / 0.2));
          else q.path.at(q.u0 + (1 - q.u0) * (t - 0.5) / 0.5, P);
          sw.set(i, P, t > 0.92 ? (1 - t) / 0.08 : t < 0.05 ? t / 0.05 : 1);
        });
        sugar.commit(); fats.commit();
        const c = PUMP(p) * 0.06;
        M.makeTranslation(base.x, base.y, base.z).multiply(new THREE.Matrix4().makeScale(1, 1 - c, 1)).multiply(new THREE.Matrix4().makeTranslation(-base.x, -base.y, -base.z));
        for (const r of rigs) r.set(M);
      },
      readout: {
        windows: { 2: [0, 0.4], 3: [0.4, 0.62] },
        key: [{ label: N_('process.key.sugars_amino_acids'), color: '#ffe066' }, { label: N_('process.key.fats'), color: '#fff7e6' }],
        status: p => (p > 0.4 && p < 0.62 ? N_('process.gut.villus_shortens_squeezing_lacteal_pushing')
          : N_('process.gut.sugars_amino_acids_yellow_cross')),
      },
    };
  },
};

// ---------------------------------------------------------------- gastric pit: acid, enzyme and mucus
const ACID = keys([[0, 0.12], [0.05, 0.5], [0.25, 1], [0.5, 0.7], [0.8, 0.25], [1, 0.12]]);
const PH = keys([[0, 1.8], [0.06, 4.6], [0.3, 3], [0.55, 2.1], [0.85, 1.8], [1, 1.8]]);
const gastricPit = {
  title: N_('process.gut.acid_enzyme_mucus'), rate: 600, period: 14400,
  setup(k) {
    const { V, THREE } = k;
    const comps = ms => ms.flatMap(m => k.components(m).map(q => q.center.clone().applyMatrix4(k.rel(m))));
    const par = comps(k.find(/parietal/)), chief = comps(k.find(/chief/)), muc = comps(k.find(/surface mucous|mucous neck/));
    const layer = k.one(/mucus layer/) || k.one(/surface epithelium/);
    if (!par.length || !layer) return { update() {} };
    const all = k.center(k.all), yTop = k.center(layer).y, up = Math.sign(yTop - all.y) || 1;
    // gland lumens: clusters of the gland cells, seen from above
    const K = 8, seeds = [...par].sort((a, b) => a.x - b.x).filter((_, i, A) => i % Math.ceil(A.length / K) === 0).map(p => V(p.x, 0, p.z));
    for (let it = 0; it < 10; it++) {
      const S = seeds.map(() => V()), n = seeds.map(() => 0);
      for (const p of par) { let b = 0; seeds.forEach((s, j) => { if ((p.x - s.x) ** 2 + (p.z - s.z) ** 2 < (p.x - seeds[b].x) ** 2 + (p.z - seeds[b].z) ** 2) b = j; }); S[b].x += p.x; S[b].z += p.z; n[b]++; }
      seeds.forEach((s, j) => { if (n[j]) s.set(S[j].x / n[j], 0, S[j].z / n[j]); });
    }
    const gland = p => seeds.reduce((b, s) => ((p.x - s.x) ** 2 + (p.z - s.z) ** 2 < (p.x - b.x) ** 2 + (p.z - b.z) ** 2 ? s : b), seeds[0]);
    const size = k.size(k.all), R = k.rng(21);
    const mk = (src, n, kind) => Array.from({ length: n }, () => { const a = src[Math.floor(R() * src.length)], g = gland(a); return { a, g: V(g.x, a.y, g.z), off: R(), th: R(), kind }; });
    const acid = mk(par, 120, 'acid'), pep = mk(chief.length ? chief : par, 50, 'pep'), mucus = mk(muc.length ? muc : par, 50, 'mucus');
    const sA = k.swarm(acid.length, new THREE.SphereGeometry(size * 0.0045, 8, 6), 0xff4d4d, { emissive: 1 });
    const sP = k.swarm(pep.length, new THREE.IcosahedronGeometry(size * 0.006, 0), 0xffb347, { emissive: 0.8 });
    const sM = k.swarm(mucus.length, new THREE.SphereGeometry(size * 0.008, 8, 6), 0x9fd8ff, { emissive: 0.5, opacity: 0.8 });
    const up_ = p => p.y * up;
    const uP = k.find(/parietal/).map(m => k.glow(m));
    for (const m of k.find(/lamina propria$|lamina propria 1|mucosae/)) k.opacity(m, 0.5);
    const P = V(), TRIP = 1800;
    const move = (list, sw, amount, T) => {
      list.forEach((q, i) => {
        if (q.th > amount) return sw.hide(i);
        const t = (T / TRIP + q.off) % 1;
        if (q.kind === 'mucus') {   // mucus wells up just above the surface
          P.copy(q.a).lerp(V(q.a.x, yTop + up * size * 0.01, q.a.z), smooth(t));
        } else if (t < 0.15) P.copy(q.a).lerp(q.g, smooth(t / 0.15));
        else { const s = (t - 0.15) / 0.85; P.copy(q.g); P.y = q.g.y + (yTop + up * size * 0.03 - q.g.y) * s; }
        if (up_(P) > up_(V(0, yTop, 0)) + size * 0.02) return sw.hide(i);
        sw.set(i, P, t > 0.9 ? (1 - t) / 0.1 : 1);
      });
      sw.commit();
    };
    return {
      update(p, T) {
        const a = ACID(p);
        move(acid, sA, a, T); move(pep, sP, 0.3 + 0.6 * a, T); move(mucus, sM, 0.8, T);
        for (const u of uP) u.uFlat.value.setRGB(0.45 * a, 0.08 * a, 0.08 * a);
      },
      readout: {
        windows: { 2: [0.06, 0.55] },
        key: [{ label: N_('process.key.acid'), color: '#ff4d4d' }, { label: N_('process.key.pepsinogen'), color: '#ffb347' }, { label: N_('process.key.mucus'), color: '#9fd8ff' }],
        note: N_('process.gut.4_hours_after_meal'),
        xLabel: N_('process.gut.meal_4_hours'),
        series: [
          { label: N_('process.gut.stomach_ph'), color: '#7cc6ff', fn: PH, min: 1, max: 5.5 },
          { label: N_('process.gut.acid_output'), color: '#ff4d4d', fn: ACID, min: 0, max: 1.1 },
        ],
        status: p => (p < 0.06 ? N_('process.gut.food_arrives_buffers_acid_ph')
          : p < 0.55 ? N_('process.gut.parietal_cells_glowing_pour_acid')
          : N_('process.gut.stomach_empties_acid_output_falls')),
      },
    };
  },
};

// ---------------------------------------------------------------- liver lobule: blood in, bile out
const lobule = {
  title: N_('process.gut.blood_in_bile_out'), rate: 1, period: 10,
  setup(k) {
    const { V } = k;
    const cv = k.find(/central vein/), rbcM = k.one(/red blood cells/), bile = k.one(/bile canaliculi/);
    if (!cv.length || !rbcM) return { update() {} };
    const c = k.center(cv), hz = p => Math.hypot(p.x - c.x, p.z - c.z);
    const rCV = Math.max(...k.pts(cv, 800).map(hz)) * 0.8;
    const cells = k.split(rbcM).map(piece => {
      const p = piece.position, r = hz(p);
      return { piece, r, a: Math.atan2(p.z - c.z, p.x - c.x), y: p.y };
    });
    const rMax = Math.max(...cells.map(q => q.r));
    const v = (rMax - rCV) / 10;   // across the lobule in about 10 s
    const bp = bile ? k.pts(bile, 3000) : [];
    const size = k.size(k.all), R = k.rng(31), NB = 90;
    const bl = Array.from({ length: NB }, () => { const q = bp[Math.floor(R() * bp.length)] || c; return { r0: Math.max(rCV, hz(q)), a: Math.atan2(q.z - c.z, q.x - c.x), y: q.y, off: R() }; });
    const sb = k.swarm(NB, new k.THREE.SphereGeometry(size * 0.005, 8, 6), 0x7ddc6a, { emissive: 0.9 });
    for (const m of k.find(/hepatocyte plates/)) k.opacity(m, 0.55);
    return {
      update(p, T, dt) {
        for (const q of cells) {
          q.r -= v * dt;
          if (q.r < rCV) q.r += rMax - rCV;
          q.piece.position.set(c.x + Math.cos(q.a) * q.r, q.y, c.z + Math.sin(q.a) * q.r);
          q.piece.scale.setScalar(Math.min(1, (q.r - rCV) / (rMax * 0.05), (rMax - q.r) / (rMax * 0.05) + 0.2));
        }
        bl.forEach((q, i) => {
          const t = (T / 10 + q.off) % 1, r = q.r0 + (rMax * 1.05 - q.r0) * t;
          sb.set(i, V(c.x + Math.cos(q.a) * r, q.y, c.z + Math.sin(q.a) * r), t > 0.9 ? (1 - t) * 10 : 1);
        });
        sb.commit();
      },
      readout: {
        key: [{ label: N_('process.key.bile'), color: '#7ddc6a' }],
        note: N_('process.gut.blood_crosses_in_about_10'),
        status: () => N_('process.gut.blood_portal_vein_hepatic_artery'),
      },
    };
  },
};

export default { small, large, villus, gastricPit, lobule };
