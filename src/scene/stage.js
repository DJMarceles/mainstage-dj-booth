// The booth table on a festival main stage: LED walls with the artist logo, a floor that
// reflects them, the light rig (rig.js), an animated festival audience (crowd.js) and the night around it.
// Everything reacts to level and beat.
import * as THREE from 'three';
import { buildCrowd } from './crowd.js';
import { buildRig } from './rig.js';
import { buildFloor } from './floor.js';
import { buildParticles } from './particles.js';
import { MAT, GEO } from './parts.js';

export const WORK = new THREE.Vector3(-55, 162, 91);      // the work light above the booth: from its target to the lamp (the light itself is made in main.js)

// ---- logo: assets/logo.(png|webp|jpg|svg) if present, otherwise a text placeholder
function logoTexture() {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512;
  const c = cv.getContext('2d'), tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  // placeholder: name between two simple wings
  c.strokeStyle = '#ffffff'; c.lineCap = 'round';
  for (const s of [-1, 1]) for (let i = 0; i < 9; i++) {
    c.lineWidth = 14 - i; c.globalAlpha = 0.85 - i * 0.05; c.beginPath();
    c.moveTo(512 + s * 150, 250 + i * 6); c.quadraticCurveTo(512 + s * (300 + i * 14), 120 + i * 30, 512 + s * (495 - i * 22), 190 + i * 34); c.stroke();
  }
  c.globalAlpha = 1; c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
  c.strokeStyle = '#10131c'; c.lineWidth = 14; c.font = '900 92px "Arial Black", Impact, sans-serif';
  for (const [s, y] of [['HOLYHOUSE', 215], ['KNOCKERS', 315]]) { c.strokeText(s, 512, y); c.fillText(s, 512, y); }
  const tryLoad = (list) => {
    if (!list.length) return;
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1024 / img.width, 512 / img.height) * 1.0, w = img.width * k, h = img.height * k;
      c.clearRect(0, 0, 1024, 512); c.drawImage(img, (1024 - w) / 2, (512 - h) / 2, w, h);
      // an opaque picture on a light background: turn the background transparent
      try {
        const d = c.getImageData(0, 0, 1024, 512), p = d.data, i0 = (((512 - h) / 2 + 2) | 0) * 4096 + (((1024 - w) / 2 + 2) | 0) * 4;
        if (p[i0 + 3] > 250 && p[i0] + p[i0 + 1] + p[i0 + 2] > 690) {
          for (let i = 0; i < p.length; i += 4) { const dk = 765 - p[i] - p[i + 1] - p[i + 2]; p[i + 3] = Math.min(255, dk * 4); p[i] = p[i + 1] = p[i + 2] = 255; }
          c.putImageData(d, 0, 0);
        }
      } catch {}
      tex.needsUpdate = true;
    };
    img.onerror = () => tryLoad(list.slice(1));
    img.src = list[0];
  };
  tryLoad(['assets/logo.png', 'assets/logo.webp', 'assets/logo.svg', 'assets/logo.jpg']);
  return tex;
}

// ---- the horizon, drawn once: light in the colour channels, tree tops and hills in alpha (0.25 = in front of the glow).
// One tile is 3375 cm wide and 2300 cm high and repeats eight times around the site.
function nightTexture() {
  const W = 1024, H = 512, px = new Uint8Array(W * H * 4), up = 2300 / H, wave = (x, k, o) => Math.sin(x / W * Math.PI * 2 * k + o);
  const dot = (x, y, r, [cr, cg, cb]) => { for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) { const f = 1 - Math.hypot(i - x, j - y) / r, q = (Math.max(0, j) * W + ((i + W) % W)) * 4; if (f > 0) { px[q] = Math.min(255, px[q] + cr * f); px[q + 1] = Math.min(255, px[q + 1] + cg * f); px[q + 2] = Math.min(255, px[q + 2] + cb * f); } } };
  for (let x = 0; x < W; x++) { const tree = (60 + 45 * wave(x, 1, 0) + 30 * wave(x, 3, 1) + 9 * wave(x, 17, 2) + 5 * wave(x, 41, 0)) / up; for (let y = 0; y < H; y++) px[(y * W + x) * 4 + 3] = y < tree ? 64 : 255; }
  const lamps = [[255, 150, 60], [255, 190, 110], [255, 120, 50], [90, 160, 255], [255, 70, 150]];
  for (let i = 0; i < 44; i++) dot(Math.random() * W, (12 + Math.random() * 70) / up, 2.2 + Math.random() * 1.6, lamps[Math.floor(Math.random() ** 1.6 * lamps.length)]);      // stalls, lamp posts and tents
  for (let i = 0; i < 46; i++) dot(Math.random() * W, (260 + Math.random() * 1700) / up, 1.1 + Math.random() * 0.5, [90, 105, 130]);
  const tex = new THREE.DataTexture(px, W, H); tex.wrapS = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
  return tex;
}

