// Service worker: keeps what a reader has opened (and what they chose to save) so the site works without internet,
// for classrooms with weak connections. Built into dist/sw.js by vite.config.js, which fills in the build's version
// and its file list (dist/offline.json). Nothing large is downloaded ahead: files are kept as they are used, or when
// the reader asks (src/offline.js saves a lesson or the whole site into the "hb-saved" cache).
/* global self, caches, fetch, Response, URL */
const VERSION = '__VERSION__';
const ASSETS = 'hb-assets';    // /assets/*: hashed file names, never change
const FILES = 'hb-files';      // models, Draco decoder, preview pictures, catalogs, fonts: kept once opened
const PAGES = 'hb-pages';      // pages opened (the most recent 120)
const SAVED = 'hb-saved';      // what the reader saved on purpose (src/offline.js): never trimmed
const MAX_PAGES = 120;

self.addEventListener('install', e => {
  // the app's own entry files, so a saved page can start even if only it was kept
  e.waitUntil(fetch('/offline.json', { cache: 'no-cache' }).then(r => r.json())
    .then(m => caches.open(ASSETS).then(c => c.addAll(m.entry.map(f => f.u)))).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  // drop app files that no longer belong to this build (models and saved pages stay)
  e.waitUntil((async () => {
    try {
      const m = await (await fetch('/offline.json', { cache: 'no-cache' })).json();
      const keep = new Set([...m.core, ...Object.values(m.locales)].map(f => new URL(f.u, self.location).href));
      const c = await caches.open(ASSETS);
      for (const req of await c.keys()) if (!keep.has(req.url)) await c.delete(req);
    } catch { /* offline while updating: keep everything */ }
    await self.clients.claim();
  })());
});

const fromCache = (req, ignoreSearch = new URL(req.url ?? req, self.location).pathname.startsWith('/models/')) => caches.match(req, { ignoreSearch, ignoreVary: true });
async function put(name, req, res) {
  if (!res || !res.ok || res.type === 'opaque') return;
  const c = await caches.open(name);
  await c.put(req, res);
  if (name === PAGES) { const keys = await c.keys(); for (const k of keys.slice(0, Math.max(0, keys.length - MAX_PAGES))) await c.delete(k); }
}
const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const fonts = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (url.origin !== self.location.origin && !fonts) return;
  if (url.pathname === '/sw.js') return;
  // the list of files to save: the newest when online, the kept one when not
  if (url.pathname === '/offline.json') {
    e.respondWith(fetch(req).then(res => { e.waitUntil(put(FILES, url.href, res.clone())); return res; }).catch(() => caches.match(url.href, { ignoreVary: true }).then(hit => hit || Response.error())));
    return;
  }

  // pages: the network first (fresh text), the kept copy if it is slow or gone; else the language's home page,
  // whose app opens the address the reader asked for from what is kept
  if (req.mode === 'navigate') {
    e.respondWith((async () => {
      try {
        const res = await timeout(fetch(req), 6000);
        e.waitUntil(put(PAGES, new Request(url.origin + url.pathname), res.clone()));
        return res;
      } catch {
        const hit = await fromCache(url.origin + url.pathname, true);
        if (hit) return hit;
        const lang = url.pathname.split('/')[1];
        return (await caches.match(`/${lang}/`, { ignoreVary: true })) || (await caches.match('/', { ignoreVary: true })) ||
          new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Offline</title><p style="font:16px system-ui;padding:24px">Offline. This page was not saved.</p>', { headers: { 'Content-Type': 'text/html; charset=utf-8' } });   // i18n-ignore: the browser's own offline note, before any app text can load
      }
    })());
    return;
  }

  // app files: hashed names, so a kept copy is always right
  if (url.pathname.startsWith('/assets/')) {
    // (fetched again by address: a browser's own prefetch request cannot always be passed on as it is)
    e.respondWith(fromCache(req).then(hit => hit || fetch(url.href, { credentials: 'same-origin' }).then(res => { e.waitUntil(put(ASSETS, url.href, res.clone())); return res; })));
    return;
  }

  // models, decoder, pictures, catalogs, fonts: the kept copy at once (refreshed in the background when online)
  if (fonts || /^\/(models|draco|thumbs)\//.test(url.pathname) || url.pathname === '/theme.js' || /\.(png|svg|jpg|webmanifest)$/.test(url.pathname)) {
    e.respondWith((async () => {
      const hit = await fromCache(req);
      const net = fetch(req).then(async res => { if (res.ok) await put(FILES, req, res.clone()); return res; });
      if (hit) { e.waitUntil(net.catch(() => {})); return hit; }
      return net;
    })());
  }
});

self.addEventListener('message', e => { if (e.data === 'version') e.source?.postMessage({ version: VERSION }); });
