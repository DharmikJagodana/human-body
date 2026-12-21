// After `vite build`: writes a real HTML page for every address in every language, so search engines, AI
// answer engines, link previews and readers without JavaScript get the text, and the app takes over in the browser.
//   dist/index.html, dist/tours/, dist/library/, dist/explore/<id>/, dist/tour/<id>/   (English)
//   dist/<lang>/…                                                                        (each ready language)
//   dist/sitemap.xml (with hreflang), robots.txt, llms.txt, llms-full.txt, 404.html, thumbs/<id>.jpg
// Text comes from the same places as the app (src/data.js, src/steps.js, src/i18n), through the same t().
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { execSync } from 'node:child_process';
import { createServer } from 'vite';

const ROOT = new URL('..', import.meta.url).pathname;
const DIST = join(ROOT, 'dist');
const SITE = 'https://human-body.dharmikjagodana.com';
const READY = 0.9;   // below this share translated, a language's pages are built (its links work) but kept out of search

// The app's own modules, loaded through Vite so import.meta.glob and friends work; catalogs come from disk.
const vite = await createServer({ root: ROOT, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom', optimizeDeps: { noDiscovery: true, include: [] } });
const realFetch = globalThis.fetch;
globalThis.fetch = async url => {
  const m = String(url).match(/models\/([\w.-]+)$/);
  if (!m) return realFetch(url);
  const f = join(ROOT, 'public/models', m[1]);
  return existsSync(f) ? new Response(readFileSync(f)) : new Response('', { status: 404 });
};
const i18n = await vite.ssrLoadModule('/src/i18n/index.js');
const data = await vite.ssrLoadModule('/src/data.js');
const router = await vite.ssrLoadModule('/src/router.js');
const { t, N_, LANGS, DEFAULT, useLang } = i18n;
const { items, order, thumbs } = await data.loadCatalog();
const { TOURS, tr, trFacts, shortTitle, LEVEL_NAME, sizeText } = data;
const { href } = router;

// What the page may load: its own files, Google Fonts, the Draco decoder (WebAssembly in a blob worker), and
// Cloudflare Web Analytics, which Cloudflare injects into every page.
const CSP = ["default-src 'self'", "script-src 'self' 'wasm-unsafe-eval' https://static.cloudflareinsights.com", "worker-src 'self' blob:", "style-src 'self' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com", "img-src 'self' data: blob:", "connect-src 'self' data: blob: https://cloudflareinsights.com", "object-src 'none'", "base-uri 'self'", "form-action 'self'"].join('; ');
const template = readFileSync(join(DIST, 'index.html'), 'utf8')
  .replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${CSP}">`);
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const clip = (s, n = 158) => (s.length <= n ? s : s.slice(0, s.lastIndexOf(' ', n - 1)) + '…');
const write = (path, html) => { const f = join(DIST, path, path.endsWith('.html') ? '' : 'index.html'); mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, html); };

// ---------- which languages are ready
const keyCount = Number(execSync('node scripts/i18n.mjs --count', { cwd: ROOT }));
const langs = [];
for (const L of LANGS) {
  if (L.code === DEFAULT) { langs.push(L); continue; }
  const f = join(ROOT, 'src/i18n/locales', L.code + '.json');
  const s = JSON.parse(readFileSync(f, 'utf8'));
  const done = Object.values(s).filter(Boolean).length;
  if (keyCount && done / keyCount >= READY) langs.push(L);
  else console.log(`prerender: ${L.code} is ${done}/${keyCount} translated: pages built with noindex, left out of the sitemap until ${READY * 100}%`);
}

// ---------- thumbnails as files (link previews, and lighter than the 750 KB base64 bundle)
mkdirSync(join(DIST, 'thumbs'), { recursive: true });
for (const [id, uri] of Object.entries(thumbs)) {
  const m = uri.match(/^data:image\/(\w+);base64,(.+)$/);
  if (m) writeFileSync(join(DIST, 'thumbs', `${id}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`), Buffer.from(m[2], 'base64'));
}
const image = id => (thumbs[id] ? `${SITE}/thumbs/${id}.jpg` : `${SITE}/og.jpg`);

// ---------- one page
function page({ kind, id = null, title, description, body, ld, img = `${SITE}/og.jpg`, lang }) {
  const url = SITE + href(kind, id, lang.code);
  const alts = langs.map(L => `<link rel="alternate" hreflang="${L.code}" href="${SITE + href(kind, id, L.code)}">`).join('\n')
    + `\n<link rel="alternate" hreflang="x-default" href="${SITE + href(kind, id, DEFAULT)}">`;
  const head = `<link rel="canonical" href="${url}">
${alts}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(t('Human body explorer'))}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${img}">
<meta property="og:locale" content="${lang.code}">
<meta name="twitter:card" content="summary_large_image">${langs.includes(lang) ? '' : '\n<meta name="robots" content="noindex">'}
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>`;
  return template
    .replace(/<html lang="[^"]*">/, `<html lang="${lang.code}" dir="${lang.dir || 'ltr'}">`)
    .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${esc(description)}">`)
    .replace('<!--seo-head-->', head)
    .replace('<!--seo-body-->', body);
}
const site = lang => ({ '@type': 'WebSite', '@id': SITE + '/#site', name: t('Human body explorer'), url: SITE + href('home', null, lang.code), inLanguage: lang.code });
const crumbsLd = list => ({ '@type': 'BreadcrumbList', itemListElement: list.map(([name, url], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE + url })) });
const crumbsHtml = list => `<nav aria-label="${esc(t('You are here'))}"><p>${list.map(([n, u]) => `<a href="${u}">${esc(n)}</a>`).join(' › ')}</p></nav>`;
const linkList = ids => `<ul>${ids.map(k => `<li><a href="${href('explore', k)}">${esc(tr(items[k], 'title'))}</a> · ${esc(sizeOf(items[k]))}</li>`).join('')}</ul>`;
const sizeOf = it => (it.scale_m ? sizeText(it.scale_m) : tr(it, 'size'));
const disclaimer = () => `<p><small>${esc(t('For learning only, not medical advice. Numbers are typical adult values; normal ranges vary with age, sex and laboratory, so don’t use them to interpret your own results. If you have symptoms or questions about your health, see a qualified clinician.'))}</small></p>`;
const pathTo = k => { const out = []; for (let c = items[k]; c; c = items[c.parent]) out.unshift(c.id); return out; };

