// Bending the elbow (a biceps curl). The arm is skinned to two segments joined at the elbow, whose axis runs
// through the lower end of its own humerus. Bones move rigidly; muscles, vessels and nerves bend across the
// joint. The biceps, brachialis and brachioradialis shorten to lift (concentric), hold, then lengthen under
// control to lower (eccentric); the triceps on the back stays nearly quiet.
import { centroid, keys, smooth, pca } from './kit.js';
import { N_, t } from '../i18n/index.js';

const ANGLE = keys([[0, 5], [0.1, 5], [0.4, 130], [0.55, 130], [0.9, 5], [1, 5]]);
const FLEXORS = keys([[0, 0.05], [0.1, 0.3], [0.25, 1], [0.4, 0.85], [0.55, 0.75], [0.7, 0.55], [0.9, 0.2], [1, 0.05]]);
const PHASE = p => p < 0.1 ? N_('process.arm.arm_straight') : p < 0.4 ? N_('process.arm.lifting_biceps_brachialis_brachioradialis_shorten')
  : p < 0.55 ? N_('process.arm.holding_flexors_stay_on_keep') : p < 0.9 ? N_('process.arm.lowering_same_muscles_lengthen_under') : N_('process.arm.arm_straight_again');

export default {
  title: N_('process.arm.bending_elbow'), rate: 1, period: 4,
  setup(k) {
    const { V, THREE } = k;
    const hum = k.byLabel('Right humerus');
    if (!hum) return { update() {} };
    const hp = k.pts(hum, 5000), yMin = Math.min(...hp.map(p => p.y));
    const low = hp.filter(p => p.y < yMin + 0.03), elbow = centroid(low);
    const ax = pca(low).axes[0].dir.clone(); if (ax.x < 0) ax.negate();   // across the elbow, roughly medial–lateral
    // which way flexion turns: the hand must come forward (+z)
    const sign = V(0, -1, 0).applyAxisAngle(ax, 0.5).z > 0 ? 1 : -1;
    const FORE = /radius|ulna|carp|metacarp|phalan|scaphoid|lunate|triquetral|pisiform|trapezi|capitate|hamate/i;
    const w = 0.035, toFore = y => 1 - smooth((y - (elbow.y - w)) / (2 * w));
    const B = [new THREE.Bone(), new THREE.Bone()];
    B[0].position.set(0, 0, 0); B[1].position.copy(elbow); B[0].add(B[1]); k.add(B[0]);
    k.space.updateMatrixWorld(true);
    const skel = new THREE.Skeleton(B), swaps = [], q = V();
    for (const m of k.all) {
      const g = m.geometry, pos = g.attributes.position, M = k.rel(m), lab = m.userData.label || '';
      if (g.userData.skinTag !== 'elbow2') {
        const si = new Uint16Array(pos.count * 4), sw = new Float32Array(pos.count * 4);
        const rigid = m.userData.system === 'skeleton', fore = rigid && (FORE.test(lab) || centroid(k.pts(m, 300)).y < elbow.y) ? 1 : 0;
        for (let i = 0; i < pos.count; i++) {
          const t = rigid ? fore : toFore(q.fromBufferAttribute(pos, i).applyMatrix4(M).y);
          si[i * 4] = 1; si[i * 4 + 1] = 0; sw[i * 4] = t; sw[i * 4 + 1] = 1 - t;
        }
        g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
        g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
        g.userData.skinTag = 'elbow2';
      }
      const s = new THREE.SkinnedMesh(g, m.material);
      s.name = m.name; s.userData = m.userData; s.renderOrder = m.renderOrder;
      s.position.copy(m.position); s.quaternion.copy(m.quaternion); s.scale.copy(m.scale);
      m.parent.add(s); m.visible = false; m.skinCopy = s; swaps.push([m, s]);
    }
    k.space.updateMatrixWorld(true);
    for (const [, s] of swaps) s.bind(skel);
    k.onDispose(() => { for (const [m, s] of swaps) { s.removeFromParent(); m.visible = true; m.skinCopy = null; } });
    const shell = k.skinShell(skel, (p, out) => { const t = toFore(p.y); out.set(1, 0, t, 1 - t); });   // the see-through arm bends too
    const flex = swaps.filter(([m]) => /biceps brachii|brachialis|brachioradialis/i.test(m.userData.label || '')).map(([, s]) => k.glow(s));
    const ext = swaps.filter(([m]) => /triceps/i.test(m.userData.label || '')).map(([, s]) => k.glow(s));
    const pink = new THREE.Color('#ff6b9d'), deg = THREE.MathUtils.degToRad;
    return {
      update(p) {
        shell();
        B[1].quaternion.setFromAxisAngle(ax, sign * deg(ANGLE(p)));
        const a = FLEXORS(p);
        for (const u of flex) u.uFlat.value.copy(pink).multiplyScalar(0.6 * a);
        for (const u of ext) u.uFlat.value.copy(pink).multiplyScalar(0.08);
      },
      readout: {
        windows: { 2: [0.1, 0.55] },
        note: N_('process.arm.one_curl_4_s'),
        series: [
          { label: N_('process.arm.elbow_angle'), color: '#9d8fff', fn: ANGLE, min: -10, max: 145 },
          { label: N_('process.arm.biceps_working'), color: '#ff6b9d', fn: FLEXORS, min: -0.05, max: 1.15 },
        ],
        status: PHASE,
      },
    };
  },
};
