// Remix station on the master insert: SCENE FX (5 build up + 5 break down),
// ISOLATE FX (isolator, cut/add, trans/roll, gate/drive on three bands),
// X-PAD FX (four drum voices, 4 beat overdub sequencer, pad roll) and
// RELEASE FX (vinyl brake, echo, back spin) on a sprung lever.
import { TAU, clamp, dB, SVF, Xover3, Delay, Reverb, Noise } from './util.js';

const BLK = 128;
const buf = () => new Float32Array(BLK);
export const SCENE_NAMES = ['MOD', 'ECHO', 'NOISE', 'SPIRAL UP', 'REVERB UP', 'HPF ECHO', 'LPF ECHO', 'CRUSH ECHO', 'SPIRAL DOWN', 'REVERB DOWN'];
export const ISO_NAMES = ['ISOLATOR', 'CUT/ADD', 'TRANS/ROLL', 'GATE/DRIVE'];
export const PAD_DIV = [1, 0.75, 0.5, 0.25, 0.125];
const ECHO_DIV = [0.125, 0.25, 0.5, 0.75, 1];

function drums(sr) {
  const nz = new Noise(4242), mk = (sec, fn) => { const b = new Float32Array(Math.round(sr * sec)); for (let i = 0; i < b.length; i++) b[i] = fn(i / sr, i); return b; };
  let ph = 0;
  const kick = mk(0.45, (t) => { ph += TAU * (48 + 170 * Math.exp(-t * 28)) / sr; return Math.tanh(Math.sin(ph) * 1.6) * Math.exp(-t * 7.5) * 0.95 + nz.next() * 0.25 * Math.exp(-t * 300); });
  let lp = 0, p2 = 0;
  const snare = mk(0.3, (t) => { p2 += TAU * (175 + 80 * Math.exp(-t * 40)) / sr; const w = nz.next(); lp += (w - lp) * 0.35; return (Math.sin(p2) * 0.5 * Math.exp(-t * 22) + (w - lp) * 0.7 * Math.exp(-t * 16)) * 0.8; });
  let bp1 = 0, bp2 = 0;
  const clap = mk(0.32, (t) => {
    const w = nz.next(); bp1 += (w - bp1) * 0.45; bp2 += (bp1 - bp2) * 0.12; const x = bp1 - bp2;
    let e = Math.exp(-t * 14) * 0.6; for (const o of [0, 0.011, 0.023]) if (t >= o && t < o + 0.011) e = Math.max(e, Math.exp(-(t - o) * 220));
    return x * e * 1.4;
  });
  let hl = 0;
  const hat = mk(0.12, (t) => { const w = nz.next(); hl += (w - hl) * 0.2; return (w - hl) * Math.exp(-t * 55) * 0.6; });
  return [kick, snare, clap, hat];
}

export class RMX {
  constructor(sr) {
    this.sr = sr;
    this.scene = -1; this.k = 0; this.s1 = 0.5; this.s2 = 0.5;
    this.iso = -1; this.v = [0.5, 0.5, 0.5];
    this.inst = 0; this.pat = new Uint8Array(64); this.overdub = false; this.mute = [false, false, false, false];
    this.roll = false; this.hold = false; this.level = 0.7; this.pitch = 0.5; this.pad = -1; this.padLatched = -1;
    this.relType = 0; this.lever = 0; this.relOn = false; this.relW = 0; this.relT = 0; this.relDl = 0; this.relSpd = 1;
    this.auto = true; this.bpm = 120; this.bpmTap = 120; this.taps = []; this.quant = true; this.nudge = 0; this.off = 0;
    this.beat = 0; this.lastStep = -1; this.lastDiv = -1; this.skip = -1;
    this.smp = drums(sr); this.voices = [];
    // dsp state
    this.xo = new Xover3(sr, 250, 3500); this.svf = new SVF(); this.dly = new Delay(sr * 4.1); this.rev = new Reverb(sr, 8);
    this.nz = new Noise(777); this.tL = buf(); this.tR = buf(); this.Tc = sr * 0.25; this.ph = 0; this.fL = 0; this.fR = 0;
    this.hL = 0; this.hR = 0; this.hc = 0; this.lastScene = -1;
    this.bd = [0, 1, 2].map(() => ({ g: 1, env: 0, gate: 1, d: null, rL: null, rR: null, recN: 0, playN: 0, on: false, tg: 1 }));
    this.hist = new Delay(sr * 6); this.echo = new Delay(sr * 2.1);
    this.cap = Math.round(sr * 2.5); this.pL = new Float32Array(this.cap); this.pR = new Float32Array(this.cap); this.pRec = 0; this.pPlay = 0; this.pOn = false; this.pw = 0;
    this.inPeak = 0; this.outPeak = 0;
  }

