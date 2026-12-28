// Explore: one continuous zoom from the real whole body (BodyParts3D) down through organs, tissues,
// cells and molecules (PDB coordinates) to single atoms with their electron clouds.
import { smooth } from '../lib.js';
import { loadCatalog, loadParts, BODY_FIRST, LEVEL_NAME, ELEMENTS, TOURS, sizeText, tr, trFacts, shortTitle, seoTitle, DEFAULT_SYSTEMS, VIEWS } from '../data.js';
import { t, tx, N_, num, inEnglish, tEnglish, numNodes } from '../i18n/index.js';
import { href, parse, record } from '../router.js';
import { rememberPlace, takePlace } from '../stale.js';
import { ORGAN_LABELS } from '../organ-labels.js';
import { hasProcess, startProcess, stopProcess, updateProcess, processStep, holdMoment, processPhase, seekProcess } from '../processes/index.js';
import { realScale, updateScaleBar, makeMeasure, partSize as realDims, sizeLine } from './measure.js';

let THREE;
const $ = id => document.getElementById(id);
let items = {}, thumbs = {}, cur = null, stack = [], anatomy = null, model = null, outgoing = null, tween = 0;
let partsIndex = [], sysVisible = {}, picked = null, atomPts = null, anim = 'spin';
// real sizes: the shown model's own object and its metres per unit; the measuring tool while it is on
let real = null, measuring = false, ruler = null, soloHits = [];


// ------------------------------------------------------------ model building
function prepMaterials(root) {
  const membranes = [];
  root.traverse(o => {
    if (!o.isMesh) return;
    o.material.envMapIntensity = 0.9;
    if (/^membrane/.test(o.name) && !o.userData.bilayer) membranes.push(o);
  });
  for (const m of membranes) bilayer(root, m);
}
/** A membrane protein's lipid bilayer, built lipid by lipid: two leaflets of head groups (about 8 Å apart, 65 Å² a
 *  lipid) with their two fatty tails pointing inward, packed around the protein but not through it, cut open on
 *  the side the camera starts from. The model's
 *  own membrane (flat translucent discs) is no longer drawn. Done once per loaded model. */
function bilayer(root, mem) {
  mem.userData.bilayer = true;
  const g = mem.geometry; g.computeBoundingBox();
  const bb = g.boundingBox, sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
  const ax = sz.x < sz.y && sz.x < sz.z ? 'x' : sz.y < sz.z ? 'y' : 'z', [u, v] = ['x', 'y', 'z'].filter(a => a !== ax);
  const half = sz[ax] / 2, rad = Math.min(sz[u], sz[v]) / 2 * 1.45, headR = Math.min(4.2, half * 0.2), step = headR * 1.95;   // a wider patch than the old disc
  // where the protein crosses the slab (sampled in the membrane's own space): no lipids there
  root.updateMatrixWorld(true);
  const inv = mem.matrixWorld.clone().invert(), q = new THREE.Vector3(), taken = new Set(), cell = step * 0.9;
  const key = (a, b) => Math.round(a / cell) + ',' + Math.round(b / cell);
  root.traverse(o => {
    if (!o.isMesh || o === mem || /^membrane/.test(o.name)) return;
    const P = o.geometry.attributes.position, M = inv.clone().multiply(o.matrixWorld), every = Math.max(1, Math.floor(P.count / 20000));
    for (let i = 0; i < P.count; i += every) {
      q.fromBufferAttribute(P, i).applyMatrix4(M);
      if (Math.abs(q[ax] - c[ax]) < half + headR) taken.add(key(q[u] - c[u], q[v] - c[v]));
    }
  });
  const free = (a, b) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (taken.has(key(a + i * cell, b + j * cell))) return false; return true; };
  const sites = [];
  for (let row = 0, b = -rad; b <= rad; b += step * 0.866, row++) for (let a = -rad + (row % 2) * step / 2; a <= rad; a += step) {
    const r = Math.hypot(a, b); if (r > rad - headR) continue;
    // cut away the wedge facing the camera's usual side (+z), so the part of the protein inside the membrane shows
    const front = u === 'z' ? a : v === 'z' ? b : 0, across = u === 'z' ? b : a;
    if (front > rad * 0.05 && Math.abs(across) < front * 1.1) continue;
    for (const side of [1, -1]) if (free(a, b)) sites.push([a, b, side]);
  }
  const heads = new THREE.InstancedMesh(new THREE.SphereGeometry(headR, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe0b35e, roughness: 0.55 }), sites.length);
  const tailLen = half - headR * 1.2, tails = new THREE.InstancedMesh(new THREE.CylinderGeometry(headR * 0.26, headR * 0.2, tailLen, 6).translate(0, -tailLen / 2, 0),
    new THREE.MeshStandardMaterial({ color: 0xf2e6c4, roughness: 0.8 }), sites.length * 2);
  let seed = 11; const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3(), up = new THREE.Vector3(), tilt = new THREE.Euler();
  const place = (a, b, h) => { pos.copy(c); pos[u] += a; pos[v] += b; pos[ax] += h; return pos; };
  sites.forEach(([a, b, side], i) => {
    heads.setMatrixAt(i, M.compose(place(a, b, side * (half - headR)), Q.identity(), S));
    for (const k of [0, 1]) {   // two tails per lipid, a little apart, slightly splayed, pointing to the middle of the slab
      const off = (k ? 1 : -1) * headR * 0.35;
      up.set(0, 0, 0); up[ax] = side;
      Q.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
      tilt.set((rnd() - 0.5) * 0.35, 0, (rnd() - 0.5) * 0.35); Q.multiply(new THREE.Quaternion().setFromEuler(tilt));
      tails.setMatrixAt(i * 2 + k, M.compose(place(a + off, b + off * 0.5, side * (half - headR * 1.6)), Q, S));
    }
  });
  for (const im of [heads, tails]) { im.name = 'membrane-lipids'; im.raycast = () => {}; im.userData.keep = true; mem.add(im); }
  for (const mt of [].concat(mem.material)) mt.visible = false;   // the lipids are the membrane now (the mesh stays: labels and picking use it)
}
function normalise(obj, target = 2) {
  const b = new THREE.Box3().setFromObject(obj), s = new THREE.Vector3(), c = new THREE.Vector3();
  b.getSize(s); b.getCenter(c);
  const k = target / Math.max(s.x, s.y, s.z, 1e-6);
  const wrap = new THREE.Group(); obj.position.sub(c); wrap.add(obj); wrap.scale.setScalar(k);
  return { wrap, size: s.multiplyScalar(k) };
}

// Only the systems that are switched on are downloaded; the others (muscles 3 MB, skin) load the first time
// they are switched on, so the body appears after ~10 MB instead of ~14.
let bodyGroup = null;
const loadingSystems = {};
async function addSystem(ctx, g, s) {
  const m = await ctx.load(s.file.replace('.glb', ''));
  m.userData.system = s.id;
  m.visible = sysVisible[s.id] ?? defaultOn(s.id);
  styleSystem(m); prepMaterials(m);
  g.add(m); return m;
}
async function buildBody(ctx) {
  const g = new THREE.Group();
  const on = (anatomy?.systems || []).filter(s => sysVisible[s.id] ?? defaultOn(s.id));
  // the body is drawn once its frame and organs are in; the vessel and nerve networks join it as they arrive
  const first = on.filter(s => BODY_FIRST.includes(s.id)), late = on.filter(s => !BODY_FIRST.includes(s.id));
  await Promise.all((first.length ? first : on).map(s => addSystem(ctx, g, s)));
  bodyGroup = g;
  if (first.length) for (const s of late) loadingSystems[s.id] ||= addSystem(ctx, g, s).then(() => {
    if (bodyGroup === g && document.getElementById('xray')?.getAttribute('aria-pressed') === 'true') module.xray(true, ctx);   // a late system joins the x-ray view
  }).catch(() => {}).finally(() => delete loadingSystems[s.id]);
  return g;
}
/** Shows or hides a body system, downloading it first if it has not been yet. */
async function setSystem(ctx, id, v) {
  sysVisible[id] = v;
  document.querySelector(`.sys[data-sys="${id}"]`)?.setAttribute('aria-pressed', String(v));
  const g = bodyGroup;
  if (v && g && !g.children.some(m => m.userData.system === id)) {
    const s = anatomy.systems.find(x => x.id === id);
    if (s) await (loadingSystems[id] ||= addSystem(ctx, g, s).finally(() => delete loadingSystems[id]));
  }
  model?.traverse(o => { if (o.userData.system === id) o.visible = sysVisible[id]; });
}
const defaultOn = s => DEFAULT_SYSTEMS.includes(s);
function styleSystem(m) {
  if (m.userData.system === 'skin') m.traverse(o => { if (o.isMesh) { o.material.transparent = true; o.material.opacity = 0.18; o.material.depthWrite = false; o.renderOrder = 3; } });
}

