// Hearing.
//   ear     sound waves are funnelled down the canal; the eardrum vibrates; malleus and incus rock about their shared
//           axis and the stapes pistons in the oval window (pressure gain ~20× from the area ratio and the lever);
//           the fluid wave travels up the cochlea and peaks at a place set by the pitch (high near the base, low
//           near the apex); the round window bulges the other way; the auditory nerve fires from the peak.
//   corti   the basilar membrane rocks about its inner edge and the tectorial membrane about the limbus, so the
//           hair bundles shear; tip links open channels and K⁺ flows in from the endolymph; inner hair cells
//           release glutamate onto the nerve fibres; outer hair cells shorten and lengthen (electromotility).
//   auditoryPath  cochlear nuclei → superior olives (both ears compared) → lateral lemniscus → inferior colliculi
//           → medial geniculate bodies → auditory cortex on the superior temporal gyrus, ~20–30 ms after the sound.
import { keys, smooth, gauss, centroid } from './kit.js';
import { N_ } from '../i18n/index.js';

const env = (p, a, b, r = 0.03) => smooth((p - a) / r) * (1 - smooth((p - b) / r));
const frac = x => x - Math.floor(x);
// two tones: a high one (peaks near the cochlea's base), then a low one (near its apex)
const HI = [0.03, 0.44], LO = [0.5, 0.92], PLACE = { hi: 0.16, lo: 0.82 }, CYC = { hi: 70, lo: 26 };
const tone = p => (p < 0.47 ? 'hi' : 'lo');
const vib = p => { const k = tone(p), [a, b] = k === 'hi' ? HI : LO; return env(p, a + 0.04, b) * Math.sin(2 * Math.PI * p * CYC[k]); };