  tap(now) {
    const t = this.taps; if (t.length && now - t[t.length - 1] > 2) t.length = 0;
    t.push(now); if (t.length > 5) t.shift();
    if (t.length >= 2) { this.bpmTap = clamp(60 * (t.length - 1) / (t[t.length - 1] - t[0]), 40, 300); this.auto = false; }
  }
  fire(i) { if (this.voices.length < 12) this.voices.push({ b: this.smp[i], p: 0, r: Math.pow(2, (this.pitch - 0.5) * 2), g: Math.pow(this.level, 1.5) * 1.3 }); }
  hit(i, shift) {
    if (shift) { this.mute[i] = !this.mute[i]; return; }
    this.inst = i;
    if (this.overdub) {
      const s = Math.round(this.beat * 4) & 15;
      if (this.pat[i * 16 + s]) { this.pat[i * 16 + s] = 0; return; }   // pressing on an existing hit removes it
      this.pat[i * 16 + s] = 1;
      if (s !== this.lastStep) this.skip = i * 16 + s;                  // already heard now, do not double trigger
    }
    this.fire(i);
  }
  setOverdub(on) { this.overdub = on; if (!on) this.pat.fill(0); }
  allOff() { this.scene = -1; this.iso = -1; this.setOverdub(false); this.pad = -1; this.padLatched = -1; this.roll = false; }

  process(L, R, n, autoBpm, beatPos) {
    const sr = this.sr;
    this.bpm = this.auto ? (autoBpm || this.bpm) : this.bpmTap;
    const bps = this.bpm / 60, bl = sr / bps;
    this.off += this.nudge * n / sr * 0.5;
    const prevBeat = this.beat;
    if (this.quant && this.auto && beatPos !== null) this.beat = beatPos + this.off; else this.beat += bps * n / sr;
    let pk = 0; for (let i = 0; i < n; i++) { const a = Math.abs(L[i]); if (a > pk) pk = a; }
    this.inPeak = pk > this.inPeak ? pk : this.inPeak * 0.9;

    this.isolate(L, R, n, bl);
    this.sceneFx(L, R, n, bl);
    this.xpad(L, R, n, bl, prevBeat);
    this.release(L, R, n, bl);

    pk = 0; for (let i = 0; i < n; i++) { const a = Math.abs(L[i]); if (a > pk) pk = a; }
    this.outPeak = pk > this.outPeak ? pk : this.outPeak * 0.9;
  }