// ---- the body around an organ: a see-through glass outline of the skin and skeleton, so the organ is seen
// where it sits. Clear where a surface faces the viewer, visible only at its edges, so it never hides the organ.
let bodyOn = (() => { try { return localStorage.getItem('hb:body') !== '0'; } catch { return true; } })();
const glassMats = new Set();
function glassMaterial(edge, base) {
  const m = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false });
  m.userData.glass = { edge, base };
  m.onBeforeCompile = sh => {
    sh.uniforms.uEdge = { value: edge }; sh.uniforms.uBase = { value: base };
    sh.vertexShader = 'varying vec3 vGN; varying vec3 vGV;\n' + sh.vertexShader.replace('#include <project_vertex>',
      '#include <project_vertex>\n vGN = normalize(normalMatrix * normal); vGV = mvPosition.xyz;');
    sh.fragmentShader = 'uniform float uEdge; uniform float uBase; varying vec3 vGN; varying vec3 vGV;\n' + sh.fragmentShader.replace('#include <opaque_fragment>',
      'float rim = 1.0 - abs(dot(normalize(vGN), normalize(-vGV)));\n diffuseColor.a *= uBase + uEdge * pow(rim, 2.6);\n#include <opaque_fragment>');
  };
  glassMats.add(m); glassTheme();
  return m;
}
function glassTheme() {
  const light = document.documentElement.dataset.theme === 'light';
  for (const m of glassMats) m.color.set(light ? 0x3a4a78 : 0xc8d4ff);
}
addEventListener('hb:theme', glassTheme);
// a layer of the body shell merged into one geometry, without the parts the organ model has itself (cached)
const shells = new Map();
function shellGeometry(part, own) {
  const meshes = [], dropped = [];
  part.updateMatrixWorld(true);   // the layer is not in the scene yet: its world matrices are its place in the body group
  part.traverse(o => { if (o.isMesh) (own.has(o.name.replace(/_\d+$/, '')) ? dropped : meshes).push(o); });
  const key = meshes.length + '|' + (meshes[0]?.geometry.uuid || '') + '|' + dropped.map(o => o.name).sort().join(',');
  if (shells.has(key)) return shells.get(key);
  let nv = 0, ni = 0;
  for (const o of meshes) { const q = o.geometry; nv += q.attributes.position.count; ni += q.index ? q.index.count : q.attributes.position.count; }
  const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  const v = new THREE.Vector3(), M = new THREE.Matrix4(), N = new THREE.Matrix3();
  let vo = 0, io = 0;
  for (const o of meshes) {
    const q = o.geometry, P = q.attributes.position, Nm = q.attributes.normal;
    M.copy(o.matrixWorld); N.getNormalMatrix(M);
    for (let i = 0; i < P.count; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(M); v.toArray(pos, (vo + i) * 3);
      if (Nm) { v.fromBufferAttribute(Nm, i).applyMatrix3(N).normalize(); v.toArray(nor, (vo + i) * 3); }
    }
    if (q.index) for (let i = 0; i < q.index.count; i++) idx[io + i] = q.index.getX(i) + vo;
    else for (let i = 0; i < P.count; i++) idx[io + i] = i + vo;
    vo += P.count; io += q.index ? q.index.count : P.count;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  shells.set(key, geo);
  return geo;
}
/** Puts the see-through body around a scanned organ (in the background: the organ is shown first). */
async function addBodyContext(ctx, it, obj, wrap, token) {
  if (it.level !== 'organ' || !scanned(it)) return;
  const [skin, bones] = await Promise.all(['anat_skin_lo', 'anat_skeleton_lo'].map(f => ctx.load(f).catch(() => null)));
  if (token !== goToken || !ctx.alive() || cur !== it || !wrap.parent) return;
  const own = new Set(); obj.traverse(o => { if (o.isMesh) own.add(o.name.replace(/_\d+$/, '')); });
  const g = new THREE.Group(); g.name = 'body-context';
  g.userData.keep = true; g.userData.context = true; g.position.copy(obj.position); g.visible = bodyOn;
  glassMats.clear();
  // in the head the face, ears and skull stack many edges in front of a small organ: a thinner outline there
  const head = /^(brain|eye|skull|mouth|larynx)$/.test(it.id) ? 0.6 : 1;
  const skinMat = glassMaterial(0.55 * head, 0.015), boneMat = glassMaterial(0.32 * head, 0.01);
  for (const [part, mat] of [[skin, skinMat], [bones, boneMat]]) {
    if (!part) continue;
    // one merged mesh per layer: the shell is never picked, and hundreds of bones as one draw call keep phones smooth
    const merged = new THREE.Mesh(shellGeometry(part, own), mat);
    merged.name = 'body-shell'; merged.userData.keep = true; merged.renderOrder = 4; merged.raycast = () => {};
    g.add(merged);
  }
  const k = model?.children[0] === wrap ? (tween < 1 ? smooth(tween) : 1) : 0;
  setFade(g, k);
  wrap.add(g);
}
function setBodyContext(on) {
  bodyOn = on;
  try { localStorage.setItem('hb:body', on ? '1' : '0'); } catch { /* private mode */ }
  model?.traverse(o => { if (o.userData.context) o.visible = on; });
  document.getElementById('bodyBtn')?.setAttribute('aria-pressed', String(on));
}

function atomModel(e) {
  const d = ELEMENTS[e];
  const g = new THREE.Group();
  // nucleus (drawn hugely enlarged: real nucleus would be invisible)
  const nuc = new THREE.Group(); nuc.name = 'nucleus';
  const pg = new THREE.SphereGeometry(0.02, 16, 12);
  const pm = new THREE.MeshStandardMaterial({ color: 0xe04a3c, roughness: 0.4 }), nm = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.5 });
  const A = d.z + d.n, R = 0.022 * Math.cbrt(A);
  const pts = [];
  for (let i = 0; i < A; i++) { // golden-spiral packing inside a sphere
    const f = (i + 0.5) / A, r = R * Math.cbrt(f), th = Math.acos(1 - 2 * ((i * 0.618034) % 1)), ph = i * 2.39996;
    pts.push(new THREE.Vector3(r * Math.sin(th) * Math.cos(ph), r * Math.cos(th), r * Math.sin(th) * Math.sin(ph)));
  }
  pts.forEach((p, i) => { const m = new THREE.Mesh(pg, i % 2 === 0 && i / 2 < d.z || i >= 2 * d.n ? pm : nm); m.position.copy(p); m.name = 'nucleus'; nuc.add(m); });
  g.add(nuc);
  // electron cloud: sample |psi|^2 for each occupied orbital (hydrogen-like, Slater Zeff)
  const conf = config(d.z);
  const positions = [], colors = [];
  const shellCol = [new THREE.Color('#7fd3ff'), new THREE.Color('#9b8cff'), new THREE.Color('#ffb36b'), new THREE.Color('#7dffb0')];
  const outerN = Math.max(...conf.map(o => o.n));
  const rMax = conf.reduce((m, o) => Math.max(m, o.n * o.n / o.zeff), 0) * 2.6;
  const scale = 0.95 / rMax;
  for (const o of conf) {
    const per = 2200 * o.e;
    let made = 0, guard = 0;
    const maxR = o.n * o.n / o.zeff * 4 + 4 / o.zeff;
    while (made < per && guard++ < per * 400) {
      const x = (Math.random() * 2 - 1) * maxR, y = (Math.random() * 2 - 1) * maxR, z = (Math.random() * 2 - 1) * maxR;
      const p = psi2(o, x, y, z, Math.random() * 3 | 0);
      if (Math.hypot(x, y, z) * scale > 1.1) continue;
      if (Math.random() < p / o.pmax) {
        positions.push(x * scale, y * scale, z * scale);
        const c = shellCol[Math.min(3, o.n - 1)].clone().multiplyScalar(o.n === outerN ? 1 : 0.7); colors.push(c.r, c.g, c.b); made++;
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  const sprite = dotTexture();
  cloudMat = new THREE.PointsMaterial({ size: 0.032, map: sprite, vertexColors: true, transparent: true, opacity: 0.6, depthWrite: false });
  cloudTheme();
  const cloud = new THREE.Points(geo, cloudMat);
  cloud.name = 'electron_cloud'; g.add(cloud);
  // shell radius rings (most probable radius n^2/Zeff)
  for (const n of [...new Set(conf.map(o => o.n))]) {
    const o = conf.filter(c => c.n === n)[0];
    const r = n * n / o.zeff * scale;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.0025, 6, 96), new THREE.MeshBasicMaterial({ color: shellCol[Math.min(3, n - 1)], transparent: true, opacity: 0.35 }));
    ring.rotation.x = Math.PI / 2; ring.name = 'shell_' + n; g.add(ring);
  }
  g.userData.conf = conf; g.userData.scale = scale;
  const shells = [...new Set(conf.map(o => o.n))];
  g.userData.labels = [{ text: t('explore.nucleus_p_protons_n_neutrons', { p: d.z, n: d.n }), pos: [0, -0.05, 0] },
    ...shells.map(n => { const o = conf.find(c => c.n === n); const e = conf.filter(c => c.n === n).reduce((a, c) => a + c.e, 0);
      return { text: t(e > 1 ? 'explore.shell_n_e_electrons_orbitals' : 'explore.shell_n_e_electron_orbitals', { n, e, orbitals: conf.filter(c => c.n === n).map(c => n + 'spdf'[c.l]).join(' ') }), pos: [n * n / o.zeff * scale * 0.5, Math.max(n * n / o.zeff * scale * 0.85, 0.16 + 0.2 * (n - 1)), 0] }; })];
  atomPts = cloud;
  return g;
}
function dotTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 32;
  const x = c.getContext('2d'); const gr = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c); return t;
}
// orbital filling order and Slater's rules
function config(z) {
  const order = [[1, 0], [2, 0], [2, 1], [3, 0], [3, 1], [4, 0], [3, 2], [4, 1]];
  const out = []; let left = z;
  for (const [n, l] of order) { if (left <= 0) break; const e = Math.min(left, 2 * (2 * l + 1)); out.push({ n, l, e }); left -= e; }
  for (const o of out) {
    let s = 0;
    for (const p of out) {
      const same = p === o ? p.e - 1 : 0;
      if (o.l < 2) {
        if (p.n === o.n && p.l < 2) s += (p === o ? same : p.e) * (o.n === 1 ? 0.30 : 0.35);
        else if (p.n === o.n - 1) s += p.e * 0.85;
        else if (p.n < o.n - 1) s += p.e * 1.0;
      } else {
        if (p.n === o.n && p.l === 2) s += same * 0.35;
        else if (p.n < o.n || (p.n === o.n && p.l < 2)) s += p.e;
      }
    }
    o.zeff = Math.max(1, z - s);
    // estimate max density for rejection sampling
    let m = 0; const R = o.n * o.n / o.zeff * 3;
    for (let i = 0; i < 4000; i++) { const x = (Math.random() * 2 - 1) * R, y = (Math.random() * 2 - 1) * R, zz = (Math.random() * 2 - 1) * R; m = Math.max(m, psi2(o, x, y, zz, 0), psi2(o, x, y, zz, 1), psi2(o, x, y, zz, 2)); }
    o.pmax = m * 1.15 + 1e-12;
  }
  return out;
}
function psi2(o, x, y, z, m) {
  const r = Math.hypot(x, y, z), rho = 2 * o.zeff * r / o.n;
  const e = Math.exp(-rho / 2);
  let R;
  if (o.n === 1) R = e;
  else if (o.n === 2) R = o.l === 0 ? (2 - rho) * e : rho * e;
  else if (o.n === 3) R = o.l === 0 ? (6 - 6 * rho + rho * rho) * e : o.l === 1 ? rho * (4 - rho) * e : rho * rho * e;
  else R = o.l === 0 ? (24 - 36 * rho + 12 * rho * rho - rho ** 3) * e * 0.2 : rho * (20 - 10 * rho + rho * rho) * e * 0.3;
  let Y = 1;
  if (o.l === 1) Y = [x, y, z][m] / (r || 1);
  if (o.l === 2) Y = [x * y, y * z, x * z][m] / ((r * r) || 1);
  return (R * Y) ** 2;
}