function itemPage(it, lang) {
  const name = tr(it, 'title'), summary = tr(it, 'summary');
  const trail = [[t('Home'), href('home')], ...pathTo(it.id).map(k => [shortTitle(items[k]), href('explore', k)])];
  const facts = trFacts(it);
  const tours = TOURS.filter(T => T.chain.includes(it.id));
  let b = crumbsHtml(trail) + `<h1>${esc(name)}</h1>`
    + `<p>${esc([t(LEVEL_NAME[it.level]), sizeOf(it)].filter(Boolean).join(' · '))}</p>`
    + `<p>${esc(summary)}</p>`;
  if (it.steps?.length) b += `<h2>${esc(t('How does it work?'))}</h2><ol>${it.steps.map(([a, c]) => `<li><strong>${esc(t(a))}.</strong> ${esc(t(c))}</li>`).join('')}</ol>`;
  if (facts.length) b += `<h2>${esc(t('Key numbers'))}</h2><dl>${facts.map(([a, c]) => `<dt>${esc(a)}</dt><dd>${esc(c)}</dd>`).join('')}</dl>`;
  if (it.children?.length) b += `<h2>${esc(t('What is it made of?'))}</h2>${linkList(it.children)}`;
  if (it.parent && items[it.parent]) b += `<h2>${esc(t('Where is it found?'))}</h2>${linkList([it.parent])}`;
  if (tours.length) b += `<h2>${esc(t('Guided tours'))}</h2><ul>${tours.map(T => `<li><a href="${href('tour', T.id)}">${esc(t(T.title))}</a>: ${esc(t(T.blurb))}</li>`).join('')}</ul>`;
  b += disclaimer();
  const title = t('{name} · Human body explorer', { name });
  return page({ kind: 'explore', id: it.id, lang, title, description: clip(summary), img: image(it.id), body: b, ld: { '@context': 'https://schema.org', '@graph': [
    site(lang),
    { '@type': 'LearningResource', name, description: summary, url: SITE + href('explore', it.id), inLanguage: lang.code, image: image(it.id),
      learningResourceType: t('Interactive 3D model'), educationalLevel: t('Secondary school to university'), isAccessibleForFree: true,
      about: { '@type': 'Thing', name: tr(it, 'title') }, isPartOf: { '@id': SITE + '/#site' }, license: 'https://creativecommons.org/licenses/by/4.0/' },
    crumbsLd(trail),
  ] } });
}

function tourPage(T, lang) {
  const name = t(T.title), blurb = t(T.blurb);
  const trail = [[t('Home'), href('home')], [t('Guided tours'), href('tours')], [name, href('tour', T.id)]];
  const b = crumbsHtml(trail) + `<h1>${esc(name)}</h1><p>${esc(blurb)}</p><h2>${esc(t('The stops on this tour'))}</h2><ol>`
    + T.chain.filter(k => items[k]).map(k => `<li><a href="${href('explore', k)}">${esc(tr(items[k], 'title'))}</a> (${esc(sizeOf(items[k]))}): ${esc(clip(tr(items[k], 'summary'), 200))}</li>`).join('')
    + '</ol>' + disclaimer();
  const description = blurb + ' ' + t('A guided tour in {n} stops, from the whole body down to a single atom.', { n: T.chain.length });
  return page({ kind: 'tour', id: T.id, lang, title: t('{name} · Human body explorer', { name }), description, img: image(T.chain[1]), body: b,
    ld: { '@context': 'https://schema.org', '@graph': [site(lang), { '@type': 'LearningResource', name, description: blurb, inLanguage: lang.code, url: SITE + href('tour', T.id),
      hasPart: T.chain.filter(k => items[k]).map(k => ({ '@type': 'LearningResource', name: tr(items[k], 'title'), url: SITE + href('explore', k) })) }, crumbsLd(trail)] } });
}

