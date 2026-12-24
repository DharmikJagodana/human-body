// Blood cells at work, each on its own model.
//   rbc         a red cell squeezes through a lung capillary narrower than itself and loads oxygen, then gives
//               it up in a tissue capillary: saturation ~97% → ~75% (the whole trip round the body takes ~1 min).
//   neutrophil  follows the chemical trail of bacteria, wraps one in a phagosome, and its granules empty into
//               it: the bacterium is killed within minutes.
//   eosinophil  a parasite worm is far too big to swallow: the cell clings to it and empties its granules
//               (major basic protein) onto its surface.
//   basophil    an allergen cross-links the IgE on its surface; within seconds the granules fuse with the
//               membrane and histamine pours out (the start of an allergic reaction).
//   monocyte    leaves the blood, becomes a macrophage, grows, and eats debris into its vacuoles.
//   lymphocyte  a B cell whose receptors fit one antigen binds it, switches on, and (as a plasma cell,
//               days later) releases ~2000 antibodies a second.
//   platelet    a disc at rest; touching exposed collagen in a cut vessel, it releases its granules and
//               within seconds spreads out arms to plug the hole.
import { keys, smooth, centroid, clamp01, window01 } from './kit.js';
import { N_ } from '../i18n/index.js';

// the cell: its centre and radius, the membrane made glassy, and the nucleus
function body(k, memOp = 0.28) {
  const mem = k.find(/membrane/), nuc = k.one(/nucleus/);
  const pts = k.pts(mem.length ? mem : k.all, 3000), c = centroid(pts);
  const r = pts.reduce((a, q) => Math.max(a, q.distanceTo(c)), 0);
  for (const m of mem) k.opacity(m, memOp);
  for (const m of k.find(/microvilli/)) k.opacity(m, Math.min(memOp + 0.15, 1));
  return { mem, nuc, c, r };
}
// granules as separate pieces that can move
function granules(k) {
  return k.find(/granules/).filter(g => g.visible).flatMap(g => k.split(g)).map(m => ({ m, home: m.position.clone(), s0: m.scale.x }));
}
// every mesh of the cell, rigged together (to stretch toward a target or grow)
function whole(k) { const rigs = k.all.filter(m => m.visible && !m.userData.keep).map(m => k.rig(m)); return D => { for (const r of rigs) r.set(D); }; }
const dirTo = (V, a, b) => V().subVectors(b, a).normalize();
// a small Y: an antibody, about 1/30 of a cell across
function yGeo(THREE, s) {
  const parts = [[0, -0.5, 0, 0], [0.32, 0.35, 0, -0.6], [-0.32, 0.35, 0, 0.6]].map(([x, y, z, rz]) => {
    const g = new THREE.CylinderGeometry(0.13, 0.13, 1, 6); g.rotateZ(rz); g.translate(x, y, z); return g;
  });
  const pos = [], idx = []; let off = 0;
  for (const g of parts) { pos.push(...g.attributes.position.array); idx.push(...g.index.array.map(i => i + off)); off += g.attributes.position.count; g.dispose(); }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setIndex(idx); out.computeVertexNormals(); out.scale(s, s, s);
  return out;
}

