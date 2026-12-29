// Checks the built site in dist/ the way a search engine would, and fails the build on any broken rule:
//   - every page: <html lang> matches its URL's language; one <title>, a description, a canonical that is the
//     page's own absolute URL (or an alias's target); og:url = canonical; valid JSON-LD; a CSP; one <h1>
//   - every language has every page; hreflang lists every indexed language + x-default, each pointing at a real
//     page that lists the same set back (reciprocal), with x-default = the English page
//   - links inside a page lead to pages that exist, and stay in the page's own language
//   - the sitemaps (sitemap.xml, an index of sitemap-<lang>.xml) list exactly the indexable pages, with the same alternates; robots.txt points at it
//   - titles and descriptions are unique within a language; no heading, sentence or link is repeated on a page; pages of languages below the ready mark are noindex and not in the sitemap
//   - with --fixture <code>: every text node of that language's pages is translated (no English slipped through)
//
//   npm run verify          (runs after every build, so Cloudflare will not deploy a site that fails)
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const DIST = process.env.HB_DIST || join(ROOT, 'dist');
const SITE = 'https://human-body.dharmikjagodana.com';
const args = process.argv.slice(2);
const fixture = args.includes('--fixture') ? args[args.indexOf('--fixture') + 1] : null;

const errors = [], warnings = [];
const err = (page, msg) => errors.push(`${page}: ${msg}`);
const warn = (page, msg) => warnings.push(`${page}: ${msg}`);

// ---------- languages
const registry = JSON.parse(readFileSync(join(ROOT, 'src/i18n/languages.json'), 'utf8'));
const codes = ['en', ...registry.map(l => l.code)];
const BCP47 = /^[a-z]{2,3}(-[a-z]{4})?(-([a-z]{2}|\d{3}))?$/i;
for (const c of codes) if (!BCP47.test(c)) err('languages.json', `"${c}" is not a valid language code (BCP 47)`);

