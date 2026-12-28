// The site verifier must catch each way a page's URL, canonical, hreflang or language can break.
// Needs a build with the fixture language first:  node scripts/i18n.mjs --fixture en-xa && npm run build
// (CI does this in the "languages" job.)  Each case copies dist/, breaks one thing, and expects the verifier to fail.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const ROOT = new URL('..', import.meta.url).pathname, DIST = join(ROOT, 'dist');
const ready = existsSync(join(DIST, 'en-xa/explore/heart/index.html'));
const verify = dir => spawnSync('node', [join(ROOT, 'scripts/verify-site.mjs'), '--fixture', 'en-xa'], { env: { ...process.env, HB_DIST: dir }, encoding: 'utf8' });

function broken(edit) {
  const dir = mkdtempSync(join(tmpdir(), 'hb-dist-'));
  cpSync(DIST, dir, { recursive: true, filter: s => !/\/(models|draco|assets|thumbs)(\/|$)/.test(s.slice(DIST.length)) || s === DIST });
  // keep og:image targets the verifier checks
  cpSync(join(DIST, 'thumbs'), join(dir, 'thumbs'), { recursive: true });
  edit(dir);
  const r = verify(dir); rmSync(dir, { recursive: true, force: true });
  return r;
}
const sub = (dir, file, a, b) => { const f = join(dir, file); const s = readFileSync(f, 'utf8'); assert.ok(s.includes(a), `fixture text not found in ${file}: ${a}`); writeFileSync(f, s.replace(a, b)); };
const HEART = 'explore/heart/index.html', XA = 'en-xa/explore/heart/index.html', S = 'https://human-body.dharmikjagodana.com';

test('the fixture build passes', { skip: !ready && 'build with the fixture language first' }, () => {
  const r = verify(DIST); assert.equal(r.status, 0, r.stdout);
});

const cases = {
  'canonical points elsewhere': d => sub(d, HEART, `rel="canonical" href="${S}/explore/heart/"`, `rel="canonical" href="${S}/explore/lungs/"`),
  'canonical not absolute': d => sub(d, HEART, `rel="canonical" href="${S}/explore/heart/"`, `rel="canonical" href="/explore/heart/"`),
  'hreflang missing a language': d => sub(d, HEART, `<link rel="alternate" hreflang="en-xa" href="${S}/en-xa/explore/heart/">`, ''),
  'hreflang not reciprocal': d => sub(d, XA, `hreflang="en" href="${S}/explore/heart/"`, `hreflang="en" href="${S}/explore/lungs/"`),
  'x-default not English': d => sub(d, HEART, `hreflang="x-default" href="${S}/explore/heart/"`, `hreflang="x-default" href="${S}/en-xa/explore/heart/"`),
  'html lang wrong for the URL': d => sub(d, XA, '<html lang="en-xa"', '<html lang="en"'),
  'a language is missing a page': d => rmSync(join(d, 'en-xa/explore/heart'), { recursive: true }),
  'English left in a translated page': d => sub(d, XA, '<h1>⟦Heart⟧</h1>', '<h1>Heart</h1>'),
  'interface left in English': d => sub(d, XA, 'data-i18n="common.explore">⟦Explore⟧', 'data-i18n="common.explore">Explore'),
  'link leaves the language': d => sub(d, XA, 'href="/en-xa/explore/body/"', 'href="/explore/body/"'),
  'link to a missing page': d => sub(d, HEART, 'href="/explore/body/"', 'href="/explore/no-such-organ/"'),
  'duplicate title': d => sub(d, 'explore/lungs/index.html', /<title>[^<]*<\/title>/.exec(readFileSync(join(d, 'explore/lungs/index.html'), 'utf8'))[0], /<title>[^<]*<\/title>/.exec(readFileSync(join(d, HEART), 'utf8'))[0]),
  'duplicate meta description': d => sub(d, 'explore/lungs/index.html', /<meta name="description" content="[^"]*">/.exec(readFileSync(join(d, 'explore/lungs/index.html'), 'utf8'))[0], /<meta name="description" content="[^"]*">/.exec(readFileSync(join(d, HEART), 'utf8'))[0]),
  'sentence repeated on a page': d => sub(d, HEART, '<h1>Heart</h1>', '<h1>Heart</h1><p>The same long sentence is written here twice on purpose.</p><p>The same long sentence is written here twice on purpose.</p>'),
  'two sentences nearly the same': d => sub(d, HEART, '<h1>Heart</h1>', '<h1>Heart</h1><p>The right ventricle pumps blood to both lungs through the pulmonary artery.</p><p>The right ventricle pumps blood to the lungs through the pulmonary artery.</p>'),
  'same link twice in a section': d => sub(d, HEART, '<h2>', '<h2>Twice</h2><ul><li><a href="/explore/body/">a</a></li><li><a href="/explore/body/">b</a></li></ul><h2>'),
  'page missing from the sitemap': d => sub(d, 'sitemap-en.xml', `<loc>${S}/explore/heart/</loc>`, `<loc>${S}/explore/heart/?x</loc>`),
  'a language left out of the sitemap index': d => sub(d, 'sitemap.xml', `<sitemap><loc>${S}/sitemap-en.xml</loc>`, '<sitemap><loc>'),
  'a file too big for the host': d => writeFileSync(join(d, 'big.bin'), Buffer.alloc(26 * 1024 * 1024)),
  'no JSON-LD': d => sub(d, HEART, '<script type="application/ld+json">', '<script type="text/plain">'),
  'robots blocks the site': d => writeFileSync(join(d, 'robots.txt'), 'User-agent: *\nDisallow: /\n'),
};
for (const [name, edit] of Object.entries(cases)) {
  test(`catches: ${name}`, { skip: !ready && 'build with the fixture language first' }, () => {
    const r = broken(edit);
    assert.notEqual(r.status, 0, `verifier passed a broken site:\n${r.stdout}`);
  });
}
