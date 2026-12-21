// The myosin cross-bridge cycle. ATP binds and the head lets go of actin; ATP is split and the lever arm cocks
// (the recovery stroke); the head binds actin again, phosphate leaves and the lever swings back about 70° — the
// power stroke, moving the filament about 10 nm; ADP leaves and the head stays bound (rigor) until the next ATP.
// In working muscle one cycle takes roughly 50–100 ms.
import { centroid, pca, keys, smooth } from './kit.js';
import { N_, t } from '../i18n/index.js';

const LEVER = keys([[0, 0], [0.3, 0], [0.48, 1], [0.7, 1], [0.8, 0], [1, 0]]);         // 0 = post-stroke, 1 = cocked
const NUC = p => (p < 0.15 ? 0 : p < 0.5 ? 1 : p < 0.85 ? 2 : 0);                          // none, ATP, ADP·Pi / ADP
const STATE = p => p < 0.15 ? N_('Rigor: the head is bound to actin with no nucleotide.')
  : p < 0.3 ? N_('ATP binds to the head, which lets go of actin.')
  : p < 0.5 ? N_('Recovery stroke: ATP is split to ADP and phosphate, and the lever arm cocks back.')
  : p < 0.7 ? N_('The cocked head binds actin again.')
  : p < 0.8 ? N_('Power stroke: phosphate leaves and the lever arm swings about 70°, pulling the actin filament about 10 nm.')
  : N_('ADP leaves. The head stays on actin until the next ATP arrives.');

export default {
  title: N_('Cross-bridge cycle'), rate: 1 / 60, period: 0.08,
  setup(k) {
    const { V, THREE } = k;
    const motor = k.one(/motor domain/), lever = k.find(/lever arm|light chain/), site = k.one(/nucleotide site/);
    const mc = k.center(motor), lp = k.pts(lever, 3000);
    const near = [...lp].sort((a, b) => a.distanceToSquared(mc) - b.distanceToSquared(mc)).slice(0, Math.ceil(lp.length * 0.08));
    const pivot = centroid(near), dir = pca(lp).axes[0].dir;
    if (centroid(lp).sub(pivot).dot(dir) < 0) dir.negate();
    const axis = dir.clone().cross(mc.clone().sub(pivot)).normalize();
    const rigs = lever.map(m => k.rig(m));
    const size = k.size(k.all);
    // a simple actin filament under the motor domain, so you can see what the head pulls on
    const tipPath = dir.clone().cross(axis).normalize();          // the way the lever's tip moves in the stroke
    const down = mc.clone().sub(pivot).normalize();
    const mp = k.pts(motor, 2000), reach = Math.max(...mp.map(q => q.clone().sub(mc).dot(down)));
    const a0 = mc.clone().addScaledVector(down, reach + size * 0.05);   // just past the head's far (actin-binding) end
    const actin = new THREE.Group(); actin.name = N_('Actin filament (simplified)');
    const am = new THREE.MeshStandardMaterial({ color: 0x8fd3c7, roughness: 0.6 });
    for (let i = -7; i <= 7; i++) for (const s of [0, 1]) {
      const b = new THREE.Mesh(new THREE.SphereGeometry(size * 0.045, 14, 10), am);
      b.position.copy(a0).addScaledVector(tipPath, (i + s * 0.5) * size * 0.085).addScaledVector(axis, (s ? 1 : -1) * size * 0.035);
      b.raycast = () => {}; actin.add(b);
    }
    k.add(actin);
    const nuc = k.swarm(2, new THREE.IcosahedronGeometry(size * 0.035, 1), 0xffc94d, { emissive: 1 });
    const sc = site ? k.center(site) : mc;
    const R = new THREE.Matrix4(), P = V();
    return {
      update(p) {
        const ang = -1.2 * LEVER(p);
        k.rotAbout(pivot, axis, ang, R);
        for (const r of rigs) r.set(R);
        // the filament slides during the power stroke and stays put while the head is detached
        const slide = p < 0.7 ? 0 : p < 0.8 ? smooth((p - 0.7) / 0.1) : 1;
        actin.position.copy(tipPath).multiplyScalar(slide * size * 0.085);   // one monomer step; the pattern repeats, so the reset is invisible
        const n = NUC(p);
        if (n === 0) nuc.hide(0); else nuc.set(0, sc, 1);
        nuc.mesh.material.color.set(n === 1 ? 0xffc94d : 0xff9f43);
        if (p > 0.7 && p < 0.82) nuc.set(1, P.copy(sc).addScaledVector(axis, size * (0.05 + (p - 0.7) * 3)), 0.6); else nuc.hide(1);   // phosphate leaves
        nuc.commit();
      },
      readout: {
        note: N_('one cycle ≈ 80 ms'),
        series: [{ label: N_('Lever arm cocked'), color: '#9d8fff', fn: LEVER, min: -0.1, max: 1.15 }],
        status: STATE,
        windows: {},
      },
    };
  },
};
