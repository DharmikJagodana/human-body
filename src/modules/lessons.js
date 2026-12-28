// Lessons, kept apart from the explorer's own flows:
//   /lessons/          a teacher makes one: views collected from the explorer, each with a note, in order, and one link
//   /lessons/<id>/     a ready-made lesson (src/lessons/ready.js): the same page as a shared one, with a way to change it
//   /lessons/<id>/quiz/  its questions on their own page: a link a teacher sends to a class, and a sheet to print
//   /lesson/#<code>    a student opens that link: what the lesson covers, then each stop in the explorer with the
//                      teacher's note (src/lessons/bar.js). The lesson is carried in the link (src/lessons/codec.js).
import { loadCatalog, tr, LEVEL_NAME } from '../data.js';
import { t, tx, N_, num, tEnglish } from '../i18n/index.js';
import { href, parse, navigate, unslug } from '../router.js';
import { LIMITS, DRAFT_KEY, ACTIVE_KEY, SHARED_KEY, encodeLesson, decodeLesson, cleanLesson, stopFromLink, stopDetails, store } from '../lessons/codec.js';
import { stopHref } from '../lessons/bar.js';
import { READY, readyById, readyLesson, agesText } from '../lessons/ready.js';
import { quizBox, quizSheet } from '../lessons/quizui.js';
import { QUIZ } from '../lessons/quiz.js';

let view = null, items = {}, thumbs = {};
const el = (tag, cls = '', txt = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; };
const btn = (txt, cls = 'btn ghost') => { const b = el('button', cls, txt); b.type = 'button'; return b; };
const pic = id => { const s = el('span', 'eye sm'); if (thumbs[id]) { const im = el('img'); im.alt = ''; im.loading = 'lazy'; im.width = 360; im.height = 270; im.src = thumbs[id]; s.append(im); } return s; };

/** "Step 2 · a part on its own · measured · own angle": what a stop shows besides the model, as a <small> (a part's
 *  name stays in English, marked so a screen reader says it in English). */
function detailText(it, q) {
  const d = stopDetails(q), out = [];
  if (d.step && it?.steps?.[d.step - 1]) out.push(t('lesson.d_step', { i: num(d.step), n: num(it.steps.length) }), tx(it.steps[d.step - 1][0]));
  if (d.part) out.push(tEnglish(N_('lesson.d_part'), {}, 'part', d.part.replace(/_\d+$/, '').replace(/_/g, ' ')));
  if (d.measured) out.push(t('lesson.d_measured'));
  if (d.moment && !d.step) out.push(t('lesson.d_moment'));
  if (d.angle) out.push(t('lesson.d_angle'));
  const box = el('small');
  if (!out.length) box.textContent = t('lesson.d_default');
  out.forEach((x, i) => box.append(...(i ? [' · '] : []), ...[x].flat()));
  return box;
}
const known = id => !!items[id];
function setTitle(name) { document.title = t('common.name_human_body_explorer', { name }); }

