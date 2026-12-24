// Fails when text a reader could see is written straight into the code instead of a translation key.
// Every visible word must be translatable (see "Text and translation" in CONTRIBUTING.md): interface text is a key
// (t('explore.play_steps'), N_('…') in tables) whose English lives in src/i18n/locales/en.json.
//
//   npm run lint:strings
//
// How it decides: it parses every file in src/ and looks at each string and template literal. One that reads like
// words (a capital letter, or several words) is an error unless it is
//   - a key inside t(…) or N_(…) (English written there is an error too: it must be a key)
//   - something the program uses rather than shows: an import, a CSS selector or class name, an event or attribute
//     name, a key in an object, a regex, a URL, a console/Error message for developers, a DOM id …
//   - on a line ending with, or below a line holding, the comment  // i18n-ignore: <why>
// index.html is checked too: text and labels need data-i18n / data-i18n-attr.
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import * as acorn from 'acorn';
import * as walk from 'acorn-walk';

const ROOT = new URL('..', import.meta.url).pathname;
const EN = JSON.parse(readFileSync(join(ROOT, 'src/i18n/locales/en.json'), 'utf8'));
const KEY = /^[a-z][a-z0-9_]*(\.[a-z0-9_-]+)+$/;
const SHADOW = new Set(['t', 'tx', 'N_', 'num']);
const SKIP_FILES = ['src/i18n/index.js',   // the translation layer itself
  'src/steps.js',                           // data: every step and tour string is collected by npm run i18n and shown through t()
  'src/flags.js'];                          // drawings (SVG markup), no words

// Calls whose arguments are never shown to the reader (or are shown, but already translated).
const SAFE_CALLS = new Set(['t', 'N_', 'import', 'require', 'fetch', 'querySelector', 'querySelectorAll', 'getElementById', 'closest', 'matches',
  'addEventListener', 'removeEventListener', 'dispatchEvent', 'Event', 'CustomEvent', 'setAttribute', 'getAttribute', 'removeAttribute', 'hasAttribute',
  'toggleAttribute', 'setProperty', 'getPropertyValue', 'createElement', 'matchMedia', 'RegExp', 'getItem', 'setItem', 'removeItem', 'getContext',
  'byLabel', 'find', 'one', 'pts', 'center', 'mesh', 'getObjectByName', 'startsWith', 'endsWith', 'includes', 'split', 'replace', 'join', 'padStart',
  'toggle', 'add', 'remove', 'contains', 'log', 'warn', 'error', 'info', 'debug', 'Error', 'TypeError', 'Color', 'URL', 'URLSearchParams',
  'pushState', 'replaceState', 'toLocaleString', 'NumberFormat', 'has', 'get', 'set', 'delete', 'test', 'match', 'localeCompare', 'Worker']);
// Object keys whose values are data, not text.
const SAFE_KEYS = new Set(['id', 'kind', 'key', 'cls', 'className', 'type', 'rx', 'color', 'col', 'file', 'src', 'href', 'url', 'path', 'level', 'parent',
  'elem', 'mass', 'tag', 'role', 'mode', 'side', 'system', 'sys', 'anim', 'font', 'dir', 'code', 'source', 'name', 'label_en', 'group', 'shape', 'part']);
// Assignments to these properties are data too.
const SAFE_PROPS = new Set(['className', 'id', 'type', 'href', 'src', 'name', 'rel', 'role', 'dataset', 'cssText', 'lang', 'dir', 'value', 'key', 'cursor']);

