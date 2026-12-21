// Checks the colour pairs the interface uses against WCAG 2.2 AA, in both themes, from the tokens in src/style.css.
//   text: 4.5:1 (large text, 24px+ or 18.7px bold: 3:1)      controls and lines that identify them: 3:1
// Run: npm run contrast   (part of npm run check)
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8');
const block = sel => { const i = css.indexOf(sel + '{'); return css.slice(i, css.indexOf('}', i)); };
const tokens = text => Object.fromEntries([...text.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map(m => [m[1], m[2]]));
const dark = tokens(block(':root')), light = { ...dark, ...tokens(block(':root[data-theme=light]')) };

const lum = hex => { const c = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(v => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// [foreground, background, minimum, what]
const PAIRS = [
  ['glass', 'night', 4.5, 'body text on the page'], ['glass', 'mount', 4.5, 'text on the sheet'], ['glass', 'raised', 4.5, 'text on cards and chips'],
  ['text-2', 'night', 4.5, 'long text on the page'], ['text-2', 'mount', 4.5, 'long text on the sheet'],
  ['fog', 'night', 4.5, 'secondary text on the page'], ['fog', 'mount', 4.5, 'secondary text on the sheet'], ['fog', 'raised', 4.5, 'secondary text on cards'],
  ['hint', 'raised', 4.5, 'placeholder text'], ['hint', 'mount', 4.5, 'placeholder text on the sheet'],
  ['eosin', 'night', 4.5, 'pink links and badges on the page'], ['eosin', 'mount', 4.5, 'pink text on the sheet'], ['eosin', 'raised', 3, 'pink focus ring on cards'],
  ['haem', 'night', 3, 'violet icons and rail'], ['haem', 'mount', 3, 'violet icons on the sheet'],
  ['on-eosin', 'eosin', 4.5, 'text on pink buttons'], ['on-eosin', 'eosin-hi', 4.5, 'text on pink buttons (hover)'],
  ['night', 'glass', 4.5, 'text on a selected chip'],
  ['edge', 'mount', 3, 'control borders on the sheet'], ['edge', 'night', 3, 'control borders on the page'], ['edge', 'raised', 3, 'control borders on cards'],
  ['glass', 'stage-1', 4.5, 'text over the 3D stage (centre)'], ['glass', 'stage-2', 4.5, 'text over the 3D stage'],
];
let fails = 0;
for (const [name, T] of [['dark', dark], ['light', light]]) {
  for (const [f, b, min, what] of PAIRS) {
    const r = ratio(T[f], T[b]);
    if (r < min) { fails++; console.log(`FAIL ${name}: ${what}: --${f} ${T[f]} on --${b} ${T[b]} = ${r.toFixed(2)}:1 (needs ${min}:1)`); }
    else if (process.argv.includes('-v')) console.log(`ok   ${name}: ${what}: ${r.toFixed(2)}:1`);
  }
}
console.log(fails ? `${fails} colour pairs below WCAG AA` : `contrast: all ${PAIRS.length * 2} colour pairs meet WCAG AA in both themes`);
process.exit(fails ? 1 : 0);