  isolate(L, R, n, bl) {
    const type = this.iso, bd = this.bd, sr = this.sr;
    const a = this.v.map((v) => { const x = (v - 0.5) * 2; return Math.abs(x) < 0.05 ? 0 : (x - Math.sign(x) * 0.05) / 0.95; });
    const idle = type < 0 || (a[0] === 0 && a[1] === 0 && a[2] === 0);
    if (idle && bd.every((b) => Math.abs(b.g - 1) < 1e-4 && !b.on)) return;
    const b = this.xo.split(L, R, n);
    for (let i = 0; i < n; i++) { L[i] = 0; R[i] = 0; }
    for (let k = 0; k < 3; k++) {
      const s = bd[k], x = type < 0 ? 0 : a[k], ax = Math.abs(x), bL = b[k * 2], bR = b[k * 2 + 1];
      let tg = 1;
      if (type === 0) tg = x >= 0 ? dB(9 * x) : Math.pow(1 + x, 2.5);
      else if (type === 1 && x < 0) tg = Math.pow(1 + x, 2.5);
      const wantFx = (type === 1 && x > 0) || type === 2 || type === 3;
      if (wantFx && ax > 0) {
        if (type === 1) { // ADD: feedback echo on this band
          if (!s.d) s.d = new Delay(sr * 2);
          const T = clamp(bl * 0.5, 64, sr * 1.9), d = s.d;
          for (let i = 0; i < n; i++) { d.read(T); d.write(bL[i] + d.oL * 0.55, bR[i] + d.oR * 0.55); bL[i] += d.oL * x; bR[i] += d.oR * x; }
          s.on = true;
        } else if (type === 2 && x < 0) { // TRANS
          const per = ax < 0.5 ? 0.5 : 0.25, depth = Math.min(1, ax * 2), inc = 1 / bl; let g = s.gate, bt = this.beat - n * inc;
          for (let i = 0; i < n; i++) { bt += inc; const p = bt / per; g += (((p - Math.floor(p)) < 0.5 ? 1 : 0) - g) * 0.03; const m = 1 - depth + depth * g; bL[i] *= m; bR[i] *= m; }
          s.gate = g;
        } else if (type === 2) { // ROLL
          if (!s.rL) { s.rL = new Float32Array(Math.round(sr * 1.5)); s.rR = new Float32Array(s.rL.length); }
          if (!s.on) { s.on = true; s.recN = 0; s.playN = 0; }
          const T = clamp(Math.round(bl * (ax < 0.34 ? 0.5 : ax < 0.67 ? 0.25 : 0.125)), 64, s.rL.length - 1);
          for (let i = 0; i < n; i++) {
            if (s.recN < s.rL.length) { s.rL[s.recN] = bL[i]; s.rR[s.recN] = bR[i]; s.recN++; }
            if (s.recN > T) { const j = s.playN % T, e = Math.min(1, j / 32, (T - j) / 32); bL[i] = s.rL[j] * e; bR[i] = s.rR[j] * e; }
            s.playN++;
          }
        } else if (x < 0) { // GATE
          const thr = ax * ax * 0.5; let env = s.env, g = s.gate;
          for (let i = 0; i < n; i++) {
            const m = Math.max(Math.abs(bL[i]), Math.abs(bR[i])); env = m > env ? m : env * 0.9995;
            const t = env > thr ? 1 : 0; g += (t - g) * (t > g ? 0.05 : 0.003); bL[i] *= g; bR[i] *= g;
          }
          s.env = env; s.gate = g;
        } else { // DRIVE
          const dr = 1 + x * 14, norm = 1 / Math.tanh(Math.min(dr, 3) * 0.6) * 0.6;
          for (let i = 0; i < n; i++) { bL[i] = Math.tanh(bL[i] * dr) * norm; bR[i] = Math.tanh(bR[i] * dr) * norm; }
        }
      } else if (s.on) { s.on = false; if (s.d) s.d.clear(); s.gate = 1; }
      let g = s.g;
      for (let i = 0; i < n; i++) { g += (tg - g) * 0.004; L[i] += bL[i] * g; R[i] += bR[i] * g; }
      s.g = g;
    }
  }

