// Four channel club mixer: trim, 3 band EQ / isolator, sound colour FX,
// channel faders with curves, crossfader assign + curves, beat FX unit with
// frequency select, cue bus and headphone mix, master section.
import { TAU, clamp, dB, SVF, Xover3, Delay, Reverb, PitchShift, Noise, blockPeak } from './util.js';

const BLK = 128;
const buf = () => new Float32Array(BLK);

export const COLOR_NAMES = ['SPACE', 'DUB ECHO', 'SWEEP', 'NOISE', 'CRUSH', 'FILTER'];

class ColorFX {
  constructor(sr) {
    this.sr = sr; this.svf = new SVF(); this.pre = new SVF(); this.dly = null; this.rev = null;
    this.nz = new Noise(9173); this.tL = buf(); this.tR = buf();
    this.env = 0; this.gate = 1; this.hL = 0; this.hR = 0; this.hc = 0; this.fL = 0; this.fR = 0;
    this.tail = 0; this.T = sr * 0.375; this.last = -1;
  }
  process(L, R, n, type, a, p, bpm) {
    const sr = this.sr, ab = Math.abs(a);
    if (type !== this.last) { this.last = type; this.tail = 0; this.svf.reset(); if (this.dly) this.dly.clear(); if (this.rev) this.rev.clear(); }
    if (type < 0) return;
    if (ab === 0 && this.tail <= 0) return;
    const { tL, tR } = this;
    switch (type) {
      case 5: { // FILTER: left = low pass, right = high pass, parameter = resonance
        if (ab === 0) return;
        if (a < 0) this.svf.set(20000 * Math.pow(0.004, ab), 0.7 + p * 7, sr);
        else this.svf.set(20 * Math.pow(600, ab), 0.7 + p * 7, sr);
        this.svf.process(L, R, n, a < 0 ? 0 : 1);
        break;
      }
      case 2: { // SWEEP: left = gate, right = band pass
        if (ab === 0) return;
        if (a > 0) {
          for (let i = 0; i < n; i++) { tL[i] = L[i]; tR[i] = R[i]; }
          this.svf.set(200 * Math.pow(40, p), 0.5 + a * 6, sr);
          this.svf.process(tL, tR, n, 2);
          const m = Math.min(1, a * 5);
          for (let i = 0; i < n; i++) { L[i] += (tL[i] - L[i]) * m; R[i] += (tR[i] - R[i]) * m; }
        } else {
          const thr = ab * ab * 0.6, rel = Math.exp(-1 / (sr * (0.02 + p * 0.3)));
          let env = this.env, g = this.gate;
          for (let i = 0; i < n; i++) {
            const x = Math.max(Math.abs(L[i]), Math.abs(R[i]));
            env = x > env ? x : env * rel;
            const t = env > thr ? 1 : 0;
            g += (t - g) * (t > g ? 0.05 : 0.004);
            L[i] *= g; R[i] *= g;
          }
          this.env = env; this.gate = g;
        }
        break;
      }
      case 3: { // NOISE: filtered white noise, parameter = level
        if (ab === 0) return;
        const lvl = p * 0.6 * Math.min(1, ab * 6);
        for (let i = 0; i < n; i++) { tL[i] = this.nz.next() * lvl; tR[i] = this.nz.next() * lvl; }
        if (a < 0) this.svf.set(12000 * Math.pow(0.02, ab), 2, sr); else this.svf.set(200 * Math.pow(60, ab), 2, sr);
        this.svf.process(tL, tR, n, a < 0 ? 0 : 1);
        for (let i = 0; i < n; i++) { L[i] += tL[i]; R[i] += tR[i]; }
        break;
      }
      case 4: { // CRUSH: sample rate + bit reduction, right adds a high pass
        if (ab === 0) return;
        const hold = 1 + Math.floor(ab * ab * 60 * (0.3 + p)), q = Math.pow(2, 15 - ab * 12);
        let { hL, hR, hc } = this;
        for (let i = 0; i < n; i++) {
          if (--hc <= 0) { hc = hold; hL = Math.round(L[i] * q) / q; hR = Math.round(R[i] * q) / q; }
          L[i] = hL; R[i] = hR;
        }
        this.hL = hL; this.hR = hR; this.hc = hc;
        if (a > 0) { this.svf.set(20 * Math.pow(300, a), 1, sr); this.svf.process(L, R, n, 1); }
        break;
      }
      case 1: { // DUB ECHO: left = mid range echo, right = high range echo
        if (!this.dly) this.dly = new Delay(sr * 2);
        if (ab > 0) this.tail = sr * 8;
        for (let i = 0; i < n; i++) { tL[i] = L[i] * ab; tR[i] = R[i] * ab; }
        if (a <= 0) { this.pre.set(900, 0.6, sr); this.pre.process(tL, tR, n, 2); }
        else { this.pre.set(2500, 0.7, sr); this.pre.process(tL, tR, n, 1); }
        const T = clamp(0.75 * 60 / (bpm || 120) * sr, 64, sr * 1.9), fb = 0.35 + p * 0.55, d = this.dly;
        let { fL, fR } = this;
        for (let i = 0; i < n; i++) {
          this.T += (T - this.T) * 0.0005;
          d.read(this.T);
          fL += (d.oL - fL) * 0.45; fR += (d.oR - fR) * 0.45;
          d.write(tL[i] + fL * fb, tR[i] + fR * fb);
          L[i] += d.oL; R[i] += d.oR;
        }
        this.fL = fL; this.fR = fR; this.tail -= n;
        break;
      }
      case 0: { // SPACE: left = reverb on mid/low, right = reverb on highs
        if (!this.rev) this.rev = new Reverb(sr, 4);
        if (ab > 0) this.tail = sr * 8;
        for (let i = 0; i < n; i++) { tL[i] = L[i] * ab; tR[i] = R[i] * ab; }
        this.pre.set(1500, 0.7, sr); this.pre.process(tL, tR, n, a <= 0 ? 0 : 1);
        const rv = this.rev; rv.set(0.4 + p * 0.6, 0.35);
        for (let i = 0; i < n; i++) { rv.tick(tL[i], tR[i]); L[i] += rv.oL * 1.4; R[i] += rv.oR * 1.4; }
        this.tail -= n;
        break;
      }
    }
  }
}