// ---------------------------------------------------------------- red cell
const SAT = keys([[0, 75], [0.1, 75], [0.35, 97], [0.6, 97], [0.85, 75], [1, 75]]);
const rbc = {
  title: N_('process.rbc.oxygen_on_and_off'), rate: 1, period: 12, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const mem = k.find(/membrane/), hb = k.find(/hemoglobin/); if (!mem.length) return { update() {} };
    const pts = k.pts(mem, 3000), { center: c, axes } = k.pca(pts), thin = axes[2].dir, flow = axes[0].dir;
    const r = pts.reduce((a, q) => Math.max(a, q.distanceTo(c)), 0);
    for (const m of mem) k.opacity(m, 0.7);
    // the capillary: ~5 µm across against the cell's 7.5 µm, so the cell must fold to get through
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.78, r * 0.78, r * 7, 40, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xffc0c8, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false, roughness: 0.6 }));
    cap.quaternion.setFromUnitVectors(V(0, 1, 0), flow); cap.position.copy(c); cap.renderOrder = 3; k.add(cap);
    const mats = [...mem, ...hb].map(m => ({ mat: m.material, base: m.material.color.clone() }));
    const bright = new THREE.Color('#ff2a2a'), dark = new THREE.Color('#7a1030');
    const rig = whole(k), D = new THREE.Matrix4(), R = k.rng(4), N = 90;
    const o2 = k.swarm(N, new THREE.SphereGeometry(r * 0.018, 8, 6), 0x46b4ff, { emissive: 0.9 });
    const ds = Array.from({ length: N }, () => { const d = V(R() - 0.5, R() - 0.5, R() - 0.5).normalize(); return { d, t: R(), a: 0.3 + 0.5 * R() }; });
    const plasma = k.swarm(60, new THREE.SphereGeometry(r * 0.02, 6, 4), 0xffe3a0, { emissive: 0.4 });
    const pl = Array.from({ length: 60 }, () => ({ u: R(), o: V(R() - 0.5, R() - 0.5, R() - 0.5).projectOnPlane(flow).setLength(r * (0.55 + 0.12 * R())) }));
    const P = V();
    return {
      update(p, T, dt) {
        const s = (SAT(p) - 75) / 22, sq = window01(p, 0.12, 0.38, 0.06) + window01(p, 0.62, 0.88, 0.06);
        for (const q of mats) q.mat.color.copy(dark).lerp(bright, s).lerp(q.base, 0.25);
        // folded into a slipper shape to fit the capillary: longer along the flow, narrower across
        k.stretchAbout(c, flow, 1 + 0.3 * sq, 1 - 0.3 * sq, D); rig(D);
        const loading = p > 0.1 && p < 0.4, unloading = p > 0.6 && p < 0.9;
        for (let i = 0; i < N; i++) {
          const q = ds[i]; q.t = (q.t + dt * 0.5) % 1;
          // in the lung, oxygen comes in from the air beyond the wall and binds; in the tissue it leaves
          const f = loading ? 1 - q.t : unloading ? q.t : -1;
          if (f < 0) { o2.hide(i); continue; }
          o2.set(i, P.copy(c).addScaledVector(q.d, r * (q.a * 0.8 + 0.8 * f)));
        }
        o2.commit();
        for (let i = 0; i < 60; i++) { const b = pl[i]; b.u = (b.u + dt * 0.25) % 1; plasma.set(i, P.copy(c).addScaledVector(flow, (b.u - 0.5) * r * 6).add(b.o)); }
        plasma.commit();
      },
      readout: {
        windows: { 0: [0.12, 0.4], 1: [0.12, 0.62], 2: [0.62, 0.88] },
        key: [{ label: N_('process.key.oxygen'), color: '#46b4ff' }],
        note: N_('process.rbc.trip_round_body_1_min'),
        series: [{ label: N_('process.rbc.haemoglobin_saturation'), color: '#ff2a2a', fn: SAT, min: 70, max: 100 }],
        status: p => p < 0.12 ? N_('process.rbc.arrives_at_lung_dark') : p < 0.4 ? N_('process.rbc.squeezes_through_lung_loads')
          : p < 0.62 ? N_('process.rbc.bright_red_to_body') : p < 0.88 ? N_('process.rbc.tissue_capillary_unloads') : N_('process.rbc.back_to_heart'),
      },
    };
  },
};

