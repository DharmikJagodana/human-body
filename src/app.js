// Core: panel UI, loading screen, routing and keys. The 3D view (three.js) lives in stage.js and is loaded only
// by pages that show a model, so the home page and the library open fast.
import './style.css';
import { t, N_, num, initI18n, LANGS, getLang, inEnglish, numNodes } from './i18n/index.js';
import { flag } from './flags.js';
import { parse, langFromPath, upgradeHash, interceptLinks, navigate, inLanguage, href } from './router.js';
import { isStale, reloadForNewBuild } from './stale.js';
import { gloss, initGlossary } from './glossary.js';

{
const $ = id => document.getElementById(id);
const MODULES = {
  explore: () => import('./modules/explore.js'),
  gallery: () => import('./modules/gallery.js'),
  lessons: () => import('./modules/lessons.js'),
  pages: () => import('./modules/pages.js'),
};

// ---------- the 3D view, loaded on first use
const canvas = $('gl');
const hasWebGL = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } })();
const ui = { showLabels: true };
let S = null, stageP = null;
/** The 3D view, or null where the browser has no WebGL (the page's own text stays readable; say why there is no view). */
function getStage() {
  if (!hasWebGL) {
    if (!$('stage').querySelector('.nowebgl')) { const p = mk('p', 'nowebgl', t('app.3d_view_needs_webgl_which')); $('stage').append(p); }
    return Promise.resolve(null);
  }
  return stageP ||= import('./stage.js').then(m => (S = m.createStage({
    canvas, labelLayer: $('labels'), reduced, ui, progress, showProgress,
    onFrame: frame, onPick: pick, onSpace: () => $('play').click(),
  })));
}
const resize = () => S?.resize();
// for the lesson worksheet (src/lessons/worksheet.js), which visits each stop and keeps a picture of it: is a model
// still loading, and a picture of the view at a set size
globalThis.hbView = { busy: () => ld.active || !S, renderAt: (w, h) => S.renderAt(w, h) };
// a caption over the view moves the picture's centre into the space it leaves: up when it spans the bottom,
// away from it when it sits as a narrow card at one side (the left, or the right in Arabic, Persian and Urdu)
function captionInset() {
  const box = $('caption'), st = $('stage');
  if (!S || !box || !st) return;
  if (box.hidden) return S.inset(0, 0);
  const b = box.getBoundingClientRect(), r = st.getBoundingClientRect();
  if (!b.width || !r.width) return S.inset(0, 0);
  if (b.width > r.width * 0.6) S.inset(0, Math.max(0, r.bottom - b.top));
  else if (b.left + b.width / 2 < r.left + r.width / 2) S.inset(Math.max(0, b.right - r.left), 0);
  else S.inset(-Math.max(0, r.right - b.left), 0);   // a card on the right: a negative inset moves the picture left
}
new ResizeObserver(captionInset).observe($('caption'));

