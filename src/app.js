// Core: renderer, model loading, labels, panel UI, routing and the frame loop.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import './style.css';
import { t, initI18n, LANGS, getLang } from './i18n/index.js';
import { parse, langFromPath, upgradeHash, interceptLinks, navigate, inLanguage, href } from './router.js';

{
const $ = id => document.getElementById(id);
const MODULES = {
  explore: () => import('./modules/explore.js'),
  gallery: () => import('./modules/gallery.js'),
};

// ---------- renderer & scene
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.outputColorSpace = THREE.SRGBColorSpace;
const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.55;
scene.add(new THREE.HemisphereLight(0xdcecff, 0x2a1c1c, 0.8));
const key = new THREE.DirectionalLight(0xffffff, 2.0); key.position.set(-2, 4, 3); scene.add(key);
const rim = new THREE.DirectionalLight(0x9fd0ff, 1.2); rim.position.set(3, 1, -4); scene.add(rim);

const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 100);
const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true; controls.dampingFactor = 0.08;

function resize() {
  const r = canvas.parentElement.getBoundingClientRect();
  renderer.setSize(r.width, r.height, false);
  camera.aspect = r.width / Math.max(1, r.height);
  camera.updateProjectionMatrix();
  if (lastFit) view(lastFit.pos, lastFit.target, true, lastFit.fit);
}
const stageObs = new ResizeObserver(resize); stageObs.observe(canvas.parentElement);

// ---------- loading
const loader = new GLTFLoader();
// Draco decoder files are copied from three's package into public/draco/ (scripts/copy-draco.mjs).
const draco = new DRACOLoader().setDecoderPath(import.meta.env.BASE_URL + 'draco/');
loader.setDRACOLoader(draco);
const cache = {};
const progress = {};
function showProgress() {
  const vals = Object.values(progress);
  const busy = vals.some(p => p.done < p.total || !p.total);
  const el = $('loading');
  if (!busy) { el.hidden = true; return; }
  const done = vals.reduce((a, p) => a + p.done, 0), total = vals.reduce((a, p) => a + (p.total || 0), 0);
  el.hidden = false;
  el.textContent = t('Loading 3D models… {done} of {total} MB', { done: (done / 1e6).toFixed(1), total: (total / 1e6).toFixed(1) });
}
const onProg = name => e => { progress[name] = { done: e.loaded, total: e.total || e.loaded * 1.2 }; showProgress(); };
function finish(name, g) { progress[name].done = progress[name].total = progress[name].total || 1; showProgress(); return g; }
const MODELS = import.meta.env.BASE_URL + 'models/';
function loadGLB(name) {
  if (!cache[name]) {
    progress[name] = { done: 0, total: 0 };
    cache[name] = new Promise((res, rej) => loader.load(`${MODELS}${name}.glb`, res, onProg(name), rej)).then(g => finish(name, g));
  }
  return cache[name];
}
async function load(name) {
  const g = await loadGLB(name);
  const s = g.scene.clone(true);
  s.traverse(o => {
    if (!o.isMesh) return;
    o.material = o.material.clone();
    o.userData.baseEmissive = o.material.emissive.clone();
    o.userData.baseOpacity = o.material.opacity;
    o.userData.baseColor = o.material.color.clone();
    if (o.material.transparent) { o.material.depthWrite = false; o.renderOrder = 2; o.material.side = THREE.DoubleSide; }
  });
  return s;
}

// ---------- labels
const labelLayer = $('labels');
let labels = [];
let showLabels = true;
function label(textStr, pos, obj = null, { link = null, onClick = null, cls = '' } = {}) {
  const el = document.createElement('div');
  el.className = 'lbl ' + cls + (link || onClick ? ' link' : '');
  const dotEl = document.createElement('i');
  const span = document.createElement('span'); span.textContent = textStr;
  el.append(dotEl, span);
  if (link || onClick) {   // a clickable label is a real button for keyboards and screen readers
    span.tabIndex = 0; span.setAttribute('role', 'button');
    const act = () => (link ? navigate(link) : onClick());
    span.addEventListener('click', act);
    span.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); act(); } });
  }
  labelLayer.append(el);
  const L = { el, span, pos: pos.isVector3 ? pos.clone() : new THREE.Vector3(...pos), obj, hidden: false,
    set text(s) { span.textContent = s; }, set hot(v) { el.classList.toggle('hot', v); } };
  labels.push(L);
  return L;
}
const _v = new THREE.Vector3();
function updateLabels() {
  const r = canvas.getBoundingClientRect();
  const placed = [];
  for (const L of labels) {
    _v.copy(L.pos);
    if (L.obj) L.obj.localToWorld(_v);
    _v.project(camera);
    let vis = showLabels && !L.hidden && _v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05 && (!L.obj || L.obj.visible !== false);
    const sx = (_v.x * 0.5 + 0.5) * r.width, sy = (-_v.y * 0.5 + 0.5) * r.height;
    if (vis && labels.length > 3 && !L.el.classList.contains('pick')) {          // drop labels that would overlap one already placed
      const w = (L.w ||= L.el.offsetWidth || 120);
      if (placed.some(p => Math.abs(p[1] - sy) < 22 && sx < p[0] + p[2] && p[0] < sx + w)) vis = false;
      else placed.push([sx, sy, w]);
    }
    L.el.classList.toggle('hide', !vis);
    if (vis) L.el.style.transform = `translate(${sx}px, ${sy}px) translate(-7px,-50%)`;
  }
}