const ear = {
  title: N_('process.ear.how_sound_reaches'), rate: 1, period: 10, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const canal = k.one(/ear canal/i), drum = k.one(/^eardrum/i), mal = k.one(/^malleus/i), inc = k.one(/^incus/i), sta = k.one(/^stapes/i);
    const coch = k.one(/^cochlea/i), rw = k.one(/round window/i), nerve = k.one(/vestibulocochlear/i);
    if (!canal || !drum || !mal || !inc || !sta || !coch) return { update() {} };
    const size = k.size(k.all), dc = k.center([drum]);
    const cp = k.pts([canal], 2000), far = cp.reduce((a, q) => (q.distanceToSquared(dc) > a.distanceToSquared(dc) ? q : a));
    const cl = k.centreline(cp, 7, far), mouth = cl.pts[0], out = mouth.clone().sub(dc).normalize();
    const path = new k.Path([mouth.clone().addScaledVector(out, size * 0.3), ...cl.pts, dc]);
    const inward = dc.clone().sub(cl.pts.at(-1)).normalize();
    for (const m of k.find(/auricle|eustachian/i)) k.opacity(m, /auricle/i.test(m.name) ? 0.55 : 0.22);
    // sound: rings travelling in, wide outside the ear and canal-sized inside
    const NR = 10, rr = size * 0.035;
    const rings = k.swarm(NR, new THREE.TorusGeometry(rr, rr * 0.09, 6, 40), 0x46d0ff, { emissive: 1.1 });
    const Q = new THREE.Quaternion(), Z = V(0, 0, 1), P = V(), T = V();
    // the eardrum and malleus handle move in and out together; malleus and incus rock about their joint
    const rd = k.rig(drum), rm = k.rig(mal), ri = k.rig(inc), rs = k.rig(sta), rrw = rw && k.rig(rw);
    const mp = k.pts([mal], 1500), top = Math.max(...mp.map(q => q.y)), lo = Math.min(...mp.map(q => q.y));
    const pivot = centroid([...mp.filter(q => q.y > top - 0.25 * (top - lo)), k.center([inc])]);
    const umbo = mp.reduce((a, q) => (q.y < a.y ? q : a));
    const axis = V().crossVectors(inward, V(0, 1, 0)).normalize(), lever = Math.max(1e-3, umbo.distanceTo(pivot));
    const D = new THREE.Matrix4(), amp = size * 0.012;
    const ivec = V(1, 0, 0);   // the stapes and round window move along the in-out axis
    // the cochlea's colour encodes how far along the spiral each vertex is (red = 0.55 + 0.38 t, in sRGB)
    const g = coch.geometry, col = g.attributes.color;
    if (col) {
      const s = new Float32Array(col.count);
      for (let i = 0; i < col.count; i++) s[i] = Math.min(1, Math.max(0, (Math.pow(col.getX(i), 1 / 2.2) - 0.55) / 0.38));
      g.setAttribute('aS', new THREE.BufferAttribute(s, 1)); g.userData.pathTag = 'colour';
    }
    const uc = k.glow(coch, { wave: true }); uc.uGlowCol.value.set('#ff6b9d'); uc.uWidth.value = 0.07;
    let un = null;
    if (nerve) {
      const np = k.pts([nerve], 1500), cc = k.center([coch]);
      const npath = k.centreline(np, 8, np.reduce((a, q) => (q.distanceToSquared(cc) < a.distanceToSquared(cc) ? q : a)));
      k.bindPath(nerve, npath); un = k.glow(nerve, { wave: true }); un.uGlowCol.value.set('#ffc94d'); un.uWidth.value = 0.06;
    }
    const urw = rw && k.glow(rw);
    return {
      update(p) {
        const t = tone(p), [a, b] = t === 'hi' ? HI : LO, e = env(p, a, b), v = vib(p);
        // rings: spacing follows the pitch (closer for the high tone)
        const lam = t === 'hi' ? 0.1 : 0.26, s = p * (t === 'hi' ? 9 : 5);
        for (let i = 0; i < NR; i++) {
          const u = frac(s - i * lam);
          if (!e || i * lam >= 1 || (p - a) * (t === 'hi' ? 9 : 5) < u) { rings.hide(i); continue; }
          path.at(u, P); path.tangent(u, T); Q.setFromUnitVectors(Z, T);
          const wide = 1 + 1.8 * (1 - smooth(u / 0.3));
          rings.set(i, P, wide * (0.4 + 0.6 * e), Q);
        }
        rings.commit();
        const d = amp * v;
        D.makeTranslation(inward.x * d, inward.y * d, inward.z * d); rd.set(D);
        k.rotAbout(pivot, axis, d / lever, D); rm.set(D); ri.set(D);
        const ds = d * 0.75; D.makeTranslation(ivec.x * ds, ivec.y * ds, ivec.z * ds); rs.set(D);
        if (rrw) { D.makeTranslation(-ivec.x * ds, -ivec.y * ds, -ivec.z * ds); rrw.set(D); urw.uFlat.value.setRGB(0.9, 0.3, 0.45).multiplyScalar(0.6 * Math.abs(v)); }
        // the travelling wave grows towards its place, then stays there while the tone lasts
        const ce = env(p, a + 0.08, b + 0.01), grow = smooth((p - a - 0.08) / 0.08);
        uc.uFront.value = ce > 0.01 ? PLACE[t] * grow : -9; uc.uGlow.value = ce * (1.2 + 0.8 * Math.abs(v));
        if (un) { const ne = env(p, a + 0.14, b + 0.02); un.uFront.value = ne > 0.01 ? frac((p - a) * 14) : -9; un.uGlow.value = 1.6 * ne; }
      },
      readout: {
        windows: { 0: [0, 0.08], 1: [0.08, 0.16], 2: [0.08, 0.16], 3: [0.16, 0.7], 4: [0.7, 1] },
        key: [{ label: N_('process.key.sound_waves'), color: '#46d0ff' }, { label: N_('process.key.wave_peak'), color: '#ff6b9d' }, { label: N_('process.key.nerve_signal'), color: '#ffc94d' }],
        note: N_('process.ear.high_then_low_tone'),
        series: [{ label: N_('process.ear.eardrum_movement'), color: '#46d0ff', fn: vib, min: -1.2, max: 1.2 }],
        status: p => (p < 0.08 ? N_('process.ear.sound_funnelled') : p < 0.16 ? N_('process.ear.eardrum_ossicles')
          : p < 0.47 ? N_('process.ear.high_pitch_base') : p < 0.7 ? N_('process.ear.low_pitch_apex') : N_('process.ear.nerve_round_window')),
      },
    };
  },
};

