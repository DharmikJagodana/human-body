// Core: renderer, model loading, labels, panel UI, routing and the frame loop.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import './style.css';
import { t, N_, num, initI18n, LANGS, getLang } from './i18n/index.js';
import { parse, langFromPath, upgradeHash, interceptLinks, navigate, inLanguage, href } from './router.js';
import { isStale, reloadForNewBuild } from './stale.js';
import { createOrient } from './orient.js';

{
const $ = id => document.getElementById(id);
const MODULES = {
  explore: () => import('./modules/explore.js'),
  gallery: () => import('./modules/gallery.js'),
};

// ---------- renderer & scene
const canvas = $('gl');
const hasWebGL = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } })();
if (!hasWebGL) {   // the page's own text (pre-rendered) stays readable; say why there is no 3D view
  const p = document.createElement('p'); p.className = 'nowebgl';
  $('stage').append(p); $('loading').hidden = true; ld.active = false;
  initI18n(langFromPath()).then(() => { p.textContent = t('app.3d_view_needs_webgl_which'); });
  throw new Error('WebGL is not available');
}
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
// The loader: while a view's model downloads, its own picture (soft and breathing) with real progress, shown only if
// loading takes longer than a moment, so a cached model never flashes it. loading({ name, poster }) when a view
// starts, loading(null) when it is ready, loading({ error }) if it fails. Downloads started later (a body system
// switched on) show the small bar alone.
const ld = { active: false, timer: 0 };
function loading(state) {
  const el = $('loading');
  clearTimeout(ld.timer);
  if (!state) {   // ready: fade out
    ld.active = false;
    if (el.hidden) return;
    el.classList.add('out');
    ld.timer = setTimeout(() => { el.hidden = true; el.classList.remove('out'); }, reduced ? 0 : 350);
    return;
  }
  ld.active = true;
  el.classList.remove('out', 'small', 'error');
  const poster = $('ldPoster');
  if (state.error) {
    el.classList.add('error'); poster.hidden = true; $('ldName').textContent = state.error; el.hidden = false; return;
  }
  $('ldName').textContent = state.name;
  poster.hidden = true;
  if (state.poster) drawPoster(poster, state.poster);
  showProgress();
  ld.timer = setTimeout(() => { if (ld.active) el.hidden = false; }, 150);
}
// The preview renders sit on a flat dark backdrop: key it out (by distance from the corner colour) so the model
// floats on the stage in either theme.
function drawPoster(cv, url) {
  const im = new Image();
  im.onload = () => {
    if (!ld.active) return;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.clearRect(0, 0, cv.width, cv.height); g.drawImage(im, 0, 0, cv.width, cv.height);
    const px = g.getImageData(0, 0, cv.width, cv.height), d = px.data, [r0, g0, b0] = d;
    for (let i = 0; i < d.length; i += 4) {
      const dist = Math.abs(d[i] - r0) + Math.abs(d[i + 1] - g0) + Math.abs(d[i + 2] - b0);
      d[i + 3] = Math.max(0, Math.min(255, (dist - 24) * 4));
    }
    g.putImageData(px, 0, 0); cv.hidden = false;
  };
  im.src = url;
}
function showProgress() {
  const vals = Object.values(progress);
  const busy = vals.some(p => p.done < p.total || !p.total);
  const el = $('loading'), bar = $('ldBar');
  const done = vals.filter(p => p.done < p.total || !p.total).reduce((a, p) => a + p.done, 0);
  const total = vals.filter(p => p.done < p.total || !p.total).reduce((a, p) => a + (p.total || 0), 0);
  if (!ld.active) {   // a download outside a view change: the small bar alone, gone when it is done
    if (!busy) { if (el.classList.contains('small')) loading(null); return; }
    el.classList.add('small'); $('ldPoster').hidden = true; $('ldName').textContent = t('page.loading_models');
    clearTimeout(ld.timer); ld.timer = setTimeout(() => { el.hidden = false; }, 150);
  }
  const pct = total ? Math.min(100, Math.round(done / total * 100)) : 0;
  bar.classList.toggle('wait', !busy || !total);
  bar.style.setProperty('--p', pct + '%');
  bar.setAttribute('aria-valuenow', String(busy ? pct : 100));
  $('ldSize').textContent = busy && total ? t('app.mb_done_total', { done: num(+(done / 1e6).toFixed(1)), total: num(+(total / 1e6).toFixed(1)) }) : t('app.preparing_model');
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
  el.className = 'lbl hide ' + cls + (link || onClick ? ' link' : '');   // hidden until first placed, so it never flashes at the corner
  el.setAttribute('role', 'listitem');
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

// which way the body faces; its letters turn the view to look from that side
const orient = createOrient({
  stage: canvas.parentElement, camera,
  look(dir) {
    const d = camera.position.distanceTo(controls.target);
    if (Math.abs(dir.y) > 0.98) dir.z += 0.02;   // straight down the body's axis: lean a hair forward so "up" stays defined
    const p1 = dir.normalize().multiplyScalar(d).add(controls.target);
    camTween = { p0: camera.position.clone(), t0: controls.target.clone(), p1, t1: controls.target.clone(), k: reduced ? 1 : 0 };
  },
});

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
  const box = $('caption'), inBox = box.contains(document.activeElement), had = inBox ? document.activeElement.dataset.k : null;
  box.replaceChildren();
  if (!c) { box.hidden = true; if (inBox) refocus(); return; }   // focus was in the card: don't drop it on the page
  box.hidden = false;
  if (c.kicker) box.append(mk('p', 'cap-kicker', c.kicker));
  box.append(mk('p', 'cap-title', c.title));
  if (c.text) box.append(mk('p', 'cap-text', c.text));
  if (c.extra) box.append(c.extra);   // a module's own controls (the self-test's answers)
  const btn = (label, aria, fn, cls = '', k = cls) => { const b = mk('button', 'cap-btn ' + cls, label); b.type = 'button'; b.dataset.k = k; b.setAttribute('aria-label', aria); b.addEventListener('click', fn); return b; };
  const row = mk('div', 'cap-nav');
  if (c.nav) {
    const { i, n } = c.nav;
    const prev = btn('‹', t('app.previous_step'), c.nav.prev, '', 'prev'); prev.disabled = i <= 0;
    const dots = mk('span', 'cap-dots'); dots.setAttribute('aria-hidden', 'true');
    if (n <= 12) for (let k = 0; k < n; k++) dots.append(mk('i', k === i ? 'on' : k < i ? 'past' : ''));   // a long run (parts) says "3 of 51" in its text instead
    const last = c.nav.lastLabel || t('common.done');
    row.append(prev, dots, btn(i >= n - 1 ? last : '›', i >= n - 1 ? last : t('app.next_step'), c.nav.next, i >= n - 1 ? 'wide' : '', 'next'));
  }
  if (c.close) row.append(btn('×', c.closeLabel || t('app.close'), c.close, 'x'));
  if (row.children.length) box.append(row);
  if (inBox) (had && box.querySelector(`[data-k="${had}"]:not(:disabled)`) || box.querySelector('[data-k=next]') || box.querySelector('[data-k=x]'))?.focus();
}
function headline(title, sub = '') { caption(title ? { title, text: sub } : null); }

