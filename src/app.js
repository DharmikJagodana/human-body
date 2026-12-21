// Core: renderer, model loading, labels, panel UI, routing and the frame loop.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { fit } from './lib.js';
import './style.css';

{
const $ = id => document.getElementById(id);
const MODULES = {
  explore: () => import('./modules/explore.js'),
  tour: () => import('./modules/explore.js'),
  gallery: () => import('./modules/gallery.js'),
};

// ---------- renderer & scene
const canvas = $('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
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
  el.textContent = `Loading 3D models… ${(done / 1e6).toFixed(1)} of ${(total / 1e6).toFixed(1)} MB`;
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
  if (link) span.addEventListener('click', () => { location.hash = link; });
  if (onClick) span.addEventListener('click', onClick);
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

// ---------- panel UI
const state = { playing: true, speed: 1, xray: false, t: 0 };
let current = null, ctx = null, phaseIdx = -1, phasesList = [];

function info({ tag = '', title = '', lead = '' }) {
  $('tag').textContent = tag; $('title').textContent = title; $('lead').textContent = lead;
}
function facts(list) {
  const dl = $('facts'); dl.replaceChildren();
  $('factsHead').hidden = !list.length;
  for (const [k, v] of list) {
    const d = document.createElement('div'), dt = document.createElement('dt'), dd = document.createElement('dd');
    dt.textContent = k; dd.textContent = v; d.append(dt, dd); dl.append(d);
  }
}
function phases(list, { head = 'What happens, step by step', onPick = null } = {}) {
  phasesList = list; phaseIdx = -1;
  $('phasesHead').textContent = head;
  $('phasesHead').hidden = !list.length;
  const ol = $('phases'); ol.replaceChildren();
  list.forEach(([name, body], i) => {
    const li = document.createElement('li'); const b = document.createElement('b'); const s = document.createElement('span');
    b.textContent = name; s.textContent = body; li.append(b, s);
    li.tabIndex = 0;
    const pick = () => { if (onPick) onPick(i); else setPhase(i, true); };
    li.addEventListener('click', pick);
    li.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
    ol.append(li);
  });
}
function setPhase(i, manual = false) {
  if (manual) { const lis = $('phases').children; for (let k = 0; k < lis.length; k++) lis[k].classList.toggle('on', k === i); }
  if (i === phaseIdx) return;
  phaseIdx = i;
  const lis = $('phases').children;
  for (let k = 0; k < lis.length; k++) lis[k].classList.toggle('on', k === i);
  const p = phasesList[i];
  const el = $('phaseNow'); el.replaceChildren();
  if (p) {
    el.append(document.createTextNode(p[0]));
    const sm = document.createElement('small'); sm.textContent = p[1]; el.append(sm);
  }
}
function headline(title, sub = '') {
  const el = $('phaseNow'); el.replaceChildren(document.createTextNode(title));
  if (sub) { const sm = document.createElement('small'); sm.textContent = sub; el.append(sm); }
}

/** Controls: [{id, type:'range'|'seg', label, min, max, step, value, unit, fmt, options:[[value,label]]}] */
function controlsUI(defs, onChange) {
  const box = $('controls'); box.replaceChildren();
  const values = {};
  for (const d of defs) {
    values[d.id] = d.value;
    const wrap = document.createElement('div'); wrap.className = 'ctl';
    if (d.type === 'out') {
      wrap.className = 'out'; wrap.id = 'out-' + d.id; box.append(wrap); continue;
    }
    const lab = document.createElement('label');
    const nm = document.createElement('span'); nm.textContent = d.label;
    lab.append(nm);
    if (d.type === 'range') {
      const b = document.createElement('b');
      const fmt = v => (d.fmt ? d.fmt(v) : v) + (d.unit ? ' ' + d.unit : '');
      b.textContent = fmt(d.value); lab.append(b);
      const inp = document.createElement('input');
      Object.assign(inp, { type: 'range', min: d.min, max: d.max, step: d.step || 1, value: d.value, id: 'ctl-' + d.id });
      lab.htmlFor = inp.id;
      inp.addEventListener('input', () => { values[d.id] = +inp.value; b.textContent = fmt(+inp.value); onChange?.(d.id, +inp.value); });
      wrap.append(lab, inp);
    } else if (d.type === 'seg') {
      const seg = document.createElement('div'); seg.className = 'seg'; seg.setAttribute('role', 'group');
      for (const [v, l] of d.options) {
        const btn = document.createElement('button'); btn.type = 'button'; btn.textContent = l; btn.id = `ctl-${d.id}-${v}`;
        btn.setAttribute('aria-pressed', String(v === d.value));
        btn.addEventListener('click', () => {
          values[d.id] = v;
          for (const x of seg.children) x.setAttribute('aria-pressed', String(x === btn));
          onChange?.(d.id, v);
        });
        seg.append(btn);
      }
      wrap.append(lab, seg);
    }
    box.append(wrap);
  }
  return values;
}
function out(id, html) { const el = document.getElementById('out-' + id); if (el) el.replaceChildren(...html); }

function find(root, prefix) {
  const res = [];
  root.traverse(o => { if (o.isMesh && o.name.startsWith(prefix)) res.push(o); });
  return res;
}

// ---------- toolbar
$('play').addEventListener('click', () => {
  state.playing = !state.playing;
  $('play').textContent = state.playing ? 'Pause' : 'Play';
  $('play').setAttribute('aria-label', state.playing ? 'Pause' : 'Play');
});
$('speed').addEventListener('change', e => { state.speed = +e.target.value; });
$('xray').addEventListener('click', () => {
  state.xray = !state.xray; $('xray').setAttribute('aria-pressed', String(state.xray));
  current?.xray?.(state.xray, ctx);
});
$('labelsBtn').addEventListener('click', () => {
  showLabels = !showLabels; $('labelsBtn').setAttribute('aria-pressed', String(showLabels));
});
$('resetView').addEventListener('click', () => view(home.pos.toArray(), home.target.toArray()));
if (matchMedia('(prefers-reduced-motion: reduce)').matches) { state.speed = 0.5; $('speed').value = '0.5'; }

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
let loadToken = 0, exploreMod = null;
async function route() {
  const id = (location.hash || '#explore').slice(1).split(/[/-]/)[0];
  const key = MODULES[id] ? id : 'explore';
  if ((key === 'explore' || key === 'tour') && current && current === exploreMod && ctx) { exploreMod.route?.(ctx); return; }
  for (const a of document.querySelectorAll('#nav a')) a.classList.toggle('on', a.getAttribute('href') === '#' + key);
  const token = ++loadToken;
  if (current) { current.dispose?.(ctx); scene.remove(ctx.root); }
  labels.forEach(L => L.el.remove()); labels = [];
  current = null;
  state.xray = false; $('xray').setAttribute('aria-pressed', 'false');
  $('phaseNow').replaceChildren(); $('controls').replaceChildren(); facts([]); phases([]);
  $('microBox').hidden = false; $('graphCap').textContent = ''; $('microCap').textContent = '';
  const mod = (await MODULES[key]()).default;
  if (token !== loadToken) return;
  const root = new THREE.Group(); scene.add(root);
  ctx = {
    THREE, root, scene, camera, controls, renderer, state,
    load, label, view, info, facts, phases, setPhase, headline, find, out,
    controls: (defs, cb) => controlsUI(defs, cb),
    orbit: controls,
    microCaption: (t, sub = '') => { const f = $('microCap'); f.replaceChildren(document.createTextNode(t)); if (sub) { const s = document.createElement('small'); s.textContent = sub; f.append(s); } },
    hideMicro: () => { $('microBox').hidden = true; },
    graphCaption: t => { $('graphCap').textContent = t; },
    clearLabels: () => { labels.forEach(L => L.el.remove()); labels = []; },
    alive: () => token === loadToken,
  };
  controls.autoRotate = false;
  state.t = 0;
  try {
    await mod.init(ctx);
  } catch (err) {
    console.error(err);
    $('loading').hidden = false; $('loading').textContent = 'Could not load this view: ' + err.message;
    return;
  }
  if (token !== loadToken) { scene.remove(root); return; }
  current = mod;
  if (key === 'explore' || key === 'tour') exploreMod = mod;
  document.title = 'Human body explorer';
  $('panel').scrollTop = 0;
}
addEventListener('hashchange', route);

// ---------- loop
const clock = new THREE.Clock();
const microCv = $('micro'), graphCv = $('graph');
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
      if (current.drawMicro && !$('microBox').hidden) { const m = fit(microCv); current.drawMicro(m.g, m.w, m.h, state.t, ctx); }
      if (current.drawGraph) { const m = fit(graphCv); current.drawGraph(m.g, m.w, m.h, state.t, ctx); }
    } catch (err) { console.error(err); }
  }
  renderer.render(scene, camera);
  updateLabels();
  requestAnimationFrame(frameLoop);
}
resize();
route();
requestAnimationFrame(frameLoop);
}
