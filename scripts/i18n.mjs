// Collects every string a reader can see, from one list of places, and checks each language file against it.
//
//   npm run i18n                      report: strings found, and per language how many are missing or stale
//   npm run i18n -- --sync            add missing keys (empty = not yet translated) and drop stale ones
//   npm run i18n -- --strict          also fail on stale keys (CI)
//   npm run i18n -- --fixture en-xa   CI only: a pseudo language with every string bracketed, to test the site
//   npm run i18n -- --new hi हिन्दी Hindi "Noto Sans Devanagari" [rtl]
//                                     start a language: adds it to src/i18n/languages.json and writes
//                                     src/i18n/locales/hi.json with every key
//
// Where text comes from (keep this list complete; it is the "central place"):
//   - src/**/*.js and scripts/prerender.mjs: string literals inside N_(…) and in the first argument of t(…)
//   - src/steps.js: walkthrough step titles and texts, tour titles and blurbs
//   - public/models/catalog_*.json: item titles, sizes, summaries, facts, labels; body systems
//   - index.html: data-i18n text and data-i18n-attr attributes
// Anatomy part names (≈2,000 BodyParts3D labels) stay in English by design.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const LOCALES = join(ROOT, 'src/i18n/locales');
const REGISTRY = join(ROOT, 'src/i18n/languages.json');
const found = new Map();   // string → first place it was found
const add = (s, where) => { if (typeof s === 'string' && s.trim() && /\p{L}/u.test(s) && !found.has(s)) found.set(s, where); };

