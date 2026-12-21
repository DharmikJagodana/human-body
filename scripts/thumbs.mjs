// Unpacks the preview renders (public/models/thumbs.json, written by blender/render_thumbs.py as base64) into
// public/thumbs/<id>.jpg plus public/thumbs/index.json (the ids). The site loads each picture only where it is
// shown instead of 750 KB of base64 on every page. Runs before `npm run dev` and `npm run build`.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const src = join(ROOT, 'public/models/thumbs.json'), out = join(ROOT, 'public/thumbs');
if (!existsSync(src)) { console.log('thumbs: no public/models/thumbs.json'); process.exit(0); }

// drops JPEG comment and EXIF segments (Blender writes its file name, scene and camera there)
export function stripJpeg(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const keep = [buf.subarray(0, 2)];
  let i = 2;
  while (i < buf.length && buf[i] === 0xff && buf[i + 1] !== 0xda) {
    const len = buf.readUInt16BE(i + 2), m = buf[i + 1];
    if (m !== 0xfe && m !== 0xe1) keep.push(buf.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  keep.push(buf.subarray(i));
  return Buffer.concat(keep);
}

mkdirSync(out, { recursive: true });
const ids = [];
for (const [id, uri] of Object.entries(JSON.parse(readFileSync(src, 'utf8')))) {
  const m = uri.match(/^data:image\/jpeg;base64,(.+)$/);
  if (!m) continue;
  writeFileSync(join(out, id + '.jpg'), stripJpeg(Buffer.from(m[1], 'base64')));
  ids.push(id);
}
writeFileSync(join(out, 'index.json'), JSON.stringify(ids) + '\n');
console.log(`thumbs: ${ids.length} pictures in public/thumbs/`);
