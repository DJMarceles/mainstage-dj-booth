// Optional DJs behind the booth: one or two, male, female or mixed.
// They nod and bounce on the beat with one arm in the air. Hidden while the camera
// stands behind them so they never block the view of the equipment.
// The model itself (one skinned mesh per DJ) is built in dj-figure.js.
import * as THREE from 'three';
import { BONE, buildFigure } from './dj-figure.js';

// The two male looks follow a reference photo: (0) longer swept-back hair, light
// stubble, black tee with a white chest print, headphones round the neck, a
// necklace and a bracelet; (1) short dark hair with a quiff, a short greying
// beard, black tee with small white text, eyes on the decks. The photo is black
// and white, so hair and skin tones are a guess.
const LOOKS = {
  m: [
    { skin: 0xe9b993, hair: 0x6b4a2c, brow: 0x5b4028, eyes: 0x5d86a8, lips: 0xb5695a, shirt: 0x26262a, pants: 0x1c222e, style: 'swept', beard: 'stubble', beardCol: 0x6b5236, phones: 'neck', print: 'graphic', chain: true, bracelet: true, hand: 'horns', smile: true },
    { skin: 0xe2ad85, hair: 0x1c1512, eyes: 0x6b4526, lips: 0xa65f52, shirt: 0x26262a, pants: 0x15161b, style: 'quiff', beard: 'short', beardCol: 0x5d5650, phones: 'none', print: 'text', watch: true, hand: 'point', lookDown: 0.22 },
  ],
  f: [
    { skin: 0xf0c19c, hair: 0xc98d3e, brow: 0x8a5a28, eyes: 0x4f8f78, lips: 0xc23c50, shirt: 0xd83c7c, pants: 0x1c222e, style: 'long', phones: 'ears', accent: 0xffd9e8, print: 'small', hand: 'open', smile: true },
    { skin: 0xb0713f, hair: 0x2a1710, eyes: 0x5a3517, lips: 0xa33a3f, shirt: 0x1fa9bd, pants: 0x1c1c22, style: 'pony', phones: 'ears', accent: 0xbdf6ff, print: 'small', watch: true, hand: 'point', smile: true },
  ],
};

