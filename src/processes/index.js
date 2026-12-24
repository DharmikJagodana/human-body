// Processes: the real motion of a model (a heartbeat, a breath, a nerve impulse), run on its actual parts.
// Each module exports { rate, period, title, setup(kit) → { update(p, T, dt), readout } }.
//   rate    real seconds that pass per second on screen (1/3 = slowed 3×)
//   period  length of one cycle in real seconds; p is the fraction of the current cycle
import { makeKit, drawChart, ink } from './kit.js';
import { t, num } from '../i18n/index.js';
import { isStale, reloadForNewBuild } from '../stale.js';
// Text: modules mark their words with N_() (titles, labels, notes, status lines); they are translated here,
// where they are shown. Status lines built from numbers use t('… {n} …', { n }) in the module itself.

const pick = (imp, key) => () => imp().then(m => ({ default: m.default[key] }));
const channels = () => import('./channels.js'), gut = () => import('./gut.js'), bc = () => import('./blood_cells.js'), mc = () => import('./more_cells.js'), ts = () => import('./tissues.js'), ml = () => import('./molecules.js');
const REG = {
  heart: () => import('./heart.js'),
  lungs: () => import('./breathing.js'),
  alveolus: () => import('./alveolus.js'),
  hemoglobin: () => import('./hemoglobin.js'),
  heme: () => import('./heme.js'),
  atp_synthase: () => import('./atp_synthase.js'),
  myosin: () => import('./myosin.js'),
  sarcomere: () => import('./sarcomere.js'),
  neuron: () => import('./neuron.js'),
  synapse: () => import('./synapse.js'),
  nmj: () => import('./synapse.js'),
  leg: () => import('./walk.js'),
  stomach: () => import('./stomach.js'),
  blood: () => import('./blood.js'),
  capillary: () => import('./blood.js'),
  k_channel: pick(channels, 'kChannel'),
  aquaporin: pick(channels, 'aquaporin'),
  na_k_pump: pick(channels, 'pump'),
  insulin: pick(() => import('./insulin.js'), 'hexamer'),
  pancreatic_islet: pick(() => import('./insulin.js'), 'islet'),
  small_intestine: pick(gut, 'small'),
  large_intestine: pick(gut, 'large'),
  villus: pick(gut, 'villus'),
  gastric_pit: pick(gut, 'gastricPit'),
  liver_lobule: pick(gut, 'lobule'),
  glomerulus: pick(() => import('./kidney.js'), 'glomerulus'),
  kidneys: pick(() => import('./kidney.js'), 'kidneys'),
  eye: () => import('./eye.js'),
  cardiomyocyte: pick(() => import('./cells.js'), 'cardiomyocyte'),
  mitochondrion: pick(() => import('./cells.js'), 'mitochondrion'),
  parietal_cell: pick(() => import('./cells.js'), 'parietal'),
  enterocyte: pick(() => import('./cells.js'), 'enterocyte'),
  myoglobin: pick(() => import('./cells.js'), 'myoglobin'),
  retina: pick(() => import('./vision.js'), 'retina'),
  brain: pick(() => import('./vision.js'), 'visualPath'),
  rhodopsin: pick(() => import('./vision.js'), 'rhodopsin'),
  ear: pick(() => import('./hearing.js'), 'ear'),
  organ_of_corti: pick(() => import('./hearing.js'), 'corti'),
  // a tour can ask for another process on a model (TOURS[].proc): the brain on the hearing tour
  'brain:hearing': pick(() => import('./hearing.js'), 'auditoryPath'),
  arm: () => import('./arm.js'),
  liver: () => import('./liver.js'),
  larynx: () => import('./larynx.js'),
  pancreas: pick(() => import('./glands.js'), 'pancreas'),
  spleen: pick(() => import('./glands.js'), 'spleen'),
  mouth: pick(() => import('./jaw.js'), 'mouth'),
  water: pick(ml, 'water'),
  glucose: pick(ml, 'glucose'),
  atp: pick(ml, 'atp'),
  dna: pick(ml, 'dna'),
  nucleosome: pick(ml, 'nucleosome'),
  actin: pick(ml, 'actin'),
  collagen: pick(ml, 'collagen'),
  antibody: pick(ml, 'antibody'),
  artery_wall: pick(ts, 'artery'),
  bone: pick(ts, 'bone'),
  colon_crypt: pick(ts, 'crypt'),
  skin: pick(ts, 'skin'),
  spleen_pulp: pick(ts, 'spleenPulp'),
  cell: pick(mc, 'cell'),
  skeletal_fiber: pick(mc, 'fiber'),
  hepatocyte: pick(mc, 'hepatocyte'),
  podocyte: pick(mc, 'podocyte'),
  rbc: pick(bc, 'rbc'),
  neutrophil: pick(bc, 'neutrophil'),
  eosinophil: pick(bc, 'eosinophil'),
  basophil: pick(bc, 'basophil'),
  monocyte: pick(bc, 'monocyte'),
  lymphocyte: pick(bc, 'lymphocyte'),
  platelet: pick(bc, 'platelet'),
  skull: pick(() => import('./jaw.js'), 'skull'),
};
export const hasProcess = id => id in REG;