export function buildStage(scene) {
  const g = new THREE.Group(); scene.add(g);
  const dark = (c = 0x050506, r = 0.9) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0.2 });

  // ---- booth table, stage floor close to the crowd, barrier
  const table = new THREE.Mesh(GEO.box, new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.7, metalness: 0.3 }));
  // the booth's own furniture sits in a separate group, so the whole booth can be moved and turned
  const furniture = new THREE.Group(); g.add(furniture);
  table.scale.set(196, 5, 66); table.position.set(0, -2.5, -4); table.receiveShadow = true; furniture.add(table);
  const skirt = new THREE.Mesh(GEO.box, MAT.dark); skirt.scale.set(196, 96, 3); skirt.position.set(0, -52, -36); furniture.add(skirt);
  const stand = new THREE.Mesh(GEO.box, MAT.dark); stand.scale.set(30, 9, 10); stand.position.set(0, 4.5, -30); stand.castShadow = true; furniture.add(stand);
  const front = new THREE.Mesh(GEO.box, dark(0x08090c)); front.scale.set(2600, 130, 6); front.position.set(0, -165, -320); g.add(front);
  const lip = new THREE.Mesh(GEO.box, new THREE.MeshStandardMaterial({ color: 0x111111, emissive: new THREE.Color(0x4da3ff), emissiveIntensity: 1 }));
  lip.scale.set(2600, 3, 2); lip.position.set(0, -101, -323.5); g.add(lip);
  const barrier = new THREE.Mesh(GEO.box, dark(0x1a1c20, 0.5)); barrier.scale.set(2400, 105, 5); barrier.position.set(0, -178, -395); g.add(barrier);
  const ground = new THREE.Mesh(GEO.plane, new THREE.MeshStandardMaterial({ color: 0x0a0c10, roughness: 1 }));
  ground.scale.set(12000, 1, 9000); ground.position.set(0, -230, -3000); g.add(ground);

  // ---- LED surfaces: four animated looks that change every 32 beats, with the logo on top
  const logo = logoTexture(), shared = { t: { value: 0 }, lvl: { value: 0 }, beat: { value: 0 }, hue: { value: 0 }, look: { value: new THREE.Vector2() }, song: { value: 0 } };
  const PALETTE = 'vec3 pal(float x){ return 0.5 + 0.5 * cos(6.2831 * (x + vec3(0.0, 0.33, 0.67))); }';
  // aspect and width in cm of the screen; the LEDs themselves only show when you are close enough to see them
  const led = (aspect, size, dim, width) => new THREE.ShaderMaterial({
    uniforms: { ...shared, logo: { value: logo }, fit: { value: new THREE.Vector2(aspect / 2 / size, 1 / size) }, dim: { value: dim }, screen: { value: new THREE.Vector2(width, width / aspect) } }, fog: false,
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 u; uniform float t, lvl, beat, hue, dim, song; uniform vec2 fit, look, screen; uniform sampler2D logo;
      ${PALETTE}
      vec3 scene(float n, vec2 p, float pulse){          // p: centred, height -1..1
        float r = length(p), power = 0.3 + lvl * 0.8 + pulse * 0.6;
        if (n < 0.5) {                                    // flowing colour with an equaliser
          float w = sin(p.x * 1.7 + t * 1.3) + sin(p.y * 2.3 - t * 0.9) + sin((p.x + p.y) * 1.1 + t * 0.6), bar = floor(abs(p.x) * 7.0);
          float top = 0.10 + lvl * (0.5 + 0.5 * sin(bar * 12.9898 + t * 3.0)) * 0.75, h = p.y * 0.5 + 0.5, eq = step(h, top) * step(0.14, fract(abs(p.x) * 7.0)) * step(0.2, fract(h * 26.0));
          return pal(hue + w * 0.12) * (0.15 + 0.5 * eq) * power;
        }
        if (n < 1.5) {                                    // rings running out from the logo
          float ring = fract(r * 1.6 - song * 0.25), a = atan(p.y, p.x), ray = 0.55 + 0.45 * sin(a * 12.0 + t * 0.5);
          return pal(hue + r * 0.22) * (0.07 + 0.75 * smoothstep(0.62, 1.0, ring) * ray) * power;
        }
        if (n < 2.5) {                                    // chevrons marching with the beat
          float v = fract((abs(p.x) + p.y * 0.55) * 1.4 - song * 0.25), line = smoothstep(0.0, 0.05, v) * smoothstep(0.42, 0.34, v);
          return mix(pal(hue + 0.42), pal(hue), clamp(abs(p.x) * 0.5, 0.0, 1.0)) * (0.05 + 0.6 * line * (0.45 + 0.55 * v)) * power;
        }
        vec2 g = vec2(p.x, p.y + 0.25); float d = abs(g.y) + 0.05, depth = 0.6 / d;      // a grid running to the horizon under a glowing sky
        vec2 q = vec2(g.x * depth * 1.5, depth * 2.0 + song * 0.5), f = abs(fract(q) - 0.5), wide = min(fwidth(q) * 1.5, vec2(0.5));
        float grid = max(smoothstep(0.5 - 0.03 - wide.x, 0.5, f.x), smoothstep(0.5 - 0.05 - wide.y, 0.5, f.y)) * smoothstep(0.02, 0.35, abs(g.y));
        return (pal(hue + 0.1) * grid * step(g.y, 0.0) * 0.8 + pal(hue + 0.5) * exp(-abs(g.y) * 4.5) * 0.5 + pal(hue) * 0.05) * power;
      }
      void main(){
        vec2 cm = u * screen, p = (cm - 0.5 * screen) / (0.5 * screen.y); float pulse = exp(-beat * 5.0);
        vec3 bg = scene(look.x, p, pulse); if (look.y > 0.0) bg = mix(bg, scene(mod(look.x + 1.0, 4.0), p, pulse), look.y);
        vec2 lu = (u - 0.5) * fit + 0.5; vec4 l = texture2D(logo, lu);
        float a = l.a * step(0.0, lu.x) * step(lu.x, 1.0) * step(0.0, lu.y) * step(lu.y, 1.0);
        bg *= dim * mix(0.16, 1.0, smoothstep(0.35, 1.05, length((lu - 0.5) * vec2(2.0, 2.3))));      // darker behind the logo, so the letters read
        float shine = smoothstep(0.16, 0.0, abs(lu.x + lu.y * 0.3 - fract(song / 8.0) * 2.2 + 0.4));
        vec3 white = l.rgb * (0.40 + 0.30 * pulse * lvl + 0.45 * shine * lvl) * mix(vec3(1.0), pal(hue), 0.22);
        vec3 col = mix(bg, white, a);
        // LED dots every 2.5 cm and the seams between the 50 cm panels, both fading out before they could shimmer
        vec2 cell = cm / 2.5, dw = fwidth(cell), o = fract(cell) - 0.5; float near = smoothstep(0.30, 0.10, max(dw.x, dw.y));
        col *= mix(1.0, 0.45 + 1.1 * smoothstep(0.34, 0.05, dot(o, o) * 1.6), near);
        vec2 seam = abs(fract(cm / 50.0 + 0.5) - 0.5) * 50.0, sw = fwidth(cm); col *= 1.0 - 0.45 * step(200.0, screen.x) * max(smoothstep(0.4 + sw.x, 0.0, seam.x), smoothstep(0.4 + sw.y, 0.0, seam.y)) * smoothstep(3.0, 0.8, max(sw.x, sw.y));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const frontMat = led(190 / 90, 0.96, 0.7, 190);
  const makeFront = () => { const m = new THREE.Mesh(new THREE.PlaneGeometry(190, 90), frontMat); m.position.set(0, -50, -37.7); m.rotation.y = Math.PI; return m; };
  furniture.add(makeFront());
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(1500, 520), led(1500 / 520, 0.8, 1, 1500)); wall.position.set(0, 190, 330); wall.rotation.y = Math.PI; g.add(wall);
  const wingMat = led(700 / 340, 0.85, 1, 700);
  for (const s of [-1, 1]) { const w = new THREE.Mesh(new THREE.PlaneGeometry(700, 340), wingMat); w.position.set(s * 1150, 240, -520); w.rotation.y = -s * 0.75; g.add(w); }

  // ---- stage floor: its texture, shadows and mirror are in floor.js
  const deck = buildFloor(shared, PALETTE, WORK), floor = deck.mesh; g.add(floor);

  // ---- the night around the festival: a glow above the horizon, trees, lights far away and a few stars
  const sky = new THREE.Mesh(new THREE.CylinderGeometry(4300, 4300, 2300, 24, 1, true), new THREE.ShaderMaterial({
    uniforms: { ...shared, night: { value: nightTexture() } }, fog: false, side: THREE.BackSide, depthWrite: false,
    vertexShader: 'varying vec2 at; void main(){ at = vec2(uv.x * 8.0, uv.y); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 at; uniform float lvl, beat, hue; uniform sampler2D night;
      ${PALETTE}
      void main(){
        vec4 n = texture2D(night, at); float haze = exp(-at.y * 5.5) * n.a;
        gl_FragColor = vec4(n.rgb * 0.7 + (vec3(0.0009, 0.0012, 0.0035) + mix(vec3(0.010, 0.012, 0.034), pal(hue) * 0.05, 0.25 + 0.5 * lvl) * haze * (0.7 + 0.6 * lvl * exp(-beat * 4.0))), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  sky.position.set(0, 920 - 230, -300); sky.renderOrder = 1; g.add(sky);


  const rig = buildRig(g);
  const crowd = buildCrowd(g, rig);
  const effects = buildParticles(g, PALETTE);      // sparks and confetti
  const { near, far, vipSet } = crowd;
  // Draw order. Close to the camera first, so that a pixel which ends up hidden is not lit and coloured in for nothing.
  // The batched knobs come at -0.1 (src/batch.js), the equipment and the DJs at 0, then these; the sky (1) and the light (2+) are last.
  const order = (n, ...list) => { for (const o of list) o.renderOrder = n; };
  order(0.1, table, skirt, stand); order(0.15, floor); order(0.16, front); order(0.17, barrier);
  order(0.2, ...near.grp.children); order(0.25, ...far.grp.children); order(0.3, ...rig.solid); order(0.4, wall); order(0.5, ground);
  const span = (a, b) => a + Math.random() * (b - a);
  // crowd-control fences along a list of straight runs [x0, z0, x1, z1], standing on the stage floor
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0x8a8d94, roughness: 0.4, metalness: 0.9, envMapIntensity: 0.5 });
  const fences = (runs) => {
    const grp = new THREE.Group(); grp.visible = false; grp.userData.runs = runs; g.add(grp);
    const bars = []; let rails = 0;
    for (const [x0, z0, x1, z1] of runs) {
      const len = Math.hypot(x1 - x0, z1 - z0), ang = Math.atan2(x1 - x0, z1 - z0), n = Math.max(2, Math.round(len / 14));
      for (const y of [-97, -52, 3]) { const r = new THREE.Mesh(GEO.box, fenceMat); r.scale.set(3.2, 3.2, len); r.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); r.rotation.y = ang; grp.add(r); rails++; }
      for (let k = 0; k <= n; k++) bars.push([x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n, k % 8 === 0 ? 2.6 : 1.1]);
    }
    const im = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 102, 6), fenceMat, bars.length), m = new THREE.Matrix4();
    bars.forEach(([x, z, r], k) => { m.makeScale(r, 1, r); m.setPosition(x, -48, z); im.setMatrixAt(k, m); });
    im.frustumCulled = false; grp.add(im);
    return grp;
  };
  // Nobody stands on the hall side of the stage. Fences keep the people behind and beside the DJ(s).
  // single booth: behind and beside the DJ; the fenced strip behind the booth stays free for the DJ and the camera
  const vipStd = vipSet(105, () => { const x = span(-390, 390), z = span(40, 300); return Math.abs(x) < 151 && z < 247 ? null : { x, z }; }, { x: 0, z: 20 });
  const fenceStd = fences([[-131, 34, -131, 227], [131, 34, 131, 227], [-131, 227, 131, 227]]);
  // face to face: behind both DJs and at the back of the stage
  const vipF2f = vipSet(140, () => { const x = span(-445, 445), z = span(-150, 295); return Math.abs(x) < 251 && z < 115 ? null : { x, z }; }, { x: 0, z: -40 });
  const fenceF2f = fences([[-231, -158, -231, 95], [231, -158, 231, 95], [-231, 95, 231, 95]]);
  order(0.12, ...vipStd.grp.children, ...vipF2f.grp.children);
  // face to face: one LED screen across the hall side of the booths, so the hall does not see the DJs' legs
  const legScreen = new THREE.Group(); legScreen.visible = false; g.add(legScreen);
  { const back = new THREE.Mesh(GEO.box, MAT.dark); back.scale.set(466, 102, 3); back.position.set(0, -49, -160); legScreen.add(back);
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(462, 98), led(462 / 98, 0.92, 0.75, 462)); scr.position.set(0, -49, -161.7); scr.rotation.y = Math.PI; legScreen.add(scr); }

  const frustum = new THREE.Frustum(), view = new THREE.Matrix4();
  let hue = 0, env = 0, frames = [], djs = null, crowdKey = 0, drawn = null;
  return {
    // Boiler Room: on = people on stage around the DJ(s); f2f picks the layout for two booths
    setCrowd(boiler, f2f) {
      vipStd.grp.visible = fenceStd.visible = boiler && !f2f; vipF2f.grp.visible = fenceF2f.visible = boiler && f2f;
      legScreen.visible = f2f; crowdKey++;
      if (f2f) deck.front.set(-161.7, 231, 98); else deck.front.set(-37.7, 95, 95); effects.width(f2f ? 245 : 125, f2f ? 165 : 40);      // the screen that the floor in front of the booth mirrors
    },
    // Who and what stands on the floor, for its shadows: the booths (one Object3D each) and the DJs (dj.js)
    stand(booths, dancers) { frames = booths; djs = dancers; drawn = null; },
    hop: 1,                    // how high the crowd jumps (lower in VR)
    furniture, makeFront,      // booth A's table and LED front; a maker for a second booth's LED front
    lowDetail() { far.setCount(400); rig.lowDetail(); },
    // skip the parts of the audience and the rig that are completely outside the picture (no camera: show everything)
    cull(camera) {
      if (camera) frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      crowd.cull(camera && frustum); rig.cull(camera && frustum);
    },
    light: new THREE.Color(0), pulse: 0, hue: 0,      // colour and beat of the show, for whatever stands in its light
    // VR reduces both sections. Null restores the full section.
    setCrowdSize(nearN, farN) { near.setCount(nearN); far.setCount(farN); },
    update(t, level, beat, on) {
      env += (Math.min(1, level * 1.6) - env) * 0.15;
      const key = crowdKey * 1000 + (djs?.version ?? 0);
      if (key !== drawn) {              // something was moved: draw the shadows on the floor again
        drawn = key; const crowdOn = vipStd.grp.visible ? [vipStd, fenceStd] : vipF2f.grp.visible ? [vipF2f, fenceF2f] : null;
        deck.contact.draw({ booths: frames.filter((f) => f.visible).map((f) => ({ x: f.position.x, z: f.position.z, turn: f.rotation.y })), djs: djs?.places, people: crowdOn?.[0].people, runs: crowdOn?.[1].userData.runs });
      }
      if (djs) deck.djs.fromArray(djs.shown);
      const bp = beat - Math.floor(beat), pulse = Math.exp(-bp * 4) * env;
      hue = (hue + 0.0006 + pulse * 0.001) % 1;
      rig.update(t, beat, env, pulse, hue, on); effects.update(t, beat, env, hue, on);
      crowd.update(t, beat, env, pulse, hue, on, this.hop);
      const phrase = beat / 32, part = phrase - Math.floor(phrase);
      shared.look.value.set(Math.floor(phrase) & 3, part > 0.97 ? (part - 0.97) / 0.03 : 0); shared.song.value = beat % 64;
      this.light.setHSL(hue, 0.85, 0.6); this.pulse = pulse; this.hue = hue;
      shared.t.value = t; shared.lvl.value = env; shared.beat.value = bp; shared.hue.value = hue;
      lip.material.emissive.setHSL(hue, 0.9, 0.5); lip.material.emissiveIntensity = 0.6 + pulse * 2.5;
    },
  };
}