/** Fill the sheet: crumbs and actions (nodes), and tabs [{id, label, nodes}]; empty tabs are left out. */
/** After a rebuild removes the focused control, put focus on the page heading instead of losing it. */
function refocus() { const h = $('title'); if (!document.body.classList.contains('home-mode') && h) h.focus({ preventScroll: true }); }
function sheet({ crumbs = [], actions = [], tabs = [], active = null, more: moreLabel = t('common.details') } = {}) {
  const had = $('panel').contains(document.activeElement) || $('rail').contains(document.activeElement);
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
    if (t.count) { const n = mk('span', 'tab-n', t.count); n.setAttribute('aria-hidden', 'true'); b.append(' ', n); b.setAttribute('aria-label', t.name || t.label + ' ' + t.count); }   // how many, so a long list is noticed
    const pane = mk('section', 'pane'); pane.role = 'tabpanel'; pane.id = 'pane-' + t.id; pane.setAttribute('aria-labelledby', b.id);
    b.setAttribute('aria-controls', pane.id);
    pane.append(...t.nodes.filter(Boolean));
    const sel = on => { b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; pane.hidden = !on; };
    sel(t === first);
    b.addEventListener('click', () => { for (const x of btns) x.sel(x.b === b); openSheet(true); });
    b.addEventListener('keydown', e => {
      const i0 = btns.findIndex(x => x.b === b), n = btns.length;
      const j = { ArrowRight: (i0 + 1) % n, ArrowLeft: (i0 - 1 + n) % n, Home: 0, End: n - 1 }[e.key]; if (j === undefined) return;
      btns[j].b.click(); btns[j].b.focus(); e.preventDefault();
    });
    btns.push({ b, sel }); tl.append(b); panes.append(pane);
  }
  $('sheetScroll').scrollTop = 0;
  if (had && !document.activeElement?.isConnected || had && document.activeElement === document.body) refocus();
}
function openSheet(on) {
  if (!mobile.matches && on) return;
  $('panel').classList.toggle('open', on);
  $('grab').setAttribute('aria-expanded', String(on));
  $('grab').setAttribute('aria-label', on ? t('app.hide_details') : t('common.show_details'));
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
  b.setAttribute('aria-label', on ? t('common.pause_motion') : t('app.play_motion')); b.title = b.getAttribute('aria-label');
}
$('play').addEventListener('click', () => setPlaying(!state.playing));
addEventListener('hb:play', e => setPlaying(!!e.detail));   // the process timeline pauses while you scrub or step
if (reduced) setPlaying(false);   // motion waits for the play button
const SPEEDS = [0.25, 0.5, 1, 2, 4];
function setSpeed(v) { state.speed = v; const b = $('speed'); b.textContent = ({ 0.25: '¼', 0.5: '½' }[v] ?? v) + '×'; b.setAttribute('aria-label', t('app.speed_s', { s: b.textContent })); }
$('speed').addEventListener('click', () => setSpeed(SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length]));
$('xray').addEventListener('click', () => {
  state.xray = !state.xray; $('xray').setAttribute('aria-pressed', String(state.xray));
  current?.xray?.(state.xray, ctx);
});
$('labelsBtn').addEventListener('click', () => {
  showLabels = !showLabels; $('labelsBtn').setAttribute('aria-pressed', String(showLabels));
});
$('resetView').addEventListener('click', () => view(home.pos.toArray(), home.target.toArray()));
// presentation: full screen, the model and its captions only, larger type, for a class or a patient
function setPresent(on) {
  document.body.classList.toggle('present', on);
  $('presentBtn').setAttribute('aria-pressed', String(on));
  const fs = document.fullscreenElement;
  if (on && !fs && document.fullscreenEnabled) document.documentElement.requestFullscreen().catch(() => {});
  if (!on && fs) document.exitFullscreen().catch(() => {});
  resize();
}
$('presentBtn').addEventListener('click', () => setPresent(!document.body.classList.contains('present')));
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && document.body.classList.contains('present')) setPresent(false); });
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
let routed = false;
async function route() {
  const first = !routed; routed = true;
  const key = parse().kind;
  const mod = ROUTES[key];
  if (mod !== 'explore' && document.body.classList.contains('present')) setPresent(false);   // nothing to present on the home page
  for (const a of document.querySelectorAll('#nav a')) {
    const on = a.dataset.key === (key === 'tour' ? 'explore' : key);
    a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  const focusHeading = () => { if (first) return; const h = mod === 'explore' ? $('title') : document.querySelector('#homeView h1'); h?.focus({ preventScroll: mod === 'explore' }); };
  if (mod === 'explore' && current && current === exploreMod && ctx) { await exploreMod.route?.(ctx); focusHeading(); return; }
  if (mod === 'gallery' && current?.isGallery && ctx) { current.route?.(ctx); return; }
  const token = ++loadToken;
  if (current) { current.dispose?.(ctx); scene.remove(ctx.root); }
  labels.forEach(L => L.el.remove()); labels = [];
  current = null;
  state.xray = false; $('xray').setAttribute('aria-pressed', 'false');
  caption(null); facts([]); phases([]); sheet(); openSheet(false);
  let m;
  try { m = (await MODULES[mod]()).default; }
  catch (err) {   // most often: the site was redeployed since this page loaded
    if (isStale(err) && reloadForNewBuild()) return;
    console.error(err); loading({ error: t('app.view_could_not_load_error', { error: err.message }) }); return;
  }
  if (token !== loadToken) return;
  const root = new THREE.Group(); scene.add(root);
  ctx = {
    THREE, root, scene, camera, renderer, state,
    load, loading, label, view, info, facts, phases, describe: text => canvas.setAttribute('aria-label', text), setPhase, headline, caption, sheet, openSheet, find, mk,
    el: { phases: olPhases, facts: dlFacts },
    orbit: controls,
    orient: o => orient.set(o),
    clearLabels: () => { labels.forEach(L => L.el.remove()); labels = []; },
    alive: () => token === loadToken,
  };
  controls.autoRotate = false;
  orient.set(null);
  state.t = 0;
  if (import.meta.env.DEV) window.__hb = ctx;
  try {
    await m.init(ctx);
  } catch (err) {
    console.error(err);
    loading({ error: t('app.view_could_not_load_error', { error: err.message }) });
    return;
  }
  if (token !== loadToken) { scene.remove(root); return; }
  current = m;
  if (mod === 'explore') exploreMod = m;
  focusHeading();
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
  orient.update();
  if (current && ctx) {
    try {
      current.update?.(state.t, sdt, ctx, dt);
    } catch (err) { console.error(err); }
  }
  renderer.render(scene, camera);
  updateLabels();
  requestAnimationFrame(frameLoop);
}
// ---------- keyboard: everything the mouse does, plus shortcuts (press ? for the list)
canvas.tabIndex = 0;
canvas.setAttribute('role', 'img');
const sph = new THREE.Spherical(), off = new THREE.Vector3();
function turn(dTheta, dPhi, zoom = 1) {   // turn the camera around what it looks at, or move it in and out
  camTween = null;
  off.copy(camera.position).sub(controls.target); sph.setFromVector3(off);
  sph.theta += dTheta; sph.phi = Math.min(Math.PI - 0.05, Math.max(0.05, sph.phi + dPhi));
  sph.radius = Math.min(controls.maxDistance, Math.max(controls.minDistance, sph.radius * zoom));
  camera.position.copy(controls.target).add(off.setFromSpherical(sph));
}
canvas.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const step = e.shiftKey ? 0.35 : 0.12;
  const a = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (a) { turn(a[0], a[1]); e.preventDefault(); return; }
  if (e.key === '+' || e.key === '=' || e.key === 'PageUp') { turn(0, 0, 0.85); e.preventDefault(); }
  else if (e.key === '-' || e.key === '_' || e.key === 'PageDown') { turn(0, 0, 1 / 0.85); e.preventDefault(); }
  else if (e.key === ' ') { $('play').click(); e.preventDefault(); }
});

