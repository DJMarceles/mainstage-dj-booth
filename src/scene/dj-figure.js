// One DJ as a single skinned mesh: every part (face, hair, shirt, hands, headphones)
// shares one geometry, one painted texture and one material, so a DJ costs one draw call.
// Units are centimetres from the floor. The figure faces +z; src/scene/dj.js turns it to the hall.
import * as THREE from 'three';

const PI = Math.PI, TAU = PI * 2;
const vec = (x, y, z) => new THREE.Vector3(x, y, z);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const bell = (v, s) => Math.exp(-(v * v) / (s * s));
const mix = (a, b, t) => a + (b - a) * t;

// bones, in the order of the skeleton. Every bone is unrotated in the modelled pose.
export const BONE = { base: 0, hips: 1, chest: 2, head: 3, upA: 4, foreA: 5, handA: 6, upB: 7, foreB: 8, handB: 9, lids: 10, tail: 11 };

// ---- texture atlas (1024 x 1024): head on top, then shirt front, hair strands and a few plain tiles
const ATLAS = 1024;
const TILE = { shirt: [0, 512, 512, 512], hair: [512, 512, 256, 512], skin: [768, 512, 256, 128], denim: [768, 640, 256, 128], plain: [768, 768, 256, 256] };
const tileUV = (name, u, v) => { const [x, y, w, h] = TILE[name], m = 5; return [(x + m + clamp(u) * (w - 2 * m)) / ATLAS, 1 - (y + m + (1 - clamp(v)) * (h - 2 * m)) / ATLAS]; };

// ---- head shape: half width, front and back depth at a height above the chin
const CHIN = 152.5, TOP = 27.5, HEAD_LOW = -0.6, HEAD_HIGH = 28.2;
const curve = (pts) => (y) => {      // smooth curve through [height, value] points
  let i = 1; while (i < pts.length - 1 && y > pts[i][0]) i++;
  const a = pts[Math.max(0, i - 2)], b = pts[i - 1], c = pts[i], d = pts[Math.min(pts.length - 1, i + 1)], h = c[0] - b[0], t = clamp((y - b[0]) / h);
  const m0 = (c[1] - a[1]) / (c[0] - a[0]) * h, m1 = (d[1] - b[1]) / (d[0] - b[0]) * h, t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * b[1] + (t3 - 2 * t2 + t) * m0 + (3 * t2 - 2 * t3) * c[1] + (t3 - t2) * m1;
};
function headShape(fem) {
  const j = fem ? 0.86 : 1;            // a narrower jaw
  const W = curve([[0, 0], [0.5, 2.6 * j], [1.6, 4.7 * j], [4, 6.9 * j], [6.5, 8 * mix(1, j, 0.7)], [9.5, 8.8 * mix(1, j, 0.35)], [13.5, 9.35], [17, 9.5], [20, 9.3], [23.5, 7.9], [26, 5], [27.2, 2.1], [27.5, 0]]);
  const F = curve([[0, 6.4], [0.5, 8.5], [1.6, 9.7], [4, 9.55], [6.5, 9.9], [9.5, 10], [13.5, 9.9], [16.8, 10.5], [20, 10.1], [23.5, 8], [26, 4.6], [27.2, 1.4], [27.5, -0.8]]);
  const B = curve([[0, 6.4], [0.5, 3.4], [1.6, 0], [4, -4.6], [6.5, -7.4], [9.5, -9.4], [13.5, -11], [17, -11.6], [20, -11.1], [23.5, -8.9], [26, -5.4], [27.2, -2.6], [27.5, -0.8]]);
  // angle 0 looks straight ahead; `out` moves the point away from the skull
  function point(a, y, out = 0, features = true) {
    const s = Math.sin(a), c = Math.cos(a), w = W(y), zf = F(y), zb = B(y), e = 0.92;
    let x = (w + out) * Math.sign(s) * Math.abs(s) ** e, z = (zf + zb) / 2 + ((zf - zb) / 2 + out) * Math.sign(c) * Math.abs(c) ** e;
    if (features && c > 0) {
      const ax = Math.abs(x), n = fem ? 0.82 : 1;
      z += n * curveNose(y) * bell(x, 0.85 + 0.45 * smooth(13.5, 10, y));                                  // bridge and tip of the nose
      z += n * 1.0 * bell(ax - 1.35, 0.62) * bell(y - 9.95, 0.75);                                        // nostril wings
      z -= 1.15 * bell(ax - 3.7, 2) * bell(y - 13.8, 1.35);                                             // eye sockets
      z += 0.62 * bell(ax - 3.75, 1.35) * bell(y - 13.9, 0.95);                                         // the eyeball behind the lids
      z += (fem ? 0.18 : 0.5) * bell(ax - 3.3, 2.4) * bell(y - 16.3, 0.85);                            // brows
      z += (fem ? 0.55 : 0.42) * bell(ax - 5.6, 1.9) * bell(y - 10.6, 1.8);                            // cheekbones
      z += 0.5 * bell(x, 2.5) * bell(y - 6.5, 1.35) + 0.22 * bell(x, 1.9) * (bell(y - 7.4, 0.5) + bell(y - 5.4, 0.55));      // lips
      z -= 0.3 * bell(x, 2) * bell(y - 3.9, 0.55); z += (fem ? 0.35 : 0.75) * bell(x, 2.1) * bell(y - 2, 1.2);                // chin
    }
    return vec(x, y, z);
  }
  return { W, point };
}
const curveNose = curve([[8.5, 0], [9.2, 0.7], [9.9, 2.9], [10.6, 3.05], [12, 2.05], [13.6, 1.15], [15.4, 0.55], [17, 0.1], [18, 0]]);

// texture columns are spread evenly over the vertex columns, which are denser at the face
const SPREAD = 1.6;
const angleAt = (k) => PI * Math.sign(k) * Math.abs(k) ** SPREAD, colAt = (a) => Math.sign(a) * (Math.abs(a) / PI) ** (1 / SPREAD);
const headV = (y) => (y - HEAD_LOW) / (HEAD_HIGH - HEAD_LOW);

// where the hair starts, as a height above the chin for every direction
function hairline(style) {
  const table = {
    swept: [[0, 21.6], [0.45, 21.4], [0.8, 20], [1.05, 17.2], [1.3, 12.5], [1.5, 12.2], [1.75, 14.2], [2.05, 7.5], [2.5, 3.6], [PI, 3]],
    quiff: [[0, 21.8], [0.5, 21.5], [0.85, 19.8], [1.1, 17], [1.32, 11.6], [1.48, 11.6], [1.75, 14.6], [2.05, 9.5], [2.5, 5.6], [PI, 5]],
    long: [[0, 22], [0.4, 21], [0.75, 17.2], [0.95, 9], [1.15, -6], [1.4, -13], [2, -16], [2.6, -18], [PI, -18.5]],
    pony: [[0, 21.4], [0.5, 21], [0.9, 19], [1.15, 16.6], [1.35, 13.8], [1.55, 14.4], [1.8, 14.2], [2.1, 8.5], [2.6, 5], [PI, 4.6]],
  }[style], f = curve(table);
  return (a) => f(Math.abs(a));
}

