// Link-preview cards: one 1200×630 picture per explore page, taken from the real 3D view, for og:image and
// Twitter's large card. They carry no words (the model, its magnification and size, the logo and the address), so one
// card serves every language. Build and serve the site first, then:
//   npm run build && npx vite preview --port 4173 &   npm run og-cards [slug ...]
// Writes public/og/<slug>.jpg (commit them; the build only links them). Uses a local Chrome, like screenshots.mjs.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const BASE = (process.env.BASE_URL || 'http://localhost:4173/').replace(/\/?$/, '/');
const ROOT = new URL('..', import.meta.url).pathname;
const OUT = join(ROOT, 'public/og');
const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9334;
const W = 1200, H = 630;
const sleep = ms => new Promise(r => setTimeout(r, ms));

// every English explore page in the built English sitemap
const slugs = [...readFileSync(join(ROOT, 'dist/sitemap-en.xml'), 'utf8').matchAll(/<loc>https?:\/\/[^/]+\/explore\/([^/<]+)\/<\/loc>/g)].map(m => m[1]);
const only = process.argv.slice(2);

// Turns the explore view into a card: the stage alone, its magnification and size, the logo and the address.
const CARD = `(() => {
  const on = document.querySelector('.rail li.on');
  const mag = on?.querySelector('.mag')?.textContent.trim() || '', len = on?.querySelector('.len')?.textContent.trim() || '';
  const s = document.createElement('style');
  s.textContent = \`
    :root{--top:0px}
    .top,.sheet,.tools,.readout,.caption,#labels,.loading,.seo,.skip,.rail,.hint,#hint{display:none!important}
    .app{grid-template-columns:1fr!important;height:100vh!important}
    .og{position:fixed;inset:0;pointer-events:none;font-family:var(--f-mono);color:var(--ink)}
    .og .scale{position:absolute;left:56px;top:48px;display:flex;flex-direction:column;gap:6px}
    .og .scale b{font:400 64px/1 var(--f-display);color:var(--accent,#e0457b)}
    .og .scale span{font-size:26px;letter-spacing:.04em;color:var(--ink-2,var(--ink))}
    .og .mark{position:absolute;left:56px;bottom:44px;display:flex;align-items:center;gap:14px;font-size:22px;letter-spacing:.02em}
    .og .mark svg{width:34px;height:34px;fill:none;stroke:currentColor;stroke-width:1.6}\`;
  document.head.append(s);
  const o = document.createElement('div'); o.className = 'og';
  o.innerHTML = '<div class="scale"><b></b><span></span></div><div class="mark"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="1.6"/></svg><span>' + location.host.replace(/^localhost.*$/, 'human-body.dharmikjagodana.com') + '</span></div>';
  o.querySelector('b').textContent = mag; o.querySelector('.scale span').textContent = len;
  document.body.append(o);
  dispatchEvent(new Event('resize'));
})()`;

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
const evaluate = async (page, expression) => {
  const r = await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
  return r.result?.value;
};

mkdirSync(OUT, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'hb-og-'));
const chrome = spawn(CHROME, ['--headless=new', `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`, '--no-first-run',
  '--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--hide-scrollbars', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
try {
  let ver;
  for (let i = 0; i < 50 && !ver; i++) { try { ver = await (await fetch(`http://127.0.0.1:${PORT}/json/version`)).json(); } catch { await sleep(200); } }
  if (!ver) throw new Error('Chrome did not start');
  for (const slug of slugs.filter(s => !only.length || only.includes(s))) {
    const tab = await (await fetch(`http://127.0.0.1:${PORT}/json/new?about:blank`, { method: 'PUT' })).json();
    const page = await cdp(tab.webSocketDebuggerUrl);
    await page.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }, { name: 'prefers-reduced-motion', value: 'no-preference' }] });
    await page.send('Page.enable');
    await page.send('Page.setBypassCSP', { enabled: true });   // the site's CSP rightly blocks the injected card style
    await page.send('Page.navigate', { url: `${BASE}explore/${slug}/` });
    // wait for the model: the loading notice goes away, then give the camera time to settle
    for (let i = 0; i < 60; i++) {
      await sleep(500);
      if (await evaluate(page, `!!document.querySelector('.rail li.on .mag')?.textContent.trim() && document.getElementById('loading').hidden && /^3D model/.test(document.querySelector('canvas')?.getAttribute('aria-label') || '')`)) break;
    }
    await evaluate(page, CARD);
    await sleep(2500);
    const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 82, clip: { x: 0, y: 0, width: W, height: H, scale: 1 } });
    writeFileSync(join(OUT, slug + '.jpg'), Buffer.from(data, 'base64'));
    console.log('og-cards:', slug);
    page.close();
    await fetch(`http://127.0.0.1:${PORT}/json/close/${tab.id}`);
  }
} finally {
  chrome.kill();
  await sleep(300);
  rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
