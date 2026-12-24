// The process tool kit: everything the process modules use to move the real model parts.
// All geometry work happens in the "space" of the loaded model (the glTF scene), so the zoom transition and
// the view's own scaling never get in the way.
import * as THREE from 'three';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const clamp01 = x => Math.max(0, Math.min(1, x));
export const smooth = x => { x = clamp01(x); return x * x * (3 - 2 * x); };
/** 0 → 1 over [a, a+r], 1 until b, 1 → 0 over [b, b+r] (all in cycle fraction). */
export const window01 = (p, a, b, r = 0.03) => smooth((p - a) / r) * (1 - smooth((p - b) / r));
export const gauss = (x, mu, w) => Math.exp(-(((x - mu) / w) ** 2));
/** Piecewise-linear (smoothed) curve through [x, y] keys, x in [0, 1]; wraps for cyclic data. */
export function keys(pts, cyclic = true) {
  return x => {
    if (cyclic) x = ((x % 1) + 1) % 1;
    for (let i = 0; i < pts.length - 1; i++) {
      const [x0, y0] = pts[i], [x1, y1] = pts[i + 1];
      if (x >= x0 && x <= x1) return y0 + (y1 - y0) * smooth((x - x0) / (x1 - x0 || 1));
    }
    return pts.at(-1)[1];
  };
}
/** Catmull-Rom through cyclic keys: smoother, used for joint angles. */
export function spline(pts) {
  const n = pts.length;
  return x => {
    x = ((x % 1) + 1) % 1;
    let i = pts.findIndex((p, k) => k < n - 1 && x >= p[0] && x <= pts[k + 1][0]);
    if (i < 0) i = n - 2;
    const P = k => pts[((k % (n - 1)) + (n - 1)) % (n - 1)][1];
    const [x0] = pts[i], [x1] = pts[i + 1], t = (x - x0) / (x1 - x0 || 1);
    const p0 = P(i - 1), p1 = pts[i][1], p2 = pts[i + 1][1], p3 = P(i + 2);
    return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
  };
}
/** Deterministic random numbers, so a process looks the same every visit. */
export function rng(seed = 1) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// ------------------------------------------------------------------ matrices and points in model space
/** The matrix that takes an object's local coordinates into `space`. */
export function rel(o, space) {
  const m = new THREE.Matrix4();
  for (let x = o; x && x !== space; x = x.parent) { if (x.matrixAutoUpdate) x.updateMatrix(); m.premultiply(x.matrix); }
  return m;
}
/** Up to `max` vertex positions of a mesh, in model space. */
export function pointsOf(mesh, space, max = 4000) {
  const pos = mesh.geometry.attributes.position, m = rel(mesh, space), out = [];
  const step = Math.max(1, Math.floor(pos.count / max));
  for (let i = 0; i < pos.count; i += step) out.push(V().fromBufferAttribute(pos, i).applyMatrix4(m));
  return out;
}
export const centroid = pts => pts.reduce((a, p) => a.add(p), V()).multiplyScalar(1 / Math.max(1, pts.length));
export function bbox(pts) { const b = new THREE.Box3(); for (const p of pts) b.expandByPoint(p); return b; }
/** Principal axes: [{dir, var}] sorted by variance, largest first. */
export function pca(pts) {
  const c = centroid(pts); let xx = 0, xy = 0, xz = 0, yy = 0, yz = 0, zz = 0;
  for (const p of pts) { const x = p.x - c.x, y = p.y - c.y, z = p.z - c.z; xx += x * x; xy += x * y; xz += x * z; yy += y * y; yz += y * z; zz += z * z; }
  const M = [[xx, xy, xz], [xy, yy, yz], [xz, yz, zz]];
  // power iteration with deflation (3×3: plenty)
  const axes = []; let A = M.map(r => r.slice());
  for (let k = 0; k < 3; k++) {
    let v = V(1, 0.7 + k, 0.3 - k).normalize();
    for (let it = 0; it < 60; it++) {
      const w = V(A[0][0] * v.x + A[0][1] * v.y + A[0][2] * v.z, A[1][0] * v.x + A[1][1] * v.y + A[1][2] * v.z, A[2][0] * v.x + A[2][1] * v.y + A[2][2] * v.z);
      if (w.lengthSq() < 1e-30) break; v = w.normalize();
    }
    const lam = v.x * (M[0][0] * v.x + M[0][1] * v.y + M[0][2] * v.z) + v.y * (M[1][0] * v.x + M[1][1] * v.y + M[1][2] * v.z) + v.z * (M[2][0] * v.x + M[2][1] * v.y + M[2][2] * v.z);
    axes.push({ dir: v.clone(), var: lam / pts.length });
    A = A.map((r, i) => r.map((a, j) => a - lam * v.getComponent(i) * v.getComponent(j)));
  }
  if (axes.length === 3) axes[2].dir = axes[0].dir.clone().cross(axes[1].dir).normalize();
  return { center: c, axes };
}