let run = null, box = null;
const $ = id => document.getElementById(id);
const mk = (t, c = '', x = '') => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; };

export async function startProcess(it, space, alive, variant = null) {
  stopProcess();
  const imp = (variant && REG[it.id + ':' + variant]) || REG[it.id]; if (!imp) return;
  let mod;
  try { mod = (await imp()).default; } catch (e) { if (isStale(e) && reloadForNewBuild()) return; console.error(e); return; }
  if (!alive()) return;
  const kit = makeKit(space, it);
  let inst;
  try { inst = mod.setup(kit, it); } catch (e) { console.error('process setup failed', it.id, e); kit.dispose(); return; }
  const def = typeof mod.forItem === 'function' ? mod.forItem(it) : mod;
  run = { id: variant ? it.id + ':' + variant : it.id, def: { ...mod, ...def, ...(inst.rate ? { rate: inst.rate } : {}) }, inst, kit, T: 0, step: -1, last: '', phases: phasesOf(inst.readout) };
  if (hold?.id === run.id) run.T = hold.w[0] * run.def.period;
  buildReadout();
  updateProcess(0, 1);
}
export function stopProcess() {
  if (!run) return;
  try { run.inst.dispose?.(); } catch (e) { console.error(e); }
  run.kit.dispose(); run = null;
  if (box) box.hidden = true;
}
/** Which step of the walkthrough is showing (-1: none). A step with a window ([p0, p1] of the cycle) jumps
 *  the animation to that moment and replays just that part while the step is showing; it is shaded on the chart. */
export function processStep(i) {
  if (!run) return;
  run.step = i;
  const w = stepWindow();
  if (w) seekProcess(w[0]);
}
// the current step's window, if it is a part of the cycle (a window of the whole cycle needs no holding);
// with no step showing, a tour stop's moment for this model
function stepWindow() {
  const w = run?.step >= 0 ? run.inst.readout?.windows?.[run.step] : null;
  if (w) return w[1] - w[0] < 0.98 ? w : null;
  return hold && run && hold.id === run.id ? hold.w : null;
}
let hold = null;
/** A tour stop shows one moment of this model's cycle ([p0, p1]): replay it while the stop is showing.
 *  Given before or after the model's animation starts; null lets the whole cycle run again. */
/** Where the running process is in its cycle (0–1), or null with none running: for a shared link to this moment. */
export function processPhase() { return run ? ((run.T % run.def.period) / run.def.period) : null; }
export function holdMoment(id, w) {
  hold = id && w && w[1] - w[0] < 0.98 ? { id, w } : null;
  if (hold && run?.id === id) seekProcess(w[0]);
}