// ------------------------------------------------------------------ organ of Corti
const ON = [0.1, 0.92], NC = 12;
const SND = p => env(p, ON[0], ON[1], 0.05) * Math.sin(2 * Math.PI * p * NC);
const IHC = p => -55 + 14 * Math.max(0, SND(p)) - 4 * Math.max(0, -SND(p));
const SPK = p => env(p, ON[0] + 0.04, ON[1], 0.05) * Math.max(0, SND(p - 0.012)) ** 2;

const corti = {
  title: N_('process.corti.hair_cells_hear'), rate: 1, period: 9, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const bm = k.one(/^basilar membrane/i), tm = k.one(/^tectorial/i), cil = k.one(/^stereocilia/i);
    const ihc = k.one(/^inner hair cells/i), ohc = k.one(/^outer hair cells/i), fib = k.one(/auditory nerve fibres/i), gang = k.one(/spiral ganglion/i);
    if (!bm || !tm || !cil || !ihc || !ohc) return { update() {} };
    const organ = k.find(/basilar membrane|hair cells|pillar|deiters|hensen|reticular/i);
    const bp = k.pts([bm], 800), size = k.size(k.all);
    const piv = bp.reduce((a, q) => (q.x < a.x ? q : a)).clone(); piv.y = Math.max(...bp.map(q => q.y));
    const tp = k.pts([tm], 800), tpiv = tp.reduce((a, q) => (q.x < a.x ? q : a)).clone();
    const cp = k.pts([cil], 3000), base = Math.min(...cp.map(q => q.y));
    const op = k.pts([ohc], 1500), obase = Math.min(...op.map(q => q.y));
    const Z = V(0, 0, 1), Y = V(0, 1, 0);
    const rigs = organ.filter(m => m !== ohc).map(m => k.rig(m)), rt = k.rig(tm), rc = k.rig(cil), ro = k.rig(ohc);
    const R = new THREE.Matrix4(), S = new THREE.Matrix4(), M = new THREE.Matrix4(), X = new THREE.Matrix4();
    const ui = k.glow(ihc), uo = k.glow(ohc), ug = gang && k.glow(gang);
    let uf = null;
    if (fib) {
      const ic = k.center([ihc]), fp = k.pts([fib], 3000);
      const path = k.centreline(fp, 9, fp.reduce((a, q) => (q.distanceToSquared(ic) < a.distanceToSquared(ic) ? q : a)));
      k.bindPath(fib, path); uf = k.glow(fib, { wave: true }); uf.uGlowCol.value.set('#ffc94d'); uf.uWidth.value = 0.05;
    }
    // K⁺ ions: drop from the endolymph into the tops of the bundles while they are bent the excitatory way
    const tops = []; for (let i = 0; i < 400 && tops.length < 18; i++) { const q = cp[(i * 167) % cp.length]; if (q.y > base + (Math.max(...cp.map(c => c.y)) - base) * 0.6) tops.push(q.clone()); }
    const NK = tops.length, ions = k.swarm(NK, new THREE.SphereGeometry(size * 0.008, 8, 6), 0x5ee08a, { emissive: 1.2 });
    const P = V(), A = 0.03;
    return {
      update(p) {
        const v = SND(p), th = A * v;
        k.rotAbout(piv, Z, th, R); for (const r of rigs) r.set(R);
        k.rotAbout(tpiv, Z, th * 0.55, X); rt.set(X);
        // the bundles tilt as the two membranes slide past each other: toward the tall row when the organ rises
        S.set(1, 4 * th, 0, -4 * th * base, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
        rc.set(M.multiplyMatrices(R, S));
        const dep = Math.max(0, v);
        k.scaleAbout(V(0, obase, 0), 1, 1 - 0.07 * dep, 1, S); ro.set(M.multiplyMatrices(R, S));   // electromotility
        ui.uFlat.value.setRGB(1, 0.45, 0.15).multiplyScalar(0.7 * dep);
        uo.uFlat.value.setRGB(1, 0.3, 0.5).multiplyScalar(0.45 * dep);
        for (let i = 0; i < NK; i++) {
          const u = frac(p * NC + i / NK) ;
          if (dep < 0.25 || u > 0.6) { ions.hide(i); continue; }
          P.copy(tops[i]).addScaledVector(Y, size * 0.05 * (1 - u / 0.6)); ions.set(i, P, 1);
        }
        ions.commit();
        const sp = SPK(p);
        if (uf) { uf.uFront.value = sp > 0.05 ? frac(p * NC) * 1.6 - 0.2 : -9; uf.uGlow.value = 1.8 * env(p, ON[0] + 0.04, ON[1], 0.05); }
        if (ug) ug.uFlat.value.setRGB(1, 0.75, 0.2).multiplyScalar(0.6 * sp);
      },
      readout: {
        windows: { 0: [0.12, 0.32], 1: [0.12, 0.32], 2: [0.32, 0.52], 3: [0.52, 0.72], 4: [0.72, 1] },
        key: [{ label: N_('process.key.potassium'), color: '#5ee08a' }, { label: N_('process.key.nerve_signal'), color: '#ffc94d' }],
        note: N_('process.corti.slowed_cycles'),
        series: [
          { label: N_('process.corti.hair_cell_voltage'), color: '#f08a5c', fn: IHC, min: -62, max: -38 },
          { label: N_('process.corti.nerve_firing'), color: '#ffc94d', fn: SPK, min: -0.05, max: 1.1 },
        ],
        status: p => (p < 0.12 ? N_('process.corti.at_rest') : p < 0.32 ? N_('process.corti.basilar_moves_shear')
          : p < 0.52 ? N_('process.corti.tip_links_k_in') : p < 0.72 ? N_('process.corti.ihc_glutamate') : N_('process.corti.ohc_amplify')),
      },
    };
  },
};

