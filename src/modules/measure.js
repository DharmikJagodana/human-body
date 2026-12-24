// Real sizes in the 3D view: a scale bar that follows the zoom, a two-point measuring tool, and the real size of a
// part. The whole body and its organs are BodyParts3D scans kept in metres, and molecules come from PDB atoms with an
// exact scale, so their sizes are true; cells, tissues and atoms are built at a typical size, so theirs are marked ≈.
import * as THREE from 'three';
import { t, num } from '../i18n/index.js';
import { ltr } from '../data.js';

/** Metres per unit of the loaded model's own space, and whether that is exact. Call before the model is resized. */
export function realScale(it, obj, scanned) {
  if (scanned) return { mpu: 1, exact: true };
  if (it.units_per_nm) return { mpu: 1e-9 / it.units_per_nm, exact: true };
  const s = new THREE.Box3().setFromObject(obj).getSize(new THREE.Vector3());
  const big = Math.max(s.x, s.y, s.z, 1e-9);
  return { mpu: (it.scale_m || 1) / big, exact: false };
}

const UNITS = [[1, 'm'], [1e-2, 'cm'], [1e-3, 'mm'], [1e-6, 'µm'], [1e-9, 'nm'], [1e-12, 'pm']];   // i18n-ignore: SI unit symbols
/** A length in the unit that reads best: 11.2 cm, 4.5 mm, 7.8 µm. */
export function lengthText(m, digits = 3) {
  const [f, u] = UNITS.find(([f]) => m >= f * 0.999) || UNITS[UNITS.length - 1];
  const v = m / f;
  return ltr(num(+v.toPrecision(digits), { maximumFractionDigits: v < 10 ? 1 : 0 }) + ' ' + u);
}

// ---------- scale bar
let bar = null, shown = '';
const _s = new THREE.Vector3();
/** Draw the bar for this frame: the longest 1, 2 or 5 × 10ⁿ that fits in ~110 px at the point the camera looks at. */
export function updateScaleBar(ctx, obj, scale) {
  bar ||= document.getElementById('scalebar');
  if (!bar) return;
  if (!obj || !scale) { if (!bar.hidden) { bar.hidden = true; shown = ''; } return; }
  const cam = ctx.camera, h = ctx.renderer.domElement.clientHeight;
  if (!h || !cam.isPerspectiveCamera) return;
  const d = cam.position.distanceTo(ctx.orbit.target);
  const worldPerPx = (2 * d * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2)) / cam.zoom / h;
  const mPerPx = worldPerPx * scale.mpu / obj.getWorldScale(_s).x;
  if (!isFinite(mPerPx) || mPerPx <= 0) return;
  const want = mPerPx * 110, p = 10 ** Math.floor(Math.log10(want)), n = [5, 2, 1].find(k => k * p <= want) * p;
  const label = (scale.exact ? '' : '≈ ') + lengthText(n, 1);
  bar.hidden = false;
  bar.style.setProperty('--w', (n / mPerPx).toFixed(1) + 'px');
  if (label !== shown) {
    shown = label;
    bar.querySelector('span').textContent = label;
    bar.setAttribute('aria-label', t('measure.scale_bar', { len: label }));
  }
}

// ---------- measuring: two clicks on the model, the straight-line distance between them
export function makeMeasure(ctx, obj, scale) {
  const pts = [], group = new THREE.Group(); group.name = 'measure'; group.userData.keep = true;
  obj.add(group);
  let L = null, line = null;
  const dotMat = new THREE.MeshBasicMaterial({ color: 0xff3d71, depthTest: false, transparent: true });
  const dot = new THREE.SphereGeometry(1, 16, 12), rod = new THREE.CylinderGeometry(0.4, 0.4, 1, 8, 1, true).translate(0, 0.5, 0);
  const clear = () => { group.clear(); pts.length = 0; line = null; if (L) { L.el.remove(); L.gone = true; L = null; } };
  const dotSize = () => {   // ~5 px on screen, in the model's own units
    const d = ctx.camera.position.distanceTo(ctx.orbit.target), h = ctx.renderer.domElement.clientHeight || 800;
    return (2 * d * Math.tan(THREE.MathUtils.degToRad(ctx.camera.fov) / 2) / h) * 5 / obj.getWorldScale(_s).x;
  };
  return {
    /** A point hit on the model (world space). Returns the text to announce. */
    add(world) {
      if (pts.length === 2) clear();
      const p = obj.worldToLocal(world.clone()); pts.push(p);
      const m = new THREE.Mesh(dot, dotMat); m.position.copy(p); m.scale.setScalar(dotSize()); m.renderOrder = 30; m.raycast = () => {};
      group.add(m);
      if (pts.length < 2) return t('measure.first_point');
      line = new THREE.Mesh(rod, dotMat); line.renderOrder = 30; line.raycast = () => {};   // a rod, so it shows at any zoom
      line.position.copy(pts[0]); line.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pts[1].clone().sub(pts[0]).normalize());
      group.add(line); this.update();
      const len = pts[0].distanceTo(pts[1]) * scale.mpu, text = (scale.exact ? '' : '≈ ') + lengthText(len);
      L = ctx.label(text, pts[0].clone().lerp(pts[1], 0.5), obj, { cls: 'measure' });
      return t('measure.distance', { len: text });
    },
    /** Keep the dots a steady size on screen as the view zooms. */
    update() {
      if (!group.children.length) return;
      const s = dotSize();
      for (const m of group.children) if (m !== line) m.scale.setScalar(s);
      if (line) line.scale.set(s, pts[0].distanceTo(pts[1]), s);
    },
    clear,
    dispose() { clear(); group.removeFromParent(); dot.dispose(); rod.dispose(); dotMat.dispose(); },
    get count() { return pts.length; },
    /** The two points in the model's own space, for a shared link; null until both are set. */
    get points() { return pts.length === 2 ? pts.map(p => p.toArray()) : null; },
  };
}