// ---------------------------------------------------------------- making a lesson
function builder() {
  let L = cleanLesson(store.get('l', DRAFT_KEY, { t: '', n: '', s: [] }), known);
  const save = () => { store.set('l', DRAFT_KEY, L); refreshLink(); };
  setTitle(t('lesson.make_title'));

  const sec = el('section', 'hsec lessons'); sec.setAttribute('aria-labelledby', 'lessonsTitle');
  const head = el('div', 'hsec-head');
  const h1 = el('h1', '', t('lesson.make_title')); h1.id = 'lessonsTitle'; h1.tabIndex = -1;
  head.append(h1, el('p', '', t('lesson.make_intro')));

  const how = el('ol', 'lz-how');
  for (const k of [N_('lesson.how_1'), N_('lesson.how_2'), N_('lesson.how_3')]) how.append(el('li', '', t(k)));

  // title and introduction
  const meta = el('div', 'lz-meta');
  const field = (label, input) => { const l = el('label', 'lz-field'); l.append(el('span', '', label), input); return l; };
  const title = el('input'); title.maxLength = LIMITS.title; title.value = L.t; title.placeholder = t('lesson.title_placeholder');
  title.oninput = () => { L.t = title.value; save(); };
  const intro = el('textarea'); intro.rows = 3; intro.maxLength = LIMITS.intro; intro.value = L.n; intro.placeholder = t('lesson.intro_placeholder');
  intro.oninput = () => { L.n = intro.value; save(); };
  meta.append(field(t('lesson.title_label'), title), field(t('lesson.intro_label'), intro));

  // the stops
  const stopsHead = el('h2', 'lz-h2'); const list = el('ol', 'lz-stops'); list.setAttribute('aria-live', 'polite');
  const empty = el('p', 'lz-empty', t('lesson.no_stops'));
  function drawStops(focus = null) {
    stopsHead.textContent = t('lesson.stops_n', { n: num(L.s.length) });
    list.replaceChildren(); empty.hidden = L.s.length > 0;
    L.s.forEach((s, i) => {
      const it = items[s.i], li = el('li', 'lz-stop');
      const top = el('div', 'lz-stop-top');
      const name = el('div', 'lz-name');
      name.append(el('b', '', t('lesson.stop_i', { i: num(i + 1) }) + ' · ' + (it ? tr(it, 'title') : s.i)), detailText(it, s.q));
      const open = el('a', 'lz-open', t('lesson.open_view')); open.href = stopHref(s); open.target = '_blank'; open.rel = 'noopener';
      top.append(pic(s.i), name, open);
      const note = el('textarea'); note.rows = 2; note.maxLength = LIMITS.note; note.value = s.n; note.placeholder = t('lesson.note_placeholder');
      note.setAttribute('aria-label', t('lesson.note_for', { i: num(i + 1) }));
      note.oninput = () => { s.n = note.value; save(); };
      const tools = el('div', 'lz-tools');
      const up = btn('↑', 'btn ghost sm'), down = btn('↓', 'btn ghost sm'), del = btn(t('lesson.remove'), 'btn ghost sm');
      up.setAttribute('aria-label', t('lesson.move_up', { i: num(i + 1) })); down.setAttribute('aria-label', t('lesson.move_down', { i: num(i + 1) }));
      del.setAttribute('aria-label', t('lesson.remove_i', { i: num(i + 1) }));
      up.disabled = i === 0; down.disabled = i === L.s.length - 1;
      const move = d => { const [x] = L.s.splice(i, 1); L.s.splice(i + d, 0, x); save(); drawStops([i + d, d < 0 ? 'up' : 'down']); };
      up.onclick = () => move(-1); down.onclick = () => move(1);
      del.onclick = () => { L.s.splice(i, 1); save(); drawStops(); (list.querySelectorAll('textarea')[Math.min(i, L.s.length - 1)] || addLink).focus(); };
      tools.append(up, down, del);
      li.append(top, note, tools);
      list.append(li);
      if (focus?.[0] === i) queueMicrotask(() => (focus[1] === 'up' ? (up.disabled ? down : up) : (down.disabled ? up : down)).focus());
    });
    drawAdd();
  }
  const add = s => {
    if (L.s.length >= LIMITS.stops) { say(t('lesson.full', { n: num(LIMITS.stops) })); return false; }
    L.s.push({ ...s, n: '' }); save(); drawStops();
    say(t('lesson.added', { name: tr(items[s.i], 'title') }));
    return true;
  };

  // adding stops: views shared with the Share button, a pasted link, or a model picked from the list
  const adder = el('div', 'lz-add');
  const recent = el('div', 'lz-recent');
  const addLink = el('input'); addLink.type = 'url'; addLink.placeholder = t('lesson.paste_placeholder'); addLink.setAttribute('aria-label', t('lesson.paste_label'));
  const addLinkBtn = btn(t('lesson.add'));
  const linkMsg = el('p', 'lz-msg'); linkMsg.setAttribute('role', 'status');
  const say = m => { linkMsg.textContent = m; };
  addLinkBtn.onclick = () => {
    const s = stopFromLink(addLink.value, unslug);
    if (!s || !known(s.i)) { say(t('lesson.bad_link')); addLink.focus(); return; }
    if (add(s)) addLink.value = '';
  };
  addLink.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); addLinkBtn.click(); } };
  const pick = el('select'); pick.setAttribute('aria-label', t('lesson.pick_label'));
  const groups = {};
  for (const id of Object.keys(items)) { const it = items[id]; (groups[it.level] ||= []).push(it); }
  pick.append(new Option(t('lesson.pick_placeholder'), ''));
  for (const [lv, name] of Object.entries(LEVEL_NAME)) {
    if (!groups[lv]) continue;
    const og = document.createElement('optgroup'); og.label = t(name);
    for (const it of groups[lv].sort((a, b) => tr(a, 'title').localeCompare(tr(b, 'title')))) og.append(new Option(tr(it, 'title'), it.id));
    pick.append(og);
  }
  const step = el('select'); step.setAttribute('aria-label', t('lesson.step_label')); step.hidden = true;
  pick.onchange = () => {
    const it = items[pick.value]; step.replaceChildren(new Option(t('lesson.whole_model'), ''));
    (it?.steps || []).forEach((s, i) => step.append(new Option(t('lesson.d_step', { i: num(i + 1), n: num(it.steps.length) }), String(i + 1))));
    step.hidden = !it?.steps?.length;
  };
  const pickBtn = btn(t('lesson.add'));
  pickBtn.onclick = () => { if (!pick.value) { pick.focus(); return; } if (add({ i: pick.value, q: step.value ? 'step=' + step.value : '' })) { pick.value = ''; pick.onchange(); } };
  function drawAdd() {
    const shared = store.get('l', SHARED_KEY, []).map(u => ({ u, s: stopFromLink(u, unslug) })).filter(x => x.s && known(x.s.i));
    recent.replaceChildren();
    if (!shared.length) { recent.append(el('p', 'lz-hint', t('lesson.no_shared'))); return; }
    const ul = el('ul', 'lz-recent-list');
    for (const { s } of shared) {
      const used = L.s.some(x => x.i === s.i && x.q === s.q);
      const li = el('li'), b = btn(used ? t('lesson.in_lesson') : t('lesson.add'), 'btn ghost sm'); b.disabled = used;
      b.setAttribute('aria-label', t('lesson.add_name', { name: tr(items[s.i], 'title') }));
      b.onclick = () => add(s);
      const name = el('div', 'lz-name'); name.append(el('b', '', tr(items[s.i], 'title')), detailText(items[s.i], s.q));
      li.append(pic(s.i), name, b); ul.append(li);
    }
    recent.append(ul);
  }
  const box = (h, ...kids) => { const d = el('div', 'lz-box'); d.append(el('h3', '', h), ...kids); return d; };
  const row = (...kids) => { const d = el('div', 'lz-row'); d.append(...kids); return d; };
  const exploreLink = el('a', '', t('lesson.go_explore')); exploreLink.href = href('explore');
  adder.append(
    box(t('lesson.from_shared'), el('p', 'lz-hint', t('lesson.from_shared_hint')), recent, exploreLink),
    box(t('lesson.from_link'), row(addLink, addLinkBtn)),
    box(t('lesson.from_list'), row(pick, step, pickBtn)), linkMsg);

  // the link
  const out = el('div', 'lz-out');
  const linkBox = el('input'); linkBox.readOnly = true; linkBox.setAttribute('aria-label', t('lesson.link_label'));
  const copy = btn(t('lesson.copy_link'), 'btn primary'), tryIt = el('a', 'btn ghost', t('lesson.try_it')), reset = btn(t('lesson.start_over'), 'btn ghost quiet');
  const outMsg = el('p', 'lz-msg'); outMsg.setAttribute('role', 'status');
  let linkToken = 0;
  async function refreshLink() {
    const my = ++linkToken, ready = L.s.length > 0;
    copy.disabled = !ready; tryIt.toggleAttribute('aria-disabled', !ready); tryIt.tabIndex = ready ? 0 : -1;
    if (!ready) { linkBox.value = ''; tryIt.removeAttribute('href'); return; }
    const url = location.origin + href('lesson') + '#' + await encodeLesson(L);
    if (my !== linkToken) return;
    linkBox.value = url; tryIt.href = url;
  }
  copy.onclick = async () => {
    await refreshLink();
    try { await navigator.clipboard.writeText(linkBox.value); outMsg.textContent = t('lesson.copied'); }
    catch { linkBox.select(); outMsg.textContent = t('lesson.copy_manually'); }
  };
  tryIt.onclick = e => { if (!tryIt.href) { e.preventDefault(); return; } e.preventDefault(); navigate(new URL(tryIt.href).pathname + new URL(tryIt.href).hash); };
  reset.onclick = () => {
    if (!L.s.length && !L.t && !L.n) return;
    if (!confirm(t('lesson.start_over_confirm'))) return;
    L = { v: 1, t: '', n: '', s: [] }; title.value = ''; intro.value = ''; save(); drawStops(); title.focus();
  };
  out.append(el('h2', 'lz-h2', t('lesson.share_h')), el('p', 'lz-hint', t('lesson.share_hint')), row(linkBox, copy), row(tryIt, reset), outMsg);

  sec.append(head, readyList(), how, meta, stopsHead, empty, list, adder, out);
  view.append(sec);
  drawStops(); refreshLink();
  addEventListener('storage', onStorage);
  function onStorage(e) { if (e.key === SHARED_KEY) drawAdd(); }
  view._off = () => removeEventListener('storage', onStorage);
  return h1;
}

