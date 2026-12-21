// Copy three's Draco decoder (wasm + js fallback) into public/draco/ so the site serves it itself.
import { cpSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const src = new URL('../node_modules/three/examples/jsm/libs/draco/gltf/', import.meta.url).pathname;
const out = new URL('../public/draco/', import.meta.url).pathname;
mkdirSync(out, { recursive: true });
for (const f of ['draco_decoder.js', 'draco_decoder.wasm', 'draco_wasm_wrapper.js']) cpSync(join(src, f), join(out, f));
console.log('draco decoder copied to public/draco/');
