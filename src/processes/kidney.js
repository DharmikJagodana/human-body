// The kidney, from filter to bladder.
// Glomerulus: blood enters by the afferent arteriole, winds through the capillary tuft and leaves by the
//   (narrower) efferent arteriole. The pressure in the tuft pushes water and small solutes, but not cells or
//   most proteins, through the filter into Bowman's space and on into the proximal tubule. Along the capillary
//   the proteins left behind pull back harder (oncotic pressure rises), so filtration slows (Starling forces;
//   typical values: capillary 55, Bowman's space 15, oncotic 25 → 35 mmHg). About 125 mL a minute in all.
// Kidneys and bladder: urine leaves each kidney in squirts, pushed down the ureter by waves of muscle about
//   3 times a minute (2–3 cm/s); the bladder fills slowly and empties in one go.
import { smooth, keys } from './kit.js';
import { N_, t } from '../i18n/index.js';

// ---------------------------------------------------------------- glomerulus
const ONC = x => 25 + 10 * x, NFP = x => 55 - 15 - ONC(x);
const glomerulus = {
  title: N_('process.kidney.filtering_blood'), rate: 0.5, period: 2,
  setup(k) {
    const { V, THREE } = k;
    const aff = k.one(/afferent/), eff = k.one(/efferent/), tuftM = k.find(/glomerular capillaries/), cap = k.find(/bowman/), tub = k.one(/proximal tubule/);
    if (!aff || !eff || !tuftM.length) return { update() {} };
    const tuft = k.pts(tuftM, 3000), c = k.center(tuftM), size = k.size(k.all), R = k.rng(17);
    const far = ms => { const p = k.pts(ms, 1500); return p.reduce((a, q) => (q.distanceTo(c) > a.distanceTo(c) ? q : a)); };
    const aPath = k.centreline(k.pts(aff, 1500), 8, far(aff)), ePath = k.centreline(k.pts(eff, 1500), 8, c);
    // each red cell takes its own way through the tuft: afferent → 6 tuft loops → efferent
    const NR = 40, routes = Array.from({ length: NR }, () => {
      let cur = aPath.pts.at(-1); const way = [...aPath.pts];
      const picks = Array.from({ length: 10 }, () => tuft[Math.floor(R() * tuft.length)]);
      const end = ePath.pts[0];
      picks.sort((a, b) => a.distanceTo(cur) - b.distanceTo(cur));
      for (const p of picks.sort((a, b) => b.distanceTo(end) - a.distanceTo(end))) { way.push(p); cur = p; }
      return { path: new k.Path([...way, ...ePath.pts]), off: R() };
    });
    const tPath = tub ? k.centreline(k.pts(tub, 2000), 10, c) : null;
    const capR = cap.length ? k.pts(cap, 2000).map(p => p.distanceTo(c)).sort((a, b) => a - b)[600] : size * 0.3;
    const NF = 110, filt = Array.from({ length: NF }, () => {
      const s = tuft[Math.floor(R() * tuft.length)], out = s.clone().sub(c).normalize();
      return { s, e: c.clone().addScaledVector(out, capR * 0.97), off: R() };
    });
    const rbc = k.swarm(NR, new THREE.CylinderGeometry(size * 0.012, size * 0.012, size * 0.004, 14), 0xd8283a, { emissive: 0.35 });
    const fs = k.swarm(NF, new THREE.SphereGeometry(size * 0.0035, 6, 5), 0xfff0a0, { emissive: 0.9 });
    for (const m of cap) k.opacity(m, 0.25);
    for (const m of k.find(/podocyte/)) k.opacity(m, 0.45);
    for (const m of tuftM) k.opacity(m, 0.6);
    const P = V(), Q = new THREE.Quaternion(), up = V(0, 1, 0), tan = V();
    return {
      update(p, T) {
        routes.forEach((r, i) => {
          const t = (T / 2 + r.off) % 1;
          r.path.at(t, P); r.path.tangent(t, tan);
          rbc.set(i, P, 1, Q.setFromUnitVectors(up, tan));
        });
        rbc.commit();
        filt.forEach((f, i) => {
          const t = (T / 3 + f.off) % 1;
          if (t < 0.35) P.copy(f.s).lerp(f.e, smooth(t / 0.35));
          else if (!tPath) P.copy(f.e);
          else if (t < 0.65) P.copy(f.e).lerp(tPath.at(0), smooth((t - 0.35) / 0.3));   // round Bowman's space to the tubule
          else tPath.at((t - 0.65) / 0.35, P);                                         // and on down the tubule
          fs.set(i, P, t > 0.93 ? (1 - t) / 0.07 : 1);
        });
        fs.commit();
      },
      readout: {
        key: [{ label: N_('process.key.red_cells'), color: '#d8283a' }, { label: N_('process.key.filtrate'), color: '#fff0a0' }],
        note: N_('process.kidney.about_125_ml_minute_both'),
        xLabel: N_('common.along_capillary'),
        series: [
          { label: N_('process.kidney.pushing_out_net_mmhg'), color: '#ffe066', fn: NFP, min: 0, max: 20 },
        ],
        cursor: () => 0.5,
        status: () => N_('process.kidney.pressure_pushes_water_salts_glucose'),
      },
    };
  },
};

