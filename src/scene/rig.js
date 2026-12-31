// The light rig: truss, speakers and moving heads with their beams.
// Twelve heads hang from the roof and sweep over the hall, eight stand behind the DJ and shoot up.
// One small set of per-lamp values (where it hangs, where it points, colour and strength) feeds the
// lamp housings, the beams, the lens flares and the pools of light on the crowd, so they always agree.
import * as THREE from 'three';

const ROOF = 12, FLOOR = 8, N = ROOF + FLOOR, POOLS = 6;
const HEADS = -130;                    // height of the heads of the crowd, where a beam lands
const vec = (x, y, z) => new THREE.Vector3(x, y, z);

// join simple shapes into one geometry; every shape carries its own number of extra values per vertex
function merge(parts, name) {
  const pos = [], nrm = [], extra = [], idx = [];
  for (const [g, m, value] of parts) {
    g.applyMatrix4(m); const base = pos.length / 3;
    pos.push(...g.attributes.position.array); nrm.push(...g.attributes.normal.array);
    for (let i = 0; i < g.attributes.position.count; i++) extra.push(...value);
    idx.push(...Array.from(g.index.array, (i) => i + base));
  }
  const out = new THREE.InstancedBufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
  out.setAttribute(name, new THREE.Float32BufferAttribute(extra, parts[0][2].length)); out.setIndex(idx); return out;
}
const at = (x, y, z, rx = 0) => new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z);

// ---- aluminium box truss: every tube is one instance of the same thin cylinder
function buildTruss(parent, parts) {
  let tubes = [];
  const up = vec(0, 1, 0), q = new THREE.Quaternion(), m = new THREE.Matrix4();
  const tube = (a, b, r) => { const d = b.clone().sub(a), l = d.length(); tubes.push(m.compose(a.clone().lerp(b, 0.5), q.setFromUnitVectors(up, d.divideScalar(l)), vec(r, l, r)).clone()); };
  function box(a, b, size, bay) {            // four chords with braces zigzagging along every side
    const d = b.clone().sub(a), n = Math.max(1, Math.round(d.length() / bay)); d.normalize();
    const s = (Math.abs(d.y) > 0.9 ? vec(1, 0, 0) : up.clone()).multiplyScalar(size / 2), w = s.clone().cross(d);
    const corner = [s.clone().add(w), s.clone().sub(w), s.clone().negate().sub(w), w.clone().sub(s)], p = (k, i) => a.clone().lerp(b, i / n).add(corner[k & 3]);
    for (let k = 0; k < 4; k++) { tube(p(k, 0), p(k, n), 2.4); for (let i = 0; i < n; i++) tube(p(k + (i & 1), i), p(k + 1 - (i & 1), i + 1), 1.1); }
  }
  const shape = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true), metal = new THREE.MeshStandardMaterial({ color: 0x6d7078, roughness: 0.42, metalness: 0.85, envMapIntensity: 0.7 });
  const done = () => {                     // one mesh per side of the stage, so what is out of the picture can be skipped
    const mesh = new THREE.InstancedMesh(shape, metal, tubes.length); tubes.forEach((t, i) => mesh.setMatrixAt(i, t));
    mesh.computeBoundingBox(); mesh.frustumCulled = false; parent.add(mesh); parts.push([mesh, mesh.boundingBox]); tubes = [];
  };
  for (const z of [-110, 292]) { box(vec(-950, 482, z), vec(950, 482, z), 34, 48); done(); }
  for (const s of [-1, 1]) {
    box(vec(s * 930, 482, -93), vec(s * 930, 482, 275), 34, 48);
    for (const z of [-110, 292]) box(vec(s * 930, -230, z), vec(s * 930, 465, z), 34, 48);
    for (const k of [-1, 1]) { const x = s * (1168 + k * 215), z = -540 + k * 200; box(vec(x, -230, z), vec(x, 420, z), 26, 52); }      // the towers behind the side screens
    done();
  }
}

