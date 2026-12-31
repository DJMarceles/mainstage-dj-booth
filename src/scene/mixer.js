// Four channel club mixer laid out after the DJM-A9: mic strip on the left,
// sound colour FX and headphones next to it, four channels, master column and
// the beat FX section on the right.
import { Device, knob, encoder, fader, button, strip, led, meter, display, MAT } from './parts.js';
import { COLOR_NAMES, BFX, FX_SEL } from '../dsp/mixer.js';

const dbFmt = (lo, hi) => (v) => (v >= 0.5 ? '+' + (hi * (v * 2 - 1)).toFixed(1) : (lo * (1 - v * 2)).toFixed(1)) + ' dB';
const pct = (v) => Math.round(v * 100) + ' %';
const BLUE = 0x4d8dff, NA = ' (niet gesimuleerd)';

export function buildMixer() {
  const dev = new Device('MIXER', 40.7, 45.8, 10.8, '#121315');
  const T = (x, z, s, o) => dev.text(x, z, s, { size: 0.22, color: '#c4c7cf', ...o });
  const box = (x, z, w, d) => dev.rect(x, z, w, d, { stroke: '#34363c', rad: 0.25, lw: 0.03 });
  const deco = (id, x, z, r, label, o = {}) => knob(dev, 'm.x.' + id, x, z, { r, h: r * 1.7, def: 0.5, label: label + NA, ...o });
  const CH = [-8.14, -3.77, 0.6, 4.98], chMeters = [], cueBtns = [];

  // ---- channels
  box(-1.58, 1.3, 17.6, 42.2);
  for (let c = 0; c < 4; c++) {
    const x = CH[c], id = (s) => `m.ch${c}.${s}`, P = `CH ${c + 1} · `;
    dev.rect(x, -19.9, 3.7, 1.0, { fill: '#08080a', stroke: '#34363c', rad: 0.12 }); T(x, -19.9, 'DIGITAL  LINE  PHONO', { size: 0.14 });
    T(x - 1.35, -17.35, String(c + 1), { size: 0.85, bold: true, color: '#f2f2f2' });
    knob(dev, id('trim'), x + 0.35, -16.0, { r: 0.58, h: 1.1, center: true, def: 0.5, label: P + 'TRIM', fmt: (v) => (v >= 0.5 ? '+' + (9 * (v * 2 - 1)).toFixed(1) : v < 0.02 ? '-∞' : (40 * Math.log10(v * 2)).toFixed(1)) + ' dB' }); T(x + 0.35, -17.25, 'TRIM', { size: 0.17 });
    chMeters.push(meter(dev, x - 1.75, -8.3, -15.9, 15, 0.36));
    knob(dev, id('hi'), x + 0.35, -12.6, { r: 0.74, center: true, label: P + 'HI', fmt: dbFmt(-26, 6) }); T(x + 0.35, -13.95, 'HI', { size: 0.17 });
    knob(dev, id('mid'), x + 0.35, -9.0, { r: 0.74, center: true, label: P + 'MID', fmt: dbFmt(-26, 6) }); T(x + 0.35, -10.35, 'MID', { size: 0.17 });
    knob(dev, id('low'), x + 0.35, -5.2, { r: 0.74, center: true, label: P + 'LOW', fmt: dbFmt(-26, 6) }); T(x + 0.35, -6.55, 'LOW', { size: 0.17 });
    dev.ring(x, -0.5, 1.45, { stroke: '#e8e8e8', lw: 0.05, a0: Math.PI * 0.75, a1: Math.PI * 2.25 });
    knob(dev, id('color'), x, -0.5, { r: 1.0, h: 1.5, center: true, label: P + 'SOUND COLOR FX', fmt: (v) => (v === 0.5 ? 'OFF' : (v < 0.5 ? 'LOW ' : 'HI ') + Math.round(Math.abs(v - 0.5) * 200) + ' %') });
    T(x, -2.35, 'COLOR', { size: 0.17 }); T(x - 1.35, 0.9, 'LOW', { size: 0.14 }); T(x + 1.35, 0.9, 'HI', { size: 0.14 });
    cueBtns.push(button(dev, id('cue'), x - 0.95, 3.5, { w: 1.6, d: 0.85, h: 0.3, color: 0xff8a1e, cap: 'CUE', capSize: 0.5, label: P + 'CUE A (koptelefoon)' }));
    cueBtns.push(button(dev, id('cueB'), x + 0.95, 3.5, { w: 1.6, d: 0.85, h: 0.3, color: 0xff8a1e, cap: 'CUE', capSize: 0.5, label: P + 'CUE B (zelfde cue-bus)' }));
    T(x - 0.95, 2.75, 'A', { size: 0.15 }); T(x + 0.95, 2.75, 'B', { size: 0.15 });
    dev.rect(x, 11.8, 3.9, 9.6, { fill: '#0b0b0d', stroke: '#34363c', rad: 0.2 });
    for (let i = 0; i <= 10; i++) { dev.rect(x - 1.25, 8.1 + i * 0.74, i % 5 === 0 ? 0.55 : 0.3, 0.03, { fill: '#9aa0aa', rad: 0 }); dev.rect(x + 1.25, 8.1 + i * 0.74, i % 5 === 0 ? 0.55 : 0.3, 0.03, { fill: '#9aa0aa', rad: 0 }); }
    T(x - 1.7, 8.1, '10', { size: 0.15 }); T(x - 1.7, 15.5, '0', { size: 0.15 });
    fader(dev, id('fader'), x, 11.8, { len: 7.4, inv: true, def: 0, cw: 1.7, cd: 0.9, ch: 0.85, label: P + 'CHANNEL FADER', fmt: (v) => (v * 10).toFixed(1) });
    fader(dev, id('assign'), x, 17.6, { axis: 'x', len: 1.4, cw: 0.8, cd: 0.45, ch: 0.7, steps: 3, def: 0.5, mat: MAT.metal, label: P + 'CROSSFADER ASSIGN (A / THRU / B)', fmt: (v) => ['A', 'THRU', 'B'][Math.round(v * 2)] });
    T(x, 16.75, 'A  THRU  B', { size: 0.15 });
  }
  T(-1.58, 18.75, '— CROSSFADER ASSIGN —', { size: 0.15 });
  T(-5.2, 20.9, '‹ A', { size: 0.3, bold: true }); T(2.0, 20.9, 'B ›', { size: 0.3, bold: true });
  fader(dev, 'm.xf', -1.6, 20.9, { axis: 'x', len: 4.6, cw: 1.6, cd: 0.9, ch: 0.85, def: 0.5, label: 'CROSSFADER', fmt: (v) => (v < 0.02 ? 'A' : v > 0.98 ? 'B' : Math.round(v * 100) + ' %') });

  // ---- mic strip (visual only)
  const MX = -17.9;
  box(MX, 1.2, 4.3, 42.4);
  for (const [dx, s] of [[-1.0, 'A'], [1.0, 'B']]) { dev.rect(MX + dx, -19.6, 1.6, 1.3, { fill: '#000', stroke: '#55585f', rad: 0.1 }); T(MX + dx, -20.6, s, { size: 0.15 }); }
  T(MX, -21.2, 'USB', { size: 0.17 }); T(MX, -17.3, 'MIC', { size: 0.26, bold: true, color: '#f2f2f2' });
  deco('mic1', MX, -15.2, 0.55, 'MIC 1 LEVEL'); deco('mic2', MX, -12.7, 0.55, 'MIC 2 LEVEL'); T(MX + 1.35, -13.9, 'LEVEL', { size: 0.14 });
  deco('micHi', MX, -9.9, 0.55, 'MIC EQ HI'); deco('micLow', MX, -7.2, 0.55, 'MIC EQ LOW'); T(MX + 1.3, -8.55, 'EQ', { size: 0.14 });
  button(dev, 'm.x.talk', MX, -5.1, { w: 1.6, d: 0.7, h: 0.25, label: 'TALKOVER' + NA }); T(MX, -5.85, 'TALKOVER', { size: 0.14 });
  T(MX, -2.6, 'MIC FX', { size: 0.15 });
  ['ECHO', 'PITCH', 'MEGA\nPHONE'].forEach((s, i) => button(dev, 'm.x.micfx' + i, MX, -1.5 + i * 2.25, { w: 1.7, d: 1.3, h: 0.3, color: BLUE, cap: s, capSize: 0.36, label: 'MIC FX ' + s.replace('\n', '') + NA }));
  deco('micParam', MX, 5.9, 0.7, 'MIC FX PARAMETER'); T(MX, 4.55, 'PARAMETER', { size: 0.14 });
  T(MX, 8.7, 'MIC REVERB', { size: 0.14 }); button(dev, 'm.x.rev', MX, 9.7, { w: 1.5, d: 0.9, h: 0.3, color: BLUE, cap: 'ON', capSize: 0.5, label: 'MIC REVERB' + NA });
  deco('revParam', MX, 12.5, 0.7, 'MIC REVERB PARAMETER'); T(MX, 11.2, 'PARAMETER', { size: 0.14 });
  button(dev, 'm.x.micOn', MX, 18.7, { round: 0.65, h: 0.3, color: BLUE, cap: 'ON', capSize: 0.4, rimMat: MAT.dark, label: 'MIC ON' + NA }); T(MX, 17.6, 'MIC', { size: 0.14 });

  // ---- sound colour FX + headphones A
  const SX = -13.05;
  box(SX, -11.4, 4.6, 16.2); box(SX, 1.9, 4.6, 9.6); box(SX, 14.6, 4.6, 15.2);
  [['+48V', -15.5], ['PAIRING', -12.7], ['MIDI', -9.8], ['START/STOP', -7.4]].forEach(([s, z], i) => { button(dev, 'm.x.s' + i, SX, z, { w: 1.5, d: 0.7, h: 0.25, label: s + NA }); T(SX, z - 0.75, s, { size: 0.14 }); });
  T(SX, -2.35, 'SOUND COLOR FX', { size: 0.19, bold: true, color: '#f2f2f2' });
  const order = [0, 1, 4, 2, 3, 5];     // SPACE, DUB ECHO / CRUSH, SWEEP / NOISE, FILTER
  const colorBtns = [];
  order.forEach((ci, k) => { colorBtns[ci] = button(dev, 'm.color' + ci, SX - 1.05 + (k % 2) * 2.1, -1.1 + Math.floor(k / 2) * 1.75, { w: 1.9, d: 1.3, h: 0.3, color: 0xffffff, cap: COLOR_NAMES[ci].replace(' ', '\n'), capSize: 0.36, label: 'SOUND COLOR FX · ' + COLOR_NAMES[ci] }); });
  knob(dev, 'm.colorParam', SX, 5.1, { r: 0.7, def: 0.5, label: 'SOUND COLOR FX · PARAMETER', fmt: pct }); T(SX, 3.85, 'PARAMETER', { size: 0.14 });
  T(SX, 7.6, 'HEADPHONES A', { size: 0.19, bold: true, color: '#f2f2f2' });
  fader(dev, 'm.split', SX, 9.2, { axis: 'x', len: 1.4, cw: 0.8, cd: 0.45, ch: 0.7, steps: 2, def: 0, mat: MAT.metal, label: 'HEADPHONES · STEREO / MONO SPLIT', fmt: (v) => (v ? 'MONO SPLIT' : 'STEREO') }); T(SX, 8.4, 'STEREO  SPLIT', { size: 0.14 });
  knob(dev, 'm.hpMix', SX, 12.4, { r: 0.7, center: true, label: 'HEADPHONES · MIX (CUE / MASTER)', fmt: (v) => 'CUE ' + Math.round((1 - v) * 100) + ' / MASTER ' + Math.round(v * 100) }); T(SX, 11.1, 'MIX', { size: 0.15 }); T(SX - 1.35, 13.5, 'CUE', { size: 0.13 }); T(SX + 1.4, 13.5, 'MASTER', { size: 0.13 });
  knob(dev, 'm.hpLevel', SX, 16.4, { r: 0.7, def: 0.6, label: 'HEADPHONES · LEVEL', fmt: pct }); T(SX, 15.1, 'LEVEL', { size: 0.15 });
  dev.ring(SX, 20.4, 0.55, { fill: '#000', stroke: '#8a8d94' }); T(SX, 19.4, 'PHONES A', { size: 0.14 });

  // ---- master column
  const AX = 9.65;
  box(AX, 1.3, 4.4, 42.2);
  T(AX, -21.2, 'MASTER', { size: 0.22, bold: true, color: '#f2f2f2' });
  knob(dev, 'm.master', AX, -19.5, { r: 0.7, def: 0.7, label: 'MASTER LEVEL', fmt: (v) => (v < 0.01 ? '-∞' : (20 * Math.log10(v * v * 2)).toFixed(1)) + ' dB' });
  const mL = meter(dev, AX - 0.75, -8.3, -16.6, 15, 0.36), mR = meter(dev, AX + 0.75, -8.3, -16.6, 15, 0.36); T(AX - 0.75, -7.85, 'L', { size: 0.15 }); T(AX + 0.75, -7.85, 'R', { size: 0.15 });
  const clip = led(dev, AX, -17.4, 0xff2020, 0.26); T(AX + 0.9, -17.4, 'CLIP', { size: 0.14 });
  deco('bHi', AX, -4.4, 0.5, 'BOOTH EQ HI'); deco('bLow', AX, -1.9, 0.5, 'BOOTH EQ LOW'); T(AX, -5.55, 'BOOTH EQ', { size: 0.14 });
  knob(dev, 'm.booth', AX, 0.9, { r: 0.6, h: 1.1, def: 0.5, label: 'BOOTH LEVEL (geen eigen uitgang)', fmt: pct }); T(AX, -0.3, 'BOOTH LEVEL', { size: 0.14 });
  const masterCue = [button(dev, 'm.masterCue', AX - 0.95, 3.5, { w: 1.6, d: 0.85, h: 0.3, color: 0xff8a1e, cap: 'CUE', capSize: 0.5, label: 'MASTER CUE A' }), button(dev, 'm.masterCueB', AX + 0.95, 3.5, { w: 1.6, d: 0.85, h: 0.3, color: 0xff8a1e, cap: 'CUE', capSize: 0.5, label: 'MASTER CUE B (zelfde cue-bus)' })];
  T(AX, 7.2, 'HEADPHONES B', { size: 0.17, bold: true, color: '#f2f2f2' });
  deco('hpbMix', AX, 9.6, 0.55, 'HEADPHONES B MIX'); deco('hpbLvl', AX, 12.4, 0.55, 'HEADPHONES B LEVEL'); T(AX, 8.5, 'MIX', { size: 0.14 }); T(AX, 11.35, 'LEVEL', { size: 0.14 });
  const sw = (id, z, label, names, def, n) => fader(dev, id, AX, z, { axis: 'x', len: 1.4, cw: 0.8, cd: 0.45, ch: 0.7, steps: n, def, mat: MAT.metal, label, fmt: (v) => names[Math.round(v * (n - 1))] });
  T(AX, 14.3, 'EQ CURVE', { size: 0.14 }); sw('m.iso', 15.1, 'EQ CURVE (ISOLATOR / EQ)', ['ISOLATOR', 'EQ'], 1, 2); T(AX - 1.5, 15.1, 'ISO', { size: 0.13 }); T(AX + 1.5, 15.1, 'EQ', { size: 0.13 });
  T(AX, 16.8, 'CH FADER', { size: 0.14 }); sw('m.chCurve', 17.6, 'CH FADER CURVE', ['steil', 'midden', 'geleidelijk'], 0.5, 3);
  T(AX, 19.05, 'CROSSFADER', { size: 0.14 }); sw('m.xfCurve', 19.85, 'CROSSFADER CURVE', ['snel', 'midden', 'traag'], 0.5, 3);

  // ---- right column: send (visual) and beat FX
  const RX = 16.0;
  box(RX, -17.9, 7.6, 7.0); box(RX, 5.1, 7.6, 37.6);
  T(RX + 1.2, -20.9, 'MULTI I/O', { size: 0.17, bold: true, color: '#f2f2f2' });
  deco('sendCh', 13.4, -19.4, 0.5, 'SEND CH'); deco('sendLvl', 13.4, -16.2, 0.55, 'SEND LEVEL'); T(13.4, -20.5, 'SEND CH', { size: 0.13 }); T(13.4, -17.4, 'SEND LEVEL', { size: 0.13 });
  dev.rect(17.8, -18.9, 1.5, 2.3, { fill: '#000', stroke: '#55585f', rad: 0.1 }); T(17.8, -20.35, 'USB', { size: 0.13 });
  T(RX, -13.9, 'BEAT FX', { size: 0.2, bold: true, color: '#f2f2f2' });
  dev.rect(RX, -10.85, 5.9, 4.6, { fill: '#000', stroke: '#55585f', rad: 0.15 });
  const fxDisp = display(dev, RX, -10.85, 5.3, 4.0, 288, 218);
  T(RX, -7.35, 'X-PAD', { size: 0.15 });
  const xpad = strip(dev, 'm.xpadStrip', RX, -6.2, 5.4, 1.0, 8, { color: BLUE, label: 'X-PAD (aanraken = beat kiezen + FX aan zolang je vasthoudt)' });
  button(dev, 'm.fxBeatL', RX - 1.3, -3.6, { w: 2.2, d: 0.9, h: 0.3, cap: '◀', capSize: 0.5, label: 'BEAT ◀' }); button(dev, 'm.fxBeatR', RX + 1.3, -3.6, { w: 2.2, d: 0.9, h: 0.3, cap: '▶', capSize: 0.5, label: 'BEAT ▶' }); T(RX, -4.5, 'BEAT', { size: 0.14 });
  const bAuto = button(dev, 'm.fxAuto', RX - 1.9, -1.7, { w: 1.3, d: 0.8, h: 0.25, color: BLUE, cap: 'AUTO', capSize: 0.42, label: 'BEAT FX · AUTO / TAP' });
  const bTap = button(dev, 'm.fxTap', RX, -1.7, { round: 0.75, h: 0.35, color: 0x35e06a, cap: 'TAP', capSize: 0.36, rimMat: MAT.dark, label: 'BEAT FX · TAP' });
  const bQ = button(dev, 'm.fxQuant', RX + 1.9, -1.7, { w: 1.3, d: 0.8, h: 0.25, color: 0xff3030, cap: 'QUANT', capSize: 0.36, label: 'BEAT FX · QUANTIZE' });
  T(RX, 0.25, 'FX FREQUENCY', { size: 0.14 });
  const fBtns = ['Low', 'Mid', 'Hi'].map((s, i) => button(dev, 'm.fx' + s, RX - 1.9 + i * 1.9, 1.1, { w: 1.65, d: 0.85, h: 0.3, color: BLUE, cap: s.toUpperCase(), capSize: 0.42, label: 'FX FREQUENCY · ' + s.toUpperCase() }));
  // effect selector with the names printed around it
  const sweep = 4.6, n = BFX.length;
  BFX.forEach((f, i) => { const a = -Math.PI / 2 + (i / (n - 1) - 0.5) * sweep, left = Math.cos(a) < -0.15, right = Math.cos(a) > 0.15; T(RX + Math.cos(a) * 1.45, 4.3 + Math.sin(a) * 1.35, f.name, { size: 0.125, align: left ? 'right' : right ? 'left' : 'center' }); });
  knob(dev, 'm.fxType', RX, 4.3, { r: 0.7, h: 1.2, steps: n, def: 1 / (n - 1), sweep, label: 'BEAT FX SELECT', fmt: (v) => BFX[Math.round(v * (n - 1))].name });
  T(RX, 6.75, 'CH SELECT', { size: 0.14 });
  const SEL = [['1', 0], ['2', 1], ['3', 2], ['4', 3], ['MIC', -1], ['CF A', 4], ['CF B', 5], ['MST', 6]];
  const selBtns = SEL.map(([s, v], i) => ({ v, b: button(dev, 'm.sel' + i, RX - 2.4 + (i % 4) * 1.6, 7.6 + Math.floor(i / 4) * 1.35, { w: 1.35, d: 0.85, h: 0.28, color: BLUE, cap: s, capSize: 0.46, label: 'BEAT FX kanaal · ' + (v < 0 ? 'MIC' + NA : FX_SEL[v]) }) }));
  encoder(dev, 'm.fxTime', RX, 12.3, { r: 0.72, h: 1.2, mat: MAT.knob, label: 'BEAT FX · TIME (fijn)' }); T(RX, 11.0, 'TIME', { size: 0.15 });
  knob(dev, 'm.fxDepth', RX, 15.9, { r: 0.75, def: 0.5, label: 'BEAT FX · LEVEL / DEPTH', fmt: pct }); T(RX, 14.6, 'LEVEL/DEPTH', { size: 0.15 }); T(RX - 1.4, 17.0, 'MIN', { size: 0.13 }); T(RX + 1.4, 17.0, 'MAX', { size: 0.13 });
  const fxOn = button(dev, 'm.fxOn', RX, 19.9, { round: 1.2, h: 0.5, ring: true, gain: 2.4, color: BLUE, label: 'BEAT FX · ON / OFF' }); T(RX, 18.25, 'ON/OFF', { size: 0.15 });
  T(17.3, 22.1, 'PROFESSIONAL MIXER', { size: 0.17, bold: true, color: '#d8dae0' });
  dev.finish();

  let fxDraw = '';
  return {
    dev, group: dev.group, fxDisp, xpad,
    update(m, blink, draw) {
      if (!m) return;
      m.peaks.forEach((p, i) => chMeters[i].set(p)); mL.set(m.peakL); mR.set(m.peakR); clip.set(m.clip ? 1 : 0);
      m.cues.forEach((c, i) => { cueBtns[i * 2].light(c ? 1 : 0.05); cueBtns[i * 2 + 1].light(c ? 1 : 0.05); });
      masterCue.forEach((b) => b.light(m.masterCue ? 1 : 0.05));
      colorBtns.forEach((b, i) => b.light(m.colorType === i ? (blink ? 1 : 0.4) : 0.06));
      const fx = m.fx;
      fxOn.light(fx.on ? (blink ? 1 : 0.35) : 0.25); bAuto.light(fx.auto ? 1 : 0.08); bQ.light(fx.quant ? 1 : 0.05); bTap.light(blink ? 0.9 : 0.2);
      fBtns.forEach((b, i) => b.light(fx.freq[i] ? 1 : 0.05));
      selBtns.forEach((s) => s.b.light(s.v === fx.sel ? 1 : 0.05));
      const key = [fx.type, fx.on, fx.sel, fx.bpm.toFixed(1), fx.auto, fx.label, Math.round(fx.value), fx.freq.join(), fx.quant, fx.manual].join('|');
      if (key !== fxDraw) { fxDraw = key; draw(fxDisp.ctx, fxDisp.w, fxDisp.h, m, BFX.map((f) => f.name), FX_SEL); fxDisp.dirty(); }
    },
  };
}