/** The cycle's phases, found from where the status text changes: [{ p0, p1, key }]. */
function phasesOf(r) {
  if (!r?.status) return [];
  const N = 400, out = [];
  for (let i = 0; i < N; i++) {
    const p = (i + 0.5) / N, key = r.status(p, 0);
    if (out.length && out.at(-1).key === key) out.at(-1).p1 = (i + 1) / N; else out.push({ p0: i / N, p1: (i + 1) / N, key });
  }
  // a cycle that ends in the phase it began with: one phase, drawn across the loop
  if (out.length > 1 && out[0].key === out.at(-1).key) { out[0].p0 = out.at(-1).p0 - 1; out.pop(); }
  return out.length > 1 ? out : [];
}
const phaseAt = p => run.phases.findIndex(f => (p >= f.p0 && p < f.p1) || (f.p0 < 0 && p >= f.p0 + 1));
/** Jump to a moment of the cycle (0-1), keeping the current loop. */
export function seekProcess(p) {
  if (!run) return;
  const per = run.def.period;
  run.T = Math.floor(run.T / per) * per + ((p % 1) + 1) % 1 * per;
  updateProcess(0, run.speed ?? 1);
}
const pause = () => dispatchEvent(new CustomEvent('hb:play', { detail: false }));
/** Step to the previous (-1) or next (+1) phase and hold there, so its caption can be read. */
export function stepPhase(d) {
  if (!run?.phases.length) return;
  const n = run.phases.length, p = (run.T % run.def.period) / run.def.period;
  const i = (phaseAt(p) + d + n) % n, f = run.phases[i];
  pause();
  seekProcess(Math.max(f.p0, 0) + Math.min(0.02, (f.p1 - Math.max(f.p0, 0)) * 0.3));
}