// ---------------------------------------------------------------- neutrophil
const neutrophil = {
  title: N_('process.neutrophil.hunting_bacteria'), rate: 1, period: 14, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const { c, r, nuc } = body(k), gr = granules(k), rig = whole(k), D = new THREE.Matrix4();
    const dir = V(0.8, 0.25, 0.55).normalize(), R = k.rng(9);
    const bac = k.swarm(6, new THREE.CapsuleGeometry(r * 0.13, r * 0.3, 4, 10), 0x46c86e, { emissive: 0.7 });
    const others = Array.from({ length: 5 }, (_, i) => c.clone().addScaledVector(dir, r * (2.2 + 0.4 * R())).add(V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(r * 1.4)));
    const trail = k.swarm(70, new THREE.SphereGeometry(r * 0.02, 6, 4), 0xa6e36b, { emissive: 0.8 });
    const tr = Array.from({ length: 70 }, () => ({ u: R(), o: V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(r * 1.2) }));
    const start = c.clone().addScaledVector(dir, r * 2.1), inside = c.clone().addScaledVector(dir, r * 0.35);
    const uN = nuc ? k.glow(nuc) : null, Q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V(0.3, 1, 0.2).normalize()), P = V();
    const chosen = gr.filter((_, i) => i % 3 === 0), ug = gr.map(g => k.glow(g.m));
    return {
      update(p, T, dt) {
        const reach = window01(p, 0.12, 0.45, 0.1), eat = smooth((p - 0.3) / 0.2), fuse = smooth((p - 0.5) / 0.15), kill = smooth((p - 0.62) / 0.2);
        // a pseudopod reaches out toward the bacterium (the cell stretches that way)
        k.stretchAbout(c.clone().addScaledVector(dir, -r * 0.6), dir, 1 + 0.2 * reach, 1 - 0.07 * reach, D); rig(D);
        P.copy(start).lerp(inside, eat).addScaledVector(V(Math.sin(T * 3), Math.cos(T * 2.3), 0), r * 0.03 * (1 - eat));
        if (p < 0.92) bac.set(0, P, 1 - 0.7 * kill, Q); else bac.hide(0);
        bac.mesh.material.color.setRGB(0.27 + 0.4 * kill, 0.78 - 0.4 * kill, 0.43 - 0.2 * kill);
        for (let i = 0; i < 5; i++) bac.set(i + 1, P.copy(others[i]).addScaledVector(V(Math.sin(T + i), Math.cos(T * 0.7 + i), Math.sin(T * 0.5 + 2 * i)), r * 0.08), 1, Q);
        bac.commit();
        // the chemical trail: molecules from the bacteria, which the cell follows uphill
        for (let i = 0; i < 70; i++) { const b = tr[i]; b.u = (b.u + dt * 0.12) % 1; trail.set(i, P.copy(start).lerp(c, b.u).add(b.o.clone().multiplyScalar(1 - b.u * 0.6)), p < 0.45 ? 1 : 0); }
        trail.commit();
        // granules move to the phagosome and pour into it
        for (const g of chosen) { g.m.position.copy(g.home).lerp(inside, 0.85 * fuse); g.m.scale.setScalar(g.s0 * (1 - 0.8 * smooth((p - 0.6) / 0.15))); if (p > 0.95) g.m.scale.setScalar(g.s0); }
        for (const u of ug) u.uFlat.value.setRGB(0.6, 0.2, 0.5).multiplyScalar(0.6 * fuse * (1 - kill));
        if (uN) uN.uFlat.value.setRGB(0.15, 0.1, 0.4).multiplyScalar(reach);
      },
      readout: {
        key: [{ label: N_('process.neutrophil.bacterium'), color: '#46c86e' }, { label: N_('process.neutrophil.chemical_trail'), color: '#a6e36b' }],
        note: N_('process.neutrophil.minutes_to_kill'),
        status: p => p < 0.12 ? N_('process.neutrophil.smells_bacteria') : p < 0.3 ? N_('process.neutrophil.reaches_out')
          : p < 0.5 ? N_('process.neutrophil.swallows_into_phagosome') : p < 0.8 ? N_('process.neutrophil.granules_empty_kill') : N_('process.neutrophil.digested'),
      },
    };
  },
};

// ---------------------------------------------------------------- eosinophil
const eosinophil = {
  title: N_('process.eosinophil.attacking_a_parasite'), rate: 1, period: 12, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const { c, r } = body(k, 0.3), gr = granules(k), rig = whole(k), D = new THREE.Matrix4();
    const dir = V(1, 0, 0);
    for (const g of gr.filter((_, i) => i % 2)) g.m.visible = false;   // half of them, so the inside can be seen
    k.onDispose(() => { for (const g of gr) g.m.visible = true; });
    // the worm's skin: a curved wall far bigger than the cell
    const worm = new THREE.Mesh(new THREE.CapsuleGeometry(r * 3, r * 10, 12, 48), new THREE.MeshStandardMaterial({ color: 0xd8c08a, roughness: 0.8 }));
    worm.position.copy(c).addScaledVector(dir, r * 4.1); k.add(worm);
    const face = c.clone().addScaledVector(dir, r * 1.15), R = k.rng(3);
    const near = gr.filter(g => g.home.clone().sub(c).dot(dir) > -r * 0.2);
    const N = 120, mbp = k.swarm(N, new THREE.SphereGeometry(r * 0.025, 6, 4), 0xff7a2a, { emissive: 1 });
    const sp = Array.from({ length: N }, () => ({ t: R(), o: V(0, R() - 0.5, R() - 0.5).multiplyScalar(r * 1.4) }));
    const hurt = new THREE.Color(0x8a5a3a), wcol = worm.material.color.clone(), P = V();
    return {
      update(p, T, dt) {
        const grip = smooth((p - 0.05) / 0.2) * (1 - smooth((p - 0.9) / 0.08)), rel = window01(p, 0.35, 0.85, 0.06), dmg = smooth((p - 0.4) / 0.45);
        // flattens against the worm
        k.stretchAbout(c.clone().addScaledVector(dir, r), dir, 1 - 0.2 * grip, 1 + 0.08 * grip, D); rig(D);
        for (const g of near) { const t = smooth((p - 0.25) / 0.15) * (1 - smooth((p - 0.9) / 0.08)); g.m.position.copy(g.home).addScaledVector(dir, r * 0.1 * t); }
        for (let i = 0; i < N; i++) {
          const q = sp[i]; q.t = (q.t + dt * 0.6) % 1;
          if (rel < 0.05) { mbp.hide(i); continue; }
          mbp.set(i, P.copy(face).addScaledVector(dir, r * 0.75 * q.t).add(q.o.clone().multiplyScalar(0.4 + q.t)), rel);
        }
        mbp.commit();
        worm.material.color.copy(wcol).lerp(hurt, dmg * (1 - smooth((p - 0.92) / 0.06)));
      },
      readout: {
        key: [{ label: N_('process.eosinophil.toxic_proteins'), color: '#ff7a2a' }],
        status: p => p < 0.25 ? N_('process.eosinophil.too_big_to_eat_clings') : p < 0.4 ? N_('process.eosinophil.granules_gather')
          : p < 0.85 ? N_('process.eosinophil.pours_toxic_proteins') : N_('process.eosinophil.worm_skin_damaged'),
      },
    };
  },
};

