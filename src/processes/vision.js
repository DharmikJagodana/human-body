// Seeing, after the image lands on the retina.
//   retina  light passes through the clear inner layers to the rods and cones at the back. Rhodopsin catches
//           it and the photoreceptor hyperpolarises (≈ −40 → −70 mV, peak ~150 ms in a rod), releasing LESS
//           glutamate; ON bipolar cells depolarise, horizontal cells sharpen edges, ganglion cells fire spikes
//           that run along the nerve fibre layer to the optic disc.
//   brain   at the optic chiasm the fibres from the nasal half of each retina cross, so each optic tract carries
//           the opposite half of the view. The lateral geniculate body relays it along the optic radiation to
//           the primary visual cortex at the back of the occipital lobe, ~60–100 ms after the light arrived.
import { keys, smooth, gauss, centroid } from './kit.js';
import { N_ } from '../i18n/index.js';

const ROD = keys([[0, -40], [0.08, -40], [0.24, -68], [0.4, -63], [0.78, -44], [1, -40]]);
const BIP = keys([[0, 0], [0.2, 0], [0.33, 1], [0.5, 0.6], [0.8, 0.08], [1, 0]]);
const GAN = keys([[0, 0.08], [0.37, 0.08], [0.46, 1], [0.62, 0.7], [0.86, 0.12], [1, 0.08]]);

const retina = {
  title: N_('process.retina.light_to_signal'), rate: 1 / 4, period: 0.6,
  setup(k) {
    const { V, THREE } = k;
    const os = k.find(/outer segments/), ilm = k.one(/inner limiting/), nfl = k.one(/nerve fibres/);
    if (!os.length || !ilm) return { update() {} };
    const top = Math.max(...k.pts(ilm, 800).map(q => q.y)), osTop = Math.max(...k.pts(os, 3000).map(q => q.y));
    const all = k.pts(k.all, 6000), xs = all.map(q => q.x), zs = all.map(q => q.z);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), R = k.rng(5);
    const size = k.size(k.all), N = 26;
    const ph = Array.from({ length: N }, () => ({ x: x0 + (x1 - x0) * (0.05 + 0.9 * R()), z: z0 + (z1 - z0) * (0.05 + 0.9 * R()), o: R() * 0.03 }));
    const sw = k.swarm(N, new THREE.SphereGeometry(size * 0.006, 8, 6), 0xffe066, { emissive: 1.6 });
    const g = re => k.find(re).map(m => k.glow(m));
    const uOS = os.map(m => k.glow(m)), uT = g(/photoreceptor terminals/), uB = g(/bipolar/), uH = g(/horizontal/), uA = g(/amacrine/), uG = g(/ganglion/);
    let uN = null;
    if (nfl) {
      const c = k.center(nfl), path = new k.Path([V(x0, c.y, c.z), V(x1, c.y, c.z)]);
      k.bindPath(nfl, path); uN = k.glow(nfl, { wave: true }); uN.uGlowCol.value.set('#ff6b9d'); uN.uWidth.value = 0.06;
    }
    const pink = new THREE.Color('#ff6b9d'), gold = new THREE.Color('#ffe066'), P = V();
    const set = (us, col, v) => { for (const u of us) u.uFlat.value.copy(col).multiplyScalar(v); };
    return {
      update(p) {
        ph.forEach((f, i) => {
          const u = (p - f.o) / 0.08;
          if (u < 0 || u > 1.15) return sw.hide(i);
          sw.set(i, P.set(f.x, top + (osTop - top) * Math.min(1, u), f.z), u > 1 ? 1 - (u - 1) / 0.15 : 1);
        });
        sw.commit();
        set(uOS, gold, 0.8 * smooth((p - 0.07) / 0.03) * (1 - smooth((p - 0.3) / 0.25)));
        set(uT, gold, 0.5 * gauss(p, 0.24, 0.06));
        set(uH, pink, 0.5 * gauss(p, 0.3, 0.06));
        set(uB, pink, 0.6 * BIP(p));
        set(uA, pink, 0.45 * gauss(p, 0.44, 0.06));
        set(uG, pink, 0.7 * smooth((GAN(p) - 0.1) / 0.6));
        if (uN) { const s = (p - 0.5) / 0.35; uN.uFront.value = s > -0.1 && s < 1.15 ? s : -9; uN.uFront2.value = s > 0.25 && s < 1.5 ? s - 0.35 : -9; uN.uGlow.value = 1.1; }
      },
      readout: {
        key: [{ label: N_('process.key.light'), color: '#ffe066' }, { label: N_('process.key.nerve_signal'), color: '#ff6b9d' }],
        note: N_('process.retina.rod_response_150_ms'),
        series: [
          { label: N_('process.retina.rod_voltage'), color: '#b36ad6', fn: ROD, min: -75, max: -35 },
          { label: N_('process.retina.on_bipolar'), color: '#e8708a', fn: BIP, min: -0.05, max: 1.15, alpha: 0.85 },
          { label: N_('process.retina.ganglion_spikes'), color: '#f08a3c', fn: GAN, min: -0.05, max: 1.15, alpha: 0.85 },
        ],
        status: p => (p < 0.08 ? N_('process.retina.light_passes_through_layers')
          : p < 0.24 ? N_('process.retina.rhodopsin_less_glutamate')
            : p < 0.38 ? N_('process.retina.bipolar_on_horizontal_edges')
              : p < 0.5 ? N_('process.retina.ganglion_cells_fire')
                : N_('process.retina.spikes_to_optic_disc')),
        windows: { 0: [0, 0.08], 1: [0.08, 0.3], 2: [0.24, 0.4], 3: [0.38, 0.6], 4: [0.5, 1] },
      },
    };
  },
};

