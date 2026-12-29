// After `vite build`: writes a real HTML page for every address in every language, so search engines, AI
// answer engines, link previews and readers without JavaScript get the text, and the app takes over in the browser.
//   dist/index.html, dist/tours/, dist/library/, dist/glossary/, dist/explore/<id>/, dist/tour/<id>/   (English)
//   dist/<lang>/…                                                                        (each ready language)
//   dist/sitemap.xml (an index of dist/sitemap-<lang>.xml, with hreflang), robots.txt, llms.txt, llms-full.txt, 404.html, thumbs/<id>.jpg
// Text comes from the same places as the app (src/data.js, src/steps.js, src/i18n), through the same t().
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { execSync } from 'node:child_process';
import { createServer } from 'vite';

const ROOT = new URL('..', import.meta.url).pathname;
const DIST = join(ROOT, 'dist');
const SITE = 'https://human-body.dharmikjagodana.com';
const READY_SHARE = 0.9;   // below this share translated, a language's pages are built (its links work) but kept out of search

// The app's own modules, loaded through Vite so import.meta.glob and friends work; catalogs come from disk.
const vite = await createServer({ root: ROOT, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
const realFetch = globalThis.fetch;
globalThis.fetch = async url => {
  const m = String(url).match(/(models|thumbs)\/([\w.-]+)$/);
  if (!m) return realFetch(url);
  const f = join(ROOT, 'public', m[1], m[2]);
  return existsSync(f) ? new Response(readFileSync(f)) : new Response('', { status: 404 });
};
const i18n = await vite.ssrLoadModule('/src/i18n/index.js');
const data = await vite.ssrLoadModule('/src/data.js');
const router = await vite.ssrLoadModule('/src/router.js');
const { glossaryList } = await vite.ssrLoadModule('/src/glossary.js');
const { textPage, systemsWith, SYSTEM_MODELS } = await vite.ssrLoadModule('/src/pages.js');
const { TERMS } = await vite.ssrLoadModule('/src/glossary.js');
const { MOLS } = await vite.ssrLoadModule('/src/molecules.js');
const { READY, readyLesson, agesText } = await vite.ssrLoadModule('/src/lessons/ready.js');
const { QUIZ } = await vite.ssrLoadModule('/src/lessons/quiz.js');
const names = (await vite.ssrLoadModule('virtual:term-names')).default;   // every body word in every language
const { t, tx, N_, LANGS, DEFAULT, useLang, getLang } = i18n;
const { items, order, thumbs, anatomy } = await data.loadCatalog();
const { TOURS, tr, trFacts, shortTitle, LEVEL_NAME, sizeText, modelFiles, seoTitle, nameWithEnglish } = data;
const { href } = router;

// What the page may load: its own files, Google Fonts, the Draco decoder (WebAssembly in a blob worker), and
// Cloudflare Web Analytics, which Cloudflare injects into every page.
const CSP = ["default-src 'self'", "script-src 'self' 'wasm-unsafe-eval' https://static.cloudflareinsights.com", "worker-src 'self' blob:", "style-src 'self' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com", "img-src 'self' data: blob:", "connect-src 'self' data: blob: https://cloudflareinsights.com", "object-src 'none'", "base-uri 'self'", "form-action 'self'"].join('; ');
const template = readFileSync(join(DIST, 'index.html'), 'utf8')
  .replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${CSP}">`);
// the page's fixed interface (skip link, header, button labels, the no-JavaScript line) in the page's language, as the
// app's applyStatic() does once it runs: readers without JavaScript and search engines see it translated too
const staticText = html => html
  .replace(/(data-i18n="([\w.]+)"[^>]*>)[^<]*/g, (m, open, key) => open + esc(t(key)))
  .replace(/<[^>]*\sdata-i18n-attr="([^"]+)"[^>]*>/g, (tag, pairs) => pairs.split(',').reduce((x, pair) => {
    const [attr, key] = pair.split(':');
    return x.replace(new RegExp(`(\\s${attr}=")[^"]*"`), (m, a) => a + esc(t(key)) + '"');
  }, tag));
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
// shortens to about n characters' width at a clause or word break; Chinese and Japanese have no spaces and their
// characters are twice as wide in search results, so they count double and are cut after 。、，
const wide = c => /[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(c);
function clip(s, n = 158) {
  const ch = [...s]; let w = 0, i = 0;
  for (; i < ch.length; i++) { w += wide(ch[i]) ? 2 : 1; if (w > n - 1) break; }
  if (i >= ch.length) return s;
  const head = ch.slice(0, i).join(''), sp = head.lastIndexOf(' ');
  const pu = Math.max(...['。', '、', '，', '；', '！', '？', '।'].map(p => head.lastIndexOf(p)));
  const cut = pu > head.length * 0.5 ? pu + 1 : sp > head.length * 0.5 ? sp : head.length;
  return head.slice(0, cut).replace(/[、，；。\s]+$/, '') + '…';
}
const write = (path, html) => { const f = join(DIST, path, path.endsWith('.html') ? '' : 'index.html'); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, html); };

