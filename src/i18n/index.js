// Every piece of text a reader sees has a key.
//   Interface text: a named key, t('explore.play_steps', { n: 6 }), with its English in src/i18n/locales/en.json
//   (the one place interface English is written). A key kept in a table is marked with N_('…') where it is
//   defined and passed through t() where it is shown.
//   Content (catalog items, systems, walkthrough steps, tours): tx(text). Its English stays in the catalogs and
//   src/steps.js; its key says where it comes from (item.heart.summary, step.heart.2.text: src/i18n/datakeys.js).
//
// Adding a language: run `npm run i18n -- --new hi "हिन्दी" Hindi`, which writes src/i18n/locales/hi.json with
// every string to translate; fill it in, then `npm run i18n` reports what is missing. Nothing else changes:
// the language appears in the switcher, gets its own URLs (/hi/explore/heart/) and its own pre-rendered pages.
//
// The languages:  src/i18n/languages.json   [{ "code": "hi", "name": "हिन्दी", "english": "Hindi", "dir": "ltr",
//                                               "font": "Noto Sans Devanagari", "machine": true }, …]
// Their strings:   src/i18n/locales/hi.json  { "<key>": "<translation>", … }   (loaded only when used)
// An empty translation falls back to English. Placeholders like {n} are kept as they are in the translation.
// "nu" is the language's own digits where its readers use them (arab ٠١٢٣, arabext ۰۱۲۳, beng ০১২৩, deva ०१२३):
// num() formats with them, and t()/tx() turn any plain 0-9 number in a finished string into them.

import LANGUAGES from './languages.json';
import EN from './locales/en.json';
const files = import.meta.glob(['./locales/*.json', '!./locales/en.json'], { import: 'default' });

export const DEFAULT = 'en';
export const LANGS = [
  { code: 'en', name: 'English', english: 'English', dir: 'ltr', flag: 'GB' },
  ...LANGUAGES.map(l => ({ dir: 'ltr', ...l })),
];
const byCode = Object.fromEntries(LANGS.map(l => [l.code, l]));

let lang = DEFAULT, dict = null, pseudo = false, D = null;
export const getLang = () => lang;
export const langInfo = (code = lang) => byCode[code];
export const isLang = code => !!byCode[code] && code !== DEFAULT;

/** Mark a key where it is defined (in a table, say); translate it with t() where it is shown. */
export const N_ = key => key;

const fill = (s, vars) => (vars ? s.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m)) : s);
const mark = s => (pseudo ? '⟦' + s + '⟧' : s);
// a number standing on its own (not part of a Latin word or code like CO2, 3D, 1A3N, nor a licence's version: CC BY
// 4.0); a word ending may follow it directly in other scripts (৪টি, ४ वटा)
const NUM = /(?<![A-Za-z\d.,])(?<!BY |Attribution )\d+(?:[.,]\d+)*(?![A-Za-z\d])(%?)/g;
// the digits themselves, kept here: browsers do not all honour every numbering system (Nepali)
const DIGITS = {
  arab: { d: '٠١٢٣٤٥٦٧٨٩', group: '٬', decimal: '٫', percent: '٪' },
  arabext: { d: '۰۱۲۳۴۵۶۷۸۹', group: '٬', decimal: '٫', percent: '٪' },
  beng: { d: '০১২৩৪৫৬৭৮৯', group: ',', decimal: '.', percent: '%' },
  deva: { d: '०१२३४५६७८९', group: ',', decimal: '.', percent: '%' },
};
const digitsFor = nu => (DIGITS[nu] ? { ...DIGITS[nu], d: [...DIGITS[nu].d] } : null);
export const localDigits = s => (!D || typeof s !== 'string' ? s : s.replace(NUM, (m, pc) =>
  m.slice(0, m.length - pc.length).replace(/[\d.,]/g, c => (c === ',' ? D.group : c === '.' ? D.decimal : D.d[+c])) + (pc ? D.percent : '')));

/** Interface text by key: t('explore.stop_i_n', { i: 2, n: 7 }). An unknown key shows itself, so it is noticed. */
export function t(key, vars) {
  if (key == null || key === '') return key;
  if (!(key in EN) && import.meta.env?.DEV) console.warn('i18n: no English for key', key);
  return mark(localDigits(fill((dict && dict[key]) || EN[key] || key, vars)));
}