// ---------- camera framing
let camTween = null;
const home = { pos: new THREE.Vector3(0, 0, 3), target: new THREE.Vector3() };
let lastFit = null;
/** pos: camera position (its direction from target is kept); fit: [width, height] of what must be visible. */
function view(pos, target, instant = false, fit = null) {
  home.pos.set(...pos); home.target.set(...target);
  lastFit = fit ? { pos, target, fit } : null;
  if (fit) {
    const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const d = Math.max(fit[0] / 2 / (tanV * camera.aspect), fit[1] / 2 / tanV) * (camera.aspect < 1 ? 1.25 : 1.08);
    home.target.y += fit[1] * 0.06;            // leave room for the headline
    home.pos.sub(new THREE.Vector3(...target)).normalize().multiplyScalar(d).add(home.target);
  }
  if (instant) { camera.position.copy(home.pos); controls.target.copy(home.target); camTween = null; return; }
  camTween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: home.pos.clone(), t1: home.target.clone(), k: 0 };
}

// ---------- details sheet
const state = { playing: true, speed: 1, xray: false, t: 0 };
let current = null, ctx = null, phaseIdx = -1, phasesList = [];
const mk = (tag, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const olPhases = mk('ol', 'phases');
const dlFacts = mk('dl', 'facts');
const mobile = matchMedia('(max-width: 820px)');

function info({ tag = '', title = '', lead = '' }) {
  $('tag').textContent = tag; $('title').textContent = title; $('lead').textContent = lead; $('lead').hidden = !lead;
}
function facts(list) {
  dlFacts.replaceChildren();
  for (const [k, v] of list) { const d = mk('div'); d.append(mk('dt', '', k), mk('dd', '', v)); dlFacts.append(d); }
}
function phases(list, { onPick = null } = {}) {
  phasesList = list; phaseIdx = -1;
  olPhases.replaceChildren();
  list.forEach(([name, body], i) => {
    const li = mk('li'), b = mk('button');
    b.type = 'button';
    b.append(mk('span', 'n', String(i + 1)), mk('b', '', name), mk('span', 'body', body));
    b.addEventListener('click', () => { if (onPick) onPick(i); else setPhase(i, true); });
    li.append(b); olPhases.append(li);
  });
}
function setPhase(i) {
  phaseIdx = i;
  [...olPhases.children].forEach((li, k) => { li.classList.toggle('on', k === i); li.firstChild.setAttribute('aria-current', k === i ? 'step' : 'false'); });
}
/** The caption card on the 3D view: {kicker, title, text, nav: {i, n, prev, next, close}} or null to hide. */
function caption(c) {
  const box = $('caption'); box.replaceChildren();
  if (!c) { box.hidden = true; return; }
  box.hidden = false;
  if (c.kicker) box.append(mk('p', 'cap-kicker', c.kicker));
  box.append(mk('p', 'cap-title', c.title));
  if (c.text) box.append(mk('p', 'cap-text', c.text));
  const btn = (label, aria, fn, cls = '') => { const b = mk('button', 'cap-btn ' + cls, label); b.type = 'button'; b.setAttribute('aria-label', aria); b.addEventListener('click', fn); return b; };
  const row = mk('div', 'cap-nav');
  if (c.nav) {
    const { i, n } = c.nav;
    const prev = btn('‹', t('Previous step'), c.nav.prev); prev.disabled = i <= 0;
    const dots = mk('span', 'cap-dots'); dots.setAttribute('aria-hidden', 'true');
    for (let k = 0; k < n; k++) dots.append(mk('i', k === i ? 'on' : k < i ? 'past' : ''));
    const last = c.nav.lastLabel || t('Done');
    row.append(prev, dots, btn(i >= n - 1 ? last : '›', i >= n - 1 ? last : t('Next step'), c.nav.next, i >= n - 1 ? 'wide' : ''));
  }
  if (c.close) row.append(btn('×', c.closeLabel || t('Close'), c.close, 'x'));
  if (row.children.length) box.append(row);
}
function headline(title, sub = '') { caption(title ? { title, text: sub } : null); }

/** Fill the sheet: crumbs and actions (nodes), and tabs [{id, label, nodes}]; empty tabs are left out. */
function sheet({ crumbs = [], actions = [], tabs = [], active = null, more: moreLabel = t('Details') } = {}) {
  $('crumbs').replaceChildren(...crumbs); $('crumbs').hidden = !crumbs.length;
  const more = mk('button', 'btn ghost more', moreLabel); more.type = 'button'; more.addEventListener('click', () => openSheet(true));
  $('actions').replaceChildren(...actions, ...(tabs.some(t => t.nodes.some(Boolean)) ? [more] : []));
  $('actions').hidden = !$('actions').children.length;
  const tl = $('tabs'), panes = $('panes'); tl.replaceChildren(); panes.replaceChildren();
  const use = tabs.filter(t => t.nodes.some(Boolean));
  const first = use.find(t => t.id === active) || use[0];
  tl.hidden = use.length < 2;
  const btns = [];
  for (const t of use) {
    const b = mk('button', 'tab', t.label); b.type = 'button'; b.role = 'tab'; b.id = 'tab-' + t.id;
    const pane = mk('section', 'pane'); pane.role = 'tabpanel'; pane.id = 'pane-' + t.id; pane.setAttribute('aria-labelledby', b.id);
    b.setAttribute('aria-controls', pane.id);
    pane.append(...t.nodes.filter(Boolean));
    const sel = on => { b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; pane.hidden = !on; };
    sel(t === first);
    b.addEventListener('click', () => { for (const x of btns) x.sel(x.b === b); openSheet(true); });
    b.addEventListener('keydown', e => {
      const k = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!k) return;
      const j = (btns.findIndex(x => x.b === b) + k + btns.length) % btns.length;
      btns[j].b.click(); btns[j].b.focus(); e.preventDefault();
    });
    btns.push({ b, sel }); tl.append(b); panes.append(pane);
  }
  $('sheetScroll').scrollTop = 0;
}
function openSheet(on) {
  if (!mobile.matches && on) return;
  $('panel').classList.toggle('open', on);
  $('grab').setAttribute('aria-expanded', String(on));
  $('grab').setAttribute('aria-label', on ? t('Hide details') : t('Show details'));
}
$('grab').addEventListener('click', () => openSheet(!$('panel').classList.contains('open')));
{ // swipe the sheet up or down by its handle or heading
  let y0 = null;
  const area = $('panel');
  area.addEventListener('pointerdown', e => { if (mobile.matches && (e.target.closest('.grab') || !area.classList.contains('open') || $('sheetScroll').scrollTop === 0)) y0 = e.clientY; });
  area.addEventListener('pointerup', e => {
    if (y0 === null) return; const dy = e.clientY - y0; y0 = null;
    if (dy < -40) openSheet(true); else if (dy > 40) openSheet(false);
  });
}