// ---- speakers: a curved line array on both sides of the stage, subwoofers on the ground in front of it
function buildSpeakers(parent, parts) {
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64;
  const c = cv.getContext('2d'); c.fillStyle = '#15161a'; c.fillRect(0, 0, 128, 64);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 32; x++) { c.fillStyle = (x + y) & 1 ? '#050506' : '#26282e'; c.fillRect(x * 4 + 1, y * 4 + 1, 3, 3); }
  c.fillStyle = '#0a0a0c'; c.fillRect(0, 0, 128, 3); c.fillRect(0, 61, 128, 3); c.fillRect(0, 0, 4, 64); c.fillRect(124, 0, 4, 64); c.fillRect(62, 0, 4, 64);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const list = [], o = new THREE.Object3D();
  const box = (x, y, z, w, h, d, rx = 0) => { o.position.set(x, y, z); o.rotation.x = rx; o.scale.set(w, h, d); o.updateMatrix(); list.push(o.matrix.clone()); };
  for (const s of [-1, 1]) {
    let y = 440, z = -170, tilt = 0;
    for (let i = 0; i < 11; i++) { box(s * 850, y, z, 92, 27, 52, tilt); tilt += 0.018 + i * 0.006; y -= 28 * Math.cos(tilt); z += 28 * Math.sin(tilt); }
    for (let i = 0; i < 4; i++) for (const k of [0, 1]) box(s * (330 + i * 122), -202 + k * 57, -354, 118, 55, 58);
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.8, metalness: 0.2 }), list.length);
  list.forEach((m, i) => mesh.setMatrixAt(i, m)); mesh.computeBoundingBox(); mesh.frustumCulled = false; parent.add(mesh); parts.push([mesh, mesh.boundingBox]);
}

// shared by the three lamp shaders: per-lamp values and the axes of a lamp that points along `dir`
const LAMP = `
  attribute vec3 origin, dir; attribute vec4 tint; attribute vec2 mount;      // mount: 1 hanging / -1 standing, length of the beam
  mat3 axes(vec3 d) { vec3 x = normalize(vec3(d.z, 0.0, -d.x)); return mat3(x, d, cross(x, d)); }
`;

