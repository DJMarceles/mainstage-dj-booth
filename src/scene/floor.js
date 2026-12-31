// The stage floor (x -1300..1300, z -320..410 in cm): black stage decks of two by one metre.
// It is one flat surface, so its lighting is worked out here directly, which is cheaper than the general material:
//  - deckTexture: seams, screws, scuffs, tape and wear, with the slope of the surface (a normal map) in the same texture
//  - contact map: where things stand on the floor it is darker (ambient occlusion) and the work light is blocked (shadow).
//    Drawn once per set-up, so a hundred people on stage cost as much as one
//  - mirror: the reflected ray is followed to the LED wall, the lamps and the booth's own screen. Nothing is drawn twice.
import * as THREE from 'three';

const TILE = 200, W = 2600, D = 730, X0 = -1300, Z0 = -320;
const LAMPS = [205, 330, 455, 580];                            // the moving heads on the floor stand at +-x, z = 306 (rig.js)
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v)), step = (a, b, v) => { v = clamp((v - a) / (b - a)); return v * v * (3 - 2 * v); };

// Two decks, one tile of 200 x 200 cm. Red and green: slope along x and z. Blue: gloss. Alpha: square root of the brightness.
export function deckTexture(N = 1024) {
  const k = N / TILE, h = new Float32Array(N * N), gloss = new Float32Array(N * N).fill(0.55), tone = new Float32Array(N * N).fill(0.0065), px = new Uint8Array(N * N * 4), rnd = Math.random;
  // soft patches of dust and wear: value noise in four sizes, repeating at the edges, worked out at a quarter of the size
  const M = N / 4, soft = new Float32Array(M * M);
  for (let o = 0, cells = 5, amp = 1; o < 4; o++, cells *= 2.8, amp *= 0.55) {
    const n = Math.round(cells), grid = Float32Array.from({ length: n * n }, () => (rnd() - 0.5) * amp), at = (i, j) => grid[(j % n) * n + i % n];
    for (let y = 0; y < M; y++) for (let x = 0, v = y / M * n, j = Math.floor(v), fy = step(0, 1, v - j); x < M; x++) {
      const u = x / M * n, i = Math.floor(u), fx = step(0, 1, u - i);
      soft[y * M + x] += (at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy;
    }
  }
  for (let y = 0; y < N; y++) for (let x = 0, j = y >> 2, r0 = j * M, r1 = ((j + 1) % M) * M, fy = (y & 3) / 4; x < N; x++) {
    const i = x >> 2, i1 = (i + 1) % M, fx = (x & 3) / 4, w = (soft[r0 + i] * (1 - fx) + soft[r0 + i1] * fx) * (1 - fy) + (soft[r1 + i] * (1 - fx) + soft[r1 + i1] * fx) * fy, q = y * N + x;
    tone[q] += w * 0.0055; gloss[q] -= w * 0.34;
  }
  const dab = (x, y, r, f) => { for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) { const a = 1 - Math.hypot(i - x, j - y) / r; if (a > 0) f(((j + N) % N) * N + (i + N) % N, a); } };
  // scuffs of shoes and flight cases
  for (let s = 0; s < 190; s++) {
    let x = rnd() * N, y = rnd() * N, a = rnd() * 6.28; const len = (4 + rnd() ** 3 * 60) * k, bend = (rnd() - 0.5) * 1.8 / len, r = (0.18 + rnd() * 0.3) * k, light = 0.004 + rnd() ** 2 * 0.030, deep = rnd() < 0.3 ? 0.05 : 0;
    for (let t = 0; t < len; t += r * 0.7) { const f = Math.sin(t / len * 3.14) * (0.6 + 0.4 * rnd()); dab(x, y, Math.max(1.2, r), (q, e) => { tone[q] += (light - tone[q] * 0.3) * f * e * 0.4; gloss[q] -= 0.10 * f * e; h[q] -= deep * f * e; }); x += Math.cos(a) * r * 0.7; y += Math.sin(a) * r * 0.7; a += bend * r * 0.7; }
  }
  // left-over gaffer tape: matt, a little higher than the floor
  for (const [cx, cy, l, a] of [[46, 30, 34, 0.12], [150, 61, 22, 1.5], [128, 158, 46, -0.05], [30, 131, 18, 0.8]]) {
    const ca = Math.cos(a), sa = Math.sin(a);
    for (let j = -l; j <= l; j += 1 / k) for (let i = -l; i <= l; i += 1 / k) {
      const u = i * ca + j * sa, v = j * ca - i * sa; if (Math.abs(u) > l / 2 + 0.25 * Math.sin(v * 9) || Math.abs(v) > 2.5) continue;
      const q = ((Math.round((cy + j) * k) + N) % N) * N + (Math.round((cx + i) * k) + N) % N; tone[q] = 0.011 + 0.002 * Math.sin(u * 14 + v * 3); gloss[q] = 0.16; h[q] = 0.09;
    }
  }
  // the seams with their aluminium edge, and the screws along them
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const cx = (x + 0.5) / k, cy = (y + 0.5) / k, e = Math.min(cx, TILE - cx, cy % 100, 100 - cy % 100), q = y * N + x;
    if (e < 0.3) { tone[q] = 0.0004; gloss[q] = 0; h[q] = -0.5; } else if (e < 1.15) { tone[q] = 0.014 + tone[q]; gloss[q] = 0.7; h[q] = 0; }
  }
  for (let i = 0; i < 6; i++) for (const y of [4, 96, 104, 196]) dab((12 + i * 35.2) * k, y * k, 0.75 * k, (q, a) => { tone[q] = a > 0.25 ? 0.05 : 0.001; gloss[q] = 0.8; h[q] = a > 0.25 ? 0.05 : -0.12; });
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const q = y * N + x, p = q * 4, dx = h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N], dz = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x];
    px[p] = 128 - clamp(dx * k * 0.5, -1, 1) * 127; px[p + 1] = 128 - clamp(dz * k * 0.5, -1, 1) * 127; px[p + 2] = clamp(gloss[q]) * 255; px[p + 3] = Math.sqrt(clamp(tone[q] / 0.25)) * 255;
  }
  const tex = new THREE.DataTexture(px, N, N); tex.wrapS = tex.wrapT = THREE.MirroredRepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.anisotropy = 2; tex.needsUpdate = true;
  return tex;
}

