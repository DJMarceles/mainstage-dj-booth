// What the equipment mirrors: the festival itself, as light in every direction seen from the booth.
// Three.js turns it once, at start-up, into a map that every shiny material reads. It replaces the
// neutral studio room that three.js ships, so it costs nothing extra per frame.
// The colours are fixed; the parts that follow the show live are the floor (floor.js) and the lights.
import * as THREE from 'three';

const sky = `
  varying vec3 at;
  // light of a flat screen: centre c, half width along r, half height straight up. Returns where it is hit in -1..1, or z = 0.
  vec3 screen(vec3 d, vec3 c, vec3 r, float up, float soft) {
    vec3 n = cross(r, vec3(0.0, 1.0, 0.0)); float k = dot(c, n) / dot(d, n); vec3 p = d * k - c; float w = dot(r, r);
    vec2 q = vec2(dot(p, r) / w, p.y / up);
    return vec3(q, k > 0.0 ? smoothstep(1.0 + soft, 1.0 - soft, abs(q.x)) * smoothstep(1.0 + soft, 1.0 - soft, abs(q.y)) : 0.0);
  }
  vec3 show(float x) { return mix(vec3(0.95, 0.10, 0.62), vec3(0.10, 0.42, 1.0), smoothstep(-0.7, 0.7, x)); }
  void main() {
    vec3 d = normalize(at), c = vec3(0.012, 0.016, 0.040);
    c += vec3(0.16, 0.12, 0.20) * exp(-abs(d.y) * 7.0);                                                   // haze and glow above the horizon
    if (d.y < 0.0) {
      c = mix(c, vec3(0.020, 0.018, 0.026), smoothstep(0.0, -0.12, d.y));                                 // stage floor
      if (d.z < 0.0) c += vec3(0.24, 0.17, 0.22) * smoothstep(-0.45, -0.05, d.y) * smoothstep(0.0, -0.5, d.z) * (0.6 + 0.4 * sin(atan(d.x, d.z) * 46.0));      // audience in the light
    }
    vec3 s = screen(d, vec3(0.0, 178.0, 330.0), vec3(750.0, 0.0, 0.0), 260.0, 0.03);                      // LED wall behind the DJ: columns of light, the logo in the middle
    float bar = floor(abs(s.x) * 14.0), top = 0.45 * abs(sin(bar * 12.9898)) + 0.45 * abs(s.x) - 0.35;
    c += s.z * show(s.x) * (0.45 + 1.5 * step(s.y, top)) * smoothstep(0.1, 0.6, length(s.xy * vec2(1.6, 0.8)));
    c += s.z * vec3(0.9, 0.92, 1.0) * 1.1 * smoothstep(0.55, 0.30, length(s.xy * vec2(1.5, 0.9)));
    for (float k = -1.0; k < 2.0; k += 2.0) {
      s = screen(d, vec3(k * 1150.0, 228.0, -520.0), vec3(k * 256.0, 0.0, -238.0), 170.0, 0.05);          // side screens
      c += s.z * show(k * 0.8) * (0.9 + 0.7 * sin(s.x * 9.0));
    }
    // Front light from the lighting tower in the hall: it lights the faces of the DJs and gives jog wheels and knobs their sheen.
    // It hangs low on purpose. The players' screens mirror what is straight above the booth, and that part stays dark, so they stay readable.
    vec2 f = vec2(atan(d.x, -d.z) / 1.05, (d.y - 0.44) / (d.y > 0.44 ? 0.36 : 0.26));
    c += vec3(1.0, 0.93, 0.84) * 4.0 * exp(-dot(f, f));
    if (d.y > 0.0) {
      vec2 p = d.xz / d.y * 460.0;                                                                        // where it is in the roof over the stage, in cm
      c += vec3(1.0, 0.93, 0.84) * 4.0 * smoothstep(24.0, 12.0, abs(p.y - 215.0)) * smoothstep(520.0, 470.0, abs(p.x)) * step(0.1, fract(p.x / 95.0 + 0.5));      // white work light on the back truss
      vec2 lamp = vec2(mod(p.x, 150.0) - 75.0, p.y + 118.0);                                              // the moving heads, two colours in turn
      c += mix(vec3(1.0, 0.25, 0.70), vec3(0.25, 0.65, 1.0), step(0.5, fract(floor(abs(p.x) / 150.0) * 0.5))) * 7.0 * smoothstep(24.0, 6.0, length(lamp)) * step(abs(p.x), 900.0);
      c += vec3(0.88, 0.84, 0.84) * smoothstep(0.25, 1.0, d.y);                                            // what the haze over the stage scatters down
    }
    gl_FragColor = vec4(c, 1.0);
  }`;

export function stageEnvironment(renderer) {
  const scene = new THREE.Scene(), box = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthTest: false, depthWrite: false,
    vertexShader: 'varying vec3 at; void main() { at = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: sky,
  }));
  scene.add(box);
  const maker = new THREE.PMREMGenerator(renderer), map = maker.fromScene(scene, 0.02, 0.1, 10).texture;
  maker.dispose(); box.geometry.dispose(); box.material.dispose();
  return map;
}
