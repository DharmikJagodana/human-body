// Check that every model file referenced by the catalogs exists, and that ids are unique.
import { readFileSync, existsSync } from 'node:fs';

const dir = new URL('../public/models/', import.meta.url).pathname;
const read = f => JSON.parse(readFileSync(dir + f, 'utf8'));
const problems = [];
const ids = new Set();
const anat = read('catalog_anatomy.json');
for (const s of anat.systems) if (!existsSync(dir + s.file)) problems.push(`missing ${s.file}`);
for (const o of anat.organs) { if (!existsSync(dir + o.file)) problems.push(`missing ${o.file}`); ids.add(o.id); }
for (const c of ['catalog_cells.json', 'catalog_molecules.json']) {
  for (const it of read(c).items) {
    if (ids.has(it.id)) problems.push(`duplicate id ${it.id}`);
    ids.add(it.id);
    if (!existsSync(dir + it.file)) problems.push(`missing ${it.file}`);
  }
}
const thumbs = read('thumbs.json');
for (const id of ids) if (!thumbs[id]) console.warn(`no preview for ${id}`);
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`ok: ${ids.size} models`);
