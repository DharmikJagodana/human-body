// After a new deploy, a page that was opened earlier still asks for the old build's code files,
// which no longer exist. Loading them fails, and without help the page silently stays where it was.
// When that happens, reload once: the address is already the new one, so the user lands where they meant to go.
const KEY = 'hb:stale-reload', RESUME = 'hb:resume';
let where = null;   // what to come back to after the reload (the module that knows sets it)

/** Remember a small state (e.g. the tour stop) to restore after a reload for the new build. */
export function rememberPlace(state) { where = state; }
/** The state saved for this address before the reload, once. */
export function takePlace() {
  try {
    const v = JSON.parse(sessionStorage.getItem(RESUME) || 'null'); sessionStorage.removeItem(RESUME);
    return v && v.path === location.pathname ? v.state : null;
  } catch { return null; }
}

export const isStale = e => /dynamically imported module|importing a module script failed|error loading dynamically imported|unable to preload/i.test(String(e?.message || e));

/** Reload for the new build, at most once every 20 s (so a real outage can't loop). Returns whether it reloads. */
export function reloadForNewBuild() {
  let last = 0;
  try { last = +sessionStorage.getItem(KEY) || 0; } catch {}
  if (Date.now() - last < 20000) return false;
  try {
    sessionStorage.setItem(KEY, String(Date.now()));
    if (where) sessionStorage.setItem(RESUME, JSON.stringify({ path: location.pathname, state: where }));
  } catch {}
  location.reload();
  return true;
}

// Vite reports a failed preload of a lazy chunk's CSS or dependencies with this event.
addEventListener('vite:preloadError', e => { if (reloadForNewBuild()) e.preventDefault(); });