// ------------------------------------------------------------------ the auditory pathway in the brain
const auditoryPath = {
  title: N_('process.brain.auditory_pathway'), rate: 1, period: 8, timeText: N_('common.not_time'),
  setup(k) {
    const { V, THREE } = k;
    const F = rx => k.find(rx);
    const stem = [...F(/^pons/i), ...F(/^medulla oblongata/i)];
    const ic = { l: F(/^left inferior colliculus/i), r: F(/^right inferior colliculus/i) }, br = { l: F(/^brachium of left inferior/i), r: F(/^brachium of right inferior/i) };
    const mgb = { l: F(/^left medial geniculate/i), r: F(/^right medial geniculate/i) };
    const stg = { l: F(/part of left superior temporal gyrus/i), r: F(/part of right superior temporal gyrus/i) };
    if (!stem.length || !ic.l.length || !mgb.l.length || !stg.l.length) return { update() {} };
    const keep = new Set([...stem, ...ic.l, ...ic.r, ...br.l, ...br.r, ...mgb.l, ...mgb.r, ...stg.l, ...stg.r]);
    for (const m of k.all) if (!keep.has(m)) { const v = /arter|vein|sinus/i.test(m.userData.label || ''); k.tissue(m, Math.min(m.material.opacity, v ? 0.04 : 0.09), v ? 0.3 : 0.6); }
    for (const m of stem) k.opacity(m, 0.35);
    for (const m of [...stg.l, ...stg.r]) {   // darker, so the cortex's glow shows
      k.opacity(m, 0.7); const c0 = m.material.color.clone(); m.material.color.set('#7f6aa8'); k.onDispose(() => m.material.color.copy(c0));
    }
    const size = k.size(k.all), sp = k.pts(stem, 3000), sc = centroid(sp);
    const pons = k.pts(F(/^pons/i), 2000), med = k.pts(F(/^medulla oblongata/i), 2000);
    const pmj = centroid(pons).lerp(centroid(med), 0.5);   // the pontomedullary junction: the cochlear nerves enter here
    const side = s => (k.center(ic[s]).x > sc.x ? 1 : -1);
    const col = { l: new THREE.Color('#46d0ff'), r: new THREE.Color('#ffc94d') };   // signals that came in from the left / right ear
    const S = {};
    for (const s of ['l', 'r']) {
      const sx = side(s), half = Math.max(...sp.map(q => Math.abs(q.x - sc.x)));
      const entry = V(sc.x + sx * half * 0.9, pmj.y, pmj.z), olive = V(sc.x + sx * half * 0.35, pmj.y + size * 0.01, pmj.z);
      const cortex = centroid(k.pts(stg[s], 3000));
      S[s] = { entry, olive, ic: k.center(ic[s]), mgb: k.center(mgb[s]), cortex, outside: entry.clone().add(V(sx * size * 0.12, -size * 0.02, 0)),
        uic: ic[s].map(m => k.glow(m)), umgb: mgb[s].map(m => k.glow(m)), ustg: stg[s].map(m => k.glow(m)), ubr: br[s].map(m => k.glow(m)) };
    }
    const ust = stem.map(m => k.glow(m));
    // each ear's signals go to both sides, more to the opposite one: 2 of 3 particles cross
    const NP = 12, mk = (ear, i) => {
      const cross = i % 3 !== 0, to = cross ? (ear === 'l' ? 'r' : 'l') : ear, A = S[ear], B = S[to];
      return { ear, path: new k.Path([A.outside, A.entry, B.olive, B.olive.clone().lerp(B.ic, 0.5).add(V(0, 0, size * 0.01 * ((i % 4) - 1.5))), B.ic, B.mgb, B.mgb.clone().lerp(B.cortex, 0.5).add(V(0, size * 0.03, 0)), B.cortex]), o: (i / NP) * 0.08 };
    };
    const parts = [...Array.from({ length: NP }, (_, i) => mk('l', i)), ...Array.from({ length: NP }, (_, i) => mk('r', i))];
    const sw = { l: k.swarm(NP, new THREE.SphereGeometry(size * 0.011, 8, 6), 0x46d0ff, { emissive: 1.4 }), r: k.swarm(NP, new THREE.SphereGeometry(size * 0.011, 8, 6), 0xffc94d, { emissive: 1.4 }) };
    const P = V(), mixc = new THREE.Color();
    // fraction of the path reached at time p: entry by 0.1, olive by 0.3, colliculus by 0.5, MGB by 0.66, cortex by 0.86
    const prog = keys([[0, 0], [0.02, 0], [0.1, 0.14], [0.3, 0.3], [0.5, 0.56], [0.66, 0.71], [0.86, 1], [1, 1]], false);
    return {
      update(p) {
        const n = { l: 0, r: 0 };
        for (const q of parts) {
          const i = n[q.ear]++, u = prog(Math.max(0, p - q.o));
          if (p < 0.02 + q.o || p > 0.95) { sw[q.ear].hide(i); continue; }
          sw[q.ear].set(i, q.path.at(Math.pow(u, 1.05), P), 1);
        }
        sw.l.commit(); sw.r.commit();
        for (const u of ust) u.uFlat.value.setRGB(0.55, 0.5, 0.9).multiplyScalar(0.5 * gauss(p, 0.22, 0.09));
        for (const s of ['l', 'r']) {
          const X = S[s]; mixc.copy(col.l).lerp(col.r, 0.5);
          for (const u of X.uic) u.uFlat.value.copy(mixc).multiplyScalar(0.9 * gauss(p, 0.5, 0.06));
          for (const u of X.ubr) u.uFlat.value.copy(mixc).multiplyScalar(0.7 * gauss(p, 0.59, 0.05));
          for (const u of X.umgb) u.uFlat.value.copy(mixc).multiplyScalar(0.9 * gauss(p, 0.67, 0.05));
          for (const u of X.ustg) u.uFlat.value.copy(col[s === 'l' ? 'r' : 'l']).multiplyScalar(0.8 * smooth((p - 0.8) / 0.06) * (1 - smooth((p - 0.96) / 0.04)));   // mostly the opposite ear
        }
      },
      readout: {
        key: [{ label: N_('process.key.from_left_ear'), color: '#46d0ff' }, { label: N_('process.key.from_right_ear'), color: '#ffc94d' }],
        note: N_('process.brain.about_25_ms_to_cortex'),
        status: p => (p < 0.12 ? N_('process.brain.auditory_nerves_arrive') : p < 0.38 ? N_('process.brain.olive_compares_ears')
          : p < 0.6 ? N_('process.brain.inferior_colliculus') : p < 0.76 ? N_('process.brain.mgb_relays') : N_('process.brain.auditory_cortex_hears')),
      },
    };
  },
};

export default { ear, corti, auditoryPath };