// ---------------------------------------------------------------- following a lesson: what it covers, then start
async function player() {
  const p = parse();
  if (p.kind === 'lessons') {
    const R = readyById(p.id);
    return show(R && readyLesson(R, known), 'ready-' + p.id, href('lessons', p.id), R);
  }
  const code = location.hash.slice(1);
  return show(code ? await decodeLesson(code, known) : null, code, href('lesson') + '#' + code, null);
}
/** A lesson's start page. code: what identifies it (its link code, or ready-<id>); back: its page's address; R: the
 *  ready-made lesson it is, if it is one. */
async function show(L, code, back, R) {
  const outer = el('section', 'hsec lessons lesson-intro'), sec = el('div', 'lz-wrap'); outer.append(sec);
  const h1 = el('h1'); h1.tabIndex = -1;
  if (!L) {
    setTitle(t('lesson.broken_title'));
    h1.textContent = t('lesson.broken_title');
    const a = el('a', 'btn primary', t('lesson.make_own')); a.href = href('lessons');
    sec.append(h1, el('p', '', t('lesson.broken_text')), a);
    view.append(outer); return h1;
  }
  const name = L.t || t('lesson.untitled');
  setTitle(name);
  const active = store.get('s', ACTIVE_KEY, null), done = active?.code === code && active.done;
  store.set('s', ACTIVE_KEY, { code, L, i: -1, back });
  h1.textContent = name;
  const kicker = el('p', 'lz-kicker', [t('lesson.kicker_n', { n: num(L.s.length) }), R && agesText(R)].filter(Boolean).join(' · '));
  const quiz = R ? quizBox(R, L, i => begin(i), done) : null;   // "Check yourself": at the top just after the last stop
  if (done && !quiz) sec.append(el('p', 'lz-done', t('lesson.finished')));
  sec.append(kicker, h1);
  if (L.n) sec.append(el('p', 'lz-teacher', L.n));
  if (quiz) { const a = el('a', 'lzq-page', t('rq.open_page')); a.href = href('quiz', R.id); quiz.append(a); }
  if (done && quiz) sec.append(quiz);
  const ol = el('ol', 'lz-stops readonly');
  L.s.forEach((s, i) => {
    const it = items[s.i], li = el('li', 'lz-stop');
    const a = el('a', 'lz-stop-top'); a.href = stopHref(s);
    const nm = el('div', 'lz-name'); nm.append(el('b', '', t('lesson.stop_i', { i: num(i + 1) }) + ' · ' + tr(it, 'title')), detailText(it, s.q));
    a.append(pic(s.i), nm);
    a.onclick = e => { e.preventDefault(); begin(i); };
    li.append(a); if (s.n) li.append(el('p', 'lz-note', s.n));
    ol.append(li);
  });
  const start = btn(done ? t('lesson.start_again') : t('lesson.start'), 'btn primary lz-start');
  start.onclick = () => begin(0);
  const own = el('a', 'lz-own', t('lesson.make_own')); own.href = href('lessons');
  const off = el('div', 'lz-offline');
  import('../offline.js').then(m => { if (view?.contains(off)) off.append(m.saveButton(L.s)); }).catch(() => {});
  const ws = worksheetBox(L, code, back);
  sec.append(start, ol);
  if (quiz && !done) sec.append(quiz);
  sec.append(off, ws);
  if (R) sec.append(changeBox(L));
  sec.append(own);
  view.append(outer);
  const W = await import('../lessons/worksheet.js');
  const shots = W.shotsFor(code);
  if (shots) { outer.hidden = true; view.append(worksheetView(W, L, shots, () => { outer.hidden = false; h1.focus(); })); }
  function begin(i) { follow(L, code, back, i); }
  return h1;
}
/** Start following lesson L at stop i (code and back as in show()). */
function follow(L, code, back, i) {
  store.set('s', ACTIVE_KEY, { code, L, i, back });
  dispatchEvent(new CustomEvent('hb:play', { detail: true }));   // i18n-ignore: an event name
  navigate(stopHref(L.s[i]));
}

