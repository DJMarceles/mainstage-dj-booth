// Hardware building blocks: device chassis with a silk-screened top panel,
// knobs, encoders, faders, switches, buttons, pads, LEDs, meters, jog wheel.
// All dimensions are centimetres. Device local space: origin at the centre of
// the top panel, +x right, +z towards the DJ, +y up.
import * as THREE from 'three';

export const controls = new Map();   // id -> control
export const hits = [];              // meshes the pointer can grab
// controls built while a prefix is set get it in front of their id (second booth: 'b.')
let PFX = '';
export function setPrefix(p) { PFX = p; }
export const bus = { btn() {}, set() {}, enc() {}, jog() {}, screen() {} };

const PX = 36;                       // panel texture pixels per cm
const std = (o) => new THREE.MeshStandardMaterial(o);
export const MAT = {
  body: std({ color: 0x0b0b0d, roughness: 0.55, metalness: 0.35 }),
  rubber: std({ color: 0x151517, roughness: 0.85, metalness: 0.0 }),
  knob: std({ color: 0x17171a, roughness: 0.7, metalness: 0.05 }),
  cap: std({ color: 0x2a2a2e, roughness: 0.45, metalness: 0.2 }),
  metal: std({ color: 0xc4c7cd, roughness: 0.24, metalness: 1.0 }),
  dark: std({ color: 0x050506, roughness: 0.4, metalness: 0.2 }),
  white: std({ color: 0xe8e8e8, roughness: 0.5 }),
  glass: std({ color: 0x020203, roughness: 0.08, metalness: 0.6 }),
};
// additive sheen: only the room reflection shows, the picture underneath stays untouched
const GLASS = new THREE.MeshStandardMaterial({ color: 0x1c1e24, metalness: 1, roughness: 0.05, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, envMapIntensity: 0.16 });
const G = {
  cyl: new THREE.CylinderGeometry(1, 1, 1, 40),
  knob: new THREE.CylinderGeometry(0.82, 1, 1, 40),
  box: new THREE.BoxGeometry(1, 1, 1),
  plane: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
  circle: new THREE.CircleGeometry(1, 64).rotateX(-Math.PI / 2),
};
export const GEO = G;

