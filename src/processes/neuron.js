// An action potential. Small inputs spread along the dendrites to the cell body and add up; when the axon
// hillock reaches about −55 mV it fires a spike, which jumps from node to node of the myelinated axon
// (saltatory conduction) to the terminals, where vesicles are released. A spike lasts about 1–2 ms.
import { keys, centroid, smooth, gauss } from './kit.js';
import { N_, t } from '../i18n/index.js';

const VM = keys([[0, -70], [0.1, -70], [0.17, -63], [0.22, -66], [0.3, -59], [0.36, -61], [0.4, -55], [0.425, 38], [0.46, -78], [0.62, -72], [0.8, -70], [1, -70]]);
const AP0 = 0.41, AP1 = 0.76;          // the spike leaves the hillock and reaches the terminals
const STATE = p => p < 0.4 ? N_('Signals from other cells arrive on the dendrites and spread to the cell body, adding up.')
  : p < 0.43 ? N_('The axon hillock reaches −55 mV: an action potential fires.')
  : p < AP1 ? N_('The spike jumps from one node of Ranvier to the next; myelin in between insulates the axon.')
  : p < 0.9 ? N_('The spike reaches the terminals, which release neurotransmitter onto the next cell.')
  : N_('Resting again at about −70 mV, ready for the next spike.');

export default {
  title: N_('Nerve impulse'), rate: 1 / 300, period: 0.02,
  setup(k) {
    const { V, THREE } = k;
    const one = rx => k.one(rx);
    const axon = one(/^axon(?! hillock)/), hill = one(/axon hillock/), term = one(/synaptic terminals/), ves = one(/synaptic vesicles/);
    const soma = k.find(/soma/), dend = k.find(/dendrit/), nodes = one(/nodes of ranvier/), myelin = one(/myelin/);
    const hc = k.center(hill);
    const line = k.centreline(k.pts(axon, 3000), 12, hc);
    const path = new k.Path([hc, ...line.pts, k.center(term)]);
    // node positions along the axon
    const stops = [0, ...k.components(nodes, 8).map(c => path.project(c.center.clone().applyMatrix4(k.rel(nodes)))).sort((a, b) => a - b), path.project(k.center(term))];
    const W = [];
    for (const m of [axon, hill, nodes, myelin, term, ves].filter(Boolean)) { k.bindPath(m, path); const u = k.glow(m, { wave: true }); u.uGlowCol.value.set('#ff6b9d'); W.push({ m, u }); }
    W.find(w => w.m === myelin)?.u && (W.find(w => w.m === myelin).u.uGlowCol.value.set('#ff9fc0'));
    // dendrites: inputs run inward, toward the cell body
    const sc = k.center(soma);
    const D = dend.map(m => {
      const g = m.geometry, pos = g.attributes.position, M = k.rel(m), s = new Float32Array(pos.count), p = V();
      let mx = 0; for (let i = 0; i < pos.count; i++) { s[i] = p.fromBufferAttribute(pos, i).applyMatrix4(M).distanceTo(sc); mx = Math.max(mx, s[i]); }
      for (let i = 0; i < pos.count; i++) s[i] /= mx;
      g.setAttribute('aS', new THREE.BufferAttribute(s, 1));
      const u = k.glow(m, { wave: true }); u.uGlowCol.value.set('#9d8fff'); u.uWidth.value = 0.12;
      return u;
    });
    const S = soma.map(m => k.glow(m));
    if (myelin) k.opacity(myelin, 0.55);
    // a bright marker rides with the spike, so it shows even where myelin covers the axon
    const ap = k.pts(axon, 800), rAx = Math.max(0.004, ap.reduce((a, q) => a + line.at(line.project(q)).distanceTo(q), 0) / ap.length);
    const spark = k.swarm(1, new THREE.SphereGeometry(rAx * 3.6, 16, 12), 0xff6b9d, { emissive: 1.8 }), P = V();
    const front = p => {        // where the spike is, as a fraction along the axon
      if (p < AP0 || p > AP1 + 0.05) return -9;
      const f = Math.min(1, (p - AP0) / (AP1 - AP0)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(f)), t = f - i;
      return stops[i] + (stops[i + 1] - stops[i]) * smooth((t - 0.6) / 0.4);
    };
    return {
      update(p) {
        const f = front(p);
        for (const { m, u } of W) {
          u.uFront.value = f; u.uWidth.value = m === myelin ? 0.05 : 0.035;
          u.uGlow.value = f < -1 ? 0 : m === myelin ? 1.1 : 2.6;
          if (m === term || m === ves) { u.uGlow.value = 0; u.uFlat.value.setRGB(1, 0.42, 0.62).multiplyScalar(gauss(p, 0.8, 0.05) * 1.2); }
          if (m === hill) u.uFlat.value.setRGB(1, 0.42, 0.62).multiplyScalar(gauss(p, 0.415, 0.015) * 1.5);
        }
        // two waves of input, sweeping in from the tips
        D.forEach(u => { u.uFront.value = 1 - smooth((p - 0.08) / 0.18) * 1.1; u.uFront2.value = 1 - smooth((p - 0.22) / 0.16) * 1.1; u.uGlow.value = p < 0.42 ? 1.4 : 0; });
        if (f > -1 && f <= 1) spark.set(0, path.at(Math.max(0, Math.min(1, f)), P)); else spark.hide(0);
        spark.commit();
        const dep = Math.max(0, (VM(p) + 70) / 15);
        S.forEach(u => u.uFlat.value.setRGB(0.25, 0.2, 0.5).multiplyScalar(p < 0.43 ? Math.min(1, dep) * 0.8 : 0));
      },
      readout: {
        note: N_('a spike lasts about 1 ms'),
        series: [{ label: N_('Voltage at the axon hillock'), color: '#ff6b9d', fn: VM, min: -85, max: 45 }],
        guides: [{ y: -55, label: N_('threshold −55 mV') }],
        status: STATE,
        windows: { 0: [0.05, 0.4], 1: [0.1, 0.4], 2: [0.38, 0.46], 3: [AP0, AP1], 4: [AP1, 0.9] },
      },
    };
  },
};
