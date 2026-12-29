// Real addresses, one per page and language, so every page can be shared, indexed and pre-rendered:
//   /                      home          /tours/   /library/   /glossary/
//   /lessons/              make a lesson /lesson/#<code>   follow one (the lesson is in the code: src/lessons/codec.js)
//   /lessons/heart/        a ready-made lesson               /glossary/alveolus/   one body word
//   /lessons/heart/quiz/   its questions on their own page, to send to a class or print
//   /molecules/ /molecules/glucose/   molecules of life (src/molecules.js)
//   /systems/ /systems/digestive/ /elements/ /support/ /offline/   text pages (src/pages.js)
//   /explore/heart/        a model       /tour/oxygen/   a guided tour
//   /hi/explore/heart/     the same page in another language (English has no prefix)
// Old #explore-heart style links are rewritten to the new address on load.
import { getLang, isLang, DEFAULT } from './i18n/index.js';

export const slug = id => id.replace(/_/g, '-');
export const unslug = s => s.replace(/-/g, '_');

/** The language a path asks for (the first segment, if it is a known language). */
export function langFromPath(path = location.pathname) {
  const seg = path.split('/')[1] || '';
  return isLang(seg) ? seg : DEFAULT;
}
const prefix = (lang = getLang()) => (lang === DEFAULT ? '' : '/' + lang);

/** The address of a page: href('explore', 'red_blood_cell') → /explore/red-blood-cell/ */
export function href(kind = 'home', id = null, lang = getLang()) {
  const p = { home: '/', tours: '/tours/', library: '/library/', glossary: `/glossary/${id ? slug(id) + '/' : ''}`, lessons: `/lessons/${id ? id + '/' : ''}`, quiz: `/lessons/${id}/quiz/`, lesson: '/lesson/', systems: `/systems/${id ? slug(id) + '/' : ''}`, elements: '/elements/', molecules: `/molecules/${id ? slug(id) + '/' : ''}`, support: '/support/', offline: '/offline/', explore: `/explore/${id ? slug(id) + '/' : ''}`, tour: `/tour/${id}/` }[kind] || '/';
  return prefix(lang) + p;
}

/** What the current address shows: { kind: 'home'|'tours'|'library'|'glossary'|'explore'|'tour', id } */
export function parse(path = location.pathname) {
  let segs = path.split('/').filter(Boolean);
  if (segs.length && isLang(segs[0])) segs = segs.slice(1);
  const [a, b, c] = segs;
  if (a === 'explore') return { kind: 'explore', id: b ? unslug(b) : 'body' };
  if (a === 'tour' && b) return { kind: 'tour', id: b };
  if (a === 'systems') return { kind: 'systems', id: b ? unslug(b) : null };
  if (a === 'glossary' && b) return { kind: 'glossary', id: unslug(b) };   // one body word
  if (a === 'molecules') return { kind: 'molecules', id: b ? unslug(b) : null };
  if (a === 'lessons' && b && c === 'quiz') return { kind: 'quiz', id: b };   // its questions on their own page
  if (a === 'lessons' && b) return { kind: 'lessons', id: b };             // a ready-made lesson (src/lessons/ready.js)
  if (a === 'tours' || a === 'library' || a === 'glossary' || a === 'lessons' || a === 'lesson' || a === 'elements' || a === 'support' || a === 'offline') return { kind: a, id: null };
  return { kind: 'home', id: null };
}

/** The same page in another language. */
export function inLanguage(code) {
  const { kind, id } = parse();
  return href(kind, id, code) + (kind === 'lesson' ? location.hash : '');   // a lesson is carried in its #code
}

/** Move to an address inside the app without reloading. */
export function navigate(url, { replace = false } = {}) {
  if (url === location.pathname + location.search + location.hash) return;
  history[replace ? 'replaceState' : 'pushState'](null, '', url);
  dispatchEvent(new Event('hb:route'));
}
/** Record an address the app has already moved to (no new route event). */
export function record(url) { if (url !== location.pathname) history.pushState(null, '', url); }

/** Rewrite an old #explore-heart / #tour-oxygen / #library link to its real address. */
export function upgradeHash() {
  const h = location.hash.slice(1);
  if (!h) return;
  let m;
  const to = (m = h.match(/^explore[-/](.+)$/)) ? href('explore', unslug(m[1]))
    : h === 'explore' ? href('explore')
    : (m = h.match(/^tour-(\w+)$/)) ? href('tour', m[1])
    : h === 'tours' || h === 'library' ? href(h)
    : h === 'home' ? href('home') : null;
  if (to) history.replaceState(null, '', to);
}

/** Keep clicks on the app's own links inside the app. */
export function interceptLinks() {
  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href]');
    if (a?.getAttribute('href').startsWith('#')) return;   // a link within the page
    if (!a || a.target || a.hasAttribute('download') || a.dataset.reload !== undefined) return;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin || /\.\w+$/.test(u.pathname)) return;
    if (langFromPath(u.pathname) !== getLang()) return;   // another language: a full load
    e.preventDefault();
    navigate(u.pathname + u.search + u.hash);   // a term in the glossary: /glossary/#g-atrium; a word's part: /explore/leg/?part=Right_tibia
  });
}