// cached bevelled geometries (real hardware has no razor-sharp edges)
const cache = new Map();
export function rbox(w, h, d, r = 0.08) {
  const k = `b${w.toFixed(3)}|${h.toFixed(3)}|${d.toFixed(3)}|${r}`;
  if (cache.has(k)) return cache.get(k);
  const b = Math.min(r, h * 0.45, w * 0.45, d * 0.45), iw = w - 2 * b, id = d - 2 * b, cr = Math.min(b * 1.5, iw / 2, id / 2);
  const sh = new THREE.Shape();
  sh.moveTo(-iw / 2 + cr, -id / 2); sh.lineTo(iw / 2 - cr, -id / 2); sh.quadraticCurveTo(iw / 2, -id / 2, iw / 2, -id / 2 + cr);
  sh.lineTo(iw / 2, id / 2 - cr); sh.quadraticCurveTo(iw / 2, id / 2, iw / 2 - cr, id / 2); sh.lineTo(-iw / 2 + cr, id / 2);
  sh.quadraticCurveTo(-iw / 2, id / 2, -iw / 2, id / 2 - cr); sh.lineTo(-iw / 2, -id / 2 + cr); sh.quadraticCurveTo(-iw / 2, -id / 2, -iw / 2 + cr, -id / 2);
  const g = new THREE.ExtrudeGeometry(sh, { depth: h - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 6 });
  g.rotateX(-Math.PI / 2); g.translate(0, b - h / 2, 0);
  cache.set(k, g); return g;
}
export function rcyl(r, h, b = 0.08) {
  const k = `c${r.toFixed(3)}|${h.toFixed(3)}|${b}`;
  if (cache.has(k)) return cache.get(k);
  const pts = [new THREE.Vector2(0, -h / 2), new THREE.Vector2(r, -h / 2), new THREE.Vector2(r, h / 2 - b)];
  for (let i = 1; i <= 4; i++) { const a = i / 4 * Math.PI / 2; pts.push(new THREE.Vector2(r - b + b * Math.cos(a), h / 2 - b + b * Math.sin(a))); }
  pts.push(new THREE.Vector2(0, h / 2));
  const g = new THREE.LatheGeometry(pts, 48); cache.set(k, g); return g;
}
// rotary knob: flared skirt, fluted grip, rounded top (origin at the base)
function knobGeo(r, h, flutes) {
  const k = `k${r.toFixed(3)}|${h.toFixed(3)}|${flutes}`;
  if (cache.has(k)) return cache.get(k);
  const P = (x, y) => new THREE.Vector2(x * r, y * h);
  const pts = [P(0, 0), P(1.06, 0), P(1.06, 0.1), P(0.98, 0.16), P(0.9, 0.2), P(0.86, 0.88), P(0.83, 0.95), P(0.74, 1), P(0, 1)];
  const g = new THREE.LatheGeometry(pts, 96), pos = g.attributes.position;
  if (flutes) for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i) / h; if (y < 0.19 || y > 0.9) continue;
    const x = pos.getX(i), z = pos.getZ(i), a = Math.atan2(z, x), f = 1 - 0.045 * Math.pow(0.5 + 0.5 * Math.cos(a * flutes), 2);
    pos.setX(i, x * f); pos.setZ(i, z * f);
  }
  g.computeVertexNormals(); cache.set(k, g); return g;
}
// Surface of the top panels as a tiling normal map: brushed lines and the fine grain of powder coating. The slope is stored
// ready to use, so the graphics chip reads it once per pixel; a height (bump) map would take three reads.
let brushTex = null;
function brushed() {
  if (brushTex) return brushTex;
  const N = 512, h = new Float32Array(N * N), px = new Uint8Array(N * N * 4);
  for (let i = 0; i < h.length; i++) h[i] = Math.random() * 0.16;
  for (let i = 0; i < 2600; i++) { const y = Math.floor(Math.random() * N) * N, x = Math.floor(Math.random() * N), v = Math.random() - 0.5; for (let k = 60 + Math.random() * 260; k > 0; k--) h[y + (x + Math.floor(k)) % N] += (v - h[y + (x + Math.floor(k)) % N]) * 0.5; }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const q = (y * N + x) * 4, dx = h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N], dy = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x], l = 127 / Math.hypot(dx * 0.35, dy * 0.35, 1);
    px[q] = 128 - dx * 0.35 * l; px[q + 1] = 128 - dy * 0.35 * l; px[q + 2] = 128 + l; px[q + 3] = 255;
  }
  brushTex = new THREE.DataTexture(px, N, N); brushTex.wrapS = brushTex.wrapT = THREE.RepeatWrapping; brushTex.repeat.set(2, 3); brushTex.anisotropy = 8;
  brushTex.magFilter = THREE.LinearFilter; brushTex.minFilter = THREE.LinearMipmapLinearFilter; brushTex.generateMipmaps = true; brushTex.needsUpdate = true;
  return brushTex;
}

function reg(ctl, ...meshes) {
  controls.set(ctl.id, ctl);
  for (const m of meshes) { m.userData.ctl = ctl; hits.push(m); }
  return ctl;
}