// ------------------------------------------------------------ navigation & UI
async function go(ctx, id, dir = 0, newStack = null, fromTour = false) {
  const it = items[id]; if (!it) return;
  if (!fromTour) { tour = null; rememberPlace(null); }
  stepPlay = null; dimmed = false;
  if (quiz) { quiz = null; removeEventListener('keydown', quizKeys); }
  const token = ++goToken;
  ctx.root.userData.busy = true;
  ctx.loading({ name: t('explore.loading_name', { name: tr(it, 'title') }), poster: thumbs[id] });
  firstHint(ctx, it);   // a first visit reads how to use the view while the model downloads
  if (!fromTour) ctx.info({ tag: [t(LEVEL_NAME[it.level]), tr(it, 'size')].filter(Boolean).join(' · '), title: tr(it, 'title'), lead: tr(it, 'summary') });   // the text needs no model: shown while it downloads
  let obj;
  try {
    const parts = scanned(it) && !partsIndex.length ? loadParts().then(p => { partsIndex = p; byPart = null; }) : null;
    if (it.level === 'body') obj = await buildBody(ctx);
    else if (it.level === 'atom') obj = atomModel(it.elem);
    else obj = await ctx.load(it.file.replace('.glb', ''));
    await parts;
  } catch (e) { console.error(e); ctx.loading({ error: t('explore.could_not_load_name', { name: tr(it, 'title') }) }); return; }
  if (token !== goToken || !ctx.alive()) return;
  ctx.loading(null);
  const scale = realScale(it, obj, scanned(it));   // before the model is resized to fit the view
  prepMaterials(obj);
  const { wrap, size } = scanned(it) ? { wrap: bodySpace(obj, it), size: null } : normalise(obj);
  // transition: old model swells (zoom in) or shrinks (zoom out) and fades; new one grows from the opposite size
  stopProcess();
  if (outgoing) { ctx.root.remove(outgoing.g); outgoing = null; }   // a jump during a transition: drop the older model
  // body ↔ organ: the zoom swells or shrinks about where the organ sits in the body, not about the middle of the view
  // (the point the camera frames on the organ, which can be off its middle: the brain's arteries run down the neck)
  const prev = cur, isBody = x => x?.level === 'body';
  // zoom: { aim: the point on the organ the camera frames (organ space), q: the same point in the body }
  const organ = isBody(prev) ? it : isBody(it) ? prev : null, at = organ && organPoint(organ);
  const aim = !at ? null : isBody(prev) ? aimOf(it, wrap).c : (model?.children[0]?.userData.aim || new THREE.Vector3()).clone();
  const zoom = at ? { aim, q: at.clone().add(aim), at } : null;
  if (model) { if (dir) outgoing = { g: model, dir, zoom }; else ctx.root.remove(model); }
  if (zoom && isBody(prev) && outgoing && ctx.orbit) {   // move the body and the camera together so the organ's place is where the organ will be: nothing seems to jump
    outgoing.g.position.copy(at).negate();
    ctx.camera.position.sub(at); ctx.orbit.target.sub(at);
  }
  model = new THREE.Group(); model.add(wrap); ctx.root.add(model);
  ruler?.dispose(); ruler = null; real = { obj, scale };
  if (measuring) { ruler = makeMeasure(ctx, obj, scale); measureCaption(ctx); }
  model.userData.zoom = zoom;
  model.userData.dir = dir; tween = dir ? 0 : 1;
  setFade(model, dir ? 0 : 1);
  cur = it; anim = hasProcess(it.id) ? 'none' : it.anim || (it.level === 'atom' ? 'spin' : scanned(it) ? 'none' : 'spin');
  picked = null; partLabels = [];
  stack = newStack || (dir > 0 && stack.length ? [...stack, id] : path(id));
  if (!(tour && parse().kind === 'tour')) record(hashOf(id));
  document.title = seoTitle(it);
  ctx.describe(t('explore.3d_model_name_drag_use', { name: tr(it, 'title') }));
  ctx.openSheet(false);
  panel(ctx, it);
  frame(ctx, it, wrap, true);
  ctx.orient(scanned(it) ? wrap : null);   // anatomy is in body space; cells and molecules have no front or back
  addBodyContext(ctx, it, obj, wrap, token);
  const bb = document.getElementById('bodyBtn'); if (bb) bb.hidden = !(it.level === 'organ' && scanned(it));
  // the real process (a heartbeat, a breath…) runs on the model's own parts
  const started = hasProcess(it.id) ? startProcess(it, obj, () => token === goToken && ctx.alive() && cur === it, tour?.proc?.[it.id]) : null;
  // a shared link to one part: /explore/heart/?part=Anterior_leaflet_of_mitral_valve
  // (once the animation has set up its own look and the camera has been placed)
  const want = !tour && new URLSearchParams(location.search).get('part');
  const i = want ? partList.findIndex(e => e.names.has(want)) : -1;
  if (i >= 0) Promise.resolve(started).then(() => setTimeout(() => { if (token === goToken && cur === it && ctx.alive()) showPart(ctx, i); }, 400));
  if (!tour) Promise.resolve(started).then(() => openMoment(ctx, it, token));   // a shared view: /explore/heart/?step=2&cam=…
}

// ------------------------------------------------------------ share a moment
// A link that opens this exact view: the model, the camera, the step or part shown, where the animation is in its
// cycle (opened paused there) and a measurement: /explore/heart/?step=3&t=0.42&cam=…&m=…
const r4 = v => +v.toPrecision(5);
export function momentLink(ctx) {
  if (!cur || !model) return null;
  const u = new URL(location.origin + hashOf(cur.id));
  const q = u.searchParams;
  if (stepPlay?.n) q.set('step', String(stepPlay.i + 1));
  else if (solo != null && partList[solo]) q.set('part', [...partList[solo].names][0]);
  const ph = processPhase(); if (ph != null) q.set('t', ph.toFixed(3));
  q.set('cam', [...ctx.camera.position.toArray(), ...ctx.orbit.target.toArray()].map(r4).join(','));
  const m = ruler?.points; if (m) q.set('m', m.flat().map(r4).join(','));
  return u.href.replace(/%2C/g, ',');   // commas are safe in a query and easier to read
}
/** Share button: the phone's share sheet where there is one, otherwise copy the link and say so. */
/** What a saved picture says about itself: the part's name, a file name and where the model comes from. */
function snapInfo() {
  const source = scanned(cur) ? 'BodyParts3D © DBCLS' : cur.level === 'molecule' && /^(PDB|RCSB)/.test(cur.source || '') ? cur.source.replace(/^PDB /, 'RCSB PDB ').replace(/^RCSB ideal coordinates/, 'RCSB PDB') : '';   // i18n-ignore: source names
  return { title: tr(cur, 'title'), slug: cur.id, source, labelsOn: document.getElementById('labelsBtn')?.getAttribute('aria-pressed') !== 'false' };
}
async function shareMoment(ctx) {
  const url = momentLink(ctx); if (!url) return;
  try {   // remembered, so a teacher can add it to a lesson (src/modules/lessons.js)
    const k = 'hb:shared', list = JSON.parse(localStorage.getItem(k) || '[]').filter(x => x !== url);
    localStorage.setItem(k, JSON.stringify([url, ...list].slice(0, 12)));
  } catch { /* private mode */ }
  const title = t('common.name_human_body_explorer', { name: tr(cur, 'title') });
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ title, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(url); toast(t('share.copied')); }
  catch { toast(t('share.copy_this'), url); }
}
let toastTimer = 0;
function toast(text, url = null) {
  let box = document.getElementById('toast');
  if (!box) { box = el('div', 'toast'); box.id = 'toast'; box.setAttribute('role', 'status'); document.getElementById('stage').append(box); }
  box.replaceChildren(el('span', '', text));
  if (url) { const inp = el('input'); inp.value = url; inp.readOnly = true; inp.setAttribute('aria-label', t('share.link')); box.append(inp); setTimeout(() => inp.select(), 0); }
  box.hidden = false; clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, url ? 12000 : 3500);
}
function openMoment(ctx, it, token) {
  const q = new URLSearchParams(location.search), live = () => token === goToken && cur === it && ctx.alive();
  const nums = k => { const v = (q.get(k) || '').split(',').map(Number); return v.length > 1 && v.every(isFinite) ? v : null; };
  const step = +q.get('step'), ph = q.get('t'), cam = nums('cam'), m = nums('m');
  if (!step && ph == null && !cam && !m) return;
  setTimeout(() => {   // after a shared part (400 ms) has been shown
    if (!live()) return;
    if (step >= 1 && it.steps?.[step - 1]) startSteps(ctx, step - 1, true);
    if (ph != null && isFinite(+ph)) { seekProcess(+ph); dispatchEvent(new CustomEvent('hb:play', { detail: false })); }   // i18n-ignore: an event name
    if (m?.length === 6 && real) {
      setMeasuring(ctx, true);
      const w = new THREE.Vector3(); let said = '';
      for (const k of [0, 3]) said = ruler?.add(real.obj.localToWorld(w.fromArray(m, k))) || said;
      if (said) measureCaption(ctx, said);
    }
    if (cam?.length === 6) setTimeout(() => { if (live()) ctx.view(cam.slice(0, 3), cam.slice(3), true); }, 700);   // after the step's or part's own camera move
  }, 450);
}
let goToken = 0, partLabels = [], tour = null, stepPlay = null, dimmed = false;
/** Shown once, on the first model a visitor opens: how to turn it, pick a part, play the steps. */
let hintEl = null;
function firstHint(ctx, it) {
  const built = document.getElementById('hint');   // the page's own copy (scripts/prerender.mjs), shown from the first paint
  let seen = true; try { seen = !!localStorage.getItem('hb:hint'); } catch { /* private mode: never shown */ }
  if (seen) { built?.remove(); return; }
  if (hintEl) return;
  let box = built, ok = built?.querySelector('button');
  if (!box) {
    const touch = matchMedia('(pointer: coarse)').matches;
    box = el('div', 'hint'); box.setAttribute('role', 'region'); box.setAttribute('aria-labelledby', 'hint-title');
    const h = el('p', 'hint-title', t('explore.hint_title')); h.id = 'hint-title';
    const ul = el('ul');
    const tips = [touch ? N_('explore.hint_turn_touch') : N_('explore.hint_turn_mouse'), touch ? N_('explore.hint_pick_touch') : N_('explore.hint_pick_mouse')];
    if (it.steps?.length) tips.push(N_('explore.hint_play'));
    if (scanned(it)) tips.push(N_('explore.hint_orient'));
    if (!touch) tips.push(N_('explore.hint_keys'));
    for (const k of tips) ul.append(el('li', '', t(k)));
    ok = el('button', 'btn primary', t('explore.hint_ok')); ok.type = 'button';
    box.append(h, ul, ok);
  }
  const canvas = document.getElementById('gl');
  const close = () => {
    if (!hintEl) return;
    try { localStorage.setItem('hb:hint', '1'); } catch { /* private mode */ }
    hintEl.remove(); hintEl = null; delete document.documentElement.dataset.hint;
    canvas.removeEventListener('pointerdown', close); removeEventListener('keydown', onKey, true);
  };
  const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); } };   // only the hint: not the step card behind it
  ok.addEventListener('click', () => { close(); canvas.focus({ preventScroll: true }); });
  if (!built) document.getElementById('labels').after(box);
  hintEl = box;   // straight after the 3D view in keyboard order
  setTimeout(() => { if (hintEl === box) canvas.addEventListener('pointerdown', close); }, 800);   // the reader has started: it has done its job
  addEventListener('keydown', onKey, true);
}
const STEP_SEC = 7;
const hashOf = id => href('explore', id);
const idFromHash = () => { const r = parse(); return r.kind === 'explore' && items[r.id] ? r.id : null; };
function path(id) { // breadcrumb by walking parents
  const p = [id]; let x = items[id], guard = 0;
  while (x && guard++ < 10) { const par = Object.values(items).find(o => o.children.includes(x.id) && !p.includes(o.id)); if (!par) break; p.unshift(par.id); x = par; }
  return p;
}
/** Where a scanned organ sits in the whole body's view (the body is drawn 0.85 m lower: see bodySpace). */
function organPoint(o) {
  if (!o || o.level !== 'organ' || !scanned(o) || !o.min) return null;
  return new THREE.Vector3().fromArray(o.min).add(new THREE.Vector3().fromArray(o.max)).multiplyScalar(0.5).add(new THREE.Vector3(0, -0.85, 0));
}
function bodySpace(obj, it) {
  const g = new THREE.Group(); g.add(obj);
  if (it.level === 'organ') { // centre the organ group
    const c = new THREE.Vector3().fromArray(it.min).add(new THREE.Vector3().fromArray(it.max)).multiplyScalar(0.5);
    obj.position.sub(c);
  } else obj.position.y = -0.85;
  return g;
}
/** The box of the model's own meshes, leaving out what an animation added (light rays, particles). */
function modelBox(wrap) {
  const b = new THREE.Box3();
  wrap.updateWorldMatrix(true, true);
  wrap.traverse(o => {
    if (!(o.isMesh || o.isPoints || o.isLine)) return;
    for (let x = o; x && x !== wrap; x = x.parent) if (x.userData.keep) return;
    b.expandByObject(o);
  });
  return b.isEmpty() ? new THREE.Box3().setFromObject(wrap) : b;
}
/** What the camera frames on a model: its box (or the part of it a view asks for), size and centre. */
function aimOf(it, wrap) {
  const b = modelBox(wrap), s = new THREE.Vector3(); b.getSize(s);
  const vr = tour?.proc?.[it.id], vw = (vr && VIEWS[it.id + ':' + vr]) || VIEWS[it.id];   // a model whose animation needs another angle, or room in front (the eye's light path)
  if (vw?.grow) { b.max.x += s.x * vw.grow[0]; b.max.y += s.y * vw.grow[1]; b.max.z += s.z * vw.grow[2]; b.getSize(s); }
  if (vw?.part) {   // frame only part of the model: [[x0, x1], [y0, y1], [z0, z1]] as fractions of its box
    const m = b.min.clone(); b.min.set(m.x + s.x * vw.part[0][0], m.y + s.y * vw.part[1][0], m.z + s.z * vw.part[2][0]);
    b.max.set(m.x + s.x * vw.part[0][1], m.y + s.y * vw.part[1][1], m.z + s.z * vw.part[2][1]); b.getSize(s);
  }
  const c = new THREE.Vector3(); b.getCenter(c);
  return { s, c, vw };
}
function frame(ctx, it, wrap, intro = false) {
  if (it.level === 'atom') { ctx.view([0.5, 0.35, 1], [0, 0, 0], false, [1.5, 1.5]); return; }
  const { s, c, vw } = aimOf(it, wrap);
  wrap.userData.aim = c.clone();   // where the zoom back out to the body starts from
  const dirv = vw?.dir || (it.level === 'body' ? [0, 0.05, 1] : it.level === 'organ' ? [0.45, 0.25, 1] : [0.3, 0.3, 1]);
  const len = Math.hypot(...dirv);
  const pos = [c.x + dirv[0] / len, c.y + dirv[1] / len, c.z + dirv[2] / len], fit = it.level === 'body' ? [Math.max(s.x, s.z) * 1.05, s.y * 1.05] : [Math.max(s.x, s.z, s.length() * 0.62) * 1.1, Math.max(s.y, s.length() * 0.62) * 1.1];
  // an organ first shown where it sits in the see-through body, then the camera moves in
  if (intro && bodyOn && it.level === 'organ' && scanned(it) && !ctx.reduced && !vw) {
    const w = Math.min(1.9, Math.max(0.6, Math.max(s.x, s.y, s.z) * 2.8));
    ctx.view(pos, c.toArray(), !outgoing?.zoom, [w, w]);   // from the body: glide there; otherwise start there
    const token = goToken, canvas = document.getElementById('gl'), wait = outgoing?.zoom ? 2100 : 1500;
    let touched = false; const mark = () => { touched = true; };
    for (const ev of ['pointerdown', 'wheel', 'keydown']) canvas.addEventListener(ev, mark, { once: true });
    setTimeout(() => {
      for (const ev of ['pointerdown', 'wheel', 'keydown']) canvas.removeEventListener(ev, mark);
      if (token !== goToken || !ctx.alive() || cur !== it) return;
      // the reader (or a shared part link) has moved on: only remember it as where "reset view" goes
      if (touched || stepPlay?.n || solo != null || quiz) ctx.setHome(pos, c.toArray(), fit); else ctx.view(pos, c.toArray(), false, fit);
    }, wait);
    return;
  }
  ctx.view(pos, c.toArray(), false, fit);
}
function setFade(g, k) {
  g.traverse(o => {
    if (!o.material) return;
    const ms = Array.isArray(o.material) ? o.material : [o.material];
    for (const m of ms) {
      if (m.userData.op0 === undefined) { m.userData.op0 = m.opacity; m.userData.tr0 = m.transparent; }
      m.opacity = m.userData.op0 * k; m.transparent = m.userData.tr0 || k < 0.999;
    }
  });
}