// ------------------------------------------------------------------ polylines (paths and centrelines)
export class Path {
  constructor(pts) {
    this.pts = pts.map(p => p.clone()); this.cum = [0];
    for (let i = 1; i < this.pts.length; i++) this.cum.push(this.cum[i - 1] + this.pts[i].distanceTo(this.pts[i - 1]));
    this.len = this.cum.at(-1) || 1e-9;
  }
  seg(u) {
    const d = clamp01(u) * this.len; let i = 1;
    while (i < this.cum.length - 1 && this.cum[i] < d) i++;
    return [i, (d - this.cum[i - 1]) / (this.cum[i] - this.cum[i - 1] || 1)];
  }
  at(u, out = V()) { const [i, t] = this.seg(u); return out.copy(this.pts[i - 1]).lerp(this.pts[i], t); }
  tangent(u, out = V()) { const [i] = this.seg(u); return out.copy(this.pts[i]).sub(this.pts[i - 1]).normalize(); }
  /** Fraction along the path of the nearest point to p (and that point in `near`). */
  project(p, near = null) {
    let best = Infinity, bu = 0; const a = V(), ab = V(), q = V();
    for (let i = 1; i < this.pts.length; i++) {
      a.copy(this.pts[i - 1]); ab.copy(this.pts[i]).sub(a);
      const t = clamp01(q.copy(p).sub(a).dot(ab) / (ab.lengthSq() || 1));
      q.copy(a).addScaledVector(ab, t);
      const d = q.distanceToSquared(p);
      if (d < best) { best = d; bu = (this.cum[i - 1] + t * (this.cum[i] - this.cum[i - 1])) / this.len; if (near) near.copy(q); }
    }
    return bu;
  }
  /** Fraction along the path where the u-th fraction of `other` sits: join two paths. */
  concat(other) { return new Path([...this.pts, ...other.pts]); }
  reversed() { return new Path([...this.pts].reverse()); }
}
/** A centreline through a tube-like set of points: k-means cluster centres chained nearest-neighbour first.
 *  `start` (a point) picks which end comes first. */
export function centreline(pts, k = 10, start = null) {
  if (pts.length < k) return new Path(pts.length ? pts : [V(), V(0, 1e-6, 0)]);
  const { axes, center } = pca(pts), ax = axes[0].dir;
  const sorted = [...pts].sort((a, b) => a.clone().sub(center).dot(ax) - b.clone().sub(center).dot(ax));
  let C = Array.from({ length: k }, (_, i) => sorted[Math.floor((i + 0.5) / k * sorted.length)].clone());
  const asg = new Int32Array(pts.length);
  for (let it = 0; it < 18; it++) {
    for (let i = 0; i < pts.length; i++) { let b = 0, bd = Infinity; for (let j = 0; j < k; j++) { const d = pts[i].distanceToSquared(C[j]); if (d < bd) { bd = d; b = j; } } asg[i] = b; }
    const S = C.map(() => V()), N = new Array(k).fill(0);
    for (let i = 0; i < pts.length; i++) { S[asg[i]].add(pts[i]); N[asg[i]]++; }
    C = C.map((c, j) => (N[j] ? S[j].multiplyScalar(1 / N[j]) : c));
  }
  // chain: begin at the cluster farthest from the others' mean (an end), or nearest `start`
  const mean = centroid(C);
  let cur = start ? C.reduce((b, c) => (c.distanceToSquared(start) < b.distanceToSquared(start) ? c : b))
    : C.reduce((b, c) => (c.distanceToSquared(mean) > b.distanceToSquared(mean) ? c : b));
  const left = C.filter(c => c !== cur), chain = [cur];
  while (left.length) { let bi = 0; left.forEach((c, i) => { if (c.distanceToSquared(cur) < left[bi].distanceToSquared(cur)) bi = i; }); cur = left.splice(bi, 1)[0]; chain.push(cur); }
  return new Path(chain);
}

