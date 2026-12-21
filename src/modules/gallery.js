// Home: the eyepiece "descent" hero, the guided tours, and the library of every model grouped by scale.
import { loadCatalog, ELEMENTS, TOURS, sizeText, tr, shortTitle } from '../data.js';
import { t, N_, num } from '../i18n/index.js';
import { href, parse } from '../router.js';

const GROUPS = [['body', N_('Whole body'), '×1'], ['organ', N_('Organs'), '×10'], ['tissue', N_('Tissues'), '×10³'], ['cell', N_('Cells'), '×10⁵'],
  ['organelle', N_('Organelles'), '×10⁶'], ['molecule', N_('Molecules'), '×10⁸'], ['atom', N_('Atoms'), '×10¹⁰']];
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
  return c.toDataURL('image/png');
}
const img = (it, thumbs) => {
  const im = el('img'); im.alt = ''; im.loading = 'lazy'; im.decoding = 'async';
  im.src = thumbs[it.id] || (it.level === 'atom' ? atomThumb(it.elem) : '');
  return im;
};
const sizeOf = it => it.scale_m ? sizeText(it.scale_m).replace(/^~/, '') : tr(it, 'size').replace(/^~/, '');

function scrollTo(target) {
  const h = parse().kind;
  const sec = h === 'tours' || h === 'library' ? view?.querySelector('#' + h) : null;
  if (sec) sec.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  else window.scrollTo(0, 0);
}

const module = {
  isGallery: true,
  async init(ctx) {
    const { items, thumbs } = await loadCatalog();
    if (!ctx.alive()) return;
    document.body.classList.add('home-mode');
    document.title = t('Human body explorer: from the whole body to a single atom');
    view = el('main', 'home'); view.id = 'homeView';   // the page's main landmark while the explorer is hidden
    document.querySelector('main.app').after(view);

    // ---- hero: the descent
    const hero = el('section', 'hero'); hero.setAttribute('aria-labelledby', 'heroTitle');
    const text = el('div', 'hero-text');
    const h1 = el('h1', '', t('Zoom from your whole body down to a single atom.')); h1.id = 'heroTitle'; h1.tabIndex = -1;
    text.append(h1,
      el('p', 'hero-lead', t('Real scanned organs, tissues and cells built from measurements, and molecules from their actual atomic coordinates. Every one in 3D, and every one explained step by step.')));
    const cta = el('div', 'cta');
    const go = el('a', 'btn primary', t('Take the oxygen tour')); go.href = href('tour', 'oxygen'); go.prepend(el('span', 'ico', '▶'));
    const ex = el('a', 'btn ghost', t('Explore the body')); ex.href = href('explore', 'body');
    cta.append(go, ex);
    text.append(cta);
    const descent = el('ol', 'descent'); descent.setAttribute('aria-label', t('From the body to an iron atom'));
    for (const k of HERO.filter(k => items[k])) {
      const it = items[k], li = el('li'), a = el('a'); a.href = hashOf(k);
      const eye = el('span', 'eye'); eye.append(img(it, thumbs));
      a.append(eye, el('span', 'mag', MAG[it.level] || ''), el('b', '', shortTitle(it)), el('span', 'len', sizeOf(it)));
      li.append(a); descent.append(li);
    }
    hero.append(text, descent);
    view.append(hero);

    // ---- tours
    const tsec = el('section', 'hsec'); tsec.id = 'tours';
    const th = el('div', 'hsec-head');
    th.append(el('h2', '', t('Guided tours')), el('p', '', t('Each tour starts with the whole body and ends at an atom. At every stop it plays the steps, highlighting the parts as it goes.')));
    const tgrid = el('div', 'tourgrid');
    for (const T of TOURS) {
      const chain = T.chain.filter(k => items[k]);
      if (chain.length < 3) continue;
      const a = el('a', 'tourcard'); a.href = href('tour', T.id);
      const strip = el('span', 'tstrip');
      for (const k of chain.slice(1)) { const e = el('span', 'eye sm'); e.append(img(items[k], thumbs)); strip.append(e); }
      const tx = el('span', 'tc-text');
      tx.append(el('b', '', t(T.title)), el('small', '', t(T.blurb)), el('span', 'tc-n', t('{n} stops', { n: chain.length }) + ' · ' + chain.slice(1).map(k => shortTitle(items[k])).join(' → ')));
      a.append(strip, tx);
      tgrid.append(a);
    }
    tsec.append(th, tgrid);
    view.append(tsec);

    // ---- library
    const lsec = el('section', 'hsec'); lsec.id = 'library';
    const lh = el('div', 'hsec-head');
    lh.append(el('h2', '', t('Library')), el('p', '', t('All {n} models, from the largest to the smallest. Open any one on its own.', { n: num(Object.keys(items).length) })));
    const tools = el('div', 'ltools');
    const search = el('input'); search.type = 'search'; search.placeholder = t('Search: liver, neuron, insulin…'); search.setAttribute('aria-label', t('Search the library'));
    const chips = el('div', 'chips'); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', t('Filter by scale'));
    let level = 'all';
    for (const [k, name] of [['all', N_('All')], ...GROUPS.filter(([k]) => Object.values(items).some(i => i.level === k))]) {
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
      const h = el('h3', 'lhead'); h.append(el('span', 'mag', mag), el('span', '', t(name)), el('span', 'cnt', num(list.length)));
      const grid = el('div', 'lgrid');
      for (const it of list) {
        const a = el('a', 'lcard'); a.href = hashOf(it.id);
        const body = el('span', 'lbody');
        body.append(el('b', '', tr(it, 'title')), el('small', '', sizeOf(it)));
        if (it.steps?.length) body.append(el('span', 'badge', t('{n} steps', { n: num(it.steps.length) })));
        a.append(el('span', 'lpic'), body);
        a.firstChild.append(img(it, thumbs));
        a.dataset.text = [it.title, it.summary, tr(it, 'title'), tr(it, 'summary'), it.id].join(' ').toLowerCase();   // search in both languages
        grid.append(a); cards.push(a);
      }
      sec.append(h, grid); lsec.append(sec);
    }
    const empty = el('p', 'empty', t('Nothing matches that. Try a broader word, such as "cell" or "heart".')); empty.hidden = true;
    lsec.append(empty);
    view.append(lsec);

    const foot = el('footer', 'credits');
    foot.append(el('p', 'disclaimer', t('For learning only, not medical advice. Numbers are typical adult values; normal ranges vary with age, sex and laboratory, so don’t use them to interpret your own results. If you have symptoms or questions about your health, see a qualified clinician.')),
      el('p', '', t('Anatomy: BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International (rescaled and regrouped; lungs, liver and thyroid reconstructed). Molecules: atomic coordinates from the RCSB Protein Data Bank (CC0). Cells and tissues: procedural Blender models built from published measurements.')));
    const gh = el('a', '', t('Open source on GitHub')); gh.href = 'https://github.com/DharmikJagodana/human-body'; gh.rel = 'noopener';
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
