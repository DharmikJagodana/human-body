// The eye adjusting. Bright light: after about 0.25 s the pupil narrows from about 6 to 2.5 mm within a second,
// then widens again more slowly when the light goes. A quick look to the side (a saccade of ~18°, about 60 ms) is made
// by the lateral rectus. Looking at something near: the ciliary muscle contracts, slackening the zonular fibres, so the elastic lens rounds up,
// the eye turns inward (medial rectus) and the pupil narrows a little: the near triad.
// Throughout, rays from an upright arrow in front of the eye bend at the cornea (about two-thirds of the eye's
// focusing power, ~43 of ~60 dioptres) and again at the lens, and cross at the nodal point (~7 mm behind the
// cornea), so the image on the retina is upside down. When the arrow comes close, the lens takes a moment to
// round up: until it does, the rays would meet behind the retina and the image is blurred. Signals leave along
// the optic nerve (about 1.2 million ganglion-cell axons) all the time.
import { keys } from './kit.js';
import { N_, t } from '../i18n/index.js';

const LIGHT = p => (p > 0.3 && p < 0.6 ? 1 : 0);
// near focus comes after the pupil has widened again, so its own small narrowing (the near triad) can be seen
const NEAR = keys([[0, 0], [0.82, 0], [0.86, 1], [0.94, 1], [0.98, 0], [1, 0]]);
const OBJ = keys([[0, 0], [0.79, 0], [0.82, 1], [0.94, 1], [0.98, 0], [1, 0]]);   // the arrow comes close just before the lens catches up
const BLUR = p => Math.max(0, OBJ(p) - NEAR(p));
const PUPIL0 = keys([[0, 6], [0.325, 6], [0.42, 2.6], [0.6, 2.6], [0.63, 2.7], [0.8, 5.8], [1, 6]]);
const PUPIL = p => PUPIL0(p) - 1.2 * NEAR(p);
const LOOK = keys([[0, 0], [0.11, 0], [0.116, 1], [0.21, 1], [0.216, 0], [1, 0]]);   // a saccade out and back, 60 ms each way