// ------------------------------------------------------------------ splitting merged copies
/** Split a mesh whose geometry holds many separate pieces (all the red cells, all the vesicles) into one
 *  geometry per connected piece. Returns [{geometry, center}] in the mesh's own coordinates. */
export function components(mesh, minVerts = 12) {
  const g = mesh.geometry, pos = g.attributes.position, n = pos.count;
  const idx = g.index ? g.index.array : Array.from({ length: n }, (_, i) => i);
  const par = new Int32Array(n).map((_, i) => i);
  const find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
  const join = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
  // weld vertices that share a position (seams)
  const key = new Map(), q = 1e5 / Math.max(1e-9, (g.boundingSphere || (g.computeBoundingSphere(), g.boundingSphere)).radius);
  for (let i = 0; i < n; i++) {
    const kk = Math.round(pos.getX(i) * q) + ',' + Math.round(pos.getY(i) * q) + ',' + Math.round(pos.getZ(i) * q);
    const j = key.get(kk); if (j === undefined) key.set(kk, i); else join(i, j);
  }
  for (let t = 0; t < idx.length; t += 3) { join(idx[t], idx[t + 1]); join(idx[t + 1], idx[t + 2]); }
  const groups = new Map();
  for (let t = 0; t < idx.length; t += 3) { const r = find(idx[t]); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(idx[t], idx[t + 1], idx[t + 2]); }
  const out = [];
  for (const tri of groups.values()) {
    const map = new Map(), order = [];
    for (const v of tri) if (!map.has(v)) { map.set(v, order.length); order.push(v); }
    if (order.length < minVerts) continue;
    const ng = new THREE.BufferGeometry();
    for (const [name, a] of Object.entries(g.attributes)) {
      const arr = new a.array.constructor(order.length * a.itemSize);
      order.forEach((v, i) => { for (let c = 0; c < a.itemSize; c++) arr[i * a.itemSize + c] = a.array[v * a.itemSize + c]; });
      ng.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize, a.normalized));
    }
    ng.setIndex(tri.map(v => map.get(v)));
    ng.computeBoundingBox();
    const center = ng.boundingBox.getCenter(V());
    ng.translate(-center.x, -center.y, -center.z);   // each piece centred on its own origin, ready to move
    ng.computeBoundingSphere();
    out.push({ geometry: ng, center });
  }
  return out;
}

// ------------------------------------------------------------------ shader additions
/** Adds to a (cloned, per-mesh) material: a flat extra glow, a travelling glow along the vertex attribute aS,
 *  and optionally a squeeze toward the per-vertex centreline point aC (peristalsis, constriction). */
