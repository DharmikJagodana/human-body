// The jaw, on the real BodyParts3D mandible and teeth. The mandible is the only bone of the skull that moves.
// At each temporomandibular joint (TMJ) the condyle first ROTATES (hinge, the first ~20–25 mm of opening at the
// incisors), then GLIDES forward and down onto the articular eminence for a full opening of ~40–50 mm.
// Mouth: one chewing cycle (~0.8 s, about 1.2 a second): the jaw drops, swings toward the chewing side, and
// closes up and inward so the lower molars grind across the upper ones, while the tongue pushes the food back
// between the teeth. Molars bite with forces of a few hundred newtons.
// Skull: a slow full opening and closing, to show the hinge-then-glide of the joint.
import { keys, centroid } from './kit.js';
import { N_ } from '../i18n/index.js';

const LOWER = /lower|mandible|gingiva of lower jaw/i;   // i18n-ignore: part names, matched not shown

/** The mandible's hinge: the axis through the two condyles (the top of the mandible's back ends). */
function hinge(k, mand) {
  const pts = k.pts(mand, 6000), zMin = Math.min(...pts.map(p => p.z)), zMax = Math.max(...pts.map(p => p.z));
  const back = pts.filter(p => p.z < zMin + (zMax - zMin) * 0.3);   // the rami, at the back
  const yTop = Math.max(...back.map(p => p.y));
  const top = back.filter(p => p.y > yTop - 0.008);                 // the condyles
  const mid = centroid(pts).x;
  const L = centroid(top.filter(p => p.x > mid)), R = centroid(top.filter(p => p.x <= mid));
  const pivot = L.clone().add(R).multiplyScalar(0.5), axis = L.clone().sub(R).normalize();   // toward the body's left
  return { pivot, axis };
}
/** The pose of the mandible: opened by `ang` (radians) about the hinge, glided forward/down by `glide` (m), swung sideways by `side` (m). */
function pose(k, h, ang, glide, side, M) {
  // about the left-pointing axis a positive angle turns the chin down and back: the jaw opens
  k.rotAbout(h.pivot, h.axis, ang, M);
  const T = new k.THREE.Matrix4().makeTranslation(side, -glide * 0.45, glide);
  return M.premultiply(T);
}

const CHEW_OPEN = keys([[0, 0], [0.35, 1], [0.55, 0.75], [0.8, 0.05], [0.9, 0], [1, 0]]);      // opening, 0–1
const CHEW_SIDE = keys([[0, 0], [0.35, 0.3], [0.55, 1], [0.8, 0.5], [0.92, 0], [1, 0]]);         // toward the chewing side
const FORCE = keys([[0, 0.4], [0.08, 0], [0.75, 0], [0.84, 1], [0.94, 0.6], [1, 0.4]]);          // bite force on the food
const CHEW_STATE = p => p < 0.35 ? N_('process.jaw.jaw_drops') : p < 0.6 ? N_('process.jaw.jaw_swings_to_chewing_side')
  : p < 0.8 ? N_('process.jaw.jaw_closes_up_and_in') : N_('process.jaw.molars_grind_food');