export default {
  title: N_('process.eye.light_looking_focusing'), rate: 1, period: 10,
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
    // see inside: glassy coats, so the light path shows
    for (const m of k.all) if (/rectus|oblique|lacrimal|check ligament/i.test(m.userData.label || '')) k.opacity(m, 0.45);
    for (const m of globe) if (/sclera|choroid|vitreous/i.test(m.userData.label || '')) k.opacity(m, /vitreous/i.test(m.userData.label) ? 0.12 : 0.28);
    // the optics, in the eye's own frame: cornea apex, nodal point, back of the eye (the retina)
    const cp = k.pts(cornea, 2000), bp = k.pts(globe.filter(m => /sclera|vitreous|choroid/i.test(m.userData.label || '')), 4000);
    const apex = cp.reduce((a, q) => (q.clone().sub(gc).dot(n) > a.clone().sub(gc).dot(n) ? q : a)).clone();
    const back = bp.reduce((a, q) => (q.clone().sub(gc).dot(n) < a.clone().sub(gc).dot(n) ? q : a)).clone();
    const AX = apex.clone().sub(back).dot(n);   // axial length (~24 mm)
    const nodal = apex.clone().addScaledVector(n, -0.3 * AX), retina = nodal.clone().sub(back).dot(n) * 0.97;
    const corneaPt = apex.clone().addScaledVector(n, -0.03 * AX), lensPt = lc.clone();
    // rays: 5 from the arrow's tip (gold), 5 from its base (blue); the image on the retina; the arrow itself
    const NR = 5, segs = new Float32Array(2 * NR * 3 * 2 * 3 + 6), cols = new Float32Array(segs.length);
    const gold = new THREE.Color('#ffc94d'), blue = new THREE.Color('#46d0ff');
    for (let s2 = 0; s2 < 2; s2++) for (let i = 0; i < NR * 3 * 2; i++) (s2 ? blue : gold).toArray(cols, (s2 * NR * 6 + i) * 3);
    new THREE.Color('#f3f1ff').toArray(cols, cols.length - 6); new THREE.Color('#f3f1ff').toArray(cols, cols.length - 3);
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(segs, 3).setUsage(THREE.DynamicDrawUsage));
    lg.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    const lm = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, depthTest: false });
    const rays = new THREE.LineSegments(lg, lm); rays.renderOrder = 5; rays.frustumCulled = false; rays.raycast = () => {};
    k.add(rays); k.onDispose(() => { lg.dispose(); lm.dispose(); });
    const tips = k.swarm(4, new THREE.SphereGeometry(size * 0.018, 12, 8), 0xffffff, { emissive: 1.2 });
    [gold, blue, gold, blue].forEach((c, i) => tips.mesh.setColorAt(i, c));
    tips.mesh.material.emissiveIntensity = 0.35;   // let each dot keep its own colour
    // signals leaving along the optic nerve
    const nerves = k.all.filter(m => /optic nerve/i.test(m.userData.label || ''));
    const nUs = [];
    if (nerves.length) {
      const npts = k.pts(nerves, 3000), npath = k.centreline(npts, 10, npts.reduce((a, q) => (q.distanceToSquared(back) < a.distanceToSquared(back) ? q : a)));
      for (const m of nerves) { k.bindPath(m, npath); const u = k.glow(m, { wave: true }); u.uGlowCol.value.set('#ff6b9d'); u.uWidth.value = 0.05; nUs.push(u); }
    }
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
        if (LIGHT(p)) lamp.set(0, gc.clone().addScaledVector(n, AX * 1.9).addScaledVector(up, AX * 0.8)); else lamp.hide(0);
        lamp.commit();
        // the light path, recomputed for where the eye points now
        const o = OBJ(p), dist = AX * (2.1 - 1.0 * o), hObj = AX * (0.32 - 0.1 * o);
        const nA = n.clone().transformDirection(A), upA = up.clone().transformDirection(A);
        const nd = nodal.clone().applyMatrix4(A), c0 = corneaPt.clone().applyMatrix4(A), l0 = lensPt.clone().applyMatrix4(A);
        const rp = (PUPIL(p) / 2) / 24 * AX, blur = 1 + 0.35 * BLUR(p);
        const base = gc.clone().addScaledVector(n, dist);   // the arrow stays put in the room while the eye moves
        let w = 0;
        const put = (a, b) => { a.toArray(segs, w); b.toArray(segs, w + 3); w += 6; };
        const img = [];
        [hObj, -hObj].forEach((h, j) => {
          const O = base.clone().addScaledVector(up, h);
          const dir = nd.clone().sub(O).normalize(), reach = retina / Math.max(0.2, -dir.dot(nA));   // dir points back into the eye
          const I = nd.clone().addScaledVector(dir, reach * blur);
          img.push(nd.clone().addScaledVector(dir, reach));
          for (let i = 0; i < NR; i++) {
            const hh = rp * (i / (NR - 1) * 2 - 1);
            const C = c0.clone().addScaledVector(upA, hh * 1.25), Lp = l0.clone().addScaledVector(upA, hh);
            // stop at the retina: the part of Lp→I in front of it
            const dl = Lp.clone().sub(nd).dot(nA), di = I.clone().sub(nd).dot(nA), t2 = Math.min(1, (-retina - dl) / (di - dl || -1e-9));
            put(O, C); put(C, Lp); put(Lp, Lp.clone().lerp(I, t2));
          }
          tips.set(j, O);
        });
        put(base.clone().addScaledVector(up, hObj), base.clone().addScaledVector(up, -hObj));   // the arrow's shaft
        lg.attributes.position.needsUpdate = true;
        tips.set(2, img[0], 1 - 0.5 * BLUR(p)); tips.set(3, img[1], 1 - 0.5 * BLUR(p));   // the image, upside down
        tips.mesh.instanceColor.needsUpdate = true; tips.commit();
        const q = p * 14;   // a train of signals, about 1.4 a second on screen
        for (const u of nUs) { u.uFront.value = (q % 1) * 1.3 - 0.15; u.uFront2.value = ((q + 0.5) % 1) * 1.3 - 0.15; u.uGlow.value = 0.9; }
      },
      readout: {
        windows: { 0: [0, 0.11], 1: [0.23, 0.8], 2: [0.797, 0.975], 6: [0.11, 0.23] },
        key: [{ label: N_('process.key.light_top'), color: '#ffc94d' }, { label: N_('process.key.light_bottom'), color: '#46d0ff' }, { label: N_('process.key.signal_to_brain'), color: '#ff6b9d' }],
        note: N_('process.eye.pupil_6_2_5_mm'),
        series: [
          { label: N_('process.eye.pupil_mm'), color: '#ffc94d', fn: PUPIL, min: 1, max: 7 },
          { label: N_('process.eye.near_focus'), color: '#9d8fff', fn: NEAR, min: -0.1, max: 1.1 },
        ],
        status: p => (p > 0.11 && p < 0.23 ? N_('process.eye.saccade_lateral_rectus_snaps_eye')
          : LIGHT(p) ? N_('process.eye.bright_light_quarter_second_later')
          : BLUR(p) > 0.15 ? N_('process.eye.close_object_blurred_until_lens')
          : NEAR(p) > 0.05 ? N_('process.eye.looking_something_close_lens_thickens')
          : p > 0.6 ? N_('process.eye.light_goes_pupil_widens_again')
          : p < 0.11 ? N_('process.eye.light_bends_image_upside_down')
          : N_('process.eye.dim_light_pupil_wide_about')),
      },
    };
  },
};