// ---- contact map: red = how much of the surroundings a spot still sees, green = how much of the work light;
// blue and alpha = the same for the DJ of booth A and of booth B, who can step aside
const NX = 1024, NZ = 288, CM = W / NX;
export function contactMap(work) {                             // work: how far the work light moves sideways per cm it falls (x, z)
  const px = new Uint8Array(NX * NZ * 4).fill(255), tex = new THREE.DataTexture(px, NX, NZ); tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  // multiply channel c by 1 - f(x, z) inside a square of half size r round (x, z)
  const stamp = (x, z, r, f, c, d = -1) => {
    const i0 = Math.max(0, Math.floor((x - r - X0) / CM)), i1 = Math.min(NX - 1, Math.ceil((x + r - X0) / CM)), j0 = Math.max(0, Math.floor((z - r - Z0) / CM)), j1 = Math.min(NZ - 1, Math.ceil((z + r - Z0) / CM));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const v = f(X0 + (i + 0.5) * CM - x, Z0 + (j + 0.5) * CM - z), q = (j * NX + i) * 4; if (v > 0.004) { px[q + c] *= 1 - v; if (d >= 0) px[q + d] *= 1 - v; } }
  };
  const box = (x, z, w, d, soft) => step(w + soft, w - soft, Math.abs(x)) * step(d + soft, d - soft, Math.abs(z));
  // someone who stands here: dark round the feet, and a shadow that gets softer towards the head
  const person = (x, z, c, d) => {
    stamp(x, z, 48, (u, v) => 0.75 * Math.exp(-(u * u + v * v) / 420), c);
    stamp(x + work[0] * 80, z + work[1] * 80, 100, (u, v) => { u += work[0] * 80; v += work[1] * 80; const h = clamp((u * work[0] + v * work[1]) / (work[0] ** 2 + work[1] ** 2), 0, 170), s = 5 + h * 0.07; return 0.85 * step(17 + s, 17 - s, Math.hypot(u - work[0] * h, v - work[1] * h)); }, d);
  };
  return {
    tex,
    // booths: [{ x, z, turn }], djs: [{ booth, x, z }], people: [{ x, z }], runs: [[x0, z0, x1, z1]] of fence
    draw({ booths = [], djs = [], people = [], runs = [] }) {
      px.fill(255);
      for (const b of booths) {
        const c = Math.cos(b.turn), s = Math.sin(b.turn), ox = work[0] * c - work[1] * s, oz = work[0] * s + work[1] * c;
        stamp(b.x, b.z, 190, (u, v) => { const x = u * c - v * s, z = u * s + v * c + 4; return 1 - (1 - 0.72 * box(x, z, 98, 33, 42)) * (1 - 0.6 * Math.exp(-Math.abs(z + 32) / 16) * step(112, 92, Math.abs(x))); }, 0);
        stamp(b.x, b.z, 260, (u, v) => {             // the table top, and the panel in front of it down to the floor
          const x = u * c - v * s, z = u * s + v * c + 4, top = box(x - ox * 97, z - oz * 97, 98, 33, 12), h = (z + 32) / oz;
          return 0.96 * Math.max(top, h > -4 && h < 100 ? step(98 + 1 + h * 0.12, 98 - 1 - h * 0.12, Math.abs(x - ox * h)) * step(-4, 2, h) : 0);
        }, 1);
      }
      for (const p of people) person(p.x, p.z, 0, 1);
      for (const d of djs) { const b = booths[d.booth]; if (b) { const c = Math.cos(b.turn), s = Math.sin(b.turn); person(b.x + d.x * c + d.z * s, b.z - d.x * s + d.z * c, 2 + d.booth, 2 + d.booth); } }
      for (const [x0, z0, x1, z1] of runs) { const l = Math.hypot(x1 - x0, z1 - z0); stamp((x0 + x1) / 2, (z0 + z1) / 2, l / 2 + 12, (u, v) => { const dx = (x1 - x0) / l, dz = (z1 - z0) / l, a = Math.abs(u * dx + v * dz) - l / 2; return a > 6 ? 0 : 0.5 * Math.exp(-Math.abs(u * dz - v * dx) / 5); }, 0, 1); }
      for (const s of [-1, 1]) {
        for (const x of LAMPS) stamp(s * x, 306, 46, (u, v) => 0.8 * box(u, v, 15, 11, 13), 0, 1);
        for (const z of [-110, 292]) stamp(s * 930, z, 60, (u, v) => 0.7 * box(u, v, 17, 17, 16), 0, 1);
      }
      tex.needsUpdate = true;
    },
  };
}