export function inject(mat, { wave = false, squeeze = false } = {}) {
  const u = {
    uFlat: { value: new THREE.Color(0, 0, 0) }, uGlowCol: { value: new THREE.Color(1, 1, 1) }, uGlow: { value: 0 },
    uFront: { value: -9 }, uFront2: { value: -9 }, uWidth: { value: 0.04 }, uSq: { value: 0 },
    // standing rings (segmentation): uRings rings along the path; set A and the set between them (B) take turns
    uRings: { value: 0 }, uRingA: { value: 0 }, uRingB: { value: 0 },
    // see-through tissue: how much more opaque the silhouette is than the face-on middle (1 = even)
    uRim: { value: 1 },
  };
  mat.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, u);
    const decl = 'uniform float uFront, uFront2, uWidth, uSq, uGlow, uRings, uRingA, uRingB, uRim; uniform vec3 uFlat, uGlowCol;\n';
    const band = '(exp(-pow((vS - uFront) / uWidth, 2.0)) + exp(-pow((vS - uFront2) / uWidth, 2.0)) + uRingA * pow(max(0.0, cos(6.2832 * vS * uRings)), 8.0) + uRingB * pow(max(0.0, -cos(6.2832 * vS * uRings)), 8.0))';
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + decl +
      (wave || squeeze ? 'attribute float aS; varying float vS;\n' : '') + (squeeze ? 'attribute vec3 aC;\n' : ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + (wave || squeeze ? 'vS = aS;\n' : '') +
        (squeeze ? 'float sqb = ' + band + ';\ntransformed = mix(transformed, aC, clamp(uSq * sqb, 0.0, 0.9));\n' : ''));
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + decl + (wave || squeeze ? 'varying float vS;\n' : ''))
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uFlat;\n' +
        (wave ? 'totalEmissiveRadiance += uGlowCol * uGlow * ' + band + ';\n' : ''))
      .replace('#include <opaque_fragment>', 'diffuseColor.a = min(1.0, diffuseColor.a * mix(1.0, uRim, pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.0)));\n#include <opaque_fragment>');
  };
  mat.customProgramCacheKey = () => 'hbproc' + (wave ? 'w' : '') + (squeeze ? 's' : '');
  mat.needsUpdate = true;
  return u;
}
/** Per-vertex arc fraction (aS) and nearest centreline point (aC, model space → mesh space) for a mesh. */
export function bindPath(mesh, space, path, { squeeze = false } = {}) {
  const g = mesh.geometry, pos = g.attributes.position, m = rel(mesh, space), inv = m.clone().invert();
  const tag = 'aS:' + path.len.toFixed(6) + path.pts[0].x.toFixed(6);
  if (g.userData.pathTag === tag && (!squeeze || g.attributes.aC)) return;
  const s = new Float32Array(pos.count), c = squeeze ? new Float32Array(pos.count * 3) : null, p = V(), near = V();
  for (let i = 0; i < pos.count; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(m);
    s[i] = path.project(p, near);
    if (c) { near.applyMatrix4(inv); c[i * 3] = near.x; c[i * 3 + 1] = near.y; c[i * 3 + 2] = near.z; }
  }
  g.setAttribute('aS', new THREE.BufferAttribute(s, 1));
  if (c) g.setAttribute('aC', new THREE.BufferAttribute(c, 3));
  g.userData.pathTag = tag;
}

/** A red blood cell: the biconcave disc, from the Evans–Fung profile (thickness 2.6 µm at the rim, 0.8 µm at the
 *  dimple for a 7.8 µm cell), as a lathe of `diameter`. */
export function rbcGeometry(diameter, segs = 20) {
  const C0 = 0.207, C1 = 2.003, C2 = -1.123, n = 10, prof = [];
  const h = r => Math.sqrt(Math.max(0, 1 - r * r)) * (C0 + C1 * r * r + C2 * r ** 4);
  for (let i = 0; i <= n; i++) { const r = Math.sin((i / n) * Math.PI / 2); prof.push(new THREE.Vector2(r, -h(r))); }
  for (let i = n - 1; i >= 0; i--) { const r = Math.sin((i / n) * Math.PI / 2); prof.push(new THREE.Vector2(r, h(r))); }
  const g = new THREE.LatheGeometry(prof, segs); g.scale(diameter / 2, diameter / 2, diameter / 2);
  return g;
}
/** Join a non-indexed geometry's duplicate corners, so its normals are smooth. */
function weld(g) {
  const P = g.attributes.position, map = new Map(), pos = [], idx = [];
  for (let i = 0; i < P.count; i++) {
    const key = P.getX(i).toFixed(5) + ',' + P.getY(i).toFixed(5) + ',' + P.getZ(i).toFixed(5);
    let j = map.get(key); if (j === undefined) { j = pos.length / 3; map.set(key, j); pos.push(P.getX(i), P.getY(i), P.getZ(i)); }
    idx.push(j);
  }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setIndex(idx);
  return out;
}
/** A protein-like body: a lumpy surface made of many overlapping "atoms", for an enzyme or a complex that the
 *  model does not carry as a structure (it reads as a molecule, not a smooth ball). */
