// Multi player laid out after the CDJ-3000X: big tilted 10.1" touch screen
// with the source/browse row on its bezel, hot cues under the screen, loop and
// transport on the left, jog mode / sync / tempo on the right.
import * as THREE from 'three';
import { Device, knob, encoder, fader, button, led, jog, display, screenHit, rbox, MAT, GEO } from './parts.js';
import { HOT_COLORS } from '../displays.js';

const GOLD = 0xffb23a, BLUE = 0x4d8dff;

export function buildCDJ(n, booth = 0) {
  const dev = new Device('CDJ' + (n + 1), 32.9, 45.3, 11, '#131416'), id = (s) => `d${n}.${s}`, P = (booth ? 'BOOTH B · ' : '') + 'PLAYER ' + (n + 1) + ' · ';
  const T = (x, z, s, o) => dev.text(x, z, s, { size: 0.24, color: '#c4c7cf', ...o });
  const NA = ' (niet gesimuleerd)';

  // ---- tilted touch screen, shifted a little to the right like the real unit
  const SX = 0.9, sg = new THREE.Group(); sg.position.set(SX, 4.5, -16.27); sg.rotation.x = 0.5; dev.add(sg);
  sg.add(new THREE.Mesh(rbox(23.8, 1.4, 15.2, 0.3), MAT.dark));
  const wedge = new THREE.Mesh(rbox(22.4, 3.2, 7.0, 0.3), MAT.body); wedge.position.set(SX, 1.6, -19.3); dev.add(wedge);
  const scr = display(dev, 0, 0.55, 22.0, 13.2, 800, 480, { parent: sg, y: 0.715 });
  const bezel = new THREE.Mesh(GEO.plane, MAT.glass); bezel.scale.set(23.4, 1, 14.8); bezel.position.y = 0.705; sg.add(bezel);
  screenHit(id('screen'), scr.mesh, P + 'TOUCH DISPLAY');
  const top = (name, i, cap, label, color = BLUE) => button(dev, id(name), -9.25 + i * 3.7, -6.85, { parent: sg, y: 0.7, w: 2.9, d: 0.75, h: 0.18, color, cap, capSize: 0.5, label: P + label });
  const bSource = top('source', 0, 'SOURCE', 'SOURCE (eigen muziek naar dit deck uploaden)');
  const bBrowse = top('browse', 1, 'BROWSE', 'BROWSE');
  top('taglist', 2, 'TAG LIST', 'TAG LIST' + NA);
  const bPlaylist = top('playlist', 3, 'PLAYLIST', 'PLAYLIST (tracklijst)');
  top('searchBtn', 4, 'SEARCH', 'SEARCH' + NA);
  top('menu', 5, 'MENU', 'MENU' + NA, 0xffffff);

  // ---- left of the screen: media slots, quantize, slip
  const LX = -14.4;
  for (const [z, s] of [[-20.0, 'USB 1'], [-15.6, 'USB 2']]) { dev.rect(LX, z, 2.6, 1.9, { fill: '#050506', stroke: '#3a3c42', rad: 0.2 }); dev.rect(LX, z + 0.1, 1.5, 0.55, { fill: '#000', stroke: '#55585f', rad: 0.08 }); T(LX, z - 1.25, s, { size: 0.2 }); }
  button(dev, id('usbStop'), LX, -13.3, { w: 1.5, d: 0.6, h: 0.2, label: P + 'USB STOP' + NA }); T(LX, -13.95, 'USB STOP', { size: 0.17 });
  const bQuant = button(dev, id('quant'), LX, -11.9, { w: 1.5, d: 0.6, h: 0.2, color: 0xff3030, label: P + 'QUANTIZE' }); T(LX - 1.6, -11.9, 'QUANTIZE', { size: 0.16, align: 'right' });
  const bSlip = button(dev, id('slip'), LX, -10.7, { w: 1.5, d: 0.6, h: 0.2, color: 0xff3030, label: P + 'SLIP' }); T(LX - 1.6, -10.7, 'SLIP', { size: 0.16, align: 'right' });

  // ---- right of the screen: back, rotary selector
  const RX = 15.35;
  button(dev, id('back'), RX - 0.62, -20.4, { w: 1.1, d: 0.8, h: 0.25, cap: 'BACK', capSize: 0.5, label: P + 'BACK' });
  button(dev, id('tag'), RX + 0.62, -20.4, { w: 1.1, d: 0.8, h: 0.25, cap: 'TAG', capSize: 0.5, label: P + 'TAG TRACK / REMOVE' + NA });
  dev.ring(RX, -17.2, 1.45, { stroke: '#3a3c42' });
  encoder(dev, id('rot'), RX, -17.2, { r: 1.08, h: 1.5, push: true, label: P + 'ROTARY SELECTOR (draaien = bladeren, klik = laden)' });
  button(dev, id('filter'), RX - 0.62, -14.1, { w: 1.1, d: 0.8, h: 0.25, cap: 'FILTER', capSize: 0.5, label: P + 'TRACK FILTER / EDIT' + NA });
  button(dev, id('shortcut'), RX + 0.62, -14.1, { w: 1.1, d: 0.8, h: 0.25, cap: 'SHORT\nCUT', capSize: 0.4, label: P + 'SHORTCUT' + NA });

  // ---- hot cue row under the screen
  const bDel = button(dev, id('del'), -14.5, -7.9, { w: 1.5, d: 0.8, h: 0.25, color: 0xff3030, label: P + 'CALL / DELETE (daarna een hot cue, of Shift+klik op een hot cue)' }); T(-14.5, -8.65, 'CALL/DELETE', { size: 0.17 });
  const hot = [];
  for (let i = 0; i < 8; i++) {
    const x = -9.6 + i * 2.93;
    hot.push(button(dev, id('hot' + i), x, -7.85, { w: 2.3, d: 0.95, h: 0.3, color: HOT_COLORS[i], base: 0x18191c, label: P + 'HOT CUE ' + 'ABCDEFGH'[i] }));
    T(x - 0.95, -8.62, 'ABCDEFGH'[i], { size: 0.24, bold: true });
  }
  T(0.7, -8.75, 'HOT CUE', { size: 0.2 });
  knob(dev, id('speedAdj'), RX, -7.7, { r: 0.6, h: 1.0, def: 0, label: P + 'VINYL SPEED ADJUST (touch/brake)', fmt: (v) => (v * v * 4).toFixed(2) + ' s' }); T(RX, -8.95, 'VINYL SPEED ADJUST', { size: 0.16 });

  // ---- loop row
  const ringBtn = (name, x, z, r, color, label, cap) => button(dev, id(name), x, z, { round: r, h: 0.4, ring: true, gain: 2.0, color, cap, capSize: 0.34, rimMat: MAT.dark, label: P + label });
  const bIn = ringBtn('loopIn', -14.6, -5.3, 0.85, GOLD, 'LOOP IN / CUE'); T(-14.6, -6.45, 'IN/CUE', { size: 0.19 });
  const bOut = ringBtn('loopOut', -12.2, -5.3, 0.85, GOLD, 'LOOP OUT'); T(-12.2, -6.45, 'OUT', { size: 0.19 });
  const bRe = button(dev, id('reloop'), -9.4, -5.3, { w: 1.5, d: 0.7, h: 0.25, color: GOLD, label: P + 'RELOOP / EXIT' }); T(-9.4, -6.2, 'RELOOP/EXIT', { size: 0.19 });
  T(-6.9, -5.3, '— LOOP', { size: 0.18 });
  const small = (name, x, z, label, color = 0xffffff, cap) => button(dev, id(name), x, z, { round: 0.42, h: 0.25, color, cap, capSize: 0.5, rimMat: MAT.dark, label: P + label });
  small('callB', 5.5, -5.3, 'CUE/LOOP CALL ◀ (vorige memory cue)', 0xffffff, '◀'); small('callF', 6.7, -5.3, 'CUE/LOOP CALL ▶ (volgende memory cue)', 0xffffff, '▶'); T(6.1, -6.15, 'CUE/LOOP CALL', { size: 0.16 });
  small('memDel', 9.4, -5.3, 'DELETE (memory cue wissen)'); T(9.4, -6.15, 'DELETE', { size: 0.16 });
  const bMem = small('mem', 11.3, -5.3, 'MEMORY (cue-punt opslaan)', 0xff3030); T(11.3, -6.15, 'MEMORY', { size: 0.16 });
  const bVinyl = button(dev, id('vinyl'), RX, -5.2, { w: 2.1, d: 1.0, h: 0.3, color: BLUE, cap: 'VINYL\nCDJ', capSize: 0.42, label: P + 'JOG MODE (VINYL / CDJ)' }); T(RX, -6.05, 'JOG MODE', { size: 0.16 });

  // ---- beat loop / jog feel / sync
  const b4 = ringBtn('loop4', -14.6, -2.4, 0.62, GOLD, '4 BEAT LOOP (1/2X tijdens loop)', '4'); T(-14.6, -1.45, '1/2X', { size: 0.16 });
  const b8 = ringBtn('loop8', -12.2, -2.4, 0.62, GOLD, '8 BEAT LOOP (2X tijdens loop)', '8'); T(-12.2, -1.45, '2X', { size: 0.16 });
  T(-10.2, -2.4, '— BEAT LOOP', { size: 0.16, align: 'left' });
  const jadj = knob(dev, id('jogAdj'), 10.9, -2.5, { r: 0.55, h: 1.0, def: 0.5, label: P + 'JOG FEEL (light / heavy)', fmt: (v) => Math.round(v * 100) + ' %' }); T(10.9, -3.6, 'JOG FEEL', { size: 0.16 });
  const bSync = button(dev, id('sync'), RX - 0.68, -2.4, { w: 1.25, d: 1.0, h: 0.3, color: BLUE, cap: 'BEAT\nSYNC', capSize: 0.4, label: P + 'BEAT SYNC' });
  const bMaster = button(dev, id('master'), RX + 0.68, -2.4, { w: 1.25, d: 1.0, h: 0.3, color: 0xff9a1f, cap: 'MASTER', capSize: 0.4, label: P + 'MASTER' });
  button(dev, id('keySync'), RX, -0.75, { w: 2.5, d: 0.75, h: 0.25, color: BLUE, cap: 'KEY SYNC', capSize: 0.42, label: P + 'KEY SYNC' + NA });

  // ---- beat jump, direction, search
  button(dev, id('jumpB'), -14.6, 0.3, { w: 1.9, d: 0.95, h: 0.3, cap: '◀', capSize: 0.5, label: P + 'BEAT JUMP ◀ (Shift = halveren)' });
  button(dev, id('jumpF'), -12.2, 0.3, { w: 1.9, d: 0.95, h: 0.3, cap: '▶', capSize: 0.5, label: P + 'BEAT JUMP ▶ (Shift = verdubbelen)' }); T(-13.4, 1.25, 'BEAT JUMP', { size: 0.16 });
  dev.rect(-14.3, 3.9, 1.7, 2.9, { fill: '#08080a', stroke: '#3a3c42', rad: 0.2 });
  fader(dev, id('dir'), -14.3, 3.9, { len: 1.7, cw: 1.3, cd: 0.55, ch: 0.8, steps: 3, def: 0.5, mat: MAT.metal, label: P + 'DIRECTION (SLIP REV / FWD / REV)', fmt: (v) => ['SLIP REV', 'FWD', 'REV'][Math.round(v * 2)], spring: (c) => { if (c.value === 0) c.set(0.5); } });
  T(-12.9, 3.05, 'SLIP REV', { size: 0.16, align: 'left' }); T(-12.9, 3.9, 'FWD', { size: 0.16, align: 'left' }); T(-12.9, 4.75, 'REV', { size: 0.16, align: 'left', color: '#ff5050' });
  const rnd = (name, x, z, cap, label) => button(dev, id(name), x, z, { round: 0.68, h: 0.3, cap, capSize: 0.36, rimMat: MAT.dark, label: P + label });
  rnd('trackB', -14.9, 7.9, '|◀', 'TRACK SEARCH |◀'); rnd('trackF', -12.9, 7.9, '▶|', 'TRACK SEARCH ▶|'); T(-13.9, 6.9, 'TRACK SEARCH', { size: 0.16 });
  rnd('searchB', -14.9, 10.6, '◀◀', 'SEARCH ◀◀ (vasthouden)'); rnd('searchF', -12.9, 10.6, '▶▶', 'SEARCH ▶▶ (vasthouden)'); T(-13.9, 9.6, 'SEARCH', { size: 0.16 });
  const bCue = button(dev, id('cue'), -13.6, 14.7, { round: 1.75, h: 0.55, ring: true, gain: 2.2, color: GOLD, cap: 'CUE', capSize: 0.34, label: P + 'CUE' });
  const bPlay = button(dev, id('play'), -13.6, 19.5, { round: 1.75, h: 0.55, ring: true, gain: 2.2, color: 0x35e06a, cap: '▶/❚❚', capSize: 0.3, label: P + 'PLAY / PAUSE' });

  // ---- jog (offset to the right, like the real unit)
  dev.ring(1.1, 6.5, 11.1, { fill: '#060607' });
  const jg = jog(dev, id('jog'), n + booth * 4, 1.1, 6.5, { R: 10.6, RT: 8.8 });

  // ---- tempo section
  button(dev, id('range'), RX, 2.9, { w: 2.5, d: 0.75, h: 0.25, label: P + 'TEMPO ±6 / ±10 / ±16 / WIDE' }); T(RX, 1.75, 'TEMPO', { size: 0.17 }); T(RX, 2.15, '±6/±10/±16/WIDE', { size: 0.14 });
  const rangeLed = [0, 1, 2, 3].map((i) => led(dev, RX - 0.9 + i * 0.6, 3.75, 0xff3030, 0.16));
  const bKeyl = button(dev, id('keylock'), RX, 5.7, { w: 2.5, d: 0.75, h: 0.25, color: 0xff3030, label: P + 'MASTER TEMPO (key lock)' }); T(RX, 4.75, 'MASTER TEMPO', { size: 0.16 });
  dev.rect(RX, 14.0, 2.4, 12.6, { fill: '#0a0a0c', stroke: '#3a3c42', rad: 0.25 });
  for (let i = 0; i <= 20; i++) dev.rect(RX - 0.95, 14.0 + (i - 10) * 0.5, i % 5 === 0 ? 0.42 : 0.22, 0.03, { fill: '#9aa0aa', rad: 0 });
  fader(dev, id('tempo'), RX, 14.0, { len: 10, cw: 1.6, cd: 0.95, ch: 0.75, def: 0.5, label: P + 'TEMPO', fmt: (v) => 'slider ' + ((v - 0.5) * 200).toFixed(1) + ' % van bereik' });
  const bReset = button(dev, id('tempoReset'), 12.6, 13.7, { w: 1.0, d: 0.6, h: 0.2, color: 0x35e06a, label: P + 'TEMPO RESET' }); T(12.6, 12.95, 'TEMPO', { size: 0.15 }); T(12.6, 14.45, 'RESET', { size: 0.15 });
  T(14.6, 21.7, 'MULTI PLAYER', { size: 0.26, bold: true, color: '#d8dae0' });
  dev.finish();
  jg.ledRing.material.emissive.set(BLUE);

  const lit = (b, v) => b.light(v);
  return {
    dev, n, gi: n + booth * 4, booth, scr, jog: jg, group: dev.group,
    update(s, ui, blink, fast, sr = 44100) {
      lit(bSource, 0.35); lit(bBrowse, ui.browse ? 1 : 0.35); lit(bPlaylist, ui.browse ? 1 : 0.35);
      if (!s) return;
      const ld = s.loaded;
      lit(bPlay, ld ? (s.playing ? 1 : blink ? 0.9 : 0.05) : 0);
      lit(bCue, ld ? (s.playing || s.atCue ? 1 : fast ? 1 : 0.05) : 0);
      hot.forEach((b, i) => lit(b, s.hot[i] >= 0 ? 0.9 : 0));
      const hasLoop = s.loopIn >= 0 && s.loopOut > s.loopIn;
      lit(bIn, s.loopOn ? (fast ? 1 : 0.1) : 0.75); lit(bOut, s.loopOn ? (fast ? 1 : 0.1) : 0.75);
      lit(bRe, s.loopOn ? 1 : hasLoop ? 0.3 : 0); lit(b4, s.loopOn ? 1 : 0.5); lit(b8, s.loopOn ? 1 : 0.5);
      lit(bSlip, s.slip ? (s.slipAct && !fast ? 0.2 : 1) : 0); lit(bQuant, s.quant ? 1 : 0); lit(bKeyl, s.keylock ? 1 : 0);
      lit(bSync, s.sync ? 1 : 0); lit(bMaster, s.master ? 1 : 0); lit(bVinyl, s.vinyl ? 1 : 0.15); lit(bReset, s.tempoReset ? 1 : 0);
      lit(bDel, ui.del ? (fast ? 1 : 0.2) : 0); lit(bMem, ui.mem && ui.mem.length ? 0.6 : 0);
      rangeLed.forEach((l, i) => l.set(i === s.range ? 1 : 0));
      const remain = ld ? (s.len - s.pos) / sr : 99, warn = ld && remain < 30 && s.playing;
      jg.ledRing.material.emissiveIntensity = ld ? (warn ? (blink ? 1.8 : 0.1) : s.playing ? 1.3 : 0.5) : 0.08;
      jg.ledRing.material.emissive.set(warn || s.slip ? 0xff3030 : BLUE);
      jg.inertia = jadj.value;
    },
  };
}