  sceneFx(L, R, n, bl) {
    const sr = this.sr, t = this.scene, { tL, tR, dly, rev, svf } = this;
    if (t !== this.lastScene) { this.lastScene = t; dly.clear(); rev.clear(); svf.reset(); this.fL = this.fR = 0; this.tail = 0; }
    let k = this.k < 0.02 ? 0 : (this.k - 0.02) / 0.98;
    if (t < 0) return;
    if (k > 0) this.tail = sr * 6; else if ((this.tail -= n) <= 0) return;
    const s1 = this.s1, s2 = this.s2, frac = ECHO_DIV[Math.min(4, Math.floor(s1 * 5))], fb = 0.3 + s2 * 0.6;
    const echo = (send, T, glide, fbk) => {
      let fL = this.fL, fR = this.fR;
      for (let i = 0; i < n; i++) {
        this.Tc += (T - this.Tc) * glide;
        dly.read(clamp(this.Tc, 32, sr * 4));
        fL += (dly.oL - fL) * 0.5; fR += (dly.oR - fR) * 0.5;
        dly.write(L[i] * send + fL * fbk, R[i] * send + fR * fbk);
        L[i] += dly.oL; R[i] += dly.oR;
      }
      this.fL = fL; this.fR = fR;
    };
    switch (t) {
      case 0: { // MOD: rising high pass + flanger
        if (k > 0) { svf.set(20 * Math.pow(100, k), 0.8 + s2 * 3, sr); svf.process(L, R, n, 1); }
        const inc = (0.1 + s1 * 4) / sr;
        for (let i = 0; i < n; i++) {
          this.ph += inc; if (this.ph > 1) this.ph -= 1;
          dly.read(sr * (0.0008 + 0.004 * (0.5 - 0.5 * Math.cos(TAU * this.ph))));
          const l = L[i], r = R[i];
          dly.write(l + dly.oL * 0.7, r + dly.oR * 0.7);
          L[i] = l + dly.oL * k; R[i] = r + dly.oR * k;
        }
        break;
      }
      case 1: echo(k, bl * frac, 0.002, fb); break;
      case 2: { // NOISE sweep
        const lvl = k * (0.15 + 0.5 * s2);
        for (let i = 0; i < n; i++) { tL[i] = this.nz.next() * lvl; tR[i] = this.nz.next() * lvl; }
        svf.set(300 * Math.pow(40, k), 1 + s1 * 9, sr); svf.process(tL, tR, n, 2);
        for (let i = 0; i < n; i++) { L[i] += tL[i]; R[i] += tR[i]; }
        break;
      }
      case 3: echo(Math.min(1, k * 3), bl * frac * (1 - 0.75 * k), 0.0002, 0.55 + s2 * 0.4); break;
      case 8: echo(Math.min(1, k * 3), bl * frac * (1 + 2 * k), 0.0002, 0.55 + s2 * 0.4); break;
      case 4: case 9: { // REVERB UP / DOWN
        rev.set(0.5 + 0.5 * s1, 0.3);
        for (let i = 0; i < n; i++) { rev.tick(L[i] * k, R[i] * k); tL[i] = rev.oL * 1.6; tR[i] = rev.oR * 1.6; }
        if (k > 0) {
          if (t === 4) { svf.set(20 * Math.pow(1 + s2 * 150, k), 0.8, sr); svf.process(L, R, n, 1); }
          else { svf.set(20000 * Math.pow(0.02 + 0.2 * (1 - s2), k), 0.8, sr); svf.process(L, R, n, 0); }
        }
        const dry = t === 9 ? 1 - k * 0.6 : 1;
        for (let i = 0; i < n; i++) { L[i] = L[i] * dry + tL[i]; R[i] = R[i] * dry + tR[i]; }
        break;
      }
      case 5: if (k > 0) { svf.set(20 * Math.pow(700, k), 1.2, sr); svf.process(L, R, n, 1); } echo(k, bl * frac, 0.002, fb); break;
      case 6: if (k > 0) { svf.set(20000 * Math.pow(0.005, k), 1.2, sr); svf.process(L, R, n, 0); } echo(k, bl * frac, 0.002, fb); break;
      case 7: {
        if (k > 0) {
          const hold = 1 + Math.floor(k * k * 50), q = Math.pow(2, 15 - k * 11); let { hL, hR, hc } = this;
          for (let i = 0; i < n; i++) { if (--hc <= 0) { hc = hold; hL = Math.round(L[i] * q) / q; hR = Math.round(R[i] * q) / q; } L[i] = hL; R[i] = hR; }
          this.hL = hL; this.hR = hR; this.hc = hc;
        }
        echo(k, bl * frac, 0.002, fb); break;
      }
    }
  }