// The beat FX of the DJM-A9. `k` selects the algorithm, `beats` the choices of
// the BEAT buttons (in beats), `lab` optional labels, `pct` a percentage scale.
export const BFX = [
  { name: 'DELAY', k: 'delay', beats: [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4], def: 3 },
  { name: 'ECHO', k: 'echo', beats: [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4], def: 3 },
  { name: 'PING PONG', k: 'pingpong', beats: [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4], def: 3 },
  { name: 'SPIRAL', k: 'spiral', beats: [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4], def: 3 },
  { name: 'HELIX', k: 'helix', beats: [1 / 16, 1 / 8, 1 / 4, 1 / 2, 1], def: 3 },
  { name: 'REVERB', k: 'reverb', pct: [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100], def: 5 },
  { name: 'SHIMMER', k: 'shimmer', pct: [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100], def: 5 },
  { name: 'FLANGER', k: 'flanger', beats: [1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32, 64], def: 4 },
  { name: 'PHASER', k: 'phaser', beats: [1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32, 64], def: 4 },
  { name: 'FILTER', k: 'filter', beats: [1 / 4, 1 / 2, 1, 2, 4, 8, 16, 32, 64], def: 4 },
  { name: 'TRIPLET FILTER', k: 'filter', beats: [1 / 6, 1 / 3, 2 / 3, 4 / 3, 8 / 3, 16 / 3, 32 / 3], lab: ['1/4T', '1/2T', '1T', '2T', '4T', '8T', '16T'], def: 3 },
  { name: 'TRANS', k: 'trans', beats: [1 / 16, 1 / 8, 1 / 4, 1 / 2, 3 / 4, 1, 2, 4], def: 3 },
  { name: 'ROLL', k: 'roll', beats: [1 / 16, 1 / 8, 1 / 4, 1 / 2, 1, 2, 4], def: 2 },
  { name: 'TRIPLET ROLL', k: 'roll', beats: [1 / 24, 1 / 12, 1 / 6, 1 / 3, 2 / 3, 4 / 3], lab: ['1/16T', '1/8T', '1/4T', '1/2T', '1T', '2T'], def: 2 },
  { name: 'MOBIUS', k: 'mobius', beats: [-16, -8, -4, -2, -1, 1, 2, 4, 8, 16], lab: ['▼16', '▼8', '▼4', '▼2', '▼1', '▲1', '▲2', '▲4', '▲8', '▲16'], def: 7 },
];
export const FX_SEL = ['CH1', 'CH2', 'CH3', 'CH4', 'CF-A', 'CF-B', 'MASTER'];

