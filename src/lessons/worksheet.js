// A printable worksheet for a lesson: each stop's picture (drawn sharp from the 3D view, labels with names or numbered
// blanks to fill in), the teacher's note, a few key numbers to fill in, the steps to put in order, a question to
// answer in your own words, and an answer key for the teacher. Made in the reader's language; printed or saved as a
// PDF from the browser's print window.
//
// The pictures come from the explorer itself: the worksheet opens each stop's view in turn (behind a progress
// card), waits for it to settle, and keeps a picture of it (globalThis.hbView, src/app.js), then comes back to the
// lesson page, which lays the sheet out (src/modules/lessons.js).
import { t, tx, num } from '../i18n/index.js';
import { tr, trFacts } from '../data.js';
import { href, navigate } from '../router.js';
import { stopHref } from './bar.js';

const W = 1600, H = 1000;   // each picture: sharp at about 17 cm wide on paper
let ready = null;           // { code, shots } once made, until shown
const el = (tag, cls = '', txt = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; };
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** The pictures made for this lesson, if any (kept until the page is left). */
export const shotsFor = code => (ready?.code === code ? ready.shots : null);

async function settled(abort) {
  await sleep(900);   // the view has started to change
  for (let calm = 0; calm < 3;) {
    if (abort.stop) return false;
    calm = globalThis.hbView?.busy() !== false ? 0 : calm + 1;
    await sleep(300);
  }
  await sleep(2400);   // a shared step, part or camera angle is put in place after the model shows (explore.js openMoment)
  return !abort.stop;
}

/** Visits each stop and keeps its picture, then comes back to the lesson page. */
export async function makeShots(L, code, back = href('lesson') + '#' + code) {
  const abort = { stop: false };
  const card = el('div', 'ws-making'); card.setAttribute('role', 'status');
  const box = el('div', 'ws-making-box'), msg = el('p', '', ''), bar = el('progress', 'off-bar');
  bar.max = 1; bar.value = 0;
  const cancel = el('button', 'btn ghost', t('ws.cancel')); cancel.type = 'button';
  cancel.onclick = () => { abort.stop = true; };
  box.append(msg, bar, cancel); card.append(box); document.body.append(card);
  cancel.focus();
  const shots = [];
  try {
    for (let i = 0; i < L.s.length && !abort.stop; i++) {
      msg.textContent = t('ws.preparing', { i: num(i + 1), n: num(L.s.length) });
      bar.value = i / L.s.length;
      navigate(stopHref(L.s[i]));
      if (!(await settled(abort))) break;
      try {
        const r = globalThis.hbView.renderAt(W, H);
        const pic = document.createElement('canvas'); pic.width = W; pic.height = H;
        const g = pic.getContext('2d'); g.fillStyle = '#f3f2f8'; g.fillRect(0, 0, W, H); g.drawImage(r.canvas, 0, 0);   // paper, not a black JPEG
        shots.push({ img: pic.toDataURL('image/jpeg', 0.9), labels: r.labels.map(({ text, x, y, pick }) => ({ text, x: x / W, y: y / H, pick })) });
      } catch { shots.push(null); }   // no 3D on this device: the sheet uses the small preview instead
    }
    if (!abort.stop) ready = { code, shots };
  } finally {
    card.remove();
    navigate(back);
  }
}

/** A picture with its labels: names in pills, or numbered dots with a line to write on. */
function figure(shot, thumb, blank, key) {
  const fig = el('figure', 'ws-fig');
  const img = el('img'); img.alt = ''; img.src = shot?.img || thumb || '';
  fig.append(img);
  (shot?.labels || []).forEach((L, i) => {
    const tag = el('span', 'ws-lbl' + (L.x > 0.62 ? ' flip' : ''));
    tag.style.left = L.x * 100 + '%'; tag.style.top = L.y * 100 + '%';
    tag.append(el('i'), blank ? el('b', 'ws-n', num(i + 1)) : el('b', '', L.text));
    fig.append(tag);
    key.labels.push([num(i + 1), L.text]);
  });
  return fig;
}