// ---------------------------------------------------------------- a ready lesson's questions on their own page
function quizPage(id) {
  const R = readyById(id), L = R && readyLesson(R, known);
  const outer = el('section', 'hsec lessons lesson-intro'), sec = el('div', 'lz-wrap'); outer.append(sec);
  const h1 = el('h1'); h1.tabIndex = -1;
  if (!L || !QUIZ[id]) {
    setTitle(t('lesson.broken_title')); h1.textContent = t('lesson.broken_title');
    const a = el('a', 'btn primary', t('lesson.make_own')); a.href = href('lessons');
    sec.append(h1, a); view.append(outer); return h1;
  }
  const title = t('rq.page_title', { name: L.t });
  setTitle(title); h1.textContent = title;
  const back = href('lessons', id);
  const lesson = el('a', 'lz-own', t('rq.to_lesson', { name: L.t })); lesson.href = back;
  const lead = el('p', 'lz-teacher', t('rq.page_lead', { n: num(QUIZ[id].length) }));
  const quiz = quizBox(R, L, i => follow(L, 'ready-' + id, back, i), false, true);
  const tools = el('div', 'lzq-tools');
  const print = btn(t('rq.print'), 'btn ghost'), copy = btn(t('rq.copy_link'), 'btn ghost'), said = el('span', 'lzq-said');
  said.setAttribute('role', 'status');
  copy.onclick = async () => {
    try { await navigator.clipboard.writeText(location.origin + href('quiz', id)); said.textContent = t('rq.copied'); }
    catch { said.textContent = location.origin + href('quiz', id); }
  };
  print.onclick = () => {
    outer.hidden = true;
    const wrap = el('section', 'ws-view'), bar = el('div', 'ws-bar');
    const go = btn(t('ws.print'), 'btn primary'), ret = btn(t('rq.back_questions'), 'btn ghost');
    go.onclick = () => window.print();
    ret.onclick = () => { wrap.remove(); outer.hidden = false; print.focus(); };
    const paper = el('div', 'ws-paper'); paper.append(quizSheet(R, title));
    bar.append(go, ret); wrap.append(bar, el('p', 'ws-tip', t('ws.tip')), paper);
    view.append(wrap); go.focus();
  };
  tools.append(print, copy, said);
  sec.append(el('p', 'lz-kicker', [t('rq.title'), agesText(R)].join(' · ')), h1, lead, quiz, tools, lesson);
  view.append(outer);
  return h1;
}

