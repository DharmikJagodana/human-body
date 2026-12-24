// The larynx at work, on the real BodyParts3D cartilages, ligaments and muscles.
// The vocal folds run from the inside of the thyroid cartilage at the front to the arytenoids at the back.
// Breathing: the posterior crico-arytenoids swing the arytenoids apart and the glottis opens into a V
// (wider breathing in). Speaking: the lateral crico-arytenoids and the transverse arytenoid swing them
// together; air from the lungs blows the closed folds apart and they snap back, ~100–220 times a second
// (shown hugely slowed). Swallowing: the whole larynx is pulled up and forward under the tongue (~2 cm), the
// vocal folds shut tight and the epiglottis tips back and down over the entrance, so food slides past into
// the oesophagus.
import { keys, centroid } from './kit.js';
import { N_ } from '../i18n/index.js';

// the cycle, 0–1: breathe in, breathe out, speak, swallow
const OPEN = keys([[0, 0.5], [0.12, 1], [0.24, 0.8], [0.38, 0.5], [0.44, 0], [0.7, 0], [0.74, 0], [0.78, -0.15], [0.94, -0.15], [0.97, 0.2], [1, 0.5]]);   // fold swing: 1 wide open, 0 together, <0 squeezed
const AIR = keys([[0, -0.4], [0.12, -1], [0.24, -0.5], [0.26, 0.3], [0.38, 0.8], [0.43, 0.3], [0.46, 0.55], [0.7, 0.55], [0.74, 0], [0.97, 0], [1, -0.4]]);   // − in, + out
const VOICE = keys([[0, 0], [0.45, 0], [0.48, 1], [0.69, 1], [0.72, 0], [1, 0]]);
const LIFT = keys([[0, 0], [0.74, 0], [0.8, 1], [0.92, 1], [0.98, 0], [1, 0]]);
const STATE = p => p < 0.24 ? N_('process.larynx.breathing_in_folds_apart') : p < 0.43 ? N_('process.larynx.breathing_out')
  : p < 0.72 ? N_('process.larynx.speaking_folds_vibrate') : p < 0.97 ? N_('process.larynx.swallowing_larynx_rises') : N_('process.larynx.breathing_again');