// the same shuffle every time the sheet is made (a worksheet printed twice matches its answer key)
function shuffled(list, seed) {
  const a = list.map((x, i) => [x, i]);
  let s = seed + 7;
  for (let i = a.length - 1; i > 0; i--) { s = (s * 9301 + 49297) % 233280; const j = Math.floor((s / 233280) * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  if (a.every(([, k], i) => k === i) && a.length > 1) a.push(a.shift());   // never already in order
  return a;
}

/** The sheet itself, for the lesson L with its pictures. opts: { blank, answers }. */
export function sheet(L, shots, items, thumbs, opts) {
  const page = el('article', 'ws-sheet');
  const head = el('header', 'ws-head');
  head.append(el('h1', '', L.t || t('lesson.untitled')));
  const who = el('p', 'ws-who');
  for (const text of [t('ws.name_line'), t('ws.class_line'), t('ws.date_line')]) { const f = el('span'); f.append(el('b', '', text), el('i')); who.append(f); }
  head.append(who);
  if (L.n) head.append(el('p', 'ws-intro', L.n));
  page.append(head);
  const answers = [];
  L.s.forEach((s, i) => {
    const it = items[s.i]; if (!it) return;
    const key = { name: tr(it, 'title'), labels: [], facts: [], order: [] };
    const sec = el('section', 'ws-stop');
    sec.append(el('h2', '', t('lesson.stop_i', { i: num(i + 1) }) + ' · ' + tr(it, 'title')));
    sec.append(figure(shots?.[i], thumbs[s.i], opts.blank, key));
    if (opts.blank && key.labels.length) sec.append(el('p', 'ws-ask', t('ws.label_parts')), lines(key.labels.length, true));
    if (s.n) sec.append(el('p', 'ws-note', s.n));
    const facts = trFacts(it).filter(([a, b]) => a && b).slice(0, 3);
    if (facts.length) {
      sec.append(el('p', 'ws-ask', t('ws.fill_numbers')));
      const dl = el('dl', 'ws-facts');
      for (const [value, what] of facts) { dl.append(el('dd', '', ''), el('dt', '', what)); key.facts.push([value, what]); }   // a blank where the number goes
      sec.append(dl);
    }
    const steps = (it.steps || []).map(st => tx(st[0])).filter(Boolean);
    if (steps.length >= 3) {
      sec.append(el('p', 'ws-ask', t('ws.order')));
      const ol = el('ul', 'ws-order');
      for (const [txt, k] of shuffled(steps.slice(0, 6), i)) { const li = el('li'); li.append(el('span', 'ws-box'), el('span', '', txt)); ol.append(li); key.order.push(k); }
      sec.append(ol);
    }
    sec.append(el('p', 'ws-ask', t('ws.explain')), lines(3));
    page.append(sec);
    answers.push(key);
  });
  if (opts.answers) page.append(answerKey(answers, opts.blank));
  const foot = el('footer', 'ws-foot', [t('common.human_body_explorer'), 'human-body.dharmikjagodana.com', 'CC BY 4.0'].join(' · '));   // i18n-ignore: the site's address and licence
  page.append(foot);
  return page;
}

function lines(n, numbered = false) {
  const box = el('ol', 'ws-lines' + (numbered ? ' num' : ''));
  for (let i = 0; i < n; i++) box.append(el('li'));
  return box;
}

function answerKey(answers, blank) {
  const sec = el('section', 'ws-key');
  sec.append(el('h2', '', t('ws.answers_h')));
  answers.forEach((a, i) => {
    const d = el('div', 'ws-key-stop');
    d.append(el('h3', '', t('lesson.stop_i', { i: num(i + 1) }) + ' · ' + a.name));
    if (blank && a.labels.length) d.append(el('p', '', a.labels.map(([n, x]) => `${n}. ${x}`).join(' · ')));
    if (a.facts.length) d.append(el('p', '', a.facts.map(([v, x]) => `${v} (${x})`).join(' · ')));
    if (a.order.length) d.append(el('p', '', t('ws.order_answer', { list: a.order.map(k => num(k + 1)).join(', ') })));
    sec.append(d);
  });
  return sec;
}
