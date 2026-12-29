// Home: the eyepiece "descent" hero, the guided tours, the library of every model grouped by scale, and the glossary.
import { loadCatalog, ELEMENTS, TOURS, sizeText, tr, shortTitle } from '../data.js';
import { t, tx, N_, num, numNodes } from '../i18n/index.js';
import { href, parse } from '../router.js';
import { glossaryList } from '../glossary.js';
import { MOLS, MOL_FAMILIES } from '../molecules.js';

const GROUPS = [['body', N_('common.whole_body'), '×1'], ['organ', N_('common.organs'), '×10'], ['tissue', N_('gallery.tissues'), '×10³'], ['cell', N_('gallery.cells'), '×10⁵'],
  ['organelle', N_('gallery.organelles'), '×10⁶'], ['molecule', N_('gallery.molecules'), '×10⁸'], ['atom', N_('gallery.atoms'), '×10¹⁰']];
const MAG = Object.fromEntries(GROUPS.map(g => [g[0], g[2]]));
const HERO = ['body', 'lungs', 'alveolus', 'rbc', 'hemoglobin', 'heme', 'atom_Fe'];
const hashOf = id => href('explore', id);
let view = null;

function el(tag, cls = '', text = '') { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }

function atomThumb(e) { // a small electron-cloud picture drawn on a canvas
  const d = ELEMENTS[e], c = document.createElement('canvas'); c.width = 360; c.height = 270;
  const g = c.getContext('2d'); g.fillStyle = '#15122b'; g.fillRect(0, 0, 360, 270);
  const shells = d.z <= 2 ? 1 : d.z <= 10 ? 2 : d.z <= 18 ? 3 : 4;
  for (let s = shells; s >= 1; s--) {
    const r = 18 + s * 20, n = 500 * s;
    g.fillStyle = ['#8f82ff', '#b6a8ff', '#ff9cc0', '#ffd0e0'][s - 1] + '55';
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, rr = r * Math.sqrt(-Math.log(Math.random() + 1e-6)) * 0.75;
      g.fillRect(180 + Math.cos(a) * rr, 135 + Math.sin(a) * rr * 0.9, 1.6, 1.6);
    }
  }
  g.fillStyle = '#ff6b9d'; g.beginPath(); g.arc(180, 135, 6, 0, 7); g.fill();
  return c;
}
// an atom's picture is drawn only when it comes near the screen, and encoded off the main thread (once per element)
const atomUrls = new Map();
const atomSeen = typeof IntersectionObserver === 'function' && new IntersectionObserver(es => {
  for (const e of es) if (e.isIntersecting) { atomSeen.unobserve(e.target); paintAtom(e.target); }
}, { rootMargin: '300px' });
function paintAtom(im) {
  const k = im.dataset.elem;
  if (!atomUrls.has(k)) atomUrls.set(k, new Promise(res => atomThumb(k).toBlob(b => res(b ? URL.createObjectURL(b) : ''), 'image/webp', 0.82)));
  atomUrls.get(k).then(u => { if (u) im.src = u; });
}
const img = (it, thumbs) => {
  const im = el('img'); im.alt = ''; im.loading = 'lazy'; im.decoding = 'async'; im.width = 360; im.height = 270;   // the pictures' own size, so the layout never jumps
  if (thumbs[it.id]) im.src = thumbs[it.id];
  else if (it.level === 'atom') { im.dataset.elem = it.elem; atomSeen ? atomSeen.observe(im) : paintAtom(im); }
  return im;
};
const sizeOf = it => (it.scale_m ? sizeText(it.scale_m) : tr(it, 'size')).replace(/^(\u2066?)~/, '$1');

/** The tab title follows the section the address names, as the prerendered page has it. */
function setTitle() {
  const k = parse().kind;
  document.title = k === 'tours' ? t('common.name_human_body_explorer', { name: t('common.guided_tours') })
    : k === 'library' ? t('common.name_human_body_explorer', { name: t('common.library') })
    : k === 'glossary' ? t('common.name_human_body_explorer', { name: t('gloss.title') })
    : t('common.human_body_explorer_whole_body');
}
function scrollTo(target) {
  setTitle();
  const h = parse().kind;
  const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  const term = h === 'glossary' && location.hash.startsWith('#g-') ? view?.querySelector(location.hash) : null;
  if (term) { term.scrollIntoView({ behavior, block: 'center' }); term.classList.remove('hit'); void term.offsetWidth; term.classList.add('hit'); return; }   // a term opened from its card
  const sec = h === 'tours' || h === 'library' || h === 'glossary' ? view?.querySelector('#' + h) : null;
  if (sec) sec.scrollIntoView({ behavior });
  else window.scrollTo(0, 0);
}

