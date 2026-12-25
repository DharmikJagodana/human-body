// Sets the colour theme and text size before the page is drawn, so it never flashes the wrong one:
// the reader's own choice if they made one, otherwise their system setting.
(function () {
  var t = null;
  try { t = localStorage.getItem('theme'); } catch (e) {}
  if (t !== 'light' && t !== 'dark') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  var m = document.querySelector('meta[name=theme-color]');
  if (m) m.content = t === 'light' ? '#f2f1f8' : '#100e22';
  var ts = null;   // text size, the reader's choice (normal when unset)
  try { ts = localStorage.getItem('hb:ts'); } catch (e) {}
  if (ts === 'l' || ts === 'xl') document.documentElement.dataset.ts = ts;
  // the first-visit card on a 3D page (built into the page) shows until the reader closes it once
  var seen = null;
  try { seen = localStorage.getItem('hb:hint'); } catch (e) { seen = '1'; }
  if (!seen) document.documentElement.dataset.hint = '1';
  // the web fonts are added from here, so the page is drawn at once in the fallback font instead of waiting for them
  var f = document.createElement('link');
  f.rel = 'stylesheet';
  f.href = 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible+Next:wght@400;500;700&family=IBM+Plex+Mono:wght@400;500&family=Young+Serif&display=swap';
  document.head.appendChild(f);
})();