function find(root, prefix) {
  const res = [];
  root.traverse(o => { if (o.isMesh && o.name.startsWith(prefix)) res.push(o); });
  return res;
}

// ---------- view tools
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
function setPlaying(on) {
  state.playing = on;
  const b = $('play'); b.classList.toggle('paused', !on);
  b.setAttribute('aria-label', on ? t('Pause motion') : t('Play motion')); b.title = b.getAttribute('aria-label');
}
$('play').addEventListener('click', () => setPlaying(!state.playing));
if (reduced) setPlaying(false);   // motion waits for the play button
const SPEEDS = [0.5, 1, 2];
function setSpeed(v) { state.speed = v; const b = $('speed'); b.textContent = (v === 0.5 ? '½' : v) + '×'; b.setAttribute('aria-label', t('Speed {s}', { s: b.textContent })); }
$('speed').addEventListener('click', () => setSpeed(SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length]));
$('xray').addEventListener('click', () => {
  state.xray = !state.xray; $('xray').setAttribute('aria-pressed', String(state.xray));
  current?.xray?.(state.xray, ctx);
});
$('labelsBtn').addEventListener('click', () => {
  showLabels = !showLabels; $('labelsBtn').setAttribute('aria-pressed', String(showLabels));
});
$('resetView').addEventListener('click', () => view(home.pos.toArray(), home.target.toArray()));
if (reduced) setSpeed(0.5);

