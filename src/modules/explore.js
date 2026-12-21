// Explore: one continuous zoom from the real whole body (BodyParts3D) down through organs, tissues,
// cells and molecules (PDB coordinates) to single atoms with their electron clouds.
import { smooth } from '../lib.js';
import { loadCatalog, LEVEL_NAME, ELEMENTS, TOURS, sizeText, tr, trFacts, shortTitle } from '../data.js';
import { t, N_, num } from '../i18n/index.js';
import { href, parse, record } from '../router.js';
import { hasProcess, startProcess, stopProcess, updateProcess, processStep } from '../processes/index.js';

let THREE;
const $ = id => document.getElementById(id);
let items = {}, thumbs = {}, cur = null, stack = [], anatomy = null, model = null, outgoing = null, tween = 0;
let partsIndex = [], sysVisible = {}, picked = null, atomPts = null, anim = 'spin';


// ------------------------------------------------------------ model building
function prepMaterials(root) {
  root.traverse(o => {
    if (!o.isMesh) return;
    o.material.envMapIntensity = 0.9;
  });
}
function normalise(obj, target = 2) {
  const b = new THREE.Box3().setFromObject(obj), s = new THREE.Vector3(), c = new THREE.Vector3();
  b.getSize(s); b.getCenter(c);
  const k = target / Math.max(s.x, s.y, s.z, 1e-6);
  const wrap = new THREE.Group(); obj.position.sub(c); wrap.add(obj); wrap.scale.setScalar(k);
  return { wrap, size: s.multiplyScalar(k) };
}

