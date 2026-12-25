// The 3D view: renderer, lights, camera, model loading, labels on the model, picking and the frame loop.
// Loaded only when a page needs a model (explore and tours), so the home page and the library open without three.js.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { navigate } from './router.js';
import { createOrient } from './orient.js';

/**
 * @param {{canvas: HTMLCanvasElement, labelLayer: HTMLElement, reduced: boolean, ui: {showLabels: boolean},
 *   progress: object, showProgress: () => void, onFrame: (dt: number) => void, onPick: (ray: THREE.Raycaster) => void,
 *   onSpace: () => void}} o
 */
/** True where WebGL is drawn by the processor instead of a graphics chip (no driver, a virtual machine, a test robot):
 *  every pixel then costs main-thread time, so the view draws fewer of them and skips smoothing and shadows. */
function softwareGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
    const dbg = gl?.getExtension('WEBGL_debug_renderer_info');
    const name = dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : '';
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  } catch { return false; }
}
export function createStage({ canvas, labelLayer, reduced, ui, progress, showProgress, onFrame, onPick, onSpace }) {
  const software = softwareGL();
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: !software, alpha: true });
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(software ? 0.75 : Math.min(devicePixelRatio, 2));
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

  const ins = { l: 0, b: 0, tl: 0, tb: 0 };   // how far a card covers the view (see inset)
  function resize() {
    for (const L of labels) L.w = L.h = 0;   // measured again: the text size or the width may have changed
    const r = canvas.parentElement.getBoundingClientRect();
    renderer.setSize(r.width, r.height, false);
    camera.aspect = r.width / Math.max(1, r.height);
    if (ins.l || ins.b) camera.setViewOffset(r.width, r.height, -ins.l / 2, ins.b / 2, r.width, r.height);
    camera.updateProjectionMatrix();
    post?.setSize(r.width, r.height);
    if (lastFit) view(lastFit.pos, lastFit.target, true, lastFit.fit);
  }
  new ResizeObserver(resize).observe(canvas.parentElement);

  // ---------- contact shadows (ambient occlusion): creases, folds and packed parts darken where they meet, as real
  // tissue does under light. Loaded after the first model, on devices with room for it; the first slow stretch turns
  // it off again. See-through layers, glows, particles and lines are left out of the depth it is worked out from.
  let post = null, postOff = false;
  async function startPost() {
    if (post || postOff) return;
    const { GTAOPass } = await import('three/addons/postprocessing/GTAOPass.js');   // i18n-ignore: a module path
    if (post || postOff) return;
    const r = canvas.parentElement.getBoundingClientRect();
    const ao = new GTAOPass(scene, camera, r.width, r.height);   // CSS pixels: half resolution on a sharp screen, which is plenty
    ao.blendIntensity = 0.5; ao.renderToScreen = true;
    const solid = o => !o.material.transparent && o.material.depthWrite !== false && o.material.opacity >= 0.99;
    const over = ao.renderOverride.bind(ao), hid = [];
    ao.renderOverride = (...a) => {
      scene.traverseVisible(o => { if ((o.isMesh && !solid(o)) || o.isPoints || o.isLine || o.isSprite) hid.push(o); });
      for (const o of hid) o.visible = false;
      over(...a);
      for (const o of hid) o.visible = true;
      hid.length = 0;
    };
    // the picture is already on the canvas: only multiply the shadow onto it (skip the pass's copy of the scene)
    const pass = ao.renderPass.bind(ao);
    ao.renderPass = (rr, m, t, ...rest) => { if (m !== ao.copyMaterial || t) pass(rr, m, t, ...rest); };
    const NONE = { texture: null };   // the pass reads the scene from here only to copy it, which is skipped
    post = { ao, setSize: (w, h) => ao.setSize(w, h), render: () => ao.render(renderer, null, NONE) };
  }
  function stopPost() { postOff = true; if (post) { post.ao.dispose(); post = null; } }
  const postOk = !reduced && !software && typeof matchMedia === 'function' && !matchMedia('(max-width: 820px), (pointer: coarse)').matches
    && (navigator.hardwareConcurrency || 4) > 4 && !/[?&]ao=0/.test(location.search);

  // ---------- loading
  const loader = new GLTFLoader();
  // Draco decoder files are copied from three's package into public/draco/ (scripts/copy-draco.mjs).
  loader.setDRACOLoader(new DRACOLoader().setDecoderPath(import.meta.env.BASE_URL + 'draco/'));
  const cache = {};
  const MODELS = import.meta.env.BASE_URL + 'models/';
  const onProg = name => e => { progress[name] = { done: e.loaded, total: e.total || e.loaded * 1.2 }; showProgress(); };
  function finish(name, g) { progress[name].done = progress[name].total = progress[name].total || 1; showProgress(); return g; }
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
  let labels = [];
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
  function clearLabels() { labels.forEach(L => L.el.remove()); labels = []; }
  const _v = new THREE.Vector3();
  function updateLabels() {
    const r = canvas.getBoundingClientRect();
    const placed = [];
    for (const L of labels) {
      _v.copy(L.pos);
      if (L.obj) L.obj.localToWorld(_v);
      _v.project(camera);
      let vis = ui.showLabels && !L.hidden && _v.z < 1 && Math.abs(_v.x) < 1.05 && Math.abs(_v.y) < 1.05 && (!L.obj || L.obj.visible !== false);
      const sx = (_v.x * 0.5 + 0.5) * r.width, sy = (-_v.y * 0.5 + 0.5) * r.height;
      const w = vis ? (L.w ||= L.el.offsetWidth || 120) : 0, h = vis ? (L.h ||= L.el.offsetHeight || 22) : 0;
      const right = r.width - (r.width < 600 ? 58 : 6);   // on a phone the buttons run down the right edge
      const flip = vis && sx + w > right && sx - w > 6;   // no room on the right: the name goes on the dot's left
      const x0 = flip ? sx - w : sx;
      if (vis && labels.length > 3 && !L.el.classList.contains('pick')) {          // drop labels that would overlap one already placed
        if (placed.some(p => Math.abs(p[1] - sy) < (p[3] + h) / 2 && x0 < p[0] + p[2] && p[0] < x0 + w)) vis = false;
        else placed.push([x0, sy, w, h]);
      }
      L.el.classList.toggle('hide', !vis);
      L.el.classList.toggle('flip', flip);
      if (vis) L.el.style.transform = flip ? `translate(${sx}px, ${sy}px) translate(calc(7px - 100%),-50%)` : `translate(${sx}px, ${sy}px) translate(-7px,-50%)`;
    }
  }

  // ---------- camera framing
  let camTween = null;
  const home = { pos: new THREE.Vector3(0, 0, 3), target: new THREE.Vector3() };
  let lastFit = null;
  /** pos: camera position (its direction from target is kept); fit: [width, height] of what must be visible.
   *  instant: true jumps there, 'home' only makes it where "reset view" goes. */
  function view(pos, target, instant = false, fit = null) {
    if (postOk) startPost();
    home.pos.set(...pos); home.target.set(...target);
    lastFit = fit ? { pos, target, fit } : null;
    if (fit) {
      const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      const d = Math.max(fit[0] / 2 / (tanV * camera.aspect), fit[1] / 2 / tanV) * (camera.aspect < 1 ? 1.25 : 1.08);
      home.target.y += fit[1] * 0.06;            // leave room for the headline
      home.pos.sub(new THREE.Vector3(...target)).normalize().multiplyScalar(d).add(home.target);
    }
    if (instant === 'home') return;   // only remember it: where "reset view" goes
    if (instant) { camera.position.copy(home.pos); controls.target.copy(home.target); camTween = null; return; }
    camTween = { p0: camera.position.clone(), t0: controls.target.clone(), p1: home.pos.clone(), t1: home.target.clone(), k: 0 };
  }
  const resetView = () => view(home.pos.toArray(), home.target.toArray());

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

  // ---------- picking
  const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
  let downAt = null;
  canvas.addEventListener('pointerdown', e => { downAt = [e.clientX, e.clientY]; });
  canvas.addEventListener('pointerup', e => {
    if (!downAt || Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) > 5) return;
    const r = canvas.getBoundingClientRect();
    ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
    ray.setFromCamera(ndc, camera);
    onPick(ray);
  });

  // ---------- keyboard on the view: turn, zoom, play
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
    else if (e.key === ' ') { onSpace(); e.preventDefault(); }
  });

  // ---------- loop
  const clock = new THREE.Clock();
  // a device that cannot keep up draws fewer pixels: after a slow stretch, the resolution steps down (never below 1)
  let dpr = renderer.getPixelRatio(); const slow = [];
  function adapt(raw) {
    if (raw > 0.25 || document.hidden || (dpr <= 1 && !post) || software) return;   // a throttled or hidden tab says nothing about speed
    slow.push(raw); if (slow.length < 90) return;
    const med = slow.sort((a, b) => a - b)[45]; slow.length = 0;
    if (med > 0.028 && post) { stopPost(); return; }   // the contact shadows go first
    if (med > 0.028) { dpr = Math.max(1, dpr - 0.25); renderer.setPixelRatio(dpr); }   // keeps the size and the view
  }
  function frameLoop() {
    const raw = clock.getDelta(); adapt(raw);
    const dt = Math.min(raw, 0.05);
    if (camTween) {
      camTween.k = Math.min(1, camTween.k + dt * 1.6);
      const e = 1 - (1 - camTween.k) ** 3;
      camera.position.lerpVectors(camTween.p0, camTween.p1, e);
      controls.target.lerpVectors(camTween.t0, camTween.t1, e);
      if (camTween.k >= 1) camTween = null;
    }
    stepInset(dt);
    controls.update();
    orient.update();
    onFrame(dt);
    if (post) {
      post.ao.updateGtaoMaterial({ radius: Math.max(1e-4, camera.position.distanceTo(controls.target) * 0.03) });   // the same look at every scale
      renderer.render(scene, camera); post.render();
    } else renderer.render(scene, camera);
    updateLabels();
    requestAnimationFrame(frameLoop);
  }
  resize();
  requestAnimationFrame(frameLoop);

  // ---------- a card over the view (a step's caption): the picture's centre moves into the space left free
  function inset(l, b) { ins.tl = l; ins.tb = b; }
  function stepInset(dt) {
    if (ins.l === ins.tl && ins.b === ins.tb) return;
    const k = reduced ? 1 : Math.min(1, dt * 6);
    ins.l += (ins.tl - ins.l) * k; ins.b += (ins.tb - ins.b) * k;
    if (Math.abs(ins.l - ins.tl) < 0.5 && Math.abs(ins.b - ins.tb) < 0.5) { ins.l = ins.tl; ins.b = ins.tb; }
    const r = canvas.getBoundingClientRect();
    if (!ins.l && !ins.b) camera.clearViewOffset();
    else camera.setViewOffset(r.width, r.height, -ins.l / 2, ins.b / 2, r.width, r.height);
  }
  // ---------- a picture of the view at a set size (Full HD, 4K), drawn once off screen: the visible canvas keeps its size.
  // Returns a 2D canvas with the scene and where each shown label lands on it. Throws 'too-big' past the device's limit.
  function renderAt(w, h) {
    const gl = renderer.getContext(), vp = gl.getParameter(gl.MAX_VIEWPORT_DIMS), rb = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
    if (w > Math.min(vp[0], rb) || h > Math.min(vp[1], rb)) throw new Error('too-big');   // i18n-ignore: an error code
    const size = renderer.getSize(new THREE.Vector2()), pr = renderer.getPixelRatio(), fov = camera.fov, aspect = camera.aspect;
    // the same picture, widened to the new shape: a wide view keeps its width, a tall phone view keeps its middle
    const va = size.x / Math.max(1, size.y), ta = w / h, tanV = Math.tan(THREE.MathUtils.degToRad(fov / 2));
    const k = va > ta ? va / ta : va >= 1 ? 1 : Math.max(0.6, va);
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(tanV * k));
    camera.clearViewOffset(); camera.aspect = ta; camera.updateProjectionMatrix();
    renderer.setPixelRatio(1); renderer.setSize(w, h, false);
    const out = document.createElement('canvas'); out.width = w; out.height = h;
    const shown = [];
    try {
      post?.setSize(w, h);
      renderer.render(scene, camera); post?.render();
      out.getContext('2d').drawImage(canvas, 0, 0);   // straight after drawing, before the frame is cleared
      for (const L of labels) {
        if (!ui.showLabels || L.hidden || L.el.classList.contains('hide') || (L.obj && L.obj.visible === false)) continue;
        _v.copy(L.pos); if (L.obj) L.obj.localToWorld(_v); _v.project(camera);
        if (_v.z >= 1 || Math.abs(_v.x) > 1 || Math.abs(_v.y) > 1) continue;
        shown.push({ text: L.el.textContent, x: (_v.x * 0.5 + 0.5) * w, y: (-_v.y * 0.5 + 0.5) * h, pick: L.el.classList.contains('pick'), el: L.el });
      }
    } finally {
      camera.fov = fov; camera.aspect = aspect;
      renderer.setPixelRatio(pr); renderer.setSize(size.x, size.y, false);
      if (ins.l || ins.b) camera.setViewOffset(size.x, size.y, -ins.l / 2, ins.b / 2, size.x, size.y);
      camera.updateProjectionMatrix();
      post?.setSize(size.x, size.y);
    }
    return { canvas: out, labels: shown };
  }
  return { THREE, scene, camera, renderer, controls, load, label, clearLabels, view, resetView, resize, orient, inset, renderAt };
}
