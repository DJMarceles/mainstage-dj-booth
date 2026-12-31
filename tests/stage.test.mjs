import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import * as THREE from '../vendor/three.module.min.js';

// Use the browser's import map target, and a canvas that accepts every drawing command.
const url = new URL('../vendor/three.module.min.js', import.meta.url).href;
const hook = registerHooks({ resolve: (id, context, next) => (id === 'three' ? { url, shortCircuit: true } : next(id, context)) });
const context = new Proxy({}, {
  get: (o, key) => o[key] ?? (key === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : () => ({ addColorStop() {} })),
  set: (o, key, value) => ((o[key] = value), true),
});
globalThis.document = { createElement: () => ({ getContext: () => context }) };
globalThis.Image = class {};
const { buildDJs } = await import('../src/scene/dj.js');
const { buildRig } = await import('../src/scene/rig.js');
const { buildCrowd } = await import('../src/scene/crowd.js');
const { makeBatch } = await import('../src/batch.js');
const { buildStage } = await import('../src/scene/stage.js');
const { buildParticles, AIR, BURN } = await import('../src/scene/particles.js');
const { contactMap } = await import('../src/scene/floor.js');
const { GradePass } = await import('../src/grade.js');
hook.deregister();

const camera = (from, to) => {
  const c = new THREE.PerspectiveCamera(42, 16 / 9, 1, 6000); c.position.set(...from); c.lookAt(...to); c.updateMatrixWorld();
  return c;
};
const frustum = (c) => new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));

test('every DJ is one draw call and stays below the triangle budget of the previous figures', () => {
  const frames = [new THREE.Group(), new THREE.Group()], djs = buildDJs(new THREE.Scene(), frames);
  const previous = { m1: 18004, m2: 34696, f1: 13136, f2: 26272, mf: 31140 };
  for (const [mode, budget] of Object.entries(previous)) {
    djs.set(mode, false);
    let draws = 0, triangles = 0;
    for (const f of frames) f.traverse((o) => {
      if (!o.isMesh) return;
      const { index, attributes } = o.geometry; draws++; triangles += index.count / 3;
      assert.ok(o.isSkinnedMesh && attributes.position.array.every(Number.isFinite) && attributes.normal.array.every(Number.isFinite), `${mode} has a clean mesh`);
      for (let i = 0; i < attributes.skinWeight.count; i++) assert.ok(Math.abs(attributes.skinWeight.getX(i) + attributes.skinWeight.getY(i) + attributes.skinWeight.getZ(i) + attributes.skinWeight.getW(i) - 1) < 1e-5);
    });
    assert.equal(draws, mode === 'm1' || mode === 'f1' ? 1 : 2);
    assert.ok(triangles <= budget, `${mode}: ${triangles} triangles exceed ${budget}`);
  }
});

test('DJs step aside for a camera behind the booth, and get a booth each face to face', () => {
  const frames = [new THREE.Group(), new THREE.Group()], djs = buildDJs(new THREE.Scene(), frames);
  djs.set('mf', true);
  for (const f of frames) { let n = 0; f.traverse((o) => { n += o.isSkinnedMesh ? 1 : 0; }); assert.equal(n, 1); }
  djs.set('m1', false);
  djs.update(0, 0.5, 0, 1, camera([0, 70, 112], [0, 10, -40])); assert.equal(djs.hidden, true);
  djs.update(1, 0.5, 2, 1, camera([0, 78, -135], [0, 52, 45])); assert.equal(djs.hidden, false);
  djs.set('none', false); assert.equal(djs.mode, 'none');
});

test('roof beams always point down into the hall, floor beams up', () => {
  const rig = buildRig(new THREE.Group());
  for (let i = 0; i < 4000; i++) {
    const beat = i * 0.37;
    rig.update(i * 0.17, beat, 0.8, Math.exp(-(beat % 1) * 4), (i * 0.001) % 1, i % 500 > 20);
    for (let k = 0; k < rig.dir.count; k++) {
      const x = rig.dir.getX(k), y = rig.dir.getY(k), z = rig.dir.getZ(k);
      assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-4);
      if (k < 12) assert.ok(z < -0.2 && y < 0.02, `roof lamp ${k} points at ${[x, y, z]}`);
      else assert.ok(y > 0.5 && z < 0.05, `floor lamp ${k} points at ${[x, y, z]}`);
    }
  }
});