// Looks like words a person reads: a capital and a lower-case letter, or three or more words.
export function isProse(s) {
  const v = s.trim();
  if (!/[A-Za-z]{3,}/.test(v)) return false;                                                         // a real word
  if (/^(https?:|\/|\.\/|\.\.\/|#|\.|\[|data:|blob:|mailto:)/.test(v)) return false;                 // URLs, selectors
  if (/^[\w-]+\.(js|json|glb|css|png|jpe?g|webp|svg|txt|xml|html)$/.test(v)) return false;           // file names
  if (/^[a-z0-9_-]+(\s+[a-z0-9_-]+){0,2}$/.test(v)) return false;                                     // class lists, ids, keys
  if (/^[A-Z0-9_]+$/.test(v)) return false;                                                           // CONSTANTS, element symbols
  if (/^[a-z]+[A-Z][A-Za-z0-9]*$|^\w+_\w+$/.test(v)) return false;                                     // camelCase ids, snake_keys
  if (/^[A-Z][a-z]?$/.test(v)) return false;                                                          // element symbols: Fe, H
  if (/^\w*[({]|=>|\bfunction\b|;\s*$/.test(v)) return false;                                             // code
  if (/^(rgba?|hsla?)\(|^#[0-9a-f]{3,8}$/i.test(v)) return false;                                     // colours
  if (/^(\d+ )?\d+(\.\d+)?px\b/.test(v)) return false;                                                  // CSS fonts: '10px "IBM Plex Mono"'
  if (/^[\d.\s,%a-zµ×~+-]*$/.test(v) && /\d/.test(v)) return false;                                   // numbers with units
  return /[A-Z]/.test(v) && /[a-z]/.test(v) || v.split(/\s+/).filter(w => /[a-z]{2,}/i.test(w)).length >= 3;
}

const calleeName = c => (c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' && !c.computed ? c.property.name : c.type === 'Import' ? 'import' : null);

export function lintJs(file, src = readFileSync(file, 'utf8')) {
  const lines = src.split('\n');
  const ignored = new Set();
  lines.forEach((l, i) => { if (/\/\/\s*i18n-ignore\b/.test(l)) { ignored.add(i + 1); if (/^\s*\/\//.test(l)) ignored.add(i + 2); } });
  let ast;
  try { ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', locations: true, allowAwaitOutsideFunction: true }); }
  catch (e) { return [`${rel(file)}:${e.loc?.line}: could not parse: ${e.message}`]; }
  const problems = [];
  const check = (node, text, ancestors) => {
    if (!isProse(text) || ignored.has(node.loc.start.line)) return;
    // walk up: a safe context anywhere on the way to the statement makes it fine
    for (let i = ancestors.length - 2; i >= 0; i--) {
      const a = ancestors[i], child = ancestors[i + 1];
      if (a.type === 'CallExpression' || a.type === 'NewExpression') {
        const n = calleeName(a.callee);
        // setAttribute('aria-label' | 'title' | 'alt' | 'placeholder', value): the value is read or shown
        if (n === 'setAttribute' && a.arguments[1] === child && /^(aria-label|aria-description|aria-valuetext|title|alt|placeholder)$/.test(a.arguments[0]?.value)) break;
        if (n && SAFE_CALLS.has(n)) {
          // t()/N_() only cover their first argument; for el(tag, cls, text) only the third argument is text
          if ((n === 't' || n === 'N_') && a.arguments[0] !== child && !isInside(a.arguments[0], child)) break;
          if ((n === 't' || n === 'N_') && node.type === 'Literal' && !(KEY.test(text) && text in EN)) {
            problems.push(`${rel(file)}:${node.loc.start.line}: ${n}("${text.slice(0, 60)}") takes a key from src/i18n/locales/en.json, not English`);
          }
          return;
        }
        if ((n === 'el' || n === 'mk') && a.arguments.indexOf(child) >= 0 && a.arguments.indexOf(child) < 2) return;   // tag and class name
        break;
      }
      if (a.type === 'ImportDeclaration' || a.type === 'ExportAllDeclaration' || a.type === 'ExportNamedDeclaration' && a.source === child) return;
      if (a.type === 'Property' && (a.key === child || SAFE_KEYS.has(a.key.name ?? a.key.value))) return;
      if (a.type === 'MemberExpression' && a.property === child) return;                                // obj['key']
      if (a.type === 'AssignmentExpression' && a.left.type === 'MemberExpression' && SAFE_PROPS.has(a.left.property.name)) return;
      if (a.type === 'BinaryExpression' && /^[!=]==?$/.test(a.operator)) return;                       // comparisons
      if (a.type === 'SwitchCase' && a.test === child) return;
      if (a.type === 'ThrowStatement') return;                                                         // developer errors
      if (/Statement$|Declaration$/.test(a.type) && a.type !== 'ExpressionStatement') break;
    }
    problems.push(`${rel(file)}:${node.loc.start.line}: "${text.slice(0, 90)}${text.length > 90 ? '…' : ''}"`);
  };
  // A local variable named like a translation function this file imports hides it: a call to it in the same scope
  // then breaks at run time ("tx is not a function"). Time variables called t that are never called are fine.
  const imported = new Set(ast.body.filter(n => n.type === 'ImportDeclaration' && /i18n\/index\.js$/.test(n.source.value))
    .flatMap(n => n.specifiers.map(x => x.local.name)).filter(x => SHADOW.has(x)));
  const callsIn = (scope, name) => { let hit = false; walk.simple(scope, { CallExpression(c) { if (c.callee.type === 'Identifier' && c.callee.name === name) hit = true; } }); return hit; };
  const hides = (id, scope, what) => {
    if (id?.type === 'Identifier' && imported.has(id.name) && scope && callsIn(scope, id.name))
      problems.push(`${rel(file)}:${id.loc.start.line}: a ${what} named "${id.name}" hides the translation function ${id.name}(), which is called in the same scope`);
  };
  if (imported.size) walk.ancestor(ast, {
    VariableDeclarator(n, _s, anc) { hides(n.id, [...anc].reverse().find(a => /^(BlockStatement|Program|SwitchCase)$/.test(a.type) || /Function/.test(a.type)), 'variable'); },
    Function(n) { for (const p of n.params) hides(p, n.body, 'parameter'); },
  });
  walk.fullAncestor(ast, (node, _state, ancestors) => {
    if (node.type === 'Literal' && typeof node.value === 'string') check(node, node.value, ancestors);
    else if (node.type === 'TemplateLiteral') {
      const parent = ancestors[ancestors.length - 2];
      if (parent?.type === 'TaggedTemplateExpression') return;
      check(node, node.quasis.map(q => q.value.cooked).join('{…}'), ancestors);
    }
  });
  return problems;
}
const isInside = (outer, inner) => outer && inner && inner.start >= outer.start && inner.end <= outer.end;
const rel = f => relative(ROOT, f);

export function lintHtml(file, html = readFileSync(file, 'utf8')) {
  const body = html.slice(html.indexOf('<body'));
  const problems = [];
  const lineOf = i => html.slice(0, html.indexOf(body) + i).split('\n').length;
  // text between tags, outside <script>, <noscript>, <svg> and comments
  const clean = body.replace(/<!--[\s\S]*?-->/g, m => ' '.repeat(m.length)).replace(/<(script|style|svg)\b[\s\S]*?<\/\1>/g, m => ' '.repeat(m.length));
  for (const m of clean.matchAll(/<(\w+)([^>]*)>([^<]+)</g)) {
    const text = m[3].trim();
    if (!text || !isProse(text) && !/[A-Za-z]{3}/.test(text)) continue;
    if (m[1] === 'noscript' || /\sdata-i18n[\s=>]/.test(m[2] + ' ') || m[1] === 'p' && /class="nojs"/.test(m[2])) continue;
    problems.push(`${rel(file)}:${lineOf(m.index)}: text "${text.slice(0, 60)}" has no data-i18n`);
  }
  for (const m of clean.matchAll(/<\w+[^>]*>/g)) {
    const tag = m[0], attrs = (tag.match(/data-i18n-attr="([^"]+)"/) || [, ''])[1].split(',').map(x => x.split(':')[0]);
    for (const a of ['aria-label', 'title', 'placeholder', 'alt']) {
      const v = tag.match(new RegExp(`\\s${a}="([^"]*)"`));
      if (v && /[A-Za-z]{2}/.test(v[1]) && !attrs.includes(a)) problems.push(`${rel(file)}:${lineOf(m.index)}: ${a}="${v[1]}" is not in data-i18n-attr`);
    }
  }
  return problems;
}

if (import.meta.url !== `file://${process.argv[1]}`) { /* imported by the tests */ } else main();
function main() {
const walkDir = dir => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? walkDir(p) : p.endsWith('.js') ? [p] : []; });
const files = walkDir(join(ROOT, 'src')).filter(f => !SKIP_FILES.includes(rel(f)));
const problems = [...files.flatMap(f => lintJs(f)), ...lintHtml(join(ROOT, 'index.html'))];
if (problems.length) {
  console.log(problems.join('\n'));
  console.log(`\n${problems.length} piece(s) of visible text bypass translation. Add the English to src/i18n/locales/en.json under a key`
    + ` and use t('the.key') where shown, or N_('the.key') where defined;`
    + ` if one is really not shown to readers, end its line with  // i18n-ignore: <why>`);
  process.exit(1);
}
console.log(`lint:strings: no untranslated text in ${files.length} source files and index.html`);
}