export function blobGeometry(radius, { seed = 3, lumps = 140, detail = 5 } = {}) {
  const R = rng(seed), g = weld(new THREE.IcosahedronGeometry(1, detail)), P = g.attributes.position, v = new THREE.Vector3();
  const atoms = Array.from({ length: lumps }, () => {
    const d = new THREE.Vector3(R() * 2 - 1, R() * 2 - 1, R() * 2 - 1).normalize();
    return { d, r: 0.18 + 0.14 * R(), at: 0.78 + 0.12 * R() };
  });
  for (let i = 0; i < P.count; i++) {
    v.fromBufferAttribute(P, i);
    let r = 0.82;
    for (const a of atoms) {   // the surface is the outer edge of the atoms along this direction
      const c = v.dot(a.d) * a.at, h2 = a.r * a.r - (a.at * a.at - c * c);
      if (h2 > 0) r = Math.max(r, c + Math.sqrt(h2));
    }
    v.multiplyScalar(r * radius); P.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

// ------------------------------------------------------------------ the kit handed to each process
export function makeKit(space, item) {
  space.updateMatrixWorld(true);
  const all = [];
  space.traverse(o => { if (o.isMesh) all.push(o); });
  const text = o => [o.userData.label, o.name, o.parent?.name].filter(Boolean).join(' ').replace(/_/g, ' ');
  const cleanups = [];
  const k = {
    THREE, space, item, all,
    /** A small screen or a slow device: carry fewer particles (streams use half). */
    lite: typeof matchMedia === 'function' && (matchMedia('(max-width: 700px)').matches || (navigator.hardwareConcurrency || 8) <= 4),
    rel: o => rel(o, space),
    /** Meshes whose label or name matches. */
    find: rx => all.filter(o => rx.test(text(o))),
    one: rx => all.find(o => rx.test(text(o))) || null,
    /** The mesh with exactly this anatomical label. */
    byLabel: l => all.find(o => o.userData.label === l) || null,
    pts: (meshes, max = 4000) => [].concat(...[].concat(meshes).filter(Boolean).map(m => pointsOf(m, space, Math.ceil(max / [].concat(meshes).length)))),
    center: meshes => centroid(k.pts(meshes, 3000)),
    size: meshes => bbox(k.pts(meshes, 3000)).getSize(V()).length(),
    /** Take over a mesh's transform: set(D) applies D (model space) on top of its rest pose. */
    rig(mesh) {
      const P = rel(mesh.parent, space), Pi = P.clone().invert(), base = mesh.matrix.clone();
      mesh.matrixAutoUpdate = false;
      const r = {
        mesh, set(D) { mesh.matrix.copy(Pi).multiply(D).multiply(P).multiply(base); mesh.matrixWorldNeedsUpdate = true; },
      };
      cleanups.push(() => { mesh.matrixAutoUpdate = true; });
      return r;
    },
    rotAbout(p, axis, ang, out = new THREE.Matrix4()) {
      return out.makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeRotationAxis(axis, ang)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
    },
    scaleAbout(p, sx, sy = sx, sz = sx, out = new THREE.Matrix4()) {
      return out.makeTranslation(p.x, p.y, p.z).multiply(new THREE.Matrix4().makeScale(sx, sy, sz)).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
    },
    /** Scale along an arbitrary axis (and evenly across it) about a point. */
    stretchAbout(p, axis, along, across, out = new THREE.Matrix4()) {
      const q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), axis.clone().normalize());
      const R = new THREE.Matrix4().makeRotationFromQuaternion(q), Ri = R.clone().invert();
      return out.makeTranslation(p.x, p.y, p.z).multiply(R).multiply(new THREE.Matrix4().makeScale(across, across, along)).multiply(Ri).multiply(new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z));
    },
    /** Change a mesh's resting opacity (survives the zoom fade and the x-ray toggle). */
    opacity(mesh, op) {
      const m = mesh.material; m.opacity = op; m.transparent = op < 1; m.depthWrite = op >= 1;
      m.userData.op0 = op; m.userData.tr0 = op < 1; mesh.userData.baseOpacity = op;
      if (op < 1) mesh.renderOrder = 2;
    },
    /** See-through tissue that keeps its shape: `base` opacity face-on, rising to `edge` at the silhouette, like a
     *  thin translucent organ seen in x-ray mode (flow inside it still shows). */
    tissue(mesh, base, edge = Math.min(0.9, base * 4)) { k.opacity(mesh, base); k.glow(mesh).uRim.value = edge / base; },
    color(mesh, hex) { mesh.material.color.set(hex); mesh.userData.baseColor = mesh.material.color.clone(); },
    glow: (mesh, opts) => mesh.material.userData.proc || (mesh.material.userData.proc = inject(mesh.material, opts)),
    centreline, bindPath: (mesh, path, opts) => bindPath(mesh, space, path, opts), Path, pca, components,
    /** Bend the see-through body with a limb's skeleton. Shell vertices within about `near` of the model's own
     *  points take weights from weigh(p, out: Vector4 = bone a, bone b, weight a, weight b); the rest stay on bone 0,
     *  which must not move. The shell loads after the process starts, so call the returned function every frame. */
    skinShell(skel, weigh, near = 0.015) {
      const key = (x, y, z) => Math.floor(x / near) + ',' + Math.floor(y / near) + ',' + Math.floor(z / near), near_ = new Set();
      for (const p of k.pts(all, 60000)) for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (let dz = -1; dz <= 1; dz++)
        near_.add(key(p.x + dx * near, p.y + dy * near, p.z + dz * near));
      const seen = new WeakSet(), made = [], q = V(), w = new THREE.Vector4();
      cleanups.push(() => { for (const [m, s] of made) { s.removeFromParent(); m.visible = true; } });
      return () => {
        const g = space.parent?.children.find(c => c.userData.context); if (!g) return;
        for (const m of g.children) {
          if (!m.isMesh || m.isSkinnedMesh || seen.has(m)) continue;
          seen.add(m); space.updateWorldMatrix(true, false); g.updateMatrixWorld(true);
          const src = m.geometry, P = src.attributes.position, M = space.matrixWorld.clone().invert().multiply(m.matrixWorld);   // the shell sits beside the model, not inside it
          const si = new Uint16Array(P.count * 4), sw = new Float32Array(P.count * 4); let any = false;
          for (let i = 0; i < P.count; i++) {
            q.fromBufferAttribute(P, i).applyMatrix4(M);
            if (near_.has(key(q.x, q.y, q.z))) { weigh(q, w); si[i * 4] = w.x; si[i * 4 + 1] = w.y; sw[i * 4] = w.z; sw[i * 4 + 1] = w.w; any = true; }
            else sw[i * 4] = 1;
          }
          if (!any) continue;
          const geo = new THREE.BufferGeometry();
          for (const a of ['position', 'normal']) if (src.attributes[a]) geo.setAttribute(a, src.attributes[a]);
          geo.setIndex(src.index);
          geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
          geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
          const s = new THREE.SkinnedMesh(geo, m.material);
          s.name = m.name; s.userData = m.userData; s.renderOrder = m.renderOrder; s.raycast = () => {}; s.frustumCulled = false;
          s.position.copy(m.position); s.quaternion.copy(m.quaternion); s.scale.copy(m.scale);
          m.parent.add(s); m.visible = false; s.updateMatrixWorld(true); s.bind(skel); made.push([m, s]);
        }
      };
    },
    /** Swap a merged mesh for one moveable mesh per piece; the original is hidden. */
    split(mesh) {
      const parts = components(mesh), m = rel(mesh, space), out = [];
      for (const { geometry, center } of parts) {
        const c = center.clone().applyMatrix4(m);
        geometry.applyMatrix4(new THREE.Matrix4().extractRotation(m));
        const s = new THREE.Vector3().setFromMatrixScale(m); geometry.scale(s.x, s.y, s.z);
        const piece = new THREE.Mesh(geometry, mesh.material);
        piece.name = mesh.name; piece.userData = { ...mesh.userData, piece: true };
        piece.position.copy(c); space.add(piece); out.push(piece);
      }
      mesh.visible = false;
      cleanups.push(() => { for (const p of out) p.removeFromParent(); mesh.visible = true; });
      return out;
    },
    /** A swarm of small instanced shapes (blood, air, ions, transmitter) living in model space. */
    swarm(n, geometry, color, { emissive = 0.5, opacity = 1 } = {}) {
      const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: emissive, roughness: 0.45, transparent: opacity < 1, opacity });
      const im = new THREE.InstancedMesh(geometry, mat, n);
      im.userData.keep = true; im.name = 'process'; im.frustumCulled = false; im.raycast = () => {};
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      const hide = new THREE.Matrix4().makeScale(0, 0, 0);
      for (let i = 0; i < n; i++) im.setMatrixAt(i, hide);
      space.add(im);
      cleanups.push(() => { im.removeFromParent(); im.dispose(); mat.dispose(); });
      const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = V();
      return {
        mesh: im, count: n,
        set(i, p, scale = 1, quat = null) { M.compose(p, quat || Q.identity(), S.setScalar(scale)); im.setMatrixAt(i, M); },
        setM(i, m) { im.setMatrixAt(i, m); },
        hide(i) { im.setMatrixAt(i, hide); },
        commit() { im.instanceMatrix.needsUpdate = true; },
      };
    },
    /** The route through one vessel or duct, from its end nearest `from` (or, toward: ending there). */
    tube(mesh, from, { toward = false, segs = 0 } = {}) {
      const pts = k.pts(mesh, 1500); if (pts.length < 4) return null;
      const near = pts.reduce((a, q) => (q.distanceToSquared(from) < a.distanceToSquared(from) ? q : a));
      const n = segs || Math.max(3, Math.min(12, Math.round(bbox(pts).getSize(V()).length() / 0.012)));
      const path = centreline(pts, n, near);
      return toward ? path.reversed() : path;
    },
    /** Particles carried along routes (blood, bile, juice): spread over them by length.
     *  speed: model units a second; step(dt, rate) moves them (rate 0 stops the flow, 2 doubles it). */
    stream(paths, color, { n = 60, size = 0.002, speed = 0.03, emissive = 0.6, spread = 0, seed = 5 } = {}) {
      paths = paths.filter(p => p && p.len > 1e-5);
      if (k.lite) n = Math.max(6, Math.round(n * 0.5));
      if (!paths.length) return { step() {}, swarm: null };
      const tot = paths.reduce((a, p) => a + p.len, 0), R = rng(seed);
      const sw = k.swarm(n, new THREE.SphereGeometry(size, 8, 6), color, { emissive });
      const pick = () => { let r = R() * tot; for (const p of paths) { r -= p.len; if (r <= 0) return p; } return paths.at(-1); };
      const ps = Array.from({ length: n }, () => ({ path: pick(), u: R(), q: 0.7 + 0.6 * R(), o: V(R() - 0.5, R() - 0.5, R() - 0.5).multiplyScalar(spread) }));
      const P = V();
      return {
        swarm: sw,
        step(dt, rate = 1, scale = 1) {
          for (let i = 0; i < n; i++) {
            const b = ps[i];
            b.u += dt * speed * rate * b.q / b.path.len;
            if (b.u >= 1) { b.u -= Math.floor(b.u); b.path = pick(); }
            if (b.u < 0) b.u += 1;
            sw.set(i, b.path.at(b.u, P).add(b.o), scale);
          }
          sw.commit();
        },
      };
    },
    /** The process's own clock (seconds of process time), set before each update: drives the flow lines. */
    time: 0,
    /** A line along a route with dashes moving the way things flow (blood, air, food, urine).
     *  speed: path lengths per second of process time; dash: length of one dash and gap, in model units. */
    trail(path, color, { radius = 0.002, speed = 0.3, dash = 0.02, opacity = 0.55, onTop = true } = {}) {
      const pts = (path.pts || path).filter((p, i, a) => i === 0 || p.distanceToSquared(a[i - 1]) > 1e-12);
      if (pts.length < 2) return null;
      const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
      const len = curve.getLength();
      const geo = new THREE.TubeGeometry(curve, Math.min(400, Math.max(24, pts.length * 14)), radius, 6, false);
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, depthTest: !onTop });   // on top: a route drawn over the walls it runs inside, like a diagram
      const u = { uT: { value: 0 }, uN: { value: Math.max(2, len / dash) } };
      mat.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, u);
        sh.vertexShader = 'varying float vTu;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vTu = uv.x;');
        sh.fragmentShader = 'uniform float uT; uniform float uN; varying float vTu;\n' + sh.fragmentShader.replace('#include <opaque_fragment>',
          'float ph = fract(vTu * uN - uT);\n diffuseColor.a *= 0.3 + 0.7 * smoothstep(0.0, 0.2, ph) * (1.0 - smoothstep(0.5, 0.7, ph));\n#include <opaque_fragment>');
      };
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = 'process'; mesh.renderOrder = 6; mesh.raycast = () => {}; mesh.frustumCulled = false;
      mesh.onBeforeRender = () => { u.uT.value = k.time * speed * u.uN.value; };
      k.add(mesh);
      cleanups.push(() => { geo.dispose(); mat.dispose(); });
      return mesh;
    },
    add(obj) { obj.userData.keep = true; space.add(obj); cleanups.push(() => obj.removeFromParent()); return obj; },
    onDispose(fn) { cleanups.push(fn); },
    dispose() { while (cleanups.length) cleanups.pop()(); },
    rng, V,
  };
  return k;
}