// ---------------------------------------------------------------- basophil
const basophil = {
  title: N_('process.basophil.histamine_release'), rate: 1, period: 10, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const { c, r } = body(k, 0.3), gr = granules(k), R = k.rng(5);
    const NA = 14, all = k.swarm(NA, new THREE.DodecahedronGeometry(r * 0.06, 0), 0xffd23f, { emissive: 0.7 });
    const ag = Array.from({ length: NA }, () => ({ d: V(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), t0: R() * 0.15 }));
    const out = gr.map(g => ({ ...g, d: g.home.clone().sub(c).normalize(), fire: 0.32 + 0.3 * R() }));
    const NH = 220, his = k.swarm(NH, new THREE.SphereGeometry(r * 0.018, 6, 4), 0xb070ff, { emissive: 1 });
    const hs = Array.from({ length: NH }, (_, i) => ({ g: out[i % Math.max(1, out.length)], v: 0.4 + R() }));
    const P = V();
    return {
      update(p) {
        for (let i = 0; i < NA; i++) {
          const a = ag[i], t = smooth((p - a.t0) / 0.2);
          all.set(i, P.copy(c).addScaledVector(a.d, r * (2.2 - 1.15 * t)), p < 0.95 ? 1 : 0);
        }
        all.commit();
        for (const g of out) {
          const t = smooth((p - g.fire) / 0.06);     // fuses with the membrane and opens
          g.m.position.copy(g.home).lerp(c.clone().addScaledVector(g.d, r * 0.95), t);
          g.m.scale.setScalar(g.s0 * (p > 0.96 ? 1 : 1 - 0.85 * smooth((p - g.fire - 0.05) / 0.1)));
        }
        for (let i = 0; i < NH; i++) {
          const h = hs[i]; if (!h.g) { his.hide(i); continue; }
          const t = (p - h.g.fire - 0.05) / 0.4;
          if (t < 0 || t > 1) { his.hide(i); continue; }
          his.set(i, P.copy(c).addScaledVector(h.g.d, r * (0.95 + 1.6 * t * h.v)).addScaledVector(V(Math.sin(i), Math.cos(i * 1.7), Math.sin(i * 2.3)), r * 0.3 * t), 1 - t * 0.6);
        }
        his.commit();
      },
      readout: {
        key: [{ label: N_('process.basophil.allergen'), color: '#ffd23f' }, { label: N_('process.basophil.histamine'), color: '#b070ff' }],
        status: p => p < 0.25 ? N_('process.basophil.allergen_binds_ige') : p < 0.4 ? N_('process.basophil.cross_linked_signal')
          : p < 0.8 ? N_('process.basophil.granules_fuse_histamine') : N_('process.basophil.vessels_leak_itch'),
      },
    };
  },
};