// The magnification rail: each level is about ten (or a hundred) times smaller than the one above it.
const RAIL = [['body', N_('explore.body'), '1 m', '×1'], ['organ', N_('common.organ'), '10 cm', '×10'], ['tissue', N_('common.tissue'), '1 mm', '×10³'], ['cell', N_('common.cell'), '10 µm', '×10⁵'],
  ['organelle', N_('common.organelle'), '1 µm', '×10⁶'], ['molecule', N_('common.molecule'), '10 nm', '×10⁸'], ['atom', N_('common.atom'), '0.1 nm', '×10¹⁰']];
function rail(ctx, it) {
  const ol = $('rail'), hadFocus = ol.contains(document.activeElement); ol.replaceChildren();
  if (hadFocus) queueMicrotask(() => { if (!ol.contains(document.activeElement)) $('title')?.focus({ preventScroll: true }); });   // keep keyboard users on the page
  const here = RAIL.findIndex(r => r[0] === it.level);
  RAIL.forEach(([lv, name, len, mag], i) => {
    const li = el('li', i === here ? 'on' : i < here ? 'above' : 'below');
    const up = i < here ? stack.findLast(k => items[k]?.level === lv) : null;
    const down = i > here ? it.children.find(k => items[k]?.level === lv) : null;
    const target = up || down;
    const inner = el(target ? 'button' : 'span', 'stop');
    const magEl = el('span', 'mag'), lenEl = el('span', 'len');
    magEl.append(...numNodes(mag)); lenEl.append(...numNodes(i === here ? (it.scale_m ? sizeText(it.scale_m) : tr(it, 'size') || len).replace(/^(\u2066?)~/, '$1≈ ') : len));
    inner.append(magEl, el('span', 'nm', t(name)), lenEl);
    if (target) {
      inner.type = 'button';
      inner.title = t(up ? 'explore.zoom_out_name' : 'explore.zoom_in_name', { name: tr(items[target], 'title') });
      inner.setAttribute('aria-label', inner.title);
      inner.addEventListener('click', () => up ? go(ctx, up, -1, stack.slice(0, stack.indexOf(up) + 1)) : go(ctx, down, 1));
    }
    if (i === here) inner.setAttribute('aria-current', 'true');
    li.append(inner); ol.append(li);
  });
}
function thumbOf(k) {
  const it = items[k];
  if (thumbs[k]) { const im = el('img'); im.src = thumbs[k]; im.alt = ''; im.loading = 'lazy'; return im; }
  const d = el('span', 'sym', it.elem || tr(it, 'title')[0]); return d;
}
function zoomCards(ctx, ids) {
  const grid = el('div', 'zoom');
  for (const k of ids) {
    const c = items[k]; if (!c) continue;
    const b = el('button', 'zcard'); b.type = 'button';
    const txt = el('span', 'ztext'); txt.append(el('b', '', tr(c, 'title')), el('small', '', [t(LEVEL_NAME[c.level]), tr(c, 'size')].filter(Boolean).join(' · ')));
    b.append(el('span', 'eye', ''), txt);
    b.firstChild.append(thumbOf(k));
    b.addEventListener('click', () => go(ctx, k, 1));
    grid.append(b);
  }
  return grid;
}
const CREDIT = {
  anatomy: N_('explore.3d_model_bodyparts3d_database_center'),
  cell: N_('explore.procedural_blender_model_built_published'),
  atom: N_('explore.electron_cloud_drawn_hydrogen_like'),
  molecule: N_('explore.atomic_coordinates_rcsb_protein_data'),
};
/** The whole body and the BodyParts3D organs (they carry their scan bounds); organs built in Blender behave like tissues. */
const scanned = it => it.level === 'body' || (it.level === 'organ' && !!it.min);
function sourceNote(it) {
  const k = scanned(it) ? 'anatomy' : it.level === 'atom' || it.level === 'molecule' ? it.level : 'cell';
  const p = el('p', 'src', t(CREDIT[k]) + (k === 'molecule' && it.source ? ' ' + it.source : ''));
  const d = el('p', 'src', t('explore.typical_adult_values_learning_normal'));
  return [p, d];
}
function tourBar(ctx) {
  const bar = el('div', 'tourbar');
  const txt = el('p', 'tb-text'); txt.append(el('span', 'tb-k', t('common.guided_tour')), el('b', '', tx(tour.title)), el('span', 'tb-n', t('explore.stop_i_n', { i: tour.i + 1, n: tour.chain.length })));
  const end = el('button', 'btn ghost', t('explore.end_tour')); end.type = 'button';
  end.addEventListener('click', () => { stopAddress(0); tour = null; stopSteps(ctx); panel(ctx, cur); });
  bar.append(txt, end);
  return bar;
}

