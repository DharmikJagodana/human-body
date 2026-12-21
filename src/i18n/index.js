// Every piece of text a reader sees passes through t() (or is marked with N_() where it is defined and passed
// through t() where it is shown). English is the source language: the English sentence itself is the key.
//
// Adding a language: run `npm run i18n -- --new hi "हिन्दी" Hindi`, which writes src/i18n/locales/hi.json with
// every string to translate; fill it in, then `npm run i18n` reports what is missing. Nothing else changes:
// the language appears in the switcher, gets its own URLs (/hi/explore/heart/) and its own pre-rendered pages.
//
// The languages:  src/i18n/languages.json   [{ "code": "hi", "name": "हिन्दी", "english": "Hindi", "dir": "ltr",
//                                               "font": "Noto Sans Devanagari", "machine": true }, …]
// Their strings:   src/i18n/locales/hi.json  { "<English source>": "<translation>", … }   (loaded only when used)
// An empty translation falls back to English. Placeholders like {n} are kept as they are in the translation.

import LANGUAGES from './languages.json';
const files = import.meta.glob('./locales/*.json', { import: 'default' });

export const DEFAULT = 'en';
export const LANGS = [
  { code: 'en', name: 'English', english: 'English', dir: 'ltr' },
  ...LANGUAGES.map(l => ({ dir: 'ltr', ...l })),
];
const byCode = Object.fromEntries(LANGS.map(l => [l.code, l]));

let lang = DEFAULT, dict = null, pseudo = false;
export const getLang = () => lang;
export const langInfo = (code = lang) => byCode[code];
export const isLang = code => !!byCode[code] && code !== DEFAULT;

/** Mark a string for translation where it is defined; translate it with t() where it is shown. */
export const N_ = s => s;

/** Translate an English string. vars fills {placeholders}: t('Stop {i} of {n}', { i: 2, n: 7 }). */
export function t(s, vars) {
  if (s == null || s === '') return s;
  let out = (dict && dict[s]) || s;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  return pseudo ? '⟦' + out + '⟧' : out;
}
/** Numbers in the reader's own format (1,234.5 / 1.234,5 / १,२३४.५). */
export const num = (n, opts) => new Intl.NumberFormat(lang, opts).format(n);

/** Pick the language from the URL (/hi/…) and load its strings. Call once, before anything is drawn. */
export async function initI18n(code) {
  lang = byCode[code] ? code : DEFAULT;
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

/** Translate the static page: data-i18n (text) and data-i18n-attr="aria-label,title" (attributes). */
export function applyStatic(root = document) {
  for (const e of root.querySelectorAll('[data-i18n]')) e.textContent = t(e.dataset.i18n || e.textContent.trim());
  for (const e of root.querySelectorAll('[data-i18n-attr]')) {
    for (const a of e.dataset.i18nAttr.split(',')) { const v = e.getAttribute(a); if (v) e.setAttribute(a, t(v)); }
  }
}

/** For the build (scripts/prerender.mjs): switch language without a page. */
export async function useLang(code) {
  lang = byCode[code] ? code : DEFAULT; pseudo = false;
  const load = files[`./locales/${lang}.json`];
  dict = load ? await load() : null;
}