// ---------------------------------------------------------------- ready-made lessons (src/lessons/ready.js)
function readyList() {
  const box = el('section', 'lz-ready'); box.setAttribute('aria-labelledby', 'readyTitle');
  const h = el('h2', 'lz-h2', t('ready.h')); h.id = 'readyTitle';
  box.append(h, el('p', 'lz-hint', t('ready.intro')));
  const grid = el('ul', 'lz-ready-list');
  for (const R of READY) {
    const L = readyLesson(R, known); if (!L.s.length) continue;
    const li = el('li'), a = el('a', 'lz-ready-card'); a.href = href('lessons', R.id);
    const strip = el('span', 'lz-ready-pics'); strip.setAttribute('aria-hidden', 'true');
    for (const id of [...new Set(L.s.map(s => s.i))].slice(0, 3)) strip.append(pic(id));
    const txt = el('span', 'lz-ready-text');
    txt.append(el('b', '', L.t), el('small', '', agesText(R) + ' · ' + t('gallery.n_stops', { n: num(L.s.length) })), el('span', '', L.n));
    a.append(strip, txt); li.append(a); grid.append(li);
  }
  box.append(grid);
  return box;
}
// copy a ready lesson into the lesson maker, to change it
function changeBox(L) {
  const box = el('div', 'lz-ws');
  const go = btn(t('ready.change'), 'btn ghost');
  go.onclick = () => {
    const draft = store.get('l', DRAFT_KEY, null);
    if (draft?.s?.length && !confirm(t('ready.replace_draft'))) return;
    store.set('l', DRAFT_KEY, cleanLesson(L, known));
    navigate(href('lessons'));
  };
  box.append(go, el('p', 'lz-hint', t('ready.change_hint')));
  return box;
}