// ---------- loading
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
// ---------- details sheet
const state = { playing: true, speed: 1, xray: false, t: 0 };
let current = null, ctx = null, phaseIdx = -1, phasesList = [];
const mk = (tag, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const olPhases = mk('ol', 'phases');
const dlFacts = mk('dl', 'facts');
const mobile = matchMedia('(max-width: 820px) and (orientation: portrait), (max-width: 560px)');

function info({ tag = '', title = '', lead = '' }) {
  $('tag').textContent = tag; $('title').textContent = title; $('lead').textContent = lead; $('lead').hidden = !lead;
  gloss($('lead'));
}
function facts(list) {
  dlFacts.replaceChildren();
  for (const [k, v] of list) { const d = mk('div'), dt = mk('dt'), dd = mk('dd'); dt.append(...numNodes(k)); dd.append(...numNodes(v)); d.append(dt, dd); dlFacts.append(d); }
}
function phases(list, { onPick = null } = {}) {
  phasesList = list; phaseIdx = -1;
  olPhases.replaceChildren();
  list.forEach(([name, body], i) => {
    const li = mk('li'), b = mk('button');
    b.type = 'button';
    b.append(mk('span', 'n', String(i + 1)), mk('b', '', name));
    const pick = () => { if (onPick) onPick(i); else setPhase(i, true); };
    b.addEventListener('click', pick);
    const p = mk('p', 'body', body);   // beside the button, not in it: its underlined words are buttons of their own
    p.addEventListener('click', e => { if (!e.target.closest('.gl')) pick(); });
    li.append(b, p); olPhases.append(li);
  });
  gloss([...olPhases.querySelectorAll('.body')]);   // each term once in the whole run of steps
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
  box.append(inEnglish(mk('p', 'cap-title', c.title), !!c.titleEn));   // a part's name stays in English
  if (c.text) box.append(gloss(mk('p', 'cap-text', c.text)));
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
    b.addEventListener('click', () => { for (const x of btns) x.sel(x.b === b); openSheet(true); showTab(b, true); });
    b.addEventListener('keydown', e => {
      const i0 = btns.findIndex(x => x.b === b), n = btns.length;
      const j = { ArrowRight: (i0 + 1) % n, ArrowLeft: (i0 - 1 + n) % n, Home: 0, End: n - 1 }[e.key]; if (j === undefined) return;
      btns[j].b.click(); btns[j].b.focus(); e.preventDefault();
    });
    btns.push({ b, sel }); tl.append(b); panes.append(pane);
  }
  $('sheetScroll').scrollTop = 0;
  tl.scrollLeft = 0; tabEdges(); const on = btns.find(x => x.b.getAttribute('aria-selected') === 'true'); if (on) showTab(on.b);
  if (had && !document.activeElement?.isConnected || had && document.activeElement === document.body) refocus();
}
/** Mark which ends of the tab row have more tabs past them; the CSS fades those edges. */
function tabEdges() {
  const tl = $('tabs'), max = tl.scrollWidth - tl.clientWidth;
  const pos = Math.abs(tl.scrollLeft);   // how far from the start: scrollLeft runs negative in Arabic, Persian and Urdu
  tl.classList.toggle('more-s', max > 1 && pos > 1);
  tl.classList.toggle('more-e', max > 1 && pos < max - 1);
}
/** Scroll the tab row (only it) so a tab sits clear of the faded edges. */
function showTab(b, smooth) {
  const tl = $('tabs'), pad = 48, r = tl.getBoundingClientRect(), br = b.getBoundingClientRect(), x = br.left - r.left - tl.clientLeft + tl.scrollLeft, w = br.width;
  let to = tl.scrollLeft;
  if (x - pad < to) to = x - pad; else if (x + w + pad > to + tl.clientWidth) to = x + w + pad - tl.clientWidth;
  const max = tl.scrollWidth - tl.clientWidth, lo = document.dir === 'rtl' ? -max : 0;   // scrollLeft runs from -max to 0 right to left
  to = Math.min(lo + max, Math.max(lo, to));
  if (to !== tl.scrollLeft) tl.scrollTo({ left: to, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
}
$('tabs').addEventListener('scroll', tabEdges, { passive: true });
new ResizeObserver(tabEdges).observe($('tabs'));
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
function setSpeed(v) { state.speed = v; const b = $('speed'); b.textContent = ({ 0.25: '¼', 0.5: '½' }[v] ?? num(v)) + '×'; b.setAttribute('aria-label', t('app.speed_s', { s: b.textContent })); }
$('speed').addEventListener('click', () => setSpeed(SPEEDS[(SPEEDS.indexOf(state.speed) + 1) % SPEEDS.length]));
$('xray').addEventListener('click', () => {
  state.xray = !state.xray; $('xray').setAttribute('aria-pressed', String(state.xray));
  current?.xray?.(state.xray, ctx);
});
$('labelsBtn').addEventListener('click', () => {
  ui.showLabels = !ui.showLabels; $('labelsBtn').setAttribute('aria-pressed', String(ui.showLabels));
});
$('resetView').addEventListener('click', () => S?.resetView());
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

// picking: the stage casts the ray, the view decides what a click on a part does
function pick(ray) {
  if (!current?.pick || !ctx?.root) return;
  const hit = ray.intersectObject(ctx.root, true).find(h => h.object.visible && h.object.isMesh && !h.object.isInstancedMesh);
  current.pick(hit?.object || null, ctx, ray);
}

// ---------- routing
const ROUTES = { home: 'gallery', tours: 'gallery', library: 'gallery', glossary: 'gallery', explore: 'explore', tour: 'explore', lessons: 'lessons', quiz: 'lessons', lesson: 'lessons', systems: 'pages', molecules: 'pages', elements: 'pages', support: 'pages', offline: 'pages' };
let loadToken = 0, exploreMod = null;
let routed = false;
// a lesson being followed shows its own strip on the explorer's pages (src/lessons/bar.js, loaded only then)
function lessonBar() {
  let on = false; try { on = !!sessionStorage.getItem('hb:lesson'); } catch { /* private mode */ }
  if (on || document.getElementById('lessonBar')) import('./lessons/bar.js').then(m => m.draw()).catch(() => {});
}
async function route() {
  await routeView();
  lessonBar();
}
async function routeView() {
  const first = !routed; routed = true;
  const key = parse().kind;
  const mod = key === 'glossary' && parse().id ? 'pages' : ROUTES[key];   // one body word is a text page
  if (mod !== 'explore' && document.body.classList.contains('present')) setPresent(false);   // nothing to present on the home page
  for (const a of document.querySelectorAll('#nav a')) {
    const on = a.dataset.key === (key === 'tour' ? 'explore' : key);
    a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  const focusHeading = () => { if (first) return; const h = mod === 'explore' ? $('title') : document.querySelector('#homeView h1'); h?.focus({ preventScroll: mod === 'explore' }); };
  if (mod === 'explore' && current && current === exploreMod && ctx) { await exploreMod.route?.(ctx); focusHeading(); return; }
  if (mod === 'gallery' && current?.isGallery && ctx) { current.route?.(ctx); return; }
  if (mod === 'lessons' && current?.isLessons && ctx) { await current.route(ctx); return; }
  if (mod === 'pages' && current?.isPages && ctx) { current.route(ctx); return; }
  const token = ++loadToken;
  if (current) { current.dispose?.(ctx); if (ctx.root) S.scene.remove(ctx.root); }
  S?.clearLabels();
  current = null;
  state.xray = false; $('xray').setAttribute('aria-pressed', 'false');
  caption(null); facts([]); phases([]); sheet(); openSheet(false);
  let m, st = null;
  try {
    [m, st] = await Promise.all([MODULES[mod]().then(x => x.default), mod === 'explore' ? getStage() : null]);
  }
  catch (err) {   // most often: the site was redeployed since this page loaded
    if (isStale(err) && reloadForNewBuild()) return;
    console.error(err); loading({ error: t('app.view_could_not_load_error', { error: err.message }) }); return;
  }
  if (token !== loadToken) return;
  if (mod === 'explore' && !st) { loading(null); return; }   // no WebGL: the page's text and the note say why
  const root = st ? new st.THREE.Group() : null; if (root) st.scene.add(root);
  ctx = {
    state, loading, info, facts, phases, describe: text => canvas.setAttribute('aria-label', text), setPhase, headline, caption, sheet, openSheet, find, mk,
    el: { phases: olPhases, facts: dlFacts },
    alive: () => token === loadToken,
  };
  if (st) {
    Object.assign(ctx, { THREE: st.THREE, root, scene: st.scene, camera: st.camera, renderer: st.renderer, load: st.load, label: st.label, view: st.view,
      orbit: st.controls, orient: o => st.orient.set(o), clearLabels: st.clearLabels, renderAt: st.renderAt,
      setHome: (pos, target, fit) => st.view(pos, target, 'home', fit), reduced });
    st.controls.autoRotate = false;
    st.orient.set(null);
  }
  state.t = 0;
  if (import.meta.env.DEV) window.__hb = ctx;
  try {
    await m.init(ctx);
  } catch (err) {
    console.error(err);
    loading({ error: t('app.view_could_not_load_error', { error: err.message }) });
    return;
  }
  if (token !== loadToken) { if (root) st.scene.remove(root); return; }
  current = m;
  if (mod === 'explore') exploreMod = m;
  focusHeading();
}
addEventListener('popstate', route);
addEventListener('hb:route', route);
addEventListener('hashchange', () => { const before = location.pathname; upgradeHash(); if (location.pathname !== before) route(); });   // an old #explore-… link

// ---------- each frame (the stage calls this between moving the camera and drawing)
function frame(dt) {
  const sdt = state.playing ? dt * state.speed : 0;
  state.t += sdt;
  if (current && ctx) {
    try {
      current.update?.(state.t, sdt, ctx, dt);
    } catch (err) { console.error(err); }
  }
}
// keyboard: everything the mouse does, plus shortcuts (press ? for the list); turning and zooming are in stage.js
canvas.tabIndex = 0;
canvas.setAttribute('role', 'img');

const KEYS = [
  [['←', '→', '↑', '↓'], N_('app.turn_model_3d_view_must')],
  [['+', '−'], N_('app.zoom_in_out')],
  [['K'], N_('app.pause_play_motion')], [['S'], N_('app.change_speed')], [[',', '.'], N_('app.previous_next_phase')], [['X'], N_('common.x_ray_see_through')], [['L'], N_('app.show_hide_labels')], [['M'], N_('measure.title')],
  [['R'], N_('app.reset_view')], [['P'], N_('app.presentation_keys')], [['[', ']'], N_('app.previous_next_step')], [['/'], N_('app.search')], [['T'], N_('app.light_dark_theme')], [['A'], N_('app.change_text_size')],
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
// text size: normal, larger, largest; the header and the buttons on the 3D view keep theirs (style.css)
const TEXT_SIZES = [['', N_('page.text_size_normal')], ['l', N_('app.text_size_larger')], ['xl', N_('app.text_size_largest')]];
function applyTextSize(ts, save) {
  const root = document.documentElement;
  if (ts) root.dataset.ts = ts; else delete root.dataset.ts;
  const label = t(TEXT_SIZES.find(x => x[0] === ts)[1]);
  $('tsBtn').setAttribute('aria-label', label); $('tsBtn').title = label;
  if (save) try { if (ts) localStorage.setItem('hb:ts', ts); else localStorage.removeItem('hb:ts'); } catch {}
  if (save) requestAnimationFrame(() => S?.resize());   // the panel may have grown: refit the view
}
$('tsBtn').addEventListener('click', () => {
  const i = TEXT_SIZES.findIndex(x => x[0] === (document.documentElement.dataset.ts || ''));
  applyTextSize(TEXT_SIZES[(i + 1) % TEXT_SIZES.length][0], true);
});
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
    case 'a': case 'A': e.preventDefault(); $('tsBtn').click(); break;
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
      else if (e.key === 'm' || e.key === 'M') press('measureBtn');
      else if (e.key === 'r' || e.key === 'R') press('resetView');
      else if (e.key === ',' || e.key === '.') { const b = document.querySelector(`#readout [data-k=${e.key === ',' ? 'phase-prev' : 'phase-next'}]`); if (b) { e.preventDefault(); b.click(); } }
      else if (e.key === '[' || e.key === ']') { const b = $('caption').querySelector(e.key === '[' ? '[data-k=prev]' : '[data-k=next]'); if (b && !b.disabled) { e.preventDefault(); b.click(); } }
  }
});

// ---------- offline: the service worker keeps what is opened (src/sw.js); the browser's install offer is kept for the
// /offline/ page's Install button (src/offline.js); a note in the header says when the connection is gone
addEventListener('beforeinstallprompt', e => { e.preventDefault(); window.__hbInstall = e; });
function offlineWatch() {
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    const reg = () => navigator.serviceWorker.register('/sw.js').catch(() => {});
    if (document.readyState === 'complete') reg(); else addEventListener('load', reg, { once: true });
  }
  const pill = mk('span', 'offline-pill', t('offline.pill'));
  pill.title = t('offline.pill_title'); pill.setAttribute('role', 'status'); pill.hidden = navigator.onLine;
  $('toprest').prepend(pill);
  addEventListener('online', () => { pill.hidden = true; });
  addEventListener('offline', () => { pill.hidden = false; });
}

