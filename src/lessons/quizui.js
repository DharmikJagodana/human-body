// "Check yourself": the questions at the end of a ready-made lesson, on the lesson's page. One question at a time,
// the answers shuffled each try; after an answer, why, and a link back to the stop that teaches it; a score at the end.
// Opened by the reader, or straight away when they come back from the lesson's last stop.
import { t, num } from '../i18n/index.js';
import { QUIZ } from './quiz.js';

const el = (tag, cls = '', txt = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; };
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

/** The box for a ready lesson R (or null if it has no questions). L is the lesson as shown (its stops), go(i) opens
 *  stop i; finished: the reader has just come back from the last stop, so the questions start at once. bare: on the
 *  questions' own page, whose heading and lead already say what this is, so the box is only the questions. */
export function quizBox(R, L, go, finished = false, bare = false) {
  const qs = QUIZ[R.id]; if (!qs?.length) return null;
  const box = el('section', 'lz-quiz' + (bare ? ' bare' : '')); box.id = 'quiz'; box.setAttribute('aria-labelledby', 'quizTitle');
  const h2 = el('h2', 'lz-h2', t('rq.title')); h2.id = 'quizTitle'; h2.tabIndex = -1;
  const body = el('div', 'lzq-body');
  if (bare) { box.removeAttribute('aria-labelledby'); box.append(body); } else box.append(h2, body);
  // the stop a question points to, in the lesson as shown (a stop whose model is missing is left out of it)
  const stopOf = i => { const [m, q] = R.s[i] || []; return L.s.findIndex(s => s.i === m && s.q === q); };
  let k = 0, score = 0;

  function intro() {
    const p = el('p', 'lzq-lead', finished ? t('rq.done_lesson') : t('rq.intro', { n: num(qs.length) }));
    const start = el('button', 'btn primary', t('rq.start')); start.type = 'button';
    start.onclick = () => { k = 0; score = 0; ask(true); };
    if (bare) body.replaceChildren(start); else body.replaceChildren(p, start);
  }
  function ask(focus) {
    const [stop, q, ...rest] = qs[k], why = rest.pop(), right = rest[0];
    const kicker = el('p', 'lzq-k', t('rq.kicker', { i: num(k + 1), n: num(qs.length), score: num(score) }));
    const question = el('p', 'lzq-q', t(q)); question.id = 'quizQ'; question.tabIndex = -1;
    const choices = el('div', 'qz-choices'); choices.setAttribute('role', 'group'); choices.setAttribute('aria-labelledby', 'quizQ');
    // what a screen reader announces after an answer: right or not, and why; the buttons after it are not part of it
    const after = el('div', 'lzq-after'), say = el('div'), acts = el('div'); say.setAttribute('role', 'status'); after.append(say, acts);
    const btns = shuffle([...rest]).map((key, i) => {
      const b = el('button', 'qz-choice'); b.type = 'button';
      b.append(el('span', 'qz-k', num(i + 1)), el('span', '', t(key)));
      b.onclick = () => answer(key);
      choices.append(b);
      return [b, key];
    });
    body.replaceChildren(kicker, question, choices, after);
    if (focus) question.focus();
    function answer(key) {
      const ok = key === right;
      if (ok) score++;
      for (const [b, k2] of btns) { b.disabled = true; if (k2 === right) b.classList.add('right'); else if (k2 === key) b.classList.add('wrong'); }
      const last = k >= qs.length - 1;
      const next = el('button', 'btn primary qz-next', last ? t('rq.see_score') : t('rq.next')); next.type = 'button';
      next.onclick = () => { k++; if (last) end(); else ask(true); };
      const parts = [el('p', 'qz-say ' + (ok ? 'ok' : 'no'), ok ? t('rq.right') : t('rq.wrong', { answer: t(right) })), el('p', 'lzq-why', t(why))];
      const at = stopOf(stop), more = [];
      if (at >= 0) { const a = el('button', 'lzq-again', t('rq.see_again', { i: num(at + 1) })); a.type = 'button'; a.onclick = () => go(at); more.push(a); }
      say.replaceChildren(...parts);
      acts.replaceChildren(...more, next);
      kicker.textContent = t('rq.kicker', { i: num(k + 1), n: num(qs.length), score: num(score) });
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
  }
  function end() {
    const n = qs.length;
    const head = el('p', 'lzq-score', t('rq.score', { score: num(score), n: num(n) })); head.tabIndex = -1;
    const msg = el('p', 'lzq-lead', t(score === n ? 'rq.all' : score >= n * 0.6 ? 'rq.good' : 'rq.low'));
    const again = el('button', 'btn primary', t('rq.again')); again.type = 'button';
    again.onclick = () => { k = 0; score = 0; ask(true); };
    const wrap = el('div', 'qz-end'); wrap.append(again);
    body.replaceChildren(head, msg, wrap);
    head.focus();
  }
  if (finished) { k = 0; score = 0; ask(false); body.prepend(el('p', 'lzq-lead', t('rq.done_lesson'))); } else intro();
  return box;
}

// a fixed order for the printed sheet, the same on every print, so the key matches what the class has
const fixed = (a, seed) => a.map((x, i) => [x, (i * 3 + seed * 7) % 11]).sort((p, q) => p[1] - q[1]).map(p => p[0]);

/** The questions as a sheet to print (inside the worksheet's paper, src/lessons/worksheet.js styles): a box to tick
 *  beside each answer, and the answer key with why on a page of its own. */
export function quizSheet(R, title) {
  const qs = QUIZ[R.id] || [];
  const page = el('article', 'ws-sheet rq-sheet');
  const head = el('header', 'ws-head');
  const who = el('p', 'ws-who');
  for (const text of [t('ws.name_line'), t('ws.class_line'), t('ws.date_line')]) { const f = el('span'); f.append(el('b', '', text), el('i')); who.append(f); }
  head.append(el('h1', '', title), who, el('p', 'ws-intro', t('rq.tick')));
  const ol = el('ol', 'rq-qs'), key = el('section', 'ws-key'), kl = el('ol', 'rq-key');
  key.append(el('h2', '', t('ws.answers_h')), kl);
  qs.forEach(([, q, ...rest], i) => {
    const why = rest.pop(), li = el('li');
    li.append(el('p', 'rq-q', t(q)));
    const ul = el('ul', 'ws-order');
    for (const k of fixed(rest, i + 1 + R.id.length)) { const c = el('li'); c.append(el('span', 'ws-box'), el('span', '', t(k))); ul.append(c); }
    li.append(ul); ol.append(li);
    const a = el('li'); a.append(el('b', '', t(rest[0])), ' ', t(why)); kl.append(a);
  });
  page.append(head, ol, key);
  return page;
}