export class Device {
  constructor(name, W, D, H, color = '#17181b') {
    this.name = name; this.W = W; this.D = D; this.H = H; this.color = color;
    this.group = new THREE.Group(); this.group.name = name;
    this.ops = []; this.shades = [];
  }
  text(x, z, s, o = {}) { this.ops.push({ k: 't', x, z, s, ...o }); }
  rect(x, z, w, d, o = {}) { this.ops.push({ k: 'r', x, z, w, d, ...o }); }
  ring(x, z, r, o = {}) { this.ops.push({ k: 'c', x, z, r, ...o }); }
  // the soft dark edge round a part that stands on the panel (ambient occlusion), painted into the panel itself: w x d cm, or a circle of radius r
  shade(x, z, o) { this.shades.push({ x, z, ...o }); }
  add(m) { this.group.add(m); return m; }
  finish() {
    const { W, D, H } = this, cv = document.createElement('canvas');
    cv.width = Math.round(W * PX); cv.height = Math.round(D * PX);
    const c = cv.getContext('2d'), X = (x) => (x + W / 2) * PX, Z = (z) => (z + D / 2) * PX;
    c.fillStyle = this.color; c.fillRect(0, 0, cv.width, cv.height);
    // subtle brushed texture
    for (let i = 0; i < 1400; i++) { c.fillStyle = `rgba(255,255,255,${Math.random() * 0.025})`; c.fillRect(0, Math.random() * cv.height, cv.width, 1); }
    {
      // the panel gets a little darker towards its edges, and round everything that stands on it
      for (const [x0, z0, x1, z1] of [[0, 0, 0, 1.4], [0, D, 0, D - 1.4], [0, 0, 1.4, 0], [W, 0, W - 1.4, 0]]) { const g = c.createLinearGradient(x0 * PX, z0 * PX, x1 * PX, z1 * PX); g.addColorStop(0, 'rgba(0,0,0,0.35)'); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(0, 0, cv.width, cv.height); }
      c.save(); c.fillStyle = '#000'; c.shadowColor = '#000';
      for (const o of this.shades) {
        c.shadowBlur = o.soft * PX; c.beginPath(); if (o.r) c.arc(X(o.x), Z(o.z), o.r * PX, 0, 7); else c.rect(X(o.x - o.w / 2), Z(o.z - o.d / 2), o.w * PX, o.d * PX); c.fill();
      }
      c.restore();
    }
    for (const o of this.ops) {
      if (o.k === 'r') {
        c.beginPath(); c.roundRect(X(o.x - o.w / 2), Z(o.z - o.d / 2), o.w * PX, o.d * PX, (o.rad ?? 0.15) * PX);
        if (o.fill) { c.fillStyle = o.fill; c.fill(); }
        if (o.stroke) { c.strokeStyle = o.stroke; c.lineWidth = (o.lw ?? 0.04) * PX; c.stroke(); }
      } else if (o.k === 'c') {
        c.beginPath(); c.arc(X(o.x), Z(o.z), o.r * PX, o.a0 ?? 0, o.a1 ?? Math.PI * 2);
        if (o.fill) { c.fillStyle = o.fill; c.fill(); }
        if (o.stroke) { c.strokeStyle = o.stroke; c.lineWidth = (o.lw ?? 0.04) * PX; c.stroke(); }
      } else {
        c.font = `${o.bold ? '700' : '500'} ${Math.round((o.size ?? 0.42) * PX)}px "Helvetica Neue", Arial, sans-serif`;
        c.textAlign = o.align || 'center'; c.textBaseline = 'middle'; c.fillStyle = o.color || '#c9cbd0';
        if ('letterSpacing' in c) c.letterSpacing = `${(o.ls ?? 0.02) * PX}px`;
        c.fillText(o.s, X(o.x), Z(o.z));
      }
    }
    // corner screws
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const px = X(sx * (W / 2 - 0.55)), pz = Z(sz * (D / 2 - 0.55)), gr = c.createRadialGradient(px - 2, pz - 2, 1, px, pz, 0.2 * PX);
      gr.addColorStop(0, '#6a6d74'); gr.addColorStop(1, '#1b1c20'); c.fillStyle = gr; c.beginPath(); c.arc(px, pz, 0.2 * PX, 0, 7); c.fill();
      c.strokeStyle = '#08080a'; c.lineWidth = 2; c.beginPath(); c.moveTo(px - 4, pz - 4); c.lineTo(px + 4, pz + 4); c.moveTo(px + 4, pz - 4); c.lineTo(px - 4, pz + 4); c.stroke();
    }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16;
    const top = new THREE.Mesh(G.plane, std({ map: tex, roughness: 0.48, metalness: 0.55, normalMap: brushed() }));
    top.scale.set(W - 0.5, 1, D - 0.5); top.material.map.repeat.set((W - 0.5) / W, (D - 0.5) / D); top.material.map.offset.set(0.25 / W, 0.25 / D);
    this.group.add(top);
    const body = new THREE.Mesh(rbox(W, H, D, 0.35), MAT.body); body.position.y = -H / 2 - 0.01; this.group.add(body);
    const plinth = new THREE.Mesh(rbox(W - 1.2, 0.6, D - 1.2, 0.2), MAT.dark); plinth.position.y = -H - 0.25; this.group.add(plinth);
    // every solid part casts a shadow; the panel receives them
    this.group.traverse((o) => { if (o.isMesh && o.material.isMeshStandardMaterial && o.material.visible && !o.material.transparent) o.castShadow = true; });
    top.castShadow = false; top.receiveShadow = true; body.receiveShadow = true;
    // parts only move when a control is operated: their matrices are refreshed then, not every frame
    this.group.traverse((o) => { if (o !== this.group) { o.updateMatrix(); o.matrixAutoUpdate = false; } });
    return this;
  }
}