export default {
  title: N_('process.larynx.breathing_speaking_swallowing'), rate: 1, period: 10, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const L = l => k.byLabel(l);
    // i18n-ignore: BodyParts3D part names used to find meshes (part names stay in English)
    const thy = L('Thyroid cartilage'), epi = L('Epiglottis'), trach = L('Trachea');
    const FOLD = /^(left|right) (vocal ligament|vocalis|thyro-arytenoid|conus elasticus|arytenoid cartilage|oblique arytenoid|aryepiglotticus)$/i;
    const byLab = rx => k.all.filter(m => rx.test(m.userData.label || ''));
    const folds = { L: byLab(FOLD).filter(m => /^left/i.test(m.userData.label)), R: byLab(FOLD).filter(m => /^right/i.test(m.userData.label)) };
    const lig = { L: L('Left vocal ligament'), R: L('Right vocal ligament') };   // i18n-ignore: part names, matched not shown
    if (!thy || !lig.L || !lig.R) return { update() {} };
    const mid = k.center(thy).x, up = V(0, 1, 0);
    // each fold swings about its front end, where both folds meet inside the thyroid angle
    const front = s => k.pts(lig[s], 1500).reduce((a, q) => (q.z > a.z ? q : a));
    const back = s => k.pts(lig[s], 1500).reduce((a, q) => (q.z < a.z ? q : a));
    const side = { L: k.center(lig.L).x > mid ? 1 : -1 }; side.R = -side.L;   // which way is outward
    const piv = { L: front('L'), R: front('R') };
    const rigs = { L: folds.L.map(m => k.rig(m)), R: folds.R.map(m => k.rig(m)) };
    // (about +y a positive angle swings a point behind the pivot toward −x)
    const swing = (s, a, out) => k.rotAbout(piv[s], up, -side[s] * a, out);

    // swallowing: everything but the trachea's lower part moves up and forward; the hyoid most
    const all = k.all.filter(m => !folds.L.includes(m) && !folds.R.includes(m) && m !== epi && m !== trach);
    const hyo = L('Hyoid bone');   // i18n-ignore: part names, matched not shown
    const body = all.filter(m => m !== hyo).map(m => k.rig(m)), hRig = hyo ? k.rig(hyo) : null, tRig = trach ? k.rig(trach) : null;
    // the epiglottis hinges at its stalk (its lowest point), tipping back over the inlet
    const ep = epi ? k.pts(epi, 2000) : [], stalk = ep.length ? ep.reduce((a, q) => (q.y < a.y ? q : a)) : null, eRig = epi ? k.rig(epi) : null;
    const across = V(1, 0, 0);
    for (const m of [thy, L('Cricoid cartilage'), L('Thyroid gland (reconstructed)')].filter(Boolean)) k.tissue(m, 0.3, 0.85);   // i18n-ignore: part names, matched not shown
    for (const m of byLab(/thyrohyoid membrane|sternothyroid|thyrohyoid$|cricothyroid/i)) k.tissue(m, 0.1, 0.55);

    // air: up the trachea, through the gap between the folds, out above
    const glottis = centroid([piv.L, piv.R, back('L'), back('R')]);
    const tp = trach ? k.pts(trach, 2000) : [], bottom = tp.length ? tp.reduce((a, q) => (q.y < a.y ? q : a)) : glottis.clone().add(V(0, -0.06, 0));
    const tc = tp.length ? centroid(tp) : bottom;
    const above = glottis.clone().add(V(0, 0.045, -0.005));
    const path = new k.Path([V(tc.x, bottom.y, tc.z), V(tc.x, (bottom.y + glottis.y) / 2, tc.z), glottis, above]);
    k.trail(path, 0x0aa5e0, { radius: 0.0012, speed: 0.4, dash: 0.008, opacity: 0.8 });
    const R = k.rng(4), N = 70, air = k.swarm(N, new THREE.SphereGeometry(0.0011, 8, 6), 0x46d0ff, { emissive: 1.2 });
    const puffs = Array.from({ length: N }, () => ({ u: R(), o: V(R() - 0.5, 0, R() - 0.5).multiplyScalar(0.006) }));
    const gU = path.project(glottis);
    // sound: rings spreading up from the vibrating folds
    const NR = 4, ringGeo = new THREE.TorusGeometry(1, 0.035, 6, 40), ringMat = new THREE.MeshBasicMaterial({ color: 0xff6b9d, transparent: true, depthWrite: false });
    const rings = Array.from({ length: NR }, () => k.add(new THREE.Mesh(ringGeo, ringMat.clone())));
    for (const r of rings) { r.rotation.x = Math.PI / 2; r.raycast = () => {}; r.renderOrder = 6; }
    k.onDispose(() => { ringGeo.dispose(); ringMat.dispose(); for (const r of rings) r.material.dispose(); });

    const M = new THREE.Matrix4(), Ms = new THREE.Matrix4(), Lf = new THREE.Matrix4(), H = new THREE.Matrix4(), P = V(), deg = THREE.MathUtils.degToRad;
    return {
      update(p, T, dt) {
        const lift = LIFT(p), v = VOICE(p);
        Lf.makeTranslation(0, 0.02 * lift, 0.006 * lift);
        for (const r of body) r.set(Lf);
        if (hRig) hRig.set(H.makeTranslation(0, 0.024 * lift, 0.012 * lift));
        if (tRig) tRig.set(H.makeTranslation(0, 0.01 * lift, 0.003 * lift));
        // the folds: swung open or together, and while speaking blown apart and snapping back (slowed ~40×)
        const vib = v * Math.max(0, Math.sin(T * 2 * Math.PI * 4.5)) ** 2;
        const a = deg(13) * OPEN(p) + deg(3.5) * vib;
        for (const s of ['L', 'R']) { swing(s, a, Ms); M.multiplyMatrices(Lf, Ms); for (const r of rigs[s]) r.set(M); }
        // the epiglottis tips back over the inlet while swallowing
        if (eRig) eRig.set(M.multiplyMatrices(Lf, k.rotAbout(stalk, across, -deg(70) * lift, Ms)));
        // air moves only when the glottis is open (or the folds are vibrating)
        const flow = AIR(p) * (OPEN(p) > 0.02 || v > 0.1 ? 1 : 0);
        for (let i = 0; i < N; i++) {
          const b = puffs[i];
          b.u += dt * 0.5 * flow; b.u -= Math.floor(b.u);
          const near = Math.exp(-(((b.u - gU) / 0.06) ** 2));   // squeezed through the narrow gap
          path.at(b.u, P).addScaledVector(b.o, 1 - 0.8 * near * (OPEN(p) < 0.3 ? 1 : 0.4));
          air.set(i, P.applyMatrix4(Lf), Math.abs(flow) > 0.05 ? 1 : 0);
        }
        air.commit();
        rings.forEach((r, i) => {
          const q = ((T * 0.9 + i / NR) % 1);
          r.position.copy(glottis).applyMatrix4(Lf); r.position.y += q * 0.035;   // up through the throat and mouth
          r.scale.setScalar(0.004 + q * 0.009);
          r.material.opacity = v * (1 - q) * 0.7; r.visible = v > 0.02;
        });
      },
      readout: {
        key: [{ label: N_('process.key.air'), color: '#46d0ff' }, { label: N_('process.larynx.sound'), color: '#ff6b9d' }],
        note: N_('process.larynx.folds_vibrate_100_220'),
        series: [
          { label: N_('process.larynx.glottis_opening'), color: '#9d8fff', fn: p => Math.max(0, OPEN(p)), min: -0.05, max: 1.1 },
          { label: N_('process.larynx.larynx_height'), color: '#ff6b9d', fn: p => 20 * LIFT(p), min: -1, max: 22 },
        ],
        status: STATE,
        windows: { 1: [0.72, 0.97], 2: [0, 0.43], 3: [0.43, 0.72] },
      },
    };
  },
};