// ---------------------------------------------------------------- kidneys, ureters, bladder
const FILL = keys([[0, 0], [0.88, 1], [0.95, 0], [1, 0]], false);
const kidneys = {
  title: N_('process.kidney.urine_down_ureters'), rate: 4, period: 20,
  setup(k) {
    const { V, THREE } = k;
    const urs = ['Left ureter', 'Right ureter'].map(k.byLabel).filter(Boolean), bl = k.byLabel('Urinary bladder');   // i18n-ignore: part names, matched not shown
    if (!urs.length) return { update() {} };
    const tubes = urs.map((m, i) => {
      const pts = k.pts(m, 2500), top = pts.reduce((a, q) => (q.y > a.y ? q : a));
      const path = k.centreline(pts, 14, top);
      k.bindPath(m, path, { squeeze: true });
      const u = k.glow(m, { wave: true, squeeze: true });
      u.uGlowCol.value.set('#ff6b9d'); u.uWidth.value = 0.05; u.uSq.value = 0.5; u.uGlow.value = 0.8;
      k.opacity(m, 0.6);
      const r = pts.reduce((a, q) => a + path.at(path.project(q)).distanceTo(q), 0) / pts.length;
      return { path, u, r, ph: i * 0.37 };
    });
    const rr = Math.max(...tubes.map(t => t.r));
    for (const t of tubes) k.trail(t.path, 0xe0a800, { radius: rr * 0.6, speed: 0.09, dash: rr * 14, opacity: 0.9 });
    const aorta = k.one(/abdominal aorta/i), cava = k.one(/inferior vena cava/i);
    for (const [rx, trunk, col, out] of [[/(?<!supra)renal artery/i, aorta, 0xff1f3d, false], [/(?<!supra)renal vein/i, cava, 0x2f4dff, true]]) {
      if (!trunk) continue;
      const c0 = k.center(trunk);
      for (const m of k.find(rx).filter(m => !/ureteric|branch|segment/i.test(m.userData.label || ''))) {
        const pts = k.pts(m, 1200), near = pts.reduce((a, q) => (q.distanceToSquared(c0) < a.distanceToSquared(c0) ? q : a));
        const path = k.centreline(pts, 6, near);
        k.trail(out ? path.reversed() : path, col, { radius: rr * 0.5, speed: 0.25, dash: rr * 10, opacity: 0.85 });
      }
    }
    const sw = k.swarm(tubes.length * 3, new THREE.SphereGeometry(Math.max(...tubes.map(t => t.r)) * 1.8, 12, 10), 0xffd84d, { emissive: 0.9 });
    let blRig = null, base = null;
    if (bl) { const bp = k.pts(bl, 2000); base = bp.reduce((a, q) => (q.y < a.y ? q : a)); blRig = k.rig(bl); k.opacity(bl, 0.75); }
    const M = new THREE.Matrix4(), P = V(), LONG = 12;   // the bladder fills over 12 of these cycles (really: hours)
    return {
      update(p, T) {
        tubes.forEach((t, ti) => {
          const w = (p + t.ph) % 1, front = w / 0.55;   // the wave takes about 11 s to run down
          t.u.uFront.value = front <= 1 ? front : -9;
          for (let j = 0; j < 3; j++) {
            // the bolus of urine is pushed along just ahead of the contracting ring
            const i = ti * 3 + j, u = front + 0.04 + j * 0.025;
            if (front > 1 || u > 1.06) sw.hide(i); else sw.set(i, t.path.at(Math.min(1, u), P), u > 1 ? (1.06 - u) / 0.06 : 1);
          }
        });
        sw.commit();
        if (blRig) { const f = FILL(((T / 20) % LONG) / LONG); blRig.set(k.scaleAbout(base, 1 + 0.22 * f, 1 + 0.3 * f, 1 + 0.22 * f, M)); }
      },
      readout: {
        key: [{ label: N_('process.key.urine'), color: '#ffd84d' }],
        note: N_('process.kidney.wave_about_every_20_s'),
        series: tubes.map((t, i) => ({ label: i ? N_('process.kidney.other_ureter') : N_('process.kidney.ureter_wave'), color: i ? '#9d8fff' : '#ff6b9d', fn: p => { const w = (p + t.ph) % 1; return w < 0.55 ? Math.sin(Math.PI * w / 0.55) : 0; }, min: -0.1, max: 1.1 })),
        status: () => N_('process.kidney.rings_muscle_squeeze_each_ureter'),
      },
    };
  },
};

export default { glomerulus, kidneys };
