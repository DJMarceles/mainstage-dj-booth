// Pointer interaction with the hardware: ray picking, multi-touch capture,
// knob / fader / jog / button gestures, wheel, double-click reset, tooltip.
import * as THREE from 'three';
import { controls, hits, bus } from './parts.js';

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), plane = new THREE.Plane();
ray.layers.enableAll();          // batched meshes sit on a layer the camera does not draw (src/batch.js)
const v3 = new THREE.Vector3(), up = new THREE.Vector3(), tmp = new THREE.Vector3();

export class Interact {
  constructor(renderer, camera, orbit, tip) {
    this.el = renderer.domElement; this.camera = camera; this.orbit = orbit; this.tip = tip;
    this.active = new Map();      // pointerId -> grab
    this.jogs = [];               // jog controls with inertia
    this.shift = false; this.hover = null;
    const el = this.el;
    el.addEventListener('pointerdown', (e) => this.down(e));
    el.addEventListener('pointermove', (e) => this.move(e));
    el.addEventListener('pointerup', (e) => this.up(e));
    el.addEventListener('pointercancel', (e) => this.up(e));
    el.addEventListener('wheel', (e) => this.wheel(e), { passive: false });
    el.addEventListener('dblclick', (e) => this.dbl(e));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => { if (e.key === 'Shift') this.shift = true; });
    addEventListener('keyup', (e) => { if (e.key === 'Shift') this.shift = false; });

  }

  // the picking ray: through the mouse or finger position, or straight from a VR controller (e.ray)
  aim(e) {
    if (e.ray) { ray.ray.copy(e.ray); return; }
    const r = this.el.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.camera.updateMatrixWorld();
    ray.setFromCamera(ndc, this.camera);
  }
  pick(e) {
    this.aim(e);
    for (const h of ray.intersectObjects(hits, false)) {
      let o = h.object, shown = true; while (o) { if (!o.visible) { shown = false; break; } o = o.parent; }
      if (shown) return h.object.userData.ctl ? h : null;       // parts of a hidden player or booth are skipped
    }
    return null;
  }
  // pointer position in the local space of `obj`, on the plane through `at` (local point) facing up
  local(e, obj, at) {
    this.aim(e);
    obj.updateWorldMatrix(true, false);
    up.set(0, 1, 0).transformDirection(obj.matrixWorld);
    tmp.copy(at); obj.localToWorld(tmp);
    plane.setFromNormalAndCoplanarPoint(up, tmp);
    if (!ray.ray.intersectPlane(plane, v3)) return null;
    return obj.worldToLocal(v3.clone());
  }

  down(e) {
    const h = this.pick(e);
    if (!h) return;
    const c = h.object.userData.ctl, shift = this.shift || e.shiftKey || e.button === 2;
    e.preventDefault();
    try { this.el.setPointerCapture(e.pointerId); } catch {}
    this.orbit.enabled = false;
    const g = { c, x: e.clientX, y: e.clientY, v0: c.value, shift };
    this.active.set(e.pointerId, g);
    if (c.type === 'btn') c.press(true, shift);
    else if (c.type === 'fader') {
      const p = this.local(e, c.dev.group, tmp.set(c.x, 0.9, c.z).clone());
      const onCap = h.object === c.capMesh;
      g.off = p && onCap ? c.value - c.fromLocal(p.x, p.z) : 0;
      if (p && !onCap) c.set(c.fromLocal(p.x, p.z));
    } else if (c.type === 'strip') {
      const p = this.local(e, c.dev.group, new THREE.Vector3(c.x, 0.1, c.obj.position.z));
      if (p) c.touch(c.fromLocal(p.x));
    } else if (c.type === 'jog') {
      g.kind = h.object.userData.kind || 1;
      const p = this.local(e, c.obj, new THREE.Vector3(0, 1.9, 0));
      g.ang = p ? Math.atan2(p.z, p.x) : 0; g.t = performance.now();
      c.spin = 0; c.held = g.kind; c.vel = 0;
      bus.jog(c.deck, 0, 0.016, g.kind);
    } else if (c.type === 'screen') {
      bus.screen(c.id, h.uv.x, 1 - h.uv.y, 'down');
    } else if (c.type === 'enc') g.acc = 0;
    this.showTip(c);
  }

  move(e) {
    const g = this.active.get(e.pointerId);
    if (!g) {
      if (e.pointerType === 'mouse') {
        const h = this.pick(e), c = h ? h.object.userData.ctl : null;
        if (c !== this.hover) { this.hover = c; this.el.style.cursor = c ? (c.type === 'btn' || c.type === 'screen' ? 'pointer' : 'grab') : ''; this.showTip(c); }
      }
      return;
    }
    const c = g.c;
    if (c.type === 'knob') {
      const d = ((e.clientX - g.x) - (e.clientY - g.y)) / (this.shift ? 900 : 220);
      if (c.steps) { c.set(g.v0 + d * 1.6); } else {
        let v = g.v0 + d;
        if (c.center && Math.abs(v - 0.5) < 0.025) v = 0.5;       // centre detent
        c.set(v);
      }
    } else if (c.type === 'enc') {
      const d = ((e.clientX - g.x) - (e.clientY - g.y)) / 14; g.acc += d; g.x = e.clientX; g.y = e.clientY; g.moved = (g.moved || 0) + Math.abs(d);
      while (Math.abs(g.acc) >= 1) { const s = Math.sign(g.acc); g.acc -= s; c.turn(s); }
    } else if (c.type === 'fader') {
      const p = this.local(e, c.dev.group, new THREE.Vector3(c.x, 0.9, c.z));
      if (p) c.set(c.fromLocal(p.x, p.z) + g.off);
    } else if (c.type === 'strip') {
      const p = this.local(e, c.dev.group, new THREE.Vector3(c.x, 0.1, c.obj.position.z));
      if (p) c.touch(c.fromLocal(p.x));
    } else if (c.type === 'jog') {
      const p = this.local(e, c.obj, new THREE.Vector3(0, 1.9, 0));
      if (!p) return;
      const a = Math.atan2(p.z, p.x); let da = a - g.ang;
      if (da > Math.PI) da -= Math.PI * 2; else if (da < -Math.PI) da += Math.PI * 2;
      const now = performance.now(), dt = Math.min(0.05, Math.max(0.008, (now - g.t) / 1000));
      g.ang = a; g.t = now;
      c.wheel.rotation.y -= da; c.wheel.updateMatrix();
      c.vel = c.vel * 0.5 + (da / dt) * 0.5;
      bus.jog(c.deck, da, dt, g.kind);
    } else if (c.type === 'screen') {
      const h = this.pick(e);
      if (h && h.object.userData.ctl === c) bus.screen(c.id, h.uv.x, 1 - h.uv.y, 'move');
    }
    this.showTip(c);
  }

  up(e) {
    const g = this.active.get(e.pointerId);
    if (!g) return;
    this.active.delete(e.pointerId);
    try { this.el.releasePointerCapture(e.pointerId); } catch {}
    if (this.active.size === 0) this.orbit.enabled = true;
    const c = g.c;
    if (c.type === 'btn') c.press(false, g.shift);
    else if (c.type === 'strip') c.touch(-1);
    else if (c.type === 'fader' && c.spring !== undefined) {
      if (typeof c.spring === 'function') c.spring(c); else c.set(c.spring);
    } else if (c.type === 'enc') { if (c.push && !(g.moved > 0.5)) bus.btn(c.id + 'Push', true, g.shift); }
    else if (c.type === 'jog') {
      // a flick keeps the platter spinning; release it once it has slowed down
      if (performance.now() - g.t < 60 && Math.abs(c.vel) > 5) { c.spin = c.vel; c.held = g.kind; }
      else { c.spin = 0; c.held = 0; bus.jog(c.deck, 0, 0.016, 0); }
    } else if (c.type === 'screen') bus.screen(c.id, 0, 0, 'up');
    clearTimeout(this.tipT); this.tipT = setTimeout(() => { if (!this.active.size && !this.hover) this.showTip(null); }, 1500);
  }

  wheel(e) {
    const h = this.pick(e);
    if (!h) return;
    const c = h.object.userData.ctl;
    e.preventDefault(); e.stopPropagation();
    const s = -Math.sign(e.deltaY);
    if (c.type === 'knob') c.set(c.value + (c.steps ? s / (c.steps - 1) : s * (e.shiftKey ? 0.004 : 0.02)));
    else if (c.type === 'fader') c.set(c.value + (c.steps ? s / (c.steps - 1) : s * 0.02));
    else if (c.type === 'enc') c.turn(s);
    else if (c.type === 'jog') { const da = s * 0.12; c.wheel.rotation.y -= da; c.wheel.updateMatrix(); bus.jog(c.deck, da, 0.016, 2); }
    this.showTip(c);
  }

  dbl(e) {
    const h = this.pick(e);
    if (!h) return;
    const c = h.object.userData.ctl;
    if ((c.type === 'knob' || c.type === 'fader') && !c.steps && c.spring === undefined) c.set(c.def);
  }

  showTip(c) {
    const t = this.tip;
    if (!c) { t.style.opacity = 0; return; }
    let s = c.label;
    if (c.fmt && c.value !== undefined) s += '  ·  ' + c.fmt(c.value);
    t.textContent = s; t.style.opacity = 1;
  }

  // per frame: jog inertia
  update(dt) {
    for (const c of controls.values()) {
      if (c.type !== 'jog' || !c.spin) continue;
      const da = c.spin * dt;
      c.wheel.rotation.y -= da; c.wheel.updateMatrix();
      bus.jog(c.deck, da, dt, c.held);
      c.spin *= Math.exp(-dt / (0.25 + 0.9 * (c.inertia ?? 0.5)));
      if (Math.abs(c.spin) < 3.6) { c.spin = 0; c.held = 0; bus.jog(c.deck, 0, dt, 0); }
    }
  }
}
