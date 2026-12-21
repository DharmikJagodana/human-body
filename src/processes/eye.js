// The eye adjusting. Bright light: after about 0.25 s the pupil narrows from about 6 to 2.5 mm within a second,
// then widens again more slowly when the light goes. A quick look to the side (a saccade, about 40 ms) is made
// by the lateral rectus. Looking at something near: the ciliary muscle contracts, slackening the zonular fibres, so the elastic lens rounds up,
// the eye turns inward (medial rectus) and the pupil narrows a little: the near triad.
import { keys } from './kit.js';
import { N_, t } from '../i18n/index.js';

const LIGHT = p => (p > 0.3 && p < 0.6 ? 1 : 0);
const NEAR = keys([[0, 0], [0.66, 0], [0.72, 1], [0.84, 1], [0.9, 0], [1, 0]]);
const PUPIL0 = keys([[0, 6], [0.325, 6], [0.42, 2.6], [0.6, 2.6], [0.63, 2.7], [0.92, 5.8], [1, 6]]);
const PUPIL = p => PUPIL0(p) - 1.2 * NEAR(p);
const LOOK = keys([[0, 0], [0.11, 0], [0.115, 1], [0.21, 1], [0.215, 0], [1, 0]]);   // a saccade out and back

export default {
  title: N_('Light, looking and focusing'), rate: 1, period: 10,
  setup(k) {
    const { V, THREE } = k;
    // i18n-ignore: BodyParts3D part names used to find meshes (part names stay in English)
    const L = l => k.byLabel(l);
    const iris = L('Right iris'), lens = L('Right lens'), cornea = L('Right cornea'), vit = L('Right vitreous body'), sclera = L('Right sclera');   // i18n-ignore: part names, matched not shown
    if (!iris || !lens || !cornea) return { update() {} };
    const globe = ['Right cornea', 'Right sclera', 'Right choroid', 'Right iris', 'Right lens', 'Right vitreous body', 'Anterior chamber of right eyeball', 'Right corona ciliaris']   // i18n-ignore: part names, matched not shown
      .flatMap(l => k.all.filter(m => m.userData.label === l));
    const gc = k.center(vit || sclera || cornea), n = k.center(cornea).sub(gc).normalize();   // optical axis, pointing forward
    const lr = L('Right lateral rectus'), mr = L('Right medial rectus');   // i18n-ignore: part names, matched not shown
    const up = V(0, 1, 0).addScaledVector(n, -n.y).normalize();
    const side = lr ? Math.sign(k.center(lr).sub(gc).dot(up.clone().cross(n))) : 1;   // which turn is outward
    // the iris, reshaped about the pupil: its outer edge stays put while the pupil's edge moves
    const g0 = iris.geometry, g = g0.clone(); iris.geometry = g;
    k.onDispose(() => { iris.geometry = g0; g.dispose(); });
    const M = k.rel(iris), Mi = M.clone().invert(), pos = g.attributes.position;
    const ip = []; for (let i = 0; i < pos.count; i++) ip.push(V().fromBufferAttribute(pos, i).applyMatrix4(M));
    const ic = k.center(iris);
    const polar = ip.map(q => { const d = q.clone().sub(ic), h = d.dot(n), rad = d.addScaledVector(n, -h); return { h, rad, r: rad.length() }; });
    const R = Math.max(...polar.map(q => q.r)), r0 = Math.min(...polar.map(q => q.r));
    let lastD = -1;
    const shapeIris = D => {
      if (Math.abs(D - lastD) < 0.02) return; lastD = D;
      const rp = Math.min(R * 0.85, r0 * D / 4), s = (R - rp) / (R - r0), P = V();
      polar.forEach((q, i) => {
        const r2 = R - (R - q.r) * s;
        P.copy(ic).addScaledVector(n, q.h).addScaledVector(q.rad, q.r > 1e-9 ? r2 / q.r : 0).applyMatrix4(Mi);
        pos.setXYZ(i, P.x, P.y, P.z);
      });
      pos.needsUpdate = true;
    };
    const rigs = globe.map(m => ({ m, r: k.rig(m) })), lc = k.center(lens);
    const ul = lr ? k.glow(lr) : null, um = mr ? k.glow(mr) : null;
    const size = k.size(globe);
    const lamp = k.swarm(1, new THREE.SphereGeometry(size * 0.08, 20, 14), 0xfff2b0, { emissive: 1.6 });
    const near = k.swarm(1, new THREE.OctahedronGeometry(size * 0.06), 0x9d8fff, { emissive: 1 });
    const A = new THREE.Matrix4(), S = new THREE.Matrix4(), pink = new THREE.Color('#ff6b9d');
    return {
      update(p) {
        shapeIris(PUPIL(p));
        const ang = side * (0.32 * LOOK(p) - 0.12 * NEAR(p));   // out for the saccade, in for near focus
        k.rotAbout(gc, up, ang, A);
        const f = NEAR(p);
        for (const { m, r } of rigs) r.set(m === lens ? A.clone().multiply(k.stretchAbout(lc, n, 1 + 0.14 * f, 1 - 0.05 * f, S)) : A);
        if (ul) ul.uFlat.value.copy(pink).multiplyScalar(0.6 * LOOK(p));
        if (um) um.uFlat.value.copy(pink).multiplyScalar(0.6 * f);
        if (LIGHT(p)) lamp.set(0, gc.clone().addScaledVector(n, size * 2.2).addScaledVector(up, size * 0.6)); else lamp.hide(0);
        if (f > 0.05) near.set(0, gc.clone().addScaledVector(n, size * (2.6 - 1.4 * f)), f); else near.hide(0);
        lamp.commit(); near.commit();
      },
      readout: {
        note: N_('pupil 6 → 2.5 mm in bright light'),
        series: [
          { label: N_('Pupil (mm)'), color: '#ffc94d', fn: PUPIL, min: 1, max: 7 },
          { label: N_('Near focus'), color: '#9d8fff', fn: NEAR, min: -0.1, max: 1.1 },
        ],
        status: p => (p > 0.11 && p < 0.23 ? N_('A saccade: the lateral rectus snaps the eye to the side and back, in about 40 ms each way.')
          : LIGHT(p) ? N_('A bright light: a quarter of a second later the pupil narrows to about 2.5 mm.')
          : NEAR(p) > 0.05 ? N_('Looking at something close: the lens thickens to focus, the eye turns in (medial rectus) and the pupil narrows a little.')
          : p > 0.6 ? N_('The light goes: the pupil widens again, more slowly.')
          : N_('Dim light: the pupil is wide, about 6 mm, to let more light in.')),
      },
    };
  },
};
