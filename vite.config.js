import { defineConfig } from 'vite';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
const __dirname = new URL('.', import.meta.url).pathname;

/** Writes the files the 3D view needs (the engine and the explore screen, with what they import) into each page as
 *  <meta name="hb-prefetch">, so a text page can fetch them while idle without running them (src/app.js). */
function prefetchList() {
  return {
    name: 'hb-prefetch',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle }) {
        if (!bundle) return html;
        const chunks = Object.values(bundle).filter(c => c.type === 'chunk');
        const byFile = new Map(chunks.map(c => [c.fileName, c])), want = new Set();
        const add = f => { if (want.has(f) || !byFile.has(f)) return; want.add(f); for (const i of byFile.get(f).imports) add(i); };
        for (const c of chunks) if ((c.moduleIds || []).some(m => /src\/(stage|modules\/explore)\.js$/.test(m))) add(c.fileName);
        const entry = chunks.find(c => c.isEntry); if (entry) { want.delete(entry.fileName); for (const i of entry.imports) want.delete(i); }
        return html.replace('</head>', `  <meta name="hb-prefetch" content="${[...want].map(f => '/' + f).join(' ')}">\n</head>`);
      },
    },
  };
}

// The offline files (src/sw.js, src/offline.js): dist/sw.js with this build's version, and dist/offline.json listing
// the app's files (its entry, every other app file, each language's text on its own) and the size of every model,
// picture and decoder file, so the app can save a lesson or the whole site and say how much it will download.
function offlineFiles() {
  return {
    name: 'hb-offline',
    apply: 'build',
    generateBundle(_, bundle) {
      const out = Object.values(bundle), size = f => (f.type === 'chunk' ? Buffer.byteLength(f.code) : f.source.length);
      const item = f => ({ u: '/' + f.fileName, s: size(f) });
      const localeOf = c => c.type === 'chunk' && c.moduleIds.length === 1 && (c.moduleIds[0].match(/\/i18n\/locales\/([\w-]+)\.json$/) || [])[1];
      const entry = out.find(c => c.type === 'chunk' && c.isEntry);
      const entryFiles = new Set([entry.fileName, ...entry.imports, ...(entry.viteMetadata?.importedCss || [])]);
      const locales = {}, core = [];
      for (const f of out) {
        if (!/\.(js|css)$/.test(f.fileName)) continue;
        const l = localeOf(f);
        if (l) locales[l] = item(f); else core.push(item(f));
      }
      const files = {};
      const walk = (dir, rel) => { for (const n of readdirSync(dir)) { const p = join(dir, n), r = rel + '/' + n;
        if (statSync(p).isDirectory()) walk(p, r); else if (/^\/(models|draco|thumbs)\//.test(r) && n !== 'thumbs.json') files[r] = statSync(p).size; } };
      walk(join(__dirname, 'public'), '');
      const version = createHash('sha256').update(core.map(f => f.u).join() + Object.values(locales).map(f => f.u).join()).digest('hex').slice(0, 12);
      this.emitFile({ type: 'asset', fileName: 'offline.json', source: JSON.stringify({ version, entry: core.filter(f => entryFiles.has(f.u.slice(1))), core, locales, files }) });
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: readFileSync(join(__dirname, 'src/sw.js'), 'utf8').replace('__VERSION__', version) });
    },
  };
}

// virtual:term-names: every glossary word in every language, { atrium: { en: 'Atrium', hi: '…' } }, for a word's own
// page (src/pages.js); built from the locale files so it never goes out of step with them
function termNames() {
  const ID = 'virtual:term-names', RID = '\0' + ID, dir = join(__dirname, 'src/i18n/locales');
  return {
    name: 'hb-term-names',
    resolveId: id => (id === ID ? RID : null),
    load(id) {
      if (id !== RID) return null;
      const out = {};
      for (const f of readdirSync(dir).filter(n => n.endsWith('.json'))) {
        const lang = f.slice(0, -5), d = JSON.parse(readFileSync(join(dir, f), 'utf8'));
        this.addWatchFile(join(dir, f));
        for (const [k, v] of Object.entries(d)) { const m = k.match(/^gloss\.(\w+)$/); if (m && v && !/_(def|forms)$|^(title|intro|kicker|see_3d|all_terms|footer_link)$/.test(m[1])) (out[m[1]] ||= {})[lang] = v; }
      }
      return 'export default ' + JSON.stringify(out);
    },
  };
}

export default defineConfig({
  base: '/',
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  server: { port: 5173 },
  plugins: [prefetchList(), offlineFiles(), termNames()],
});
