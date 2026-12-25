// Save a picture of the 3D view in Full HD or 4K, for slides, notes and posters. The scene is drawn again off screen at
// that size (stage.renderAt), then the labels and a credit line are drawn on top, the same in every language.
// Loaded on the first click of the camera button (src/modules/explore.js).
import { t, N_, getLang } from './i18n/index.js';

const SIZES = [
  { id: 'hd', name: N_('snap.full_hd'), w: 1920, h: 1080 },
  { id: '4k', name: N_('snap.uhd'), w: 3840, h: 2160 },
];
const DOMAIN = 'human-body.dharmikjagodana.com';   // i18n-ignore: the site's address

const css = (el, p) => getComputedStyle(el).getPropertyValue(p).trim();
const frame = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));

/** The page's own stage backdrop (style.css .stage): a soft radial glow, light or dark with the theme. */
function backdrop(g, w, h) {
  const root = document.documentElement;
  g.fillStyle = css(root, '--night'); g.fillRect(0, 0, w, h);
  g.save();
  g.translate(w * 0.55, h * 0.45); g.scale(w * 0.7, h * 0.6);
  const rg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
  rg.addColorStop(0, css(root, '--stage-1')); rg.addColorStop(0.45, css(root, '--stage-2')); rg.addColorStop(0.8, css(root, '--night'));
  g.fillStyle = rg; g.fillRect(-2, -2, 4, 4);
  g.restore();
}

function pill(g, x, y, w, h) {
  const r = h / 2;
  g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath();
}

/** Labels as the view shows them: a dot on the part and its name in a pill, flipped to the left near the right edge,
 *  and left out where one would cover another. */
function drawLabels(g, labels, w, h, u) {
  const placed = [], fs = 22 * u, ph = 36 * u, pad = 13 * u, dot = 5.5 * u, rtl = document.dir === 'rtl';
  for (const L of labels) {
    const span = L.el.querySelector('span') || L.el, i = L.el.querySelector('i');
    g.font = `${L.pick ? 700 : 500} ${fs}px ${getComputedStyle(span).fontFamily}`;
    g.direction = rtl ? 'rtl' : 'ltr';
    const tw = g.measureText(L.text).width, bw = tw + pad * 2, gap = 9 * u;
    // the name goes after the dot in reading order (left of it in Arabic, Urdu, Persian), the other side if it runs out of room
    const right = rtl ? L.x - gap - bw < 24 * u && L.x + gap + bw < w - 24 * u : !(L.x + gap + bw > w - 24 * u && L.x - gap - bw > 24 * u);
    const flip = !right;
    const x0 = flip ? L.x - gap - bw : L.x + gap, y0 = L.y - ph / 2;
    if (!L.pick && placed.some(p => x0 < p[0] + p[2] && p[0] < x0 + bw && y0 < p[1] + p[3] && p[1] < y0 + ph)) continue;
    placed.push([x0, y0, bw, ph]);
    const sp = getComputedStyle(span);
    g.fillStyle = sp.backgroundColor; pill(g, x0, y0, bw, ph); g.fill();
    g.lineWidth = Math.max(1, 1.5 * u); g.strokeStyle = sp.borderTopColor; g.stroke();
    g.fillStyle = sp.color; g.textBaseline = 'middle'; g.textAlign = 'center';
    g.fillText(L.text, x0 + bw / 2, L.y + u);
    const dc = i ? getComputedStyle(i).backgroundColor : sp.color;
    g.beginPath(); g.arc(L.x, L.y, dot * 1.9, 0, Math.PI * 2); g.globalAlpha = 0.22; g.fillStyle = dc; g.fill();
    g.globalAlpha = 1; g.beginPath(); g.arc(L.x, L.y, dot, 0, Math.PI * 2); g.fill();
  }
}

/** Bottom corner: what it shows, where it is from and the licence, so the picture can be used anywhere. */
function drawCredit(g, w, h, u, title, source) {
  const root = document.documentElement, rtl = document.dir === 'rtl', body = getComputedStyle(document.body).fontFamily;
  const line2 = [t('common.human_body_explorer'), DOMAIN, 'CC BY 4.0', source].filter(Boolean).join(' · ');   // i18n-ignore: the licence's name
  g.direction = rtl ? 'rtl' : 'ltr'; g.textBaseline = 'alphabetic'; g.textAlign = rtl ? 'right' : 'left';
  const f1 = `600 ${30 * u}px ${body}`, f2 = `400 ${19 * u}px ${body}`;
  g.font = f1; const w1 = g.measureText(title).width; g.font = f2; const w2 = g.measureText(line2).width;
  const m = 36 * u, pad = 18 * u, bw = Math.max(w1, w2) + pad * 2, bh = 92 * u;
  const x0 = rtl ? w - m - bw : m, y0 = h - m - bh;
  g.fillStyle = `rgb(${css(root, '--night-c')} / 0.82)`; g.beginPath(); g.roundRect(x0, y0, bw, bh, 14 * u); g.fill();
  const tx = rtl ? x0 + bw - pad : x0 + pad;
  g.fillStyle = css(root, '--glass') || css(root, '--text'); g.font = f1; g.fillText(title, tx, y0 + 42 * u);
  g.globalAlpha = 0.78; g.font = f2; g.fillText(line2, tx, y0 + 74 * u); g.globalAlpha = 1;
}

