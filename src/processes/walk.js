// One stride of normal walking, on the real right leg. The whole leg is skinned to five joints placed from
// its own bones (hip at the femoral head, knee at the femoral condyles, ankle through the talus, toes at the
// metatarsal heads); bones move rigidly, soft tissue bends across the joints. Joint angles follow standard
// adult gait data (sagittal plane, after Winter); muscles light up when they are usually active (EMG timing).
// The pelvis is held still, as on a treadmill seen from the side.
import { centroid, spline, smooth, keys } from './kit.js';
import { N_, t } from '../i18n/index.js';

const HIP = spline([[0, 30], [0.1, 25], [0.3, 8], [0.5, -10], [0.6, -2], [0.75, 22], [0.87, 33], [1, 30]]);
const KNEE = spline([[0, 4], [0.15, 18], [0.4, 4], [0.6, 38], [0.72, 62], [0.85, 32], [0.97, 2], [1, 4]]);
const ANKLE = spline([[0, 0], [0.07, -7], [0.3, 5], [0.48, 10], [0.62, -18], [0.75, -3], [0.9, 0], [1, 0]]);
const TOES = spline([[0, 0], [0.4, 5], [0.55, 25], [0.62, 35], [0.7, 8], [0.8, 0], [1, 0]]);
const bump = (p, a, b) => { const w = (b - a + 1) % 1 || 1, x = ((p - a + 1) % 1) / w; return x <= 1 ? Math.sin(Math.PI * x) : 0; };
const MUSCLES = [
  { rx: /gluteus maximus/i, on: p => bump(p, 0.93, 0.18), name: N_('process.walk.gluteus_maximus') },
  { rx: /vastus|rectus femoris/i, on: p => Math.max(bump(p, 0.93, 0.18), 0.5 * bump(p, 0.5, 0.65)), name: N_('process.walk.quadriceps') },
  { rx: /biceps femoris|semitendinosus|semimembranosus/i, on: p => bump(p, 0.78, 0.06), name: N_('process.walk.hamstrings') },
  { rx: /tibialis anterior/i, on: p => Math.max(bump(p, 0.92, 0.12), 0.7 * bump(p, 0.58, 0.95)), name: N_('process.walk.tibialis_anterior') },
  { rx: /gastrocnemius|soleus/i, on: keys([[0, 0], [0.1, 0.15], [0.3, 0.55], [0.48, 1], [0.6, 0], [1, 0]]), name: N_('process.walk.calf') },   // peaks just before push-off
];
const PHASE = p => p < 0.02 ? N_('process.walk.heel_strike') : p < 0.12 ? N_('process.walk.loading_leg') : p < 0.31 ? N_('process.walk.mid_stance') : p < 0.5 ? N_('process.walk.late_stance')
  : p < 0.62 ? N_('process.walk.push_off') : p < 0.75 ? N_('process.walk.early_swing') : p < 0.87 ? N_('process.walk.mid_swing') : N_('process.walk.late_swing');