function panel(ctx, it) {
  ctx.info({ tag: [t(LEVEL_NAME[it.level]), tr(it, 'size')].filter(Boolean).join(' · '), title: tr(it, 'title'), lead: tr(it, 'summary') });
  ctx.facts(trFacts(it));
  ctx.phases((it.steps || []).map(s => [tx(s[0]), tx(s[1])]), { onPick: i => startSteps(ctx, i, true) });
  ctx.caption(null);
  ctx.clearLabels();
  rail(ctx, it);
  const crumbs = stack.slice(0, -1).map((k, i) => {
    const b = el('button', 'crumb', shortTitle(items[k])); b.type = 'button';
    b.addEventListener('click', () => go(ctx, k, -1, stack.slice(0, i + 1)));
    return b;
  });
  const actions = [];
  if (tour) actions.push(tourBar(ctx));
  if (it.steps?.length && !tour) {   // in a tour the stop leads; its steps stay in How it works
    const b = el('button', 'btn primary', stepPlay ? t('explore.stop_steps') : t('explore.play_n_steps', { n: num(it.steps.length) })); b.type = 'button'; b.id = 'playSteps';
    b.prepend(el('span', 'ico', stepPlay ? '■' : '▶'));
    b.addEventListener('click', () => { stepPlay ? stopSteps(ctx) : startSteps(ctx, 0); });
    actions.push(b);
  }
  const closer = [];
  if (it.children.length) closer.push(el('h3', 'xhead', t(it.level === 'body' ? 'explore.pick_organ_look_inside' : 'explore.zoom_in')), zoomCards(ctx, it.children));
  partList = buildPartList(it); solo = null;
  const tabs = [
    { id: 'steps', label: t('explore.how_works'), nodes: it.steps?.length ? [ctx.el.phases] : [] },
    { id: 'parts', label: t('explore.parts_tab'), count: num(partList.length), name: t('explore.parts_tab_n', { n: num(partList.length) }), nodes: partsTab(ctx) },
    { id: 'closer', label: t(it.level === 'body' ? 'common.organs' : 'explore.look_closer'), nodes: closer },
  ];
  if (it.level === 'body') tabs.push({ id: 'systems', label: t('explore.systems'), nodes: bodyControls(ctx) }, { id: 'tours', label: t('common.tours'), nodes: tourCards(ctx) });
  tabs.push({ id: 'facts', label: t('explore.numbers'), nodes: [(it.facts || []).length ? ctx.el.facts : null, ...sourceNote(it)] });
  ctx.sheet({ crumbs, actions, tabs, active: it.steps?.length ? 'steps' : 'closer', more: t(it.level === 'body' ? 'explore.pick_organ' : 'common.details') });
  showLabels(ctx);
}
function tourCards(ctx) {
  const list = el('div', 'tourlist');
  for (const T of TOURS) {
    const chain = T.chain.filter(k => items[k]);
    if (chain.length < 3) continue;
    const b = el('button', 'tcard'); b.type = 'button';
    const strip = el('span', 'tstrip');
    for (const k of chain.slice(1)) { const e = el('span', 'eye sm'); e.append(thumbOf(k)); strip.append(e); }
    const txt = el('span', 'ztext'); txt.append(el('b', '', tx(T.title)), el('small', '', tx(T.blurb) + ' ' + t('explore.n_stops', { n: chain.length })));
    b.append(strip, txt);
    b.addEventListener('click', () => { ctx.openSheet(false); startTour(ctx, T.id); });
    list.append(b);
  }
  return [list];
}
export function startTour(ctx, id) {
  const T = TOURS.find(t => t.id === id); if (!T) return;
  const chain = T.chain.filter(k => items[k]);
  // a shared link to one stop (/tour/hearing/?stop=3), read before the address is rewritten
  const asked = parse().kind === 'tour' ? parseInt(new URLSearchParams(location.search).get('stop'), 10) - 1 : NaN;
  record(href('tour', id));   // started from the panel: show (and let people share) the tour's own address
  const back = takePlace();     // reloaded for a new build mid-tour: carry on at the same stop
  const want = Number.isInteger(back?.tourStop) ? back.tourStop : asked;
  const i = Number.isInteger(want) && want > 0 && want < chain.length ? want : 0;
  tour = { ...T, chain, i };
  rememberPlace({ tourStop: i }); stopAddress(i);
  tourMoment(chain[i]);
  go(ctx, chain[i], 0, chain.slice(0, i + 1), true).then(() => tourStop(ctx));
}
function nextTourStop(ctx, back = false) {
  if (!tour) return;
  tour.i += back ? -1 : 1;
  if (tour.i < 0) { tour.i = 0; return; }
  if (tour.i >= tour.chain.length) {
    stopAddress(0); const done = tour; tour = null; stepPlay = null; undim(); panel(ctx, cur); holdMoment(null);
    ctx.caption({ kicker: t('explore.tour_complete'), title: tx(done.title), text: t('explore.you_went_whole_body_down'), close: () => ctx.caption(null) });
    return;
  }
  rememberPlace({ tourStop: tour.i }); stopAddress(tour.i);
  tourMoment(tour.chain[tour.i]);
  go(ctx, tour.chain[tour.i], back ? -1 : 1, tour.chain.slice(0, tour.i + 1), true).then(() => tourStop(ctx));
}
/** The stop of a tour goes in its address (?stop=3, counted from 1), so a teacher can link to it. */
function stopAddress(i) {
  if (parse().kind !== 'tour') return;
  const u = new URL(location.href);
  if (i > 0) u.searchParams.set('stop', String(i + 1)); else u.searchParams.delete('stop');
  if (u.href !== location.href) history.replaceState(history.state, '', u);
}
/** A story tour tells what happens at each stop (the model's own animation plays meanwhile); other tours walk its steps. */
const STORY_SEC = 14;
// a tour stop can show one moment of its model's animation (TOURS[].moment), the one its story tells
function tourMoment(id) { holdMoment(tour?.proc?.[id] ? id + ':' + tour.proc[id] : id, tour?.moment?.[id] || null); }
function tourStop(ctx) {
  tourMoment(cur.id);
  const s = tour?.story?.[cur.id];
  if (!s) return startSteps(ctx, 0);
  stepPlay = { i: 0, t: 0, n: 0, dur: STORY_SEC };
  ctx.openSheet(false);
  ctx.caption({ kicker: t('explore.tour_stop_i_n', { tour: tx(tour.title), i: tour.i + 1, n: tour.chain.length }), title: tr(cur, 'title'), text: tx(s),
    nav: { i: tour.i, n: tour.chain.length, prev: () => nextTourStop(ctx, true), next: () => nextTourStop(ctx), lastLabel: t('explore.finish') },
    close: () => { stopAddress(0); tour = null; stopSteps(ctx); panel(ctx, cur); }, closeLabel: t('explore.end_tour') });
}
function startSteps(ctx, i, manual = false) {
  if (manual && tour) { tour = null; panel(ctx, cur); }
  const steps = cur?.steps || [];
  stepPlay = { i, t: 0, n: steps.length, manual };
  const b = $('playSteps'); if (b) { b.lastChild.textContent = t('explore.stop_steps'); b.firstChild.textContent = '■'; }
  ctx.openSheet(false);
  if (steps.length) showStep(ctx, i);
  else if (tour) ctx.caption({ kicker: t('explore.tour_stop_i_n', { tour: tx(tour.title), i: tour.i + 1, n: tour.chain.length }), title: tr(cur, 'title'), text: tr(cur, 'summary'),
    nav: { i: tour.i, n: tour.chain.length, prev: () => nextTourStop(ctx, true), next: () => nextTourStop(ctx), lastLabel: t('explore.finish') }, close: () => { tour = null; stopSteps(ctx); panel(ctx, cur); }, closeLabel: t('explore.end_tour') });
}
function stopSteps(ctx) {
  const was = dimmed;
  stepPlay = null; undim(); ctx.setPhase(-1); ctx.caption(null); processStep(-1); if (!tour) holdMoment(null);
  if (model) showLabels(ctx, false);
  if (was && model?.children[0] && cur) frame(ctx, cur, model.children[0]);   // back to the whole model
  const b = $('playSteps'); if (b) { b.lastChild.textContent = t('explore.play_n_steps', { n: num(cur.steps?.length || 0) }); b.firstChild.textContent = '▶'; }
}
function showStep(ctx, i) {
  const st = cur.steps[i]; if (!st) return;
  if (stepPlay) { stepPlay.i = i; stepPlay.t = 0; }
  ctx.setPhase(i); processStep(i);
  const n = cur.steps.length;
  ctx.caption({
    kicker: tour ? t('explore.tour_stop_i_n_step', { tour: tx(tour.title), i: tour.i + 1, n: tour.chain.length, j: i + 1, m: n }) : t('explore.how_works_step_j_m', { j: i + 1, m: n }),
    title: tx(st[0]), text: tx(st[1]),
    nav: { i, n, prev: () => showStep(ctx, i - 1), next: () => (i < n - 1 ? showStep(ctx, i + 1) : tour ? nextTourStop(ctx) : stopSteps(ctx)), lastLabel: t(tour ? (tour.i < tour.chain.length - 1 ? 'explore.next_stop' : 'explore.finish') : 'common.done') },
    close: () => { if (tour) { tour = null; stopSteps(ctx); panel(ctx, cur); } else stopSteps(ctx); }, closeLabel: t(tour ? 'explore.end_tour' : 'explore.stop_steps'),
  });
  dimTo(ctx, st[2], tx(st[0]));
}
function partText(o) {
  let x = o, out = '';
  while (x && x !== model) {
    out += ' ' + (x.name || '') + ' ' + (x.userData?.label || '');
    const p = cur.parts?.find(p => (p.name || p) === x.name); if (p?.text) out += ' ' + p.text;
    x = x.parent;
  }
  return out;
}
function dimTo(ctx, rx, title) {
  const was = dimmed;
  clearPick(); undim(); solo = null;
  ctx.clearLabels();
  const whole = () => { if (model) showLabels(ctx, false); if (was && model?.children[0]) frame(ctx, cur, model.children[0]); };
  if (!rx || !model) { whole(); return; }
  const hits = [], rest = [];
  model.traverse(o => { if ((o.isMesh || o.isPoints) && !o.userData.keep) (rx.test(partText(o)) ? hits : rest).push(o); });
  if (!hits.length) { whole(); return; }
  ghost(hits, rest, rest.length > 40 ? 0.05 : 0.1, null, 0.45, 0.55);   // many overlapping ghosts add up to a haze; a part glows in its own colour and a glassy one is made half solid (the flow lines stay drawn on top)
  contextFade(0.35);
  const b = new THREE.Box3(); hits.forEach(o => b.expandByObject(o));
  const c = new THREE.Vector3(); b.getCenter(c);
  ctx.label(title, c, null, { cls: 'pick' });
  frameHits(ctx, b);
}
/** Moves the camera onto a step's parts (keeping the angle the reader chose), or back to the whole model when they fill most of it. */
function frameHits(ctx, b) {
  const wrap = model?.children[0]; if (!wrap || !ctx.orbit) return;
  const all = modelBox(wrap), sz = b.getSize(new THREE.Vector3()), ms = all.getSize(new THREE.Vector3());
  if (sz.length() > ms.length() * 0.6) { frame(ctx, cur, wrap); return; }
  const c = b.getCenter(new THREE.Vector3());
  const d = ctx.camera.position.clone().sub(ctx.orbit.target);
  if (d.lengthSq() < 1e-12) d.set(0.45, 0.25, 1);
  d.normalize();
  const fit = [Math.max(Math.max(sz.x, sz.z) * 2.2, Math.max(ms.x, ms.z) * 0.5), Math.max(sz.y * 2.2, ms.y * 0.5)];
  c.y -= fit[1] * 0.12;   // the parts sit a little above the middle, clear of the step card
  ctx.view(c.clone().add(d).toArray(), c.toArray(), false, fit);
}
/** Fade `rest` to a ghost and tint `hits` (restored by undim). */
function ghost(hits, rest, fade = 0.12, tint = 0x2a4f9a, glow = 0.6, solid = 0) {
  dimmed = true;
  for (const o of rest) {
    const m = o.material; if (!m) continue;
    m.userData.dim0 ??= { op: m.opacity, tr: m.transparent, dw: m.depthWrite };
    m.opacity = Math.min(m.opacity, fade); m.transparent = true; m.depthWrite = false;
  }
  for (const o of hits) {
    const m = o.material; if (!m) continue;
    if (solid && m.opacity < solid) {   // a clear part (the lens, a cavity) must not vanish when it is the one shown
      m.userData.dim0 ??= { op: m.opacity, tr: m.transparent, dw: m.depthWrite };
      m.opacity = solid;
    }
    if (!m.emissive) continue;
    m.userData.em1 ??= m.emissive.clone();
    if (tint == null) {   // glow in its own colour, so an artery stays red; a pale part (brain, bone) is deepened to stand out
      m.userData.col1 ??= m.color.clone();
      const hsl = {}; m.userData.col1.getHSL(hsl);
      m.color.setHSL(hsl.h, Math.max(hsl.s, 0.55), Math.min(hsl.l, 0.42));
      m.emissive.copy(m.color);
    } else m.emissive.set(tint);
    m.emissiveIntensity = glow;
  }
}
/** Dims the see-through body around an organ (k = share of its usual strength). */
function contextFade(k) {
  model?.traverse(o => { if (o.userData.context) setFade(o, k); });
}
function undim() {
  if (!model) return;
  contextFade(1);
  model.traverse(o => {
    const m = o.material; if (!m) return;
    if (m.userData.dim0) { m.opacity = m.userData.dim0.op; m.transparent = m.userData.dim0.tr; m.depthWrite = m.userData.dim0.dw; delete m.userData.dim0; }
    if (m.userData.em1) { m.emissive.copy(m.userData.em1); m.emissiveIntensity = 1; delete m.userData.em1; }
    if (m.userData.col1) { m.color.copy(m.userData.col1); delete m.userData.col1; }
  });
  dimmed = false;
}
// The electron cloud is pale dots made for the dark stage; on the light stage they are darkened to stay visible.
let cloudMat = null;
function cloudTheme() {
  if (!cloudMat) return;
  const light = document.documentElement.dataset.theme === 'light';
  cloudMat.color.setScalar(light ? 0.5 : 1); cloudMat.opacity = light ? 0.85 : 0.6;
}
addEventListener('hb:theme', cloudTheme);
/** The item's own labels on the model, in the reader's language. */
function showLabels(ctx, clear = true) {
  if (clear) ctx.clearLabels();
  const some = a => (a?.length ? a : null);
  pinned = [];
  for (const L of some(cur?.labels) || some(model?.children[0]?.children[0]?.userData.labels) || organLabels() || []) {
    const lb = ctx.label(tx(L.text), L.pos, L.obj || model.children[0]);
    if (L.obj) pinned.push(lb);
  }
}
/** Labels pinned to a part follow it. When an animation swaps a part for a skinned copy (the arm and leg bend that
 *  way), the label rides the copy's nearest vertex; for any other hidden part it stays where it is, on the model. */