// ---------- which languages are ready
const keyCount = Number(execSync('node scripts/i18n.mjs --count', { cwd: ROOT }));
const langs = [];
for (const L of LANGS) {
  if (L.code === DEFAULT) { langs.push(L); continue; }
  const f = join(ROOT, 'src/i18n/locales', L.code + '.json');
  const s = JSON.parse(readFileSync(f, 'utf8'));
  const done = Object.values(s).filter(Boolean).length;
  if (keyCount && done / keyCount >= READY_SHARE) langs.push(L);
  else console.log(`prerender: ${L.code} is ${done}/${keyCount} translated: pages built with noindex, left out of the sitemap until ${READY_SHARE * 100}%`);
}

// preview pictures: public/thumbs/<id>.jpg (scripts/thumbs.mjs), copied into dist by Vite; the base64 bundle is not shipped
rmSync(join(DIST, 'models/thumbs.json'), { force: true });

// Link-preview pictures: the 1200×630 card from scripts/og-cards.mjs when there is one, else the small render
const jpegSize = buf => { for (let i = 2; i < buf.length;) { const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
  if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) }; i += 2 + len; } return null; };
const imgOf = path => { const f = join(DIST, path); const d = existsSync(f) && jpegSize(readFileSync(f)); return { url: SITE + path, ...(d || { w: 1200, h: 630 }) }; };
const slugOf = id => href('explore', id, DEFAULT).split('/').filter(Boolean).pop();
const image = id => (existsSync(join(DIST, 'og', slugOf(id) + '.jpg')) ? imgOf(`/og/${slugOf(id)}.jpg`) : existsSync(join(DIST, 'thumbs', id + '.jpg')) ? imgOf(`/thumbs/${id}.jpg`) : imgOf('/og.jpg'));
const ogLocale = L => (L.code.includes('-') ? L.code.replace(/-(\w+)$/, (_, r) => '_' + r.toUpperCase()) : `${L.code}_${L.region || (L.code === 'en' ? 'US' : L.code.toUpperCase())}`);
const imageLd = (img, caption) => ({ '@type': 'ImageObject', contentUrl: img.url, url: img.url, width: img.w, height: img.h, caption });
const ME = { '@type': 'Person', '@id': SITE + '/#author', name: 'Dharmik Jagodana', url: 'https://github.com/DharmikJagodana' };
const today = new Date().toISOString().slice(0, 10);
// what a page is about, in schema.org terms: organs, tissues and cells are all AnatomicalStructures
const aboutOf = it => ({ '@type': { molecule: 'MolecularEntity', atom: 'ChemicalSubstance' }[it.level] || (it.level === 'body' ? 'AnatomicalSystem' : 'AnatomicalStructure'), name: tr(it, 'title') });

// ---------- one page
// Start downloading the page's 3D model (and the Draco decoder) with the HTML, not after the scripts have run
// A first visit's "how to use the view" card, in the page itself so it shows with the first paint instead of after the
// scripts (public/theme.js shows it only to a reader who has not closed it before; src/modules/explore.js wires it up)
function hintCard(kind, id) {
  const it = kind === 'explore' ? items[id || 'body'] : kind === 'tour' ? items[TOURS.find(T => T.id === id)?.chain[0]] : null;
  if (!it) return '';
  const scannedIt = it.level === 'body' || (it.level === 'organ' && !!it.min);
  const li = (k, cls = '') => `<li${cls ? ` class="${cls}"` : ''}>${esc(t(k))}</li>`;
  return `\n    <div class="hint" id="hint" data-static role="region" aria-labelledby="hint-title" data-nosnippet>` +
    `<p class="hint-title" id="hint-title">${esc(t('explore.hint_title'))}</p><ul>` +
    li('explore.hint_turn_touch', 'on-touch') + li('explore.hint_turn_mouse', 'on-mouse') + li('explore.hint_pick_touch', 'on-touch') + li('explore.hint_pick_mouse', 'on-mouse') +
    (it.steps?.length ? li('explore.hint_play') : '') + (scannedIt ? li('explore.hint_orient') : '') + li('explore.hint_keys', 'on-mouse') +
    `</ul><button class="btn primary" type="button">${esc(t('explore.hint_ok'))}</button></div>`;
}
function preloads(kind, id) {
  const it = kind === 'explore' ? items[id || 'body'] : kind === 'tour' ? items[TOURS.find(T => T.id === id)?.chain[0]] : null;
  const files = it ? modelFiles(it) : [];
  if (!files.length) return '';
  return ['/draco/draco_wasm_wrapper.js', '/draco/draco_decoder.wasm', ...files.map(f => '/models/' + f)]
    .map(u => `\n<link rel="preload" href="${u}" as="fetch" crossorigin>`).join('');
}
function page({ kind, id = null, title, description, body, ld, img = imgOf('/og.jpg'), alt = t('common.human_body_explorer'), lang }) {
  const url = SITE + href(kind, id, lang.code);
  const pre = preloads(kind, id);
  const alts = langs.map(L => `<link rel="alternate" hreflang="${L.code}" href="${SITE + href(kind, id, L.code)}">`).join('\n')
    + `\n<link rel="alternate" hreflang="x-default" href="${SITE + href(kind, id, DEFAULT)}">`;
  const head = `<link rel="canonical" href="${url}">${pre}
${alts}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(t('common.human_body_explorer'))}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${img.url}">
<meta property="og:image:type" content="image/jpeg">
<meta property="og:image:width" content="${img.w}">
<meta property="og:image:height" content="${img.h}">
<meta property="og:image:alt" content="${esc(alt)}">
<meta property="og:locale" content="${ogLocale(lang)}">
${langs.filter(L => L !== lang).map(L => `<meta property="og:locale:alternate" content="${ogLocale(L)}">`).join('\n')}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(title)}">
<meta name="twitter:description" content="${esc(description)}">
<meta name="twitter:image" content="${img.url}">
<meta name="twitter:image:alt" content="${esc(alt)}">${langs.includes(lang) ? '' : '\n<meta name="robots" content="noindex">'}
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
  return staticText(template)
    .replace(/<html lang="[^"]*">/, `<html lang="${lang.code}" dir="${lang.dir || 'ltr'}">`)
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(description)}">`)
    .replace('<!--seo-head-->', head)
    .replace('<!--seo-body-->', body)
    .replace(/(<div id="labels"[^>]*><\/div>)/, m => m + hintCard(kind, id));
}
const site = lang => ({ '@type': 'WebSite', '@id': SITE + '/#site', name: t('common.human_body_explorer'), url: SITE + href('home', null, lang.code), inLanguage: lang.code, publisher: ME });
// the page itself: its picture, trail and date, tied to the site
const webPage = (url, name, img, extra = {}) => ({ '@type': 'WebPage', '@id': url + '#page', url, name, inLanguage: getLang(), isPartOf: { '@id': SITE + '/#site' },
  primaryImageOfPage: img && imageLd(img.img, img.alt), dateModified: today, ...extra });
