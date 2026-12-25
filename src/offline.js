// Using the explorer without internet (the service worker is src/sw.js): saving a lesson or the whole site into the
// "hb-saved" cache, how much is kept, removing it, and installing the site as an app. Loaded only where it is used:
// the /offline/ page (src/modules/pages.js) and a lesson's start page (src/modules/lessons.js).
import { READY } from './lessons/ready.js';
import { TERMS } from './glossary.js';
import { t, num, getLang } from './i18n/index.js';
import { href } from './router.js';
import { loadCatalog, DEFAULT_SYSTEMS } from './data.js';

const SAVED = 'hb-saved';
export const supported = () => 'serviceWorker' in navigator && 'caches' in window;
const mb = bytes => num(bytes / 1e6, { maximumFractionDigits: bytes < 1e7 ? 1 : 0 });
let manifestP = null;
const manifest = () => (manifestP ||= fetch('/offline.json', { cache: 'no-cache' }).then(r => (r.ok ? r.json() : null)).catch(() => (manifestP = null)));

/** The files one model needs: its own, or the body's systems; a scanned organ also shows the body around it. */
function modelFiles(it, anatomy) {
  if (!it) return [];
  if (it.level === 'body') return (anatomy?.systems || []).filter(s => DEFAULT_SYSTEMS.includes(s.id)).map(s => '/models/' + s.file);
  const out = it.file ? ['/models/' + it.file] : [];
  if (it.level === 'organ' && it.min) out.push('/models/anat_skin_lo.glb', '/models/anat_skeleton_lo.glb', '/models/catalog_parts.json');
  return out;
}
/** Everything the app itself needs in the reader's language (code, text, decoder, catalogs). */
async function appFiles(m) {
  const lang = getLang();
  return [...m.core.map(f => f.u), (m.locales[lang] || {}).u, ...Object.keys(m.files).filter(f => /^\/(draco\/|models\/catalog_|thumbs\/index)/.test(f)),
    href('home'), href('offline'), '/offline.json'].filter(Boolean);
}
/** The files to save for a lesson (its stops: [{ i: id }]), or for the whole site when stops is null. */
export async function plan(stops) {
  const m = await manifest(); if (!m) return null;
  const { items, order, anatomy } = await loadCatalog();
  let urls = await appFiles(m);
  if (stops) {
    urls.push(href('lesson'), location.pathname);   // a ready-made lesson has its own page
    for (const s of stops) urls.push(href('explore', s.i), ...modelFiles(items[s.i], anatomy), `/thumbs/${s.i}.jpg`);
  } else {
    urls.push(...Object.keys(m.files).filter(f => f.startsWith('/models/') || f.startsWith('/thumbs/')));
    urls.push(href('tours'), href('library'), href('glossary'), href('lessons'), href('lesson'), href('systems'), href('elements'), ...order.map(k => href('explore', k)),
      ...READY.map(R => href('lessons', R.id)), ...TERMS.map(([id]) => href('glossary', id)));
  }
  urls = [...new Set(urls)].filter(u => !u.startsWith('/thumbs/') || m.files[u] !== undefined);
  const sizes = Object.fromEntries([...m.core, ...Object.values(m.locales)].map(f => [f.u, f.s]));
  const bytes = urls.reduce((a, u) => a + (m.files[u] ?? sizes[u] ?? 40000), 0);
  return { urls, bytes };
}
/** Saves the planned files; onProgress(0..1). Resolves to the number of files that could not be fetched. */
export async function save(p, onProgress = () => {}) {
  navigator.storage?.persist?.().catch(() => {});   // ask the browser not to clear them when space runs low
  const c = await caches.open(SAVED), m = await manifest();
  let done = 0, failed = 0, i = 0;
  const weight = u => m?.files[u] ?? 40000;
  const total = p.urls.reduce((a, u) => a + weight(u), 0) || 1;
  const worker = async () => {
    while (i < p.urls.length) {
      const u = p.urls[i++];
      try {
        const res = await fetch(u, { cache: 'no-cache' });
        if (!res.ok) throw new Error(res.status);
        await c.put(u, res);
      } catch { failed++; }
      done += weight(u); onProgress(done / total);
    }
  };
  await Promise.all([1, 2, 3, 4].map(worker));
  return failed;
}
/** Whether every planned file is already kept. */
export async function isSaved(p) {
  if (!p || !('caches' in window)) return false;
  for (const u of p.urls) if (!(await caches.match(u, { ignoreSearch: true, ignoreVary: true }))) return false;
  return true;
}
export async function usedBytes() { try { return (await navigator.storage.estimate()).usage || 0; } catch { return 0; } }
export async function clear() { for (const n of ['hb-saved', 'hb-files', 'hb-pages']) await caches.delete(n); }

