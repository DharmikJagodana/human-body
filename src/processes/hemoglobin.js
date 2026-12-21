// Cooperative oxygen binding. As the oxygen around the cell rises (tissues → lungs) O₂ lands on the four hemes;
// once about two are bound the molecule switches from its tense (T) to its relaxed (R) shape — one α/β pair
// turns about 15° against the other — and the rest bind much more easily. Saturation follows the Hill equation.
import { centroid, pca, smooth } from './kit.js';
import { N_, t } from '../i18n/index.js';

const P50 = 26.8, NH = 2.7;
export const hill = po2 => po2 ** NH / (po2 ** NH + P50 ** NH);
const PO2 = p => 12 + 88 * (0.5 - 0.5 * Math.cos(2 * Math.PI * p));   // mmHg: working muscle → lungs → back
const where = x => (x > 80 ? N_('process.hemoglobin.in_lungs') : x > 35 ? N_('process.hemoglobin.in_resting_tissue') : N_('process.hemoglobin.in_working_muscle'));

/** A small O₂ molecule: two oxygen atoms. */
export function dioxygen(k, r) {
  const g = new k.THREE.Group(), m = new k.THREE.MeshStandardMaterial({ color: 0xff3b3b, emissive: 0xff2020, emissiveIntensity: 0.45, roughness: 0.35 });
  for (const s of [-1, 1]) { const a = new k.THREE.Mesh(new k.THREE.SphereGeometry(r, 16, 12), m); a.position.x = s * r * 0.7; a.raycast = () => {}; g.add(a); }
  g.name = 'O2 (oxygen)'; return k.add(g);
}

export default {
  title: N_('process.hemoglobin.oxygen_binding'), rate: 1, period: 14, timeText: N_('common.not_time'),
  setup(k) {
    const { V } = k;
    const chains = { a1: k.one(/alpha.1/), b1: k.one(/beta.1/), a2: k.one(/alpha.2/), b2: k.one(/beta.2/) };
    const hemes = k.find(/heme.\d/);
    const all = k.pts(Object.values(chains), 6000), C = centroid(all);
    const size = k.size(Object.values(chains));
    const cp = Object.fromEntries(Object.entries(chains).map(([n, m]) => [n, k.pts(m, 1500)]));
    const owner = h => { const c = k.center(h); let b = null, bd = Infinity; for (const [n, pts] of Object.entries(cp)) for (const p of pts) { const d = p.distanceToSquared(c); if (d < bd) { bd = d; b = n; } } return b; };
    const H = hemes.map(h => {
      const pts = k.pts(h, 800), c = centroid(pts), n = pca(pts).axes[2].dir;
      if (c.clone().add(n).distanceTo(C) < c.clone().sub(n).distanceTo(C)) n.negate();
      return { mesh: h, c, n, chain: owner(h) };
    });
    const order = ['a1', 'a2', 'b1', 'b2'];
    H.sort((x, y) => order.indexOf(x.chain) - order.indexOf(y.chain));
    // the two αβ halves and the axis they turn about
    const half = n => [chains['a' + n], chains['b' + n], ...H.filter(h => h.chain.endsWith(n)).map(h => h.mesh)].filter(Boolean);
    const c1 = k.center(half(1)), c2 = k.center(half(2)), d = c2.clone().sub(c1).normalize();
    const dyad = pca(all).axes.map(a => a.dir).sort((x, y) => Math.abs(x.dot(d)) - Math.abs(y.dot(d)))[0];
    const axis = dyad.clone().cross(d).normalize();
    const rigs = [half(1).map(m => k.rig(m)), half(2).map(m => k.rig(m))];
    // four O₂ molecules, each with its own way in
    const r = size * 0.018;
    const O = H.map((h, i) => ({ g: dioxygen(k, r), site: h.c.clone().addScaledVector(h.n, r * 1.6), from: h.c.clone().sub(C).normalize().multiplyScalar(size * 0.5).add(C), b: 0 }));
    const thresholds = [0.125, 0.375, 0.625, 0.875];
    for (const h of H) k.glow(h.mesh);
    const M = k.THREE.Matrix4, R1 = new M(), R2 = new M(), P = V();
    let shown = { po2: 0, n: 0 };
    return {
      update(p, T, dt) {
        const po2 = PO2(p), S = hill(po2), n = thresholds.filter(t => S > t).length;
        const relax = smooth((S - 0.3) / 0.35);
        k.rotAbout(C, axis, -0.13 * relax, R1); k.rotAbout(C, axis, 0.13 * relax, R2);
        rigs[0].forEach(r => r.set(R1)); rigs[1].forEach(r => r.set(R2));
        O.forEach((o, i) => {
          const target = i < n ? 1 : 0;
          o.b += Math.sign(target - o.b) * Math.min(Math.abs(target - o.b), dt * 1.4);
          const site = P.copy(o.site).applyMatrix4(H[i].chain.endsWith('1') ? R1 : R2);
          o.g.position.copy(o.from).lerp(site, smooth(o.b));
          o.g.lookAt(C); o.g.visible = o.b > 0.005;
          o.g.scale.setScalar(Math.min(1, o.b * 4));
          H[i].mesh.material.userData.proc.uFlat.value.setRGB(0.5 * smooth(o.b), 0.05 * smooth(o.b), 0.05 * smooth(o.b));
        });
        shown = { po2, n };
      },
      readout: {
        xLabel: N_('process.hemoglobin.oxygen_around_mmhg'),
        series: [{ label: N_('process.hemoglobin.hemes_carrying_o2_0_100'), color: '#ff6b9d', fn: x => hill(x * 110), min: -0.03, max: 1.05 }],
        cursor: p => PO2(p) / 110,
        status: () => t(shown.n >= 2 ? 'process.hemoglobin.where_p_mmhg_oxygen_n' : 'process.hemoglobin.where_p_mmhg_oxygen_n_2', { where: t(where(shown.po2)), p: Math.round(shown.po2), n: shown.n }),
        windows: { 1: [0.25, 0.75], 2: [0.2, 0.5] },
      },
    };
  },
};