const crumbsLd = list => ({ '@type': 'BreadcrumbList', '@id': SITE + list.at(-1)[1] + '#trail', itemListElement: list.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + url })) });
const crumbsHtml = list => `<nav aria-label="${esc(t('common.you_here'))}"><p>${list.map(([n, u]) => `<a href="${u}">${esc(n)}</a>`).join(' › ')}</p></nav>`;
const linkList = ids => `<ul>${ids.map(k => `<li><a href="${href('explore', k)}">${esc(tr(items[k], 'title'))}</a> · ${esc(sizeOf(items[k]))}</li>`).join('')}</ul>`;
const sizeOf = it => (it.scale_m ? sizeText(it.scale_m) : tr(it, 'size'));
const disclaimer = () => `<p><small>${esc(t('common.learning_only_not_medical_advice'))}</small></p>`;
const pathTo = k => { const out = []; for (let c = items[k]; c; c = items[c.parent]) out.unshift(c.id); return out; };

function itemPage(it, lang) {
  const name = tr(it, 'title'), summary = tr(it, 'summary');
  // section headings use the short name ("Alveoli", not "Alveoli: where gas exchange happens"), so they don't all read alike
  const short = name.split(/\s*(?::\s|：)/)[0].replace(/\s*[(（][^()（）]*[)）]$/, '') || name;
  const trail = [[t('seo.home'), href('home')], ...pathTo(it.id).map(k => [shortTitle(items[k]), href('explore', k)])];
  const facts = trFacts(it);
  const tours = TOURS.filter(T => T.chain.includes(it.id));
  let b = crumbsHtml(trail) + `<h1>${esc(name)}</h1>`
    + `<p>${esc([t(LEVEL_NAME[it.level]), sizeOf(it), / \(([^()]+)\)$/.test(nameWithEnglish(it)) && !/[A-Za-z]/.test(name) ? t('seo.in_english', { name: nameWithEnglish(it).match(/ \(([^()]+)\)$/)[1] }) : ''].filter(Boolean).join(' · '))}</p>`
    + `<p>${esc(summary)}</p>`;
  if (it.steps?.length) b += `<h2>${esc(t('seo.h_how', { name: short }))}</h2><ol>${it.steps.map(([a, c]) => `<li><strong>${esc(tx(a))}.</strong> ${esc(tx(c))}</li>`).join('')}</ol>`;
  if (facts.length) b += `<h2>${esc(t('seo.h_numbers', { name: short }))}</h2><dl>${facts.map(([a, c]) => `<dt>${i18n.numHtml(a, esc)}</dt><dd>${i18n.numHtml(c, esc)}</dd>`).join('')}</dl>`;
  if (it.children?.length) b += `<h2>${esc(t('seo.h_made', { name: short }))}</h2>${linkList(it.children)}`;
  // every page that contains it (iron is in haemoglobin, myoglobin and heme), its own parent first
  const within = [...new Set([it.parent, ...order.filter(k => items[k].children?.includes(it.id))])].filter(k => k && items[k] && k !== it.id);
  if (within.length) b += `<h2>${esc(t('seo.h_where', { name: short }))}</h2>${linkList(within)}`;
  const systems = it.level === 'body' ? anatomy.systems.filter(s => SYSTEM_MODELS[s.id]) : systemsWith(anatomy, it.id);
  if (systems.length) b += `<h2><a href="${href('systems')}">${esc(t('systems.title'))}</a></h2><ul>${systems.map(s => `<li><a href="${href('systems', s.id)}">${esc(tx(s.title))}</a></li>`).join('')}</ul>`;
  if (it.level === 'atom') b += `<p><a href="${href('elements')}">${esc(t('elements.title'))}</a></p>`;
  // others beside it (the same parent, or else the same level), so every page links sideways as well as up and down
  const related = order.filter(k => k !== it.id && !within.includes(k) && !it.children?.includes(k)
    && (it.parent ? items[k].parent === it.parent : items[k].level === it.level)).slice(0, 8);
  if (related.length) b += `<h2>${esc(t('seo.related'))}</h2>${linkList(related)}`;
  if (tours.length) b += `<h2>${esc(t('common.guided_tours'))}</h2><ul>${tours.map(T => `<li><a href="${href('tour', T.id)}">${esc(tx(T.title))}</a>: ${esc(tx(T.blurb))}</li>`).join('')}</ul>`;
  b += disclaimer();
  const title = seoTitle(it);
  const url = SITE + href('explore', it.id), img = image(it.id), alt = [name, sizeOf(it)].filter(Boolean).join(' · ');
  return page({ kind: 'explore', id: it.id, lang, title, description: clip(summary), img, alt, body: b, ld: { '@context': 'https://schema.org', '@graph': [
    site(lang),
    webPage(url, title, { img, alt }, { breadcrumb: { '@id': SITE + trail.at(-1)[1] + '#trail' }, mainEntity: { '@id': url + '#model' } }),
    { '@type': 'LearningResource', '@id': url + '#model', name, description: summary, url, inLanguage: lang.code, image: imageLd(img, alt),
      learningResourceType: t('seo.interactive_3d_model'), educationalLevel: t('seo.secondary_school_university'), isAccessibleForFree: true,
      audience: { '@type': 'EducationalAudience', educationalRole: 'student' }, author: ME,
      about: aboutOf(it), isPartOf: { '@id': SITE + '/#site' }, license: 'https://creativecommons.org/licenses/by/4.0/',
      ...(it.children?.length ? { hasPart: it.children.filter(k => items[k]).map(k => ({ '@type': 'LearningResource', name: tr(items[k], 'title'), url: SITE + href('explore', k) })) } : {}) },
    crumbsLd(trail),
  ] } });
}