// shared: time, level, beat, hue uniforms of the show. palette: the colours of the LED screens (GLSL). work: position minus target of the work light
export function buildFloor(shared, palette, work) {
  const contact = contactMap([-work.x / work.y, -work.z / work.y]), away = work.clone().normalize();
  const own = { deck: { value: deckTexture() }, contact: { value: contact.tex }, djs: { value: new THREE.Vector2() }, front: { value: new THREE.Vector3(-37.7, 95, 95) } };      // front: z, half width and height of the screen that faces the hall
  const material = new THREE.ShaderMaterial({
    fog: true, uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...shared, ...own },
    vertexShader: `#include <fog_pars_vertex>
      varying vec3 at, eye; varying float top;
      void main() {
        at = position + vec3(0.0, -105.0, 45.0); eye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz + vec3(0.0, -105.0, 45.0); top = normal.y;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `#include <fog_pars_fragment>
      varying vec3 at, eye; varying float top; uniform float t, lvl, beat, hue; uniform sampler2D deck, contact; uniform vec2 djs; uniform vec3 front;
      ${palette}
      void main() {
        if (top < 0.5) { gl_FragColor = vec4(0.004, 0.004, 0.005, 1.0); } else {
        vec3 ray = normalize(at - eye); vec2 cell = at.xz / ${TILE}.0, turn = 1.0 - 2.0 * mod(floor(cell), 2.0);      // the tile is mirrored in every next one, so the slope turns round with it
        vec4 d = texture2D(deck, cell), c = texture2D(contact, (at.xz - vec2(${X0}.0, ${Z0}.0)) / vec2(${W}.0, ${D}.0));
        vec2 slope = (d.xy * 255.0 - 128.0) / 127.0 * turn, stand = c.xy * mix(vec2(1.0), c.zz, djs.x) * mix(vec2(1.0), c.ww, djs.y); float gloss = d.z, tone = d.w * d.w * 0.25;
        vec3 n = normalize(vec3(slope.x, 1.0, slope.y)), up = reflect(ray, n), show = pal(hue); float punch = 0.35 + 0.65 * lvl + 0.6 * lvl * exp(-beat * 5.0);

        // what falls on it: work light in a pool round the booth, the glow of the wall behind and of the strip along the front edge
        float pool = 0.18 + 0.82 * exp(-dot(at.xz, at.xz) / 160000.0), back = max(285.0 - at.z, 0.0), edge = at.z + 321.0;
        vec3 light = vec3(2.1, 1.85, 1.6) * max(dot(n, vec3(${away.x.toFixed(3)}, ${away.y.toFixed(3)}, ${away.z.toFixed(3)})), 0.0) * stand.y * pool
          + (vec3(0.30, 0.33, 0.50) + show * punch * (0.35 + 1.6 * exp(-back / 150.0)) + pal(-hue) * 5.0 * punch * exp(-edge / 16.0)) * stand.x;
        vec3 col = light * (tone + 0.004);

        // what it mirrors: glossy where the paint is worn smooth, stronger at a flat angle
        float flatness = 1.0 - clamp(-ray.y, 0.0, 1.0), f2 = flatness * flatness, fresnel = (0.045 + 0.955 * f2 * f2 * flatness) * (0.25 + 1.5 * gloss);
        vec3 mirror = vec3(0.045, 0.045, 0.060) * (0.35 + 0.65 * pool);
        float roof = 536.0 / max(up.y, 0.05); vec2 spot = at.xz + up.xz * roof - vec2(0.0, -110.0); float w = 20.0 + roof * 0.045, nr = clamp(floor(abs(spot.x) / 150.0), 0.0, 5.0);
        vec2 off = vec2(abs(spot.x) - 75.0 - nr * 150.0, spot.y) / w; mirror += pal(-hue - 0.42 * mod(nr, 2.0)) * 2.4 * punch * exp(-dot(off, off)) * step(roof, 3000.0);
        if (ray.z > 0.0) {
          float far = (front.x - at.z) / ray.z; vec2 hit = vec2(at.x + up.x / max(up.z, 0.02) * (front.x - at.z), up.y / max(up.z, 0.02) * (front.x - at.z)), soft = vec2(3.0 + far * 0.10);
          float booth = far > 0.0 ? smoothstep(front.y + soft.x, front.y - soft.x, abs(hit.x)) : 0.0, low = booth * smoothstep(front.z + soft.y, front.z - soft.y, hit.y);
          mirror += show * 0.9 * punch * low * (0.4 + 0.6 * smoothstep(20.0, 95.0, abs(hit.x)));
          float free = 1.0 - booth * smoothstep(front.z + 28.0 + soft.y, front.z + 28.0 - soft.y, hit.y);
          if (at.z < 285.0) {
            far = 285.0 - at.z; hit = vec2(at.x + up.x / max(up.z, 0.02) * far, up.y / max(up.z, 0.02) * far); far /= ray.z; soft = vec2(60.0 + far * 0.12);
            float on = smoothstep(750.0 + soft.x, 750.0 - soft.x, abs(hit.x)) * smoothstep(30.0 - soft.y, 30.0 + soft.y, hit.y) * smoothstep(550.0 + soft.y, 550.0 - soft.y, hit.y);
            vec3 wall = pal(hue + 0.12 * sin(hit.x * 0.006 + t * 1.3)) * (0.25 + 0.75 * smoothstep(100.0, 700.0, abs(hit.x))) + 0.35 * smoothstep(420.0, 60.0, abs(hit.x));
            mirror += wall * on * free * (0.10 + 0.55 * lvl + 0.45 * lvl * exp(-beat * 5.0));
            float k = clamp(floor((abs(hit.x) - 142.5) / 125.0), 0.0, 3.0); vec2 lens = vec2(abs(hit.x) - 205.0 - k * 125.0, (hit.y - 48.0) * 0.45) / (10.0 + far * 0.05);      // the lamps in front of the wall
            mirror += pal(-hue - 0.08 - 0.42 * mod(k, 2.0)) * 3.0 * punch * free * exp(-dot(lens, lens));
          }
        }
        col += mirror * fresnel * (0.35 + 0.65 * stand.x);
        gl_FragColor = vec4(col, 1.0); }
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(W, 10, D), material); mesh.position.set(0, -105, 45);
  return { mesh, contact, djs: own.djs.value, front: own.front.value };
}