class BeatFX {
  constructor(sr) {
    this.sr = sr; this.type = 1; this.idx = BFX.map((f) => f.def); this.ovr = BFX.map(() => null);
    this.on = false; this.depth = 0.5; this.sel = 6; this.freq = [true, true, true]; this.quant = true;
    this.auto = true; this.bpmTap = 120; this.bpm = 120; this.taps = [];
    this.w = 0; this.wasOn = false; this.padHeld = false;
    this.d = new Delay(sr * 8.2); this.rev = new Reverb(sr, 8); this.svf = new SVF(); this.ps = new PitchShift(sr);
    this.xo = new Xover3(sr); this.sL = buf(); this.sR = buf(); this.xL = buf(); this.xR = buf();
    this.cap = Math.round(sr * 8); this.rL = new Float32Array(this.cap); this.rR = new Float32Array(this.cap);
    this.recN = 0; this.playN = 0; this.lastT = 0; this.ph = 0; this.g = 1; this.Tc = sr * 0.25;
    this.ap = new Float64Array(16); this.fbL = 0; this.fbR = 0; this.spd = 1; this.dl = 0; this.T0 = 1; this.hp = 0; this.mob = 0; this.mph = new Float64Array(7); this.env = 0;
  }
  // effect time in ms (or the percent value for REVERB / PITCH)
  value() {
    const f = BFX[this.type], o = this.ovr[this.type];
    if (o !== null) return o;
    return f.pct ? f.pct[this.idx[this.type]] : Math.abs(f.beats[this.idx[this.type]]) * 60000 / this.bpm;
  }
  snapCount() { const f = BFX[this.type]; return (f.pct || f.beats).length; }
  label() { const f = BFX[this.type], i = this.idx[this.type]; return f.pct ? f.pct[i] + '%' : f.lab ? f.lab[i] : fracLabel(f.beats[i]); }
  step(d) {
    const f = BFX[this.type], t = f.pct || f.beats;
    this.idx[this.type] = clamp(this.idx[this.type] + d, 0, t.length - 1); this.ovr[this.type] = null;
  }
  nudge(d) {
    const f = BFX[this.type], v = this.value();
    this.ovr[this.type] = f.pct ? clamp(Math.round(v + d), f.pct[0], f.pct[f.pct.length - 1]) : clamp(Math.round(v + d * Math.max(1, v * 0.02)), 1, 8000);
  }
  tap(now) {
    const t = this.taps; if (t.length && now - t[t.length - 1] > 2) t.length = 0;
    t.push(now); if (t.length > 5) t.shift();
    if (t.length >= 2) { this.bpmTap = clamp(60 * (t.length - 1) / (t[t.length - 1] - t[0]), 40, 300); this.auto = false; }
  }

