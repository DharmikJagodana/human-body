// Chemical transmission, for a brain synapse and for the nerve–muscle junction. A spike arrives, calcium
// channels open and Ca²⁺ rushes in; docked vesicles fuse with the membrane and release transmitter, which
// crosses the ~20–50 nm cleft and opens receptor channels in the next cell. At the neuromuscular junction
// that makes the muscle fibre fire too. The whole sequence takes a few milliseconds.
import { keys, centroid, smooth, gauss } from './kit.js';
import { N_, t } from '../i18n/index.js';

const CFG = {
  synapse: { title: N_('process.synapse.synaptic_transmission'), ves: /synaptic vesicles/, zone: /active zone/, rec: /receptors/, post: /postsynaptic density/,
    bouton: /presynaptic bouton/, chan: /calcium channels/, hide: /^neurotransmitter/, label: [N_('process.synapse.voltage_in_bouton'), N_('process.synapse.next_cell_voltage')] },
  nmj: { title: N_('process.synapse.nerve_muscle'), ves: /ach vesicles/, zone: /axon terminal/, rec: /ach receptors/, post: /junctional folds/,
    bouton: /axon terminal/, axon: /motor axon/, fibre: /muscle fibre/, fibrils: /myofibrils/, label: [N_('process.synapse.end_plate_potential'), N_('process.synapse.muscle_fibre_voltage')] },
};
// One 6 ms cycle (p = 0.1 is 0.6 ms). Spike peak 0.5 ms; receptors open ~0.5 ms later (the synaptic delay).
const PRE = keys([[0, -70], [0.05, -70], [0.083, 30], [0.13, -75], [0.3, -70], [1, -70]]);
// one synapse moves the next neuron only ~1-2 mV (a unitary EPSP): many must add up to reach threshold (~-55 mV)
const POST = keys([[0, -70], [0.18, -70], [0.3, -68.2], [0.7, -69.6], [1, -70]]);
// at the muscle end plate one spike is always enough: the end-plate potential rises ~40 mV from rest (-90 mV)
const EPP = keys([[0, -90], [0.18, -90], [0.29, -50], [0.6, -82], [1, -90]]);
// the fibre fires once the end plate passes threshold; a muscle action potential lasts ~2-3 ms
const MUSCLE = keys([[0, -90], [0.21, -90], [0.25, -60], [0.29, 30], [0.42, -80], [0.7, -90], [1, -90]]);

