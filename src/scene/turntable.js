// Direct drive turntable in battle position (tone arm at the far side), after
// the SL-1200: start/stop with real motor start and brake, 33 / 45, +/-8 %
// pitch, a platter you can scratch and nudge, and a tone arm you can lift and
// drop anywhere on the record.
import * as THREE from 'three';
import { Device, fader, button, led, platter, hits, MAT, GEO, rbox } from './parts.js';

const C = { x: 0, z: 4.2 }, PIV = { x: -10.3, z: -15.2 }, ARM = 23, R_OUT = 14.6, R_IN = 6.2, R_REST = 18.4;
// where the stylus sits for a given groove radius: the arm swings about its pivot
function stylus(r) {
  const dx = C.x - PIV.x, dz = C.z - PIV.z, d = Math.hypot(dx, dz), a = (ARM * ARM - r * r + d * d) / (2 * d), h = Math.sqrt(Math.max(0, ARM * ARM - a * a));
  const mx = PIV.x + dx * a / d, mz = PIV.z + dz * a / d;
  return { x: mx - dz * h / d, z: mz + dx * h / d };          // the solution on the right-hand side of the record
}

export function buildTT(n, booth = 0) {
  const dev = new Device('TT' + (n + 1), 35.3, 45.3, 11, '#b4b7bc'), id = (s) => `t${n}.${s}`, P = (booth ? 'BOOTH B · ' : '') + 'DRAAITAFEL ' + (n + 1) + ' · ';
  const T = (x, z, s, o) => dev.text(x, z, s, { size: 0.3, color: '#1c1d20', bold: true, ...o });
  dev.ring(C.x, C.z, 17.05, { fill: '#2b2c30' });
  const pl = platter(dev, id('jog'), n + booth * 4, C.x, C.z);

  // start/stop, speed
  const bStart = button(dev, id('play'), 13.7, 19.6, { w: 3.9, d: 3.2, h: 0.5, base: 0xc9ccd1, cap: 'START\nSTOP', capColor: '#111', capSize: 0.3, label: P + 'START / STOP' });
  const b33 = button(dev, id('s33'), 15.5, 14.5, { w: 2.2, d: 1.5, h: 0.35, color: 0xff2a2a, base: 0x2a2b2e, cap: '33', capSize: 0.6, label: P + '33 toeren' });
  const b45 = button(dev, id('s45'), 15.5, 12.4, { w: 2.2, d: 1.5, h: 0.35, color: 0xff2a2a, base: 0x2a2b2e, cap: '45', capSize: 0.6, label: P + '45 toeren (plaat draait 35 % sneller)' });
  // strobe pod
  const pod = new THREE.Mesh(GEO.cyl, MAT.dark); pod.scale.set(1.5, 1.6, 1.5); pod.position.set(-14.6, 0.8, 19.3); dev.add(pod);
  const strobe = led(dev, -13.4, 18.1, 0xff2a2a, 0.5);
  // pitch
  dev.rect(6.3, -19.4, 13.0, 4.4, { fill: '#9a9da3', stroke: '#6d7077', rad: 0.25 });
  for (let i = 0; i <= 16; i++) dev.rect(6.3 + (i - 8) * 0.625, -17.75, 0.04, i % 4 === 0 ? 0.7 : 0.4, { fill: '#1c1d20', rad: 0 });
  T(0.5, -17.0, '–8', { size: 0.26 }); T(6.3, -17.0, '0', { size: 0.26 }); T(12.1, -17.0, '+8', { size: 0.26 }); T(6.3, -21.7, 'PITCH ADJ.', { size: 0.26 });
  const pitch = fader(dev, id('tempo'), 6.3, -19.7, { axis: 'x', len: 10, cw: 2.3, cd: 1.3, ch: 0.9, def: 0.5, mat: MAT.dark, label: P + 'PITCH (±8 %)', fmt: (v) => ((v - 0.5) * 16 >= 0 ? '+' : '') + ((v - 0.5) * 16).toFixed(1) + ' %' });
  const zero = led(dev, 6.3, -16.2, 0x35e06a, 0.3);

  // tone arm: base, counterweight, arm tube and headshell, all turning about the pivot
  const base = new THREE.Mesh(GEO.cyl, MAT.metal); base.scale.set(3.0, 1.2, 3.0); base.position.set(PIV.x, 0.6, PIV.z); dev.add(base);
  const post = new THREE.Mesh(GEO.cyl, MAT.dark); post.scale.set(1.2, 4.2, 1.2); post.position.set(PIV.x, 2.1, PIV.z); dev.add(post);
  const rest = new THREE.Mesh(rbox(1.2, 3.2, 1.2, 0.2), MAT.dark); { const p = stylus(R_REST), k = 0.62; rest.position.set(PIV.x + (p.x - PIV.x) * k, 1.6, PIV.z + (p.z - PIV.z) * k); } dev.add(rest);
  const arm = new THREE.Group(); arm.position.set(PIV.x, 3.9, PIV.z); dev.add(arm);
  const tube = new THREE.Mesh(GEO.cyl, MAT.metal); tube.scale.set(0.33, ARM + 2.5, 0.33); tube.rotation.z = Math.PI / 2; tube.position.set((ARM - 2.5) / 2, 0, 0); arm.add(tube);
  const weight = new THREE.Mesh(GEO.cyl, MAT.dark); weight.scale.set(1.5, 3.2, 1.5); weight.rotation.z = Math.PI / 2; weight.position.set(-5.2, 0, 0); arm.add(weight);
  const shell = new THREE.Mesh(rbox(3.4, 0.5, 1.7, 0.15), MAT.dark); shell.position.set(ARM - 0.6, -0.35, 0); arm.add(shell);
  const cart = new THREE.Mesh(rbox(1.7, 1.2, 1.3, 0.1), new THREE.MeshStandardMaterial({ color: 0xd8d8d8, roughness: 0.4, metalness: 0.6 })); cart.position.set(ARM - 0.2, -1.15, 0); arm.add(cart);
  const lift = new THREE.Mesh(rbox(0.5, 0.25, 2.2, 0.08), MAT.metal); lift.position.set(ARM + 0.9, -0.1, 1.2); arm.add(lift);
  // the needle is a fader whose travel is the record radius: drag the headshell to lift and drop the stylus
  const needle = fader(dev, id('needle'), C.x, C.z, { axis: 'x', len: 1, cw: 2.4, cd: 4.4, ch: 1.6, slot: 0.01, def: 0, mat: new THREE.MeshBasicMaterial({ visible: false }), markMat: new THREE.MeshBasicMaterial({ visible: false }), label: P + 'TOONARM (sleep de kop om de naald te verplaatsen)', fmt: (v) => Math.round(v * 100) + ' % van de plaat' });
  hits[hits.length - 1].scale.set(0.01, 1, 0.01);                     // only the headshell is a handle, not a strip across the record
  const cap = needle.obj, baseSet = needle.set;
  cap.children[0].visible = false;                                    // the fader's own stem
  const place = (r) => {
    const p = stylus(r), ang = Math.atan2(p.z - PIV.z, p.x - PIV.x);
    arm.rotation.y = -ang; arm.updateMatrix();
    cap.position.set(p.x, 2.2, p.z); cap.rotation.y = -ang; cap.updateMatrix();
  };
  needle.fromLocal = (lx, lz) => (R_OUT - Math.hypot(lx - C.x, lz - C.z)) / (R_OUT - R_IN);
  needle.set = function (v, silent) { baseSet.call(this, v, silent); place(this.parked ? R_REST : R_OUT - this.value * (R_OUT - R_IN)); };
  needle.parked = true; needle.set(0, true);
  T(-15.6, -21.6, 'DIRECT DRIVE', { size: 0.24, align: 'left' }); T(15.6, 21.9, 'QUARTZ', { size: 0.22, align: 'right' });
  dev.finish();
  place(R_REST);

  let drawn = '';
  return {
    dev, n, gi: n + booth * 4, booth, group: dev.group, jog: pl, needle, tt: true,
    // s: deck state, u: page state for this deck, grabbed: the user holds the tone arm
    update(s, u, pos, sr, grabbed) {
      const ld = !!(s && s.loaded);
      pl.wheel.rotation.y = -((pos / sr / 1.8) % 1) * Math.PI * 2; pl.wheel.updateMatrix();
      if (!grabbed) { needle.parked = !ld; needle.set(ld ? pos / s.len : 0, true); }
      b33.light(u.rpm === 45 ? 0.03 : 1); b45.light(u.rpm === 45 ? 1 : 0.03); bStart.light(0);
      strobe.set(ld && Math.abs(s.rate) > 0.02 ? 1 : 0.15); zero.set(Math.abs(pitch.value - 0.5) < 0.004 ? 1 : 0);
      // record label: cover art or the logo, with the title round the edge
      const key = ld && u.tr ? u.tr.li + '|' + (u.tr.art ? 1 : 0) : 'x';
      if (key !== drawn) {
        drawn = key; const c = pl.disp.ctx, S = pl.disp.w, r = S / 2;
        c.fillStyle = '#16171b'; c.fillRect(0, 0, S, S);
        if (ld && u.tr) {
          if (u.tr.art) { c.save(); c.beginPath(); c.arc(r, r, r, 0, 7); c.clip(); const k = Math.max(S / u.tr.art.width, S / u.tr.art.height); c.drawImage(u.tr.art, r - u.tr.art.width * k / 2, r - u.tr.art.height * k / 2, u.tr.art.width * k, u.tr.art.height * k); c.restore(); }
          c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(0, r + 30, S, 62);
          c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 20px "Helvetica Neue", Arial, sans-serif';
          let t = u.tr.title; while (t.length > 3 && c.measureText(t).width > S - 40) t = t.slice(0, -2); c.fillText(t === u.tr.title ? t : t + '…', r, r + 50);
          c.font = '600 14px "Helvetica Neue", Arial, sans-serif'; c.fillText(u.tr.bpm.toFixed(1) + ' BPM', r, r + 74);
        }
        c.fillStyle = '#c9ccd1'; c.beginPath(); c.arc(r, r, 9, 0, 7); c.fill();
        pl.disp.dirty();
      }
    },
  };
}
