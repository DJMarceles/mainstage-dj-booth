// Optional VR mode (WebXR, e.g. Meta Quest). Nothing here runs until the VR
// button is pressed: the normal website is unaffected.
//
// The scene is built in centimetres and WebXR works in metres. While VR is on,
// everything in the scene is moved into one "world" group that is scaled to
// 1/100 and shifted so that the spot behind the booth is where you stand. The
// headset and controllers stay in real metres (scaling the camera instead
// confuses three.js' culling). The controllers point a laser; the trigger is
// the mouse button, so every knob, fader, button, jog and screen works through
// the same code as on the website. With hand tracking (controllers put away)
// the tip of your index finger presses buttons and moves faders and the jog by
// touching them; pinching is the trigger of the laser, which is how you turn a
// knob (pinch it, then move your hand up or to the right).
import * as THREE from 'three';
import { makeBatch } from './batch.js';

export function setupVR({ renderer, scene, camera, interact, onEnter, onExit }) {
  const STAND = new THREE.Vector3(0, -100, 78);          // cm: on the stage floor, behind the booth
  const world = new THREE.Group(); world.scale.setScalar(0.01); world.position.copy(STAND).multiplyScalar(-0.01);
  const rig = new THREE.Group(); rig.visible = false; scene.add(rig);      // controllers, laser dots and the read-out, in metres
  const state = { active: false, supported: false, fps: 0 };
  const saved = {};
  const hands = [], batch = makeBatch(scene);
  const TOUCH = 0.045;                                   // m: the finger ray starts this far behind the fingertip
  const origin = new THREE.Vector3(), dir = new THREE.Vector3();

  // ---- controllers: a laser and a dot where it lands
  const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -1)]);
  for (let i = 0; i < 2; i++) {
    const c = renderer.xr.getController(i); rig.add(c);
    const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0x4da3ff, transparent: true, opacity: 0.8 })); line.scale.z = 1.5; c.add(line);
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.006, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff })); dot.visible = false; rig.add(dot);
    // hand tracking: the joints of this hand, drawn as small spheres in one draw call
    const hand = renderer.xr.getHand(i); rig.add(hand);
    const skin = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: 0xd9c2b0 }), 25); skin.frustumCulled = false; skin.count = 0; rig.add(skin);
    const h = { c, line, dot, hand, skin, down: false, touch: false, miss: 0, id: 1000 + i, tid: 1100 + i, ray: new THREE.Ray(), tray: new THREE.Ray(), tpos: new THREE.Vector3() };
    c.addEventListener('selectstart', () => { if (!state.active || h.touch) return; h.down = true; interact.down(evt(h)); });
    c.addEventListener('selectend', () => { if (!state.active) return; h.down = false; interact.up(evt(h)); });
    c.addEventListener('connected', () => { c.visible = true; }); c.addEventListener('disconnected', () => { c.visible = false; if (h.down) { h.down = false; interact.up(evt(h)); } });
    hands.push(h);
  }
  // a pointer event look-alike for the interaction code: the ray, plus "screen" coordinates
  // derived from where the hand is, so dragging a knob = moving your hand up or to the right
  function evt(h) {
    h.c.getWorldPosition(origin); dir.set(0, 0, -1).transformDirection(h.c.matrixWorld);
    h.ray.origin.copy(origin); h.ray.direction.copy(dir);
    return { pointerId: h.id, pointerType: 'xr', ray: h.ray, clientX: origin.x * 700, clientY: -origin.y * 700, shiftKey: false, button: 0, preventDefault() {} };
  }

  // the same for a fingertip: a short ray from just behind the tip, pointing where the finger points and down
  const tipV = new THREE.Vector3(), prevV = new THREE.Vector3(), m4 = new THREE.Matrix4(), DOWN = new THREE.Vector3(0, -1, 0);
  function tipRay(h) {
    const J = h.hand.joints, tip = J && J['index-finger-tip'], prev = J && J['index-finger-phalanx-distal'];
    if (!h.hand.visible || !tip || !prev || tip.visible === false) return null;
    tipV.copy(tip.position); prevV.copy(prev.position);
    dir.copy(tipV).sub(prevV).normalize().multiplyScalar(0.6).add(DOWN).normalize();
    h.tray.direction.copy(dir); h.tray.origin.copy(tipV).addScaledVector(dir, -TOUCH); h.tpos.copy(tipV);
    return { pointerId: h.tid, pointerType: 'xr', ray: h.tray, clientX: tipV.x * 700, clientY: -tipV.y * 700, shiftKey: false, button: 0, preventDefault() {} };
  }
  function touch(h) {
    const e = tipRay(h);
    if (!e) { if (h.touch) { h.touch = false; interact.up({ pointerId: h.tid }); } return; }
    const hit = interact.pick(e), lift = hit ? hit.distance - TOUCH : 1;          // how far the fingertip is above what it points at
    if (!h.touch) {
      if (h.down || !hit || lift > 0.01 || lift < -0.04) { if (lift > 0.02) h.armed = true; return; }
      if (!h.armed) return;                             // lift the finger before the next press
      h.touch = true; h.armed = false; h.miss = 0; h.ctl = hit.object.userData.ctl; interact.down(e);
      return;
    }
    const same = hit && hit.object.userData.ctl === h.ctl;
    if (same && lift < 0.025) { h.miss = 0; interact.move(e); return; }
    if (hit && !same && lift < 0.025 && ++h.miss < 4) { interact.move(e); return; }      // sliding briefly over a neighbour is not a release
    h.touch = false; interact.up(e);
  }
  function drawHand(h) {
    const J = h.hand.joints; let n = 0;
    if (h.hand.visible && J) for (const k in J) { const j = J[k]; if (j.visible === false || n >= 25) continue; m4.makeScale(j.jointRadius || 0.008, j.jointRadius || 0.008, j.jointRadius || 0.008).setPosition(j.position); h.skin.setMatrixAt(n++, m4); }
    h.skin.count = n; if (n) h.skin.instanceMatrix.needsUpdate = true;
  }

  // ---- a small read-out in the scene: frame rate and draw calls (there is no other way to see them in a headset)
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96;
  const hudTex = new THREE.CanvasTexture(cv), hud = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.1575), new THREE.MeshBasicMaterial({ map: hudTex, transparent: true }));
  hud.position.set(-0.62, 1.5, -1.15); hud.rotation.set(-0.3, 0.5, 0, 'YXZ'); rig.add(hud);
  let frames = 0, acc = 0, tick = 0;
  const drawHud = () => {
    const c = cv.getContext('2d'); c.clearRect(0, 0, 256, 96); c.fillStyle = 'rgba(8,10,16,0.82)'; c.fillRect(0, 0, 256, 96);
    c.fillStyle = state.fps >= 68 ? '#35e06a' : state.fps >= 45 ? '#ffb23a' : '#ff4a4a'; c.font = '700 40px Arial'; c.textBaseline = 'middle'; c.fillText(state.fps.toFixed(0) + ' fps', 12, 32);
    c.fillStyle = '#c9cbd0'; c.font = '600 17px Arial'; c.fillText(renderer.info.render.calls + ' calls  ' + Math.round(renderer.info.render.triangles / 1000) + 'k tris', 12, 74);
    hudTex.needsUpdate = true;
  };

  if (navigator.xr && navigator.xr.isSessionSupported) navigator.xr.isSessionSupported('immersive-vr').then((ok) => { state.supported = ok; if (ok && state.onSupported) state.onSupported(); }).catch(() => {});

  async function enter() {
    if (state.active) return;
    const session = await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking'] });
    renderer.xr.enabled = true; renderer.xr.setReferenceSpaceType('local-floor'); renderer.xr.setFoveation(1);
    try { renderer.xr.setFramebufferScaleFactor(0.8); } catch {}
    try { await renderer.xr.setSession(session); } catch (err) { renderer.xr.enabled = false; throw err; }
    // remember the desktop camera; the headset drives it from here on
    Object.assign(saved, { pos: camera.position.clone(), quat: camera.quaternion.clone(), near: camera.near, far: camera.far, fov: camera.fov, aspect: camera.aspect });
    camera.clearViewOffset(); camera.near = 0.05; camera.far = 80;       // metres
    camera.position.set(0, 1.6, 0); camera.quaternion.identity();
    for (const o of scene.children.slice()) if (o !== rig && o !== camera) world.add(o);
    scene.add(world); rig.visible = true;
    state.active = true; frames = 0; acc = 0;
    session.addEventListener('end', exit);
    onEnter();
    state.batched = batch.bake(world);          // after the set-up is final: draw the small parts together
  }
  function exit() {
    if (!state.active) return;
    state.active = false; rig.visible = false; renderer.xr.enabled = false; batch.clear();
    for (const h of hands) { h.dot.visible = false; if (h.down) { h.down = false; interact.up({ pointerId: h.id }); } if (h.touch) { h.touch = false; interact.up({ pointerId: h.tid }); } }
    for (const o of world.children.slice()) scene.add(o);
    scene.remove(world);
    camera.position.copy(saved.pos); camera.quaternion.copy(saved.quat); camera.near = saved.near; camera.far = saved.far; camera.fov = saved.fov; camera.aspect = saved.aspect; camera.updateProjectionMatrix();
    onExit();
  }

  return Object.assign(state, {
    enter,
    // just before drawing: bring the batched copies of the small parts up to date
    sync() { world.updateMatrixWorld(); batch.sync(); },
    update(dt) {
      tick++;
      for (let i = 0; i < 2; i++) {
        const h = hands[i];
        drawHand(h); touch(h);
        if (!h.c.visible) { h.dot.visible = false; continue; }
        const e = evt(h);
        if (h.down) { interact.move(e); h.dot.visible = false; h.line.scale.z = 0.5; continue; }
        h.line.visible = !h.touch;
        if (h.touch) { h.dot.visible = false; continue; }
        if ((tick + i) & 1) continue;                     // the laser dot is refreshed every other frame
        const hit = interact.pick(e);                     // show where the laser lands
        if (hit) { h.dot.visible = true; h.dot.position.copy(hit.point); h.line.scale.z = hit.distance; } else { h.dot.visible = false; h.line.scale.z = 1.5; }
      }
      frames++; acc += dt;
      if (acc >= 0.5) { state.fps = frames / acc; frames = 0; acc = 0; drawHud(); }
    },
  });
}