const mouth = {
  title: N_('process.jaw.chewing'), rate: 0.5, period: 0.8,
  setup(k) {
    const { V, THREE } = k;
    const mand = k.byLabel('Mandible'); if (!mand) return { update() {} };   // i18n-ignore: part names, matched not shown
    const h = hinge(k, mand);
    const lower = k.all.filter(m => LOWER.test(m.userData.label || '')), tongue = k.byLabel('Tongue');   // i18n-ignore: part names, matched not shown
    const rigs = lower.map(m => k.rig(m)), tRig = tongue ? k.rig(tongue) : null;
    // the food: a soft bolus between the left molars, squashed as they close
    const upperMolars = k.find(/upper first secondary molar|upper second secondary premolar/i).filter(m => /^left/i.test(m.userData.label || ''));
    const lowerMolars = k.find(/lower first secondary molar|lower second secondary premolar/i).filter(m => /^left/i.test(m.userData.label || ''));
    const up = upperMolars.length ? k.center(upperMolars) : h.pivot.clone().add(V(0.02, -0.02, 0.04));
    const lowC = lowerMolars.length ? k.center(lowerMolars) : up.clone().add(V(0, -0.01, 0));
    const bolus = k.swarm(1, new THREE.SphereGeometry(0.0065, 20, 14), 0xc98d4a, { emissive: 0.15 });
    const crumbs = k.swarm(10, new THREE.SphereGeometry(0.0016, 8, 6), 0xd9a35b, { emissive: 0.15 });
    const R = k.rng(8), cr = Array.from({ length: 10 }, () => V(R() - 0.5, R() * 0.4, R() - 0.5).multiplyScalar(0.016));
    for (const m of k.find(/maxilla|palatine/i)) k.opacity(m, 0.55);
    const M = new THREE.Matrix4(), B = new THREE.Matrix4(), Mt = new THREE.Matrix4(), P = V(), Q = new THREE.Quaternion(), S = V();
    return {
      update(p) {
        const o = CHEW_OPEN(p), sd = CHEW_SIDE(p);
        pose(k, h, 0.26 * o, 0.002 * o, 0.004 * sd, M);
        for (const r of rigs) r.set(M);
        if (tRig) {   // the tongue rides with the floor of the mouth, a little less than the jaw, and leans toward the food
          pose(k, h, 0.15 * o, 0.001 * o, 0.006 * sd, Mt); tRig.set(Mt);
        }
        // the bolus sits on the lower molars and is squashed between the two rows
        const lowNow = lowC.clone().applyMatrix4(M);
        const gap = Math.max(0.0025, up.y - lowNow.y), sq = Math.min(1, gap / 0.013);
        P.copy(up).lerp(lowNow, 0.5);
        bolus.setM(0, B.compose(P, Q, S.set(1.25 - 0.25 * sq, 0.35 + 0.65 * sq, 1.2 - 0.2 * sq))); bolus.commit();
        cr.forEach((c, i) => crumbs.set(i, P.clone().add(c.clone().multiplyScalar(0.4 + 0.8 * FORCE(p))), FORCE(p) > 0.3 ? 1 : 0)); crumbs.commit();
      },
      readout: {
        windows: { 2: [0.6, 1], 3: [0.35, 0.6] },
        note: N_('process.jaw.about_1_2_chews_a_second'),
        series: [
          { label: N_('process.jaw.mouth_opening'), color: '#9d8fff', fn: p => 25 * CHEW_OPEN(p), min: -2, max: 28 },
          { label: N_('process.jaw.bite_force'), color: '#ff6b9d', fn: FORCE, min: -0.05, max: 1.1 },
        ],
        status: CHEW_STATE,
      },
    };
  },
};

// Skull: rotate first (0–0.35 of the opening), then glide forward onto the eminence.
const OPEN = keys([[0, 0], [0.45, 1], [0.6, 1], [1, 0]], false);
const ROT = o => Math.min(o, 0.55) / 0.55;              // the hinge does the first part of the opening…
const GLIDE = o => Math.max(0, o - 0.45) / 0.55;        // …then the condyle slides forward
const SKULL_STATE = p => { const o = OPEN(p), up = p < 0.45;
  return o < 0.05 ? N_('process.jaw.teeth_together') : up ? (GLIDE(o) > 0 ? N_('process.jaw.condyles_glide_forward') : N_('process.jaw.condyles_turn_hinge')) : N_('process.jaw.closing_glide_back_then_hinge'); };
const skull = {
  title: N_('process.jaw.opening_jaw'), rate: 1, period: 4,
  setup(k) {
    const mand = k.byLabel('Mandible'); if (!mand) return { update() {} };   // i18n-ignore: part names, matched not shown
    const h = hinge(k, mand);
    const rigs = k.all.filter(m => LOWER.test(m.userData.label || '')).map(m => k.rig(m));
    const M = new k.THREE.Matrix4();
    return {
      update(p) {
        const o = OPEN(p);
        pose(k, h, 0.36 * ROT(o) + 0.12 * GLIDE(o), 0.009 * GLIDE(o), 0, M);
        for (const r of rigs) r.set(M);
      },
      readout: {
        note: N_('process.jaw.full_opening_40_50_mm'),
        series: [
          { label: N_('process.jaw.mouth_opening'), color: '#9d8fff', fn: p => 45 * OPEN(p), min: -2, max: 50 },
          { label: N_('process.jaw.condyle_glide'), color: '#ff6b9d', fn: p => 9 * GLIDE(OPEN(p)), min: -0.5, max: 10 },
        ],
        status: SKULL_STATE,
      },
    };
  },
};

export default { mouth, skull };
