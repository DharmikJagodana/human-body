// Sets the colour theme before the page is drawn, so it never flashes the wrong one:
// the reader's own choice if they made one, otherwise their system setting.
(function () {
  var t = null;
  try { t = localStorage.getItem('theme'); } catch (e) {}
  if (t !== 'light' && t !== 'dark') t = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  var m = document.querySelector('meta[name=theme-color]');
  if (m) m.content = t === 'light' ? '#f2f1f8' : '#100e22';
})();