// ------------------------------------------------------------------ readout chart
/** Draw series over x ∈ [0, 1] with a cursor and an optional shaded window. */
/** A chart colour readable on the current theme: in light mode, bright colours are darkened to ≥3:1 on white. */
export function ink(col) {
  if (document.documentElement.dataset.theme !== 'light' || !/^#[0-9a-f]{6}$/i.test(col)) return col;
  const c = new THREE.Color(col), hsl = {}; c.getHSL(hsl);
  return '#' + c.setHSL(hsl.h, Math.min(1, hsl.s * 1.1), Math.min(hsl.l, 0.38)).getHexString();
}
export function drawChart(cv, { series = [], cursor = 0, window: win = null, guides = [] }) {
  const light = document.documentElement.dataset.theme === 'light';
  const fog = light ? '79,74,107' : '177,172,207', haem = light ? '81,65,196' : '157,143,255', glass = light ? '23,20,44' : '243,241,255';
  const dpr = Math.min(2, devicePixelRatio || 1), w = cv.clientWidth, h = cv.clientHeight;
  if (!w || !h) return;
  if (cv.width !== Math.round(w * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
  const pad = 3, X = x => pad + x * (w - 2 * pad);
  if (win) { g.fillStyle = `rgba(${haem},.14)`; g.fillRect(X(win[0]), 0, X(win[1]) - X(win[0]), h); }
  for (const gd of guides) {
    const s = series[gd.series || 0]; const Y = y => h - pad - (y - s.min) / (s.max - s.min) * (h - 2 * pad);
    g.strokeStyle = `rgba(${fog},.45)`; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(0, Y(gd.y)); g.lineTo(w, Y(gd.y)); g.stroke(); g.setLineDash([]);
    if (gd.label) { g.fillStyle = `rgba(${fog},.95)`; g.font = '10px "IBM Plex Mono", monospace'; g.fillText(gd.label, 4, Y(gd.y) - 3); }
  }
  for (const s of series) {
    const Y = y => h - pad - (y - s.min) / (s.max - s.min) * (h - 2 * pad);
    g.strokeStyle = ink(s.color); g.lineWidth = s.width || 1.6; g.globalAlpha = s.alpha ?? 1; g.beginPath();
    const N = Math.max(60, Math.round(w));
    for (let i = 0; i <= N; i++) { const x = i / N, y = Y(s.fn(x)); i ? g.lineTo(X(x), y) : g.moveTo(X(x), y); }
    g.stroke(); g.globalAlpha = 1;
    if (s.dot !== false) { const y = Y(s.fn(cursor)); g.fillStyle = ink(s.color); g.beginPath(); g.arc(X(cursor), y, 3.2, 0, 7); g.fill(); }
  }
  g.strokeStyle = `rgba(${glass},.55)`; g.lineWidth = 1; g.beginPath(); g.moveTo(X(cursor), 0); g.lineTo(X(cursor), h); g.stroke();
}