// ---- rotary controls ------------------------------------------------------
// opts: r, h, def, steps (snap positions), center (detent at 0.5), color, line
export function knob(dev, id, x, z, o = {}) {
  id = PFX + id;
  const r = o.r ?? 0.75, h = o.h ?? 1.5, g = new THREE.Group();
  g.position.set(x, 0, z); dev.shade(x, z, { r: r * 1.1, soft: 0.5 + h * 0.5 });
  const body = new THREE.Mesh(knobGeo(r, h, o.flutes ?? (r > 1.2 ? 28 : 16)), o.mat || MAT.knob); body.position.y = 0.06; g.add(body);
  const collar = new THREE.Mesh(G.cyl, MAT.dark); collar.scale.set(r * 1.12, 0.06, r * 1.12); collar.position.y = 0.03; g.add(collar);
  const skirt = collar;
  const line = new THREE.Mesh(rbox(r * 0.14, 0.05, r * 0.72, 0.02), o.lineMat || MAT.white); line.position.set(0, h + 0.065, -r * 0.4); g.add(line);
  const side = new THREE.Mesh(rbox(r * 0.14, h * 0.62, 0.05, 0.02), o.lineMat || MAT.white); side.position.set(0, h * 0.6, -r * 0.86); g.add(side);
  dev.add(g);
  const ctl = reg({
    id, type: 'knob', dev, obj: g, steps: o.steps || 0, center: !!o.center, def: o.def ?? (o.center ? 0.5 : 0), label: o.label || id, fmt: o.fmt,
    value: 0, sweep: o.sweep ?? 5.2,
    set(v, silent) {
      v = Math.min(1, Math.max(0, v));
      if (this.steps) v = Math.round(v * (this.steps - 1)) / (this.steps - 1);
      const ch = v !== this.value; this.value = v;
      g.rotation.y = -(v - 0.5) * this.sweep; g.updateMatrix();
      if (ch && !silent) bus.set(id, this.steps ? Math.round(v * (this.steps - 1)) : v);
    },
  }, body, skirt);
  ctl.value = -1; ctl.set(ctl.def, true);
  return ctl;
}

export function encoder(dev, id, x, z, o = {}) {
  id = PFX + id;
  const r = o.r ?? 0.75, h = o.h ?? 1.3, g = new THREE.Group();
  g.position.set(x, 0, z); dev.shade(x, z, { r, soft: 0.5 + h * 0.5 });
  const body = new THREE.Mesh(G.cyl, o.mat || MAT.metal); body.scale.set(r, h, r); body.position.y = h / 2 + 0.05; g.add(body);
  for (let i = 0; i < 12; i++) { const n = new THREE.Mesh(G.box, MAT.dark); n.scale.set(0.06, h * 0.8, 0.06); const a = i / 12 * Math.PI * 2; n.position.set(Math.cos(a) * r, h / 2, Math.sin(a) * r); g.add(n); }
  dev.add(g);
  return reg({ id, type: 'enc', dev, obj: g, label: o.label || id, push: !!o.push, turn(d) { g.rotation.y -= d * 0.35; g.updateMatrix(); bus.enc(id, d); } }, body);
}

// ---- linear controls ------------------------------------------------------
// axis 'z' or 'x'; len = travel; inv: value 1 at the negative end
// steps: snap positions; spring: index/value to return to on release
export function fader(dev, id, x, z, o = {}) {
  id = PFX + id;
  const len = o.len ?? 6, ax = o.axis || 'z', cw = o.cw ?? 1.5, cd = o.cd ?? 0.9, ch = o.ch ?? 1.0;
  if (ax === 'z') dev.rect(x, z, o.slot ?? 0.28, len + cd, { fill: '#020202', rad: 0.12 }); else dev.rect(x, z, len + cd, o.slot ?? 0.28, { fill: '#020202', rad: 0.12 });
  const cap = new THREE.Group();
  const stem = new THREE.Mesh(G.box, MAT.dark); stem.scale.set(0.2, 0.5, 0.2); stem.position.y = 0.2; cap.add(stem);
  const b = new THREE.Mesh(ax === 'z' ? rbox(cw, ch, cd, 0.12) : rbox(cd, ch, cw, 0.12), o.mat || MAT.cap); b.position.y = ch / 2 + 0.25; cap.add(b);
  const mark = new THREE.Mesh(G.box, o.markMat || MAT.white); mark.position.y = ch + 0.255; cap.add(mark);
  if (ax === 'z') mark.scale.set(cw * 0.86, 0.03, 0.08); else mark.scale.set(0.08, 0.03, cw * 0.86);
  dev.add(cap);
  const track = new THREE.Mesh(G.plane, new THREE.MeshBasicMaterial({ visible: false }));
  if (ax === 'z') track.scale.set(cw * 1.1, 1, len + cd * 2); else track.scale.set(len + cd * 2, 1, cw * 1.1);
  track.position.set(x, 0.3, z); dev.add(track);
  const ctl = reg({
    id, type: 'fader', dev, obj: cap, len, ax, x, z, inv: !!o.inv, steps: o.steps || 0, spring: o.spring, def: o.def ?? 0, label: o.label || id, fmt: o.fmt, value: -1,
    set(v, silent) {
      v = Math.min(1, Math.max(0, v));
      if (this.steps) v = Math.round(v * (this.steps - 1)) / (this.steps - 1);
      const ch2 = v !== this.value; this.value = v;
      const p = ((this.inv ? 1 - v : v) - 0.5) * len;
      cap.position.set(ax === 'z' ? x : x + p, 0, ax === 'z' ? z + p : z); cap.updateMatrix();
      if (ch2 && !silent) bus.set(id, this.steps ? Math.round(v * (this.steps - 1)) : v);
    },
    // local coordinate along the travel -> value
    fromLocal(lx, lz) { const p = ((ax === 'z' ? lz - z : lx - x) / len) + 0.5; return this.inv ? 1 - p : p; },
  }, b, track);
  ctl.capMesh = b;
  ctl.set(ctl.def, true);
  return ctl;
}