async function buildBody(ctx) {
  const g = new THREE.Group();
  const systems = anatomy?.systems || [];
  const loads = systems.map(async s => {
    const m = await ctx.load(s.file.replace('.glb', ''));
    m.userData.system = s.id;
    m.visible = sysVisible[s.id] ?? defaultOn(s.id);
    g.add(m); return m;
  });
  await Promise.all(loads);
  for (const m of g.children) styleSystem(m);
  return g;
}
const defaultOn = s => ['skeleton', 'heart', 'respiratory', 'digestive', 'urinary', 'nervous', 'arteries', 'veins', 'lymphoid', 'reproductive'].includes(s);
function styleSystem(m) {
  if (m.userData.system === 'skin') m.traverse(o => { if (o.isMesh) { o.material.transparent = true; o.material.opacity = 0.18; o.material.depthWrite = false; o.renderOrder = 3; } });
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
  g.userData.labels = [{ text: t('Nucleus: {p} protons + {n} neutrons (drawn ~10,000× too big)', { p: d.z, n: d.n }), pos: [0, -0.05, 0] },
    ...shells.map(n => { const o = conf.find(c => c.n === n); const e = conf.filter(c => c.n === n).reduce((a, c) => a + c.e, 0);
      return { text: t(e > 1 ? 'Shell {n}: {e} electrons ({orbitals})' : 'Shell {n}: {e} electron ({orbitals})', { n, e, orbitals: conf.filter(c => c.n === n).map(c => n + 'spdf'[c.l]).join(' ') }), pos: [n * n / o.zeff * scale * 0.5, Math.max(n * n / o.zeff * scale * 0.85, 0.16 + 0.2 * (n - 1)), 0] }; })];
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
  if (!fromTour) tour = null;
  stepPlay = null; dimmed = false;
  const token = ++goToken;
  ctx.root.userData.busy = true;
  $('loading').hidden = false; $('loading').textContent = t('Loading {name}…', { name: tr(it, 'title') });
  let obj;
  try {
    if (it.level === 'body') obj = await buildBody(ctx);
    else if (it.level === 'atom') obj = atomModel(it.elem);
    else obj = await ctx.load(it.file.replace('.glb', ''));
  } catch (e) { console.error(e); $('loading').textContent = t('Could not load {name}', { name: tr(it, 'title') }); return; }
  if (token !== goToken || !ctx.alive()) return;
  $('loading').hidden = true;
  prepMaterials(obj);
  const { wrap, size } = it.level === 'body' || it.level === 'organ' ? { wrap: bodySpace(obj, it), size: null } : normalise(obj);
  // transition: old model swells (zoom in) or shrinks (zoom out) and fades; new one grows from the opposite size
  stopProcess();
  if (outgoing) { ctx.root.remove(outgoing.g); outgoing = null; }   // a jump during a transition: drop the older model
  if (model) { if (dir) outgoing = { g: model, dir }; else ctx.root.remove(model); }
  model = new THREE.Group(); model.add(wrap); ctx.root.add(model);
  model.userData.dir = dir; tween = dir ? 0 : 1;
  setFade(model, dir ? 0 : 1);
  cur = it; anim = hasProcess(it.id) ? 'none' : it.anim || (it.level === 'atom' ? 'spin' : it.level === 'body' || it.level === 'organ' ? 'none' : 'spin');
  picked = null; partLabels = [];
  stack = newStack || (dir > 0 && stack.length ? [...stack, id] : path(id));
  if (!(tour && parse().kind === 'tour')) record(hashOf(id));
  document.title = t('{name} · Human body explorer', { name: tr(it, 'title') });
  ctx.describe(t('3D model: {name}. Drag or use the arrow keys to turn it.', { name: tr(it, 'title') }));
  ctx.openSheet(false);
  panel(ctx, it);
  frame(ctx, it, wrap);
  // the real process (a heartbeat, a breath…) runs on the model's own parts
  if (hasProcess(it.id)) startProcess(it, obj, () => token === goToken && ctx.alive() && cur === it);
}
let goToken = 0, partLabels = [], tour = null, stepPlay = null, dimmed = false;
const STEP_SEC = 7;
const hashOf = id => href('explore', id);
const idFromHash = () => { const r = parse(); return r.kind === 'explore' && items[r.id] ? r.id : null; };
function path(id) { // breadcrumb by walking parents
  const p = [id]; let x = items[id], guard = 0;
  while (x && guard++ < 10) { const par = Object.values(items).find(o => o.children.includes(x.id) && !p.includes(o.id)); if (!par) break; p.unshift(par.id); x = par; }
  return p;
}
function bodySpace(obj, it) {
  const g = new THREE.Group(); g.add(obj);
  if (it.level === 'organ') { // centre the organ group
    const c = new THREE.Vector3().fromArray(it.min).add(new THREE.Vector3().fromArray(it.max)).multiplyScalar(0.5);
    obj.position.sub(c);
  } else obj.position.y = -0.85;
  return g;
}
function frame(ctx, it, wrap) {
  if (it.level === 'atom') { ctx.view([0.5, 0.35, 1], [0, 0, 0], false, [1.5, 1.5]); return; }
  const b = new THREE.Box3().setFromObject(wrap), s = new THREE.Vector3(); b.getSize(s);
  const c = new THREE.Vector3(); b.getCenter(c);
  const dirv = it.level === 'body' ? [0, 0.05, 1] : it.level === 'organ' ? [0.45, 0.25, 1] : [0.3, 0.3, 1];
  const len = Math.hypot(...dirv);
  ctx.view([c.x + dirv[0] / len, c.y + dirv[1] / len, c.z + dirv[2] / len], c.toArray(), false, it.level === 'body' ? [Math.max(s.x, s.z) * 1.05, s.y * 1.05] : [Math.max(s.x, s.z, s.length() * 0.62) * 1.1, Math.max(s.y, s.length() * 0.62) * 1.1]);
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
const RAIL = [['body', N_('Body'), '1 m', '×1'], ['organ', N_('Organ'), '10 cm', '×10'], ['tissue', N_('Tissue'), '1 mm', '×10³'], ['cell', N_('Cell'), '10 µm', '×10⁵'],
  ['organelle', N_('Organelle'), '1 µm', '×10⁶'], ['molecule', N_('Molecule'), '10 nm', '×10⁸'], ['atom', N_('Atom'), '0.1 nm', '×10¹⁰']];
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
    inner.append(el('span', 'mag', mag), el('span', 'nm', t(name)), el('span', 'len', i === here ? (it.scale_m ? sizeText(it.scale_m) : tr(it, 'size') || len).replace(/^~/, '≈ ') : len));
    if (target) {
      inner.type = 'button';
      inner.title = t(up ? 'Zoom out to {name}' : 'Zoom in to {name}', { name: tr(items[target], 'title') });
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
    const tx = el('span', 'ztext'); tx.append(el('b', '', tr(c, 'title')), el('small', '', [t(LEVEL_NAME[c.level]), tr(c, 'size')].filter(Boolean).join(' · ')));
    b.append(el('span', 'eye', ''), tx);
    b.firstChild.append(thumbOf(k));
    b.addEventListener('click', () => go(ctx, k, 1));
    grid.append(b);
  }
  return grid;
}
const CREDIT = {
  anatomy: N_('3D model: BodyParts3D, © The Database Center for Life Science, CC BY 4.0 (rescaled, regrouped; lungs, liver and thyroid reconstructed).'),
  cell: N_('A procedural Blender model built from published measurements. Shapes are simplified for teaching.'),
  atom: N_('Electron cloud drawn from hydrogen-like orbitals with Slater screening.'),
  molecule: N_('Atomic coordinates from the RCSB Protein Data Bank (CC0).'),
};
function sourceNote(it) {
  const k = it.level === 'body' || it.level === 'organ' ? 'anatomy' : it.level === 'atom' || it.level === 'molecule' ? it.level : 'cell';
  const p = el('p', 'src', t(CREDIT[k]) + (k === 'molecule' && it.source ? ' ' + it.source : ''));
  const d = el('p', 'src', t('Typical adult values, for learning. Normal ranges vary with age, sex and laboratory: not for interpreting your own results, and not medical advice.'));
  return [p, d];
}
function tourBar(ctx) {
  const bar = el('div', 'tourbar');
  const txt = el('p', 'tb-text'); txt.append(el('span', 'tb-k', t('Guided tour')), el('b', '', t(tour.title)), el('span', 'tb-n', t('Stop {i} of {n}', { i: tour.i + 1, n: tour.chain.length })));
  const end = el('button', 'btn ghost', t('End tour')); end.type = 'button';
  end.addEventListener('click', () => { tour = null; stopSteps(ctx); panel(ctx, cur); });
  bar.append(txt, end);
  return bar;
}