let pinned = [];
function keepPinned() {
  const wrap = model?.children[0]; if (!wrap || !pinned.length) return;
  for (const L of pinned) {
    if (L.vi != null) {                                            // riding a skinned copy
      if (L.obj.parent) { L.obj.getVertexPosition(L.vi, L.pos); continue; }
      L.obj = L.home[0]; L.pos.copy(L.home[1]); L.vi = null;       // the animation ended: back on the real part
    }
    if (!L.obj || L.obj === wrap || L.obj.visible !== false) continue;
    const sk = L.obj.skinCopy;
    if (sk?.parent) {
      const P = sk.geometry.attributes.position, v = new THREE.Vector3(); let best = Infinity;
      for (let i = 0; i < P.count; i += 3) { const d = v.fromBufferAttribute(P, i).distanceToSquared(L.pos); if (d < best) { best = d; L.vi = i; } }
      L.home = [L.obj, L.pos.clone()]; L.obj = sk; sk.getVertexPosition(L.vi, L.pos); continue;
    }
    L.obj.updateWorldMatrix(true, false);
    L.pos.copy(wrap.worldToLocal(L.obj.localToWorld(L.pos.clone()))); L.obj = wrap;
  }
}
/** A scanned organ's key labels, placed at the middle of the parts each one names (worked out once per model). */
function organLabels() {
  const keys = ORGAN_LABELS[cur?.id], wrap = model?.children[0];
  if (!keys || !wrap || !scanned(cur)) return null;
  if (wrap.userData.organLabels) return wrap.userData.organLabels;
  byPart ??= new Map(partsIndex.map(p => [p.name, p]));
  const boxes = keys.map(() => new THREE.Box3()), anchor = keys.map(() => null), vol = keys.map(() => 0);
  wrap.updateWorldMatrix(true, true);
  wrap.traverse(o => {
    if (!o.isMesh || o.userData.keep) return;
    let p = null;
    for (let x = o; x && x !== wrap && !p; x = x.parent) p = byPart.get(x.name) || byPart.get(x.userData?.name);
    if (!p) return;
    keys.forEach((k, i) => {
      if (!k.rx.test(p.label)) return;
      const b = new THREE.Box3().setFromObject(o), sz = b.getSize(new THREE.Vector3()), v = sz.x * sz.y * sz.z;
      boxes[i].union(b);
      if (v >= vol[i]) { vol[i] = v; anchor[i] = o; }   // the biggest matching part carries the label, so it moves with it
    });
  });
  return (wrap.userData.organLabels = keys.flatMap((k, i) => boxes[i].isEmpty() ? [] : [{ text: k.text, obj: anchor[i],
    pos: anchor[i].worldToLocal(boxes[i].getCenter(new THREE.Vector3())).toArray() }]));
}
function el(tag, cls = '', text = '') { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }

function bodyControls(ctx) {
  const list = el('div', 'syslist');
  for (const s of anatomy?.systems || []) {
    const on = sysVisible[s.id] ?? defaultOn(s.id);
    const b = el('button', 'sys'); b.type = 'button'; b.setAttribute('aria-pressed', String(on)); b.dataset.sys = s.id;
    b.append(el('span', 'sw'), el('b', '', tx(s.title)), el('small', '', tx(s.summary || '')));
    b.addEventListener('click', () => {
      setSystem(ctx, s.id, !(sysVisible[s.id] ?? defaultOn(s.id)));
    });
    list.append(b);
  }
  return [el('h3', 'xhead', t('explore.show_hide_each_system')), list, el('h3', 'xhead', t('explore.find_part')), searchBox(ctx)];
}
function searchBox(ctx, only = null) {
  const wrap = el('div', 'search');
  const inp = el('input'); inp.type = 'search'; inp.placeholder = t('explore.try_femur_aorta_mitral_valve');
  inp.setAttribute('aria-label', t('explore.find_body_part'));
  const res = el('div', 'results');
  inp.addEventListener('input', () => {
    const q = inp.value.trim().toLowerCase(); res.replaceChildren();
    if (q.length < 2) return;
    const set = only ? new Set(only) : null;
    const hits = partsIndex.filter(p => (!set || set.has(p.name)) && p.label.toLowerCase().includes(q)).slice(0, 12);
    for (const p of hits) {
      const b = el('button', 'hit'); b.type = 'button'; b.append(inEnglish(el('span', '', p.label)));
      b.append(el('small', '', ' ' + p.system));
      b.addEventListener('click', async () => {
        if (cur.level === 'body' && !(sysVisible[p.system] ?? defaultOn(p.system))) await setSystem(ctx, p.system, true);
        highlight(ctx, p.name, true); ctx.openSheet(false);
      });
      res.append(b);
    }
  });
  wrap.append(inp, res);
  return wrap;
}