// ---------------------------------------------------------------- monocyte
const monocyte = {
  title: N_('process.monocyte.becoming_a_macrophage'), rate: 1, period: 14, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const { c, r } = body(k, 0.3), vac = k.find(/vacuoles/).filter(m => m.visible), rig = whole(k), D = new THREE.Matrix4(), R = k.rng(2);
    const uv = vac.map(m => k.glow(m)), N = 10;
    const deb = k.swarm(N, new THREE.IcosahedronGeometry(r * 0.1, 0), 0x9a8f7a, { emissive: 0.2 });
    const ds = Array.from({ length: N }, (_, i) => ({ d: V(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), t: 0.3 + 0.55 * i / N, in: V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(r * 0.8) }));
    const P = V(), Q = new THREE.Quaternion();
    return {
      update(p, T) {
        const grow = smooth((p - 0.05) / 0.3) * (1 - smooth((p - 0.95) / 0.05));   // a macrophage is 2–3× bigger
        const wob = 1 + 0.04 * Math.sin(T * 2.1) * grow;
        k.scaleAbout(c, (1 + 0.4 * grow) * wob, (1 + 0.4 * grow) / wob, 1 + 0.4 * grow, D); rig(D);
        for (let i = 0; i < N; i++) {
          const q = ds[i], t = smooth((p - q.t) / 0.08), gone = smooth((p - q.t - 0.1) / 0.25);
          if (p > 0.97) { deb.hide(i); continue; }
          P.copy(c).addScaledVector(q.d, r * 2.3).lerp(c.clone().add(q.in), t);
          Q.setFromAxisAngle(q.d, T * 0.5 + i);
          deb.set(i, P, 1 - 0.8 * gone, Q);
        }
        deb.commit();
        for (const u of uv) u.uFlat.value.setRGB(0.5, 0.35, 0.1).multiplyScalar(0.7 * smooth((p - 0.35) / 0.3) * (1 - smooth((p - 0.9) / 0.08)));
      },
      readout: {
        key: [{ label: N_('process.monocyte.debris'), color: '#9a8f7a' }],
        note: N_('process.monocyte.circulates_1_3_days'),
        status: p => p < 0.3 ? N_('process.monocyte.leaves_blood_grows') : p < 0.85 ? N_('process.monocyte.eats_debris_vacuoles') : N_('process.monocyte.digests_and_shows'),
      },
    };
  },
};

// ---------------------------------------------------------------- lymphocyte (B cell)
const lymphocyte = {
  title: N_('process.lymphocyte.antigen_to_antibodies'), rate: 1, period: 14, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const { c, r, nuc } = body(k, 0.32), R = k.rng(8), uN = nuc ? k.glow(nuc) : null;
    const NA = 10, ag = k.swarm(NA, new THREE.OctahedronGeometry(r * 0.07, 0), 0xffd23f, { emissive: 0.7 });
    const as = Array.from({ length: NA }, () => ({ d: V(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), t: 0.05 + 0.2 * R() }));
    const NB = 70, ab = k.swarm(NB, yGeo(THREE, r * 0.09), 0x46b4ff, { emissive: 0.8 });
    const bs = Array.from({ length: NB }, () => ({ d: V(R() - 0.5, R() - 0.5, R() - 0.5).normalize(), t: R(), q: new THREE.Quaternion().setFromAxisAngle(V(R(), R(), R()).normalize(), R() * 6) }));
    const P = V(), Q = new THREE.Quaternion();
    return {
      update(p, T, dt) {
        for (let i = 0; i < NA; i++) {
          const a = as[i], t = smooth((p - a.t) / 0.12);
          ag.set(i, P.copy(c).addScaledVector(a.d, r * (2 - 1.0 * t)), p < 0.5 ? 1 : 1 - smooth((p - 0.5) / 0.1));
        }
        ag.commit();
        const on = smooth((p - 0.28) / 0.15);
        if (uN) uN.uFlat.value.setRGB(0.2, 0.3, 0.7).multiplyScalar(0.6 * on * (1 - smooth((p - 0.95) / 0.05)));
        const make = smooth((p - 0.5) / 0.08) * (1 - smooth((p - 0.95) / 0.05));
        for (let i = 0; i < NB; i++) {
          const b = bs[i]; b.t = (b.t + dt * 0.3) % 1;
          if (make < 0.02) { ab.hide(i); continue; }
          Q.copy(b.q).multiply(new THREE.Quaternion().setFromAxisAngle(b.d, T + i));
          ab.set(i, P.copy(c).addScaledVector(b.d, r * (1 + 1.6 * b.t)), make, Q);
        }
        ab.commit();
      },
      readout: {
        key: [{ label: N_('process.lymphocyte.antigen'), color: '#ffd23f' }, { label: N_('process.lymphocyte.antibody'), color: '#46b4ff' }],
        note: N_('process.lymphocyte.2000_antibodies_a_second'),
        status: p => p < 0.28 ? N_('process.lymphocyte.receptors_fit_one_antigen') : p < 0.5 ? N_('process.lymphocyte.switches_on')
          : N_('process.lymphocyte.plasma_cell_antibodies'),
      },
    };
  },
};

