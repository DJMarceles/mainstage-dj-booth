// Draw the many small parts of the equipment in a handful of draw calls.
//
// Every knob, button cap and fader is its own mesh: about a thousand per booth.
// Drawn one by one that keeps the processor busier than the graphics chip, on a
// laptop and even more in a headset (which draws everything twice). Meshes that
// share a shape and a kind of material are therefore drawn together as one
// instanced mesh; the colour and the glow of each part travel along per
// instance, so lit buttons still light. The original meshes stay in place (moved
// to a layer the camera does not draw): the interaction code keeps using them,
// and every frame their position and light are copied to the instanced copy.
// Used on the website (src/main.js) and in VR (src/vr.js).
import * as THREE from 'three';

const HIDE = 5;                      // layer of the originals while they are batched (1 and 2 are the eyes in VR)
const MAPS = ['map', 'bumpMap', 'normalMap', 'emissiveMap', 'alphaMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'lightMap', 'envMap'];
const black = new THREE.Color(0);

function signature(o) {
  const m = o.material, g = o.geometry;
  if (!m || Array.isArray(m) || !g || !g.attributes.position || o.isInstancedMesh || o.isSkinnedMesh) return null;
  if (!(m.isMeshStandardMaterial || m.isMeshBasicMaterial) || m.isMeshPhysicalMaterial) return null;
  if (!m.visible || !m.colorWrite || !m.depthTest || !m.depthWrite) return null;          // invisible grab areas and special cases stay as they are
  if (m.transparent || m.opacity < 1 || m.vertexColors || m.wireframe || m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile) return null;
  for (const k of MAPS) if (m[k]) return null;
  if (o.matrixWorld.determinant() < 0) return null;
  return [g.uuid, m.type, m.roughness ?? 0, m.metalness ?? 0, m.envMapIntensity ?? 0, m.side, m.flatShading ? 1 : 0, m.fog ? 1 : 0, m.toneMapped ? 1 : 0, o.renderOrder, o.castShadow ? 1 : 0, o.receiveShadow ? 1 : 0].join('|');
}

export function makeBatch(scene) {
  let sets = [];
  const frustum = new THREE.Frustum(), view = new THREE.Matrix4(), ball = new THREE.Sphere();
  const shown = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
  return {
    get count() { return sets.length; },
    // collect every visible mesh under the given objects that can be drawn together with at least `min` others
    bake(roots, min = 2) {
      this.clear(); roots = [roots].flat();
      const by = new Map();
      for (const root of roots) root.updateMatrixWorld(true), root.traverse((o) => { if (!o.isMesh || !shown(o) || o.layers.mask !== 1) return; const k = signature(o); if (!k) return; if (!by.has(k)) by.set(k, []); by.get(k).push(o); });
      for (const list of by.values()) {
        if (list.length < min) continue;
        const src = list[0], sm = src.material, n = list.length, basic = sm.isMeshBasicMaterial;
        // same vertex data, own attribute list: the instance attributes must not end up on the original geometry
        const g = new THREE.BufferGeometry(); g.index = src.geometry.index; Object.assign(g.attributes, src.geometry.attributes); g.groups = src.geometry.groups;
        const emis = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); emis.setUsage(THREE.DynamicDrawUsage);
        let mat;
        if (basic) mat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: sm.side, fog: sm.fog, toneMapped: sm.toneMapped });
        else {
          mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: sm.roughness, metalness: sm.metalness, envMapIntensity: sm.envMapIntensity, side: sm.side, flatShading: sm.flatShading, fog: sm.fog });
          g.setAttribute('iEmis', emis);
          mat.onBeforeCompile = (sh) => {
            sh.vertexShader = 'attribute vec3 iEmis;\nvarying vec3 vEmis;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvEmis = iEmis;');
            sh.fragmentShader = 'varying vec3 vEmis;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = vEmis;');
          };
          mat.customProgramCacheKey = () => 'batch';
        }
        const im = new THREE.InstancedMesh(g, mat, n); im.frustumCulled = false; im.renderOrder = src.renderOrder - 0.1;        // knobs before the panels they cover
        im.matrixAutoUpdate = false; im.castShadow = src.castShadow; im.receiveShadow = src.receiveShadow;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceMatrix.array.fill(0);
        im.setColorAt(0, black); im.instanceColor.array.fill(-1); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
        scene.add(im);
        if (!src.geometry.boundingSphere) src.geometry.computeBoundingSphere();
        for (const o of list) o.layers.set(HIDE);
        sets.push({ im, list, emis, basic, ball: src.geometry.boundingSphere });
      }
      this.sync();
      return sets.length;
    },
    // Copy where every part is, its colour and how brightly it glows; upload only what changed.
    // Parts that are hidden or outside the view of `camera` are left out. World matrices must be up to date.
    sync(camera) {
      if (camera) frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      for (const s of sets) {
        const ma = s.im.instanceMatrix.array, ca = s.im.instanceColor.array, ea = s.emis.array; let n = 0, mDirty = false, cDirty = false, eDirty = false;
        for (const o of s.list) {
          if (!shown(o) || (camera && !frustum.intersectsSphere(ball.copy(s.ball).applyMatrix4(o.matrixWorld)))) continue;
          const m = o.material, j = n * 16, k = n * 3, e = o.matrixWorld.elements; n++;
          if (ma[j + 12] !== e[12] || ma[j + 13] !== e[13] || ma[j + 14] !== e[14] || ma[j] !== e[0] || ma[j + 5] !== e[5] || ma[j + 10] !== e[10] || ma[j + 1] !== e[1] || ma[j + 2] !== e[2] || ma[j + 6] !== e[6]) { ma.set(e, j); mDirty = true; }
          const c = m.color;
          if (ca[k] !== c.r || ca[k + 1] !== c.g || ca[k + 2] !== c.b) { ca[k] = c.r; ca[k + 1] = c.g; ca[k + 2] = c.b; cDirty = true; }
          if (!s.basic) {
            const q = m.emissiveIntensity, r = m.emissive.r * q, gg = m.emissive.g * q, b = m.emissive.b * q;
            if (ea[k] !== r || ea[k + 1] !== gg || ea[k + 2] !== b) { ea[k] = r; ea[k + 1] = gg; ea[k + 2] = b; eDirty = true; }
          }
        }
        s.im.count = n; s.im.visible = n > 0;
        if (mDirty) s.im.instanceMatrix.needsUpdate = true;
        if (cDirty) s.im.instanceColor.needsUpdate = true;
        if (eDirty) s.emis.needsUpdate = true;
      }
    },
    // back to the original meshes
    clear() {
      for (const s of sets) { for (const o of s.list) o.layers.set(0); scene.remove(s.im); s.im.material.dispose(); s.im.dispose(); }
      sets = [];
    },
  };
}
