// Processes: the real motion of a model (a heartbeat, a breath, a nerve impulse), run on its actual parts.
// Each module exports { rate, period, title, setup(kit) → { update(p, T, dt), readout } }.
//   rate    real seconds that pass per second on screen (1/3 = slowed 3×)
//   period  length of one cycle in real seconds; p is the fraction of the current cycle
import { makeKit, drawChart, ink } from './kit.js';
import { t, num } from '../i18n/index.js';
// Text: modules mark their words with N_() (titles, labels, notes, status lines); they are translated here,
// where they are shown. Status lines built from numbers use t('… {n} …', { n }) in the module itself.

const pick = (imp, key) => () => imp().then(m => ({ default: m.default[key] }));
const channels = () => import('./channels.js'), gut = () => import('./gut.js');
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
  arm: () => import('./arm.js'),
};
export const hasProcess = id => id in REG;

let run = null, box = null;
const $ = id => document.getElementById(id);
const mk = (t, c = '', x = '') => { const e = document.createElement(t); if (c) e.className = c; if (x) e.textContent = x; return e; };

export async function startProcess(it, space, alive) {
  stopProcess();
  const imp = REG[it.id]; if (!imp) return;
  let mod;
  try { mod = (await imp()).default; } catch (e) { console.error(e); return; }
  if (!alive()) return;
  const kit = makeKit(space, it);
  let inst;
  try { inst = mod.setup(kit, it); } catch (e) { console.error('process setup failed', it.id, e); kit.dispose(); return; }
  const def = typeof mod.forItem === 'function' ? mod.forItem(it) : mod;
  run = { def: { ...mod, ...def, ...(inst.rate ? { rate: inst.rate } : {}) }, inst, kit, T: 0, step: -1, last: '' };
  buildReadout();
  updateProcess(0, 1);
}
export function stopProcess() {
  if (!run) return;
  try { run.inst.dispose?.(); } catch (e) { console.error(e); }
  run.kit.dispose(); run = null;
  if (box) box.hidden = true;
}
/** Which step of the walkthrough is showing (-1: none): its part of the cycle is shaded on the chart. */
export function processStep(i) { if (run) run.step = i; }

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
  box.append(head);
  if (r.series?.length) {
    const cv = mk('canvas', 'ro-chart'); cv.setAttribute('aria-hidden', 'true'); box.append(cv);
    const lg = mk('p', 'ro-legend');
    for (const s of r.series) if (s.label) { const i = mk('i'); i.style.setProperty('--c', ink(s.color)); lg.append(i, document.createTextNode(t(s.label) + ' ')); }
    if (r.xLabel) lg.append(mk('span', 'ro-x', t(r.xLabel)));
    box.append(lg);
  }
  box.append(mk('p', 'ro-state', ''));
  box.hidden = false;
}
/** Called every frame with the on-screen time step (0 while paused) and the speed setting. */
export function updateProcess(dt, speed = 1) {
  if (!run) return;
  const { def, inst } = run;
  const real = dt * def.rate;
  run.T += real;
  const p = (run.T % def.period) / def.period;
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
}
// debug hook for checking a moment of a cycle (development builds only)
if (import.meta.env.DEV) window.__proc = { get run() { return run; }, at(p) { if (run) { run.T = p * run.def.period; updateProcess(0, 1); } } };