// ---------------------------------------------------------------- the controls
const el = (tag, cls = '', txt = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt) e.textContent = txt; return e; };
const button = (txt, cls = 'btn primary') => { const b = el('button', cls, txt); b.type = 'button'; return b; };

/** A "save for offline" button with its progress and result; stops = a lesson's stops, or null for the whole site. */
export function saveButton(stops) {
  const box = el('div', 'off-save'), msg = el('p', 'off-msg'); msg.setAttribute('role', 'status');
  if (!supported()) { msg.textContent = t('offline.unsupported'); box.append(msg); return box; }
  const btn = button(stops ? t('offline.save_lesson') : t('offline.save_site', { mb: '…' }), stops ? 'btn ghost' : 'btn primary');
  const bar = el('progress', 'off-bar'); bar.max = 1; bar.value = 0; bar.hidden = true;
  box.append(btn, bar, msg);
  plan(stops).then(async p => {
    if (!p) return;
    if (!stops) btn.textContent = t('offline.save_site', { mb: mb(p.bytes) });
    if (await isSaved(p)) msg.textContent = t(stops ? 'offline.saved_lesson' : 'offline.saved_site');
    btn.onclick = async () => {
      btn.disabled = true; bar.hidden = false; bar.value = 0;
      const failed = await save(p, f => { bar.value = f; msg.textContent = t('offline.saving', { pct: num(f, { style: 'percent' }) }); });
      bar.hidden = true; btn.disabled = false;
      msg.textContent = failed ? t('offline.failed', { n: num(failed) }) : t(stops ? 'offline.saved_lesson' : 'offline.saved_site');
      box.dispatchEvent(new CustomEvent('hb:saved', { bubbles: true }));
    };
  });
  return box;
}

/** The /offline/ page's controls: install, save everything, what is kept, remove. */
export function panel() {
  const wrap = el('section', 'off-panel');
  // installing
  const inst = el('div', 'off-install');
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone) inst.append(el('p', 'off-msg', t('offline.installed')));
  else if (window.__hbInstall) {
    const b = button(t('offline.install_btn'));
    b.onclick = async () => { const ev = window.__hbInstall; window.__hbInstall = null; ev.prompt(); const r = await ev.userChoice.catch(() => null); if (r?.outcome === 'accepted') { b.remove(); inst.append(el('p', 'off-msg', t('offline.installed'))); } };
    inst.append(b);
  }
  wrap.append(inst, saveButton(null));
  // what is kept
  const used = el('p', 'off-used'), clr = button(t('offline.clear'), 'btn ghost');
  const refresh = async () => { const b = await usedBytes(); used.textContent = t('offline.used', { mb: mb(b) }); clr.hidden = b < 1e5; };
  clr.onclick = async () => { if (!confirm(t('offline.clear_confirm'))) return; await clear(); await refresh(); used.textContent += ' · ' + t('offline.cleared'); };
  wrap.addEventListener('hb:saved', refresh);
  refresh();
  wrap.append(used, clr);
  return wrap;
}