export function buildRig(parent) {
  const parts = [];                        // [mesh, box around it]
  buildTruss(parent, parts); buildSpeakers(parent, parts);

  // ---- per-lamp values
  const inst = (size, dynamic) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * size), size); if (dynamic) a.setUsage(THREE.DynamicDrawUsage); return a; };
  const origin = inst(3), mount = inst(2), dir = inst(3, true), tint = inst(4, true);
  for (let i = 0; i < N; i++) {
    const roof = i < ROOF, j = i - ROOF, side = j & 1 ? 1 : -1;
    // pairs from the middle outwards, so drawing fewer lamps keeps the picture symmetrical
    if (roof) origin.setXYZ(i, (i & 1 ? 1 : -1) * (75 + (i >> 1) * 150), 436, -110); else origin.setXYZ(i, side * (205 + (j >> 1) * 125), -74, 306);
    mount.setXY(i, roof ? 1 : -1, roof ? 2500 : 950); dir.setXYZ(i, 0, roof ? -0.4 : 0.9, -0.9);
  }
  const lamps = { origin, mount, dir, tint }, moving = [dir, tint];
  // draws lamps from .. to with one shape; the values are views on the shared lists above
  const add = (geo, mat, order = 0, from = 0, to = N) => {
    for (const [name, a] of Object.entries(lamps)) {
      let part = a; if (to - from < N) { part = new THREE.InstancedBufferAttribute(a.array.subarray(from * a.itemSize, to * a.itemSize), a.itemSize); if (moving.includes(a)) { part.setUsage(THREE.DynamicDrawUsage); moving.push(part); } }
      geo.setAttribute(name, part);
    }
    geo.instanceCount = to - from; const m = new THREE.Mesh(geo, mat); m.frustumCulled = false; m.renderOrder = order; parent.add(m); return m;
  };
  const time = { value: 0 };

  // ---- housings: a base, a yoke that turns with the lamp and a head that also tilts
  const cyl = (r0, r1, h, n = 14) => new THREE.CylinderGeometry(r0, r1, h, n), box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
  const housing = merge([      // [shape, place, [0 base / 1 yoke / 2 head, brightness, lens]]
    [box(34, 11, 26), at(0, 27, 0), [0, 1, 0]], [cyl(9, 9, 5, 12), at(0, 20, 0), [0, 0.5, 0]],
    [box(42, 5, 12), at(0, 16, 0), [1, 1, 0]], [box(4.5, 26, 12), at(-19, 4, 0), [1, 1.1, 0]], [box(4.5, 26, 12), at(19, 4, 0), [1, 1.1, 0]],
    [cyl(13.5, 15, 16), at(0, 1, 0), [2, 1, 0]], [cyl(15.5, 13.5, 13), at(0, 14, 0), [2, 0.8, 0]], [cyl(11, 13, 8), at(0, -10, 0), [2, 0.6, 0]],
    [cyl(16, 16, 2.5), at(0, 21, 0), [2, 1.6, 0]], [cyl(12.8, 12.8, 0.6, 18), at(0, 22.4, 0), [2, 1, 1]],
  ], 'part');
  const housingMat = new THREE.ShaderMaterial({
    fog: true, uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    vertexShader: `#include <fog_pars_vertex>
      ${LAMP} attribute vec3 part; varying vec3 lit;
      void main() {
        mat3 a = axes(dir); vec3 p = position, n = normal;
        if (part.x > 1.5) { p = a * p; n = a * n; }
        else { p.y *= mount.x; n.y *= mount.x; if (part.x > 0.5) { vec3 z = cross(a[0], vec3(0.0, 1.0, 0.0)); p = a[0] * p.x + vec3(0.0, p.y, 0.0) + z * p.z; n = a[0] * n.x + vec3(0.0, n.y, 0.0) + z * n.z; } }
        vec4 mvPosition = modelViewMatrix * vec4(origin + p, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        float key = max(dot(n, vec3(-0.49, 0.73, -0.47)), 0.0), rim = max(dot(n, vec3(0.7, 0.2, 0.66)), 0.0);
        lit = part.y * (vec3(0.012, 0.013, 0.017) + vec3(0.05, 0.052, 0.06) * key + tint.rgb * 0.05 * rim);
        if (part.z > 0.5) lit = mix(tint.rgb, vec3(1.0), 0.45) * (0.05 + 2.4 * tint.a);
      }`,
    fragmentShader: `#include <fog_pars_fragment>
      varying vec3 lit;
      void main() { gl_FragColor = vec4(lit, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });
  const second = new THREE.InstancedBufferGeometry(); second.index = housing.index; Object.assign(second.attributes, housing.attributes);
  parts.push([add(housing, housingMat, 0, 0, ROOF), new THREE.Box3(vec(-870, 390, -150), vec(870, 480, -70))], [add(second, housingMat, 0, ROOF, N), new THREE.Box3(vec(-630, -110, 260), vec(630, -30, 350))]);

  // ---- beams: open cones whose brightness follows the thickness of lit haze you look through
  const cone = new THREE.InstancedBufferGeometry(), c0 = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true).translate(0, 0.5, 0);
  cone.index = c0.index; cone.setAttribute('position', c0.attributes.position);
  const glowing = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false };
  add(cone, new THREE.ShaderMaterial({
    ...glowing, uniforms: { time },
    vertexShader: `${LAMP} varying vec3 vN, vV, vAxis, vP; varying vec4 vTint; varying float along, unit;
      void main() {
        mat3 a = axes(dir); vec3 radial = a * vec3(position.x, 0.0, position.z);
        vec3 p = origin + dir * (20.0 + position.y * mount.y) + radial * mix(11.0, mount.y * 0.042, position.y);
        vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
        vN = mat3(modelViewMatrix) * radial; vAxis = mat3(modelViewMatrix) * dir; vV = -mv.xyz; vP = p; vTint = tint; along = position.y; unit = length(modelViewMatrix[0].xyz);
      }`,
    fragmentShader: `uniform float time; varying vec3 vN, vV, vAxis, vP; varying vec4 vTint; varying float along, unit;
      void main() {
        vec3 ax = normalize(vAxis), v = normalize(vV), side = v - ax * dot(v, ax);
        float core = clamp(dot(normalize(vN), side) / max(length(side), 0.02), 0.0, 1.0);
        float haze = 0.84 + 0.16 * sin(vP.x * 0.011 + vP.y * 0.017 + vP.z * 0.007 + time * 0.7);
        float fade = (0.62 / (1.0 + 7.0 * along) + 0.08) * (1.0 - smoothstep(0.55, 1.0, along)) * smoothstep(30.0, 260.0, length(vV) / unit);
        float body = 1.12 * max(exp(-3.6 * (1.0 - core * core)) - 0.0273, 0.0);      // a soft bell from edge to edge, no visible outline
        gl_FragColor = vec4(mix(vTint.rgb, vec3(1.0), 0.25 * body * (1.0 - along)) * vTint.a * fade * haze * body, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), 2);

  // ---- lens flares: a soft glow with a thin cross that opens up when a lamp looks at you
  const quad = new THREE.InstancedBufferGeometry(); quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
  const flares = add(quad, new THREE.ShaderMaterial({
    ...glowing,
    vertexShader: `${LAMP} varying vec2 q; varying vec3 col;
      void main() {
        vec4 mv = modelViewMatrix * vec4(origin + dir * 26.0, 1.0); float unit = length(modelViewMatrix[0].xyz);
        float facing = max(dot(normalize(mat3(modelViewMatrix) * dir), normalize(-mv.xyz)), 0.0), hit = pow(facing, 24.0);
        q = position.xy; col = mix(tint.rgb, vec3(1.0), 0.35) * tint.a * (0.30 * smoothstep(0.0, 0.5, facing) + 1.5 * hit);
        mv.xy += position.xy * unit * (38.0 + 210.0 * hit) * step(0.001, facing); gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `varying vec2 q; varying vec3 col;
      void main() {
        float r = dot(q, q); if (r > 1.0) discard;
        float glow = (1.0 - r) * (1.0 - r), star = max(0.0, 1.0 - abs(q.x) * 26.0) * (1.0 - abs(q.y)) + max(0.0, 1.0 - abs(q.y) * 26.0) * (1.0 - abs(q.x));
        gl_FragColor = vec4(col * (glow * glow * glow + 0.35 * star * glow), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), 3);

  // ---- choreography: four programs of 32 beats, each lamp glides from one to the next
  const pools = Array.from({ length: POOLS }, () => vec(0, 0, 1)), poolLight = Array.from({ length: POOLS }, () => new THREE.Color(0));
  const col = new THREE.Color(), pan = new Float32Array(N), tilt = new Float32Array(N).fill(0.5), sin = Math.sin;
  let last = 0;
  return {
    origin, dir, tint, pools, poolLight,
    lowDetail() { flares.visible = false; },
    solid: parts.map(([mesh]) => mesh),      // everything that is not light
    cull(frustum) { for (const [mesh, box] of parts) mesh.visible = !frustum || frustum.intersectsBox(box); },
    update(t, beat, env, pulse, hue, on) {
      const dt = Math.min(0.1, Math.max(0, t - last)), ease = last ? 1 - Math.exp(-dt * 3.5) : 1; last = t; time.value = t;
      const program = Math.floor(beat / 32) & 3;
      for (let i = 0; i < N; i++) {
        const roof = i < ROOF, u = origin.getX(i) / (roof ? 825 : 580), odd = (i >> 1) & 1 ? 1 : -1; let a, b;
        if (roof) {          // a: left and right, b: down from the horizon
          if (!on) { a = u * 0.35 + 0.1 * sin(t * 0.2 + i); b = 0.5 + 0.1 * sin(t * 0.17 + i * 0.7); }
          else if (program === 0) { a = u * (0.3 + 0.3 * sin(t * 0.4)); b = 0.5 + 0.17 * sin(t * 0.55 + Math.abs(u) * 2.4); }
          else if (program === 1) { a = odd * 0.5 * Math.cos(t * 0.45) - u * 0.3; b = 0.48 + 0.14 * sin(t * 0.6 + i); }
          else if (program === 2) { a = 0.35 * sin(beat * 0.39 + u * 2.5); b = 0.5 + 0.22 * sin(beat * 0.785 + u * 3); }
          else { a = u * 0.75; b = (odd > 0 ? 0.62 : 0.16) + 0.1 * sin(t * 0.5 + i * 0.5); }
        } else if (!on) { a = u * 0.3; b = 0.2; }                      // a: outwards from straight up, b: towards the hall
        else if (program === 0) { a = u * (0.25 + 0.3 * sin(t * 0.45)); b = 0.2 + 0.14 * sin(t * 0.6 + i); }
        else if (program === 1) { a = -u * 0.55 + 0.1 * sin(t * 0.7); b = 0.16; }
        else if (program === 2) { a = 0.45 * sin(beat * 0.39 + u * 2); b = 0.2 + 0.12 * sin(beat * 0.785 + i); }
        else { a = odd * 0.32 * sin(beat * 0.39); b = 0.14 + 0.1 * sin(t * 0.8 + i * 0.4); }
        pan[i] += (a - pan[i]) * ease; tilt[i] += (b - tilt[i]) * ease;
        const sa = sin(pan[i]), ca = Math.cos(pan[i]), sb = sin(tilt[i]), cb = Math.cos(tilt[i]);
        if (roof) dir.setXYZ(i, sa * cb, -sb, -ca * cb); else dir.setXYZ(i, sa * cb, ca * cb, -sb);
        // two colours at a time; on the beat neighbouring lamps take turns
        const turn = program === 2 ? 0.35 + 0.65 * Math.max(0, sin(beat * Math.PI * 0.5 + (i >> 1) * 1.57)) : 1;
        col.setHSL((hue + (odd > 0 ? 0 : 0.42) + (roof ? 0 : 0.08)) % 1, 0.95, 0.55);
        tint.setXYZW(i, col.r, col.g, col.b, on ? (0.16 + env * 0.42 + pulse * 0.75) * turn : 0.05);
        if (roof && (i & 1) === (i >> 1 & 1)) {        // one lamp of every pair lights the crowd below it
          const k = i >> 1, far = (origin.getY(i) - HEADS) / Math.max(0.05, sb), x = origin.getX(i) + dir.getX(i) * far, z = origin.getZ(i) + dir.getZ(i) * far;
          pools[k].set(x, z, 1 / (120 + far * 0.11) ** 2); poolLight[k].copy(col).multiplyScalar(on ? tint.getW(i) * 1.5 : 0);
        }
      }
      for (const a of moving) a.needsUpdate = true;
    },
  };
}