// ---------------------------------------------------------------- platelet
const platelet = {
  title: N_('process.platelet.plugging_a_cut'), rate: 1, period: 10, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const act = k.find(/activated/), rest = k.all.filter(m => !act.includes(m) && m.visible && !m.userData.keep);
    if (!act.length || !rest.length) return { update() {} };
    // both shapes are shown in the middle of the view, the resting disc enlarged to fill it like the activated one
    const cR0 = k.center(rest), cA = k.center(act), cR = k.center([...rest, ...act]), G = 1.5, r = k.size(rest) * 0.5 * G;
    const toMid = new THREE.Matrix4().makeTranslation(cR.x - cR0.x, cR.y - cR0.y, cR.z - cR0.z);
    const rigR = rest.map(m => k.rig(m)), rigsA = act.map(m => k.rig(m)), rigA = { set: D => { for (const g of rigsA) g.set(D); } }, D = new THREE.Matrix4(), M = new THREE.Matrix4();
    // exposed collagen at the cut: a fibre bed under the platelet
    const below = cR.clone().add(V(0, -r * 0.55, 0)), R = k.rng(6), NC = 9;
    const col = k.swarm(NC, new THREE.CylinderGeometry(r * 0.04, r * 0.04, r * 3, 6), 0xf2e6c8, { emissive: 0.15 });
    const Qc = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), Math.PI / 2);
    for (let i = 0; i < NC; i++) col.set(i, below.clone().add(V(0, -R() * r * 0.1, (i - NC / 2) * r * 0.16)), 1, Qc);
    col.commit();
    const gr = k.find(/granules/).filter(g => g.visible);
    k.onDispose(() => { for (const g of gr) g.visible = true; });
    const N = 120, adp = k.swarm(N, new THREE.SphereGeometry(r * 0.02, 6, 4), 0xff7ad9, { emissive: 1 });
    const as = Array.from({ length: N }, () => ({ d: V(R() - 0.5, R() * 0.6, R() - 0.5).normalize(), v: 0.5 + R() }));
    const P = V();
    return {
      update(p) {
        const land = smooth(p / 0.2), act1 = smooth((p - 0.3) / 0.25), back = smooth((p - 0.94) / 0.06);
        // the disc drifts down onto the collagen, then is replaced by its activated, spread shape
        const drop = r * 0.5 * (1 - land);
        const sR = Math.max(1e-4, 1 - smooth((p - 0.4) / 0.12) + back);
        M.makeTranslation(0, drop, 0); k.scaleAbout(cR, sR * G, sR * G, sR * G, D).multiply(toMid).premultiply(M);
        for (const g of rigR) g.set(D);
        const sA = Math.max(1e-4, smooth((p - 0.4) / 0.2) * (1 - back)), spread = 0.65 + 0.4 * smooth((p - 0.45) / 0.35);
        M.makeTranslation(cR.x - cA.x, cR.y - cA.y, cR.z - cA.z);
        k.scaleAbout(cR, sA * spread, sA, sA * spread, D).multiply(M); rigA.set(D);
        for (let i = 0; i < N; i++) {
          const a = as[i], t = (p - 0.3) / 0.45;
          if (t < 0 || t > 1) { adp.hide(i); continue; }
          adp.set(i, P.copy(cR).addScaledVector(a.d, r * (0.3 + 1.6 * t * a.v)), 1 - t * 0.5);
        }
        adp.commit();
        for (const g of gr) g.visible = p < 0.42 || p > 0.94;
      },
      readout: {
        key: [{ label: N_('process.platelet.collagen'), color: '#f2e6c8' }, { label: N_('process.platelet.adp_signals'), color: '#ff7ad9' }],
        status: p => p < 0.25 ? N_('process.platelet.disc_meets_collagen') : p < 0.45 ? N_('process.platelet.releases_granules_calls_others')
          : p < 0.9 ? N_('process.platelet.spreads_arms_plug') : N_('process.platelet.next_one'),
      },
    };
  },
};

export default { rbc, neutrophil, eosinophil, basophil, monocyte, lymphocyte, platelet };