// ---------- languages: a menu of plain links to the same page in each language, each with its flag
function languageMenu() {
  if (LANGS.length < 2) return;
  const cur = LANGS.find(L => L.code === getLang()) || LANGS[0];
  const names = (() => { try { return new Intl.DisplayNames([getLang()], { type: 'language' }); } catch { return null; } })();
  const wrap = mk('div', 'lang'), btn = mk('button', 'lang-btn'), list = mk('ul', 'lang-list');
  btn.type = 'button'; btn.setAttribute('aria-expanded', 'false'); btn.setAttribute('aria-controls', 'langList');
  btn.setAttribute('aria-label', t('app.language') + ': ' + cur.name);
  btn.innerHTML = flag(cur.flag) + '<span class="lang-name"></span><span class="lang-code"></span><svg class="chev" viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg>';   // i18n-ignore: markup, the names are set as text below
  btn.querySelector('.lang-name').textContent = cur.name; btn.querySelector('.lang-code').textContent = cur.code.toUpperCase();
  list.id = 'langList'; list.hidden = true; list.setAttribute('aria-label', t('app.language'));
  for (const L of LANGS) {
    const a = mk('a'); a.href = inLanguage(L.code); a.lang = L.code; a.hreflang = L.code;
    if (L.code === cur.code) a.setAttribute('aria-current', 'true');
    a.innerHTML = flag(L.flag);
    a.append(mk('span', 'ln', L.name));
    const other = names?.of(L.code);
    if (other && other.toLowerCase() !== L.name.toLowerCase()) { const sm = mk('small', '', other); sm.lang = getLang(); a.append(sm); }
    const li = mk('li'); li.append(a); list.append(li);
  }
  const open = on => {
    list.hidden = !on; btn.setAttribute('aria-expanded', String(on));
    if (on) (list.querySelector('[aria-current]') || list.querySelector('a')).focus();
  };
  btn.addEventListener('click', () => open(list.hidden));
  wrap.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !list.hidden) { e.stopPropagation(); open(false); btn.focus(); }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !list.hidden) {
      e.preventDefault();
      const as = [...list.querySelectorAll('a')], i = as.indexOf(document.activeElement);
      as[(i + (e.key === 'ArrowDown' ? 1 : -1) + as.length) % as.length].focus();
    }
  });
  document.addEventListener('pointerdown', e => { if (!wrap.contains(e.target) && !list.hidden) open(false); });
  wrap.addEventListener('focusout', e => { if (!wrap.contains(e.relatedTarget) && e.relatedTarget) open(false); });
  wrap.append(btn, list);
  $('toprest').prepend(wrap);
}