// ---- everything flat about the figure is painted once: face, stubble, shirt print, strands, denim
function paintAtlas(look, fem, shape) {
  const cv = document.createElement('canvas'); cv.width = cv.height = ATLAS;
  const c = cv.getContext('2d', { willReadFrequently: true }), W = ATLAS, H = 512;
  const css = (hex, k = 1) => { const q = new THREE.Color(hex); return `rgb(${[q.r, q.g, q.b].map((v) => Math.round(clamp(v ** (1 / 2.2) * k) * 255)).join()})`; };
  const rgb = (hex) => [hex >> 16 & 255, hex >> 8 & 255, hex & 255];
  const skin = rgb(look.skin), hair = rgb(look.hair), beard = rgb(look.beardCol ?? look.hair), line = hairline(look.style);

  // skin, blush, stubble and the scalp under the hair, one pixel at a time
  const img = c.createImageData(W, H), d = img.data;
  for (let py = 0; py < H; py++) {
    const y = HEAD_LOW + (1 - py / H) * (HEAD_HIGH - HEAD_LOW), w = shape.W(clamp(y, 0, TOP));
    for (let px = 0; px < W; px++) {
      const a = angleAt(px / W * 2 - 1), aa = Math.abs(a), front = Math.cos(a) > 0, x = front ? w * Math.sin(aa) ** 0.92 : w, n = Math.random(), q = (py * W + px) * 4;
      let r = skin[0], g = skin[1], b = skin[2], k = 1 + (n - 0.5) * 0.025;
      if (front) {
        k -= 0.13 * bell(x - 3.6, 2) * bell(y - 14.8, 1.1) + 0.12 * bell(x - 1.7, 0.7) * bell(y - 12.6, 2) + 0.16 * bell(x, 1.7) * bell(y - 8.9, 0.5) + 0.12 * bell(x, 1.8) * bell(y - 4.1, 0.5);
        k += 0.06 * bell(x, 0.6) * bell(y - 11.5, 2.4) + 0.04 * bell(x, 3) * bell(y - 19, 1.6);
        const blush = (fem ? 0.2 : 0.11) * bell(x - 5.7, 2.1) * bell(y - 10.4, 1.7) + 0.09 * bell(x, 1.4) * bell(y - 10, 0.9);
        g *= 1 - blush; b *= 1 - blush * 0.9;
      }
      k -= 0.25 * smooth(3.5, 0, y) * smooth(0.2, 1.1, aa) + 0.12 * smooth(1.0, 1.45, aa) * smooth(16, 5, y);
      if (look.beard && aa < 1.75) {
        // jaw line up to the sideburn, a moustache and the chin; the lips stay free
        const top = aa > 1 ? mix(7.6, 13.5, smooth(1, 1.42, aa)) : mix(4.7, 7.6, smooth(0.25, 1, aa));
        let m = smooth(top + 0.7, top - 0.7, y) * smooth(1.75, 1.45, aa);
        m = Math.max(m, smooth(4.2, 3.3, x) * smooth(7.5, 7.9, y) * smooth(9.2, 8.5, y), smooth(4.4, 3.6, x) * smooth(3.1, 3.5, x) * smooth(9, 8, y));
        if (x < 3.5) m *= 1 - bell(x, 3.1) * bell(y - 6.2, 1.25);
        const strong = look.beard === 'short' ? 0.9 : 0.42, grain = look.beard === 'short' ? 0.75 + 0.25 * n : 0.35 + n * 0.9;
        const m2 = clamp(m * strong * grain); r = mix(r, beard[0], m2); g = mix(g, beard[1], m2); b = mix(b, beard[2], m2);
      }
      const h = smooth(line(a) - 1.1, line(a) + 0.7, y + (n - 0.5) * 0.9);
      if (h > 0) { r = mix(r, hair[0] * 0.8, h); g = mix(g, hair[1] * 0.8, h); b = mix(b, hair[2] * 0.8, h); }
      d[q] = clamp(r * k, 0, 255); d[q + 1] = clamp(g * k, 0, 255); d[q + 2] = clamp(b * k, 0, 255); d[q + 3] = 255;
    }
  }
  c.putImageData(img, 0, 0);

  // drawing helpers in face coordinates: x to the side, y above the chin
  const P = (x, y) => [(0.5 + colAt(Math.sign(x) * Math.asin(clamp(Math.abs(x) / shape.W(y)) ** (1 / 0.92))) / 2) * W, (1 - headV(y)) * H];
  const path = (pts, closed = true) => {      // a smooth line through face points
    const q = new THREE.CatmullRomCurve3(pts.map(([x, y]) => vec(x, y, 0)), closed, 'centripetal').getPoints(48);
    c.beginPath(); q.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...P(p.x, p.y))); if (closed) c.closePath();
  };
  const oval = (x, y, rx, ry) => { c.beginPath(); for (let i = 0; i <= 28; i++) { const t = i / 28 * TAU; c[i ? 'lineTo' : 'moveTo'](...P(x + Math.cos(t) * rx, y + Math.sin(t) * ry)); } c.closePath(); };
  const stroke = (pts, col, w) => { path(pts, false); c.strokeStyle = col; c.lineWidth = w; c.stroke(); };
  c.lineCap = c.lineJoin = 'round';
  for (const s of [-1, 1]) {
    const m = (pts) => pts.map(([x, y]) => [s * x, y]), eye = m([[2.05, 13.55], [2.85, 14.4], [3.85, 14.82], [4.95, 14.5], [5.6, 13.72], [4.9, 13.2], [3.8, 13.02], [2.8, 13.18]]);
    // eye: white, iris, pupil and two highlights, under a shadow from the upper lid
    c.save(); path(eye); c.fillStyle = '#e9e4e0'; c.fill(); c.clip();
    oval(s * 3.85, 13.95, 0.98, 0.98); c.fillStyle = css(look.eyes, 0.55); c.fill();
    oval(s * 3.85, 13.88, 0.76, 0.76); c.fillStyle = css(look.eyes, 1.15); c.fill();
    oval(s * 3.85, 13.95, 0.42, 0.42); c.fillStyle = '#070506'; c.fill();
    oval(s * 3.85 + 0.32, 14.3, 0.2, 0.2); c.fillStyle = '#ffffff'; c.fill(); oval(s * 3.85 - 0.3, 13.55, 0.1, 0.1); c.fillStyle = '#ffffffaa'; c.fill();
    c.restore(); stroke(m([[2.1, 14.2], [2.95, 14.75], [3.85, 15.05], [4.95, 14.75], [5.6, 14.1]]), 'rgba(20,8,6,0.32)', 9);
    stroke(m([[2.05, 13.6], [2.85, 14.42], [3.85, 14.84], [4.95, 14.52], [fem ? 6.15 : 5.65, fem ? 14.15 : 13.72]]), '#120a09', fem ? 8 : 5);
    stroke(m([[2.3, 13.25], [3.1, 13.1], [3.9, 13.02], [4.9, 13.2], [5.55, 13.7]]), 'rgba(50,20,16,0.55)', 2.4);
    stroke(m([[2.4, 15.05], [3.3, 15.55], [4.3, 15.65], [5.5, 15.15]]), 'rgba(70,28,18,0.4)', 2.5);
    // brow: short hairs along a tapered arc
    const browY = (x) => (fem ? 16.75 : 16.35) + (fem ? 0.6 : 0.4) * Math.sin(clamp((x - 1.7) / 4.9) * PI) - 0.07 * (x - 1.7) ** 2 * (x > 3.6 ? 0.55 : 0.2), browCol = css(look.brow ?? look.hair, 0.72);
    c.strokeStyle = browCol; c.lineWidth = 1.5; c.globalAlpha = 0.6;
    for (let i = 0; i < 230; i++) { const x = 1.8 + Math.random() * 4.5, th = (fem ? 0.26 : 0.42) * (1 - ((x - 3.2) / 4.6) ** 2), y = browY(x) + (Math.random() - 0.5) * 2 * th; c.beginPath(); c.moveTo(...P(s * x, y - 0.15)); c.lineTo(...P(s * (x + 0.5), y + (x < 3 ? 0.22 : 0.04))); c.stroke(); }
    c.globalAlpha = 1;
    oval(s * 0.95, 9.05, 0.42, 0.22); c.fillStyle = 'rgba(45,14,10,0.7)'; c.fill();                                        // nostril
    stroke(m([[1.95, 9.4], [2.6, 8.6], [3.5, 7.5]]), 'rgba(80,32,22,0.17)', 5);
  }
  // mouth: a wide smile with teeth, or a calm closed one
  const lip = look.lips ?? 0xa8584c;
  if (look.smile) {
    path([[-3.25, 7.05], [-1.7, 7.35], [-0.55, 7.6], [0, 7.4], [0.55, 7.6], [1.7, 7.35], [3.25, 7.05], [2.3, 5.6], [0.9, 4.85], [0, 4.75], [-0.9, 4.85], [-2.3, 5.6]]); c.fillStyle = css(lip); c.fill();
    c.save(); path([[-2.75, 6.8], [-1.3, 6.85], [0, 6.75], [1.3, 6.85], [2.75, 6.8], [1.9, 5.85], [0, 5.45], [-1.9, 5.85]]); c.fillStyle = '#2a0c0d'; c.fill(); c.clip();
    path([[-2.35, 6.9], [0, 6.95], [2.35, 6.9], [1.7, 6.1], [0, 5.85], [-1.7, 6.1]]); c.fillStyle = '#f2ede6'; c.fill();
    c.strokeStyle = 'rgba(120,90,80,0.25)'; c.lineWidth = 1.4; for (const x of [-1.5, -0.95, -0.45, 0, 0.45, 0.95, 1.5]) { c.beginPath(); c.moveTo(...P(x, 7)); c.lineTo(...P(x * 0.95, 5.9)); c.stroke(); }
    c.restore();
  } else {
    path([[-2.7, 6.45], [-1.4, 6.95], [-0.5, 7.25], [0, 7.05], [0.5, 7.25], [1.4, 6.95], [2.7, 6.5], [1.5, 5.6], [0, 5.3], [-1.5, 5.6]]); c.fillStyle = css(lip); c.fill();
    stroke([[-2.85, 6.45], [-1.2, 6.4], [0, 6.32], [1.2, 6.42], [2.95, 6.65]], 'rgba(45,12,12,0.8)', 3.4);
  }
  stroke([[-1, 5.15], [0, 5.02], [1, 5.15]], 'rgba(255,220,210,0.28)', 4);

  // tile painter: draws in tile pixels
  const tile = (name, paint) => { const [x, y, w, h] = TILE[name]; c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); paint(w, h); c.restore(); };
  const noise = (w, h, n, a, len = 1) => { for (let i = 0; i < n; i++) { c.fillStyle = Math.random() < 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.6})`; c.fillRect(Math.random() * w, Math.random() * h, 1, len); } };
  tile('hair', (w, h) => {
    c.fillStyle = css(look.hair, 0.9); c.fillRect(0, 0, w, h);
    for (let i = 0; i < 420; i++) { const x = Math.random() * w, lit = Math.random(); c.strokeStyle = lit > 0.6 ? css(look.hair, look.hair >> 16 < 64 ? 2.1 : 1.3) : css(look.hair, 0.55); c.globalAlpha = 0.16 + Math.random() * 0.4; c.lineWidth = 0.8 + Math.random() * 2; c.beginPath(); c.moveTo(x, -4); c.bezierCurveTo(x + 8, h * 0.3, x - 8, h * 0.7, x + (Math.random() - 0.5) * 14, h + 4); c.stroke(); }
    c.globalAlpha = 1; const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,0.05)'); g.addColorStop(1, 'rgba(0,0,0,0.28)'); c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
  tile('skin', (w, h) => { c.fillStyle = css(look.skin, 0.98); c.fillRect(0, 0, w, h); noise(w, h, 2500, 0.03); });
  tile('denim', (w, h) => { c.fillStyle = css(look.pants); c.fillRect(0, 0, w, h); noise(w, h, 9000, 0.06, 3); });
  tile('plain', (w, h) => { c.fillStyle = '#ffffff'; c.fillRect(0, 0, w, h); });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const shirt = (logo) => tile('shirt', (w, h) => {
    c.fillStyle = css(look.shirt); c.fillRect(0, 0, w, h); noise(w, h, 16000, 0.035);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#e9e9ea'; c.globalAlpha = 0.92;
    const text = (s, y, size, gap = 0) => { c.font = `700 ${size}px "Helvetica Neue", Arial, sans-serif`; if ('letterSpacing' in c) c.letterSpacing = gap + 'px'; c.fillText(s, w / 2, y); };
    if (look.print === 'graphic' && logo) { const k = 236 / logo.width; c.drawImage(logo, w / 2 - 118, 168 - logo.height * k / 2, 236, logo.height * k); }
    if (look.print === 'text') { text('HOLY HOUSE KNOCKERS', 158, 17, 2); c.fillRect(w / 2 - 112, 174, 224, 2.5); text('MAINSTAGE', 192, 14, 5); }
    if (look.print === 'small' && logo) { const k = 70 / logo.width; c.drawImage(logo, w / 2 + 48, 128, 70, logo.height * k); }
    c.globalAlpha = 1;
  });
  shirt(null);
  if (look.print === 'graphic' || look.print === 'small') { const im = new Image(); im.onload = () => { shirt(im); tex.needsUpdate = true; }; im.src = 'assets/logo.png'; }
  return tex;
}

// ---- mesh builder: grids of points with texture, tint, surface and bone weights
class Sculpt {
  constructor() { this.pos = []; this.uv = []; this.col = []; this.surf = []; this.si = []; this.sw = []; this.idx = []; this.weld = []; }
  // fn(u, v) returns { p, uv, col, surf, bones }. A closed grid wraps round in u. `flip` turns it inside out.
  grid(nu, nv, fn, { closed = true, flip = false } = {}) {
    const start = this.pos.length / 3, at = (i, j) => start + j * (nu + 1) + i;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const o = fn(i / nu, j / nv), b = o.bones, sum = b.reduce((s, x) => s + x[1], 0) || 1;
      this.pos.push(o.p.x, o.p.y, o.p.z); this.uv.push(...o.uv); this.col.push(...(o.col ?? [1, 1, 1])); this.surf.push(...(o.surf ?? [0.75, 0]));
      for (let q = 0; q < 4; q++) { this.si.push(b[q]?.[0] ?? 0); this.sw.push((b[q]?.[1] ?? 0) / sum); }
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), d = at(i + 1, j + 1);
      if (flip) this.idx.push(a, c, b, b, c, d); else this.idx.push(a, b, c, b, d, c);
    }
    if (closed) for (let j = 0; j <= nv; j++) this.weld.push([at(0, j), at(nu, j)]);
    for (const j of [0, nv]) {        // a row that shrinks to one point gets one normal
      const p = (i) => this.pos.slice(at(i, j) * 3, at(i, j) * 3 + 3), a = p(0), b = p(Math.floor(nu / 2)), c = p(Math.floor(nu / 4));
      if (closed && Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) + Math.hypot(a[0] - c[0], a[1] - c[1], a[2] - c[2]) < 1e-3) this.weld.push(Array.from({ length: nu + 1 }, (_, i) => at(i, j)));
    }
  }
  // a tube along a list of { p, r, r2, ... } rows, kept free of twist. r: sideways, r2: in the direction of `face`
  tube(n, rows, face, fn) {
    const N = rows.length, frames = [];
    const f = face.clone();
    rows.forEach((row, i) => {
      const dir = rows[Math.min(i + 1, N - 1)].p.clone().sub(rows[Math.max(i - 1, 0)].p).normalize();
      f.addScaledVector(dir, -f.dot(dir)).normalize(); frames.push([f.clone(), dir.clone().cross(f)]);
    });
    this.grid(n, N - 1, (u, v) => {
      const i = Math.round(v * (N - 1)), row = rows[i], a = u * TAU, [fz, fx] = frames[i];
      const p = row.p.clone().addScaledVector(fx, Math.sin(a) * row.r).addScaledVector(fz, Math.cos(a) * (row.r2 ?? row.r));
      return { p, ...fn(row, u, i, a) };
    }, { flip: true });
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3)); g.setAttribute('surf', new THREE.Float32BufferAttribute(this.surf, 2));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.idx); g.computeVertexNormals();
    const n = g.attributes.normal, s = vec();
    for (const ids of this.weld) { s.set(0, 0, 0); for (const i of ids) s.add(tmp.fromBufferAttribute(n, i)); s.normalize(); for (const i of ids) n.setXYZ(i, s.x, s.y, s.z); }
    return g;
  }
}
const tmp = vec();

// `outer`: the side (-1 or 1, in the figure's own space) of the arm that is in the air
export function buildFigure(look, fem, outer) {
  const S = new Sculpt(), shape = headShape(fem), { chest, head, base, hips } = BONE;
  const SW = fem ? 15.2 : 19.4, SY = fem ? 139 : 139.5, slim = fem ? 0.8 : 1;                      // shoulder joint
  const flat = (hex, k = 1) => { const q = new THREE.Color(hex); return [q.r * k, q.g * k, q.b * k]; };
  const onHead = [[head, 1]];
  const plain = tileUV('plain', 0.5, 0.5);

  // ---- legs, shoes and hips
  for (const s of [-1, 1]) {
    const hx = s * (fem ? 7.3 : 8.3), row = (y, r, r2, x, z) => ({ p: vec(x, y, z), r, r2 }), k = fem ? 0.93 : 1;
    S.tube(14, [row(94, 8.2, 9.6, hx, 0), row(86, 8.9 * k, 9.9, hx * 1.02, 0), row(70, 8.5 * k, 9.2, hx * 1.05, 0.6), row(52, 6.9 * k, 7.2, hx * 1.08, 1.4), row(46, 6.8 * k, 7, hx * 1.08, 1.2), row(34, 6.6 * k, 6.9, hx * 1.1, -0.4), row(20, 5.6 * k, 6, hx * 1.12, -0.6), row(10, 5.7 * k, 6.4, hx * 1.13, 0), row(7.5, 6 * k, 6.8, hx * 1.13, 0.4)], vec(0, 0, 1),
      (r, u, i) => ({ uv: tileUV('denim', u, i / 8), surf: [0.9, 0], bones: [[base, 1 - smooth(34, 92, r.p.y)], [hips, smooth(34, 92, r.p.y)]] }));
    S.grid(16, 7, (u, v) => {        // shoe with a light sole
      const a = u * TAU, t = [0, 0.02, 0.16, 0.2, 0.45, 0.75, 0.95, 1][Math.round(v * 7)], y = t * 9.5, taper = t < 0.18 ? 1 : 1 - 0.55 * ((t - 0.18) / 0.82) ** 1.6, f = Math.cos(a);
      const w = 5.1 * taper * (v === 0 || v === 1 ? 0 : 1), l = (f > 0 ? 15.5 * (1 - 0.52 * smooth(0.25, 0.8, t)) : 7.5) * (v === 0 || v === 1 ? 0 : 1);
      return { p: vec(hx * 1.13 + Math.sin(a) * w, y, 1 + f * l), uv: plain, col: t < 0.18 ? [0.62, 0.62, 0.6] : [0.035, 0.035, 0.04], surf: [0.6, 0], bones: [[base, 1]] };
    });
  }
  const ring = (n, rows, fn) => S.grid(n, rows.length - 1, (u, v) => {      // horizontal ellipses: [height, half width, half depth, z]
    const j = Math.round(v * (rows.length - 1)), [y, w, dd, z = 0] = rows[j], a = u * TAU - PI, p = vec(Math.sin(a) * w, y, z + Math.cos(a) * dd);
    return { p, ...fn(p, j, a, u, v) };
  });
  ring(18, [[80, 6, 6], [83, 15 * mix(1, slim, 0.4), 9.8], [90, 16 * mix(1, slim, 0.45), 10.2], [97, 14.5 * mix(1, slim, 0.6), 9]], (p, j, a, u, v) => ({ uv: tileUV('denim', u, v), surf: [0.9, 0], bones: [[hips, 1]] }));

  // ---- shirt: folds at the waist and under the arms, a neckline that dips at the front
  const torso = fem
    ? [[84, 15.9, 11.6], [84.6, 16.6, 12.2], [90, 16.6, 12], [97, 14.8, 10.8], [104, 13.2, 9.8], [110, 13.2, 10], [116, 14.4, 11, 0.4], [121, 15.6, 12.2, 0.8], [126, 16.4, 12.6, 1], [130, 16.6, 12, 0.6], [134, 16.4, 10.8, 0.2], [138, 15.6, 9.5, -0.3], [141, 13.4, 8.4, -0.7], [143.4, 10.4, 7.4, -0.9], [145.4, 8.1, 6.9, -0.9], [146.4, 7.2, 6.6, -0.8], [146.2, 6.6, 6.1, -0.8], [144.6, 6.2, 5.7, -0.8]]
    : [[82, 17.4, 12.2], [82.6, 18.1, 12.9], [88, 18, 12.8], [95, 17.2, 12.2], [102, 16.7, 11.8], [108, 17.1, 12], [114, 18.2, 12.7, 0.3], [119, 19.3, 13.4, 0.7], [124, 20.6, 13.8, 0.9], [129, 21.4, 13.4, 0.7], [134, 21.2, 12, 0.2], [138.5, 20, 10.4, -0.3], [142, 16.6, 9.2, -0.8], [144.3, 11.8, 8.3, -1], [146.6, 9, 7.6, -1], [147.7, 8, 7.2, -0.9], [147.4, 7.3, 6.6, -0.9], [145.6, 6.9, 6.2, -0.9]];
  ring(40, torso, (p, j, a, u) => {
    const f = Math.cos(a), sd = Math.sin(a), y = p.y, r = 1 + 0.024 * (Math.sin(y * 0.62 + 3.2 * Math.sin(a * 2 + 0.7)) * bell(y - 97, 13) * 1.7 + Math.sin(sd * 7 - y * 0.55) * bell(y - 123, 9) * smooth(0.35, 0.9, Math.abs(sd)) * 1.6 + 0.7 * Math.sin(a * 5 + y * 0.2) * smooth(100, 84, y));
    p.x *= r; p.z *= r;
    if (fem && f > 0) p.z += 1.9 * bell(Math.abs(p.x) - 6.4, 4.2) * bell(y - 125, 5.6);
    else if (f > 0) p.z += 0.7 * bell(Math.abs(p.x) - 8, 5) * bell(y - 129, 6);
    if (j >= torso.length - 6) p.y -= (fem ? 6.2 : 3.6) * Math.max(f, 0) ** 3 * smooth(torso.length - 7, torso.length - 3, j);
    const e = smooth(94, 118, y), shade = j >= torso.length - 2 ? 0.45 : j >= torso.length - 4 ? 0.8 : 1 - 0.3 * bell(y - 127, 7) * smooth(0.78, 0.98, Math.abs(sd));
    const fx = f > 0 ? p.x : Math.sign(p.x || 1) * 19.5;                    // the back continues the plain edge of the print
    return { uv: tileUV('shirt', 0.5 + fx / 40, (y - 104) / 44), col: [shade, shade, shade], surf: [0.92, 0], bones: [[hips, 1 - e], [chest, e]] };
  });

  // ---- neck, head and ears
  const skinTone = (k) => [k, k, k];
  ring(18, [[132, fem ? 9 : 11, 7.6, 1.2], [138, fem ? 8.6 : 10, 7.4, 0], [142, 6.6 * mix(1, slim, 0.8), 6.5, -1], [146, 5.5 * mix(1, slim, 0.8), 5.8, -1.2], [150, 5.3 * mix(1, slim, 0.8), 5.6, -0.9], [154, 5.5 * mix(1, slim, 0.8), 5.8, -0.6], [158, 6 * mix(1, slim, 0.8), 6.4, -0.8]], (p, j, a, u, v) => {
    const k = 1 - 0.42 * smooth(145, 153, p.y) * (0.6 + 0.4 * Math.cos(a)), e = smooth(144, 153, p.y);
    if (!fem && Math.cos(a) > 0.9 && j === 4) p.z += 0.7;
    return { uv: tileUV('skin', u, v), col: skinTone(k), surf: [0.6, 0], bones: [[chest, 1 - e], [head, e]] };
  });
  const up = (p) => { p.y += CHIN; return p; };
  S.grid(52, 36, (u, v) => {
    const k = u * 2 - 1, t = v < 0.72 ? v / 0.72 * 0.66 : 0.66 + (v - 0.72) / 0.28 * 0.34, y = TOP * t, a = angleAt(k);
    return { p: up(shape.point(a, y)), uv: [u, 0.5 + headV(y) / 2], surf: [0.52, 0], bones: onHead };
  });
  for (const s of [-1, 1]) S.grid(12, 6, (u, v) => {      // a rounded shell with a hollow centre
    const a = u * TAU, r = [1, 1.02, 0.92, 0.68, 0.42, 0.2, 0][Math.round(v * 6)], o = [-0.6, 0.5, 1.05, 0.75, 0.25, 0.2, 0.2][Math.round(v * 6)], low = Math.sin(a) < 0 ? 0.78 : 1;
    return { p: up(vec(s * (9 + o + 0.5 * Math.cos(a) * -0.6), 12.6 + Math.sin(a) * r * 3, -0.9 + Math.cos(a) * r * 1.9 * low - Math.sin(a) * 0.5)), uv: tileUV('skin', 0.5, 0.5), col: [1, 0.9, 0.87].map((q) => q * (r < 0.6 ? 0.66 : 0.98)), surf: [0.55, 0], bones: onHead };
  }, { flip: s < 0 });
  // eyelids: folded into a thin line above the eye, unfolded for a blink. The lash line is their lower edge.
  const LID = 14.95;
  for (const s of [-1, 1]) S.grid(8, 4, (u, v) => {
    const x = 2 + u * 3.75, y = LID - v * (1.95 - 0.5 * Math.abs(u * 2 - 1) ** 2) - 0.75 * (u * 2 - 1) ** 2 * (1 - v), a = s * Math.asin(clamp(x / shape.W(y)) ** (1 / 0.92)), p = shape.point(a, y);
    p.z += 0.2; const k = v > 0.8 ? 0.05 : 0.86;
    return { p: up(p), uv: tileUV('skin', 0.5, 0.5), col: [k, k * 0.96, k * 0.94], surf: [0.6, 0], bones: [[BONE.lids, 1]] };
  }, { closed: false, flip: s > 0 });

  // ---- hair: a shell over the skull with volume per style
  const style = look.style, line = hairline(style), long = style === 'long';
  const volume = {
    swept: (a, t) => 1 + 1.5 * bell(a, 1.2) * bell(t - 0.35, 0.32) + 1.2 * bell(Math.abs(a) - PI, 1.1) * (1 - t),
    quiff: (a, t) => 0.4 + 0.8 * smooth(0.2, 0.6, t),
    long: (a, t) => 1.35 + 0.9 * bell(Math.abs(a) - 0.7, 0.8) * bell(t - 0.7, 0.3),
    pony: (a, t) => 0.75 + 0.5 * bell(t - 0.8, 0.3),
  }[style];
  // strands: combed back they run over the head from front to back, long hair falls from the parting
  const strand = (a, p) => (long ? a : Math.atan2(p.x, p.y - 9)), wave = (x) => Math.abs(((x % 2) + 2) % 2 - 1);
  S.grid(56, 19, (u, v) => {
    const a = (u * 2 - 1) * PI, y0 = line(a), t = v < 0.12 ? v / 0.12 * 0.05 : 0.05 + (v - 0.12) / 0.88 * 0.95, tt = Math.sin(t * PI / 2) ** 0.85, y = mix(y0, TOP, tt);
    let th = volume(a, t) * smooth(-0.02, 0.09, v) - (v === 0 ? 0.35 : 0);
    const q = strand(a, shape.point(a, Math.max(y, 0), 1, false)), lock = Math.sin(q * 14 + Math.sin(q * 5) * 1.3) * 0.62 + Math.sin(q * 31 + t * 2) * 0.38;
    th += (style === 'swept' ? 0.55 : 0.4) * lock * smooth(0, 0.16, v) * (long ? smooth(1, 0.8, v) : 1);
    let p, bones = onHead;
    if (long && y < 12) {                 // hangs down past the ears, with a wave and slightly inward tips
      const drop = 12 - y, q = shape.point(a, 12, mix(-3, th + 0.5, smooth(0, 0.14, v)), false), k = 1 + 0.012 * drop - 0.012 * Math.max(0, drop - 14) ** 1.25;
      p = vec(q.x * k + 0.5 * Math.sin(y * 0.42 + a * 2), y, q.z * k + 0.55 * Math.cos(y * 0.5 + a * 3) - 0.09 * drop * (Math.cos(a) < 0 ? 1 : 0.2));
      const e = smooth(6, 26, drop); bones = [[head, 1 - e], [BONE.tail, e]];
    } else {
      const lift = clamp((y - 14) / (TOP - 14));
      p = shape.point(a, Math.max(y, 0), th * Math.sqrt(1 - lift * lift), false); p.y += th * lift;
      // the front is combed up and back
      const front = style === 'quiff' ? 4.2 * bell(a, 0.95) : style === 'swept' ? 2 * bell(a, 1.2) : 0;
      p.y += front * smooth(0, 0.3, t) * smooth(1.35, 0.35, t) * (1 + 0.16 * lock); p.z -= front * 0.28 * smooth(0.1, 0.8, t);
    }
    if (long) p.y -= 0.7 * bell(p.x - 1.6, 0.8) * smooth(0.5, 0.8, t) * smooth(-7, 0, p.z);      // the parting
    const k = (0.7 + 0.3 * smooth(0, 0.2, v)) * (0.88 + 0.16 * lock);
    return { p: up(p), uv: tileUV('hair', wave(q / 3.2 + 0.5 + (long ? 1.2 * smooth(0.14, 0, v) : 0)), long ? 1 - (p.y + 20) / 52 : 0.5 + p.z / 28), col: [k, k, k], surf: [0.6, 0], bones };
  });
  if (style === 'pony') {
    const rows = [[17, -10, 0], [19.5, -12.6, 2.6], [20, -15.5, 3.4], [16, -19, 3.7], [9, -20.6, 3.8], [1, -20.4, 3.5], [-7, -19.4, 2.7], [-14, -18.6, 1.4], [-17, -18.4, 0]].map(([y, z, r]) => ({ p: up(vec(0.6 * Math.sin(y * 0.3), y, z)), r: r * 1.05, r2: r }));
    S.tube(12, rows, vec(0, 0, -1), (r, u, i, a) => { const k = 0.8 + 0.2 * Math.sin(a * 5), e = smooth(1, 5, i); return { uv: tileUV('hair', wave(u * 4), 1 - i / 8), col: [k, k, k], surf: [0.6, 0], bones: [[head, 1 - e], [BONE.tail, e]] }; });
    S.tube(10, [16.6, 17.6, 18.6, 19.6].map((y, i) => ({ p: up(vec(0, y, -10.4 - i * 0.75)), r: i % 3 ? 3.1 : 2.4 })), vec(0, 0, -1), () => ({ uv: plain, col: flat(look.shirt, 0.8), surf: [0.6, 0], bones: onHead }));
  }

  // ---- headphones, on the ears or resting round the neck
  const shell = [0.018, 0.018, 0.021], pad = [0.03, 0.03, 0.033];
  function cup(at, axis, bones) {         // cushion, shell, accent ring and cap along `axis`
    const rows = [[-1.6, 0], [-1.6, 3.4], [-0.9, 4.2], [0.2, 4.2], [0.5, 3.9], [0.7, 4.3], [1.9, 4.2], [2.3, 3.6], [2.35, 2.9], [2.5, 2.8], [2.6, 2.4], [2.6, 0]];
    S.tube(20, rows.map(([o, r]) => ({ p: at.clone().addScaledVector(axis, o), r, r2: r * 1.12, o })), Math.abs(axis.y) > 0.8 ? vec(0, 0, 1) : vec(0, 1, 0), (r, u, i) => ({ uv: plain, col: i < 5 ? pad : i === 8 || i === 9 ? flat(look.accent ?? 0xc9ccd2) : shell, surf: i === 8 || i === 9 ? [0.25, 1] : i < 5 ? [0.85, 0] : [0.35, 0.2], bones }));
  }
  function arc(n, at, bones, r, r2) { S.tube(8, Array.from({ length: n + 1 }, (_, i) => ({ p: at((i / n - 0.5) * PI), r, r2 })), vec(0, 0.05, 1), (q, u) => ({ uv: plain, col: shell, surf: [0.4, 0.15], bones })); }
  if (look.phones === 'ears') {
    const w = long ? 12.6 : 11.4, h = long ? 16.3 : 15.7;
    arc(22, (f) => up(vec(Math.sin(f) * w, 13 + Math.cos(f) * h, -1.2)), onHead, 0.75, 1.7);
    for (const s of [-1, 1]) cup(up(vec(s * (w - 1.4), 12.6, -0.8)), vec(s, 0, 0), onHead);
  }
  if (look.phones === 'neck') {
    const on = [[chest, 1]];
    arc(20, (f) => vec(Math.sin(f) * 10.6, 148.5 - 3.8 * (1 - Math.cos(f)), 1.5 - Math.cos(f) * 11), on, 1.5, 0.8);
    for (const s of [-1, 1]) cup(vec(s * 9.2, 142.4, 8.6), vec(s * 0.22, 0.32, 0.92).normalize(), on);
  }
  if (look.chain) S.tube(6, Array.from({ length: 41 }, (_, i) => { const a = i / 40 * TAU, f = Math.max(0, Math.cos(a)); return { p: vec(Math.sin(a) * 9.1, 146.2 - 11.5 * f ** 2.2, -0.9 + Math.cos(a) * (8.1 + 6.2 * f ** 2)), r: 0.34 + 0.1 * (i % 2) }; }), vec(0, 1, 0), () => ({ uv: plain, col: [0.86, 0.86, 0.88], surf: [0.22, 1], bones: [[chest, 1]] }));

  // ---- arms. One is in the air, the other hangs bent above the gear.
  const joints = {};
  for (const up2 of [true, false]) {
    const s = up2 ? outer : -outer, [uB, fB, hB] = up2 ? [BONE.upA, BONE.foreA, BONE.handA] : [BONE.upB, BONE.foreB, BONE.handB];
    const root = vec(s * SW, SY - 3.5, -0.6), el = up2 ? vec(s * (SW + 15.5), SY + 13, 5) : vec(s * (SW + 7), SY - 28.5, -3), wr = up2 ? vec(s * (SW + 11), SY + 36, 11) : vec(s * (SW - 1), SY - 33.5, 20.5);
    joints[up2 ? 'A' : 'B'] = [root, el, wr];
    const uDir = el.clone().sub(root), fDir = wr.clone().sub(el), uL = uDir.length(), fL = fDir.length(); uDir.normalize(); fDir.normalize();
    // t: 0 shoulder, 1 elbow, 2 wrist, rounded at the elbow
    const at = (t) => { const q = (x) => (x < 1 ? root.clone().addScaledVector(uDir, x * uL) : el.clone().addScaledVector(fDir, (x - 1) * fL)); return t < 0 ? q(t) : q(t - 0.1).add(q(t)).add(q(t + 0.1)).multiplyScalar(1 / 3); };
    const weights = (t) => { const e = smooth(0.8, 1.2, t), w = smooth(1.93, 2.05, t), sh = smooth(-0.18, 0.3, t); return [[chest, 1 - sh], [uB, sh * (1 - e)], [fB, e * (1 - w)], [hB, w]]; };
    const face = up2 ? vec(0, 0, 1) : vec(0, 1, 0);
    // sleeve with a hem, ending halfway the upper arm
    const cuff = fem ? 0.42 : 0.6;
    S.tube(18, [[-0.24, 0], [-0.2, 3.7], [-0.11, 6.1], [0.03, 7.1], [0.18, 7.2], [cuff * 0.62, 6.9], [cuff * 0.85, 6.4], [cuff - 0.03, 6.2], [cuff, 5.95], [cuff - 0.015, 5.55], [cuff - 0.1, 5.2]].map(([t, r]) => ({ p: at(t), r: r * mix(1, slim, 0.9), t })), face, (r, u, i, a) => {
      const k = i >= 9 ? 0.25 : i >= 7 ? 0.86 : 1 - 0.1 * Math.max(0, Math.sin(a * 3 + r.t * 22)); 
      return { uv: tileUV('shirt', 0.03, 0.05 + 0.1 * u), col: [k, k, k], surf: [0.92, 0], bones: weights(r.t) };
    });
    const m = slim * (fem ? 0.98 : 1), skinRows = [[cuff - 0.12, 5.2, 5.2], [0.72, 5, 5], [0.88, 4.4, 4.5], [1, 4.25, 4.4], [1.12, 4.4, 4.5], [1.28, 4.7, 4.5], [1.5, 4.2, 3.9], [1.75, 3.4, 3], [1.92, 3.05, 2.5], [2, 3.1, 2.4]];
    S.tube(16, skinRows.map(([t, r, r2]) => ({ p: at(t), r: r * m, r2: r2 * m, t })), face, (r, u, i, a) => ({ uv: tileUV('skin', u, i / 9), col: skinTone(1 - 0.16 * bell(r.t - 1, 0.09) * Math.max(0, -Math.cos(a)) - 0.2 * smooth(0.75, 0.55, r.t)), surf: [0.58, 0], bones: weights(r.t) }));
    if (look.bracelet && up2) S.tube(16, [1.78, 1.785, 1.83, 1.835].map((t, i) => ({ p: at(t), r: (i % 3 ? 3.85 : 3.1) * m, r2: (i % 3 ? 3.45 : 2.7) * m, t })), face, (r, u) => ({ uv: plain, col: [0.8, 0.8, 0.83].map((q) => q * (Math.floor(u * 16) % 2 ? 1 : 0.55)), surf: [0.28, 1], bones: weights(1.8) }));
    if (look.watch && !up2) for (const [w, h, col, sf] of [[0, 0.5, [0.02, 0.02, 0.022], [0.6, 0]], [1, 1.1, [0.05, 0.05, 0.055], [0.15, 0.8]]]) S.tube(w ? 14 : 16, w ? [0, 0.01, h, h + 0.05].map((o, i) => ({ p: at(1.8).addScaledVector(face.clone().addScaledVector(fDir, -face.dot(fDir)).normalize(), 2.4 * m + o), r: i % 3 ? 2 : 0 })) : [1.76, 1.765, 1.84, 1.845].map((t, i) => ({ p: at(t), r: (i % 3 ? 3.55 : 3) * m, r2: (i % 3 ? 3.1 : 2.6) * m })), w ? fDir.clone() : face, () => ({ uv: plain, col, surf: sf, bones: weights(1.8) }));

    // hand: a palm, a thumb and four fingers with two bends. The palm looks forward (in the air) or down.
    const hs = fem ? 0.86 : 1, dir = up2 ? fDir.clone().lerp(vec(s * 0.05, 1, 0.1), 0.45).normalize() : fDir.clone().lerp(vec(-s * 0.15, -0.3, 1), 0.5).normalize();
    const nrm = up2 ? vec(-s * 0.1, 0, 1) : vec(0, -1, 0); nrm.addScaledVector(dir, -nrm.dot(dir)).normalize(); const side = dir.clone().cross(nrm); if (side.x * s > 0) side.negate();      // towards the thumb
    const place = (x, y, z) => wr.clone().addScaledVector(side, x * hs).addScaledVector(dir, y * hs).addScaledVector(nrm, z * hs), onHand = [[hB, 1]];
    S.tube(14, [[-0.8, 2.9, 2.25], [1.2, 3.1, 2.1], [3.5, 3.9, 2], [6, 4.25, 1.85], [8, 4.2, 1.6], [9, 3.6, 1.2], [9.3, 0, 0]].map(([y, r, r2]) => ({ p: place(0, y, 0), r: r * hs, r2: r2 * hs, y })), nrm, (r, u, i, a) => ({ uv: tileUV('skin', u, 0.5), col: skinTone(1 - 0.12 * Math.max(0, Math.cos(a)) * bell(r.y - 5, 3)), surf: [0.58, 0], bones: r.y < 0 ? [[fB, 0.5], [hB, 0.5]] : onHand }));
    const pose = up2 ? look.hand ?? 'open' : 'loose';
    const bend = { horns: [0.05, 1.45, 1.5, 0.08], open: [0.12, 0.08, 0.1, 0.16], point: [0.04, 1.45, 1.5, 1.45], loose: [0.42, 0.55, 0.62, 0.7] }[pose];
    [[2.95, 6.6, 0.14], [1, 7.3, 0.03], [-1, 6.9, -0.05], [-2.85, 5.6, -0.17]].forEach(([x, len, fan], i) => {
      const rows = [], b = bend[i]; let p = vec(x, 8, 0), ang = b * 0.75; const spread = b > 1 ? 0 : fan * (pose === 'open' ? 1.6 : 0.4);
      rows.push([vec(x, 6.6, 0), 0.95]);
      for (const [l, r] of [[0, 1], [0.24, 0.97], [0.44, 0.98], [0.62, 0.88], [0.76, 0.9], [0.92, 0.8], [0.985, 0.5], [1, 0]]) {
        const last = rows.length > 1 ? rows[rows.length - 1].l : 0, step = (l - last) * len; ang = b * (l < 0.44 ? 0.75 : l < 0.76 ? 1.75 : 2.3);
        p = p.clone().add(vec(Math.sin(spread) * step, Math.cos(ang) * step, Math.sin(ang) * step)); const row = [p, r]; row.l = l; rows.push(row);
      }
      S.tube(8, rows.map(([q, r], k) => ({ p: place(q.x, q.y, q.z), r: r * 0.98 * hs, r2: r * 0.92 * hs, k })), nrm.clone().addScaledVector(dir, 0.01), (r, u, k, a) => ({ uv: tileUV('skin', u, 0.5), col: k >= 6 && Math.cos(a) < -0.5 ? [1.05, 0.92, 0.9] : skinTone(1 - 0.12 * bell(k - 3, 0.6) * Math.max(0, Math.cos(a))), surf: [0.56, 0], bones: onHand }));
    });
    const thumb = pose === 'horns' || pose === 'point' ? [[2.6, 1.6, 0.2, 1.3], [4.6, 3.6, 0.9, 1.35], [4.7, 5.8, 2.6, 1.2], [3, 7, 3.9, 1.1], [1.2, 7.4, 4.3, 0.95], [0.5, 7.5, 4.35, 0]] : [[2.4, 1.2, 0.2, 1.35], [4.7, 3.1, 0.7, 1.4], [6.2, 5.2, 1.1, 1.2], [7.1, 7.1, 1.3, 1.12], [7.7, 8.7, 1.35, 0.85], [7.9, 9.2, 1.35, 0]];
    S.tube(8, thumb.map(([x, y, z, r]) => ({ p: place(x, y, z), r: r * hs })), nrm, (r, u) => ({ uv: tileUV('skin', u, 0.5), surf: [0.56, 0], bones: onHand }));
  }

  // ---- skeleton: joints where the parts bend, all without rotation in this pose
  const at = { [BONE.base]: [vec(0, 0, 0), -1], [BONE.hips]: [vec(0, 92, 0), BONE.base], [BONE.chest]: [vec(0, 106, 0), BONE.hips], [BONE.head]: [vec(0, 151, -1.5), BONE.chest], [BONE.upA]: [joints.A[0], BONE.chest], [BONE.foreA]: [joints.A[1], BONE.upA], [BONE.handA]: [joints.A[2], BONE.foreA], [BONE.upB]: [joints.B[0], BONE.chest], [BONE.foreB]: [joints.B[1], BONE.upB], [BONE.handB]: [joints.B[2], BONE.foreB], [BONE.lids]: [vec(0, CHIN + LID, 9.4), BONE.head], [BONE.tail]: [vec(0, CHIN + (style === 'pony' ? 19 : 8), style === 'pony' ? -13 : -4), BONE.head] };
  const bones = Object.keys(at).map(() => new THREE.Bone());
  for (const [i, [p, parent]] of Object.entries(at)) { bones[i].position.copy(p); if (parent >= 0) { bones[i].position.sub(at[parent][0]); bones[parent].add(bones[i]); } }

  const map = paintAtlas(look, fem, shape);
  const material = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 1, metalness: 1, envMapIntensity: 0.5 });
  const glow = { value: new THREE.Color(0) };
  material.onBeforeCompile = (sh) => {
    sh.uniforms.glow = glow;             // light of the LED wall behind the DJ, along the outline
    sh.vertexShader = 'attribute vec2 surf;\nvarying vec2 vSurf;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = surf;');
    sh.fragmentShader = 'uniform vec3 glow;\nvarying vec2 vSurf;\n' + sh.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vSurf.x;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y;')
      .replace('#include <emissivemap_fragment>', 'float edge = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0);\ntotalEmissiveRadiance += glow * (diffuseColor.rgb * 0.45 + 0.03) * edge * edge * edge;');
  };
  material.customProgramCacheKey = () => 'dj-figure';
  const mesh = new THREE.SkinnedMesh(S.build(), material);
  mesh.add(bones[0]); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(bones));
  mesh.boundingSphere = new THREE.Sphere(vec(0, 105, 0), 130);      // covers every pose, so an off-screen DJ is skipped
  return { mesh, bones, glow, rest: bones.map((b) => b.position.clone()) };
}