// ---- buttons ----------------------------------------------------------------
// opts: w, d, h, round (radius), color (led colour), base (unlit colour), cap (text on top)
export function button(dev, id, x, z, o = {}) {
  id = PFX + id;
  const h = o.h ?? 0.35, col = new THREE.Color(o.color ?? 0xffffff);
  const mat = std({ color: o.ring ? 0x111112 : (o.base ?? 0x26272b), roughness: 0.42, metalness: 0.05, emissive: col, emissiveIntensity: 0 });
  const bw = o.w ?? 1.5, bd = o.d ?? 0.9;
  const m = new THREE.Mesh(o.round ? rcyl(o.round, h, 0.1) : rbox(bw, h, bd, 0.09), o.ring ? std({ color: 0x0c0c0e, roughness: 0.3, metalness: 0.2 }) : mat);
  const par = o.parent || dev.group, by = o.y ?? 0;
  if (!o.parent && !by) dev.shade(x, z, o.round ? { r: o.round * 1.08, soft: 0.6 } : { w: bw, d: bd, soft: 0.45 });
  m.position.set(x, by + h / 2 + 0.02, z); par.add(m);
  if (o.round && o.rim !== false) { const rim = new THREE.Mesh(G.cyl, o.rimMat || MAT.metal); rim.scale.set(o.round * 1.1, 0.1, o.round * 1.1); rim.position.set(x, by + 0.05, z); par.add(rim); }
  if (o.ring) {   // illuminated ring around a dark centre, like the transport buttons
    const rg = new THREE.Mesh(new THREE.RingGeometry(o.round * 0.74, o.round * 0.93, 64).rotateX(-Math.PI / 2), mat); rg.position.y = h / 2 + 0.004; m.add(rg);
  }
  let capMat = null;
  if (o.cap) {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 256 * ((o.round ? 1 : (o.d ?? 0.9) / (o.w ?? 1.5)));
    const c = cv.getContext('2d'); c.fillStyle = o.capColor || '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    const lines = String(o.cap).split('\n'), F = (px) => `700 ${px}px "Helvetica Neue", Arial, sans-serif`;
    c.font = F(100);
    const wide = Math.max(...lines.map((l) => c.measureText(l).width)) / 100;     // width per px of font size
    const fs = Math.min((o.capSize ?? 0.3) * 256, (o.round ? 0.62 : 0.84) * 256 / wide, 0.8 * cv.height / lines.length / 1.05);
    c.font = F(fs);
    lines.forEach((l, i) => c.fillText(l, 128, cv.height / 2 + (i - (lines.length - 1) / 2) * fs * 1.05));
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    capMat = new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.8, depthWrite: false, toneMapped: false, color: 0xd8d8d8 });
    const p = new THREE.Mesh(G.plane, capMat);
    if (o.round) p.scale.set(o.round * (o.ring ? 1.35 : 1.9), 1, o.round * (o.ring ? 1.35 : 1.9)); else p.scale.set(bw, 1, bd);
    p.position.y = h / 2 + 0.008; m.add(p);
  }
  return reg({
    id, type: 'btn', dev, obj: m, y0: m.position.y, label: o.label || id, down: false, lit: 0, toggleLocal: o.local,
    light(v, color) { if (color !== undefined) mat.emissive.set(color); if (v !== this.lit) { this.lit = v; mat.emissiveIntensity = v * (o.gain ?? 1.0); } },
    press(d, shift) { this.down = d; m.position.y = this.y0 - (d ? 0.12 : 0); m.updateMatrix(); bus.btn(id, d, shift); },
  }, m);
}

