// Gas exchange: red cells file through the capillaries around the alveoli. Oxygen crosses the thin wall into
// them, so they turn from dark to bright red within the first third of the capillary (about 0.25 s of 0.75 s),
// while carbon dioxide leaves into the air.
import { centroid, pca, smooth } from './kit.js';
import { N_, t } from '../i18n/index.js';

const PO2 = x => 40 + 60 * (1 - Math.exp(-x / 0.09));   // mmHg in the blood along the capillary (West)

export default {
  title: N_('process.alveolus.gas_exchange'), rate: 0.25, period: 0.75,
  setup(k) {
    const { V, THREE } = k;
    const capMesh = k.one(/capillaries/), rbcMesh = k.one(/red blood cells/);
    if (!capMesh || !rbcMesh) return { update() {} };
    const Mcap = k.rel(capMesh), Mrbc = k.rel(rbcMesh);
    // one centreline per capillary piece
    const caps = k.components(capMesh, 40).map(({ geometry, center }) => {
      const pos = geometry.attributes.position, pts = [];
      for (let i = 0; i < pos.count; i += 3) pts.push(V().fromBufferAttribute(pos, i).add(center).applyMatrix4(Mcap));
      return { path: k.centreline(pts, 7), c: centroid(pts) };
    }).filter(c => c.path.len > 0);
    // the red cells: one shape, instanced, each riding the capillary it sits in
    const cells = k.components(rbcMesh, 20);
    const tmpl = cells[0].geometry.clone();
    const ax = pca(Array.from({ length: tmpl.attributes.position.count }, (_, i) => V().fromBufferAttribute(tmpl.attributes.position, i))).axes;
    tmpl.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(ax[2].dir, V(0, 0, 1)));   // disc faces +z
    const s = new THREE.Vector3().setFromMatrixScale(Mrbc); tmpl.scale(s.x, s.y, s.z);
    const R = k.rng(11), rides = [];
    for (const { center } of cells) {
      const p = center.clone().applyMatrix4(Mrbc);
      let best = null, bd = Infinity;
      for (const c of caps) { const d = c.c.distanceToSquared(p); if (d < bd) { bd = d; best = c; } }
      if (best) rides.push({ path: best.path, u: best.path.project(p), v: 0.85 + R() * 0.3 });
    }
    k.opacity(capMesh, 0.26); k.color(capMesh, '#f0b3ba');   // glassy capillaries: the cells show inside
    rbcMesh.visible = false;
    k.onDispose(() => { rbcMesh.visible = true; });
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.5, color: 0xffffff });
    const im = new THREE.InstancedMesh(tmpl, mat, rides.length);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.frustumCulled = false; im.raycast = () => {};
    k.add(im);
    k.onDispose(() => { im.dispose(); mat.dispose(); tmpl.dispose(); });
    const dark = new THREE.Color('#5a1f4a'), bright = new THREE.Color('#ff3b45'), col = new THREE.Color();
    // gas: O2 from the air into the capillaries, CO2 the other way
    const wall = k.find(/alveolar wall/).flatMap(m => k.pts(m, 600));
    const N = 90, gas = [], rr = k.rng(5);
    for (let i = 0; i < N; i++) {
      const a = wall[Math.floor(rr() * wall.length)], cap = caps[Math.floor(rr() * caps.length)];
      const b = cap.path.at(rr());
      gas.push({ a, b: a.clone().lerp(b, 0.85), t: rr(), o2: i % 3 !== 0 });
    }
    const sz = k.size([capMesh]) * 0.0038;
    const o2 = k.swarm(N, new THREE.SphereGeometry(sz, 8, 6), 0x46d0ff, { emissive: 1.2 });
    const co2 = k.swarm(N, new THREE.SphereGeometry(sz * 1.1, 8, 6), 0xb7a9ff, { emissive: 0.8 });
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = V(), Tn = V(), Z = V(0, 0, 1), one = V(1, 1, 1);

    return {
      update(p, T, dt) {
        rides.forEach((r, i) => {
          r.u = (r.u + dt / 0.75 * r.v) % 1;
          r.path.at(r.u, P); r.path.tangent(r.u, Tn);
          M.compose(P, Q.setFromUnitVectors(Z, Tn), one);
          im.setMatrixAt(i, M);
          im.setColorAt(i, col.copy(dark).lerp(bright, smooth(r.u / 0.33)));
        });
        im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true;
        gas.forEach((g, i) => {
          g.t = (g.t + dt / 0.75 * 0.6) % 1;
          const f = g.o2 ? g.t : 1 - g.t, sw = g.o2 ? o2 : co2;
          P.copy(g.a).lerp(g.b, f);
          sw.set(i, P, Math.sin(Math.PI * g.t));
          (g.o2 ? co2 : o2).hide(i);
        });
        o2.commit(); co2.commit();
      },
      readout: {
        key: [{ label: N_('process.key.oxygen'), color: '#46d0ff' }, { label: N_('process.key.co2'), color: '#b7a9ff' }],
        note: N_('process.alveolus.about_0_75_s_in'),
        xLabel: N_('common.along_capillary'),
        series: [{ label: N_('process.alveolus.oxygen_in_blood_mmhg'), color: '#ff6b9d', fn: PO2, min: 30, max: 110 }],
        guides: [{ y: 100, label: N_('process.alveolus.air_in_alveolus_100') }],
        cursor: p => p,
        status: () => N_('process.alveolus.red_cells_arrive_dark_40'),
        windows: { 3: [0, 1] },
      },
    };
  },
};
