// Shared DSP building blocks. Everything here is plain JS with no Web Audio
// dependencies so it runs in the AudioWorklet and in Node (for offline tests).

export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const dB = (d) => Math.pow(10, d / 20);
export const lerp = (a, b, t) => a + (b - a) * t;

// Stereo biquad, transposed direct form II.
export class Biquad {
  constructor() {
    this.b0 = 1; this.b1 = 0; this.b2 = 0; this.a1 = 0; this.a2 = 0;
    this.z = new Float64Array(4);
  }
  reset() { this.z.fill(0); }
  _set(b0, b1, b2, a0, a1, a2) {
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0;
    this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  lp(f, q, sr) {
    const w = TAU * clamp(f, 10, sr * 0.45) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q);
    this._set((1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al);
  }
  hp(f, q, sr) {
    const w = TAU * clamp(f, 10, sr * 0.45) / sr, c = Math.cos(w), al = Math.sin(w) / (2 * q);
    this._set((1 + c) / 2, -(1 + c), (1 + c) / 2, 1 + al, -2 * c, 1 - al);
  }
  process(L, R, n) {
    const { b0, b1, b2, a1, a2, z } = this;
    let z0 = z[0], z1 = z[1], z2 = z[2], z3 = z[3];
    for (let i = 0; i < n; i++) {
      const x = L[i], y = b0 * x + z0;
      z0 = b1 * x - a1 * y + z1; z1 = b2 * x - a2 * y;
      L[i] = y;
      const u = R[i], v = b0 * u + z2;
      z2 = b1 * u - a1 * v + z3; z3 = b2 * u - a2 * v;
      R[i] = v;
    }
    // flush denormals
    z[0] = Math.abs(z0) < 1e-20 ? 0 : z0; z[1] = Math.abs(z1) < 1e-20 ? 0 : z1;
    z[2] = Math.abs(z2) < 1e-20 ? 0 : z2; z[3] = Math.abs(z3) < 1e-20 ? 0 : z3;
  }
}

// Stereo state variable filter (TPT form). Safe to modulate every block.
// mode: 0 lowpass, 1 highpass, 2 bandpass, 3 notch
export class SVF {
  constructor() { this.s = new Float64Array(4); this.g = 0.1; this.k = 1.4; }
  reset() { this.s.fill(0); }
  set(f, q, sr) {
    this.g = Math.tan(Math.PI * clamp(f, 15, sr * 0.45) / sr);
    this.k = 1 / Math.max(0.3, q);
  }
  process(L, R, n, mode) {
    const g = this.g, k = this.k, a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2, s = this.s;
    let i1 = s[0], i2 = s[1], j1 = s[2], j2 = s[3];
    for (let i = 0; i < n; i++) {
      let x = L[i], v3 = x - i2, v1 = a1 * i1 + a2 * v3, v2 = i2 + a2 * i1 + a3 * v3;
      i1 = 2 * v1 - i1; i2 = 2 * v2 - i2;
      L[i] = mode === 0 ? v2 : mode === 1 ? x - k * v1 - v2 : mode === 2 ? v1 * k : x - k * v1;
      x = R[i]; v3 = x - j2; v1 = a1 * j1 + a2 * v3; v2 = j2 + a2 * j1 + a3 * v3;
      j1 = 2 * v1 - j1; j2 = 2 * v2 - j2;
      R[i] = mode === 0 ? v2 : mode === 1 ? x - k * v1 - v2 : mode === 2 ? v1 * k : x - k * v1;
    }
    s[0] = Math.abs(i1) < 1e-20 ? 0 : i1; s[1] = Math.abs(i2) < 1e-20 ? 0 : i2;
    s[2] = Math.abs(j1) < 1e-20 ? 0 : j1; s[3] = Math.abs(j2) < 1e-20 ? 0 : j2;
  }
}

// Three-band Linkwitz-Riley (24 dB/oct) crossover.
export class Xover3 {
  constructor(sr, f1 = 300, f2 = 3200) {
    this.f = [];
    for (let i = 0; i < 8; i++) this.f.push(new Biquad());
    const Q = Math.SQRT1_2, f = this.f;
    f[0].lp(f1, Q, sr); f[1].lp(f1, Q, sr); f[2].hp(f1, Q, sr); f[3].hp(f1, Q, sr);
    f[4].lp(f2, Q, sr); f[5].lp(f2, Q, sr); f[6].hp(f2, Q, sr); f[7].hp(f2, Q, sr);
    this.b = [];
    for (let i = 0; i < 6; i++) this.b.push(new Float32Array(128));
  }
  // Splits L/R into this.b = [lowL, lowR, midL, midR, hiL, hiR]
  split(L, R, n) {
    const [lL, lR, mL, mR, hL, hR] = this.b, f = this.f;
    for (let i = 0; i < n; i++) { lL[i] = mL[i] = L[i]; lR[i] = mR[i] = R[i]; }
    f[0].process(lL, lR, n); f[1].process(lL, lR, n);
    f[2].process(mL, mR, n); f[3].process(mL, mR, n);
    for (let i = 0; i < n; i++) { hL[i] = mL[i]; hR[i] = mR[i]; }
    f[4].process(mL, mR, n); f[5].process(mL, mR, n);
    f[6].process(hL, hR, n); f[7].process(hL, hR, n);
    return this.b;
  }
}

// Stereo delay line with linear-interpolated fractional read.
export class Delay {
  constructor(max) {
    this.n = 1; while (this.n < max + 4) this.n <<= 1;
    this.m = this.n - 1;
    this.L = new Float32Array(this.n); this.R = new Float32Array(this.n);
    this.w = 0; this.oL = 0; this.oR = 0;
  }
  clear() { this.L.fill(0); this.R.fill(0); }
  write(l, r) { this.L[this.w] = l; this.R[this.w] = r; this.w = (this.w + 1) & this.m; }
  // read `d` samples behind the write head (d >= 1), result in oL / oR
  read(d) {
    const p = this.w - d + this.n, i = Math.floor(p), f = p - i, a = i & this.m, b = (i + 1) & this.m;
    this.oL = this.L[a] + (this.L[b] - this.L[a]) * f;
    this.oR = this.R[a] + (this.R[b] - this.R[a]) * f;
  }
}

// Freeverb-style stereo reverb. `size` scales comb count for cheaper instances.
const COMBS = [1557, 1617, 1491, 1422, 1277, 1356, 1188, 1116], APS = [225, 556, 441, 341];
export class Reverb {
  constructor(sr, combs = 8) {
    const k = sr / 44100;
    this.c = []; this.a = [];
    for (let ch = 0; ch < 2; ch++) {
      for (let i = 0; i < combs; i++) this.c.push({ b: new Float32Array(Math.round((COMBS[i] + ch * 23) * k)), i: 0, f: 0 });
      for (let i = 0; i < 4; i++) this.a.push({ b: new Float32Array(Math.round((APS[i] + ch * 23) * k)), i: 0 });
    }
    this.nc = combs; this.fb = 0.8; this.damp = 0.3; this.oL = 0; this.oR = 0;
  }
  clear() { for (const c of this.c) { c.b.fill(0); c.f = 0; } for (const a of this.a) a.b.fill(0); }
  set(room, damp) { this.fb = 0.7 + 0.28 * clamp(room, 0, 1); this.damp = clamp(damp, 0, 0.95); }
  tick(l, r) {
    const nc = this.nc, fb = this.fb, d = this.damp, x = (l + r) * 0.015 * (8 / nc);
    for (let ch = 0; ch < 2; ch++) {
      let o = 0;
      for (let i = 0; i < nc; i++) {
        const c = this.c[ch * nc + i], y = c.b[c.i];
        c.f = y * (1 - d) + c.f * d;
        c.b[c.i] = x + c.f * fb;
        if (++c.i >= c.b.length) c.i = 0;
        o += y;
      }
      for (let i = 0; i < 4; i++) {
        const a = this.a[ch * 4 + i], y = a.b[a.i];
        a.b[a.i] = o + y * 0.5;
        if (++a.i >= a.b.length) a.i = 0;
        o = y - o;
      }
      if (ch === 0) this.oL = o; else this.oR = o;
    }
  }
}

// Delay-line pitch shifter: two taps sweeping through a window, crossfaded.
export class PitchShift {
  constructor(sr) {
    this.win = Math.round(sr * 0.06);
    this.d = new Delay(this.win + 8);
    this.ph = 0; this.oL = 0; this.oR = 0;
  }
  tick(l, r, ratio) {
    const d = this.d, W = this.win;
    d.write(l, r);
    this.ph += (1 - ratio) / W;
    this.ph -= Math.floor(this.ph);
    const p1 = this.ph, p2 = (p1 + 0.5) % 1;
    const g1 = 0.5 - 0.5 * Math.cos(TAU * p1), g2 = 1 - g1;
    d.read(1 + p1 * W); const aL = d.oL, aR = d.oR;
    d.read(1 + p2 * W);
    this.oL = aL * g1 + d.oL * g2; this.oR = aR * g1 + d.oR * g2;
  }
}

// Peak follower with fast attack and slow release, per block.
export function blockPeak(L, R, n) {
  let p = 0;
  for (let i = 0; i < n; i++) {
    const a = Math.abs(L[i]), b = Math.abs(R[i]);
    if (a > p) p = a; if (b > p) p = b;
  }
  return p;
}

// Small deterministic noise source.
export class Noise {
  constructor(seed = 22222) { this.s = seed >>> 0; }
  next() {
    let s = this.s; s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0;
    this.s = s; return s / 2147483648 - 1;
  }
}