export default {
  title: N_('process.synapse.synaptic_transmission'), rate: 1 / 2500, period: 0.006,
  forItem: it => ({ title: CFG[it.id]?.title }),
  setup(k, it) {
    const { V, THREE } = k, C = CFG[it.id] || CFG.synapse;
    const one = rx => rx && k.one(rx);
    const vesMesh = one(C.ves), zone = one(C.zone), rec = one(C.rec), post = one(C.post), bouton = one(C.bouton);
    const postC = k.center([post || rec]);
    // docked vesicles: the ones closest to the cleft fuse
    const ves = vesMesh ? k.split(vesMesh) : [];
    const zp = k.pts(zone, 3000).sort((a, b) => a.distanceToSquared(postC) - b.distanceToSquared(postC));
    const zoneNear = zp.slice(0, Math.max(10, Math.floor(zp.length * (C.axon ? 0.2 : 0.6))));
    const nearest = (p, pool) => pool.reduce((a, q) => (q.distanceToSquared(p) < a.distanceToSquared(p) ? q : a));
    const fuse = [...ves].sort((a, b) => a.position.distanceToSquared(postC) - b.position.distanceToSquared(postC)).slice(0, Math.min(6, ves.length))
      .map((m, i) => ({ m, home: m.position.clone(), at: nearest(m.position, zoneNear).clone(), t0: 0.115 + i * 0.006, s0: m.scale.x }));
    const size = k.size([zone, post || rec].filter(Boolean));
    // transmitter: from each fusion point to receptors on the other side
    const rp = k.pts(rec, 3000), cz = centroid(zoneNear);
    const rNear = rp.sort((a, b) => a.distanceToSquared(cz) - b.distanceToSquared(cz)).slice(0, Math.max(20, Math.floor(rp.length * 0.4)));
    const R = k.rng(9), NT = 150;
    const tx = Array.from({ length: NT }, (_, i) => {
      const f = fuse[i % Math.max(1, fuse.length)], to = rNear[Math.floor(R() * rNear.length)];
      const from = f ? f.at : cz;
      return { f, from, to, mid: from.clone().lerp(to, 0.5).add(V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(from.distanceTo(to) * 0.6)), d: R() * 0.06 };
    });
    const txs = k.swarm(NT, new THREE.SphereGeometry(size * 0.009, 6, 5), 0xffc94d, { emissive: 1.2 });
    const hide = one(C.hide); if (hide) { hide.visible = false; k.onDispose(() => { hide.visible = true; }); }
    // calcium entering through the channels
    const chan = one(C.chan), cp = chan ? k.pts(chan, 400) : zoneNear;
    const out = postC.clone().sub(cz).normalize();
    const NC = 40, ca = Array.from({ length: NC }, () => { const c = cp[Math.floor(R() * cp.length)]; return { a: c.clone().addScaledVector(out, size * 0.05), b: c.clone().addScaledVector(out, -size * 0.12).add(V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(size * 0.06)), d: R() * 0.06 }; });
    const cas = k.swarm(NC, new THREE.SphereGeometry(size * 0.01, 6, 5), 0x9d8fff, { emissive: 1.2 });
    const G = { rec: rec && k.glow(rec), post: post && k.glow(post), bouton: bouton && k.glow(bouton), chan: chan && k.glow(chan) };
    // neuromuscular junction: the spike comes down the motor axon, and the fibre fires afterwards
    let axonU = null, fibreU = null, fibreAx = null, jc = null;
    const axon = one(C.axon), fibre = one(C.fibre);
    if (axon) { const line = k.centreline(k.pts(axon, 2000), 8, cz).reversed(); k.bindPath(axon, line); axonU = k.glow(axon, { wave: true }); axonU.uGlowCol.value.set('#ff6b9d'); }
    if (fibre) {
      const fp = k.pts(fibre, 3000), pc = k.pca(fp); fibreAx = pc.axes[0].dir; jc = cz;
      const lo = Math.min(...fp.map(q => q.clone().sub(jc).dot(fibreAx))), hi = Math.max(...fp.map(q => q.clone().sub(jc).dot(fibreAx))), span = Math.max(-lo, hi);
      const g = fibre.geometry, pos = g.attributes.position, M = k.rel(fibre), s = new Float32Array(pos.count), q = V();
      for (let i = 0; i < pos.count; i++) s[i] = Math.abs(q.fromBufferAttribute(pos, i).applyMatrix4(M).sub(jc).dot(fibreAx)) / span;
      g.setAttribute('aS', new THREE.BufferAttribute(s, 1));
      fibreU = k.glow(fibre, { wave: true }); fibreU.uGlowCol.value.set('#ff6b9d'); fibreU.uWidth.value = 0.08;
    }
    const P = V(), pink = new THREE.Color('#ff6b9d');
    return {
      update(p) {
        if (axonU) { axonU.uFront.value = smooth(p / 0.085) * 1.05 - 0.05; axonU.uGlow.value = p < 0.1 ? 2.4 : 0; }
        G.bouton?.uFlat.value.copy(pink).multiplyScalar(gauss(p, 0.083, 0.03) * 0.35);
        G.chan?.uFlat.value.setRGB(0.5, 0.45, 1).multiplyScalar(gauss(p, 0.11, 0.03) * 1.2);
        ca.forEach((c, i) => { const t = (p - 0.08 - c.d * 0.3) / 0.05; if (t < 0 || t > 1.4) return cas.hide(i); cas.set(i, P.copy(c.a).lerp(c.b, smooth(Math.min(1, t))), t > 1 ? 1.4 - t : 1); });
        cas.commit();
        for (const f of fuse) {
          const t = smooth((p - f.t0) / 0.03), gone = smooth((p - f.t0 - 0.03) / 0.04), back = smooth((p - 0.86) / 0.1);
          f.m.position.copy(f.home).lerp(f.at, back > 0 ? 0 : t);
          f.m.scale.setScalar(f.s0 * (back > 0 ? back : 1 - 0.85 * gone));
        }
        tx.forEach((m, i) => {
          // crossing the 20-50 nm cleft takes microseconds; here a few hundredths of the cycle so it can be seen
          const t0 = (m.f ? m.f.t0 + 0.025 : 0.14) + m.d * 0.3, t = (p - t0) / 0.03;
          if (t < 0 || p > 0.62) return txs.hide(i);
          const u = smooth(Math.min(1, t));
          P.copy(m.from).lerp(m.mid, u).lerp(m.mid.clone().lerp(m.to, u), u);
          txs.set(i, P, p > 0.45 ? Math.max(0, 1 - (p - 0.45) / 0.15) : 1);
        });
        txs.commit();
        const open = smooth((p - 0.17) / 0.03) * (1 - smooth((p - 0.4) / 0.15));
        G.rec?.uFlat.value.copy(pink).multiplyScalar(open * 0.7);
        G.post?.uFlat.value.setRGB(0.35, 0.2, 0.6).multiplyScalar(open * 0.6);
        if (fibreU) {
          // the spike spreads both ways from the end plate; the twitch itself comes later (tens of ms), after this cycle
          fibreU.uFront.value = (p - 0.24) * 3; fibreU.uGlow.value = p > 0.23 && p < 0.6 ? 1.6 : 0;
        }
      },
      readout: {
        key: [{ label: N_('process.key.calcium'), color: '#9d8fff' }, { label: N_('process.key.neurotransmitter'), color: '#ffc94d' }],
        note: N_('process.synapse.whole_sequence_takes_few_ms'),
        series: [
          { label: C.label[0], color: '#9d8fff', fn: C.axon ? EPP : PRE, min: -95, max: 40 },
          // a single EPSP is ~2 mV: this trace is zoomed in (-71 to -66 mV) so it can be seen at all
          C.axon ? { label: C.label[1], color: '#ff6b9d', fn: MUSCLE, min: -95, max: 40 }
            : { label: C.label[1], color: '#ff6b9d', fn: POST, min: -70.6, max: -67.6 },
        ],
        status: p => p < 0.08 ? N_('process.synapse.spike_arrives_nerve_ending')
          : p < 0.115 ? N_('process.synapse.calcium_channels_open_ca2_violet')
          : p < 0.145 ? N_('process.synapse.calcium_makes_docked_vesicles_fuse')
          : p < 0.18 ? N_('process.synapse.transmitter_yellow_crosses_gap_in')
          : p < 0.62 ? (C.axon ? N_('process.synapse.acetylcholine_opens_receptor_channels_end') : N_('process.synapse.transmitter_opens_receptor_channels_next'))
          : N_('process.synapse.transmitter_cleared_away_vesicles_refilled'),
        windows: it.id === 'synapse' ? { 0: [0, 0.115], 1: [0.115, 0.18], 2: [0.17, 0.62], 3: [0.84, 1] } : {},
      },
    };
  },
};