function tourPage(T, lang) {
  const name = tx(T.title), blurb = tx(T.blurb);
  const trail = [[t('seo.home'), href('home')], [t('common.guided_tours'), href('tours')], [name, href('tour', T.id)]];
  // a story tour reads as an article: what happens at each stop, in order; other tours list their stops
  const story = T.story || {};
  const b = crumbsHtml(trail) + `<h1>${esc(name)}</h1><p>${esc(blurb)}</p>` + (T.intro ? `<p>${esc(tx(T.intro))}</p>` : '') + `<h2>${esc(t('seo.stops_on_tour'))}</h2><ol>`
    + T.chain.filter(k => items[k]).map((k, i) => story[k]
      ? `<li><h3><a href="${href('explore', k)}">${esc(tr(items[k], 'title'))}</a></h3><p>${esc(tx(story[k]))}</p></li>`
      : `<li><a href="${href('explore', k)}">${esc(tr(items[k], 'title'))}</a> (${esc(sizeOf(items[k]))})${i === 0 ? '' : ': ' + esc(clip(tr(items[k], 'summary'), 200))}</li>`).join('')
    + '</ol>' + disclaimer();
  const description = T.intro ? clip(tx(T.intro), 158) : blurb + ' ' + t('seo.guided_tour_in_n_stops', { n: T.chain.length });
  const url = SITE + href('tour', T.id), img = image(T.chain[1]), title = t('common.name_human_body_explorer', { name }), stops = T.chain.filter(k => items[k]);
  return page({ kind: 'tour', id: T.id, lang, title, description, img, alt: name, body: b,
    ld: { '@context': 'https://schema.org', '@graph': [site(lang), webPage(url, title, { img, alt: name }, { breadcrumb: { '@id': url + '#trail' } }),
      { '@type': 'LearningResource', name, description: blurb, inLanguage: lang.code, url, image: imageLd(img, name), learningResourceType: t('common.guided_tour'),
        isAccessibleForFree: true, author: ME, hasPart: stops.map(k => ({ '@type': 'LearningResource', name: tr(items[k], 'title'), url: SITE + href('explore', k) })) },
      { '@type': 'ItemList', name, numberOfItems: stops.length, itemListOrder: 'https://schema.org/ItemListOrderAscending',
        itemListElement: stops.map((k, i) => ({ '@type': 'ListItem', position: i + 1, name: tr(items[k], 'title'), url: SITE + href('explore', k) })) },
      crumbsLd(trail)] } });
}

