// A teacher's lesson, carried whole in its own link: /lesson/#<code>. Nothing is stored on a server.
// The code is the lesson as JSON, squeezed with deflate where the browser can, in URL-safe base64:
//   { v: 1, t: title, n: introduction, s: [{ i: model id, q: 'step=2&t=0.24&cam=…', n: note }] }
// A stop's q is the query of a share link (src/modules/explore.js, momentLink), so each stop opens exactly as shared.

export const LIMITS = { stops: 20, title: 90, intro: 600, note: 500 };
export const DRAFT_KEY = 'hb:lessonDraft';     // i18n-ignore: a storage key (the lesson being made, localStorage)
export const ACTIVE_KEY = 'hb:lesson';         // the lesson being followed, and its stop (sessionStorage)
export const SHARED_KEY = 'hb:shared';         // views recently shared with the Share button (localStorage)

const PARAM = { step: /^\d{1,2}$/, part: /^[\w.\-]{1,80}$/, t: /^\d(\.\d{1,4})?$/, cam: /^-?[\d.e+-]+(,-?[\d.e+-]+){5}$/i, m: /^-?[\d.e+-]+(,-?[\d.e+-]+){5}$/i };

/** Keeps only what a stop may carry: known keys with well-formed values. */
export function cleanQuery(q) {
  const out = new URLSearchParams();
  for (const [k, v] of new URLSearchParams(q || '')) if (PARAM[k]?.test(v)) out.set(k, v);
  return out.toString().replace(/%2C/g, ',');
}
const text = (s, n) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').slice(0, n);

/** A lesson made safe to show: lengths capped, unknown models and parameters dropped. */
export function cleanLesson(L, known = () => true) {
  return {
    v: 1, t: text(L?.t, LIMITS.title).trim(), n: text(L?.n, LIMITS.intro).trim(),
    s: (Array.isArray(L?.s) ? L.s : []).filter(s => s && typeof s.i === 'string' && known(s.i)).slice(0, LIMITS.stops)
      .map(s => ({ i: s.i, q: cleanQuery(s.q), n: text(s.n, LIMITS.note).trim() })),
  };
}

const b64 = bytes => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function squeeze(bytes, how) {
  const st = new Blob([bytes]).stream().pipeThrough(how === 'in' ? new CompressionStream('deflate-raw') : new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(st).arrayBuffer());
}
const canSqueeze = typeof CompressionStream === 'function' && typeof DecompressionStream === 'function';

/** The lesson as the part of its link after '#'. */
export async function encodeLesson(L) {
  const raw = new TextEncoder().encode(JSON.stringify(cleanLesson(L)));
  return canSqueeze ? '1' + b64(await squeeze(raw, 'in')) : '0' + b64(raw);
}
/** The lesson a link carries, or null when it is missing or broken. */
export async function decodeLesson(code, known) {
  try {
    const body = unb64(code.slice(1));
    const raw = code[0] === '1' ? await squeeze(body, 'out') : code[0] === '0' ? body : null;
    if (!raw) return null;
    const L = cleanLesson(JSON.parse(new TextDecoder().decode(raw)), known);
    return L.s.length ? L : null;
  } catch { return null; }
}

/** A share link (or any link to a model on this site) as a stop: { i, q }, or null. */
export function stopFromLink(link, unslug) {
  try {
    const u = new URL(String(link).trim(), location.origin);
    if (u.origin !== location.origin) return null;
    const m = u.pathname.match(/^(?:\/[a-z]{2,3}(?:-[a-z]+)?)?\/explore\/([\w-]+)\/?$/);
    return m ? { i: unslug(m[1]), q: cleanQuery(u.search) } : null;
  } catch { return null; }
}

/** What a stop shows besides the model, for the lists: { step, part, angle, measured, moment }. */
export function stopDetails(q) {
  const p = new URLSearchParams(q);
  return { step: +p.get('step') || 0, part: p.get('part') || '', angle: p.has('cam'), measured: p.has('m'), moment: p.has('t') };
}

export const store = {
  get(area, key, fallback) { try { const v = (area === 's' ? sessionStorage : localStorage).getItem(key); return v ? JSON.parse(v) : fallback; } catch { return fallback; } },
  set(area, key, v) { try { (area === 's' ? sessionStorage : localStorage).setItem(key, JSON.stringify(v)); } catch { /* private mode */ } },
  drop(area, key) { try { (area === 's' ? sessionStorage : localStorage).removeItem(key); } catch { /* private mode */ } },
};
