// The text pages (body systems, elements, support): the same text as their pre-rendered HTML (src/pages.js),
// shown in the app's own page so the header, language menu and links keep working.
import { loadCatalog } from '../data.js';
import { parse } from '../router.js';
import { textPage } from '../pages.js';
import { t } from '../i18n/index.js';

let view = null, cat = null;

const module = {
  isPages: true,
  async init(ctx) {
    cat = await loadCatalog();
    if (!ctx.alive()) return;
    document.body.classList.add('home-mode');
    view = document.createElement('main'); view.className = 'home'; view.id = 'homeView';
    document.querySelector('main.app').after(view);
    this.route(ctx);
  },
  async route() {
    if (!view) return;
    const { kind, id } = parse();
    const names = kind === 'glossary' ? (await import('virtual:term-names')).default : null;   // a word in every language
    if (!view) return;
    const p = textPage(kind, id, { ...cat, names }) || textPage(kind === 'molecules' ? 'molecules' : 'systems', null, cat);   // an unknown system or word: the list of systems
    const sec = document.createElement('article'); sec.className = 'textpage';
    sec.innerHTML = p.html;   // built from our own catalog and translations, every value escaped (src/pages.js)
    const h1 = sec.querySelector('h1'); if (h1) h1.tabIndex = -1;
    const nav = document.createElement('nav'); nav.className = 'tp-crumbs'; nav.setAttribute('aria-label', t('common.you_here'));
    p.trail.forEach(([name, url], i) => {
      if (i) nav.append(' › ');
      const a = document.createElement('a'); a.href = url; a.textContent = name; if (i === p.trail.length - 1) a.setAttribute('aria-current', 'page');
      nav.append(a);
    });
    sec.prepend(nav);
    view.replaceChildren(sec); window.scrollTo(0, 0);
    const slot = sec.querySelector('#offlinePanel');
    if (slot) import('../offline.js').then(m => { if (slot.isConnected) slot.replaceWith(m.panel()); }).catch(() => {});
    document.title = p.title;
    if (document.activeElement === document.body) h1?.focus({ preventScroll: true });
  },
  dispose() { document.body.classList.remove('home-mode'); view?.remove(); view = null; },
};
export default module;