// touch strip split in `n` zones along x
export function strip(dev, id, x, z, w, d, n, o = {}) {
  id = PFX + id;
  const mat = std({ color: 0x0a0a0c, roughness: 0.25, metalness: 0.3, emissive: new THREE.Color(o.color ?? 0x2a7fff), emissiveIntensity: 0.05 });
  const m = new THREE.Mesh(G.box, mat); m.scale.set(w, 0.12, d); m.position.set(x, 0.06, z); dev.add(m);
  const segs = [];
  for (let i = 0; i < n; i++) {
    const sm = new THREE.Mesh(G.plane, new THREE.MeshBasicMaterial({ color: o.color ?? 0x2a7fff, transparent: true, opacity: 0.12 }));
    sm.scale.set(w / n - 0.12, 1, d - 0.16); sm.position.set(x - w / 2 + (i + 0.5) * w / n, 0.13, z); dev.add(sm); segs.push(sm);
  }
  return reg({
    id, type: 'strip', dev, obj: m, x, w, n, label: o.label || id, zone: -1,
    touch(i) { if (i === this.zone) return; this.zone = i; segs.forEach((s, k) => { s.material.opacity = k === i ? 0.9 : 0.12; }); bus.set(id, i); },
    show(i) { segs.forEach((s, k) => { s.material.opacity = k === i ? 0.9 : 0.12; }); },
    fromLocal(lx) { return Math.min(n - 1, Math.max(0, Math.floor((lx - (x - w / 2)) / w * n))); },
  }, m);
}

// ---- indicators -------------------------------------------------------------
export function led(dev, x, z, color = 0xff2a2a, s = 0.22, o = {}) {
  const mat = std({ color: 0x1a1a1a, roughness: 0.3, emissive: new THREE.Color(color), emissiveIntensity: 0 });
  const m = new THREE.Mesh(o.box ? G.box : G.cyl, mat);
  if (o.box) m.scale.set(o.w ?? s, 0.08, o.d ?? s); else m.scale.set(s / 2, 0.08, s / 2);
  m.position.set(x, 0.04, z); dev.add(m);
  let lit = -1;
  return { mesh: m, set(v, c) { if (c !== undefined) mat.emissive.set(c); if (v !== lit) { lit = v; mat.emissiveIntensity = v * 2.4; } } };
}

// vertical LED ladder from z0 (bottom) to z1 (top). level in dBFS-ish.
// One instanced mesh per ladder: a single draw call instead of one per segment.
const meterMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
export function meter(dev, x, z0, z1, n = 15, w = 0.42) {
  const im = new THREE.InstancedMesh(G.box, meterMat, n), m4 = new THREE.Matrix4(), on = [], off = new THREE.Color(0x0b0b0c), state = [], dBs = [];
  for (let i = 0; i < n; i++) {
    const db = -24 + i * (33 / (n - 1));          // -24 .. +9 dB around the 0 dB mark
    on.push(new THREE.Color(db > 6 ? 0xff2020 : db > 0 ? 0xff9a1f : 0x35e06a).multiplyScalar(2.4));      // brighter than white: it glows
    m4.makeScale(w, 0.06, Math.abs(z1 - z0) / n * 0.62); m4.setPosition(x, 0.03, z0 + (z1 - z0) * (i + 0.5) / n);
    im.setMatrixAt(i, m4); im.setColorAt(i, off); state.push(false); dBs.push(db);
  }
  im.frustumCulled = false; dev.add(im);
  return {
    set(amp) {
      const db = amp > 1e-5 ? 20 * Math.log10(amp / 0.35) : -99;   // 0 dB mark = nominal level
      let ch = false;
      for (let i = 0; i < n; i++) { const v = db >= dBs[i]; if (v !== state[i]) { state[i] = v; im.setColorAt(i, v ? on[i] : off); ch = true; } }
      if (ch) im.instanceColor.needsUpdate = true;
    },
  };
}