// ------------------------------------------------------------------ eye to visual cortex, in the brain
const visualPath = {
  title: N_('process.brain.visual_pathway'), rate: 1 / 30, period: 0.12,
  setup(k) {
    const { V, THREE } = k;
    const L = l => k.all.filter(m => m.userData.label === l);
    // i18n-ignore: BodyParts3D part names, matched not shown
    const chiasm = [...L('Optic chiasm')], tracts = { l: L('Left optic tract'), r: L('Right optic tract') }, lgn = { l: L('Left lateral geniculate body'), r: L('Right lateral geniculate body') };   // i18n-ignore: part names
    const occ = { l: L('Left occipital lobe'), r: L('Right occipital lobe') }, sc = [...L('Left superior colliculus'), ...L('Right superior colliculus')];   // i18n-ignore: part names
    if (!chiasm.length || !tracts.l.length || !occ.l.length) return { update() {} };
    const keep = new Set([...chiasm, ...tracts.l, ...tracts.r, ...lgn.l, ...lgn.r, ...occ.l, ...occ.r, ...sc]);
    for (const m of k.all) if (!keep.has(m)) k.opacity(m, Math.min(m.material.opacity, /arter|vein|sinus/i.test(m.userData.label || '') ? 0.06 : 0.14));
    for (const m of [...occ.l, ...occ.r]) k.opacity(m, 0.55);
    const cc = k.center(chiasm), size = k.size(k.all);
    // colour by half of the view: the left brain sees the right half (blue), the right brain the left half (gold)
    const col = { l: new THREE.Color('#46d0ff'), r: new THREE.Color('#ffc94d') };
    const sides = ['l', 'r'].map(s => {
      const tp = k.pts(tracts[s], 2000), lc = lgn[s].length ? k.center(lgn[s]) : tp.reduce((a, q) => (q.distanceToSquared(cc) > a.distanceToSquared(cc) ? q : a));
      const path = k.centreline(tp, 8, cc);
      const ut = tracts[s].map(m => { k.bindPath(m, path); const u = k.glow(m, { wave: true }); u.uGlowCol.value.copy(col[s]); u.uWidth.value = 0.12; return u; });
      const op = k.pts(occ[s], 4000), oc = centroid(op);
      const back = op.reduce((a, q) => (q.z < a.z ? q : a));   // the occipital pole, where the centre of the view lands
      const dir = oc.clone().sub(lc), out = V(Math.sign(lc.x - cc.x) || 1, 0, 0);
      // the optic radiation: from the LGN out round the ventricle and back to the pole (Meyer's loop is the lower part)
      const rad = Array.from({ length: 18 }, (_, i) => {
        const a = lc.clone(), mid = lc.clone().lerp(back, 0.5).addScaledVector(out, size * (0.05 + 0.04 * (i % 3))).add(V(0, size * (0.03 * ((i % 4) - 1.5)), 0));
        return { a, mid, b: back.clone().lerp(oc, 0.15 + 0.1 * (i % 3)), o: (i / 18) * 0.12 };
      });
      return { s, ut, ul: lgn[s].map(m => k.glow(m)), uo: occ[s].map(m => k.glow(m)), rad, dir };
    });
    const uc = chiasm.map(m => k.glow(m)), us = sc.map(m => k.glow(m));
    const NP = 36, sw = { l: k.swarm(NP / 2, new THREE.SphereGeometry(size * 0.011, 8, 6), 0x46d0ff, { emissive: 1.4 }), r: k.swarm(NP / 2, new THREE.SphereGeometry(size * 0.011, 8, 6), 0xffc94d, { emissive: 1.4 }) };
    const P = V(), white = new THREE.Color('#ffffff');
    return {
      update(p) {
        for (const u of uc) u.uFlat.value.copy(white).multiplyScalar(0.5 * gauss(p, 0.12, 0.06));
        for (const u of us) u.uFlat.value.setRGB(0.9, 0.4, 0.7).multiplyScalar(0.5 * gauss(p, 0.42, 0.08));   // a branch to the superior colliculus: eye movements
        for (const S of sides) {
          const t = (p - 0.12) / 0.22;
          for (const u of S.ut) { u.uFront.value = t > -0.1 && t < 1.2 ? t : -9; u.uGlow.value = 1.2; }
          for (const u of S.ul) u.uFlat.value.copy(col[S.s]).multiplyScalar(0.8 * gauss(p, 0.4, 0.06));
          for (const u of S.uo) u.uFlat.value.copy(col[S.s]).multiplyScalar(0.7 * smooth((p - 0.66) / 0.08) * (1 - smooth((p - 0.9) / 0.08)));
          S.rad.forEach((r, i) => {
            const u = (p - 0.44 - r.o) / 0.2;
            if (u < 0 || u > 1) return sw[S.s].hide(i);
            const a = r.a.clone().lerp(r.mid, u), b = r.mid.clone().lerp(r.b, u);
            sw[S.s].set(i, P.copy(a).lerp(b, u));
          });
          sw[S.s].commit();
        }
      },
      readout: {
        key: [{ label: N_('process.key.right_half_of_view'), color: '#46d0ff' }, { label: N_('process.key.left_half_of_view'), color: '#ffc94d' }],
        note: N_('process.brain.about_100_ms_to_cortex'),
        status: p => (p < 0.12 ? N_('process.brain.signals_arrive_optic_nerves')
          : p < 0.34 ? N_('process.brain.half_cross_at_chiasm')
            : p < 0.46 ? N_('process.brain.lgn_relays')
              : p < 0.66 ? N_('process.brain.optic_radiation')
                : N_('process.brain.visual_cortex_sees')),
      },
    };
  },
};

export default { retina, visualPath };
