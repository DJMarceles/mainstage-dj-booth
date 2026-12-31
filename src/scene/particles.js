// Special effects at the turning points of the music: sparks from the edge of the stage at every new
// phrase of 32 beats, and confetti over the audience at every fourth one (128 beats).
// The graphics chip works out where every piece is from its number and the time since the shot, so a
// few thousand pieces are two draw calls, no work for the processor, and nothing at all between shots.
// No piece ever flies over the booths: the equipment stays free.
import * as THREE from 'three';

const PAPER = 1500, SPARKS = 1500, FOUNTAINS = 6;
const PHRASE = 32, CONFETTI = 4;                                // beats in a phrase, and confetti at every so many phrases
export const AIR = 9, BURN = 2.6;                               // seconds that the confetti stays in the air, and that the sparks burn

const quad = (count) => {
  const g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(count * 4); for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = count; return g;
};

export function buildParticles(parent, palette) {
  const uniforms = { age: { value: 0 }, hue: { value: 0 }, booth: { value: new THREE.Vector2(150, 0) }, ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog) };
  const add = (count, order, options) => { const m = new THREE.Mesh(quad(count), new THREE.ShaderMaterial({ uniforms, ...options })); m.frustumCulled = false; m.visible = false; m.renderOrder = order; parent.add(m); return m; };

  // Paper: shot up from both corners of the stage, slowed down by the air, then fluttering down. Every piece keeps turning, so it glints.
  const paper = add(PAPER, 0.45, {
    side: THREE.DoubleSide, fog: true,
    vertexShader: `#include <fog_pars_vertex>
      attribute vec4 seed; uniform float age, hue; uniform vec2 booth; varying vec3 col;
      ${palette}
      void main() {
        float side = seed.x < 0.5 ? -1.0 : 1.0, t = max(age - seed.w * 0.7, 0.0), n = fract(seed.x * 91.7), burst = 1.0 - exp(-t * 2.6);
        vec3 from = vec3(side * 640.0, -90.0, -300.0), to = vec3(side * (640.0 - 1150.0 * seed.y), 190.0 + 380.0 * n, -330.0 - 1000.0 * pow(seed.z, 1.4) + 420.0 * step(0.8, n));      // one in five lands on the stage
        vec3 p = mix(from, to, burst); float fall = max(t - 0.5, 0.0);
        p.y -= (66.0 + 50.0 * seed.w) * fall * fall / (fall + 0.8);
        p.xz += vec2(sin(t * (1.1 + n) + seed.y * 40.0), cos(t * (0.9 + seed.w) + seed.z * 40.0)) * 34.0 * burst;
        float inside = step(abs(p.x), booth.x) * step(-booth.y - 70.0, p.z), low = p.z > -322.0 ? -99.0 : -229.0;      // over the booth, or down on the floor: gone
        float a = t * (3.0 + 5.0 * n) + seed.x * 60.0, b = t * (2.0 + 4.0 * seed.w) + seed.z * 60.0; vec3 u = vec3(cos(a), sin(a) * sin(b), sin(a) * cos(b)), v = vec3(0.0, cos(b), -sin(b));
        float size = (1.0 - inside) * step(low, p.y) * step(0.001, t) * (1.0 - smoothstep(${(AIR - 1).toFixed(1)}, ${AIR.toFixed(1)}, age));
        p += (u * position.x * 1.7 + v * position.y * 2.8) * size;
        vec4 mvPosition = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
        vec3 face = cross(u, v); float shine = abs(dot(face, normalize(vec3(0.2, 0.55, 0.8)))), kind = fract(seed.y * 17.3);
        col = (kind < 0.35 ? vec3(0.95) : kind < 0.65 ? vec3(1.0, 0.72, 0.25) : pal(hue + 0.42 * step(0.82, kind))) * (0.16 + 0.55 * shine + 2.2 * pow(shine, 18.0));
      }`,
    fragmentShader: `#include <fog_pars_fragment>
      varying vec3 col;
      void main() {
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  });

  // Sparks: fountains along the front edge. Each spark is a thin streak along its own path that cools from white to orange.
  const sparks = add(SPARKS, 2, {
    side: THREE.DoubleSide, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    vertexShader: `attribute vec4 seed; uniform float age; varying vec3 col; varying vec2 q;
      void main() {
        float k = floor(seed.x * ${FOUNTAINS}.0) - ${(FOUNTAINS - 1) / 2}, life = 0.35 + 0.6 * seed.y, born = seed.w * ${(BURN - 0.9).toFixed(2)}, t = age - born, turn = seed.z * 6.2832, wide = 105.0 * sqrt(fract(seed.x * 57.0));
        vec3 speed = vec3(cos(turn) * wide, 430.0 + 260.0 * fract(seed.y * 7.0), sin(turn) * wide), p = vec3(k * 190.0, -99.0, -300.0) + speed * t - vec3(0.0, 410.0 * t * t, 0.0), v = speed - vec3(0.0, 820.0 * t, 0.0);
        vec4 a = modelViewMatrix * vec4(p, 1.0), b = modelViewMatrix * vec4(p - v * 0.022, 1.0); float unit = length(modelViewMatrix[0].xyz), on = step(0.0, t) * step(t, life) * step(age, ${BURN.toFixed(1)});
        vec2 along = b.xy / b.z - a.xy / a.z; along = length(along) > 1e-6 ? normalize(along) : vec2(0.0, 1.0);
        vec4 mv = mix(b, a, position.y * 0.5 + 0.5); mv.xy += vec2(along.y, -along.x) * position.x * 0.5 * unit * on; gl_Position = projectionMatrix * mix(a, mv, on);
        float heat = 1.0 - t / life; col = mix(vec3(1.0, 0.30, 0.05), vec3(1.0, 0.80, 0.50), heat * heat) * (0.3 + 2.4 * heat) * on; q = position.xy;
      }`,
    fragmentShader: `varying vec3 col; varying vec2 q;
      void main() {
        gl_FragColor = vec4(col * (1.0 - q.x * q.x) * (0.5 + 0.5 * q.y), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });

  let phrase = null, shot = -Infinity, big = false;
  return {
    paper, sparks,
    width(cm, depth) { uniforms.booth.value.set(cm, depth); },          // half the width of the booths, and how far they reach towards the hall
    // beat: beats since the start; env: loudness 0..1. A shot goes off when a new phrase starts while loud music plays
    update(t, beat, env, hue, on) {
      const now = Math.floor(beat / PHRASE);
      if (phrase !== null && now === phrase + 1 && on && env > 0.2) { shot = t; big = now % CONFETTI === 0; }
      phrase = now;
      const age = t - shot; uniforms.age.value = age; uniforms.hue.value = hue;
      sparks.visible = age >= 0 && age < BURN; paper.visible = big && age >= 0 && age < AIR;
    },
  };
}