function homePage(kind, lang) {
  const intro = t('common.real_scanned_organs_tissues_cells');
  const toursHtml = `<h2>${kind === 'tours' ? esc(t('common.guided_tours')) : `<a href="${href('tours')}">${esc(t('common.guided_tours'))}</a>`}</h2><ul>${TOURS.map(T => `<li><a href="${href('tour', T.id)}">${esc(tx(T.title))}</a>: ${esc(tx(T.blurb))}</li>`).join('')}</ul>`;
  const lib = `<h2>${kind === 'library' ? esc(t('common.library')) : `<a href="${href('library')}">${esc(t('common.library'))}</a>`}</h2>` + Object.entries(LEVEL_NAME).map(([lv, n]) => {
    const ids = order.filter(k => items[k].level === lv);
    return ids.length ? `<h3>${esc(t(n))}</h3>${linkList(ids)}` : '';
  }).join('');
  const h1 = kind === 'tours' ? t('common.guided_tours') : kind === 'library' ? t('common.library') : t('common.zoom_your_whole_body_down');
  const b = `<h1>${esc(h1)}</h1><p>${esc(intro)}</p>` + (kind === 'library' ? lib + toursHtml : toursHtml + lib)
    + `<p><a href="${href('glossary')}">${esc(t('gloss.footer_link'))}</a> · <a href="${href('molecules')}">${esc(t('mols.title'))}</a> · <a href="${href('systems')}">${esc(t('systems.title'))}</a> · <a href="${href('elements')}">${esc(t('elements.title'))}</a> · <a href="${href('lessons')}">${esc(t('lesson.make_title'))}</a> · <a href="${href('offline')}">${esc(t('offline.title'))}</a> · <a href="${href('support')}">${esc(t('support.title'))}</a></p>` + disclaimer();
  const title = kind === 'home' ? t('common.human_body_explorer_whole_body') : t('common.name_human_body_explorer', { name: h1 });
  const description = kind === 'library' ? t('seo.library_description', { n: Object.keys(items).length })
    : kind === 'tours' ? t('seo.tours_description', { n: TOURS.length }) : clip(intro);
  return page({ kind, lang, title, description, body: b, ld: { '@context': 'https://schema.org', '@graph': [site(lang),
    { '@type': ['WebApplication', 'LearningResource'], name: t('common.human_body_explorer'), url: SITE + href('home', null, lang.code), applicationCategory: 'EducationalApplication',
      operatingSystem: 'Any (web browser with WebGL)', inLanguage: lang.code, description: intro, isAccessibleForFree: true, offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
      image: SITE + '/og.jpg', license: 'https://opensource.org/licenses/MIT', codeRepository: 'https://github.com/DharmikJagodana/human-body' }] } });
}

// the glossary: every term and its meaning, each linked to its model, as a set of defined terms
function glossaryPage(lang) {
  const url = SITE + href('glossary', null, lang.code), name = t('gloss.title'), list = glossaryList();
  const trail = [[t('seo.home'), href('home')], [name, href('glossary')]];
  const b = crumbsHtml(trail) + `<h1>${esc(name)}</h1><p>${esc(t('gloss.intro'))}</p><dl>${list.map(g => `<div id="g-${g.id}"><dt><a href="${href('glossary', g.id)}">${esc(g.term)}</a></dt><dd>${esc(g.def)}${
    g.model && items[g.model] ? ` <a href="${href('explore', g.model)}">${esc(t('gloss.see_3d'))}: ${esc(shortTitle(items[g.model]))}</a>` : ''}</dd></div>`).join('')}</dl>` + disclaimer();
  const title = t('common.name_human_body_explorer', { name });
  return page({ kind: 'glossary', lang, title, description: t('seo.glossary_description', { n: list.length }), body: b,
    ld: { '@context': 'https://schema.org', '@graph': [site(lang), webPage(url, title, null, { breadcrumb: { '@id': url + '#trail' } }),
      { '@type': 'DefinedTermSet', '@id': url + '#terms', name, inLanguage: lang.code, url,
        hasDefinedTerm: list.map(g => ({ '@type': 'DefinedTerm', '@id': url + '#g-' + g.id, name: g.term, description: g.def, url: url + '#g-' + g.id, inDefinedTermSet: url + '#terms' })) },
      crumbsLd(trail)] } });
}