function meshesNamed(name) {
  const out = [];
  model?.traverse(o => {
    if (!o.isMesh) return;
    let x = o;
    while (x && x !== model) { if (x.name === name || x.userData?.name === name) { out.push(o); return; } x = x.parent; }
  });
  return out;
}
function labelOf(o) {
  let x = o;
  while (x && x !== model) {
    if (x.userData?.label) return x.userData.label;
    const p = cur.parts?.find(p => (p.name || p) === x.name);
    if (p) return p.text ? tx(p.text) : p.name;   // a raw name stays in English
    x = x.parent;
  }
  return null;
}
function highlight(ctx, name, focus = false) {
  clearPick();
  const ms = meshesNamed(name);
  if (!ms.length) return;
  picked = ms;
  for (const m of ms) { m.userData.em0 = m.material.emissive?.clone(); m.material.emissive?.set(0x3a6dff); m.material.emissiveIntensity = 0.9; }
  const b = new THREE.Box3(); ms.forEach(m => b.expandByObject(m));
  const c = new THREE.Vector3(); b.getCenter(c);
  ctx.clearLabels();
  showLabels(ctx, false);
  const name2 = labelOf(ms[0]) || name, en = !cur.parts?.find(p => (p.name || p) === name)?.text;
  inEnglish(ctx.label(name2, c, null, { cls: 'pick' }).span, en);
  ctx.caption({ kicker: tr(cur, 'title'), title: name2, titleEn: en, close: () => module.pick(null, ctx), closeLabel: t('explore.clear_selection') });
  if (focus) {
    const s = new THREE.Vector3(); b.getSize(s);
    const d = ctx.camera.position.clone().sub(ctx.orbit.target).normalize();
    const r = Math.max(s.length(), 0.12) * 1.6;
    ctx.view(c.clone().add(d.multiplyScalar(r)).toArray(), c.toArray());
  }
}
// ------------------------------------------------------------ parts, one at a time
// Every model has a Parts tab. Picking a part there or on the model shows it on its own: the rest fades
// to a ghost, the model's animation keeps running, and ‹ › step through the parts in order.
// Scanned organs have up to ~160 distinct parts, so they are grouped by kind; the first group that matches wins.
const GROUPS = [
  ['valves', N_('explore.group_valves'), l => /valve|leaflet|cusp|papillary/i.test(l)],
  ['chambers', N_('explore.group_chambers'), l => /atrium|cavity of|wall of/i.test(l)],
  ['nerves', N_('explore.group_nerves'), l => /nerve|optic tract|chiasm/i.test(l)],
  ['ligaments', N_('explore.group_ligaments'), l => /ligament|membrane|retinaculum|conus elasticus|tendon|tract\b/i.test(l)],
  ['muscles', N_('explore.group_muscles'), (l, s) => s === 'muscles' || /flexor|extensor|abductor|adductor|crico-arytenoid|thyro-arytenoid|arytenoid$|vocalis|aryepiglotticus/i.test(l)],
  ['cortex', N_('explore.group_cortex'), (l, s) => s === 'nervous' && /gyrus|lobe\b|lobule|insula/i.test(l)],
  ['fluid', N_('explore.group_fluid'), (l, s) => s === 'nervous' && /ventricle|aqueduct|central canal|foramen|choroid plexus/i.test(l)],
  ['cartilage', N_('explore.group_cartilage'), l => /cartilage|epiglottis/i.test(l)],
  ['teeth', N_('explore.group_teeth'), l => /tooth/i.test(l)],
  ['bones', N_('explore.group_bones'), (l, s) => s === 'skeleton' || /\bbone\b|phalanx|vomer|ethmoid|mandible|maxilla/i.test(l)],
  ['veins', N_('explore.group_veins'), (l, s) => s === 'veins' || /\bveins?\b|venous|vena cava|coronary sinus/i.test(l)],
  ['arteries', N_('explore.group_arteries'), (l, s) => s === 'arteries' || /arter|aorta|pulmonary trunk|\barch\b|\bbranch\b|\btrunk\b/i.test(l)],
  ['airways', N_('explore.group_airways'), l => /trachea|bronch/i.test(l)],
  ['ducts', N_('explore.group_ducts'), l => /\bduct|biliary|\bureter\b|urethra|canalicul|lacrimal (sac|lake)/i.test(l)],
];
const MAIN = N_('explore.group_structures');
let partList = [], solo = null, byPart = null;
const sortKey = l => l.replace(/^(left|right) /i, '').toLowerCase();
/** The model's parts as [{ label, names: Set, group }]: one entry per distinct name, grouped and sorted. */
function buildPartList(it) {
  if (it.level === 'body' || !it.parts?.length) return [];
  if (!scanned(it)) return it.parts.map(p => ({ label: p.text ? tx(p.text) : p.label || p.name || p, en: !p.text, names: new Set([p.name || p]), group: null }));
  byPart ??= new Map(partsIndex.map(p => [p.name, p]));
  const m = new Map();
  for (const n of it.parts) {
    const p = byPart.get(n); if (!p) continue;
    if (!m.has(p.label)) m.set(p.label, { label: p.label, en: true, names: new Set(), group: (GROUPS.find(g => g[2](p.label, p.system)) || [null, MAIN])[1] });
    m.get(p.label).names.add(n);
  }
  const order = [MAIN, ...GROUPS.map(g => g[1])];
  return [...m.values()].sort((a, b) => order.indexOf(a.group) - order.indexOf(b.group) || sortKey(a.label).localeCompare(sortKey(b.label)) || a.label.localeCompare(b.label));
}
function partsTab(ctx) {
  if (!partList.length) return [];
  const intro = el('p', 'parts-intro', t('explore.parts_intro'));
  const lists = el('div', 'partgroups');
  let head, row = null;   // undefined, so the first part always opens a section (ungrouped parts have group null)
  partList.forEach((e, i) => {
    if (e.group !== head) {
      head = e.group;
      const sec = el('section', 'partgroup');
      if (head) sec.append(el('h3', 'xhead', t(head) + ' · ' + num(partList.filter(x => x.group === head).length)));
      row = el('div', 'chips'); sec.append(row); lists.append(sec);
    }
    const b = inEnglish(el('button', 'chip', e.label), e.en); b.type = 'button'; b.dataset.i = i; b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => { ctx.openSheet(false); showPart(ctx, i); });
    row.append(b);
  });
  const out = [intro];
  if (partList.length >= 4) {   // name the highlighted part: four choices, ten questions
    const qb = el('button', 'btn ghost quiz-start', t('explore.quiz_start', { n: num(Math.min(QUIZ_LEN, partList.length)) })); qb.type = 'button';
    qb.addEventListener('click', () => startQuiz(ctx));
    out.push(qb);
  }
  if (partList.length > 12) {   // long lists get a filter
    const inp = el('input'); inp.type = 'search'; inp.placeholder = t('explore.filter_parts'); inp.setAttribute('aria-label', t('explore.filter_parts'));
    inp.className = 'partfilter';
    inp.addEventListener('input', () => {
      const q = inp.value.trim().toLowerCase();
      for (const sec of lists.children) {
        let any = false;
        for (const b of sec.querySelectorAll('.chip')) { const on = !q || b.textContent.toLowerCase().includes(q); b.hidden = !on; any ||= on; }
        sec.hidden = !any;
      }
    });
    const sb = el('div', 'search'); sb.append(inp); out.push(sb);
  }
  out.push(lists);
  return out;
}
/** Show part i on its own (the animation keeps running). */
function showPart(ctx, i) {
  const e = partList[i];
  const c = soloView(ctx, i); if (!c) return;
  inEnglish(ctx.label(e.label, c, null, { cls: 'pick' }).span, e.en);
  const n = partList.length;
  const size = real && cur.level !== 'atom' ? sizeLine(realDims(soloHits, real.obj, real.scale), real.scale, e.label, cur.level) : '';
  const extra = size ? Object.assign(document.createElement('p'), { className: 'cap-size', textContent: size }) : null;
  ctx.caption({
    kicker: [tr(cur, 'title'), e.group && t(e.group)].filter(Boolean).join(' · '),
    title: e.label, titleEn: e.en, text: t('explore.part_i_of_n', { i: num(i + 1), n: num(n) }), extra,
    nav: { i, n, prev: () => showPart(ctx, i - 1), next: () => (i < n - 1 ? showPart(ctx, i + 1) : endSolo(ctx)), lastLabel: t('explore.show_all') },
    close: () => endSolo(ctx), closeLabel: t('explore.show_all'),
  });
  for (const btn of document.querySelectorAll('.partgroups .chip')) btn.setAttribute('aria-pressed', String(+btn.dataset.i === i));
  partAddress([...e.names][0]);
}
/** Part i on its own: the rest ghosted, the camera brought to it. Returns its centre, or null. */
function soloView(ctx, i, lift = 0) {   // lift: raise the part by this share of the view, above a tall card
  const e = partList[i]; if (!e || !model) return null;
  clearPick(); undim(); ctx.clearLabels();
  const hits = [], rest = [];
  const flow = [];   // the animation's particles: kept, but dimmed so the part stands out
  model.traverse(o => {
    if (!(o.isMesh || o.isPoints)) return;
    if (o.userData.keep || o.isInstancedMesh) { flow.push(o); return; }
    let x = o, on = false;
    while (x && x !== model) { if (e.names.has(x.name) || e.names.has(x.userData?.name)) { on = true; break; } x = x.parent; }
    (on ? hits : rest).push(o);
  });
  if (!hits.length) return null;
  solo = i; soloHits = hits;
  ghost(hits, rest, rest.length > 40 ? 0.025 : 0.07, 0x3a6dff, 0.45, 0.7);   // many overlapping ghosts add up to a haze
  ghost([], flow, 0.3);
  const b = new THREE.Box3(); hits.forEach(o => b.expandByObject(o));
  const c = new THREE.Vector3(), sz = new THREE.Vector3(); b.getCenter(c); b.getSize(sz);
  // bring it closer, but never so close that the rest of the model is lost
  const all = b.clone(); rest.forEach(o => all.expandByObject(o));   // the model's own parts, not the animation's rays and particles
  const ms = all.getSize(new THREE.Vector3());
  const d = ctx.camera.position.clone().sub(ctx.orbit.target);
  if (d.lengthSq() < 1e-12) d.set(0.45, 0.25, 1);   // the camera has not been placed yet
  d.normalize();
  const fit = [Math.max(Math.max(sz.x, sz.z) * 1.8, Math.max(ms.x, ms.z) * 0.4), Math.max(sz.y * 1.8, ms.y * 0.4)];
  const aim = c.clone(); aim.y -= fit[1] * lift;
  ctx.view(aim.clone().add(d).toArray(), aim.toArray(), false, fit);
  return c;
}

// ---------- self-test: a part is highlighted, the reader names it from four
const QUIZ_LEN = 10;
let quiz = null;   // {qs: [{i, choices}], k, score, answered}
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
/** Parts that can be shown on their own, each with three wrong answers: from its own group first, so they are hard to tell apart. */
function quizQuestions() {
  // the bigger parts: the ones a learner should know first, and that can be seen when highlighted
  const size = partList.map((e, i) => partSize(i));
  const ok = partList.map((e, i) => i).filter(i => size[i] > 0).sort((a, b) => size[b] - size[a]);
  const pool = ok.slice(0, Math.max(QUIZ_LEN, Math.min(ok.length, 24)));
  const pick = shuffle([...pool]).slice(0, QUIZ_LEN);
  return pick.map(i => {
    const e = partList[i];
    const same = shuffle(pool.filter(j => j !== i && partList[j].group === e.group));
    const other = [...shuffle(pool.filter(j => j !== i && partList[j].group !== e.group)), ...shuffle(ok.filter(j => !pool.includes(j)))];
    const wrong = [...same, ...other].filter((j, k, a) => a.findIndex(x => partList[x].label === partList[j].label) === k).slice(0, 3);
    return { i, choices: shuffle([i, ...wrong]) };
  });
}
/** How big part i is (its box's diagonal), 0 if it has nothing to show. */
function partSize(i) {
  const e = partList[i], b = new THREE.Box3();
  model?.traverse(o => { if ((o.isMesh || o.isPoints) && !o.userData.keep) for (let x = o; x && x !== model; x = x.parent) if (e.names.has(x.name) || e.names.has(x.userData?.name)) { b.expandByObject(o); break; } });
  return b.isEmpty() ? 0 : b.getSize(new THREE.Vector3()).length();
}
function startQuiz(ctx) {
  const qs = quizQuestions(); if (qs.length < 2) return;
  quiz = { qs, k: 0, score: 0, answered: false };
  ctx.openSheet(false);
  addEventListener('keydown', quizKeys);
  askQuiz(ctx);
}
function endQuiz(ctx) {
  if (!quiz) return;
  quiz = null; removeEventListener('keydown', quizKeys);
  if (solo == null) solo = -1;
  endSolo(ctx);   // back to the whole model, and to the walkthrough if one was playing
}
/** 1–4 answer; Enter on "Next" is the button's own. */
function quizKeys(e) {
  if (!quiz || quiz.answered || e.metaKey || e.ctrlKey || e.altKey) return;
  const n = +e.key; if (!(n >= 1 && n <= 4)) return;
  const b = document.querySelectorAll('#caption .qz-choice')[n - 1];
  if (b) { e.preventDefault(); b.click(); }
}
function askQuiz(ctx) {
  const q = quiz.qs[quiz.k];
  quiz.answered = false;
  if (!soloView(ctx, q.i, 0.3)) { quiz.k++; return quiz.k < quiz.qs.length ? askQuiz(ctx) : quizDone(ctx); }
  const box = el('div', 'qz-choices'); box.setAttribute('role', 'group'); box.setAttribute('aria-label', t('explore.quiz_question'));
  const btns = q.choices.map((j, k) => {
    const b = el('button', 'qz-choice'); b.type = 'button';
    b.append(el('span', 'qz-k', num(k + 1)), inEnglish(el('span', '', partList[j].label), partList[j].en));
    b.addEventListener('click', () => answerQuiz(ctx, j, btns, q));
    return b;
  });
  box.append(...btns);
  ctx.caption({
    kicker: t('explore.quiz_kicker', { i: num(quiz.k + 1), n: num(quiz.qs.length), score: num(quiz.score) }),
    title: t('explore.quiz_question'), extra: box,
    close: () => endQuiz(ctx), closeLabel: t('explore.quiz_end'),
  });
  btns[0].focus({ preventScroll: true });
}
function answerQuiz(ctx, j, btns, q) {
  if (quiz.answered) return;
  quiz.answered = true;
  const right = j === q.i;
  if (right) quiz.score++;
  btns.forEach((b, k) => {
    b.disabled = true;
    if (q.choices[k] === q.i) b.classList.add('right');
    else if (q.choices[k] === j) b.classList.add('wrong');
  });
  const e = partList[q.i];
  const c = new THREE.Vector3(); const bx = new THREE.Box3();
  model.traverse(o => { if ((o.isMesh || o.isPoints) && !o.userData.keep) for (let x = o; x && x !== model; x = x.parent) if (e.names.has(x.name)) { bx.expandByObject(o); break; } });
  if (!bx.isEmpty()) inEnglish(ctx.label(e.label, bx.getCenter(c), null, { cls: 'pick' }).span, e.en);
  const last = quiz.k >= quiz.qs.length - 1;
  const box = btns[0].parentElement;
  const say = el('p', 'qz-say ' + (right ? 'ok' : 'no'));
  if (right) say.textContent = t('explore.quiz_right');
  else if (e.en) say.append(...tEnglish(N_('explore.quiz_wrong'), {}, 'name', e.label)); else say.textContent = t('explore.quiz_wrong', { name: e.label });
  say.setAttribute('role', 'status');
  const next = el('button', 'btn primary qz-next', last ? t('explore.quiz_see_score') : t('explore.quiz_next')); next.type = 'button';
  next.addEventListener('click', () => { quiz.k++; last ? quizDone(ctx) : askQuiz(ctx); });
  box.after(say, next);
  next.focus({ preventScroll: true });
}
function quizDone(ctx) {
  const { score, qs } = quiz, n = qs.length;
  quiz.answered = true;
  solo = -1; undim(); ctx.clearLabels();   // still held: a walkthrough waits until the test is closed
  if (model) frame(ctx, cur, model.children[0]);
  const r = score / n;
  const row = el('div', 'qz-end');
  const again = el('button', 'btn primary', t('explore.quiz_again')); again.type = 'button';
  again.addEventListener('click', () => { removeEventListener('keydown', quizKeys); quiz = null; startQuiz(ctx); });
  const done = el('button', 'btn ghost', t('explore.quiz_finish')); done.type = 'button';
  done.addEventListener('click', () => endQuiz(ctx));
  row.append(again, done);
  ctx.caption({
    kicker: t('explore.quiz_title') + ' · ' + tr(cur, 'title'),
    title: t('explore.quiz_score', { score: num(score), n: num(n) }),
    text: t(r === 1 ? 'explore.quiz_all' : r >= 0.7 ? 'explore.quiz_good' : r >= 0.4 ? 'explore.quiz_ok' : 'explore.quiz_low'),
    extra: row, close: () => endQuiz(ctx), closeLabel: t('explore.quiz_finish'),
  });
  again.focus({ preventScroll: true });
}
/** The part shown on its own goes in the address (?part=…), so it can be shared; not during a tour. */
function partAddress(name) {
  if (tour || parse().kind !== 'explore') return;
  const u = new URL(location.href);
  if (name) u.searchParams.set('part', name); else u.searchParams.delete('part');
  if (u.href !== location.href) history.replaceState(history.state, '', u);
}
/** Back to the whole model, and to whatever was playing. */
function endSolo(ctx) {
  if (solo == null) return;
  solo = null; undim(); ctx.clearLabels(); partAddress(null);
  for (const btn of document.querySelectorAll('.partgroups .chip[aria-pressed=true]')) btn.setAttribute('aria-pressed', 'false');
  if (model) frame(ctx, cur, model.children[0]);
  if (stepPlay?.n) showStep(ctx, stepPlay.i);
  else if (stepPlay && tour) tourStop(ctx);
  else { ctx.caption(null); showLabels(ctx, false); }
}
function clearPick() {
  for (const m of picked || []) { if (m.userData.em0) m.material.emissive.copy(m.userData.em0); m.material.emissiveIntensity = 1; }
  picked = null;
}