// ---------------------------------------------------------------- a printable worksheet (src/lessons/worksheet.js)
function worksheetBox(L, code, back) {
  const box = el('div', 'lz-ws');
  box.append(el('h2', 'lz-h2', t('ws.button')), el('p', 'lz-hint', t('ws.button_hint')));
  const make = btn(t('ws.make'), 'btn ghost');
  make.onclick = async () => (await import('../lessons/worksheet.js')).makeShots(L, code, back);
  box.append(make);
  return box;
}
function worksheetView(W, L, shots, back) {
  const wrap = el('section', 'ws-view');
  const bar = el('div', 'ws-bar');
  const opts = { blank: false, answers: true };
  const toggle = (text, k) => {
    const l = el('label'), c = el('input'); c.type = 'checkbox'; c.checked = opts[k];
    c.onchange = () => { opts[k] = c.checked; draw(); };
    l.append(c, ' ' + text); return l;
  };
  const printBtn = btn(t('ws.print'), 'btn primary'); printBtn.onclick = () => printSheet();
  const ret = btn(t('ws.back'), 'btn ghost'); ret.onclick = () => { wrap.remove(); back(); };
  bar.append(printBtn, toggle(t('ws.blank'), 'blank'), toggle(t('ws.with_answers'), 'answers'), ret);
  const tip = el('p', 'ws-tip', t('ws.tip'));
  const holder = el('div', 'ws-paper');
  wrap.append(bar, tip, holder);
  function draw() { holder.replaceChildren(W.sheet(L, shots, items, thumbs, opts)); }
  function printSheet() {
    document.body.classList.add('printing-ws');
    addEventListener('afterprint', () => document.body.classList.remove('printing-ws'), { once: true });
    window.print();
  }
  draw();
  setTimeout(() => printBtn.focus(), 0);
  return wrap;
}

const module = {
  isLessons: true,
  async init(ctx) {
    ({ items, thumbs } = await loadCatalog());
    if (!ctx.alive()) return;
    document.body.classList.add('home-mode');
    view = el('main', 'home'); view.id = 'homeView';
    document.querySelector('main.app').after(view);
    await this.route(ctx);
  },
  async route(ctx) {
    if (!view) return;
    view._off?.(); view.replaceChildren(); window.scrollTo(0, 0);
    const p = parse(), h = p.kind === 'quiz' ? quizPage(p.id) : p.kind === 'lesson' || p.id ? await player() : builder();
    if (ctx.alive?.() !== false && document.activeElement === document.body) h?.focus({ preventScroll: true });
  },
  dispose() { view?._off?.(); document.body.classList.remove('home-mode'); view?.remove(); view = null; },
};
export default module;
