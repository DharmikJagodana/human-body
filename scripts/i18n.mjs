// The translation keys, from one list of places, and each language file checked against them.
//
//   npm run i18n                      report: keys, and per language how many are missing, stale or changed
//   npm run i18n -- --sync            after text changes: add new keys (empty = to translate), drop old ones,
//                                     empty the translations whose English changed, and update src/i18n/source.json
//   npm run i18n -- --strict          fail on anything out of step (CI)
//   npm run i18n -- --list            every key with its English
//   npm run i18n -- --fixture en-xa   CI only: a pseudo language with every string bracketed, to test the site
//   npm run i18n -- --new hi हिन्दी Hindi "Noto Sans Devanagari" [rtl]
//                                     start a language: adds it to src/i18n/languages.json and writes
//                                     src/i18n/locales/hi.json with every key
//
// Where the keys come from (this is the "central place"):
//   - interface text: src/i18n/locales/en.json, { "explore.play_steps": "Play the {n} steps", … }. Code uses the
//     key (t('explore.play_steps'), N_('…') in tables, data-i18n="…" in index.html); every key used must be there
//     and every key there must be used.
//   - content: catalog items, body systems, walkthrough steps and tours, keyed by where they come from
//     (item.heart.summary, step.heart.2.text: src/i18n/datakeys.js); their English stays in the catalogs.
// src/i18n/source.json records the English each key had when the translations were last synced, so a translation
// whose English has changed since is found and redone instead of going quietly out of date.
// Anatomy part names (≈2,000 BodyParts3D labels) stay in English by design.
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import * as acorn from 'acorn';
import * as walk from 'acorn-walk';
import { contentKeys } from '../src/i18n/datakeys.js';

const ROOT = new URL('..', import.meta.url).pathname;
const LOCALES = join(ROOT, 'src/i18n/locales');
const REGISTRY = join(ROOT, 'src/i18n/languages.json');
const SOURCE = join(ROOT, 'src/i18n/source.json');
const EN = JSON.parse(readFileSync(join(LOCALES, 'en.json'), 'utf8'));
export const KEY = /^[a-z][a-z0-9_]*(\.[a-z0-9_-]+)+$/;
const args = process.argv.slice(2);
let bad = false;
const fail = msg => { console.log(msg); bad = true; };

// ---------- keys used in code and in index.html
const used = new Map();   // key → first place
function walkDir(d) { return readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walkDir(p) : p.endsWith('.js') ? [p] : []; }); }
const lits = n => (n.type === 'Literal' && typeof n.value === 'string' ? [n] : n.type === 'ConditionalExpression' ? [...lits(n.consequent), ...lits(n.alternate)]
  : n.type === 'LogicalExpression' ? [...lits(n.left), ...lits(n.right)] : []);
for (const f of [...walkDir(join(ROOT, 'src')), join(ROOT, 'scripts/prerender.mjs')]) {
  const src = readFileSync(f, 'utf8');
  walk.simple(acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true }), { CallExpression(n) {
    if (n.callee.type !== 'Identifier' || !['t', 'N_'].includes(n.callee.name) || !n.arguments[0]) return;
    for (const L of lits(n.arguments[0])) if (L.value && !used.has(L.value)) used.set(L.value, `${relative(ROOT, f)}:${L.loc.start.line}`);
  } });
}
const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
for (const m of html.matchAll(/data-i18n="([^"]+)"/g)) used.set(m[1], 'index.html');
for (const m of html.matchAll(/data-i18n-attr="([^"]+)"/g)) for (const pair of m[1].split(',')) used.set(pair.split(':')[1], 'index.html');

// ---------- content
const { STEPS, TOURS } = await import(join(ROOT, 'src/steps.js'));
const catalogs = ['anatomy', 'cells', 'molecules'].map(name => {
  const f = join(ROOT, `public/models/catalog_${name}.json`);
  return { name, cat: existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null };
});
const content = contentKeys({ catalogs, steps: STEPS, tours: TOURS });

// every key and its English
const english = new Map([...Object.entries(EN), ...content]);
const keys = [...english.keys()];
if (args[0] === '--count') { console.log(keys.length); process.exit(0); }
const words = [...english.values()].reduce((n, s) => n + s.split(/\s+/).length, 0);
console.log(`${keys.length} keys (${Object.keys(EN).length} interface, ${content.length} content; ${words.toLocaleString('en')} words).`);