const KEYS = [
  [['←', '→', '↑', '↓'], N_('app.turn_model_3d_view_must')],
  [['+', '−'], N_('app.zoom_in_out')],
  [['K'], N_('app.pause_play_motion')], [['S'], N_('app.change_speed')], [[',', '.'], N_('app.previous_next_phase')], [['X'], N_('common.x_ray_see_through')], [['L'], N_('app.show_hide_labels')],
  [['R'], N_('app.reset_view')], [['P'], N_('app.presentation_keys')], [['[', ']'], N_('app.previous_next_step')], [['/'], N_('app.search')], [['T'], N_('app.light_dark_theme')],
  [[N_('app.esc')], N_('app.close_step_card_details')], [['?'], N_('app.show_these_shortcuts')],
];
let keyDialog = null;
function showKeys() {
  if (!keyDialog) {
    keyDialog = mk('dialog', 'keyhelp'); keyDialog.setAttribute('aria-labelledby', 'keyhelp-title');
    const h = mk('h2', '', t('common.keyboard_shortcuts')); h.id = 'keyhelp-title';
    const dl = mk('dl');
    for (const [ks, what] of KEYS) { const dt = mk('dt'); for (const k of ks) dt.append(mk('kbd', '', t(k))); dl.append(dt, mk('dd', '', t(what))); }
    const p = mk('p', 'keyhelp-tip', t('app.tab_moves_between_controls_enter'));
    const close = mk('button', 'btn ghost', t('app.close')); close.type = 'button'; close.addEventListener('click', () => keyDialog.close());
    keyDialog.append(h, dl, p, close); document.body.append(keyDialog);
  }
  keyDialog.showModal();
}
$('keysBtn').addEventListener('click', showKeys);
$('skip').addEventListener('click', e => {   // past the header, to this page's heading
  e.preventDefault();
  const h = document.body.classList.contains('home-mode') ? document.getElementById('heroTitle') : $('title');
  if (!document.body.classList.contains('home-mode')) openSheet(true);
  h?.focus();
});