  process(L, R, n, autoBpm, beatPos) {
    this.bpm = this.auto ? (autoBpm || this.bpm) : this.bpmTap;
    if (!this.on && this.w < 1e-4) { this.wasOn = false; this.w = 0; return; }
    if (this.on && !this.wasOn) this.trigger();
    this.wasOn = this.on;
    const fr = this.freq, all = fr[0] && fr[1] && fr[2], { sL, sR, xL, xR } = this;
    if (all) { for (let i = 0; i < n; i++) { sL[i] = L[i]; sR[i] = R[i]; } }
    else {
      const b = this.xo.split(L, R, n);
      for (let i = 0; i < n; i++) {
        sL[i] = (fr[0] ? b[0][i] : 0) + (fr[1] ? b[2][i] : 0) + (fr[2] ? b[4][i] : 0);
        sR[i] = (fr[0] ? b[1][i] : 0) + (fr[1] ? b[3][i] : 0) + (fr[2] ? b[5][i] : 0);
      }
    }
    for (let i = 0; i < n; i++) { xL[i] = sL[i]; xR[i] = sR[i]; }
    this.run(sL, sR, n, beatPos);
    let w = this.w; const wt = this.on ? 1 : 0;
    for (let i = 0; i < n; i++) {
      w += (wt - w) * 0.003;
      L[i] += (sL[i] - xL[i]) * w; R[i] += (sR[i] - xR[i]) * w;
    }
    this.w = w;
  }
  trigger() {
    this.recN = 0; this.playN = 0; this.ph = 0; this.spd = 1; this.dl = 0; this.hp = 0;
    this.d.clear(); this.rev.clear(); this.fbL = this.fbR = 0;
    this.T0 = Math.max(64, this.value() * this.sr / 1000);
  }
  // LFO phase: locked to the beat grid when quantize is on
  phase(n, beats, beatPos) {
    const inc = this.bpm / 60 / this.sr / beats;
    if (this.quant && beatPos !== null && this.ovr[this.type] === null) { const p = beatPos / beats; this.ph = p - Math.floor(p); }
    const p0 = this.ph; this.ph = (p0 + inc * n) % 1;
    return inc;
  }
  run(L, R, n, beatPos) {
    const sr = this.sr, d = this.depth, dl = this.d, f = BFX[this.type], K = f.k, v = this.value();
    const T = clamp(v * sr / 1000, 32, sr * 8), beats = f.beats ? v * this.bpm / 60000 : 1;
    switch (K) {
      case 'delay': case 'echo': case 'pingpong': case 'spiral': {
        const fb = K === 'delay' ? 0 : K === 'spiral' ? 0.45 + 0.5 * d : 0.62, glide = K === 'spiral' ? 0.0002 : 0.002;
        for (let i = 0; i < n; i++) {
          this.Tc += (T - this.Tc) * glide;
          dl.read(this.Tc);
          const tl = dl.oL, tr = dl.oR, l = L[i], r = R[i];
          if (K === 'pingpong') dl.write((l + r) * 0.5 + tr * fb, tl * fb); else dl.write(l + tl * fb, r + tr * fb);
          L[i] = l + tl * d; R[i] = r + tr * d;
        }
        break;
      }
      case 'reverb': {
        const rv = this.rev; rv.set(v / 100, 0.25);
        for (let i = 0; i < n; i++) { rv.tick(L[i], R[i]); L[i] = L[i] * (1 - d * 0.4) + rv.oL * d * 1.6; R[i] = R[i] * (1 - d * 0.4) + rv.oR * d * 1.6; }
        break;
      }
      case 'shimmer': { // reverb whose tail is fed back an octave up
        const rv = this.rev, ps = this.ps; rv.set(0.4 + 0.5 * v / 100, 0.3);
        for (let i = 0; i < n; i++) {
          const l = L[i], r = R[i];
          ps.tick(rv.oL, rv.oR, 2);
          rv.tick(l + Math.tanh(ps.oL) * 0.12, r + Math.tanh(ps.oR) * 0.12);       // bounded feedback, can never run away
          L[i] = l * (1 - d * 0.4) + (rv.oL + ps.oL * 0.6) * d * 0.9; R[i] = r * (1 - d * 0.4) + (rv.oR + ps.oR * 0.6) * d * 0.9;
        }
        break;
      }
      case 'trans': { // rhythmic gate
        const inc = this.phase(n, beats, beatPos); let p = this.ph - inc * n, g = this.g;
        for (let i = 0; i < n; i++) {
          p += inc; const pp = p - Math.floor(p);
          g += ((pp < 0.5 ? 1 : 0) - g) * 0.03;
          const a = 1 - d + d * g; L[i] *= a; R[i] *= a;
        }
        this.g = g; break;
      }
      case 'filter': { // LFO filter (also the triplet variant)
        this.phase(n, beats, beatPos);
        const xL = this.xL, xR = this.xR, m = Math.min(1, d * 1.5);
        this.svf.set(80 * Math.pow(225, 0.5 - 0.5 * Math.cos(TAU * this.ph)), 1 + d * 5, sr);
        this.svf.process(L, R, n, 0);
        for (let i = 0; i < n; i++) { L[i] = xL[i] + (L[i] - xL[i]) * m; R[i] = xR[i] + (R[i] - xR[i]) * m; }
        break;
      }
      case 'flanger': {
        const inc = this.phase(n, beats, beatPos); let p = this.ph - inc * n;
        for (let i = 0; i < n; i++) {
          p += inc;
          dl.read(sr * (0.0006 + 0.005 * (0.5 - 0.5 * Math.cos(TAU * p))));
          const tl = dl.oL, tr = dl.oR, l = L[i], r = R[i];
          dl.write(l + tl * 0.7, r + tr * 0.7);
          L[i] = l + tl * d; R[i] = r + tr * d;
        }
        break;
      }
      case 'phaser': { // 6 all-pass stages per side
        this.phase(n, beats, beatPos);
        const fc = 300 * Math.pow(12, 0.5 - 0.5 * Math.cos(TAU * this.ph)), t = Math.tan(Math.PI * fc / sr), c = (t - 1) / (t + 1), ap = this.ap;
        for (let i = 0; i < n; i++) {
          for (let ch = 0; ch < 2; ch++) {
            const x = ch ? R[i] : L[i]; let y = x + (ch ? this.fbR : this.fbL) * 0.6;
            for (let s = 0; s < 6; s++) { const k = ch * 6 + s, o = c * y + ap[k]; ap[k] = y - c * o; y = o; }
            if (ch) { this.fbR = y; R[i] = x + y * d; } else { this.fbL = y; L[i] = x + y * d; }
          }
        }
        break;
      }
      case 'roll': { // captured slice repeated (also the triplet variant)
        const Ti = Math.max(64, Math.round(T)), rL = this.rL, rR = this.rR, cap = this.cap;
        for (let i = 0; i < n; i++) {
          const l = L[i], r = R[i];
          if (this.recN < cap) { rL[this.recN] = l; rR[this.recN] = r; this.recN++; }
          if (this.recN > Ti) {
            const k = this.playN % Ti, e = Math.min(1, k / 32, (Ti - k) / 32);
            L[i] = l + (rL[k] * e - l) * d; R[i] = r + (rR[k] * e - r) * d;
          }
          this.playN++;
        }
        break;
      }
      case 'helix': { // captured loop, re-pitched when the time changes
        const T0 = Math.min(this.cap - 2, Math.round(this.T0)), rL = this.rL, rR = this.rR;
        for (let i = 0; i < n; i++) {
          const l = L[i], r = R[i];
          this.Tc += (T - this.Tc) * 0.0005;
          if (this.recN < T0) { rL[this.recN] = l; rR[this.recN] = r; this.recN++; continue; }
          this.hp += T0 / Math.max(32, this.Tc); if (this.hp >= T0) this.hp -= T0;
          const k = Math.floor(this.hp), fr = this.hp - k, k2 = (k + 1) % T0, e = Math.min(1, k / 32, (T0 - k) / 32);
          const hl = (rL[k] + (rL[k2] - rL[k]) * fr) * e, hr = (rR[k] + (rR[k2] - rR[k]) * fr) * e;
          L[i] = l * (1 - d) + hl * (0.4 + d * 0.6); R[i] = r * (1 - d) + hr * (0.4 + d * 0.6);
        }
        break;
      }
      case 'mobius': { // endlessly rising or falling tone (Shepard glide) that follows the music's level
        const dir = Math.sign(f.beats[this.idx[this.type]] || 1), inc = dir * this.bpm / 60 / sr / Math.max(0.25, beats) / 7, mph = this.mph;
        let env = this.env;
        for (let i = 0; i < n; i++) {
          this.mob += inc; this.mob -= Math.floor(this.mob);
          const a = Math.max(Math.abs(L[i]), Math.abs(R[i])); env = a > env ? env + (a - env) * 0.01 : env * 0.9998;
          let o = 0;
          for (let k = 0; k < 7; k++) {
            const pos = (k + this.mob * 7) % 7 / 7, w = 0.5 - 0.5 * Math.cos(TAU * pos);     // octave position 0..1, faded at both ends
            mph[k] += 55 * Math.pow(2, pos * 7) / sr; if (mph[k] >= 1) mph[k] -= 1;
            const ph = mph[k]; o += ((2 * ph - 1) * 0.5 + Math.sin(TAU * ph) * 0.5) * w;
          }
          const s = o * d * 0.22 * Math.min(1, env * 3);
          L[i] += s; R[i] += s;
        }
        this.env = env; break;
      }
    }
  }
}

