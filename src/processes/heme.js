// One heme picks up O₂. Without oxygen the iron sits slightly out of the ring's plane (the ring domes); when O₂
// binds the iron moves into the plane. In haemoglobin that small shift pulls on the protein and starts the T→R
// switch. (The shift is about 0.4 Å; it is drawn larger here so you can see it.)
import { centroid, pca, smooth, keys } from './kit.js';
import { N_, t } from '../i18n/index.js';
import { dioxygen } from './hemoglobin.js';

const BOUND = keys([[0, 0], [0.25, 0], [0.4, 1], [0.7, 1], [0.85, 0], [1, 0]]);

export default {
  title: N_('O₂ binding to iron'), rate: 1, period: 8, timeText: N_('Not to time'),
  setup(k) {
    const ring = k.one(/porphyrin/), iron = k.one(/iron/);
    const pts = k.pts([ring], 3000), c = centroid(pts), n = pca(pts).axes[2].dir, size = k.size([ring]);
    const fe = k.rig(iron), o2 = dioxygen(k, size * 0.035);
    const site = k.center(iron).addScaledVector(n, size * 0.1), far = site.clone().addScaledVector(n, size * 0.7).addScaledVector(pca(pts).axes[0].dir, size * 0.3);
    k.glow(ring);
    const M = new k.THREE.Matrix4();
    let b = 0;
    return {
      update(p) {
        b = BOUND(p);
        fe.set(M.makeTranslation(-n.x * size * 0.03 * (1 - b), -n.y * size * 0.03 * (1 - b), -n.z * size * 0.03 * (1 - b)));
        o2.position.copy(far).lerp(site, smooth(Math.min(1, b * 1.2)));
        o2.lookAt(c); o2.rotateY(Math.PI / 2 - 0.5);
        o2.visible = p > 0.12 && p < 0.97;
        ring.material.userData.proc.uFlat.value.setRGB(0.35 * b, 0.02 * b, 0.03 * b);
      },
      readout: {
        status: p => (BOUND(p) > 0.5 ? N_('O₂ bound: the iron has moved into the plane of the ring, and the ring glows bright red (oxygenated).')
          : N_('No O₂: the iron sits just out of the ring’s plane, and the heme is a darker red.')),
      },
    };
  },
};
