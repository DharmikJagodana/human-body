// One word per body concept in each language.
// src/i18n/terms.json lists, per language, words that were replaced by the one the site settled on:
//   { "ta": { "கருவிழி": "ஐரிஸ்" } }
// A word written /like this/ is a pattern, for a retired word that is also the start of the kept one:
//   { "de": { "/Neutrophile(?! Granulozyt)/": "neutrophile Granulozyten" } }
// Any translation that still contains a retired word fails, with the key and the word to use instead,
// so a new string can't bring a second word for the same thing back.
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../src/i18n/locales/', import.meta.url);
const terms = JSON.parse(readFileSync(new URL('../src/i18n/terms.json', import.meta.url), 'utf8'));
let bad = 0, words = 0;

for (const file of readdirSync(dir).filter(f => f.endsWith('.json') && f !== 'en.json')) {
  const lang = file.slice(0, -5), retired = Object.entries(terms[lang] || {});
  if (!retired.length) continue;
  words += retired.length;
  const dict = JSON.parse(readFileSync(new URL(file, dir), 'utf8'));
  for (const [key, value] of Object.entries(dict)) {
    const text = typeof value === 'string' ? value : Object.values(value || {}).join(' ');
    for (const [old, use] of retired) {
      const hit = old.length > 2 && old.startsWith('/') && old.endsWith('/') ? new RegExp(old.slice(1, -1), 'u').test(text) : text.includes(old);
      if (hit) { bad++; console.error(`${file}: ${key} uses "${old}"; this site writes "${use}"`); }
    }
  }
}

for (const lang of Object.keys(terms)) if (!readdirSync(dir).includes(lang + '.json')) { bad++; console.error(`terms.json: no locale file for "${lang}"`); }
if (bad) { console.error(`\n${bad} word(s) the site has replaced. Use the word shown, or change terms.json if the choice itself should change.`); process.exit(1); }
console.log(`terms: ${words} replaced words checked, none back`);
