// Shared helpers: paths, particle flows, glow, canvas charts.
import * as THREE from 'three';

export const V = a => new THREE.Vector3(a[0], a[1], a[2]);
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t); };
export const bump = (x, c, w) => Math.exp(-(((x - c) / w) ** 2));

export const C = {
  ink: '#e9eef0', dim: '#8d9ba1', grid: 'rgba(255,255,255,0.07)', axis: 'rgba(255,255,255,0.22)',
  red: '#ef5350', blue: '#4f86f0', accent: '#ff7a59', yellow: '#f2c94c', green: '#5fd08f',
  purple: '#b48cf2', cyan: '#4fd1d9', pink: '#f28cb1', white: '#ffffff', orange: '#f59f45'
};

export function curve(pts, closed = false) {
  return new THREE.CatmullRomCurve3(pts.map(V), closed, 'centripetal');
}

/** A stream of small glowing spheres travelling along a curve. */
export class Flow {
  constructor(parent, crv, { count = 30, size = 0.02, color = 0xff0000, glow = 0.7, jitter = 0 } = {}) {
    const geo = new THREE.SphereGeometry(size, 10, 8);
    this.mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: glow, roughness: 0.4 });
    this.mesh = new THREE.InstancedMesh(geo, this.mat, count);
    this.mesh.frustumCulled = false;
    this.curve = crv; this.count = count; this.jitter = jitter;
    this.off = Array.from({ length: count }, (_, i) => i / count + Math.random() * 0.6 / count);
    this.jit = Array.from({ length: count }, () => new THREE.Vector3().randomDirection().multiplyScalar(Math.random() * jitter));
    this.m = new THREE.Matrix4(); this.p = new THREE.Vector3();
    parent.add(this.mesh);
  }
  /** shift: overall progress; map(u,i) may return {u, s} to remap position / scale. */
  update(shift, map) {
    for (let i = 0; i < this.count; i++) {
      let u = (this.off[i] + shift) % 1; if (u < 0) u += 1;
      let s = 1;
      if (map) { const r = map(u, i); u = r.u; s = r.s ?? 1; }
      this.curve.getPointAt(clamp(u, 0, 1), this.p).add(this.jit[i]);
      this.m.makeScale(s, s, s).setPosition(this.p);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  set visible(v) { this.mesh.visible = v; }
}

const _c = new THREE.Color();
export function glow(mesh, color, k) {
  if (!mesh?.material) return;
  const base = mesh.userData.baseEmissive || _c.set(0);
  mesh.material.emissive.copy(base).lerp(_c.set(color), clamp(k));
  mesh.material.emissiveIntensity = 1;
}

/** Fit a canvas to its CSS box at device pixel ratio. */
export function fit(cv) {
  const r = cv.getBoundingClientRect();
  const d = Math.min(devicePixelRatio || 1, 2);
  const w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
  if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
  const g = cv.getContext('2d');
  g.setTransform(d, 0, 0, d, 0, 0);
  g.clearRect(0, 0, r.width, r.height);
  return { g, w: r.width, h: r.height };
}

export function text(g, s, x, y, { color = C.ink, size = 13, weight = 500, align = 'left', base = 'alphabetic' } = {}) {
  g.fillStyle = color; g.font = `${weight} ${size}px Inter, system-ui, sans-serif`;
  g.textAlign = align; g.textBaseline = base; g.fillText(s, x, y);
}

/** Plot area helper: returns mapping functions. */
export function frame(g, box, { x0 = 0, x1 = 1, y0 = 0, y1 = 1, yTicks = [], yFmt = v => v, grid = true, unit = '' } = {}) {
  const X = x => box.x + (x - x0) / (x1 - x0) * box.w;
  const Y = y => box.y + box.h - (y - y0) / (y1 - y0) * box.h;
  if (grid) {
    g.strokeStyle = C.grid; g.lineWidth = 1;
    for (const t of yTicks) {
      g.beginPath(); g.moveTo(box.x, Y(t)); g.lineTo(box.x + box.w, Y(t)); g.stroke();
      text(g, yFmt(t) + unit, box.x - 6, Y(t) + 4, { color: C.dim, size: 11, align: 'right' });
    }
  }
  return { X, Y };
}

export function line(g, fn, X, Y, x0, x1, { color = C.ink, width = 2, n = 240, dash = null, fill = null, base = 0 } = {}) {
  g.beginPath();
  for (let i = 0; i <= n; i++) {
    const x = x0 + (x1 - x0) * i / n; const y = fn(x);
    i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y));
  }
  if (fill) {
    g.save(); g.lineTo(X(x1), Y(base)); g.lineTo(X(x0), Y(base)); g.closePath(); g.fillStyle = fill; g.fill(); g.restore();
    g.beginPath();
    for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n; i ? g.lineTo(X(x), Y(fn(x))) : g.moveTo(X(x), Y(fn(x))); }
  }
  g.setLineDash(dash || []); g.strokeStyle = color; g.lineWidth = width; g.lineJoin = 'round'; g.stroke(); g.setLineDash([]);
}

export function cursor(g, x, box, color = C.accent) {
  g.strokeStyle = color; g.lineWidth = 2; g.beginPath(); g.moveTo(x, box.y - 4); g.lineTo(x, box.y + box.h); g.stroke();
}

export function dot(g, x, y, r, color) { g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fillStyle = color; g.fill(); }

export function rrect(g, x, y, w, h, r) {
  g.beginPath(); g.roundRect ? g.roundRect(x, y, w, h, r) : g.rect(x, y, w, h);
}

/** Periodic keyframe interpolation (Catmull-Rom) over a 0..100 domain. keys: [[x, y], ...] with x ascending, first 0 last 100. */
export function periodic(keys) {
  const k = keys.slice(0, -1); // drop the duplicate 100 point
  const n = k.length;
  return x => {
    x = ((x % 100) + 100) % 100;
    let i = n - 1;
    for (let j = 0; j < n; j++) if (k[j][0] <= x) i = j;
    const a = k[(i - 1 + n) % n], b = k[i], c = k[(i + 1) % n], d = k[(i + 2) % n];
    const span = ((c[0] - b[0]) + 100) % 100 || 100;
    const t = (((x - b[0]) + 100) % 100) / span;
    const t2 = t * t, t3 = t2 * t;
    return 0.5 * (2 * b[1] + (-a[1] + c[1]) * t + (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * t2 + (-a[1] + 3 * b[1] - 3 * c[1] + d[1]) * t3);
  };
}

/** Simple particle helper for 2D micro scenes. */
export const rnd = (a, b) => a + Math.random() * (b - a);