function timeText(rate) {
  // large factors in words, in the reader's own number system: "100 million" in English, "10 करोड़" in Hindi
  const f = v => (v >= 1e6 ? num(v, { notation: 'compact', compactDisplay: 'long', maximumSignificantDigits: 2 })
    : num(v >= 100 ? Number(v.toPrecision(2)) : +v.toFixed(v < 10 ? 1 : 0)));
  if (Math.abs(rate - 1) < 0.05) return t('process.real_speed');
  return rate < 1 ? t('process.slowed_n', { n: f(1 / rate) }) : t('process.sped_up_n', { n: f(rate) });
}
addEventListener('hb:theme', () => { if (run && box && !box.hidden) buildReadout(); });
function buildReadout() {
  box = $('readout'); if (!box) return;
  const r = run.inst.readout || {};
  box.replaceChildren();
  const head = mk('p', 'ro-head');
  head.append(mk('span', 'ro-name', t(run.def.title || '')), mk('span', 'ro-time', ''));
  // fold the panel down to this line, to see the whole model (remembered between visits)
  const fold = mk('button', 'ro-fold'); fold.type = 'button';
  const setFold = v => {
    box.classList.toggle('folded', v); fold.setAttribute('aria-expanded', String(!v));
    fold.setAttribute('aria-label', t(v ? 'process.show_details' : 'process.hide_details')); fold.title = fold.getAttribute('aria-label');
  };
  fold.addEventListener('click', () => {   // only a choice the reader made is remembered
    const v = !box.classList.contains('folded'); setFold(v);
    try { localStorage.setItem('hb:ro-fold', v ? '1' : '0'); } catch { /* private mode */ }
  });
  head.prepend(fold);
  box.append(head);
  if (r.series?.length) {
    const cv = mk('canvas', 'ro-chart'); cv.setAttribute('aria-hidden', 'true'); box.append(cv);
    const lg = mk('p', 'ro-legend');
    for (const s of r.series) if (s.label) { const i = mk('i'); i.style.setProperty('--c', ink(s.color)); lg.append(i, document.createTextNode(t(s.label) + ' ')); }
    if (r.xLabel) lg.append(mk('span', 'ro-x', t(r.xLabel)));
    box.append(lg);
  }
  if (r.key?.length) {   // what the moving dots and colours stand for
    const kk = mk('p', 'ro-key');
    for (const x of r.key) { const i = mk('i'), it = mk('span'); i.style.setProperty('--c', ink(x.color)); it.append(i, t(x.label)); kk.append(it); }
    box.append(kk);
  }
  // timeline: drag or use the arrow keys to move through the cycle; phase boundaries are ticks on the track
  const ctl = mk('div', 'ro-ctl');
  const scrub = mk('input', 'ro-scrub'); scrub.type = 'range'; scrub.min = '0'; scrub.max = '1000'; scrub.step = '1';
  scrub.setAttribute('aria-label', t('process.timeline'));
  const ticks = run.phases.map(f => Math.max(0, f.p0)).filter(x => x > 0.001);
  scrub.style.setProperty('--ticks', ticks.map(x => `transparent calc(${(x * 100).toFixed(2)}% - 1px), var(--tick) calc(${(x * 100).toFixed(2)}% - 1px), var(--tick) calc(${(x * 100).toFixed(2)}% + 1px), transparent calc(${(x * 100).toFixed(2)}% + 1px)`).join(', ') || 'transparent 0, transparent 100%'); // i18n-ignore: CSS gradient, not text
  scrub.addEventListener('pointerdown', pause);
  scrub.addEventListener('keydown', e => { if (e.key.startsWith('Arrow') || e.key === 'Home' || e.key === 'End' || e.key.startsWith('Page')) pause(); });
  scrub.addEventListener('input', () => seekProcess(+scrub.value / 1000));
  ctl.append(scrub);
  if (run.phases.length) {
    const prev = mk('button', 'ro-btn', '‹'), next = mk('button', 'ro-btn', '›'), lab = mk('span', 'ro-phase', '');
    prev.type = next.type = 'button'; prev.dataset.k = 'phase-prev'; next.dataset.k = 'phase-next';
    prev.setAttribute('aria-label', t('process.previous_phase')); prev.title = prev.getAttribute('aria-label');
    next.setAttribute('aria-label', t('process.next_phase')); next.title = next.getAttribute('aria-label');
    prev.addEventListener('click', () => stepPhase(-1)); next.addEventListener('click', () => stepPhase(1));
    const row = mk('div', 'ro-steps'); row.append(prev, lab, next); ctl.append(row);
  }
  box.append(ctl);
  box.append(mk('p', 'ro-state', ''));
  // until the reader chooses, a phone starts folded: open, the chart would cover the model
  let saved = null; try { saved = localStorage.getItem('hb:ro-fold'); } catch { /* private mode */ }
  const folded = saved === '1' || (saved === null && matchMedia('(max-width: 820px) and (orientation: portrait), (max-width: 560px), (max-height: 520px)').matches);
  setFold(folded);
  box.hidden = false;
}
/** Called every frame with the on-screen time step (0 while paused) and the speed setting. */
export function updateProcess(dt, speed = 1) {
  if (!run) return;
  const { def, inst } = run;
  run.speed = speed;
  const real = dt * def.rate;
  run.T += real;
  const w = stepWindow();
  if (w) {   // hold inside the step's part of the cycle: back to its start when it ends
    const per = def.period, c0 = Math.floor(run.T / per) * per, q = (run.T - c0) / per;
    if (q < w[0] || q >= w[1]) run.T = c0 + w[0] * per;
  }
  const p = (run.T % def.period) / def.period;
  run.kit.time = run.T;
  try { inst.update(p, run.T, real); } catch (e) { console.error(e); stopProcess(); return; }
  if (!box || box.hidden) return;
  const r = inst.readout || {};
  const tm = box.querySelector('.ro-time'), note = typeof r.note === 'function' ? r.note(p) : r.note;
  const tt = (def.timeText ? t(def.timeText) : timeText(def.rate * speed)) + (note ? ' · ' + t(note) : '');
  if (tm.textContent !== tt) tm.textContent = tt;
  const cv = box.querySelector('.ro-chart');
  if (cv) drawChart(cv, { series: r.series, cursor: r.cursor ? r.cursor(p, run.T) : p, window: run.step >= 0 ? r.windows?.[run.step] : null, guides: (r.guides || []).map(g => ({ ...g, label: g.label && t(g.label) })) });
  const st = box.querySelector('.ro-state'), s = r.status ? t(r.status(p, run.T)) : '';
  if (st.textContent !== s) st.textContent = s;
  const sc = box.querySelector('.ro-scrub');
  if (sc && document.activeElement !== sc) sc.value = String(Math.round(p * 1000));
  if (sc) sc.setAttribute('aria-valuetext', s || `${Math.round(p * 100)}%`);
  const ph = box.querySelector('.ro-phase');
  if (ph) { const i = phaseAt(p), x = t('process.phase_i_of_n', { i: num(i + 1), n: num(run.phases.length) }); if (ph.textContent !== x) ph.textContent = x; }
}
// debug hook for checking a moment of a cycle (development builds only)
if (import.meta.env.DEV) window.__proc = { get run() { return run; }, at(p) { if (run) { run.T = p * run.def.period; updateProcess(0, 1); } } };