function homePage(kind, lang) {
  const intro = t('Real scanned organs, tissues and cells built from measurements, and molecules from their actual atomic coordinates. Every one in 3D, and every one explained step by step.');
  const toursHtml = `<h2>${esc(t('Guided tours'))}</h2><ul>${TOURS.map(T => `<li><a href="${href('tour', T.id)}">${esc(t(T.title))}</a>: ${esc(t(T.blurb))}</li>`).join('')}</ul>`;
  const lib = `<h2>${esc(t('Library'))}</h2>` + Object.entries(LEVEL_NAME).map(([lv, n]) => {
    const ids = order.filter(k => items[k].level === lv);
    return ids.length ? `<h3>${esc(t(n))}</h3>${linkList(ids)}` : '';
  }).join('');
  const h1 = kind === 'tours' ? t('Guided tours') : kind === 'library' ? t('Library') : t('Zoom from your whole body down to a single atom.');
  const b = `<h1>${esc(h1)}</h1><p>${esc(intro)}</p>` + (kind === 'library' ? lib + toursHtml : toursHtml + lib) + disclaimer();
  const title = kind === 'home' ? t('Human body explorer: from the whole body to a single atom') : t('{name} · Human body explorer', { name: h1 });
  return page({ kind, lang, title, description: clip(intro), body: b, ld: { '@context': 'https://schema.org', '@graph': [site(lang),
    { '@type': ['WebApplication', 'LearningResource'], name: t('Human body explorer'), url: SITE + href('home', null, lang.code), applicationCategory: 'EducationalApplication',
      operatingSystem: 'Any (web browser with WebGL)', inLanguage: lang.code, description: intro, isAccessibleForFree: true, offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' },
      image: SITE + '/og.jpg', license: 'https://opensource.org/licenses/MIT', codeRepository: 'https://github.com/DharmikJagodana/human-body' }] } });
}

// ---------- every page in every ready language
const urls = [];   // [kind, id]
urls.push(['home', null], ['tours', null], ['library', null]);
for (const k of order) urls.push(['explore', k]);
for (const T of TOURS) urls.push(['tour', T.id]);
let n = 0;
for (const lang of LANGS) {
  await useLang(lang.code);
  const pre = lang.code === DEFAULT ? '' : lang.code;
  write(join(pre, ''), homePage('home', lang));
  write(join(pre, 'tours'), homePage('tours', lang));
  write(join(pre, 'library'), homePage('library', lang));
  write(join(pre, 'explore'), itemPage(items.body, lang).replace(/<link rel="canonical"[^>]*>/, `<link rel="canonical" href="${SITE + href('explore', 'body', lang.code)}">`));
  for (const k of order) write(href('explore', k, lang.code).slice(1), itemPage(items[k], lang));
  for (const T of TOURS) write(href('tour', T.id, lang.code).slice(1), tourPage(T, lang));
  n += urls.length + 1;
}
await useLang(DEFAULT);

// ---------- 404, sitemap, robots, llms
writeFileSync(join(DIST, '404.html'), template.replace('<!--seo-head-->', '<meta name="robots" content="noindex">')
  .replace('<!--seo-body-->', `<h1>${esc(t('Page not found'))}</h1><p><a href="/">${esc(t('Go to the start'))}</a> · <a href="/library/">${esc(t('Library'))}</a></p>`));
const today = new Date().toISOString().slice(0, 10);
writeFileSync(join(DIST, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${langs.flatMap(L => urls.map(([kind, id]) => `<url><loc>${SITE + href(kind, id, L.code)}</loc><lastmod>${today}</lastmod>${langs.length > 1
  ? langs.map(A => `<xhtml:link rel="alternate" hreflang="${A.code}" href="${SITE + href(kind, id, A.code)}"/>`).join('') + `<xhtml:link rel="alternate" hreflang="x-default" href="${SITE + href(kind, id, DEFAULT)}"/>` : ''}</url>`)).join('\n')}
</urlset>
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

## Full text
- [llms-full.txt](${SITE}/llms-full.txt): every model's description, steps and numbers in one file
`);
writeFileSync(join(DIST, 'llms-full.txt'), llmsHead + '\n' + order.map(k => md(items[k])).join('\n'));

await vite.close();
console.log(`prerender: ${n} pages in ${LANGS.map(l => l.code).join(', ')} (indexed: ${langs.map(l => l.code).join(', ')}); sitemap ${urls.length * langs.length} URLs; ${Object.keys(thumbs).length} thumbnails`);