async function make(ctx, size, opts) {
  await document.fonts?.ready;
  let shot, used = size;
  try { shot = ctx.renderAt(size.w, size.h); }
  catch (e) {
    if (e.message !== 'too-big' || size.id === 'hd') throw e;
    used = SIZES[0]; shot = ctx.renderAt(used.w, used.h);   // this device cannot draw 4K: Full HD instead
  }
  const { w, h } = used, u = h / 1080;
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const g = out.getContext('2d');
  if (!opts.clear) backdrop(g, w, h);
  g.drawImage(shot.canvas, 0, 0);
  if (opts.labels) drawLabels(g, shot.labels, w, h, u);
  drawCredit(g, w, h, u, opts.title, opts.source);
  const type = opts.clear ? 'image/png' : 'image/jpeg';
  const blob = await new Promise(r => out.toBlob(r, type, 0.92));
  return { blob, used, name: `${opts.slug}-${used.id}.${opts.clear ? 'png' : 'jpg'}` };
}

async function deliver(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {   // a phone: the share sheet saves it to Photos
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  return true;
}

let menu = null;
/** Opens (or closes) the menu by the camera button. getInfo() gives { title, slug, source, labelsOn } for the view now. */
export function openSnapshot(ctx, btn, getInfo) {
  const info = getInfo();
  if (menu) { closeSnapshot(); return; }
  const fmt = n => new Intl.NumberFormat(getLang()).format(n);
  menu = document.createElement('div');
  menu.className = 'snap-menu'; menu.setAttribute('role', 'dialog'); menu.setAttribute('aria-label', t('snap.title'));
  const h = document.createElement('h2'); h.textContent = t('snap.title');
  const note = document.createElement('p'); note.className = 'snap-note'; note.textContent = t('snap.note');
  const row = document.createElement('div'); row.className = 'snap-sizes';
  const opt = (text, on) => {
    const l = document.createElement('label'), c = document.createElement('input');
    c.type = 'checkbox'; c.checked = on; l.append(c, ' ' + text); return [l, c];
  };
  const [lbl, cLabels] = opt(t('snap.labels'), info.labelsOn);
  const [clr, cClear] = opt(t('snap.clear'), false);
  const msg = document.createElement('p'); msg.className = 'snap-msg'; msg.setAttribute('role', 'status');
  const buttons = SIZES.map(s => {
    const b = document.createElement('button'); b.type = 'button';
    const name = document.createElement('b'); name.textContent = t(s.name);
    const dim = document.createElement('span'); dim.textContent = `${fmt(s.w)} × ${fmt(s.h)}`; dim.dir = 'ltr';
    b.append(name, dim);
    b.onclick = async () => {
      buttons.forEach(x => { x.disabled = true; });
      msg.textContent = t('snap.making');
      await frame();   // the message shows before the heavy drawing
      try {
        const now = getInfo();   // the view may have moved on since the menu opened
        const r = await make(ctx, s, { labels: cLabels.checked, clear: cClear.checked, title: now.title, slug: now.slug, source: now.source });
        const mb = new Intl.NumberFormat(getLang(), { maximumFractionDigits: 1 }).format(r.blob.size / 1048576);
        const ok = await deliver(r.blob, r.name);
        msg.textContent = !ok ? '' : r.used !== s ? t('snap.too_big', { name: r.name }) : t('snap.saved', { name: r.name, mb });
      } catch (e) {
        console.error(e);
        msg.textContent = t('snap.failed');
      }
      buttons.forEach(x => { x.disabled = false; });
    };
    return b;
  });
  row.append(...buttons);
  const x = document.createElement('button'); x.type = 'button'; x.className = 'snap-x'; x.setAttribute('aria-label', t('app.close')); x.textContent = '×';   // i18n-ignore: a close sign
  x.onclick = close;
  menu.append(x, h, note, row, lbl, clr, msg);
  document.getElementById('stage').append(menu);
  btn.setAttribute('aria-expanded', 'true');
  buttons[0].focus();
  const onKey = e => { if (e.key === 'Escape') { close(); btn.focus(); } };
  const onDown = e => { if (!menu.contains(e.target) && !btn.contains(e.target)) close(); };
  addEventListener('keydown', onKey); addEventListener('pointerdown', onDown, true);
  function close() {
    menu?.remove(); menu = null; btn.setAttribute('aria-expanded', 'false');
    removeEventListener('keydown', onKey); removeEventListener('pointerdown', onDown, true);
  }
  openSnapshot.close = close;
}
export function closeSnapshot() { openSnapshot.close?.(); }