// the interface keys: well formed, all defined, all used
for (const [k, where] of used) {
  if (!KEY.test(k)) fail(`  ${where}: "${k.slice(0, 60)}" is not a key (keys look like explore.play_steps)`);
  else if (!(k in EN)) fail(`  ${where}: key ${k} is not in src/i18n/locales/en.json`);
}
const unused = Object.keys(EN).filter(k => !used.has(k));
if (unused.length) { console.log(`en.json: ${unused.length} key(s) no code uses`); for (const k of unused.slice(0, 10)) console.log('  unused:', k); if (args.includes('--strict')) bad = true; }

if (args[0] === '--fixture') {   // CI only: a test language with every string "translated" to ⟦…⟧, never committed
  const code = args[1] || 'en-xa';
  const reg = JSON.parse(readFileSync(REGISTRY, 'utf8')).filter(l => l.code !== code);
  reg.push({ code, name: 'Pseudo', english: 'Test language (CI fixture)', dir: 'ltr', machine: true });
  writeFileSync(REGISTRY, JSON.stringify(reg, null, 2) + '\n');
  writeFileSync(join(LOCALES, code + '.json'), JSON.stringify(Object.fromEntries(keys.map(k => [k, '⟦' + english.get(k) + '⟧'])), null, 1) + '\n');
  console.log(`Wrote the fixture language ${code} (${keys.length} keys). Do not commit it.`);
  process.exit(0);
}
if (args[0] === '--new') {
  const [, code, name, englishName, font, dir] = args;
  if (!code || !name || !englishName) { console.error('usage: --new <code> <native name> <English name> [font] [rtl]'); process.exit(1); }
  const f = join(LOCALES, code + '.json');
  if (existsSync(f)) { console.error(f + ' already exists'); process.exit(1); }
  const reg = JSON.parse(readFileSync(REGISTRY, 'utf8')).filter(l => l.code !== code);
  reg.push({ code, name, english: englishName, dir: dir === 'rtl' ? 'rtl' : 'ltr', machine: true, ...(font ? { font } : {}) });
  writeFileSync(REGISTRY, JSON.stringify(reg, null, 2) + '\n');
  writeFileSync(f, JSON.stringify(Object.fromEntries(keys.map(k => [k, ''])), null, 1) + '\n');
  console.log(`Added ${code} to ${relative(ROOT, REGISTRY)} and wrote ${relative(ROOT, f)}: fill in each "" value, keeping {placeholders} as they are.`);
  process.exit(0);
}

// ---------- each language against the keys
if (JSON.parse(readFileSync(REGISTRY, 'utf8')).some(l => /CI fixture/.test(l.english)) && args.includes('--strict'))
  fail('languages.json still lists the CI test language: run git checkout src/i18n/languages.json');
const source = existsSync(SOURCE) ? JSON.parse(readFileSync(SOURCE, 'utf8')) : {};
const changed = keys.filter(k => k in source && source[k] !== english.get(k));
if (changed.length) {
  console.log(`${changed.length} key(s) whose English changed since the translations were synced${args.includes('--sync') ? ': their translations are emptied, to be redone' : ' (npm run i18n -- --sync)'}`);
  for (const k of changed.slice(0, 5)) console.log('  changed:', k);
  if (args.includes('--strict')) bad = true;
}
for (const file of readdirSync(LOCALES).filter(f => f.endsWith('.json') && f !== 'en.json')) {
  const p = join(LOCALES, file), str = JSON.parse(readFileSync(p, 'utf8'));
  const missing = keys.filter(k => !str[k]), stale = Object.keys(str).filter(k => !english.has(k));
  const brokenVars = keys.filter(k => str[k] && [...english.get(k).matchAll(/\{(\w+)\}/g)].some(([v]) => !str[k].includes(v)));
  console.log(`${file}: ${keys.length - missing.length}/${keys.length} translated, ${missing.length} missing, ${stale.length} stale${brokenVars.length ? `, ${brokenVars.length} with a missing {placeholder}` : ''}`);
  for (const k of brokenVars.slice(0, 5)) console.log('  placeholder:', k);
  if (brokenVars.length) bad = true;
  if (stale.length && args.includes('--strict')) { bad = true; for (const k of stale.slice(0, 5)) console.log('  stale:', k); }
  if (args.includes('--sync')) {
    writeFileSync(p, JSON.stringify(Object.fromEntries(keys.map(k => [k, changed.includes(k) ? '' : str[k] || ''])), null, 1) + '\n');
    console.log(`  synced ${file}`);
  }
}
if (args.includes('--sync')) writeFileSync(SOURCE, JSON.stringify(Object.fromEntries(english), null, 1) + '\n');
else if (!existsSync(SOURCE) && args.includes('--strict')) fail('src/i18n/source.json is missing: run npm run i18n -- --sync');
if (args.includes('--list')) for (const [k, s] of english) console.log(k.padEnd(40), s.slice(0, 100));
process.exit(bad ? 1 : 0);
