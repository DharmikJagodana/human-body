// Capture the README screenshots with a local Chrome (no extra packages: Node's built-in WebSocket talks to the
// Chrome DevTools protocol). Start the dev server first (`npm run dev`), then: `npm run screenshots [name ...]`.
// Writes docs/screenshots/<name>.webp (needs `cwebp`, e.g. `brew install webp`; otherwise keeps the .png).
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = process.env.BASE_URL || 'http://localhost:5173/';
const OUT = new URL('../docs/screenshots/', import.meta.url).pathname;
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9333;
const CWEBP = process.env.CWEBP || 'cwebp';
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Code run in the page before each shot.
const finish = 'document.getAnimations().forEach(a => a.finish());';
const click = sel => `document.querySelector(${JSON.stringify(sel)})?.click();`;
const nextStep = `[...document.querySelectorAll('.cap-btn')].find(b => b.textContent === '›' && !b.disabled)?.click();`;
const desktop = { w: 1440, h: 900, scale: 1.5 };
const phone = { w: 390, h: 844, scale: 3, mobile: true };

const SHOTS = [
  { name: 'home', url: '#home', ...desktop, wait: 4000, run: finish },
  { name: 'heart-steps', url: '#explore-heart', ...desktop, wait: 7000, run: click('#playSteps') + nextStep, after: 3500 },
  { name: 'body', url: '#explore-body', ...desktop, wait: 9000, run: click('#tab-systems') },
  { name: 'hepatocyte', url: '#explore-hepatocyte', ...desktop, wait: 7000, run: click('#tab-closer') },
  { name: 'tour-alveolus', url: '#explore-alveolus', ...desktop, wait: 7000, run: click('#playSteps') + nextStep + nextStep, after: 3500 },
  { name: 'hemoglobin', url: '#explore-hemoglobin', ...desktop, wait: 7000, run: click('#playSteps'), after: 3000 },
  { name: 'atom', url: '#explore-atom-Fe', ...desktop, wait: 5000 },
  { name: 'library', url: '#library', ...desktop, wait: 4000, run: finish, after: 1500 },
  { name: 'phone-home', url: '#home', ...phone, wait: 4000, run: finish },
  { name: 'phone-liver', url: '#explore-liver', ...phone, wait: 7000, run: click('#playSteps'), after: 3500 },
  { name: 'phone-sheet', url: '#explore-stomach', ...phone, wait: 7000, run: click('#grab') + click('#tab-steps'), after: 1500 },
];

async function cdp(wsUrl) {
  const ws = new WebSocket(wsUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const waiting = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const n = ++id; waiting.set(n, m => (m.error ? rej(new Error(method + ': ' + m.error.message)) : res(m.result)));
    ws.send(JSON.stringify({ id: n, method, params }));
  });
  return { send, close: () => ws.close() };
}

const only = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'hb-shots-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--hide-scrollbars', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
try {
  let ver;
  for (let i = 0; i < 50 && !ver; i++) { try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); } catch { await sleep(200); } }
  if (!ver) throw new Error('Chrome did not start');
  for (const s of SHOTS.filter(s => !only.length || only.includes(s.name))) {
    const t = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
    const page = await cdp(t.webSocketDebuggerUrl);
    await page.send('Emulation.setDeviceMetricsOverride', { width: s.w, height: s.h, deviceScaleFactor: s.scale, mobile: !!s.mobile });
    if (s.mobile) await page.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await page.send('Page.enable');
    await page.send('Page.navigate', { url: BASE + s.url });
    await sleep(s.wait);
    if (s.run) await page.send('Runtime.evaluate', { expression: s.run, awaitPromise: true });
    await sleep(s.after || 600);
    await page.send('Runtime.evaluate', { expression: finish });
    const { data } = await page.send('Page.captureScreenshot', { format: 'png' });
    const file = join(OUT, s.name + '.png');
    writeFileSync(file, Buffer.from(data, 'base64'));
    try {
      execFileSync(CWEBP, ['-quiet', '-q', '82', '-resize', s.mobile ? '780' : '1600', '0', file, '-o', file.replace(/\.png$/, '.webp')]);
      rmSync(file);
      console.log('saved', file.replace(/\.png$/, '.webp'));
    } catch { console.log('saved', file, '(install cwebp to get WebP)'); }
    page.close();
    await fetch(`http://127.0.0.1:${PORT}/json/close/${t.id}`);
  }
} finally {
  chrome.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true });
}