export function fracLabel(b) {
  if (b >= 1) return String(b);
  if (Math.abs(b - 0.75) < 1e-6) return '3/4';
  return '1/' + Math.round(1 / b);
}

const FADER_EXP = [4, 2.5, 1.4];

export class Mixer {
  constructor(sr) {
    this.sr = sr;
    this.ch = [];
    for (let i = 0; i < 4; i++) this.ch.push({
      trim: 0.5, eq: [0.5, 0.5, 0.5], g: [1, 1, 1], tg: 1, color: 0.5, fader: 0, fg: 0, assign: 1, cue: false,
      xo: new Xover3(sr), fx: new ColorFX(sr), peak: 0, L: buf(), R: buf(),
    });
    this.iso = false; this.chCurve = 1; this.xfCurve = 1; this.xf = 0.5; this.gA = 1; this.gB = 1;
    this.master = 0.7; this.mg = 0; this.balance = 0.5; this.booth = 0.5;
    this.hpMix = 0.5; this.hpLevel = 0.6; this.masterCue = false; this.split = false;
    this.colorType = -1; this.colorParam = 0.5;
    this.fx = new BeatFX(sr);
    this.AL = buf(); this.AR = buf(); this.BL = buf(); this.BR = buf(); this.CL = buf(); this.CR = buf();
    this.peakL = 0; this.peakR = 0; this.clip = 0;
  }

