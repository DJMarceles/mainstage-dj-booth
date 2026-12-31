// Remix station (RMX style): scene FX, isolate FX, X-PAD FX, release FX.
import { Device, knob, fader, button, strip, led, display, MAT } from './parts.js';
import { SCENE_NAMES, ISO_NAMES, PAD_DIV } from '../dsp/rmx.js';

const pct = (v) => Math.round(v * 100) + ' %';
const bi = (v) => (v === 0.5 ? 'OFF' : (v < 0.5 ? '– ' : '+ ') + Math.round(Math.abs(v - 0.5) * 200) + ' %');

export function buildRMX() {
  const dev = new Device('RMX', 33.4, 15.7, 5.2, '#101114');
  const T = (x, z, s, o) => dev.text(x, z, s, { size: 0.24, color: '#b4b7bf', ...o });

  // ---- SCENE FX
  dev.rect(-11.05, 0, 10.7, 14.9, { stroke: '#2a2c32', rad: 0.3 });
  T(-15.9, -6.95, 'SCENE FX', { size: 0.26, bold: true, color: '#e8e8e8', align: 'left' });
  T(-8.6, -6.95, 'BUILD UP', { size: 0.2, color: '#ff8a1e' }); T(-8.6, -3.35, 'BREAK DOWN', { size: 0.2, color: '#4da3ff' });
  const scBtns = SCENE_NAMES.map((nm, i) => button(dev, 'r.sc' + i, -15.15 + (i % 5) * 2.05, i < 5 ? -5.7 : -4.25, { w: 1.9, d: 1.1, color: i < 5 ? 0xff8a1e : 0x4da3ff, cap: nm.replace(' ', '\n'), capSize: 0.3, label: 'SCENE FX · ' + nm }));
  dev.ring(-11.05, 2.5, 3.0, { stroke: '#3a3c42' });
  T(-14.2, 5.6, 'MIN', { size: 0.2 }); T(-7.9, 5.6, 'MAX', { size: 0.2 });
  knob(dev, 'r.scene', -11.05, 2.5, { r: 2.1, h: 1.9, def: 0, mat: MAT.metal, lineMat: MAT.dark, label: 'SCENE FX (clockwise = more)', fmt: pct });
  const scLed = led(dev, -11.05, -2.6, 0xff8a1e, 0.35);
  knob(dev, 'r.s1', -15.2, 0.2, { r: 0.6, h: 1.1, def: 0.5, label: 'SCENE FX · SUB PARAMETER 1', fmt: pct }); T(-15.2, -0.9, 'SUB 1', { size: 0.2 });
  knob(dev, 'r.s2', -6.9, 0.2, { r: 0.6, h: 1.1, def: 0.5, label: 'SCENE FX · SUB PARAMETER 2', fmt: pct }); T(-6.9, -0.9, 'SUB 2', { size: 0.2 });

  // ---- ISOLATE FX
  dev.rect(-0.35, 0, 10.2, 14.9, { stroke: '#2a2c32', rad: 0.3 });
  T(-5.1, -6.95, 'ISOLATE FX', { size: 0.26, bold: true, color: '#e8e8e8', align: 'left' });
  const isoBtns = ISO_NAMES.map((nm, i) => button(dev, 'r.iso' + i, -3.95 + i * 2.4, -5.2, { w: 2.2, d: 1.3, color: 0x35e06a, cap: nm.replace('/', '\n'), capSize: 0.26, label: 'ISOLATE FX · ' + nm }));
  ['low', 'mid', 'hi'].forEach((b, i) => {
    const x = -3.65 + i * 3.3;
    dev.ring(x, 1.9, 2.0, { stroke: '#3a3c42' });
    knob(dev, 'r.' + b, x, 1.9, { r: 1.35, h: 1.7, center: true, label: 'ISOLATE FX · ' + b.toUpperCase(), fmt: bi }); T(x, 4.55, b.toUpperCase(), { size: 0.3, bold: true });
  });

  // ---- X-PAD FX
  dev.rect(8.2, 0, 6.6, 14.9, { stroke: '#2a2c32', rad: 0.3 });
  T(5.2, -6.95, 'X-PAD FX', { size: 0.26, bold: true, color: '#e8e8e8', align: 'left' });
  const instBtns = ['KICK', 'SNARE', 'CLAP', 'HI HAT'].map((nm, i) => button(dev, 'r.inst' + i, 5.85 + i * 1.57, -5.5, { w: 1.45, d: 1.3, color: 0xff3a6e, cap: nm.replace(' ', '\n'), capSize: 0.3, label: 'X-PAD FX · ' + nm + ' (Shift = mute)' }));
  const bRoll = button(dev, 'r.roll', 6.1, -3.5, { w: 1.9, d: 0.9, color: 0x4da3ff, cap: 'ROLL', capSize: 0.5, label: 'X-PAD FX · ROLL (sample the incoming sound)' });
  const bOver = button(dev, 'r.overdub', 8.2, -3.5, { w: 1.9, d: 0.9, color: 0xff3030, cap: 'OVERDUB', capSize: 0.34, label: 'X-PAD FX · OVERDUB (4 beat sequence, off = delete)' });
  const bHold = button(dev, 'r.hold', 10.3, -3.5, { w: 1.9, d: 0.9, color: 0xffe23a, cap: 'HOLD', capSize: 0.5, label: 'X-PAD FX · HOLD' });
  const pad = strip(dev, 'r.pad', 8.2, -0.6, 6.0, 2.6, PAD_DIV.length, { color: 0xff3a6e, label: 'X-PAD (1/1 · 3/4 · 1/2 · 1/4 · 1/8)' });
  ['1/1', '3/4', '1/2', '1/4', '1/8'].forEach((s, i) => T(5.8 + i * 1.2, 1.05, s, { size: 0.2 }));
  const stepLeds = []; for (let i = 0; i < 16; i++) stepLeds.push(led(dev, 5.5 + i * 0.36, 2.0, 0xff3a6e, 0.18));
  knob(dev, 'r.level', 6.6, 4.9, { r: 0.7, h: 1.2, def: 0.7, label: 'X-PAD FX · LEVEL', fmt: pct }); T(6.6, 3.65, 'LEVEL', { size: 0.2 });
  knob(dev, 'r.pitch', 9.8, 4.9, { r: 0.7, h: 1.2, center: true, label: 'X-PAD FX · PITCH', fmt: bi }); T(9.8, 3.65, 'PITCH', { size: 0.2 });

  // ---- BPM + RELEASE FX
  const bpm = display(dev, 14.1, -5.6, 4.2, 2.2, 240, 126);
  const bAuto = button(dev, 'r.auto', 13.1, -3.4, { w: 1.8, d: 0.9, color: 0xff3030, cap: 'AUTO', capSize: 0.45, label: 'BPM · AUTO / TAP mode' });
  const bTap = button(dev, 'r.tap', 15.1, -3.4, { w: 1.8, d: 0.9, color: 0xffffff, cap: 'TAP', capSize: 0.5, label: 'BPM · TAP' });
  button(dev, 'r.nudgeM', 13.1, -2.0, { w: 1.8, d: 0.9, cap: '–', capSize: 0.7, label: 'NUDGE –' }); button(dev, 'r.nudgeP', 15.1, -2.0, { w: 1.8, d: 0.9, cap: '+', capSize: 0.7, label: 'NUDGE +' });
  const bQ = button(dev, 'r.quant', 14.1, -0.55, { w: 2.6, d: 0.9, color: 0xff3030, cap: 'QUANTIZE', capSize: 0.36, label: 'QUANTIZE' });
  T(14.1, 0.75, 'RELEASE FX', { size: 0.22, bold: true, color: '#e8e8e8' });
  fader(dev, 'r.relType', 14.1, 1.8, { axis: 'x', len: 2.2, cw: 0.8, cd: 0.5, ch: 0.7, steps: 3, def: 0, mat: MAT.metal, label: 'RELEASE FX type', fmt: (v) => ['VINYL BRAKE', 'ECHO', 'BACK SPIN'][Math.round(v * 2)] });
  T(12.75, 2.75, 'BRAKE', { size: 0.17 }); T(14.1, 2.75, 'ECHO', { size: 0.17 }); T(15.5, 2.75, 'SPIN', { size: 0.17 });
  const lever = fader(dev, 'r.lever', 14.1, 5.2, { len: 2.6, cw: 2.6, cd: 0.8, ch: 1.4, def: 0, spring: 0, mat: MAT.metal, label: 'RELEASE FX lever (pull towards you, springs back)' });
  const relLed = led(dev, 16.1, 5.2, 0xff3030, 0.3);
  T(-15.9, 7.1, 'REMIX STATION', { size: 0.2, color: '#6c6f78', align: 'left' });
  dev.finish();

  let last = '';
  return {
    dev, group: dev.group, pad, lever,
    update(r, blink, fast, draw) {
      if (!r) return;
      scBtns.forEach((b, i) => b.light(r.scene === i ? (r.k > 0.02 ? (fast ? 1 : 0.35) : 1) : 0.05));
      scLed.set(r.scene >= 0 ? 1 : 0, r.scene >= 5 ? 0x4da3ff : 0xff8a1e);
      isoBtns.forEach((b, i) => b.light(r.iso === i ? (blink ? 1 : 0.4) : 0.05));
      instBtns.forEach((b, i) => b.light(r.mute[i] ? 0.02 : r.inst === i ? 1 : 0.25));
      bRoll.light(r.roll ? 1 : 0.05); bOver.light(r.overdub ? (blink ? 1 : 0.3) : 0.05); bHold.light(r.hold ? 1 : 0.05);
      bAuto.light(r.auto ? 1 : 0.08); bTap.light(Math.abs(r.beat % 1) < 0.25 ? 0.9 : 0.05); bQ.light(r.quant ? 1 : 0.05);
      relLed.set(r.relOn ? 1 : 0);
      const cur = Math.floor(r.beat * 4) & 15;
      for (let i = 0; i < 16; i++) { const on = r.steps[i] || r.steps[16 + i] || r.steps[32 + i] || r.steps[48 + i]; stepLeds[i].set(r.overdub ? (i === cur ? 1 : on ? 0.5 : 0.04) : 0); }
      const key = r.bpm.toFixed(1) + r.auto + (Math.floor(r.beat) & 3);
      if (key !== last) { last = key; draw(bpm.ctx, bpm.w, bpm.h, r); bpm.dirty(); }
    },
  };
}
