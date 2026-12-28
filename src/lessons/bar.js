// The strip a student follows a lesson with: at the top of the details panel (under the handle on a phone), the
// lesson's name, which stop this is, the teacher's note, and Back / Next. Its own element and styles: the explorer
// does not know about lessons, it only opens each stop's view as it opens any shared link.
import { t, num } from '../i18n/index.js';
import { href, parse, navigate } from '../router.js';
import { ACTIVE_KEY, store } from './codec.js';

/** A stop's address in the reader's language: /hi/explore/heart/?step=2&cam=… */
export const stopHref = s => href('explore', s.i) + (s.q ? '?' + s.q : '');

let bar = null, said = '';
// read out when the stop changes: focus goes to the model's heading, past the strip, so without it a screen-reader
// user would not hear the teacher's note for the new stop. Kept across redraws, as a live region must be.
const live = (() => { const d = document.createElement('div'); d.className = 'sr'; d.setAttribute('aria-live', 'polite'); return d; })();
const el = (tag, cls = '', txt = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; };

function go(A, i) {
  if (i < 0) return;
  if (i >= A.L.s.length) { store.set('s', ACTIVE_KEY, { ...A, i: -1, done: true }); navigate(A.back || href('lesson') + '#' + A.code); return; }
  store.set('s', ACTIVE_KEY, { ...A, i });
  dispatchEvent(new CustomEvent('hb:play', { detail: true }));   // i18n-ignore: an event name (a stop may have paused the motion)
  navigate(stopHref(A.L.s[i]));
}
function end() { store.drop('s', ACTIVE_KEY); draw(); }

/** Puts the strip in place, or takes it away, for the page now shown. Called on every change of page. */
export function draw() {
  const A = store.get('s', ACTIVE_KEY, null);
  const show = A && A.i >= 0 && A.L?.s?.[A.i] && parse().kind === 'explore';
  if (!show) { bar?.remove(); bar = null; said = ''; document.body.classList.remove('in-lesson'); fitPeek(); return; }
  const s = A.L.s[A.i], n = A.L.s.length, last = A.i === n - 1;
  if (!bar) { bar = el('section', 'lessonbar'); bar.id = 'lessonBar'; bar.setAttribute('aria-label', t('lesson.bar_label')); }
  const grab = document.getElementById('grab');
  if (grab && bar.previousElementSibling !== grab) grab.after(bar);
  document.body.classList.add('in-lesson');
  const head = el('p', 'lb-head');
  head.append(el('span', 'lb-k', t('lesson.kicker')), el('b', '', A.L.t || t('lesson.untitled')), el('span', 'lb-n', t('lesson.stop_i_n', { i: num(A.i + 1), n: num(n) })));
  const nav = el('div', 'lb-nav');
  const back = el('button', 'btn ghost sm', t('lesson.back')); back.type = 'button'; back.disabled = A.i === 0; back.onclick = () => go(A, A.i - 1);
  const next = el('button', 'btn primary sm', last ? t('lesson.finish') : t('lesson.next')); next.type = 'button'; next.onclick = () => go(A, A.i + 1);
  const stop = el('button', 'btn ghost sm quiet', t('lesson.end')); stop.type = 'button'; stop.onclick = end;
  // wandered off to another model: a way back to this stop
  const here = location.pathname + location.search === stopHref(s);
  if (!here) { const ret = el('button', 'btn ghost sm', t('lesson.back_to_stop')); ret.type = 'button'; ret.onclick = () => go(A, A.i); nav.append(ret); }
  nav.append(back, next, stop);
  bar.replaceChildren(head, ...(s.n ? [el('p', 'lb-note', s.n)] : []), nav, live);
  const key = A.code + ':' + A.i;
  if (key !== said) { said = key; live.replaceChildren(); setTimeout(() => live.replaceChildren(...[t('lesson.stop_i_n', { i: num(A.i + 1), n: num(n) }), s.n].filter(Boolean).map(x => el('p', '', x))), 600); }
  fitPeek();
}

// on a phone the panel is a bottom sheet of fixed height: it grows by the strip's height
function fitPeek() {
  const b = document.body;
  b.style.removeProperty('--peek');
  if (!bar || !matchMedia('(max-width: 820px)').matches) return;
  const base = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--peek')) || 196;
  b.style.setProperty('--peek', Math.min(base + bar.offsetHeight, innerHeight * 0.6) + 'px');
}
addEventListener('resize', () => bar && fitPeek());
