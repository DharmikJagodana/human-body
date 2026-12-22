// Which way the body faces: a small marker in the corner of the 3D view, as on a scan viewer.
// Anatomy models are in body space: +x the patient's left, +y the head end, +z the front.
// Each letter is a button that turns the view to look from that side.
import * as THREE from 'three';
import { t, N_ } from './i18n/index.js';

const SIDES = [
  { k: 'a', dir: [0, 0, 1], letter: N_('orient.a'), name: N_('orient.front') },
  { k: 'p', dir: [0, 0, -1], letter: N_('orient.p'), name: N_('orient.back') },
  { k: 'l', dir: [1, 0, 0], letter: N_('orient.l'), name: N_('orient.left') },
  { k: 'r', dir: [-1, 0, 0], letter: N_('orient.r'), name: N_('orient.right') },
  { k: 's', dir: [0, 1, 0], letter: N_('orient.s'), name: N_('orient.head') },
  { k: 'i', dir: [0, -1, 0], letter: N_('orient.i'), name: N_('orient.feet') },
];
const NS = 'http://www.w3.org/2000/svg';
const q = new THREE.Quaternion(), qObj = new THREE.Quaternion(), v = new THREE.Vector3();

/** @param {{stage: HTMLElement, camera: THREE.Camera, look: (dirWorld: THREE.Vector3) => void}} o */
export function createOrient({ stage, camera, look }) {
  const box = document.createElement('div');
  box.className = 'orient'; box.hidden = true;
  box.setAttribute('role', 'group');
  const svg = document.createElementNS(NS, 'svg'); svg.setAttribute('viewBox', '-1 -1 2 2'); svg.setAttribute('aria-hidden', 'true');
  const lines = SIDES.map(s => { const l = document.createElementNS(NS, 'line'); l.setAttribute('class', 'ax ax-' + s.k); svg.append(l); return l; });
  box.append(svg);
  const btns = SIDES.map(s => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'or-b or-' + s.k;
    b.addEventListener('click', () => { if (obj) look(v.fromArray(s.dir).applyQuaternion(obj.getWorldQuaternion(qObj)).clone()); });
    box.append(b); return b;
  });
  // one Tab stop for the six letters; the arrow keys move between them
  let focusI = 0;
  const rove = i => { focusI = i; btns.forEach((b, j) => { b.tabIndex = j === i ? 0 : -1; }); };
  box.addEventListener('keydown', e => {
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    let i = focusI;
    for (let k = 0; k < 6; k++) { i = (i + d + 6) % 6; if (!btns[i].hidden) break; }
    rove(i); btns[i].focus();
  });
  btns.forEach((b, i) => b.addEventListener('focus', () => rove(i)));
  rove(0);
  // go in right after the 3D view, so the keyboard reaches it with the other view controls
  const tools = stage.querySelector('.tools');
  tools ? tools.after(box) : stage.append(box);
  let obj = null, last = '';
  function text() {   // the words follow the language
    box.setAttribute('aria-label', t('orient.group'));
    SIDES.forEach((s, i) => {
      btns[i].textContent = t(s.letter);
      btns[i].setAttribute('aria-label', t('orient.view_from', { side: t(s.name) }));
      btns[i].title = btns[i].getAttribute('aria-label');
    });
  }
  return {
    /** Show the marker for this object (in body space), or hide it with null. */
    set(o) { obj = o; box.hidden = !o; last = ''; if (o) text(); },
    update() {
      if (!obj) return;
      obj.getWorldQuaternion(qObj);
      q.copy(camera.quaternion).invert().multiply(qObj);   // body space → camera space
      const key = q.toArray().map(x => x.toFixed(3)).join();
      if (key === last) return;
      last = key;
      SIDES.forEach((s, i) => {
        v.fromArray(s.dir).applyQuaternion(q);              // x right, y up, z toward the viewer
        const x = v.x, y = -v.y, near = v.z;
        lines[i].setAttribute('x1', '0'); lines[i].setAttribute('y1', '0');
        lines[i].setAttribute('x2', (x * 0.5).toFixed(3)); lines[i].setAttribute('y2', (y * 0.5).toFixed(3));
        const b = btns[i];
        b.style.left = (50 + x * 38) + '%'; b.style.top = (50 + y * 38) + '%';
        b.style.zIndex = String(10 + Math.round(near * 5));
        b.classList.toggle('far', near < -0.35);            // pointing away: dimmed, as it is behind
        lines[i].classList.toggle('far', near < -0.35);
        b.hidden = near < 0 && Math.hypot(x, y) < 0.45;     // straight away from you: hidden behind its opposite
        if (b.hidden && focusI === i) rove(SIDES.findIndex((_, j) => j !== i && !btns[j].hidden));
      });
    },
  };
}