// picking
const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
let downAt = null;
canvas.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; });
canvas.addEventListener('pointerup', e => {
  if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5 || !current?.pick) return;
  const r = canvas.getBoundingClientRect();
  ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObject(ctx.root, true).find(h => h.object.visible && h.object.isMesh && !h.object.isInstancedMesh);
  current.pick(hit?.object || null, ctx);
});

// ---------- routing
const ROUTES = { home: 'gallery', tours: 'gallery', library: 'gallery', explore: 'explore', tour: 'explore' };
let loadToken = 0, exploreMod = null;
async function route() {
  const key = parse().kind;
  const mod = ROUTES[key];
  for (const a of document.querySelectorAll('#nav a')) {
    const on = a.dataset.key === (key === 'tour' ? 'explore' : key);
    a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  if (mod === 'explore' && current && current === exploreMod && ctx) { exploreMod.route?.(ctx); return; }
  if (mod === 'gallery' && current?.isGallery && ctx) { current.route?.(ctx); return; }
  const token = ++loadToken;
  if (current) { current.dispose?.(ctx); scene.remove(ctx.root); }
  labels.forEach(L => L.el.remove()); labels = [];
  current = null;
  state.xray = false; $('xray').setAttribute('aria-pressed', 'false');
  caption(null); facts([]); phases([]); sheet(); openSheet(false);
  const m = (await MODULES[mod]()).default;
  if (token !== loadToken) return;
  const root = new THREE.Group(); scene.add(root);
  ctx = {
    THREE, root, scene, camera, renderer, state,
    load, label, view, info, facts, phases, describe: text => canvas.setAttribute('aria-label', text), setPhase, headline, caption, sheet, openSheet, find, mk,
    el: { phases: olPhases, facts: dlFacts },
    orbit: controls,
    clearLabels: () => { labels.forEach(L => L.el.remove()); labels = []; },
    alive: () => token === loadToken,
  };
  controls.autoRotate = false;
  state.t = 0;
  if (import.meta.env.DEV) window.__hb = ctx;
  try {
    await m.init(ctx);
  } catch (err) {
    console.error(err);
    $('loading').hidden = false; $('loading').textContent = t('This view could not load: {error}. Reload the page to try again.', { error: err.message });
    return;
  }
  if (token !== loadToken) { scene.remove(root); return; }
  current = m;
  if (mod === 'explore') exploreMod = m;
}
addEventListener('popstate', route);
addEventListener('hb:route', route);
addEventListener('hashchange', () => { const before = location.pathname; upgradeHash(); if (location.pathname !== before) route(); });   // an old #explore-… link

// ---------- loop
const clock = new THREE.Clock();
function frameLoop() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const sdt = state.playing ? dt * state.speed : 0;
  state.t += sdt;
  if (camTween) {
    camTween.k = Math.min(1, camTween.k + dt * 1.6);
    const e = 1 - (1 - camTween.k) ** 3;
    camera.position.lerpVectors(camTween.p0, camTween.p1, e);
    controls.target.lerpVectors(camTween.t0, camTween.t1, e);
    if (camTween.k >= 1) camTween = null;
  }
  controls.update();
  if (current && ctx) {
    try {
      current.update?.(state.t, sdt, ctx, dt);
    } catch (err) { console.error(err); }
  }
  renderer.render(scene, camera);
  updateLabels();
  requestAnimationFrame(frameLoop);
}
// ---------- keyboard: the 3D view takes focus and turns with the arrow keys
canvas.tabIndex = 0;
canvas.setAttribute('role', 'img');
controls.listenToKeyEvents(canvas);

// ---------- languages: a plain link to the same page in each language
function languageMenu() {
  if (LANGS.length < 2) return;
  const wrap = mk('label', 'lang'), sel = mk('select');
  wrap.append(mk('span', 'sr', t('Language')), sel);
  for (const L of LANGS) { const o = mk('option', '', L.name); o.value = L.code; o.lang = L.code; o.selected = L.code === getLang(); sel.append(o); }
  sel.addEventListener('change', () => { location.href = inLanguage(sel.value); });
  document.querySelector('header.top').append(wrap);
}

(async () => {
  await initI18n(langFromPath());
  document.body.classList.add('live');
  upgradeHash();
  document.querySelector('a.brand').href = href('home');   // the header's links stay in this language
  for (const a of document.querySelectorAll('#nav a')) a.href = href(a.dataset.key);
  languageMenu();
  interceptLinks();
  resize();
  route();
  requestAnimationFrame(frameLoop);
})();
}
