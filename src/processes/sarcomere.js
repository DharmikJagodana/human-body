// One twitch of a sarcomere. Calcium released from the sarcoplasmic reticulum uncovers the binding sites on
// actin; myosin heads cycle and pull the thin filaments toward the middle, so the Z discs close in
// (about 2.5 → 2.0 µm here); as calcium is pumped back the titin springs return it to rest length.
import { centroid, pca, keys } from './kit.js';
import { N_, t } from '../i18n/index.js';

const CA = keys([[0, 0.05], [0.06, 0.05], [0.12, 1], [0.3, 0.45], [0.55, 0.08], [1, 0.05]]);
const SHORT = keys([[0, 0], [0.1, 0], [0.38, 1], [0.48, 1], [0.85, 0], [1, 0]]);

export default {
  title: N_('Contraction (one twitch)'), rate: 1 / 10, period: 0.3,
  setup(k) {
    const z = k.one(/z disc/), heads = k.one(/myosin heads/), titin = k.one(/titin/);
    const zp = k.pts(z, 3000), c = centroid(zp), ax = pca(zp).axes[0].dir;
    const L = Math.max(...zp.map(p => p.clone().sub(c).dot(ax))) - Math.min(...zp.map(p => p.clone().sub(c).dot(ax)));
    const thin = k.find(/actin (left|right)/).map(m => { const d = c.clone().sub(k.center(m)); const s = Math.sign(d.dot(ax)) || 1; return { r: k.rig(m), d: ax.clone().multiplyScalar(s) }; });
    const zr = k.rig(z), tr = titin && k.rig(titin);
    if (heads) k.glow(heads);
    for (const m of k.find(/actin/)) k.glow(m);
    const M = new k.THREE.Matrix4();
    return {
      update(p, T) {
        const s = SHORT(p), ca = CA(p);
        for (const t of thin) t.r.set(M.makeTranslation(t.d.x * 0.1 * L * s, t.d.y * 0.1 * L * s, t.d.z * 0.1 * L * s));
        k.stretchAbout(c, ax, 1 - 0.2 * s, 1, M); zr.set(M); tr?.set(M);
        if (heads) heads.material.userData.proc.uFlat.value.setRGB(0.35 * ca * (0.6 + 0.4 * Math.sin(T * 900)), 0.1 * ca, 0.25 * ca);
        for (const m of k.find(/actin/)) m.material.userData.proc?.uFlat.value.setRGB(0.05 * ca, 0.18 * ca, 0.12 * ca);
      },
      readout: {
        note: N_('one twitch ≈ 0.3 s'),
        series: [
          { label: N_('Calcium'), color: '#9d8fff', fn: CA, min: -0.05, max: 1.1 },
          { label: N_('Shortening (2.5 → 2.0 µm)'), color: '#ff6b9d', fn: SHORT, min: -0.05, max: 1.1 },
        ],
        status: p => (p < 0.1 ? N_('A nerve impulse arrives: calcium floods out of the sarcoplasmic reticulum.')
          : p < 0.45 ? N_('Calcium uncovers actin. Myosin heads grab, pull and let go, over and over: the thin filaments slide to the middle.')
          : N_('Calcium is pumped away; the heads let go and titin springs the sarcomere back.')),
        windows: { 3: [0.1, 0.45], 4: [0.45, 0.9] },
      },
    };
  },
};
