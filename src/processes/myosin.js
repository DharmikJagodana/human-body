// The myosin cross-bridge cycle. ATP binds and the head lets go of actin; ATP is split and the lever arm cocks
// (the recovery stroke); the head binds actin again, phosphate leaves and the lever swings back about 70° — the
// power stroke, moving the filament about 10 nm; ADP leaves and the head stays bound (rigor) until the next ATP.
// In working muscle one cycle takes roughly 50–100 ms.
import { centroid, pca, keys, smooth } from './kit.js';
import { N_, t } from '../i18n/index.js';

const LEVER = keys([[0, 0], [0.3, 0], [0.48, 1], [0.7, 1], [0.8, 0], [1, 0]]);         // 0 = post-stroke, 1 = cocked
const NUC = p => (p < 0.15 ? 0 : p < 0.3 ? 1 : p < 0.82 ? 2 : 0);                          // none, ATP, ADP·Pi / ADP (as the captions say)
const STATE = p => p < 0.15 ? N_('process.myosin.rigor_head_bound_actin_no')
  : p < 0.3 ? N_('process.myosin.atp_binds_head_which_lets')
  : p < 0.5 ? N_('process.myosin.recovery_stroke_atp_split_adp')
  : p < 0.7 ? N_('process.myosin.cocked_head_binds_actin_again')
  : p < 0.8 ? N_('process.myosin.power_stroke_phosphate_leaves_lever')
  : N_('process.myosin.adp_leaves_head_stays_on');

export default {
  title: N_('process.myosin.cross_bridge_cycle'), rate: 1 / 60, period: 0.08,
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
    const actin = new THREE.Group(); actin.name = N_('process.myosin.actin_filament_simplified');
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
        // Seen from the head: while bound, actin cannot slip under it, so in the power stroke the lever drags the
        // tail (the thick filament) instead. Between ATP binding and re-binding the head lets go (lifts off) and
        // steps one actin subunit along. The pattern repeats each subunit, so the loop's reset is invisible.
        const lift = smooth((p - 0.15) / 0.06) * (1 - smooth((p - 0.48) / 0.05));
        const slide = smooth((p - 0.3) / 0.18);
        actin.position.copy(tipPath).multiplyScalar(slide * size * 0.085).addScaledVector(down, lift * size * 0.07);
        const n = NUC(p);
        if (n === 0) nuc.hide(0); else nuc.set(0, sc, 1);
        nuc.mesh.material.color.set(n === 1 ? 0xffc94d : 0xff9f43);
        if (p > 0.7 && p < 0.82) nuc.set(1, P.copy(sc).addScaledVector(axis, size * (0.05 + (p - 0.7) * 3)), 0.6); else nuc.hide(1);   // phosphate leaves
        nuc.commit();
      },
      readout: {
        key: [{ label: N_('process.key.atp_adp'), color: '#ffc94d' }],
        note: N_('process.myosin.one_cycle_80_ms'),
        series: [{ label: N_('process.myosin.lever_arm_cocked'), color: '#9d8fff', fn: LEVER, min: -0.1, max: 1.15 }],
        status: STATE,
        windows: {},
      },
    };
  },
};