function panel(ctx, it) {
  ctx.info({ tag: [t(LEVEL_NAME[it.level]), tr(it, 'size')].filter(Boolean).join(' · '), title: tr(it, 'title'), lead: tr(it, 'summary') });
  ctx.facts(trFacts(it));
  ctx.phases((it.steps || []).map(s => [t(s[0]), t(s[1])]), { onPick: i => startSteps(ctx, i, true) });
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
  if (it.steps?.length) {
    const b = el('button', 'btn primary', stepPlay ? t('Stop the steps') : t('Play the {n} steps', { n: num(it.steps.length) })); b.type = 'button'; b.id = 'playSteps';
    b.prepend(el('span', 'ico', stepPlay ? '■' : '▶'));
    b.addEventListener('click', () => { stepPlay ? stopSteps(ctx) : startSteps(ctx, 0); });
    actions.push(b);
  }
  const closer = [];
  if (it.children.length) closer.push(el('h3', 'xhead', t(it.level === 'body' ? 'Pick an organ to look inside' : 'Zoom in')), zoomCards(ctx, it.children));
  if (it.level === 'organ') closer.push(el('h3', 'xhead', t('Find a part')), searchBox(ctx, it.parts));
  if (it.parts?.length && it.level !== 'organ') {
    const list = el('div', 'chips');
    for (const p of it.parts) {
      const b = el('button', 'chip', p.text ? t(p.text) : p.label || p.name); b.type = 'button';
      b.addEventListener('click', () => { highlight(ctx, p.name || p); ctx.openSheet(false); });
      list.append(b);
    }
    closer.push(el('h3', 'xhead', t('Its parts (or tap the model)')), list);
  }
  const tabs = [
    { id: 'steps', label: t('How it works'), nodes: it.steps?.length ? [ctx.el.phases] : [] },
    { id: 'closer', label: t(it.level === 'body' ? 'Organs' : 'Look closer'), nodes: closer },
  ];
  if (it.level === 'body') tabs.push({ id: 'systems', label: t('Systems'), nodes: bodyControls(ctx) }, { id: 'tours', label: t('Tours'), nodes: tourCards(ctx) });
  tabs.push({ id: 'facts', label: t('Numbers'), nodes: [(it.facts || []).length ? ctx.el.facts : null, ...sourceNote(it)] });
  ctx.sheet({ crumbs, actions, tabs, active: it.steps?.length ? 'steps' : 'closer', more: t(it.level === 'body' ? 'Pick an organ' : 'Details') });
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
    const tx = el('span', 'ztext'); tx.append(el('b', '', t(T.title)), el('small', '', t(T.blurb) + ' ' + t('{n} stops.', { n: chain.length })));
    b.append(strip, tx);
    b.addEventListener('click', () => { ctx.openSheet(false); startTour(ctx, T.id); });
    list.append(b);
  }
  return [list];
}
export function startTour(ctx, id) {
  const T = TOURS.find(t => t.id === id); if (!T) return;
  const chain = T.chain.filter(k => items[k]);
  tour = { ...T, chain, i: 0 };
  go(ctx, chain[0], 0, [chain[0]], true).then(() => startSteps(ctx, 0));
}
function nextTourStop(ctx, back = false) {
  if (!tour) return;
  tour.i += back ? -1 : 1;
  if (tour.i < 0) { tour.i = 0; return; }
  if (tour.i >= tour.chain.length) {
    const done = tour; tour = null; stepPlay = null; undim(); panel(ctx, cur);
    ctx.caption({ kicker: t('Tour complete'), title: t(done.title), text: t('You went from the whole body down to a single atom. Pick another tour, or keep exploring from here.'), close: () => ctx.caption(null) });
    return;
  }
  go(ctx, tour.chain[tour.i], back ? -1 : 1, tour.chain.slice(0, tour.i + 1), true).then(() => startSteps(ctx, 0));
}
function startSteps(ctx, i, manual = false) {
  if (manual && tour) { tour = null; panel(ctx, cur); }
  const steps = cur?.steps || [];
  stepPlay = { i, t: 0, n: steps.length, manual };
  const b = $('playSteps'); if (b) { b.lastChild.textContent = t('Stop the steps'); b.firstChild.textContent = '■'; }
  ctx.openSheet(false);
  if (steps.length) showStep(ctx, i);
  else if (tour) ctx.caption({ kicker: t('{tour} · stop {i} of {n}', { tour: t(tour.title), i: tour.i + 1, n: tour.chain.length }), title: tr(cur, 'title'), text: tr(cur, 'summary'),
    nav: { i: tour.i, n: tour.chain.length, prev: () => nextTourStop(ctx, true), next: () => nextTourStop(ctx), lastLabel: t('Finish') }, close: () => { tour = null; stopSteps(ctx); panel(ctx, cur); }, closeLabel: t('End tour') });
}
function stopSteps(ctx) {
  stepPlay = null; undim(); ctx.setPhase(-1); ctx.caption(null); processStep(-1);
  if (model) showLabels(ctx, false);
  const b = $('playSteps'); if (b) { b.lastChild.textContent = t('Play the {n} steps', { n: num(cur.steps?.length || 0) }); b.firstChild.textContent = '▶'; }
}
function showStep(ctx, i) {
  const st = cur.steps[i]; if (!st) return;
  if (stepPlay) { stepPlay.i = i; stepPlay.t = 0; }
  ctx.setPhase(i); processStep(i);
  const n = cur.steps.length;
  ctx.caption({
    kicker: tour ? t('{tour} · stop {i} of {n} · step {j} of {m}', { tour: t(tour.title), i: tour.i + 1, n: tour.chain.length, j: i + 1, m: n }) : t('How it works · step {j} of {m}', { j: i + 1, m: n }),
    title: t(st[0]), text: t(st[1]),
    nav: { i, n, prev: () => showStep(ctx, i - 1), next: () => (i < n - 1 ? showStep(ctx, i + 1) : tour ? nextTourStop(ctx) : stopSteps(ctx)), lastLabel: t(tour ? (tour.i < tour.chain.length - 1 ? 'Next stop' : 'Finish') : 'Done') },
    close: () => { if (tour) { tour = null; stopSteps(ctx); panel(ctx, cur); } else stopSteps(ctx); }, closeLabel: t(tour ? 'End tour' : 'Stop the steps'),
  });
  dimTo(ctx, st[2], t(st[0]));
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
  clearPick(); undim();
  ctx.clearLabels();
  if (!rx || !model) { if (model) showLabels(ctx, false); return; }
  const hits = [], rest = [];
  model.traverse(o => { if ((o.isMesh || o.isPoints) && !o.userData.keep) (rx.test(partText(o)) ? hits : rest).push(o); });
  if (!hits.length) { showLabels(ctx, false); return; }
  dimmed = true;
  for (const o of rest) {
    const m = o.material; if (!m) continue;
    m.userData.dim0 ??= { op: m.opacity, tr: m.transparent, dw: m.depthWrite };
    m.opacity = Math.min(m.opacity, 0.12); m.transparent = true; m.depthWrite = false;
  }
  for (const o of hits) {
    const m = o.material; if (!m?.emissive) continue;
    m.userData.em1 ??= m.emissive.clone(); m.emissive.set(0x2a4f9a); m.emissiveIntensity = 0.6;
  }
  const b = new THREE.Box3(); hits.forEach(o => b.expandByObject(o));
  const c = new THREE.Vector3(); b.getCenter(c);
  ctx.label(title, c, null, { cls: 'pick' });
}
function undim() {
  if (!model) return;
  model.traverse(o => {
    const m = o.material; if (!m) return;
    if (m.userData.dim0) { m.opacity = m.userData.dim0.op; m.transparent = m.userData.dim0.tr; m.depthWrite = m.userData.dim0.dw; delete m.userData.dim0; }
    if (m.userData.em1) { m.emissive.copy(m.userData.em1); m.emissiveIntensity = 1; delete m.userData.em1; }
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
  for (const L of cur?.labels || model?.children[0]?.children[0]?.userData.labels || []) ctx.label(t(L.text), L.pos, model.children[0]);
}
function el(tag, cls = '', text = '') { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }

function bodyControls(ctx) {
  const list = el('div', 'syslist');
  for (const s of anatomy?.systems || []) {
    const on = sysVisible[s.id] ?? defaultOn(s.id);
    const b = el('button', 'sys'); b.type = 'button'; b.setAttribute('aria-pressed', String(on)); b.dataset.sys = s.id;
    b.append(el('span', 'sw'), el('b', '', t(s.title)), el('small', '', t(s.summary || '')));
    b.addEventListener('click', () => {
      const v = !(sysVisible[s.id] ?? defaultOn(s.id)); sysVisible[s.id] = v; b.setAttribute('aria-pressed', String(v));
      model?.traverse(o => { if (o.userData.system === s.id) o.visible = v; });
    });
    list.append(b);
  }
  return [el('h3', 'xhead', t('Show or hide each system')), list, el('h3', 'xhead', t('Find a part')), searchBox(ctx)];
}
function searchBox(ctx, only = null) {
  const wrap = el('div', 'search');
  const inp = el('input'); inp.type = 'search'; inp.placeholder = t('Try femur, aorta or mitral valve');
  inp.setAttribute('aria-label', t('Find a body part'));
  const res = el('div', 'results');
  inp.addEventListener('input', () => {
    const q = inp.value.trim().toLowerCase(); res.replaceChildren();
    if (q.length < 2) return;
    const set = only ? new Set(only) : null;
    const hits = partsIndex.filter(p => (!set || set.has(p.name)) && p.label.toLowerCase().includes(q)).slice(0, 12);
    for (const p of hits) {
      const b = el('button', 'hit', p.label); b.type = 'button';
      b.append(el('small', '', ' ' + p.system));
      b.addEventListener('click', () => {
        if (cur.level === 'body' && sysVisible[p.system] === false || (cur.level === 'body' && sysVisible[p.system] === undefined && !defaultOn(p.system))) {
          sysVisible[p.system] = true; model.traverse(o => { if (o.userData.system === p.system) o.visible = true; });
          document.querySelector(`.sys[data-sys="${p.system}"]`)?.setAttribute('aria-pressed', 'true');
        }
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
    if (p) return p.text ? t(p.text) : p.name;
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
  const name2 = labelOf(ms[0]) || name;
  ctx.label(name2, c, null, { cls: 'pick' });
  ctx.caption({ kicker: tr(cur, 'title'), title: name2, close: () => module.pick(null, ctx), closeLabel: t('Clear selection') });
  if (focus) {
    const s = new THREE.Vector3(); b.getSize(s);
    const d = ctx.camera.position.clone().sub(ctx.orbit.target).normalize();
    const r = Math.max(s.length(), 0.12) * 1.6;
    ctx.view(c.clone().add(d.multiplyScalar(r)).toArray(), c.toArray());
  }
}
function clearPick() {
  for (const m of picked || []) { if (m.userData.em0) m.material.emissive.copy(m.userData.em0); m.material.emissiveIntensity = 1; }
  picked = null;
}

// ------------------------------------------------------------ module API
const module = {
  async init(ctx) {
    THREE = ctx.THREE;
    model = null; outgoing = null; stack = []; cur = null;
    ctx.info({ tag: t('Explore'), title: t('From the whole body to its atoms'), lead: t('Loading the real anatomy…') });
    ({ items, anatomy, thumbs } = await loadCatalog());
    partsIndex = anatomy?.parts || [];
    const r = parse();
    if (r.kind === 'tour') startTour(ctx, r.id); else await go(ctx, idFromHash() || 'body', 0);
  },
  update(t, dt, ctx, rdt) {
    if (!model) return;
    // zoom transition
    if (tween < 1) {
      tween = Math.min(1, tween + rdt * 1.4);
      const e = smooth(tween), dir = model.userData.dir || 1;
      model.scale.setScalar(dir > 0 ? 0.15 + 0.85 * e : 4 - 3 * e);
      setFade(model, e);
      if (outgoing) {
        outgoing.g.scale.setScalar(dir > 0 ? 1 + 5 * e : 1 - 0.85 * e);
        setFade(outgoing.g, 1 - e);
        if (tween >= 1) { ctx.root.remove(outgoing.g); outgoing = null; }
      }
      if (tween >= 1) {
        setFade(model, 1);
        const st = stepPlay && cur.steps?.[stepPlay.i];   // the fade-in resets opacity: re-apply the step's highlight
        if (st) dimTo(ctx, st[2], st[0]);
      }
    }
    if (stepPlay && tween >= 1) {
      stepPlay.t += dt;
      const dur = stepPlay.n ? STEP_SEC : 6;
      if (stepPlay.t > dur) {
        stepPlay.t = 0;
        if (stepPlay.n && stepPlay.i < stepPlay.n - 1) showStep(ctx, ++stepPlay.i);
        else if (tour) nextTourStop(ctx);
        else stopSteps(ctx);
      }
    }
    updateProcess(dt, ctx.state.speed);
    const w = model.children[0];
    if (!w) return;
    if (anim === 'spin' && dt && !(stepPlay && dimmed)) w.rotation.y += dt * 0.15;
    if (anim === 'beat') { const k = 1 + 0.04 * Math.max(0, Math.sin(t * 7.5)) ** 3; w.scale.setScalar(w.userData.s0 ??= w.scale.x); w.scale.multiplyScalar(k); }
    if (anim === 'flow' && dt) w.rotation.y += dt * 0.05;
    if (atomPts && cur?.level === 'atom' && tween >= 1) atomPts.material.opacity = 0.55 + 0.08 * Math.sin(t * 2);
  },
  route(ctx) {
    const r = parse();
    if (r.kind === 'tour') return startTour(ctx, r.id);
    const id = idFromHash() || 'body';
    if (id === cur?.id) return;
    const i = stack.indexOf(id);
    if (i >= 0) go(ctx, id, -1, stack.slice(0, i + 1)); else go(ctx, id, stack.length && items[stack.at(-1)]?.children.includes(id) ? 1 : 0);
  },
  pick(obj, ctx) {
    if (!obj || !cur) { clearPick(); ctx.clearLabels(); if (cur && model) showLabels(ctx, false); if (!stepPlay) ctx.caption(null); return; }
    let x = obj, name = null;
    while (x && x !== model) {
      if (x.userData?.label || cur.parts?.some(p => (p.name || p) === x.name)) { name = x.name; break; }
      x = x.parent;
    }
    if (name) highlight(ctx, name);
  },
  xray(on, ctx) {
    model?.traverse(o => {
      if (!o.isMesh) return;
      const m = o.material;
      if (m.userData.op0 === undefined) { m.userData.op0 = m.opacity; m.userData.tr0 = m.transparent; }
      m.userData.xray = on;
      m.opacity = on ? Math.min(m.userData.op0, 0.35) : m.userData.op0; m.transparent = on || m.userData.tr0; m.depthWrite = !on && !m.userData.tr0;
    });
  },
  dispose(ctx) { stopProcess(); tour = null; stepPlay = null; model = null; outgoing = null; atomPts = null; picked = null; },
};
export default module;