// making a lesson (/lessons/), and the page a lesson link opens (/lesson/#code: its content is in the link, so it is
// left out of search results)
function lessonsPage(lang) {
  const url = SITE + href('lessons', null, lang.code), name = t('lesson.make_title');
  const trail = [[t('seo.home'), href('home')], [name, href('lessons')]];
  const b = crumbsHtml(trail) + `<h1>${esc(name)}</h1><p>${esc(t('lesson.make_intro'))}</p><ol>${['lesson.how_1', 'lesson.how_2', 'lesson.how_3'].map(k => `<li>${esc(t(k))}</li>`).join('')}</ol>`
    + `<h2>${esc(t('ready.h'))}</h2><p>${esc(t('ready.intro'))}</p><ul>${READY.map(R => `<li><a href="${href('lessons', R.id)}">${esc(t(R.title))}</a> (${esc(agesText(R))}): ${esc(t(R.intro))}</li>`).join('')}</ul>`
    + `<p><a href="${href('tours')}">${esc(t('common.guided_tours'))}</a> · <a href="${href('library')}">${esc(t('common.library'))}</a></p>` + disclaimer();
  const title = t('common.name_human_body_explorer', { name });
  return page({ kind: 'lessons', lang, title, description: t('seo.lessons_description'), body: b,
    ld: { '@context': 'https://schema.org', '@graph': [site(lang), webPage(url, title, null, { breadcrumb: { '@id': url + '#trail' } }), crumbsLd(trail)] } });
}
// a ready-made lesson: what it covers and each stop with the teacher's note, as a learning resource for its ages
function readyPage(R, lang) {
  const L = readyLesson(R, k => !!items[k]), url = SITE + href('lessons', R.id, lang.code);
  const trail = [[t('seo.home'), href('home')], [t('lesson.make_title'), href('lessons')], [L.t, href('lessons', R.id)]];
  const b = crumbsHtml(trail) + `<h1>${esc(L.t)}</h1><p>${esc(agesText(R))} · ${esc(t('lesson.kicker_n', { n: L.s.length }))}</p><p>${esc(L.n)}</p><p>${esc(t('ready.free_note'))}</p>`
    + `<h2>${esc(t('ready.what_learn'))}</h2><ol>${L.s.map((s, i) => {
      // each model linked once; a stop on a step of it is named by that step
      const name = esc(tr(items[s.i], 'title')), step = +(new URLSearchParams(s.q).get('step') || 0), st = items[s.i].steps?.[step - 1];
      const first = L.s.findIndex(x => x.i === s.i) === i;
      return `<li><h3>${esc(t('lesson.stop_i', { i: i + 1 }))} · ${first ? `<a href="${href('explore', s.i)}">${name}</a>` : name}${st ? ': ' + esc(tx(st[0])) : ''}</h3><p>${esc(s.n)}</p></li>`;
    }).join('')}</ol>`
    + (QUIZ[R.id] ? `<p><a href="${href('quiz', R.id)}">${esc(t('rq.open_page'))}</a></p>` : '')
    + `<h2>${esc(t('ready.more'))}</h2><ul>${READY.filter(x => x !== R).map(x => `<li><a href="${href('lessons', x.id)}">${esc(t(x.title))}</a> (${esc(agesText(x))})</li>`).join('')}</ul>` + disclaimer();
  const title = t('ready.page_title', { name: L.t }), img = image(L.s[0].i);
  return page({ kind: 'lessons', id: R.id, lang, title, description: clip(L.n), img, alt: L.t, body: b,
    ld: { '@context': 'https://schema.org', '@graph': [site(lang), webPage(url, title, { img, alt: L.t }, { breadcrumb: { '@id': url + '#trail' } }),
      { '@type': 'LearningResource', name: L.t, description: L.n, url, inLanguage: lang.code, image: imageLd(img, L.t), learningResourceType: t('lesson.kicker'),
        typicalAgeRange: `${R.ages[0]}-${R.ages[1]}`, isAccessibleForFree: true, author: ME, license: 'https://creativecommons.org/licenses/by/4.0/',
        audience: { '@type': 'EducationalAudience', educationalRole: 'teacher' },
        hasPart: L.s.map(s => ({ '@type': 'LearningResource', name: tr(items[s.i], 'title'), url: SITE + href('explore', s.i) })) },
      crumbsLd(trail)] } });
}
// a ready lesson's questions on their own page: each with its answers, then the key with why (schema.org Quiz)
function quizPageHtml(R, lang) {
  const L = readyLesson(R, k => !!items[k]), qs = QUIZ[R.id], url = SITE + href('quiz', R.id, lang.code);
  const title = t('rq.page_title', { name: L.t }), lead = t('rq.page_lead', { n: qs.length });
  const trail = [[t('seo.home'), href('home')], [t('lesson.make_title'), href('lessons')], [L.t, href('lessons', R.id)], [t('rq.title'), href('quiz', R.id)]];
  // each question with its answers (the right one in bold) and why; the choices are alike on purpose (class "choices")
  const b = crumbsHtml(trail) + `<h1>${esc(title)}</h1><p>${esc(agesText(R))}</p><p>${esc(lead)}</p>`
    + `<ol>${qs.map(([, q, right, ...rest]) => { const why = rest.pop(); return `<li><p>${esc(t(q))}</p><ul class="choices">${[right, ...rest].sort().map(k => `<li>${k === right ? `<strong>${esc(t(k))}</strong>` : esc(t(k))}</li>`).join('')}</ul><p>${esc(t(why))}</p></li>`; }).join('')}</ol>`
    + disclaimer();
  const img = image(L.s[0].i);
  return page({ kind: 'quiz', id: R.id, lang, title, description: clip(t(qs[0][1]) + ' ' + lead), img, alt: L.t, body: b,
    ld: { '@context': 'https://schema.org', '@graph': [site(lang), webPage(url, title, { img, alt: L.t }, { breadcrumb: { '@id': url + '#trail' } }),
      { '@type': 'Quiz', name: title, url, inLanguage: lang.code, educationalLevel: agesText(R), typicalAgeRange: `${R.ages[0]}-${R.ages[1]}`,
        isAccessibleForFree: true, author: ME, license: 'https://creativecommons.org/licenses/by/4.0/', about: { '@type': 'LearningResource', name: L.t, url: SITE + href('lessons', R.id, lang.code) },
        hasPart: qs.map(([, q, right, ...rest]) => ({ '@type': 'Question', eduQuestionType: 'Multiple choice', text: t(q),
          acceptedAnswer: { '@type': 'Answer', text: t(right) }, suggestedAnswer: rest.slice(0, -1).map(k => ({ '@type': 'Answer', text: t(k) })) })) },
      crumbsLd(trail)] } });
}
function lessonPage(lang) {
  const name = t('seo.lesson_title');
  return page({ kind: 'lesson', lang, title: t('common.name_human_body_explorer', { name }), description: t('seo.lessons_description'),
    body: `<h1>${esc(name)}</h1><p><a href="${href('lessons')}">${esc(t('lesson.make_own'))}</a></p>`, ld: { '@context': 'https://schema.org', '@graph': [site(lang)] } })
    .replace('</head>', '<meta name="robots" content="noindex">\n</head>');
}