const module = {
  isGallery: true,
  async init(ctx) {
    const { items, thumbs } = await loadCatalog();
    if (!ctx.alive()) return;
    document.body.classList.add('home-mode');
    setTitle();
    view = el('main', 'home'); view.id = 'homeView';   // the page's main landmark while the explorer is hidden
    document.querySelector('main.app').after(view);

    // ---- hero: the descent
    const hero = el('section', 'hero'); hero.setAttribute('aria-labelledby', 'heroTitle');
    const text = el('div', 'hero-text');
    const h1 = el('h1', '', t('common.zoom_your_whole_body_down')); h1.id = 'heroTitle'; h1.tabIndex = -1;
    text.append(h1,
      el('p', 'hero-lead', t('common.real_scanned_organs_tissues_cells')));
    const cta = el('div', 'cta');
    const go = el('a', 'btn primary', t('gallery.take_oxygen_tour')); go.href = href('tour', 'oxygen'); go.prepend(el('span', 'ico', '▶'));
    const ex = el('a', 'btn ghost', t('gallery.explore_body')); ex.href = href('explore', 'body');
    cta.append(go, ex);
    text.append(cta);
    const descent = el('ol', 'descent'); descent.setAttribute('aria-label', t('gallery.body_iron_atom'));
    for (const k of HERO.filter(k => items[k])) {
      const it = items[k], li = el('li'), a = el('a'); a.href = hashOf(k);
      const eye = el('span', 'eye'); eye.append(img(it, thumbs));
      const mag = el('span', 'mag'); mag.append(...numNodes(MAG[it.level] || ''));
      a.append(eye, mag, el('b', '', shortTitle(it)), el('span', 'len', sizeOf(it)));
      li.append(a); descent.append(li);
    }
    hero.append(text, descent);
    view.append(hero);

    // ---- tours
    const tsec = el('section', 'hsec'); tsec.id = 'tours';
    const th = el('div', 'hsec-head');
    th.append(el('h2', '', t('common.guided_tours')), el('p', '', t('gallery.each_tour_starts_whole_body')));
    const tgrid = el('div', 'tourgrid');
    for (const T of TOURS) {
      const chain = T.chain.filter(k => items[k]);
      if (chain.length < 3) continue;
      const a = el('a', 'tourcard'); a.href = href('tour', T.id);
      const strip = el('span', 'tstrip');
      for (const k of chain.slice(1)) { const e = el('span', 'eye sm'); e.append(img(items[k], thumbs)); strip.append(e); }
      const txt = el('span', 'tc-text');
      txt.append(el('b', '', tx(T.title)), el('small', '', tx(T.blurb)), el('span', 'tc-n', t('gallery.n_stops', { n: chain.length }) + ' · ' + chain.slice(1).map(k => shortTitle(items[k])).join(' → ')));
      a.append(strip, txt);
      tgrid.append(a);
    }
    // teachers can chain their own views into a lesson (src/modules/lessons.js)
    const make = el('a', 'tourcard make'); make.href = href('lessons');
    const mtxt = el('span', 'tc-text');
    mtxt.append(el('b', '', t('lesson.card_title')), el('small', '', t('lesson.card_text')), el('span', 'tc-n', t('lesson.card_cta')));
    const plus = el('span', 'tstrip make-plus'); plus.setAttribute('aria-hidden', 'true'); plus.textContent = '+';   // i18n-ignore: a drawn plus sign
    make.append(plus, mtxt);
    tgrid.append(make);
    // what else a teacher can do with it, each in a line
    const teach = el('div', 'teach');
    teach.append(el('h3', '', t('teach.h')));
    const tl = el('ul');
    for (const [title, text, k] of [[N_('teach.lessons_t'), N_('teach.lessons_d'), 'lessons'], [N_('teach.offline_t'), N_('teach.offline_d'), 'offline'], [N_('teach.pictures_t'), N_('teach.pictures_d'), 'explore']]) {
      const li = el('li'), a = el('a', '', t(title)); a.href = k === 'explore' ? href('explore', 'body') : href(k);
      li.append(a, el('span', '', t(text))); tl.append(li);
    }
    teach.append(tl);
    tsec.append(th, tgrid, teach);
    view.append(tsec);

    // ---- library
    const lsec = el('section', 'hsec'); lsec.id = 'library';
    const lh = el('div', 'hsec-head');
    lh.append(el('h2', '', t('common.library')), el('p', '', t('gallery.all_n_models_largest_smallest', { n: num(Object.keys(items).length) })));
    const tools = el('div', 'ltools');
    const search = el('input'); search.type = 'search'; search.placeholder = t('gallery.search_liver_neuron_insulin'); search.setAttribute('aria-label', t('gallery.search_library'));
    const chips = el('div', 'chips'); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', t('gallery.filter_scale'));
    let level = 'all';
    for (const [k, name] of [['all', N_('gallery.all')], ...GROUPS.filter(([k]) => Object.values(items).some(i => i.level === k))]) {
      const b = el('button', 'chip', t(name)); b.type = 'button'; b.setAttribute('aria-pressed', String(k === 'all'));
      b.addEventListener('click', () => { level = k; for (const x of chips.children) x.setAttribute('aria-pressed', String(x === b)); filter(); });
      chips.append(b);
    }
    tools.append(search, chips);
    lsec.append(lh, tools);
    const cards = [];
    for (const [k, name, mag] of GROUPS) {
      const list = Object.values(items).filter(i => i.level === k);
      if (!list.length) continue;
      const sec = el('section', 'lgroup'); sec.dataset.level = k;
      const h = el('h3', 'lhead'); const mg = el('span', 'mag'); mg.append(...numNodes(mag));
      h.append(mg, el('span', '', t(name)), el('span', 'cnt', num(list.length)));
      const grid = el('div', 'lgrid');
      for (const it of list) {
        const a = el('a', 'lcard'); a.href = hashOf(it.id);
        const body = el('span', 'lbody');
        body.append(el('b', '', tr(it, 'title')), el('small', '', sizeOf(it)));
        if (it.steps?.length) body.append(el('span', 'badge', t('gallery.n_steps', { n: num(it.steps.length) })));
        a.append(el('span', 'lpic'), body);
        a.firstChild.append(img(it, thumbs));
        a.dataset.text = [it.title, it.summary, tr(it, 'title'), tr(it, 'summary'), it.id].join(' ').toLowerCase();   // search in both languages
        grid.append(a); cards.push(a);
      }
      sec.append(h, grid); lsec.append(sec);
    }
    const empty = el('p', 'empty', t('gallery.nothing_matches_try_broader_word')); empty.hidden = true;
    lsec.append(empty);
    view.append(lsec);

    // ---- molecules of life: one row of links per family (the pages: src/pages.js)
    const msec = el('section', 'hsec'); msec.id = 'molecules';
    const mh = el('div', 'hsec-head'), mh2 = el('h2'), mlink = el('a', '', t('mols.title')); mlink.href = href('molecules'); mh2.append(mlink);
    mh.append(mh2, el('p', '', t('mols.intro')));
    msec.append(mh);
    for (const [f, name] of MOL_FAMILIES) {
      const row = el('div', 'mol-row'); row.append(el('h3', '', t(name)));
      const ul = el('ul');
      for (const m of MOLS.filter(x => x.fam === f)) { const li = el('li'), a = el('a', 'chip', t(m.name)); a.href = href('molecules', m.id); li.append(a); ul.append(li); }
      row.append(ul); msec.append(row);
    }
    view.append(msec);

    // ---- glossary
    const gsec = el('section', 'hsec'); gsec.id = 'glossary';
    const gh2 = el('div', 'hsec-head');
    gh2.append(el('h2', '', t('gloss.title')), el('p', '', t('gloss.intro')));
    const dl = el('dl', 'glist');
    for (const g of glossaryList()) {
      const row = el('div'); row.id = 'g-' + g.id;
      const dd = el('dd', '', g.def);
      if (g.model && items[g.model]) { dd.append(el('br')); const a = el('a', '', t('gloss.see_3d') + ': ' + shortTitle(items[g.model])); a.href = hashOf(g.model); dd.append(a); }
      const dt = el('dt'), wa = el('a', '', g.term); wa.href = href('glossary', g.id); dt.append(wa);
      row.append(dt, dd); dl.append(row);
    }
    gsec.append(gh2, dl);
    view.append(gsec);

    const foot = el('footer', 'credits');
    foot.append(el('p', 'disclaimer', t('common.learning_only_not_medical_advice')),
      el('p', '', t('gallery.anatomy_bodyparts3d_database_center_life')));
    for (const [k, label] of [['glossary', 'gloss.footer_link'], ['molecules', 'mols.title'], ['systems', 'systems.title'], ['elements', 'elements.title'], ['lessons', 'lesson.make_title'], ['offline', 'offline.title'], ['support', 'support.title']]) {
      const a = el('a', 'gl-foot', t(label)); a.href = href(k); foot.append(a);
    }
    const gh = el('a', '', t('gallery.open_source_on_github')); gh.href = 'https://github.com/DharmikJagodana/human-body'; gh.rel = 'noopener';
    foot.append(gh);
    view.append(foot);

    function filter() {
      const q = search.value.trim().toLowerCase();
      for (const c of cards) c.hidden = !!q && !c.dataset.text.includes(q);
      let any = false;
      for (const s of lsec.querySelectorAll('.lgroup')) {
        s.hidden = (level !== 'all' && s.dataset.level !== level) || ![...s.querySelectorAll('.lcard')].some(c => !c.hidden);
        any ||= !s.hidden;
      }
      empty.hidden = any;
    }
    search.addEventListener('input', filter);
    requestAnimationFrame(scrollTo);
  },
  route() { scrollTo(); },
  dispose() { document.body.classList.remove('home-mode'); view?.remove(); view = null; },
};
export default module;
