// The string linter must catch visible text that skips translation, and leave code alone.  Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lintJs, lintHtml, isProse } from '../scripts/lint-strings.mjs';

const lint = code => lintJs('/x/src/fixture.js', code);

test('catches untranslated text', () => {
  for (const code of [
    `el('p', 'lead', 'Hello there, reader');`,
    `b.textContent = 'Play the steps';`,
    "box.title = `Loading ${name} now`;",
    `const STATUS = ['The heart fills with blood.'];`,
    `caption({ title: 'Tour complete' });`,
    `x.setAttribute('aria-label', 'Close the panel');`,
    `t(cond ? 'app.close' : 'common.details', 'Second argument text here');`,
    `el('p', 'lead', t('Hello there, reader'));`,           // English instead of a key
    `const S = [N_('The heart fills with blood.')];`,
    `b.textContent = t('explore.no_such_key_anywhere');`.replace('explore.no_such_key_anywhere', 'Play the steps'),
    `import { tx } from './i18n/index.js'; for (const T of a) { const tx = el('span'); tx.append(tx(T.title)); }`, // hides tx()
    `import { t } from '../i18n/index.js'; items.map(t => t('app.close'));`,                          // hides t()
  ]) assert.equal(lint(code).length, 1, code);
});

test('accepts translated text and code', () => {
  for (const code of [
    `el('p', 'lead', t('common.details'));`,
    `const S = [N_('app.close')];`,
    `b.textContent = t(on ? 'app.close' : 'common.details');`,
    `document.querySelector('#panel input[type=search]');`,
    `el('button', 'btn ghost more');`,
    `import x from './Some Module.js';`,
    `if (key === 'Escape') go();`,
    `const o = { id: 'Heart Model', rx: 'Right ventricle' };`,
    `console.error('Could not load the model file');`,
    `throw new Error('WebGL is not available');`,
    `const L = k.byLabel('Right iris');`,
    `const x = 'Right sclera';   // i18n-ignore: a part name`,
    `$('labelsBtn').click(); load('atom_Fe');`,
    `g.font = '10px "IBM Plex Mono", monospace';`,
    `import { t } from './i18n/index.js'; function f() { const t = clock(); return t * 2; }`,   // a time variable called t
  ]) assert.deepEqual(lint(code), [], code);
});

test('prose detection', () => {
  assert.ok(isProse('Heart'));
  assert.ok(isProse('about three waves a minute'));
  for (const s of ['btn primary', 'explore', '#tabs', '/explore/', 'rgba(0,0,0,.4)', 'sheetScroll', '~19 cm', 'Fe', 'catalog.json']) assert.ok(!isProse(s), s);
});

test('index.html: text and labels need data-i18n', () => {
  assert.equal(lintHtml('/x/index.html', '<body><p>Loading models</p></body>').length, 1);
  assert.equal(lintHtml('/x/index.html', '<body><button aria-label="Close panel"></button></body>').length, 1);
  assert.deepEqual(lintHtml('/x/index.html', '<body><p data-i18n="page.loading_models">Loading models</p><button aria-label="Close" data-i18n-attr="aria-label:app.close"></button></body>'), []);
});
