// Swallowing and churning. A swallow sends a ring of contraction down the oesophagus behind the food (about
// 8 s). In the stomach, waves of contraction start in the upper body about 3 times a minute and sweep toward
// the pylorus, which lets a few millilitres of chyme into the duodenum as each wave arrives.
import { centroid, smooth, gauss } from './kit.js';
import { N_, t } from '../i18n/index.js';

const SQUEEZE = p => gauss(p, 0.87, 0.045) + gauss(p, 0.37, 0.045);   // contraction near the pylorus

export default {
  title: N_('Swallowing and churning'), rate: 4, period: 20,
  setup(k) {
    const { V, THREE } = k;
    const oes = k.byLabel('Esophagus'), sto = k.byLabel('Stomach');
    if (!oes || !sto) return { update() {} };
    const op = k.pts(oes, 3000), top = op.reduce((a, p) => (p.y > a.y ? p : a));
    const oPath = k.centreline(op, 10, top);
    const sPath = k.centreline(k.pts(sto, 5000), 14, oPath.pts.at(-1));
    k.bindPath(oes, oPath, { squeeze: true }); k.bindPath(sto, sPath, { squeeze: true });
    const uo = k.glow(oes, { wave: true, squeeze: true }), us = k.glow(sto, { wave: true, squeeze: true });
    for (const u of [uo, us]) u.uGlowCol.value.set('#ff6b9d');
    k.opacity(oes, 0.55);   // see the swallowed food inside
    us.uWidth.value = 0.06; uo.uWidth.value = 0.06;
    const rO = op.reduce((a, p) => a + oPath.at(oPath.project(p)).distanceTo(p), 0) / op.length;
    const food = k.swarm(1, new THREE.SphereGeometry(rO * 0.9, 20, 14), 0xd9a35b, { emissive: 0.25 });
    // chyme leaving through the pylorus
    const pyl = sPath.at(1), out = sPath.tangent(0.97).clone(), N = 16, R = k.rng(4);
    const chyme = Array.from({ length: N }, () => ({ d: R() * 0.05, j: V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(rO) }));
    const cs = k.swarm(N, new THREE.SphereGeometry(rO * 0.3, 8, 6), 0xe0b26e, { emissive: 0.3 });
    const P = V();
    return {
      update(p) {
        // oesophagus: the food rides just ahead of the squeeze
        const b = smooth(p / 0.4);
        uo.uFront.value = p < 0.42 ? b - 0.07 : -9; uo.uSq.value = 0.55; uo.uGlow.value = 0.35;
        if (p < 0.43) food.set(0, oPath.at(Math.min(1, b), P), p > 0.38 ? Math.max(0, (0.43 - p) / 0.05) : 1); else food.hide(0);
        food.commit();
        // stomach: two waves on their way to the pylorus
        us.uFront.value = 0.3 + 0.75 * p; us.uFront2.value = 0.3 + 0.75 * ((p + 0.5) % 1);
        us.uSq.value = 0.45; us.uGlow.value = 0.45;
        chyme.forEach((c, i) => {
          const t = ((p - 0.86 - c.d + 1) % 1) / 0.08, t2 = ((p - 0.36 - c.d + 1) % 1) / 0.08, u = Math.min(t, t2);
          if (u > 1) return cs.hide(i);
          cs.set(i, P.copy(pyl).addScaledVector(out, u * rO * 4).add(c.j), 1 - u * 0.5);
        });
        cs.commit();
      },
      readout: {
        note: N_('about 3 waves a minute'),
        series: [{ label: N_('Squeeze at the pylorus'), color: '#ff6b9d', fn: SQUEEZE, min: -0.05, max: 1.1 }],
        status: p => (p < 0.42 ? N_('A swallow: a ring of muscle squeezes behind the food and pushes it down the oesophagus.')
          : N_('Waves sweep toward the pylorus and grow stronger; as each one arrives, a little chyme squirts into the duodenum.')),
        windows: { 0: [0, 0.42], 3: [0, 1], 4: [0.8, 0.95] },
      },
    };
  },
};