// theme: follows the system until the reader picks one
function applyTheme(th, save) {
  document.documentElement.dataset.theme = th;
  document.querySelector('meta[name=theme-color]').content = th === 'light' ? '#f2f1f8' : '#100e22';
  const label = th === 'light' ? t('app.switch_dark_theme') : t('common.switch_light_theme');
  $('themeBtn').setAttribute('aria-label', label); $('themeBtn').title = label;
  if (save) try { localStorage.setItem('theme', th); } catch {}
  dispatchEvent(new Event('hb:theme'));
}
$('themeBtn').addEventListener('click', () => applyTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light', true));
matchMedia('(prefers-color-scheme: light)').addEventListener('change', e => { let saved = null; try { saved = localStorage.getItem('theme'); } catch {} if (!saved) applyTheme(e.matches ? 'light' : 'dark'); });

addEventListener('keydown', e => {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
  const tag = e.target.tagName, typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target.isContentEditable;
  if (e.key === 'Escape') {
    if (typing && e.target.value) return;   // the search box clears itself first
    if (document.body.classList.contains('present')) { setPresent(false); e.preventDefault(); return; }   // Esc leaves the presentation before it closes anything in it
    const x = $('caption').querySelector('[data-k=x]');
    if (!$('caption').hidden && x) { x.click(); e.preventDefault(); }
    else if ($('panel').classList.contains('open')) { openSheet(false); $('grab').focus(); e.preventDefault(); }
    return;
  }
  if (typing || keyDialog?.open) return;
  const explore = !document.body.classList.contains('home-mode');
  const press = id => { e.preventDefault(); $(id).click(); };
  switch (e.key) {
    case '?': e.preventDefault(); showKeys(); break;
    case 't': case 'T': e.preventDefault(); $('themeBtn').click(); break;
    case '/': { const s = document.querySelector(explore ? '#panel input[type=search]' : '#library input[type=search]');
      if (s) { e.preventDefault(); if (explore) openSheet(true); s.focus(); } break; }
    default:
      if (!explore) return;
      if (e.key === 'p' || e.key === 'P') press('presentBtn');
      else if (document.body.classList.contains('present') && (e.key === 'PageDown' || e.key === 'PageUp')) {   // a presentation clicker
        const b = $('caption').querySelector(e.key === 'PageUp' ? '[data-k=prev]' : '[data-k=next]'); if (b && !b.disabled) { e.preventDefault(); e.stopPropagation(); b.click(); }
      }
      else if (e.key === 'k' || e.key === 'K') press('play');
      else if (e.key === 's' || e.key === 'S') press('speed');
      else if (e.key === 'x' || e.key === 'X') press('xray');
      else if (e.key === 'l' || e.key === 'L') press('labelsBtn');
      else if (e.key === 'r' || e.key === 'R') press('resetView');
      else if (e.key === ',' || e.key === '.') { const b = document.querySelector(`#readout [data-k=${e.key === ',' ? 'phase-prev' : 'phase-next'}]`); if (b) { e.preventDefault(); b.click(); } }
      else if (e.key === '[' || e.key === ']') { const b = $('caption').querySelector(e.key === '[' ? '[data-k=prev]' : '[data-k=next]'); if (b && !b.disabled) { e.preventDefault(); b.click(); } }
  }
});

// ---------- languages: a plain link to the same page in each language
function languageMenu() {
  if (LANGS.length < 2) return;
  const wrap = mk('label', 'lang'), sel = mk('select');
  wrap.append(mk('span', 'sr', t('app.language')), sel);
  for (const L of LANGS) { const o = mk('option', '', L.name); o.value = L.code; o.lang = L.code; o.selected = L.code === getLang(); sel.append(o); }
  sel.addEventListener('change', () => { location.href = inLanguage(sel.value); });
  $('toprest').prepend(wrap);
}

(async () => {
  await initI18n(langFromPath());
  document.body.classList.add('live');
  upgradeHash();
  document.querySelector('a.brand').href = href('home');   // the header's links stay in this language
  for (const a of document.querySelectorAll('#nav a')) a.href = href(a.dataset.key);
  languageMenu();
  applyTheme(document.documentElement.dataset.theme);
  interceptLinks();
  resize();
  route();
  requestAnimationFrame(frameLoop);
})();
}