// the text pages: body systems, molecules, elements, support (src/pages.js, the same text as the app shows)
function textPageHtml(kind, id, lang) {
  const p = textPage(kind, id, { items, anatomy, names });
  const url = SITE + href(kind, id, lang.code);
  return page({ kind, id, lang, title: p.title, description: clip(p.description), body: crumbsHtml(p.trail) + p.html + disclaimer(),
    ld: { '@context': 'https://schema.org', '@graph': [site(lang), webPage(url, p.title, null, { breadcrumb: { '@id': SITE + p.trail.at(-1)[1] + '#trail' },
      ...(kind === 'glossary' ? { mainEntity: { '@type': 'DefinedTerm', name: p.h1, description: p.description, inDefinedTermSet: SITE + href('glossary', null, lang.code) + '#terms' } }
        : kind === 'systems' && id ? { about: { '@type': 'AnatomicalSystem', name: p.h1 } } : kind === 'elements' || (kind === 'molecules' && id) ? { about: { '@type': 'Thing', name: p.h1 } } : {}) }), crumbsLd(p.trail),
      ...(p.faq ? [{ '@type': 'FAQPage', '@id': url + '#faq', url, inLanguage: lang.code, mainEntity: p.faq.map(([q, ans]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: ans } })) }] : [])] } });
}