// frames: one Object3D per booth (its local space: gear at the origin, DJ side towards +z)
export function buildDJs(scene, frames) {
  const holders = frames.map((f) => { const h = new THREE.Group(); f.add(h); return h; }), fade = frames.map(() => 0), cam = new THREE.Vector3();
  const made = new Map();              // figures are kept: choosing a DJ again costs nothing
  let djs = [], mode = 'none', f2f = false;
  const FLOOR = -100, Z = 84;          // a step back from the table: they dance, they do not touch the gear
  function figure(sex, n, outer) {
    const id = sex + n + outer;
    if (!made.has(id)) {
      const g = new THREE.Group(), look = LOOKS[sex][n], fig = buildFigure(look, sex === 'f', -outer);      // the figure is modelled facing +z, so left and right swap
      fig.mesh.rotation.y = Math.PI; fig.mesh.scale.setScalar(sex === 'f' ? 0.96 : 1.02); g.add(fig.mesh);
      made.set(id, { g, ...fig, look, outer, ph: n * 2.1 + (sex === 'f' ? 1.3 : 0), blink: 2, tail: 0, tailV: 0 });
    }
    return made.get(id);
  }
  return {
    hidden: false,
    shown: fade, places: [], version: 0,      // for their shadows on the floor: how visible the DJs of each booth are, where they stand, and a number that changes with every new line-up
    get mode() { return mode; },
    // m: none / m1 / m2 / f1 / f2 / mf. Face to face: with two DJs each booth gets one.
    set(m, faceToFace = f2f) {
      mode = m; f2f = faceToFace; for (const d of djs) d.g.removeFromParent(); djs = [];
      const cast = { m1: ['m'], m2: ['m', 'm'], f1: ['f'], f2: ['f', 'f'], mf: ['m', 'f'] }[m] || [];
      // the first DJ stands on the left as seen from the crowd
      cast.forEach((sex, i) => {
        const split = f2f && cast.length === 2, x = split || cast.length === 1 ? 0 : (i ? -40 : 40);
        const d = figure(sex, cast.filter((s, k) => s === sex && k < i).length % 2, x < 0 ? -1 : 1);      // the arm away from the middle of the booth is in the air
        d.k = split ? i : 0; d.x = x; d.g.position.set(x, FLOOR, Z); holders[d.k].add(d.g); djs.push(d);
      });
      this.places = djs.map((d) => ({ booth: d.k, x: d.x, z: Z })); this.version++;
    },
    // hue and pulse: colour and beat of the LED wall behind the DJs
    update(t, dt, beat, env, camera, hue = 0, pulse = 0) {
      if (!djs.length) { this.hidden = false; return; }
      // a DJ whose booth you are standing behind steps aside, so the equipment stays visible
      let anyShown = false;
      frames.forEach((f, k) => {
        cam.copy(camera.position); f.worldToLocal(cam);
        const behind = cam.z > 40 && cam.y < 150 && Math.abs(cam.x) < 150;
        fade[k] += ((behind ? 0 : 1) - fade[k]) * Math.min(1, dt * 6); holders[k].visible = fade[k] > 0.02; holders[k].scale.setScalar(0.6 + 0.4 * fade[k]);
        if (!behind && djs.some((d) => d.k === k)) anyShown = true;
      });
      this.hidden = !anyShown;
      const bp = beat - Math.floor(beat), kick = Math.exp(-bp * 5), live = 0.25 + env;
      for (const d of djs) {
        if (!holders[d.k].visible) continue;
        const B = d.bones, R = d.rest, o = -d.outer;            // o: side of the raised arm in the figure's own space
        // dance: bounce on every beat, sway from side to side every two beats
        const sway = Math.sin(beat * Math.PI + d.ph * 0.15), hop = Math.abs(Math.sin(beat * Math.PI)) * 6 * live, slow = Math.sin(t * 0.5 + d.ph);
        d.g.position.x = d.x + sway * 4 * live; d.g.rotation.y = sway * 0.12 * live;
        B[BONE.hips].position.set(-sway * 1.8 * live, R[BONE.hips].y + hop - 3.5, 0); B[BONE.hips].rotation.z = -sway * 0.05 * live;
        B[BONE.chest].rotation.set(0.05 + kick * 0.07 * live, -sway * 0.08 * live, sway * 0.09 * live);
        B[BONE.head].rotation.set(0.02 + (d.look.lookDown || 0) + kick * 0.2 * live, slow * 0.28, -sway * 0.1 * live - 0.03 * slow);
        // the raised arm pumps on the beat, the hand waves along a little
        const pump = kick * live, wave = Math.sin(t * 1.7 + d.ph);
        B[BONE.upA].rotation.set(-0.1 * pump, 0, o * (-0.1 + 0.24 * pump)); B[BONE.foreA].rotation.set(0.34 - 0.5 * pump, 0, o * (0.05 - 0.12 * pump + 0.05 * wave)); B[BONE.handA].rotation.set(0.1 - 0.35 * pump, 0, -o * 0.1 * wave);
        // the other arm swings with the groove
        const sw = Math.sin(beat * Math.PI + 1) * live;
        B[BONE.upB].rotation.set(-0.1 * sw, 0, 0); B[BONE.foreB].rotation.set(-0.12 * sw - 0.1 * pump, -o * 0.08 * sw, 0); B[BONE.handB].rotation.x = 0.2 * kick * live;
        // blink every few seconds; long hair follows the bounce with a delay
        d.blink -= dt; if (d.blink < 0) d.blink = 2.2 + Math.random() * 3.5;
        const shut = d.blink < 0.16 ? Math.sin(d.blink / 0.16 * Math.PI) : 0; B[BONE.lids].scale.y = 0.06 + 0.94 * shut;
        const h = Math.min(dt, 0.04); d.tailV += ((sway * 0.16 * live - d.tail) * 60 - d.tailV * 7) * h; d.tail += d.tailV * h; B[BONE.tail].rotation.set(-kick * 0.1 * live, 0, d.tail);
        d.glow.value.setHSL(hue, 0.75, 0.42).multiplyScalar(1.1 + 1.6 * env + 2.2 * pulse);
      }
    },
  };
}