// canvas backed display surface (tilt in radians lifts the far edge)
export function display(dev, x, z, w, d, pw, ph, o = {}) {
  const cv = document.createElement('canvas'); cv.width = pw; cv.height = ph;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
  const m = new THREE.Mesh(o.round ? G.circle : G.plane, mat);
  if (o.round) m.scale.set(w / 2, 1, w / 2); else m.scale.set(w, 1, d);
  m.position.set(x, o.y ?? 0.03, z); if (o.tilt) m.rotation.x = o.tilt;
  (o.parent || dev.group).add(m);
  if (o.glass !== false) { const gl = new THREE.Mesh(m.geometry, GLASS); gl.scale.copy(m.scale); gl.position.copy(m.position); gl.position.y += 0.012; gl.rotation.copy(m.rotation); gl.raycast = () => {}; (o.parent || dev.group).add(gl); }
  return { mesh: m, cv, ctx: cv.getContext('2d'), tex, w: pw, h: ph, dirty() { tex.needsUpdate = true; } };
}

// ---- jog wheel ----------------------------------------------------------------
export function jog(dev, id, deck, x, z, o = {}) {
  id = PFX + id;
  const g = new THREE.Group(); g.position.set(x, 0, z); dev.add(g); dev.shade(x, z, { r: (o.R ?? 10.3) + 0.2, soft: 2.2 });
  const R = o.R ?? 10.3, RT = o.RT ?? 8.3;
  const base = new THREE.Mesh(G.cyl, MAT.dark); base.scale.set(R + 0.25, 0.5, R + 0.25); base.position.y = 0.25; g.add(base);
  const wheel = new THREE.Group(); g.add(wheel);
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(R - 0.55, R, 1.5, 128, 1, false), std({ color: 0x161618, roughness: 0.62, metalness: 0.35 }));
  ring.position.y = 1.2; wheel.add(ring);
  // finger notches around the outer ring; the part of each ball that sits inside the ring is left out
  const notch = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 7, 8, Math.PI / 2, Math.PI * 1.25).rotateX(Math.PI / 2), MAT.dark, 40), mtx = new THREE.Matrix4();
  for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2; mtx.makeRotationY(-a).setPosition(Math.cos(a) * (R - 0.22), 1.55, Math.sin(a) * (R - 0.22)); notch.setMatrixAt(i, mtx); }
  wheel.add(notch);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(RT + 0.25, 0.14, 12, 96).rotateX(Math.PI / 2), MAT.metal); rim.position.y = 1.95; wheel.add(rim);
  // top plate with printed tick marks so rotation is visible
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024; const c = cv.getContext('2d');
  c.fillStyle = '#101013'; c.fillRect(0, 0, 1024, 1024); c.translate(512, 512);
  for (let i = 0; i < 180; i++) {
    c.rotate(Math.PI * 2 / 180); c.fillStyle = i % 15 === 14 ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.13)';
    c.fillRect(-1.5, -500, i % 15 === 14 ? 4 : 2, i % 15 === 14 ? 46 : 26);
  }
  for (let r = 300; r < 470; r += 7) { c.strokeStyle = 'rgba(255,255,255,0.035)'; c.lineWidth = 2; c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); }
  const tt = new THREE.CanvasTexture(cv); tt.colorSpace = THREE.SRGBColorSpace; tt.anisotropy = 8;
  const top = new THREE.Mesh(G.circle, new THREE.MeshPhysicalMaterial({ map: tt, roughness: 0.36, metalness: 0.5, clearcoat: 0.6, clearcoatRoughness: 0.25, envMapIntensity: 0.6 })); top.scale.set(RT, 1, RT); top.position.y = 1.96; top.receiveShadow = true; wheel.add(top);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(R - 0.5, 0.2, 10, 128).rotateX(Math.PI / 2), std({ color: 0x1a1a1d, roughness: 0.5, metalness: 0.4 })); lip.position.y = 1.9; wheel.add(lip);
  const hub = new THREE.Mesh(G.cyl, MAT.dark); hub.scale.set(4.15, 0.2, 4.15); hub.position.y = 2.0; g.add(hub);
  const disp = display(dev, 0, 0, 7.9, 7.9, 384, 384, { round: true, parent: g, y: 2.12 });
  const ledRing = new THREE.Mesh(new THREE.RingGeometry(4.02, 4.28, 96).rotateX(-Math.PI / 2), std({ color: 0x111111, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0.6 }));
  ledRing.position.y = 2.115; g.add(ledRing);
  const baseRing = new THREE.Mesh(new THREE.TorusGeometry(R + 0.2, 0.12, 8, 128).rotateX(Math.PI / 2), MAT.metal); baseRing.position.y = 0.45; g.add(baseRing);
  const ctl = reg({ id, type: 'jog', dev, obj: g, wheel, deck, label: 'JOG', disp, ledRing, vel: 0, spin: 0, held: 0 }, top, ring);
  top.userData.kind = 1; ring.userData.kind = 2; hub.userData.ctl = ctl; hub.userData.kind = 1; hits.push(hub);
  disp.mesh.userData.ctl = ctl; disp.mesh.userData.kind = 1; hits.push(disp.mesh);
  return ctl;
}