/** Content text (an item's title, a step, a tour blurb…) in the reader's language. */
const contentKey = new Map();   // English → its key, from src/i18n/datakeys.js
export function registerContent(pairs) { for (const [k, s] of pairs) if (!contentKey.has(s)) contentKey.set(s, k); }
export function tx(text, vars) {
  if (text == null || text === '') return text;
  const k = contentKey.get(text);
  if (k) return mark(localDigits(fill((dict && dict[k]) || text, vars)));
  return text in EN ? t(text, vars) : mark(localDigits(fill(text, vars)));   // a keyed string kept in content (an atom's role)
}
// a power of ten (×10³) in the reader's digits: the exponent becomes a real superscript, since there are no
// superscript Arabic-Indic or Devanagari digits
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹', SUPS = /([⁰¹²³⁴⁵⁶⁷⁸⁹]+)/;
const supDigits = s => [...s].map(c => D.d[SUP.indexOf(c)]).join('');
/** A number text ("~7×10²⁷", "1 mm") as nodes in the reader's digits, exponents as <sup>. */
export function numNodes(s) {
  s = localDigits(s);
  if (!D || !SUPS.test(s)) return [s];
  return s.split(SUPS).map((x, i) => (i % 2 ? Object.assign(document.createElement('sup'), { textContent: supDigits(x) }) : x)).filter(x => x !== '');
}
/** The same as HTML, for the build: esc is the page's escaper. */
export const numHtml = (s, esc) => (s = localDigits(s), !D || !SUPS.test(s) ? esc(s) : s.split(SUPS).map((x, i) => (i % 2 ? `<sup>${supDigits(x)}</sup>` : esc(x))).join(''));
/** Mark an element whose text stays in English (an anatomy part name) so a screen reader reads it with an English
 *  voice; on an English page there is nothing to mark. Returns the element. */
export function inEnglish(el, yes = true) { if (yes && lang !== DEFAULT) el.lang = DEFAULT; return el; }
/** A sentence with an English name in it, as nodes: the name gets its own lang="en" span. */
export function tEnglish(key, vars, name, value) {
  const [a, b = ''] = t(key, { ...vars, [name]: '\u0001' }).split('\u0001');
  const s = document.createElement('span'); s.textContent = value;
  return [a, inEnglish(s), b].filter(x => x !== '');
}
/** Numbers in the reader's own format and digits (1,234.5 / 1.234,5 / १,२३४.५ / ١٬٢٣٤٫٥). */
export const num = (n, opts) => localDigits(new Intl.NumberFormat(lang, opts).format(n));

/** Pick the language from the URL (/hi/…) and load its strings. Call once, before anything is drawn. */
export async function initI18n(code) {
  lang = byCode[code] ? code : DEFAULT;
  D = digitsFor(byCode[lang].nu);
  pseudo = import.meta.env.DEV && new URLSearchParams(location.search).has('pseudo');   // dev: ⟦marks⟧ every translated string
  const load = files[`./locales/${lang}.json`];
  if (load) { try { dict = await load(); } catch (e) { console.error(e); dict = null; } }
  const info = byCode[lang];
  document.documentElement.lang = lang;
  document.documentElement.dir = info.dir || 'ltr';
  if (info.font) {   // a script the main fonts don't cover (Devanagari, Arabic…)
    const l = document.createElement('link'); l.rel = 'stylesheet';
    l.href = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(info.font)}:wght@400;500;700&display=swap`;
    document.head.append(l);
    document.documentElement.style.setProperty('--lang-font', `"${info.font}"`);
  }
  applyStatic();
}

/** Translate the static page: data-i18n="key" (text) and data-i18n-attr="attr:key,…" (attributes). */
export function applyStatic(root = document) {
  for (const e of root.querySelectorAll('[data-i18n]')) e.textContent = t(e.dataset.i18n);
  for (const e of root.querySelectorAll('[data-i18n-attr]')) {   // data-i18n-attr="aria-label:nav.main,title:keys.title"
    for (const pair of e.dataset.i18nAttr.split(',')) { const [a, key] = pair.split(':'); e.setAttribute(a, t(key)); }
  }
}

/** For the build (scripts/prerender.mjs): switch language without a page. */
export async function useLang(code) {
  lang = byCode[code] ? code : DEFAULT; pseudo = false;
  D = digitsFor(byCode[lang].nu);
  const load = files[`./locales/${lang}.json`];
  dict = load ? await load() : null;
}