export default {
  title: N_('process.walk.walking_one_stride'), rate: 0.5, period: 1.1,
  setup(k) {
    const { V, THREE } = k;
    const femur = k.byLabel('Right femur'), talus = k.byLabel('Right talus'), metas = k.find(/metatarsal bone of right foot|right .*metatarsal/i);
    if (!femur || !talus) return { update() {} };
    const fp = k.pts(femur, 5000), yMax = Math.max(...fp.map(p => p.y)), yMin = Math.min(...fp.map(p => p.y));
    const top = fp.filter(p => p.y > yMax - 0.05), mx = [...top].sort((a, b) => a.x - b.x)[Math.floor(top.length / 2)].x;
    const hip = centroid(top.filter(p => p.x > mx)), knee = centroid(fp.filter(p => p.y < yMin + 0.035));
    const tp = k.pts(talus, 1500), tMid = centroid(tp).y, ankle = centroid(tp.filter(p => p.y > tMid));
    const mp = k.pts(metas, 3000), zMax = Math.max(...mp.map(p => p.z)), mtp = centroid(mp.filter(p => p.z > zMax - 0.015));
    // which segment a point belongs to, with soft blending across each joint for muscle and skin
    const seg = p => (p.y > hip.y ? 0 : p.y > knee.y ? 1 : p.y > ankle.y ? 2 : p.z > mtp.z ? 4 : 3);
    const blend = (p, out) => {
      const b = (y, j, w) => smooth((y - (j - w)) / (2 * w));   // 1 above the joint, 0 below
      if (p.y > ankle.y + 0.02) {
        const h = b(p.y, hip.y, 0.03), kn = b(p.y, knee.y, 0.035);
        if (h > 0 && kn >= 1) return out.set(0, 1, h, 1 - h);
        if (kn > 0) return out.set(1, 2, kn, 1 - kn);
        const a = b(p.y, ankle.y, 0.02); return out.set(2, 3, a, 1 - a);
      }
      const a = b(p.y, ankle.y, 0.02), t = smooth((p.z - (mtp.z - 0.01)) / 0.02);
      return a > 0 ? out.set(2, 3, a, 1 - a) : out.set(3, 4, 1 - t, t);
    };
    // the skeleton
    const B = [0, 1, 2, 3, 4].map(() => new THREE.Bone());
    B[0].position.copy(hip); B[1].position.set(0, 0, 0); B[2].position.copy(knee).sub(hip); B[3].position.copy(ankle).sub(knee); B[4].position.copy(mtp).sub(ankle);
    for (let i = 1; i < 5; i++) B[i - 1].add(B[i]);
    k.add(B[0]);
    k.space.updateMatrixWorld(true);
    const skel = new THREE.Skeleton(B);
    // swap every mesh for a skinned copy (the originals come back when the view changes)
    const swaps = [], q = V(), w = new THREE.Vector4();
    for (const m of k.all) {
      const g = m.geometry, pos = g.attributes.position, M = k.rel(m);
      if (g.userData.skinTag !== 'walk') {
        const si = new Uint16Array(pos.count * 4), sw = new Float32Array(pos.count * 4);
        const rigid = m.userData.system === 'skeleton', patella = /patella/i.test(m.userData.label || '');
        const cs = rigid ? seg(centroid(k.pts(m, 300))) : 0;
        for (let i = 0; i < pos.count; i++) {
          q.fromBufferAttribute(pos, i).applyMatrix4(M);
          if (patella) w.set(1, 2, 0.5, 0.5); else if (rigid) w.set(cs, 0, 1, 0); else blend(q, w);
          si[i * 4] = w.x; si[i * 4 + 1] = w.y; sw[i * 4] = w.z; sw[i * 4 + 1] = w.w;
        }
        g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
        g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
        g.userData.skinTag = 'walk';
      }
      const s = new THREE.SkinnedMesh(g, m.material);
      s.name = m.name; s.userData = m.userData; s.renderOrder = m.renderOrder;
      s.position.copy(m.position); s.quaternion.copy(m.quaternion); s.scale.copy(m.scale);
      m.parent.add(s); m.visible = false; m.skinCopy = s;
      swaps.push([m, s]);
    }
    k.space.updateMatrixWorld(true);
    for (const [, s] of swaps) s.bind(skel);
    k.onDispose(() => { for (const [m, s] of swaps) { s.removeFromParent(); m.visible = true; m.skinCopy = null; } });
    const shell = k.skinShell(skel, blend);   // the see-through leg bends too
    // muscles glow when active
    const groups = MUSCLES.map(G => ({ ...G, u: swaps.filter(([m]) => G.rx.test(m.userData.label || '')).map(([, s]) => k.glow(s)) }));
    const deg = THREE.MathUtils.degToRad, pink = new THREE.Color('#ff6b9d');
    let active = '';
    return {
      update(p) {
        shell();
        B[1].rotation.x = -deg(HIP(p)); B[2].rotation.x = deg(KNEE(p)); B[3].rotation.x = -deg(ANKLE(p)); B[4].rotation.x = -deg(TOES(p));
        const on = [];
        for (const G of groups) { const a = G.on(p); for (const u of G.u) u.uFlat.value.copy(pink).multiplyScalar(0.55 * a); if (a > 0.35) on.push(t(G.name)); }
        active = on.join(', ');
      },
      readout: {
        note: N_('process.walk.one_stride_1_1_s'),
        xLabel: N_('process.walk.one_stride_heel_strike_heel'),
        series: [
          { label: N_('process.walk.hip'), color: '#9d8fff', fn: HIP, min: -25, max: 70 },
          { label: N_('process.walk.knee'), color: '#ff6b9d', fn: KNEE, min: -25, max: 70 },
          { label: N_('process.walk.ankle'), color: '#ffc94d', fn: ANKLE, min: -25, max: 70 },
        ],
        guides: [{ y: 0 }],
        status: p => (active ? t('process.walk.phase_working_muscles', { phase: t(PHASE(p)), muscles: active }) : t(PHASE(p))),
        windows: { 0: [0, 0.5], 1: [0.55, 0.85], 2: [0.45, 0.62], 3: [0, 0.62] },
      },
    };
  },
};