// ---------- every page in every ready language
const urls = [];   // [kind, id]
urls.push(['home', null], ['tours', null], ['library', null], ['glossary', null], ['lessons', null], ['systems', null], ['molecules', null], ['elements', null], ['support', null], ['offline', null]);
for (const s of anatomy.systems) if (SYSTEM_MODELS[s.id]) urls.push(['systems', s.id]);
for (const k of order) urls.push(['explore', k]);
for (const T of TOURS) urls.push(['tour', T.id]);
for (const R of READY) urls.push(['lessons', R.id]);
for (const R of READY) if (QUIZ[R.id]) urls.push(['quiz', R.id]);
for (const [id] of TERMS) urls.push(['glossary', id]);
for (const m of MOLS) urls.push(['molecules', m.id]);
let n = 0;
for (const lang of LANGS) {
  await useLang(lang.code);
  const pre = lang.code === DEFAULT ? '' : lang.code;
  write(join(pre, ''), homePage('home', lang));
  write(join(pre, 'tours'), homePage('tours', lang));
  write(join(pre, 'library'), homePage('library', lang));
  write(join(pre, 'glossary'), glossaryPage(lang));
  write(join(pre, 'lessons'), lessonsPage(lang));
  write(join(pre, 'lesson'), lessonPage(lang));
  for (const [kind, id] of urls) if (kind === 'systems' || kind === 'molecules' || kind === 'elements' || kind === 'support' || kind === 'offline' || (kind === 'glossary' && id)) write(href(kind, id, lang.code).slice(1), textPageHtml(kind, id, lang));
  for (const R of READY) write(href('lessons', R.id, lang.code).slice(1), readyPage(R, lang));
  for (const R of READY) if (QUIZ[R.id]) write(href('quiz', R.id, lang.code).slice(1), quizPageHtml(R, lang));
  write(join(pre, 'explore'), itemPage(items.body, lang).replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${SITE + href('explore', 'body', lang.code)}">`));
  for (const k of order) write(href('explore', k, lang.code).slice(1), itemPage(items[k], lang));
  for (const T of TOURS) write(href('tour', T.id, lang.code).slice(1), tourPage(T, lang));
  n += urls.length + 1;
}
await useLang(DEFAULT);

// ---------- 404, sitemap, robots, llms
writeFileSync(join(DIST, '404.html'), template.replace('<!--seo-head-->', '<meta name="robots" content="noindex">')
  .replace('<!--seo-body-->', `<h1>${esc(t('seo.page_not_found'))}</h1><p><a href="/">${esc(t('seo.go_start'))}</a> · <a href="/library/">${esc(t('common.library'))}</a></p>`));
// one sitemap per language (each page lists all its languages, so one file for all of them grows with the square of
// the languages and passed the host's 25 MiB file limit), and sitemap.xml as the index of them
for (const L of langs) writeFileSync(join(DIST, `sitemap-${L.code}.xml`), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls.map(([kind, id]) => `<url><loc>${SITE + href(kind, id, L.code)}</loc><lastmod>${today}</lastmod>${kind === 'explore' || kind === 'tour'
  ? `<image:image><image:loc>${(kind === 'explore' ? image(id) : image(TOURS.find(T => T.id === id).chain[1])).url}</image:loc></image:image>` : ''}${langs.length > 1
  ? langs.map(A => `<xhtml:link rel="alternate" hreflang="${A.code}" href="${SITE + href(kind, id, A.code)}"/>`).join('') + `<xhtml:link rel="alternate" hreflang="x-default" href="${SITE + href(kind, id, DEFAULT)}"/>` : ''}</url>`).join('\n')}
</urlset>
`);
writeFileSync(join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${langs.map(L => `<sitemap><loc>${SITE}/sitemap-${L.code}.xml</loc><lastmod>${today}</lastmod></sitemap>`).join('\n')}
</sitemapindex>
`);
writeFileSync(join(DIST, 'robots.txt'), `# Everyone, including AI assistants and answer engines, is welcome to read and cite this site.
User-agent: *
Allow: /

Sitemap: ${SITE}/sitemap.xml
`);
const md = it => `## ${tr(it, 'title')}\n${SITE + href('explore', it.id)}\n\n${[t(LEVEL_NAME[it.level]), sizeOf(it)].filter(Boolean).join(' · ')}\n\n${tr(it, 'summary')}\n`
  + (it.steps?.length ? '\n' + it.steps.map(([a, c], i) => `${i + 1}. ${a}: ${c}`).join('\n') + '\n' : '')
  + (it.facts?.length ? '\n' + trFacts(it).map(([a, c]) => `- ${a}: ${c}`).join('\n') + '\n' : '');
const llmsHead = `# Human body explorer

> An open-source, free 3D explorer of the human body for students, teachers and curious readers. It zooms from the whole body through organs, tissues, cells and molecules down to single atoms, with real scanned anatomy (BodyParts3D), molecules from the Protein Data Bank, animated processes and guided tours. Educational, not medical advice.

Source code (MIT): https://github.com/DharmikJagodana/human-body
`;
writeFileSync(join(DIST, 'llms.txt'), llmsHead + `
## Guided tours
${TOURS.map(T => `- [${T.title}](${SITE + href('tour', T.id)}): ${T.blurb}`).join('\n')}

## Models
${order.map(k => `- [${items[k].title}](${SITE + href('explore', k)}): ${clip(tr(items[k], 'summary'), 140)}`).join('\n')}

## Glossary and reference
- [Glossary](${SITE + href('glossary', null, DEFAULT)}): plain meanings of ${glossaryList().length} body words, each with its own page
- [Ready-made lessons](${SITE + href('lessons', null, DEFAULT)}): ${READY.length} lessons for ages 11–16, each with a printable worksheet
- [Molecules of life](${SITE + href('molecules', null, DEFAULT)}): ${MOLS.length} pages on DNA, RNA, proteins, sugars, fats and vitamins, each with common questions
- [Body systems](${SITE + href('systems', null, DEFAULT)}): what each body system does, with its models
- [What is the human body made of?](${SITE + href('elements', null, DEFAULT)}): the elements of the body, by mass and by number of atoms

## Full text
- [llms-full.txt](${SITE}/llms-full.txt): every model's description, steps and numbers in one file
`);
writeFileSync(join(DIST, 'llms-full.txt'), llmsHead + '\n' + order.map(k => md(items[k])).join('\n'));

await vite.close();
console.log(`prerender: ${n} pages in ${LANGS.map(l => l.code).join(', ')} (indexed: ${langs.map(l => l.code).join(', ')}); sitemap ${urls.length * langs.length} URLs; ${Object.keys(thumbs).length} thumbnails`);