(async () => {
  await initI18n(langFromPath());
  document.body.classList.add('live');
  upgradeHash();
  document.querySelector('a.brand').href = href('home');   // the header's links stay in this language
  for (const a of document.querySelectorAll('#nav a')) a.href = href(a.dataset.key);
  languageMenu();
  offlineWatch();
  applyTheme(document.documentElement.dataset.theme);
  applyTextSize(document.documentElement.dataset.ts || '');
  setSpeed(reduced ? 0.5 : state.speed);   // its label in this language and digits
  interceptLinks();
  initGlossary();
  await route();
  // the 3D engine's files are downloaded while the reader looks at a text page, so opening a model is quick; only
  // downloaded, not run, so the page stays responsive (not on Save-Data or a slow connection)
  const slowNet = navigator.connection?.saveData || /(^|-)2g$/.test(navigator.connection?.effectiveType || '');
  const prefetch = () => (window.requestIdleCallback || setTimeout)(() => {
    if (S) return;
    for (const u of document.querySelector('meta[name="hb-prefetch"]')?.content.split(' ').filter(Boolean) || []) {
      // with the offline service worker in charge, a plain fetch also keeps the file for use without internet
      if (navigator.serviceWorker?.controller) { fetch(u).catch(() => {}); continue; }
      const l = document.createElement('link'); l.rel = 'prefetch'; l.as = 'script'; l.crossOrigin = ''; l.href = u; document.head.append(l);
    }
  }, { timeout: 5000 });
  if (!S && hasWebGL && !slowNet) document.readyState === 'complete' ? prefetch() : addEventListener('load', prefetch, { once: true });
})();
}