// ---------- the real size of a part: its length, width and depth along its own axes (not the screen's)
const _v = new THREE.Vector3();
export function partSize(meshes, obj, scale) {
  obj.updateWorldMatrix(true, true);
  const inv = obj.matrixWorld.clone().invert(), P = [];
  for (const m of meshes) {
    const pos = m.geometry?.attributes.position; if (!pos) continue;
    const M = inv.clone().multiply(m.matrixWorld), every = Math.max(1, Math.floor(pos.count / 6000));
    for (let i = 0; i < pos.count; i += every) P.push(_v.fromBufferAttribute(pos, i).applyMatrix4(M).clone());
  }
  if (P.length < 4) return null;
  const c = new THREE.Vector3(); P.forEach(p => c.add(p)); c.divideScalar(P.length);
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const p of P) { const d = [p.x - c.x, p.y - c.y, p.z - c.z]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += d[i] * d[j]; }
  const axes = eigenvectors(C);
  const dims = axes.map(a => { let lo = Infinity, hi = -Infinity; for (const p of P) { const s = (p.x - c.x) * a[0] + (p.y - c.y) * a[1] + (p.z - c.z) * a[2]; if (s < lo) lo = s; if (s > hi) hi = s; } return (hi - lo) * scale.mpu; });
  return dims.sort((a, b) => b - a);
}
/** Eigenvectors of a symmetric 3×3 matrix (Jacobi rotations). */
function eigenvectors(A) {
  const a = A.map(r => r.slice()), v = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 30; sweep++) {
    let off = 0; for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) off += a[i][j] ** 2;
    if (off < 1e-20) break;
    for (let p = 0; p < 2; p++) for (let q = p + 1; q < 3; q++) {
      if (Math.abs(a[p][q]) < 1e-30) continue;
      const th = (a[q][q] - a[p][p]) / (2 * a[p][q]), tt = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const cs = 1 / Math.sqrt(tt * tt + 1), sn = tt * cs;
      for (let k = 0; k < 3; k++) { const x = a[k][p], y = a[k][q]; a[k][p] = cs * x - sn * y; a[k][q] = sn * x + cs * y; }
      for (let k = 0; k < 3; k++) { const x = a[p][k], y = a[q][k]; a[p][k] = cs * x - sn * y; a[q][k] = sn * x + cs * y; }
      for (let k = 0; k < 3; k++) { const x = v[k][p], y = v[k][q]; v[k][p] = cs * x - sn * y; v[k][q] = sn * x + cs * y; }
    }
  }
  return [0, 1, 2].map(j => [v[0][j], v[1][j], v[2][j]]);
}

/** Typical adult size of a part, for comparing with this one body: the longest dimension, in cm (textbook ranges). */
const TYPICAL = [
  [/^(left|right) kidney$/i, 10, 12.5],
  [/^liver\b/i, 20, 22.5],
  [/^spleen$/i, 10, 13],
  [/^pancreas$/i, 12, 15],
  [/^gallbladder$/i, 7, 10],
  [/^trachea$/i, 10, 12],
  [/^(left|right) femur$/i, 43, 48],
  [/^(left|right) tibia$/i, 35, 40],
  [/^(left|right) fibula$/i, 34, 39],
  [/^(left|right) humerus$/i, 30, 34],
  [/^(left|right) radius$/i, 23, 26],
  [/^(left|right) ulna$/i, 25, 28],
  [/^(left|right) clavicle$/i, 13, 16],
  [/^sternum$/i, 15, 19],
  [/^esophagus$/i, 23, 27],
  [/^urinary bladder$/i, 5, 12],
];
export function typical(label) { const r = TYPICAL.find(([re]) => re.test(label)); return r ? [r[1], r[2]] : null; }

/** The size line shown with a part: "11.2 × 5.8 × 4.1 cm in this body · typical adult 10–12.5 cm long". */
export function sizeLine(dims, scale, label, level) {
  if (!dims) return '';
  const [f, u] = UNITS.find(([f]) => dims[0] >= f * 0.999) || UNITS[UNITS.length - 1];
  const d = ltr(dims.map(x => num(+(x / f).toPrecision(3), { maximumFractionDigits: x / f < 10 ? 1 : 0 })).join(' × ') + ' ' + u);
  const parts = [t(level === 'molecule' ? 'measure.size_molecule' : scale.exact ? 'measure.size_this_body' : 'measure.size_about', { dims: d })];
  const ty = scale.exact && typical(label);
  if (ty) parts.push(t('measure.typical_adult', { lo: num(ty[0]), hi: num(ty[1]) }).replace(/[\d٠-٩][\d٠-٩.,٫]*\s*[–-]\s*[\d٠-٩][\d٠-٩.,٫]*\s*cm/, ltr));   // the range reads left to right in Arabic too
  return parts.join(' · ');
}
