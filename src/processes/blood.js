// Blood flow in a small vessel and in a capillary.
// Small vessel: plasma flows fastest in the middle and slowest at the wall (a parabolic, Poiseuille profile),
// so red cells in the middle overtake those near the edge and tumble in the shear; white cells roll slowly
// along the wall. Capillary: red cells, wider than the tube, squeeze through one at a time.
import { pca, centroid } from './kit.js';
import { N_, t } from '../i18n/index.js';

const quant = (a, q) => [...a].sort((x, y) => x - y)[Math.floor(q * (a.length - 1))];

export default {
  title: N_('Blood flow'), rate: 1 / 200, period: 1,
  forItem: it => ({ title: it.id === 'capillary' ? N_('Single file through a capillary') : N_('Blood flow') }),
  setup(k, it) {
    const { V, THREE } = k, cap = it.id === 'capillary';
    const wallM = k.one(cap ? /endothelial cells/ : /vessel wall/);
    const wp = k.pts(wallM, 5000), pc = pca(wp), ax = pc.axes[0].dir, c = pc.center;
    const radial = p => { const d = p.clone().sub(c); return d.addScaledVector(ax, -d.dot(ax)); };
    const R = quant(wp.map(p => radial(p).length()), 0.15);
    const L = Math.max(...wp.map(p => Math.abs(p.clone().sub(c).dot(ax))));
    // real scale: the view's size in metres sets how slowed down it is (about 1 mm/s in a capillary, 3 mm/s here)
    const realLen = (it.scale_m || 1e-4) * (2 * L) / k.size(k.all), vReal = cap ? 1e-3 : 3e-3;
    const crossShown = cap ? 5 : 4;
    const rate = realLen / vReal / crossShown;
    const vmax = 2 * L / crossShown / rate;           // model units per real second
    const move = (meshes, kind) => meshes.flatMap(m => k.split(m)).map(piece => {
      const p0 = piece.position.clone(), r = radial(p0), a = p0.clone().sub(c).dot(ax);
      const rr = Math.min(0.97, r.length() / R);
      return { piece, a, r, q0: piece.quaternion.clone(), v: kind === 'white' ? 0.04 : kind === 'cap' ? 1 : 1 - rr * rr, w: r.clone().normalize().cross(ax).normalize(), rr, kind, s0: piece.scale.clone() };
    });
    const cells = cap ? move(k.find(/red blood cells/), 'cap')
      : [...move(k.find(/red blood cells/), 'red'), ...move(k.find(/platelets/), 'red')];
    // white cells (and a lymphocyte's microvilli) move as one rigid body each
    const whites = cap ? [] : ['neutrophil', 'lymphocyte'].map(n => {
      const ms = k.find(new RegExp(n)); if (!ms.length) return null;
      const cc = k.center(ms), r = radial(cc);
      return { rigs: ms.map(m => k.rig(m)), c: cc, a0: cc.clone().sub(c).dot(ax), roll: r.clone().normalize().cross(ax).normalize(), rad: k.size(ms) * 0.35 };
    }).filter(Boolean);
    const Q = new THREE.Quaternion(), M = new THREE.Matrix4(), T = new THREE.Matrix4();
    return {
      rate,
      update(p, time, dt) {
        for (const b of cells) {
          b.a += b.v * vmax * dt;
          if (b.a > L) b.a -= 2 * L;
          b.piece.position.copy(c).addScaledVector(ax, b.a).add(b.r);
          if (b.kind === 'red') b.piece.quaternion.copy(Q.setFromAxisAngle(b.w, 2 * b.rr * vmax / R * time * 0.5)).multiply(b.q0);   // tumbling in the shear
        }
        for (const w of whites) {
          const d = ((w.a0 + 0.04 * vmax * time + L) % (2 * L)) - L - w.a0, ang = d / w.rad;   // rolls along the wall, wrapping at the ends
          k.rotAbout(w.c, w.roll, ang, M);
          T.makeTranslation(ax.x * d, ax.y * d, ax.z * d).multiply(M);
          for (const r of w.rigs) r.set(T);
        }
      },
      readout: cap ? {
        note: N_('about 1 mm a second'),
        status: () => N_('A capillary is 5–10 µm across, a little narrower than a red cell, so the cells bend and pass one at a time.'),
      } : {
        note: N_('about 3 mm a second in the middle'),
        xLabel: N_('wall → middle → wall'),
        series: [{ label: N_('Flow speed across the vessel'), color: '#ff6b9d', fn: x => 1 - (2 * x - 1) ** 2, min: -0.05, max: 1.1, dot: false }],
        cursor: () => 0.5,
        status: () => N_('Fastest in the middle, slowest at the wall: red cells tumble in between, white cells roll along the wall, and platelets ride near the edge.'),
      },
    };
  },
};