// ---- turntable platter with a record ----------------------------------------
// Behaves like a jog for the pointer: the record surface is "touch" (scratch),
// the platter edge is "ring" (nudge). The wheel group is turned by the caller.
export function platter(dev, id, deck, x, z) {
  id = PFX + id;
  const g = new THREE.Group(); g.position.set(x, 0, z); dev.add(g); dev.shade(x, z, { r: 16.6, soft: 2.2 });
  const wheel = new THREE.Group(); g.add(wheel);
  const R = 16.6;
  const pl = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 1.5, 96), MAT.metal); pl.position.y = 1.0; wheel.add(pl);
  // strobe dots round the edge
  const dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 6, 5), MAT.dark, 90), mtx = new THREE.Matrix4();
  for (let i = 0; i < 90; i++) { const a = i / 90 * Math.PI * 2; mtx.makeTranslation(Math.cos(a) * R, 0.6 + (i % 2) * 0.55, Math.sin(a) * R); dots.setMatrixAt(i, mtx); }
  wheel.add(dots);
  const mat = new THREE.Mesh(G.circle, std({ color: 0x0b0b0c, roughness: 0.95 })); mat.scale.set(R - 0.3, 1, R - 0.3); mat.position.y = 1.76; wheel.add(mat);
  // the record: grooves that catch the light, with visible bands between tracks
  const cv = document.createElement('canvas'); cv.width = cv.height = 1024; const c = cv.getContext('2d');
  c.fillStyle = '#060607'; c.fillRect(0, 0, 1024, 1024); c.translate(512, 512);
  for (let r = 190; r < 500; r += 2.2) { c.strokeStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.06})`; c.lineWidth = 1; c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); }
  for (const r of [270, 352, 430]) { c.strokeStyle = 'rgba(0,0,0,0.9)'; c.lineWidth = 5; c.beginPath(); c.arc(0, 0, r, 0, 7); c.stroke(); }
  const g2 = c.createLinearGradient(-512, 0, 512, 0); g2.addColorStop(0, 'rgba(255,255,255,0)'); g2.addColorStop(0.5, 'rgba(255,255,255,0.10)'); g2.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g2; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 505, -0.5, 0.5); c.fill(); c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 505, Math.PI - 0.5, Math.PI + 0.5); c.fill();
  const rt = new THREE.CanvasTexture(cv); rt.colorSpace = THREE.SRGBColorSpace; rt.anisotropy = 8;
  const rec = new THREE.Mesh(G.circle, new THREE.MeshPhysicalMaterial({ map: rt, roughness: 0.32, metalness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.2, envMapIntensity: 0.7 })); rec.scale.set(15.1, 1, 15.1); rec.position.y = 1.86; rec.receiveShadow = true; wheel.add(rec);
  const label = display(dev, 0, 0, 10.2, 10.2, 256, 256, { round: true, parent: wheel, y: 1.875, glass: false });
  const pin = new THREE.Mesh(G.cyl, MAT.metal); pin.scale.set(0.36, 1.0, 0.36); pin.position.y = 2.2; wheel.add(pin);
  const ctl = reg({ id, type: 'jog', dev, obj: g, wheel, deck, label: 'PLATEAU (plaat = scratchen, rand = duwtje)', disp: label, vel: 0, spin: 0, held: 0, inertia: 0.1 }, rec, pl);
  rec.userData.kind = 1; pl.userData.kind = 2; label.mesh.userData.ctl = ctl; label.mesh.userData.kind = 1; hits.push(label.mesh);
  return ctl;
}

export function screenHit(id, mesh, label) {
  id = PFX + id;
  return reg({ id, type: 'screen', obj: mesh, label }, mesh);
}