  xpad(L, R, n, bl, prevBeat) {
    // sequencer: 16 steps over 4 beats
    const step = Math.floor(this.beat * 4) & 15;
    if (step !== this.lastStep && this.beat >= prevBeat) {
      this.lastStep = step;
      if (this.overdub) for (let i = 0; i < 4; i++) {
        const j = i * 16 + step;
        if (this.pat[j] && !this.mute[i] && j !== this.skip) this.fire(i);
      }
      this.skip = -1;
    }
    const pad = this.pad >= 0 ? this.pad : this.hold ? this.padLatched : -1;
    if (pad >= 0 && !this.roll) { // retrigger the selected voice on the touched division
      const d = PAD_DIV[pad], q = Math.floor(this.beat / d);
      if (q !== this.lastDiv) { this.lastDiv = q; if (!this.mute[this.inst]) this.fire(this.inst); }
    } else this.lastDiv = -1;
    // audio roll of the incoming sound
    const rollOn = pad >= 0 && this.roll;
    if (rollOn && !this.pOn) { this.pRec = 0; this.pPlay = 0; }
    this.pOn = rollOn;
    if (rollOn || this.pw > 1e-3) {
      const T = clamp(Math.round(bl * PAD_DIV[Math.max(0, pad)]), 64, this.cap - 1), mix = this.level; let w = this.pw;
      for (let i = 0; i < n; i++) {
        w += ((rollOn ? 1 : 0) - w) * 0.01;
        if (this.pRec < this.cap) { this.pL[this.pRec] = L[i]; this.pR[this.pRec] = R[i]; this.pRec++; }
        if (this.pRec > T) {
          const j = this.pPlay % T, e = Math.min(1, j / 32, (T - j) / 32) * w * Math.min(1, mix * 2);
          const dry = 1 - w * Math.min(1, mix * 2);
          L[i] = L[i] * dry + this.pL[j] * e; R[i] = R[i] * dry + this.pR[j] * e;
        }
        this.pPlay++;
      }
      this.pw = w;
    }
    // drum voices
    const vs = this.voices;
    for (let v = vs.length - 1; v >= 0; v--) {
      const o = vs[v], b = o.b;
      for (let i = 0; i < n; i++) {
        const ip = Math.floor(o.p);
        if (ip >= b.length - 1) break;
        const s = (b[ip] + (b[ip + 1] - b[ip]) * (o.p - ip)) * o.g;
        L[i] += s; R[i] += s; o.p += o.r;
      }
      if (o.p >= b.length - 1) vs.splice(v, 1);
    }
  }

  release(L, R, n, bl) {
    const sr = this.sr, on = this.lever > 0.5, h = this.hist, e = this.echo;
    if (on && !this.relOn) { this.relOn = true; this.relT = 0; this.relDl = 0; this.relSpd = 1; }
    if (!on && this.relOn && this.lever < 0.25) { this.relOn = false; this.allOff(); e.clear(); }
    const T = clamp(bl * 0.5, 64, sr * 2), type = this.relType, max = h.n - 8; let w = this.relW;
    for (let i = 0; i < n; i++) {
      const l = L[i], r = R[i];
      h.write(l, r);
      e.read(T);
      const el = e.oL, er = e.oR;
      e.write(this.relOn ? el * 0.72 : l, this.relOn ? er * 0.72 : r);
      w += ((this.relOn ? 1 : 0) - w) * (this.relOn ? 0.02 : 0.004);
      if (w < 1e-4) continue;
      let xl = 0, xr = 0;
      this.relT++;
      if (type === 1) { xl = el; xr = er; }
      else if (type === 0) {
        this.relSpd = Math.max(0, this.relSpd - 1 / (bl * 1.0)); this.relDl += 1 - this.relSpd;
        if (this.relSpd > 0 && this.relDl < max) { h.read(1 + this.relDl); const g = Math.min(1, this.relSpd * 8); xl = h.oL * g; xr = h.oR * g; }
      } else {
        const p = this.relT / (bl * 1.0);
        if (p < 1) { this.relDl += 1 + (1.5 + 5 * p); if (this.relDl < max) { h.read(1 + this.relDl); const g = 1 - p; xl = h.oL * g; xr = h.oR * g; } }
      }
      L[i] = l * (1 - w) + xl * w; R[i] = r * (1 - w) + xr * w;
    }
    this.relW = w;
  }

  snapshot() {
    return {
      scene: this.scene, iso: this.iso, inst: this.inst, overdub: this.overdub, mute: this.mute, roll: this.roll, hold: this.hold,
      relOn: this.relOn, relType: this.relType, bpm: this.bpm, auto: this.auto, quant: this.quant, beat: this.beat,
      inPeak: this.inPeak, outPeak: this.outPeak, steps: Array.from(this.pat), k: this.k,
    };
  }
}
