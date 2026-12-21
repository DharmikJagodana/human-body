// Gallery: every model on its own, as a preview card, grouped by scale; plus the guided tours.
import { loadCatalog, LEVEL_NAME, ELEMENTS, TOURS } from '../data.js';

const GROUPS = [['body', 'Whole body'], ['organ', 'Organs'], ['tissue', 'Tissues'], ['cell', 'Cells'], ['organelle', 'Organelles'], ['molecule', 'Molecules'], ['atom', 'Atoms']];
const hashOf = id => '#explore-' + id.replace(/_/g, '-');
let view = null;

function el(tag, cls = '', text = '') { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }

function atomThumb(e) { // tiny electron-cloud picture drawn on a canvas
  const d = ELEMENTS[e], c = document.createElement('canvas'); c.width = 360; c.height = 270;
  const g = c.getContext('2d'); g.fillStyle = '#03050a'; g.fillRect(0, 0, 360, 270);
  const shells = d.z <= 2 ? 1 : d.z <= 10 ? 2 : d.z <= 18 ? 3 : 4;
  for (let s = shells; s >= 1; s--) {
    const r = 22 + s * 24, n = 500 * s;
    g.fillStyle = ['#7fd3ff', '#9b8cff', '#ffb36b', '#7dffb0'][s - 1] + '55';
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, rr = r * Math.sqrt(-Math.log(Math.random() + 1e-6)) * 0.75;
      g.fillRect(180 + Math.cos(a) * rr, 135 + Math.sin(a) * rr * 0.9, 1.6, 1.6);
    }
  }
  g.fillStyle = '#e0573f'; g.beginPath(); g.arc(180, 135, 6, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.font = '600 34px Inter, sans-serif'; g.textAlign = 'center'; g.fillText(e, 180, 250);
  return c.toDataURL('image/png');
}

export default {
  async init(ctx) {
    ctx.info({ tag: 'Gallery', title: 'Everything in the body, one by one', lead: '' });
    const { items, thumbs } = await loadCatalog();
    if (!ctx.alive()) return;
    document.body.classList.add('gallery-mode');
    view = el('section', 'gallery'); view.id = 'galleryView';
    document.querySelector('main.app').after(view);

    const head = el('div', 'ghead');
    head.append(el('h1', '', 'Everything in the body, one by one'),
      el('p', '', 'Every model in the explorer as a preview: real scanned organs, tissues and cells built from published measurements, molecules from real atomic coordinates, and atoms. Open any one on its own, or follow a guided tour from an organ down to an atom.'));
    const tools = el('div', 'gtools');
    const search = el('input'); search.type = 'search'; search.placeholder = 'Search, e.g. liver, neuron, insulin'; search.setAttribute('aria-label', 'Search the gallery');
    const chips = el('div', 'chips');
    let level = 'all';
    for (const [k, t] of [['all', 'All'], ...GROUPS.filter(([k]) => Object.values(items).some(i => i.level === k))]) {
      const b = el('button', 'chip', t); b.type = 'button'; b.setAttribute('aria-pressed', String(k === 'all'));
      b.addEventListener('click', () => { level = k; for (const x of chips.children) x.setAttribute('aria-pressed', String(x === b)); filter(); });
      chips.append(b);
    }
    tools.append(search, chips);
    head.append(tools);
    view.append(head);

    // tours
    const tsec = el('section', 'gsec tours');
    tsec.append(el('h2', '', 'Guided tours: organ to atom, step by step'));
    const trow = el('div', 'tourgrid');
    for (const T of TOURS) {
      const chain = T.chain.filter(k => items[k]);
      if (chain.length < 3) continue;
      const a = el('a', 'tourcard'); a.href = '#tour-' + T.id;
      const strip = el('div', 'strip');
      for (const k of chain.slice(1)) {
        const im = el('img'); im.alt = items[k].title; im.loading = 'lazy';
        im.src = thumbs[k] || (items[k].level === 'atom' ? atomThumb(items[k].elem) : '');
        strip.append(im);
      }
      a.append(strip, el('b', '', T.title), el('small', '', T.blurb));
      trow.append(a);
    }
    tsec.append(trow);
    view.append(tsec);

    // cards by level
    const cards = [];
    for (const [k, t] of GROUPS) {
      const list = Object.values(items).filter(i => i.level === k);
      if (!list.length) continue;
      const sec = el('section', 'gsec'); sec.dataset.level = k;
      sec.append(el('h2', '', `${t} · ${list.length}`));
      const grid = el('div', 'ggrid');
      for (const it of list) {
        const a = el('a', 'gcard'); a.href = hashOf(it.id);
        const im = el('img'); im.alt = ''; im.loading = 'lazy';
        im.src = thumbs[it.id] || (it.level === 'atom' ? atomThumb(it.elem) : '');
        const body = el('div', 'gbody');
        body.append(el('b', '', it.title), el('small', '', [LEVEL_NAME[it.level], it.size].filter(Boolean).join(' · ')));
        if (it.steps?.length) body.append(el('span', 'badge', `${it.steps.length} steps`));
        a.append(im, body);
        a.dataset.text = (it.title + ' ' + (it.summary || '') + ' ' + it.id).toLowerCase();
        grid.append(a); cards.push(a);
      }
      sec.append(grid); view.append(sec);
    }
    const credit = el('p', 'note', 'Anatomy: BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International. Molecules: RCSB Protein Data Bank (CC0). Cells and tissues: procedural Blender models from published dimensions.');
    view.append(credit);
    function filter() {
      const q = search.value.trim().toLowerCase();
      for (const c of cards) c.hidden = q && !c.dataset.text.includes(q);
      for (const s of view.querySelectorAll('.gsec[data-level]')) s.hidden = (level !== 'all' && s.dataset.level !== level) || ![...s.querySelectorAll('.gcard')].some(c => !c.hidden);
      tsec.hidden = level !== 'all' || !!q;
    }
    search.addEventListener('input', filter);
    window.scrollTo(0, 0);
  },
  dispose() { document.body.classList.remove('gallery-mode'); view?.remove(); view = null; },
};