// ---------- source code: N_('…') and t('…' | cond ? '…' : '…', …)
function walk(dir) { return readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : p.endsWith('.js') ? [p] : []; }); }
function scanCalls(src, file) {
  const re = /(?<![\w$.])(N_|t)\(/g; let m;
  while ((m = re.exec(src))) {
    let i = re.lastIndex, depth = 1;
    const line = src.slice(0, m.index).split('\n').length;
    while (i < src.length && depth > 0) {
      const c = src[i];
      if (c === "'" || c === '"' || c === '`') {
        let j = i + 1, v = '';
        while (j < src.length && src[j] !== c) { if (src[j] === '\\') { v += JSON.parse('"' + src.slice(j, j + 2).replace(/^\\'/, "'") + '"'); j += 2; } else v += src[j++]; }
        if (depth === 1 && c !== '`') add(v, `${relative(ROOT, file)}:${line}`);
        i = j + 1; continue;
      }
      if (c === '(' || c === '[' || c === '{') depth++;
      else if (c === ')' || c === ']' || c === '}') depth--;
      else if (c === ',' && depth === 1) break;   // only the first argument is text; the rest are values
      i++;
    }
  }
}
for (const f of [...walk(join(ROOT, 'src')), join(ROOT, 'scripts/prerender.mjs')]) scanCalls(readFileSync(f, 'utf8'), f);

// ---------- walkthroughs and tours
const { STEPS, TOURS } = await import(join(ROOT, 'src/steps.js'));
for (const [id, steps] of Object.entries(STEPS)) for (const [title, text] of steps) { add(title, 'steps:' + id); add(text, 'steps:' + id); }
for (const T of TOURS) { add(T.title, 'tour:' + T.id); add(T.blurb, 'tour:' + T.id); }

// ---------- model catalogs
for (const name of ['anatomy', 'cells', 'molecules']) {
  const f = join(ROOT, `public/models/catalog_${name}.json`);
  if (!existsSync(f)) continue;
  const cat = JSON.parse(readFileSync(f, 'utf8'));
  for (const it of [...(cat.items || []), ...(cat.organs || [])]) {
    const w = `catalog_${name}:${it.id}`;
    add(it.title, w); add(it.summary, w);
    if (!(name === 'anatomy' && it.scale_m)) add(it.size, w);
    for (const [a, b] of it.facts || []) { add(a, w); add(b, w); }
    for (const L of it.labels || []) add(L.text, w);
  }
  for (const s of cat.systems || []) { add(s.title, `catalog_${name}:system`); add(s.summary, `catalog_${name}:system`); }
}

// ---------- the static page
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
for (const m of html.matchAll(/<(\w+)([^>]*)>([^<]*)(?=<)/g)) if (/\sdata-i18n(?=[\s=]|$)/.test(m[2])) add(m[3].trim(), 'index.html');
for (const m of html.matchAll(/<\w+([^>]*)\sdata-i18n-attr="([^"]+)"[^>]*>/g)) {
  const tag = m[0];
  for (const a of m[2].split(',')) { const v = tag.match(new RegExp(`\\s${a}="([^"]*)"`)); if (v) add(v[1], 'index.html'); }
}

// ---------- report, sync, new language
const keys = [...found.keys()];
const args = process.argv.slice(2);
if (args[0] === '--count') { console.log(keys.length); process.exit(0); }
const words = keys.reduce((n, s) => n + s.split(/\s+/).length, 0);
console.log(`${keys.length} strings (${words.toLocaleString('en')} words) to translate.`);

if (args[0] === '--fixture') {   // CI only: a test language with every string "translated" to ⟦…⟧, never committed
  const code = args[1] || 'en-xa';
  const reg = JSON.parse(readFileSync(REGISTRY, 'utf8')).filter(l => l.code !== code);
  reg.push({ code, name: 'Pseudo', english: 'Test language (CI fixture)', dir: 'ltr', machine: true });
  writeFileSync(REGISTRY, JSON.stringify(reg, null, 2) + '\n');
  writeFileSync(join(LOCALES, code + '.json'), JSON.stringify(Object.fromEntries(keys.map(k => [k, '⟦' + k + '⟧'])), null, 1) + '\n');
  console.log(`Wrote the fixture language ${code} (${keys.length} strings). Do not commit it.`);
  process.exit(0);
}
if (args[0] === '--new') {
  const [, code, name, english, font, dir] = args;
  if (!code || !name || !english) { console.error('usage: --new <code> <native name> <English name> [font] [rtl]'); process.exit(1); }
  const f = join(LOCALES, code + '.json');
  if (existsSync(f)) { console.error(f + ' already exists'); process.exit(1); }
  const reg = JSON.parse(readFileSync(REGISTRY, 'utf8')).filter(l => l.code !== code);
  reg.push({ code, name, english, dir: dir === 'rtl' ? 'rtl' : 'ltr', machine: true, ...(font ? { font } : {}) });
  writeFileSync(REGISTRY, JSON.stringify(reg, null, 2) + '\n');
  writeFileSync(f, JSON.stringify(Object.fromEntries(keys.map(k => [k, ''])), null, 1) + '\n');
  console.log(`Added ${code} to ${relative(ROOT, REGISTRY)} and wrote ${relative(ROOT, f)}: fill in each "" value, keeping {placeholders} as they are.`);
  process.exit(0);
}

let bad = false;
if (args.includes('--strict') && JSON.parse(readFileSync(REGISTRY, 'utf8')).some(l => /CI fixture/.test(l.english))) {
  console.log('languages.json still lists the CI test language: run git checkout src/i18n/languages.json'); bad = true;
}
for (const file of existsSync(LOCALES) ? readdirSync(LOCALES).filter(f => f.endsWith('.json')) : []) {
  const p = join(LOCALES, file), str = JSON.parse(readFileSync(p, 'utf8'));
  const missing = keys.filter(k => !str[k]), stale = Object.keys(str).filter(k => !found.has(k));
  const brokenVars = keys.filter(k => str[k] && [...k.matchAll(/\{(\w+)\}/g)].some(([v]) => !str[k].includes(v)));
  console.log(`${file}: ${keys.length - missing.length}/${keys.length} translated, ${missing.length} missing, ${stale.length} stale${brokenVars.length ? `, ${brokenVars.length} with a missing {placeholder}` : ''}`);
  for (const k of brokenVars.slice(0, 5)) console.log('  placeholder:', JSON.stringify(k).slice(0, 100));
  if (brokenVars.length) bad = true;
  if (stale.length && args.includes('--strict')) { bad = true; for (const k of stale.slice(0, 5)) console.log('  stale:', JSON.stringify(k).slice(0, 100)); }
  if (args.includes('--sync')) {
    writeFileSync(p, JSON.stringify(Object.fromEntries(keys.map(k => [k, str[k] || ''])), null, 1) + '\n');
    console.log(`  synced ${file}`);
  }
}
if (args.includes('--list')) for (const [k, w] of found) console.log(w.padEnd(34), k.slice(0, 110));
process.exit(bad ? 1 : 0);
