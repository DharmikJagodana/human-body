import { defineConfig } from 'vite';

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

export default defineConfig({
  base: '/',
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  server: { port: 5173 },
  plugins: [prefetchList()],
});