// ---------- read every page
const walk = dir => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? (f === 'assets' || f === 'models' || f === 'draco' || f === 'thumbs' ? [] : walk(p)) : f === 'index.html' ? [p] : []; });
const files = walk(DIST);
const urlOf = f => '/' + relative(DIST, f).replace(/index\.html$/, '');
const langOfUrl = u => { const seg = u.split('/')[1]; return codes.includes(seg) && seg !== 'en' ? seg : 'en'; };
const stripLang = u => { const l = langOfUrl(u); return l === 'en' ? u : u.slice(l.length + 1); };
const exists = u => { const p = u.split(/[?#]/)[0]; return existsSync(join(DIST, p, p.endsWith('/') ? 'index.html' : '')) && (p.endsWith('/') || /\.\w+$/.test(p)); };

const attr = (tag, a) => (tag.match(new RegExp(`\\s${a}="([^"]*)"`)) || [])[1];
const all = (html, re) => [...html.matchAll(re)];
const jpegSize = buf => { if (buf[0] !== 0xff || buf[1] !== 0xd8) return null; for (let i = 2; i < buf.length;) { const m = buf[i + 1], len = buf.readUInt16BE(i + 2);
  if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { w: buf.readUInt16BE(i + 7), h: buf.readUInt16BE(i + 5) }; i += 2 + len; } return null; };
// each language's interface strings, for the check that the built pages carry them (not English)
const LOC = join(ROOT, 'src/i18n/locales');
const EN = JSON.parse(readFileSync(join(LOC, 'en.json'), 'utf8'));
const DICTS = Object.fromEntries(readdirSync(LOC).filter(f => f.endsWith('.json') && f !== 'en.json').map(f => [f.slice(0, -5), JSON.parse(readFileSync(join(LOC, f), 'utf8'))]));
const unesc = s => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const pages = new Map();
for (const f of files) {
  const url = urlOf(f), html = readFileSync(f, 'utf8');
  const head = html.slice(0, html.indexOf('</head>'));
  const p = {
    url, html, lang: langOfUrl(url),
    htmlLang: (html.match(/<html[^>]*\slang="([^"]+)"/) || [])[1],
    titles: all(head, /<title>([^<]*)<\/title>/g).map(m => m[1]),
    description: (head.match(/<meta name="description" content="([^"]*)"/) || [])[1],
    canonicals: all(head, /<link rel="canonical" href="([^"]*)">/g).map(m => m[1]),
    alternates: Object.fromEntries(all(head, /<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g).map(m => [m[1], m[2]])),
    og: Object.fromEntries(all(head, /<meta property="og:([\w:]+)" content="([^"]*)">/g).map(m => [m[1], m[2]])),
    twitter: Object.fromEntries(all(head, /<meta name="twitter:([\w:]+)" content="([^"]*)">/g).map(m => [m[1], m[2]])),
    noindex: /<meta name="robots" content="[^"]*noindex/.test(head),
    ld: all(head, /<script type="application\/ld\+json">([\s\S]*?)<\/script>/g).map(m => m[1]),
    csp: /http-equiv="Content-Security-Policy"/.test(head),
    article: (html.match(/<article class="seo" id="seo">([\s\S]*?)<\/article>/) || [])[1] || '',
  };
  pages.set(url, p);
}
const indexable = [...pages.values()].filter(p => !p.noindex);
const indexedLangs = [...new Set(indexable.map(p => p.lang))];
if (!pages.has('/')) err('/', 'the home page is missing');

// ---------- per page
const titleSeen = new Map(), descSeen = new Map();
for (const p of pages.values()) {
  const u = p.url;
  if (p.htmlLang !== p.lang) err(u, `<html lang="${p.htmlLang}"> but the URL is in "${p.lang}"`);
  if (p.titles.length !== 1 || !p.titles[0].trim()) err(u, `needs exactly one non-empty <title> (found ${p.titles.length})`);
  if (!p.description) err(u, 'no meta description');
  else {   // measured as search results show it: a Chinese or Japanese character is about twice as wide
    const w = [...p.description].reduce((n, c) => n + (/[\u1100-\u115F\u2E80-\uA4CF\uAC00-\uD7A3\uF900-\uFAFF\uFE30-\uFE4F\uFF00-\uFF60\uFFE0-\uFFE6]/.test(c) ? 2 : 1), 0);
    if (w < 50 || w > 170) warn(u, `meta description is ${w} characters wide (aim for 50–160)`);
  }
  if (!p.csp) err(u, 'no Content-Security-Policy');
  if (p.canonicals.length !== 1) { err(u, `needs exactly one canonical (found ${p.canonicals.length})`); continue; }
  const can = p.canonicals[0];
  if (!can.startsWith(SITE + '/')) { err(u, `canonical ${can} is not an absolute ${SITE} URL`); continue; }
  const canPath = can.slice(SITE.length);
  if (canPath !== u) {   // an alias (/explore/ shows the body): its target must exist, be self-canonical and in the same language
    const t = pages.get(canPath);
    if (!t) err(u, `canonical points to ${canPath}, which does not exist`);
    else if (t.canonicals[0] !== can) err(u, `canonical points to ${canPath}, which is itself canonicalised elsewhere`);
    if (langOfUrl(canPath) !== p.lang) err(u, `canonical ${canPath} is in another language`);
  }
  if (p.og.url !== can) err(u, `og:url (${p.og.url}) differs from the canonical`);
  for (const k of ['title', 'description', 'image', 'locale']) if (!p.og[k]) err(u, `no og:${k}`);
  // og:locale is language_TERRITORY (en_US, hi_IN) for the page's language
  if (p.og.locale && !(/^[a-z]{2,3}_[A-Z]{2}$/.test(p.og.locale) && p.og.locale.replace('_', '-').toLowerCase().startsWith(p.lang.toLowerCase())))
    err(u, `og:locale "${p.og.locale}" is not a language_TERRITORY locale for "${p.lang}"`);
  // the link-preview picture: it exists, its stated size is its real size, it is big enough for the large card, it has alt text
  for (const k of ['image:width', 'image:height', 'image:alt']) if (!p.og[k]) err(u, `no og:${k}`);
  if (p.og.image?.startsWith(SITE)) {
    const f = join(DIST, p.og.image.slice(SITE.length));
    if (!existsSync(f)) err(u, `og:image ${p.og.image} does not exist`);
    else {
      const d = jpegSize(readFileSync(f));
      if (d && (String(d.w) !== p.og['image:width'] || String(d.h) !== p.og['image:height'])) err(u, `og:image is ${d.w}×${d.h} but the page says ${p.og['image:width']}×${p.og['image:height']}`);
      else if (d && (d.w < 600 || d.h < 314)) warn(u, `og:image is only ${d.w}×${d.h}: large link previews want 1200×630 (npm run og-cards)`);
    }
  }
  // Twitter/X large card, with the same picture and words
  if (p.twitter.card !== 'summary_large_image') err(u, 'twitter:card is not summary_large_image');
  for (const k of ['title', 'description', 'image', 'image:alt']) if (!p.twitter[k]) err(u, `no twitter:${k}`);
  if (p.twitter.image && p.twitter.image !== p.og.image) err(u, 'twitter:image differs from og:image');
  if (!p.ld.length) err(u, 'no JSON-LD');
  for (const j of p.ld) {
    try {
      const d = JSON.parse(j);
      if (d['@context'] !== 'https://schema.org') err(u, 'JSON-LD without @context https://schema.org');
      const langs = JSON.stringify(d).match(/"inLanguage":"([^"]+)"/g) || [];
      for (const m of langs) if (m !== `"inLanguage":"${p.lang}"`) err(u, `JSON-LD ${m} but the page is "${p.lang}"`);
      // rich results: breadcrumb trails and list items lead to real pages in the same language
      for (const node of d['@graph'] || [d]) for (const li of node['@type'] === 'BreadcrumbList' || node['@type'] === 'ItemList' ? node.itemListElement || [] : []) {
        const target = (li.item || li.url || '').replace(SITE, '');
        if (!pages.has(target)) err(u, `JSON-LD ${node['@type']} links to ${target}, which does not exist`);
        else if (langOfUrl(target) !== p.lang) err(u, `JSON-LD ${node['@type']} links to ${target}, in another language`);
      }
    } catch (e) { err(u, 'JSON-LD does not parse: ' + e.message); }
  }
  const h1 = (p.article.match(/<h1[\s>]/g) || []).length;
  if (h1 !== 1) err(u, `the page text needs exactly one <h1> (found ${h1})`);

  // hreflang: every indexed language + x-default, all real pages, the page's own = its canonical
  if (!p.noindex && canPath === u) {
    const want = [...indexedLangs, ...(indexedLangs.length > 1 || p.alternates['x-default'] ? ['x-default'] : [])];
    for (const l of want) if (!p.alternates[l]) err(u, `no hreflang="${l}"`);
    for (const [l, href] of Object.entries(p.alternates)) {
      if (l !== 'x-default' && !indexedLangs.includes(l)) err(u, `hreflang="${l}" for a language that is not indexed`);
      if (!href.startsWith(SITE + '/')) { err(u, `hreflang="${l}" href ${href} is not absolute`); continue; }
      const path = href.slice(SITE.length), target = pages.get(path);
      if (!target) { err(u, `hreflang="${l}" → ${path} does not exist`); continue; }
      if (l !== 'x-default' && target.lang !== l) err(u, `hreflang="${l}" → ${path}, which is in "${target.lang}"`);
      if (l === 'x-default' && target.lang !== 'en') err(u, `x-default → ${path} should be the English page`);
      if (l === p.lang && href !== can) err(u, `its own hreflang="${l}" (${href}) differs from its canonical`);
      // reciprocal: the other page must link back with the same set
      if (target !== p && JSON.stringify(target.alternates) !== JSON.stringify(p.alternates)) err(u, `hreflang set differs on ${path} (not reciprocal)`);
    }
    const t = `${p.lang}|${p.titles[0]}`;
    if (titleSeen.has(t)) err(u, `same <title> as ${titleSeen.get(t)}: "${p.titles[0]}"`); else titleSeen.set(t, u);
    const d = `${p.lang}|${p.description}`;
    if (descSeen.has(d)) err(u, `same meta description as ${descSeen.get(d)}`); else descSeen.set(d, u);
  }
  // duplication inside the page: a heading, a sentence or a link list said twice
  const text = p.article.replace(/<nav[\s\S]*?<\/nav>/g, '');
  const dup = list => [...new Set(list.filter((x, i) => list.indexOf(x) !== i))];
  for (const h of dup([...text.matchAll(/<h[23]>([\s\S]*?)<\/h[23]>/g)].map(m => m[1]))) err(u, `heading "${h}" appears twice`);
  // sentences end at . ! ? and the Hindi, Urdu and Arabic stops; Chinese and Japanese stops have no space after them
  const sentences = text.replace(/<ul class="choices">[\s\S]*?<\/ul>/g, ' ')   // a question's answers are alike on purpose
    .replace(/<dd\b[\s\S]*?<\/dd>/g, m => m.replace(/<a\b[^>]*>[\s\S]*?<\/a>/g, ' '))   // a definition's "See it in 3D: Lungs" link may repeat
    .replace(/<\/?(p|li|h\d|dt|dd|ol|ul|dl|small|strong)\b[^>]*>/g, '\n').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/g, ' ').split(/(?<=[.!?।۔؟])\s+|(?<=[。！？])|\n+/).map(x => x.trim()).filter(x => x.length > 40);
  for (const x of dup(sentences)) err(u, `sentence repeated on the page: "${x.slice(0, 80)}…"`);
  const words = x => new Set(x.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu));   // \p{M}: vowel signs, so Indic and Thai words stay whole
  for (let i = 0; i < sentences.length; i++) for (let j = i + 1; j < sentences.length; j++) {
    const a = words(sentences[i]), b = words(sentences[j]);
    if (a.size < 6 || b.size < 6 || sentences[i] === sentences[j]) continue;
    const bare = x => x.replace(/[⟦⟧]/g, '');   // the test language's brackets
    if (bare(sentences[i]).startsWith(bare(sentences[j])) || bare(sentences[j]).startsWith(bare(sentences[i]))) continue;   // a heading built from the page's name: "Blood: key numbers"
    const same = [...a].filter(w => b.has(w)).length / new Set([...a, ...b]).size;
    if (same >= 0.7) err(u, `two sentences say nearly the same thing (${Math.round(same * 100)}% the same words): "${sentences[i].slice(0, 60)}…"`);
  }
  for (const sec of text.split('<h2>').slice(1)) {
    for (const l of dup([...sec.matchAll(/href="([^"]+)"/g)].map(m => m[1]))) err(u, `${l} is linked twice in the same section`);
  }
  // a lesson link's page holds its lesson in the #code only: it stays out of search results in every language
  if (p.noindex && indexedLangs.includes(p.lang) && u !== '/404/' && !/^(\/[a-z]{2,3}(-[a-z]+)?)?\/lesson\/$/.test(u)) err(u, `noindex, but "${p.lang}" is an indexed language`);

  // links in the page text
  for (const [tag, href] of all(p.article, /<a [^>]*href="([^"]+)"[^>]*>/g)) {
    if (/^https?:/.test(href)) continue;
    if (!href.startsWith('/')) { err(u, `relative link ${href}`); continue; }
    if (!exists(href)) err(u, `link to ${href}, which does not exist`);
    // a link to another language says so (hreflang), as the word pages' table of the word in every language does
    else if (langOfUrl(href) !== p.lang && !/\.\w+$/.test(href) && !tag.includes(` hreflang="${langOfUrl(href)}"`)) err(u, `link to ${href} leaves the page's language (${p.lang})`);
  }

  // the page's fixed interface (header, skip link, button labels, the no-JavaScript line) is in the page's language
  // wherever that language's translation differs from the English (scripts/prerender.mjs staticText)
  if (p.lang !== 'en') {
    const dict = DICTS[p.lang] || {}, shown = [];
    for (const [, key, text] of p.html.matchAll(/data-i18n="([\w.]+)"[^>]*>([^<]*)/g)) shown.push([key, text]);
    for (const [tag, pairs] of p.html.matchAll(/<[^>]*\sdata-i18n-attr="([^"]+)"[^>]*>/g))
      for (const [attr, key] of pairs.split(',').map(x => x.split(':'))) shown.push([key, (tag.match(new RegExp(`\\s${attr}="([^"]*)"`)) || [])[1]]);
    const left = shown.filter(([key, text]) => text != null && dict[key] && dict[key] !== EN[key] && unesc(text) === EN[key]);
    if (left.length) err(u, `${left.length} interface text(s) still in English, e.g. "${EN[left[0][0]]}" (${left[0][0]})`);
  }

  // fixture language: nothing left in English
  if (fixture && p.lang === fixture) {
    // text marked as another language (a word page's table of the word in every language) is meant to stay as it is
    const text = p.article.replace(new RegExp(`<(a|span|td)\\b[^>]*\\slang="(?!${fixture}")[\\w-]+"[^>]*>[^<]*</\\1>`, 'g'), '').replace(/<[^>]+>/g, '\n').split('\n').map(s => s.trim()).filter(Boolean);
    const english = text.filter(s => /[A-Za-z]{3}/.test(s) && !s.includes('⟦') && !/^[~≈]?[\d.,]+\s?(pm|nm|µm|mm|cm|m)$/.test(s));
    if (english.length) err(u, `${english.length} untranslated text(s), e.g. "${english[0].slice(0, 60)}"`);
    for (const s of [p.titles[0], p.description]) if (s && !s.includes('⟦')) err(u, `untranslated title or description: "${s.slice(0, 60)}"`);
  }
}