test('beams light the people they land on and nobody when the music stops', () => {
  const g = new THREE.Group(), rig = buildRig(g), crowd = buildCrowd(g, rig);
  const lit = () => { let n = 0; for (const s of [crowd.near, crowd.far]) s.grp.traverse((o) => { if (o.isMesh) for (let i = 0; i < o.count; i++) n += o.userData.beam.getX(i) + o.userData.beam.getY(i) + o.userData.beam.getZ(i) > 0.05 ? 1 : 0; }); return n; };
  for (let i = 0; i < 60; i++) rig.update(i * 0.05, 16, 0.8, 0.5, 0.3, true);
  crowd.update(3, 16, 0.8, 0.5, 0.3, true, 1); const during = lit();
  assert.ok(during > 60 && during < 1000, `${during} people lit`);
  rig.update(3.1, 16, 0, 0, 0.3, false); crowd.update(3.1, 16, 0, 0, 0.3, false, 1); assert.equal(lit(), 0);
});

test('the audience behind the camera is skipped, in front of it never', () => {
  const crowd = buildCrowd(new THREE.Group());
  const drawn = () => { let n = 0; for (const s of [crowd.near, crowd.far]) s.grp.traverse((o) => { if (o.isMesh && o.visible) n += o.count; }); return n; };
  crowd.cull(frustum(camera([0, 78, -135], [0, 52, 45]))); assert.equal(drawn(), 0);
  crowd.cull(frustum(camera([0, 70, 112], [0, 10, -40]))); assert.equal(drawn(), 1400);
  crowd.cull(frustum(camera([0, 78, -135], [0, 52, 45]))); crowd.cull(null); assert.equal(drawn(), 1400);
});

test('batched parts follow the originals, skip what is hidden or out of view, and give everything back', () => {
  const scene = new THREE.Scene(), root = new THREE.Group(), geo = new THREE.BoxGeometry(1, 1, 1), batch = makeBatch(scene); scene.add(root);
  const parts = [0, 1, 2, 3].map((i) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x111111 * (i + 1), emissive: 0xff0000, emissiveIntensity: i })); m.position.set(i * 10 - 15, 0, i === 3 ? 500 : 0); m.castShadow = true; root.add(m); return m; });
  assert.equal(batch.bake([root]), 1);
  const copy = scene.children.find((o) => o.isInstancedMesh), at = new THREE.Matrix4(), place = (i) => { copy.getMatrixAt(i, at); return at.elements[12]; };
  assert.equal(copy.count, 4); assert.ok(copy.castShadow); assert.ok(parts.every((m) => m.layers.mask !== 1));
  const c = camera([0, 0, 60], [0, 0, 0]);
  batch.sync(c); assert.equal(copy.count, 3);                                     // the last part is behind the camera
  parts[0].visible = false; parts[1].position.x = -6; parts[2].material.emissiveIntensity = 0.5; scene.updateMatrixWorld(); batch.sync(c);
  assert.equal(copy.count, 2); assert.equal(place(0), -6); assert.equal(place(1), 5); assert.equal(copy.geometry.attributes.iEmis.getX(1), 0.5);
  batch.sync(); assert.equal(copy.count, 3);
  batch.clear(); assert.ok(parts.every((m) => m.layers.mask === 1)); assert.ok(!scene.children.includes(copy));
});

test('the scene is drawn from front to back, so hidden pixels are not lit for nothing', () => {
  const scene = new THREE.Scene(), stage = buildStage(scene), of = (f) => { const l = []; scene.traverse((o) => { if (o.isMesh && f(o)) l.push(o.renderOrder); }); return l; };
  const flat = (o) => o.matrixWorld.elements.slice(12, 15).map(Math.round).join();
  scene.updateMatrixWorld(true);
  const table = of((o) => o.parent === stage.furniture), floor = of((o) => flat(o) === '0,-105,45'), ground = of((o) => flat(o) === '0,-230,-3000');
  const crowd = of((o) => o.isInstancedMesh && o.geometry.attributes.beam), light = of((o) => o.material.blending === THREE.AdditiveBlending);
  assert.ok(table.length && floor.length === 1 && ground.length === 1 && crowd.length && light.length);
  const before = (a, b, what) => assert.ok(Math.max(...a) < Math.min(...b), what);
  before(table, floor, 'table before floor'); before(floor, ground, 'floor before the ground under it'); before(ground, light, 'light beams last');
});