// ------------------------------------------------------------ measuring
/** Turn the measuring tool on or off: on, clicks put points on the model instead of picking parts. */
function setMeasuring(ctx, on) {
  if (measuring === on) return;
  measuring = on;
  document.getElementById('measureBtn')?.setAttribute('aria-pressed', String(on));
  document.getElementById('stage')?.classList.toggle('measuring', on);
  if (on) {
    if (solo != null) endSolo(ctx);
    if (real && model) ruler = makeMeasure(ctx, real.obj, real.scale);
    measureCaption(ctx);
  } else {
    ruler?.dispose(); ruler = null;
    if (ctx.alive?.() !== false) ctx.caption(null);
  }
}
function measureCaption(ctx, text = t('measure.how')) {
  ctx.caption({ kicker: tr(cur, 'title'), title: t('measure.title'), text, close: () => setMeasuring(ctx, false), closeLabel: t('measure.done') });
}
function measureAt(ctx, ray) {
  if (!ray || !model || !ruler) return;
  const hit = ray.intersectObject(model, true).find(h => {
    if (!h.object.visible || !(h.object.isMesh) || h.object.isInstancedMesh) return false;
    for (let x = h.object; x; x = x.parent) if (x.userData.context || x.userData.keep) return false;   // the glass body and the animation's particles
    const m = h.object.material; return !m || [].concat(m).some(mt => mt.visible !== false && mt.opacity > 0.04);
  });
  if (!hit) return;
  measureCaption(ctx, ruler.add(hit.point));
}

// ------------------------------------------------------------ module API
const module = {
  async init(ctx) {
    THREE = ctx.THREE;
    model = null; outgoing = null; stack = []; cur = null;
    ctx.info({ tag: t('common.explore'), title: t('explore.whole_body_atoms'), lead: t('explore.loading_real_anatomy') });
    ({ items, anatomy, thumbs } = await loadCatalog());
    const bb = document.getElementById('bodyBtn');
    if (bb) { bb.setAttribute('aria-pressed', String(bodyOn)); bb.onclick = () => setBodyContext(!bodyOn); }
    const sh = document.getElementById('shareBtn');
    if (sh) sh.onclick = () => shareMoment(ctx);
    const sn = document.getElementById('snapBtn');
    if (sn) sn.onclick = async () => (await import('../snapshot.js')).openSnapshot(ctx, sn, () => snapInfo());
    const mb = document.getElementById('measureBtn');
    if (mb) { mb.setAttribute('aria-pressed', 'false'); mb.onclick = () => setMeasuring(ctx, !measuring); }
    const r = parse();
    if (r.kind === 'tour') startTour(ctx, r.id); else await go(ctx, idFromHash() || 'body', 0);
  },
  update(t, dt, ctx, rdt) {
    updateScaleBar(ctx, model && real?.obj, real?.scale);
    if (!model) return;
    ruler?.update();
    // zoom transition
    if (tween < 1) {
      tween = Math.min(1, tween + rdt * 1.4);
      const e = smooth(tween), dir = model.userData.dir || 1;
      const sc = dir > 0 ? 0.15 + 0.85 * e : 4 - 3 * e;
      model.scale.setScalar(sc);
      // every swell and shrink happens about the point the camera frames on the organ (z.aim), so it stays put
      const z = model.userData.zoom;
      if (z && cur.level === 'body') model.position.copy(z.aim).addScaledVector(z.q, -sc).multiplyScalar(1 - e);   // the body comes back: the organ's place slides home
      else if (z) model.position.copy(z.aim).multiplyScalar(1 - sc);
      setFade(model, e);
      if (outgoing) {
        const so = dir > 0 ? 1 + 5 * e : 1 - 0.85 * e;
        outgoing.g.scale.setScalar(so);
        const oz = outgoing.zoom;
        if (oz && cur.level !== 'body') outgoing.g.position.copy(oz.aim).addScaledVector(oz.q, -so);   // the body going: it swells about the organ
        else if (oz) outgoing.g.position.copy(oz.aim).multiplyScalar(1 - so);
        setFade(outgoing.g, 1 - e);
        if (tween >= 1) { ctx.root.remove(outgoing.g); outgoing = null; }
      }
      if (tween >= 1) {
        setFade(model, 1);
        const st = stepPlay?.n && cur.steps?.[stepPlay.i];   // the fade-in resets opacity: re-apply the step's highlight (not on a story stop)
        if (st) dimTo(ctx, st[2], st[0]);
      }
    }
    if (stepPlay && tween >= 1 && solo == null) {   // paused while a part is shown on its own
      stepPlay.t += dt;
      const dur = stepPlay.dur || (stepPlay.n ? STEP_SEC : 6);
      if (stepPlay.t > dur) {
        stepPlay.t = 0;
        if (stepPlay.n && stepPlay.i < stepPlay.n - 1) showStep(ctx, ++stepPlay.i);
        else if (tour) nextTourStop(ctx);
        else stopSteps(ctx);
      }
    }
    updateProcess(dt, ctx.state.speed);
    keepPinned();
    const w = model.children[0];
    if (!w) return;
    if (anim === 'spin' && dt && !(stepPlay && dimmed) && solo == null) w.rotation.y += dt * 0.15;
    if (anim === 'beat') { const k = 1 + 0.04 * Math.max(0, Math.sin(t * 7.5)) ** 3; w.scale.setScalar(w.userData.s0 ??= w.scale.x); w.scale.multiplyScalar(k); }
    if (anim === 'flow' && dt) w.rotation.y += dt * 0.05;
    if (atomPts && cur?.level === 'atom' && tween >= 1) atomPts.material.opacity = 0.55 + 0.08 * Math.sin(t * 2);
  },
  route(ctx) {
    const r = parse();
    if (r.kind === 'tour') return startTour(ctx, r.id);
    const id = idFromHash() || 'body';
    if (id === cur?.id) { if (/[?&](step|part|t|cam|m)=/.test(location.search)) go(ctx, id, 0, stack.slice()); return; }   // another view of the same model
    const i = stack.indexOf(id);
    if (i >= 0) go(ctx, id, -1, stack.slice(0, i + 1)); else go(ctx, id, stack.length && items[stack.at(-1)]?.children.includes(id) ? 1 : 0);
  },
  pick(obj, ctx, ray) {
    if (quiz) return;   // the self-test asks for a name, not a click
    if (measuring) { measureAt(ctx, ray); return; }
    if (!obj || !cur) { if (solo != null) return endSolo(ctx); clearPick(); ctx.clearLabels(); if (cur && model) showLabels(ctx, false); if (!stepPlay) ctx.caption(null); return; }
    let x = obj, name = null;
    while (x && x !== model) {
      if (x.userData?.label || cur.parts?.some(p => (p.name || p) === x.name)) { name = x.name; break; }
      x = x.parent;
    }
    if (!name) return;
    const i = partList.findIndex(e => e.names.has(name));
    if (i >= 0) showPart(ctx, i); else highlight(ctx, name);
  },
  xray(on, ctx) {
    model?.traverse(o => {
      if (!o.isMesh || o.userData.keep) return;
      const m = o.material;
      if (m.userData.op0 === undefined) { m.userData.op0 = m.opacity; m.userData.tr0 = m.transparent; }
      m.userData.xray = on;
      m.opacity = on ? Math.min(m.userData.op0, 0.35) : m.userData.op0; m.transparent = on || m.userData.tr0; m.depthWrite = !on && !m.userData.tr0;
    });
  },
  dispose(ctx) { setMeasuring(ctx, false); ruler?.dispose(); ruler = null; real = null; updateScaleBar(ctx, null); if (quiz) { quiz = null; removeEventListener('keydown', quizKeys); } hintEl?.remove(); hintEl = null; stopProcess(); solo = null; partList = []; tour = null; stepPlay = null; model = null; outgoing = null; atomPts = null; picked = null; },
};
export default module;