  // decks: array of {L,R} blocks. Leaves the pre-RMX master in mL/mR.
  process(decks, mL, mR, n, bpms, beats, masterBpm, masterBeat) {
    const { AL, AR, BL, BR, CL, CR, fx } = this;
    for (let i = 0; i < n; i++) { mL[i] = mR[i] = AL[i] = AR[i] = BL[i] = BR[i] = CL[i] = CR[i] = 0; }
    const fe = FADER_EXP[this.chCurve];
    for (let c = 0; c < 4; c++) {
      const ch = this.ch[c], L = ch.L, R = ch.R, dL = decks[c].L, dR = decks[c].R;
      const tt = ch.trim < 0.5 ? Math.pow(ch.trim * 2, 2) : dB(9 * (ch.trim * 2 - 1));
      let tg = ch.tg;
      for (let i = 0; i < n; i++) { tg += (tt - tg) * 0.004; L[i] = dL[i] * tg; R[i] = dR[i] * tg; }
      ch.tg = tg;
      // EQ / isolator
      const e = ch.eq;
      if (e[0] !== 0.5 || e[1] !== 0.5 || e[2] !== 0.5 || Math.abs(ch.g[0] - 1) + Math.abs(ch.g[1] - 1) + Math.abs(ch.g[2] - 1) > 1e-4) {
        const b = ch.xo.split(L, R, n), t = [0, 0, 0];
        for (let k = 0; k < 3; k++) {
          const v = e[k];
          t[k] = v >= 0.5 ? dB(6 * (v * 2 - 1)) : this.iso ? Math.pow(v * 2, 2.5) : dB(-26 * (1 - v * 2));
        }
        let g0 = ch.g[0], g1 = ch.g[1], g2 = ch.g[2];
        for (let i = 0; i < n; i++) {
          g0 += (t[0] - g0) * 0.004; g1 += (t[1] - g1) * 0.004; g2 += (t[2] - g2) * 0.004;
          L[i] = b[0][i] * g0 + b[2][i] * g1 + b[4][i] * g2; R[i] = b[1][i] * g0 + b[3][i] * g1 + b[5][i] * g2;
        }
        ch.g[0] = g0; ch.g[1] = g1; ch.g[2] = g2;
      }
      // sound colour FX
      let a = (ch.color - 0.5) * 2;
      a = Math.abs(a) < 0.04 ? 0 : (a - Math.sign(a) * 0.04) / 0.96;
      ch.fx.process(L, R, n, this.colorType, a, this.colorParam, bpms[c] || masterBpm);
      const pk = blockPeak(L, R, n);
      ch.peak = pk > ch.peak ? pk : ch.peak * 0.93;
      if (ch.cue) for (let i = 0; i < n; i++) { CL[i] += L[i]; CR[i] += R[i]; }
      const ft = Math.pow(ch.fader, fe); let fg = ch.fg;
      for (let i = 0; i < n; i++) { fg += (ft - fg) * 0.006; L[i] *= fg; R[i] *= fg; }
      ch.fg = fg;
      if (fx.sel === c) fx.process(L, R, n, bpms[c] || masterBpm, bpms[c] ? beats[c] : masterBeat);
      const oL = ch.assign === 0 ? AL : ch.assign === 2 ? BL : mL, oR = ch.assign === 0 ? AR : ch.assign === 2 ? BR : mR;
      for (let i = 0; i < n; i++) { oL[i] += L[i]; oR[i] += R[i]; }
    }
    if (fx.sel === 4) fx.process(AL, AR, n, masterBpm, masterBeat);
    if (fx.sel === 5) fx.process(BL, BR, n, masterBpm, masterBeat);
    const x = this.xf; let tA, tB;
    if (this.xfCurve === 0) { tA = clamp((1 - x) / 0.06, 0, 1); tB = clamp(x / 0.06, 0, 1); }
    else if (this.xfCurve === 1) { tA = clamp(2 * (1 - x), 0, 1); tB = clamp(2 * x, 0, 1); }
    else { tA = Math.cos(x * Math.PI / 2); tB = Math.sin(x * Math.PI / 2); }
    let gA = this.gA, gB = this.gB;
    for (let i = 0; i < n; i++) {
      gA += (tA - gA) * 0.01; gB += (tB - gB) * 0.01;
      mL[i] += AL[i] * gA + BL[i] * gB; mR[i] += AR[i] * gA + BR[i] * gB;
    }
    this.gA = gA; this.gB = gB;
    if (fx.sel === 6) fx.process(mL, mR, n, masterBpm, masterBeat);
    const mt = Math.pow(this.master, 2) * 2; let mg = this.mg;
    for (let i = 0; i < n; i++) { mg += (mt - mg) * 0.004; mL[i] *= mg; mR[i] *= mg; }
    this.mg = mg;
  }