test('sparks at every new phrase, confetti at every fourth one, and nothing drawn in between', () => {
  const fx = buildParticles(new THREE.Group(), 'vec3 pal(float x) { return vec3(x); }'), seen = () => [fx.sparks.visible, fx.paper.visible];
  let t = 0; const play = (beat, env = 0.8, on = true) => { t += 0.05; fx.update(t, beat, env, 0.3, on); return seen(); };
  play(0); assert.deepEqual(play(16), [false, false]);
  assert.deepEqual(play(32), [true, false]); t += BURN; assert.deepEqual(play(40), [false, false]);
  for (const beat of [64, 96]) { play(beat - 1); assert.deepEqual(play(beat), [true, false], `only sparks at ${beat}`); t += BURN; assert.deepEqual(play(beat + 8), [false, false]); }
  play(127); assert.deepEqual(play(128), [true, true]); t += BURN; assert.deepEqual(play(134), [false, true]); t += AIR; assert.deepEqual(play(150), [false, false]);
  play(255); assert.deepEqual(play(256, 0.05), [false, false], 'not in silence');
  play(383); assert.deepEqual(play(384, 0.8, false), [false, false], 'not when nothing plays');
  play(10); assert.deepEqual(play(200), [false, false], 'not after a jump in time');
  assert.ok(fx.paper.geometry.instanceCount * 2 + fx.sparks.geometry.instanceCount * 2 <= 6000, 'triangle budget of the effects');
});

test('the floor is darker where something stands, and is only redrawn when the line-up changes', () => {
  const map = contactMap([0.34, -0.562]), at = (x, z, c) => map.tex.image.data[(Math.floor((z + 320) / 730 * 288) * 1024 + Math.floor((x + 1300) / 2600 * 1024)) * 4 + c];
  map.draw({ booths: [{ x: 0, z: 0, turn: 0 }], djs: [{ booth: 0, x: 40, z: 84 }], people: [{ x: -300, z: 200 }], runs: [[-131, 34, -131, 227]] });
  assert.equal(at(700, 0, 0), 255); assert.equal(at(700, 0, 1), 255);                    // empty floor
  assert.ok(at(0, -4, 0) < 110, 'little light gets under the table'); assert.ok(at(30, -60, 1) < 40, 'the table keeps the work light from the floor behind it');
  assert.ok(at(-300, 200, 0) < 90 && at(-131, 100, 0) < 200, 'people and fences');
  assert.ok(at(40, 84, 2) < 90 && at(40, 84, 0) > 200 && at(40, 84, 3) === 255, 'a DJ has a channel of their own, because they can step aside');
  // face to face: the same spots on the table give the same shade when the booth is moved and turned a quarter (x, z on the table -> -41 - z, -40 + x on the floor)
  const spots = [[0, 0], [80, 0], [-80, 0], [0, 30], [170, 0]], shade = spots.map(([x, z]) => at(x, z, 0));
  map.draw({ booths: [{ x: -41, z: -40, turn: -Math.PI / 2 }] });
  spots.forEach(([x, z], i) => assert.ok(Math.abs(at(-41 - z, -40 + x, 0) - shade[i]) <= 12, `the shade turns with the booth: ${x},${z} was ${shade[i]}, is ${at(-41 - z, -40 + x, 0)}`));
  assert.ok(shade[1] < 140 && shade[4] > 240, 'dark under the table, light beside it');

  const scene = new THREE.Scene(), stage = buildStage(scene), frames = [new THREE.Group(), new THREE.Group()], djs = buildDJs(scene, frames); let tex; frames[1].visible = false; stage.stand(frames, djs);
  scene.traverse((o) => { tex ??= o.material?.uniforms?.contact?.value; });
  for (let i = 0; i < 5; i++) stage.update(i, 0.5, i, true); const first = tex.version; stage.update(6, 0.5, 6, true); assert.equal(tex.version, first);
  djs.set('mf', false); stage.update(7, 0.5, 7, true); stage.update(8, 0.5, 8, true); assert.equal(tex.version, first + 1);
  stage.setCrowd(true, false); stage.update(9, 0.5, 9, true); assert.equal(tex.version, first + 2);
});

test('the colour grade sits inside the last pass, between tone mapping and the colour space', () => {
  const pass = new GradePass(), code = pass.material.fragmentShader, order = ['ACESFilmicToneMapping( gl_FragColor', 'vec3 c = clamp', 'sRGBTransferOETF', '52.9829189'].map((x) => code.indexOf(x));
  assert.ok(order.every((n, i) => n > (order[i - 1] ?? 0)), order.join());
});
