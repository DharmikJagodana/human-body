// ATP synthase, the rotary motor. Protons flowing back across the membrane through subunit a turn the c-ring,
// and the central stalk (γ, ε) turns with it inside the α₃β₃ head. The rotor moves in 120° steps; at each step
// one β subunit releases a new ATP. The 80°/40° substeps drawn here were measured with the head running in
// reverse (splitting ATP, Yasuda et al.); in synthesis the c₈ ring advances 45° per proton and an elastic
// central stalk smooths those into the head's 120° steps, so treat the substeps as illustrative. Mammalian c-rings
// have 8 subunits: about 8 protons per turn, 3 ATP per turn. Real speed is about 130 turns a second.
import { centroid, smooth } from './kit.js';
import { N_, t } from '../i18n/index.js';

const third = f => (f < 0.3 ? 0 : f < 0.45 ? 80 * smooth((f - 0.3) / 0.15) : f < 0.75 ? 80 : f < 0.85 ? 80 + 40 * smooth((f - 0.75) / 0.1) : 120);
const ANGLE = x => { const t = (((x % 1) + 1) % 1) * 3, i = Math.floor(t); return i * 120 + third(t - i); };   // degrees over one turn

const PERIOD = 1 / 130;

export default {
  title: N_('process.atp_synthase.rotary_motor'), rate: 1 / 520, period: PERIOD,
  setup(k) {
    const { V, THREE } = k;
    const rotor = k.find(/c ring|gamma|epsilon/);
    const ring = k.one(/c ring/), head = k.find(/alpha|beta/), betas = k.find(/beta/), subA = k.one(/subunit a/), mem = k.one(/membrane/);
    const cRing = k.center(ring), cHead = k.center(head), axis = cHead.clone().sub(cRing).normalize();
    const size = k.size(k.all);
    if (mem) k.opacity(mem, 0.35);
    const rigs = rotor.map(m => k.rig(m));
    // the betas, in order around the axis
    const ref = V(1, 0, 0).addScaledVector(axis, -axis.x).normalize(), ref2 = axis.clone().cross(ref);
    const az = p => { const d = p.clone().sub(cRing); return Math.atan2(d.dot(ref2), d.dot(ref)); };
    const B = betas.map(m => ({ m, c: k.center(m), a: az(k.center(m)) })).sort((x, y) => x.a - y.a);
    B.forEach(b => k.glow(b.m));
    // where protons enter and leave: the two half-channels of subunit a
    const ringPts = k.pts(ring, 2000), rRing = Math.max(...ringPts.map(p => { const d = p.clone().sub(cRing); return d.addScaledVector(axis, -d.dot(axis)).length(); })) * 0.92;
    const cA = subA ? k.center(subA) : cRing.clone().add(ref.clone().multiplyScalar(rRing * 1.6));
    const aAz = az(cA);
    const ringPoint = (ang, out = V()) => out.copy(cRing).addScaledVector(ref, Math.cos(ang) * rRing).addScaledVector(ref2, Math.sin(ang) * rRing);
    const ims = cA.clone().addScaledVector(axis, -size * 0.28), matrix = cA.clone().addScaledVector(axis, size * 0.08).addScaledVector(cA.clone().sub(cRing).normalize(), size * 0.1);
    const NP = 14, protons = Array.from({ length: NP }, () => ({ s: -1 })), hs = k.swarm(NP, new THREE.SphereGeometry(size * 0.012, 10, 8), 0xffc94d, { emissive: 1.1 });
    const NA = 4, atps = Array.from({ length: NA }, () => ({ t: -1 })), as = k.swarm(NA, new THREE.IcosahedronGeometry(size * 0.028, 1), 0xff9f43, { emissive: 0.9 });
    let lastAng = 0, total = 0, made = 0, nextP = 0, lastStep = 0;
    const R = new THREE.Matrix4(), P = V();
    return {
      update(p, T, dt) {
        const turns = T / PERIOD;
        const ang = ANGLE(turns) + Math.floor(turns) * 360, rad = THREE.MathUtils.degToRad(ang);
        k.rotAbout(cRing, axis, rad, R);
        for (const r of rigs) r.set(R);
        const d = ang - lastAng; lastAng = ang; if (d > 0) total += d;
        // a proton boards the ring every 45° of turning
        while (total >= nextP) {
          nextP += 45;
          const q = protons.find(x => x.s < 0) || protons[0];
          Object.assign(q, { s: 0, t: 0, board: rad });
        }
        protons.forEach((q, i) => {
          if (q.s < 0) return hs.hide(i);
          q.t += dt / PERIOD;   // measured in turns of the rotor
          if (q.s === 0) { P.copy(ims).lerp(ringPoint(aAz), smooth(q.t / 0.12)); if (q.t > 0.12) { q.s = 1; q.board = rad; } }
          else if (q.s === 1) { const along = rad - q.board; ringPoint(aAz + along, P); if (along > THREE.MathUtils.degToRad(315)) { q.s = 2; q.t = 0; } }
          else { P.copy(ringPoint(aAz + THREE.MathUtils.degToRad(315))).lerp(matrix, smooth(q.t / 0.15)); if (q.t > 0.17) q.s = -1; }
          hs.set(i, P);
        });
        hs.commit();
        // one ATP leaves at each 120° step
        const step = Math.floor((ANGLE(turns) + Math.floor(turns) * 360 + 1) / 120);
        if (step !== lastStep) {
          lastStep = step; made++;
          const b = B[((step % B.length) + B.length) % B.length];
          const a = atps.find(x => x.t < 0) || atps[0];
          Object.assign(a, { t: 0, b, from: b.c.clone(), to: b.c.clone().sub(cRing).normalize().multiplyScalar(size * 0.35).add(b.c).addScaledVector(axis, size * 0.15) });
        }
        B.forEach(b => b.m.material.userData.proc.uFlat.value.setRGB(0, 0, 0));
        atps.forEach((a, i) => {
          if (a.t < 0) return as.hide(i);
          a.t += dt / PERIOD * 1.2;
          if (a.t < 0.25) a.b.m.material.userData.proc.uFlat.value.setRGB(0.45 * (1 - a.t / 0.25), 0.25 * (1 - a.t / 0.25), 0.05);
          as.set(i, P.copy(a.from).lerp(a.to, smooth(a.t)), a.t < 0.9 ? 1 : (1 - a.t) * 10);
          if (a.t >= 1) a.t = -1;
        });
        as.commit();
      },
      readout: {
        key: [{ label: N_('process.key.protons'), color: '#ffc94d' }, { label: N_('process.key.atp'), color: '#ff9f43' }],
        note: N_('process.atp_synthase.about_130_turns_second'),
        xLabel: N_('process.atp_synthase.one_full_turn'),
        series: [{ label: N_('process.atp_synthase.rotor_angle_0_360'), color: '#ffc94d', fn: x => ANGLE(x), min: -10, max: 370 }],
        guides: [{ y: 120 }, { y: 240 }],
        status: () => t('process.atp_synthase.n_atp_made_so_far', { n: made }),
        windows: { 1: [0, 1], 2: [0, 1] },
      },
    };
  },
};
