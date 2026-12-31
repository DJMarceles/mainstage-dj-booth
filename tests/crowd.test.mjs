import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { Group } from '../vendor/three.module.min.js';

// Use the browser's import map target, including its exact geometry implementation.
const url = new URL('../vendor/three.module.min.js', import.meta.url).href;
const hook = registerHooks({
  resolve(id, context, next) {
    return id === 'three' ? { url, shortCircuit: true } : next(id, context);
  },
});
const { buildCrowd } = await import('../src/scene/crowd.js');
hook.deregister();

// One instance per visitor and one draw per single-material mesh per pass.
function checkBatch({ grp }, expected, maxDraws, maxPerPerson) {
  let count = 0, draws = 0, triangles = 0;
  grp.traverse(mesh => {
    if (!mesh.isMesh) return;
    assert.ok(mesh.isInstancedMesh && !Array.isArray(mesh.material));
    assert.ok(mesh.count >= 0 && mesh.count <= mesh.instanceMatrix.count);
    const { index, attributes } = mesh.geometry;
    const perPerson = (index ?? attributes.position).count / 3;
    assert.ok(perPerson > 0 && perPerson <= maxPerPerson, `${perPerson} triangles per person`);
    assert.ok(attributes.position.array.every(Number.isFinite));
    count += mesh.count;
    triangles += mesh.count * perPerson;
    if (mesh.count) draws++;
  });
  assert.equal(count, expected);
  assert.ok(draws <= maxDraws, `${draws} draws exceed ${maxDraws}`);
  return triangles;
}

test('hall retains the audience at each quality level within the previous render budget', () => {
  const { near, far } = buildCrowd(new Group());
  function check(n, f) {
    const triangles = checkBatch(near, n, 9, 1312) + checkBatch(far, f, 5, 285);
    assert.ok(triangles < n * 1312 + f * 285, `${triangles} hall triangles`);
  }
  check(240, 1160);
  far.setCount(400);
  check(240, 400);
  near.setCount(110);
  far.setCount(260);
  check(110, 260);
  near.setCount(null);
  far.setCount(null);
  check(240, 1160);
});

test('both Boiler Room layouts fit the previous stage audience budget', () => {
  const { vipSet } = buildCrowd(new Group());
  for (const n of [105, 140]) {
    let i = 0;
    const inside = () => ({ x: (i % 14) * 60, z: 60 + Math.floor(i++ / 14) * 60 });
    checkBatch(vipSet(n, inside, { x: 0, z: 0 }), n, 9, 1438);
  }
});

test('beat, light and VR hop animate through uniforms without uploading visitor matrices', () => {
  const parent = new Group();
  const crowd = buildCrowd(parent);
  const versions = [];
  parent.traverse(m => {
    if (!m.isInstancedMesh) return;
    versions.push([m, m.instanceMatrix.version]);
    const { attributes, index } = m.geometry;
    assert.ok(index.array.every(i => i < attributes.position.count));
    for (const attr of Object.values(attributes)) {
      assert.equal(attr.count, attr.isInstancedBufferAttribute ? m.count : attributes.position.count);
      assert.ok(attr.array.every(Number.isFinite));
    }
  });
  const { rhythm, wash, hop } = versions[0][0].material.uniforms;
  crowd.update(0, 0, 0, 0, 0, false, 1);
  const previous = rhythm.value.clone();
  assert.equal(wash.value.getHex(), 0);
  crowd.update(0.5, 1, 0.6, 0.5, 0.4, true, 0.3);
  assert.notDeepEqual(rhythm.value, previous);
  assert.notEqual(wash.value.getHex(), 0);
  assert.equal(hop.value, 0.3);
  for (const [mesh, version] of versions) assert.equal(mesh.instanceMatrix.version, version);
});