// ---------- every language has every page
const routes = l => new Set([...pages.values()].filter(p => p.lang === l).map(p => stripLang(p.url)));
const enRoutes = routes('en');
for (const l of codes.filter(c => c !== 'en')) {
  const r = routes(l);
  for (const x of enRoutes) if (!r.has(x)) err(`/${l}${x}`, 'missing: every language must have every page');
  for (const x of r) if (!enRoutes.has(x)) err(`/${l}${x}`, 'has no English counterpart');
}

// ---------- sitemap and robots
// sitemap.xml is the index of one sitemap per indexed language
const read = f => (existsSync(join(DIST, f)) ? readFileSync(join(DIST, f), 'utf8') : '');
const smIndex = read('sitemap.xml');
if (!smIndex.includes('<sitemapindex')) err('sitemap.xml', 'missing, or not a sitemap index');
const smFiles = all(smIndex, /<loc>([^<]+)<\/loc>/g).map(m => m[1].slice(SITE.length + 1));
const wantFiles = indexedLangs.map(c => `sitemap-${c}.xml`);
if (JSON.stringify([...smFiles].sort()) !== JSON.stringify([...wantFiles].sort())) err('sitemap.xml', `lists ${smFiles.join(', ')}; expected ${wantFiles.join(', ')}`);
for (const f of smFiles) if (!read(f)) err(f, 'listed in sitemap.xml but missing');
const sm = smFiles.map(read).join('\n');
const smUrls = all(sm, /<url><loc>([^<]+)<\/loc>([\s\S]*?)<\/url>/g);
const smSet = new Set(smUrls.map(m => m[1]));
const selfCanonical = indexable.filter(p => p.canonicals[0] === SITE + p.url);
for (const p of selfCanonical) if (!smSet.has(SITE + p.url)) err('sitemap.xml', `missing ${p.url}`);
for (const [, loc, rest] of smUrls) {
  const p = pages.get(loc.slice(SITE.length));
  if (!p) { err('sitemap.xml', `${loc} does not exist`); continue; }
  if (p.noindex) err('sitemap.xml', `${loc} is noindex`);
  if (p.canonicals[0] !== loc) err('sitemap.xml', `${loc} is not its own canonical`);
  const alts = Object.fromEntries(all(rest, /hreflang="([^"]+)" href="([^"]+)"/g).map(m => [m[1], m[2]]));
  if (indexedLangs.length > 1 && JSON.stringify(alts) !== JSON.stringify(p.alternates)) err('sitemap.xml', `alternates for ${loc} differ from the page's hreflang`);
}
const robots = existsSync(join(DIST, 'robots.txt')) ? readFileSync(join(DIST, 'robots.txt'), 'utf8') : '';
if (!robots.includes(`Sitemap: ${SITE}/sitemap.xml`)) err('robots.txt', 'missing or has no Sitemap line');
if (/Disallow:\s*\/\s*$/m.test(robots)) err('robots.txt', 'blocks the whole site');
// the host refuses a deploy with any file over 25 MiB (Cloudflare Pages); a sitemap may be at most 50 MB / 50,000 URLs
const walkFiles = d => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walkFiles(p) : [p]; });
for (const f of walkFiles(DIST)) {
  const size = statSync(f).size;
  if (size > 25 * 1024 * 1024) err(relative(DIST, f), `${(size / 1048576).toFixed(1)} MiB: over the host's 25 MiB limit for one file`);
}
for (const f of smFiles) { const n = (read(f).match(/<url>/g) || []).length; if (n > 50000) err(f, `${n} URLs: over the 50,000 a sitemap may hold`); }
for (const f of ['llms.txt', 'llms-full.txt', '404.html', 'favicon.svg', 'site.webmanifest', 'og.jpg', '_headers']) if (!existsSync(join(DIST, f))) err(f, 'missing');
if (existsSync(join(DIST, '404.html')) && !/noindex/.test(readFileSync(join(DIST, '404.html'), 'utf8'))) err('404.html', 'should be noindex');

// ---------- report
// ALL_WARNINGS=1 lists them all
for (const w of warnings.slice(0, process.env.ALL_WARNINGS ? Infinity : 15)) console.log('warn  ' + w);
if (warnings.length > 15 && !process.env.ALL_WARNINGS) console.log(`warn  … and ${warnings.length - 15} more`);
if (errors.length) {
  for (const e of errors.slice(0, 60)) console.log('FAIL  ' + e);
  if (errors.length > 60) console.log(`FAIL  … and ${errors.length - 60} more`);
  console.log(`\nverify: ${errors.length} problem(s) in the built site`);
  process.exit(1);
}
console.log(`verify: ${pages.size} pages in ${codes.join(', ')} (indexed: ${indexedLangs.join(', ')}), ${smSet.size} sitemap URLs: URLs, canonicals, hreflang, sitemap and links all correct${fixture ? `; "${fixture}" fully translated` : ''}`);