  // After the master insert (RMX): balance, metering, output clip, phones.
  finish(mL, mR, hL, hR, n) {
    const bal = (this.balance - 0.5) * 2, bl = bal > 0 ? 1 - bal : 1, br = bal < 0 ? 1 + bal : 1;
    const { CL, CR } = this, mix = this.hpMix, lvl = Math.pow(this.hpLevel, 2) * 2.5;
    let pl = 0, pr = 0;
    for (let i = 0; i < n; i++) {
      let l = mL[i] * bl, r = mR[i] * br;
      const al = Math.abs(l), ar = Math.abs(r);
      if (al > pl) pl = al; if (ar > pr) pr = ar;
      // analogue style output stage: clean below -3 dBFS, soft clip above
      if (al > 0.7) l = Math.sign(l) * (0.7 + 0.3 * Math.tanh((al - 0.7) / 0.3));
      if (ar > 0.7) r = Math.sign(r) * (0.7 + 0.3 * Math.tanh((ar - 0.7) / 0.3));
      mL[i] = l; mR[i] = r;
      let cl = CL[i], cr = CR[i];
      if (this.masterCue) { cl += l; cr += r; }
      if (this.split) { hL[i] = (cl + cr) * 0.5 * lvl; hR[i] = (l + r) * 0.5 * lvl; }
      else { hL[i] = (cl * (1 - mix) + l * mix) * lvl; hR[i] = (cr * (1 - mix) + r * mix) * lvl; }
    }
    this.peakL = pl > this.peakL ? pl : this.peakL * 0.93;
    this.peakR = pr > this.peakR ? pr : this.peakR * 0.93;
    if (pl > 1 || pr > 1) this.clip = 12; else if (this.clip > 0) this.clip--;
  }

  snapshot() {
    const fx = this.fx;
    return {
      peaks: this.ch.map((c) => c.peak), cues: this.ch.map((c) => c.cue), peakL: this.peakL, peakR: this.peakR, clip: this.clip > 0,
      masterCue: this.masterCue, colorType: this.colorType,
      fx: { type: fx.type, on: fx.on, sel: fx.sel, bpm: fx.bpm, auto: fx.auto, label: fx.label(), value: fx.value(), pct: !!BFX[fx.type].pct, manual: fx.ovr[fx.type] !== null, freq: fx.freq, quant: fx.quant, idx: fx.idx[fx.type], count: (BFX[fx.type].pct || BFX[fx.type].beats).length },
    };
  }
}
