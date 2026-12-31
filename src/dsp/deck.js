// One multi player deck: transport, cue logic, loops, hot cues, slip, jog
// (vinyl scratch + pitch bend), tempo with ranges, master tempo (key lock)
// through a WSOLA time stretcher, reverse, search and beat jump.
import { TAU, clamp } from './util.js';

const XF = 96;                         // declick crossfade in samples
export const RANGES = [0.06, 0.10, 0.16, 1.0, 0.08];      // the last one is the turntable's fixed +/-8 %
const REV_SEC = 1.8;                   // one jog revolution = 1.8 s at 33 1/3 rpm

// Time stretcher that reads straight from the track buffer. Grains keep the
// original pitch; their start points follow the (faster or slower) play head.
class Stretch {
  constructor(sr) {
    this.N = 2 * Math.round(sr * 0.045); this.H = this.N >> 1;
    this.w = new Float32Array(this.N);
    for (let i = 0; i < this.N; i++) this.w[i] = 0.5 - 0.5 * Math.cos(TAU * i / this.N);
    this.g = [];
    for (let i = 0; i < 4; i++) this.g.push({ s: 0, i: this.N, flat: 0, kill: 0 });
    this.last = 0; this.cnt = 0; this.fresh = true;
    this.tol = Math.round(sr * 0.012); this.K = Math.round(sr * 0.012);
  }
  reset() { for (const g of this.g) g.i = this.N; this.cnt = 0; this.fresh = true; }
  jump() { for (const g of this.g) if (g.i < this.N && !g.kill) g.kill = XF; this.cnt = 0; this.fresh = true; }
  search(dk, ideal, nat) {
    const L = dk.L, R = dk.R, len = dk.len, K = this.K, tol = this.tol;
    if (nat < 0 || nat + K >= len || ideal - tol < 0 || ideal + tol + K >= len) return clamp(ideal, 0, len - 1);
    let best = ideal, bs = -1e30;
    for (let c = ideal - tol; c <= ideal + tol; c += 2) {
      let xc = 0, e = 1e-9;
      for (let k = 0; k < K; k += 3) {
        const a = L[nat + k] + R[nat + k], b = L[c + k] + R[c + k];
        xc += a * b; e += b * b;
      }
      const sc = xc / Math.sqrt(e);
      if (sc > bs) { bs = sc; best = c; }
    }
    return best;
  }
  spawn(dk, pos) {
    const N = this.N, gs = this.g;
    let k = gs.findIndex((g) => g.i >= N);
    if (k < 0) k = gs.findIndex((g) => g.kill > 0);
    if (k < 0) k = (this.last + 1) & 3;
    const ng = gs[k], pg = gs[this.last];
    let s = Math.round(pos);
    if (!this.fresh && pg !== ng && pg.i < N && !pg.kill) {
      const nat = pg.s + pg.i;
      s = Math.abs(nat - s) < 3 ? nat : this.search(dk, s, nat);
    }
    ng.s = s; ng.i = 0; ng.flat = this.fresh ? 1 : 0; ng.kill = 0;
    this.fresh = false; this.last = k;
  }
  process(dk, pos, rate, n, oL, oR, off) {
    const L = dk.L, R = dk.R, len = dk.len, N = this.N, H = this.H, w = this.w;
    let i = 0;
    while (i < n) {
      if (this.cnt <= 0) { this.spawn(dk, pos + i * rate); this.cnt = H; }
      const m = Math.min(n - i, this.cnt), o = off + i;
      for (let j = 0; j < m; j++) { oL[o + j] = 0; oR[o + j] = 0; }
      for (const g of this.g) {
        if (g.i >= N) continue;
        for (let j = 0; j < m && g.i < N; j++, g.i++) {
          const p = g.s + g.i;
          let gain = g.flat && g.i < H ? Math.min(1, g.i / XF) : w[g.i];
          if (g.kill) { gain *= g.kill / XF; if (--g.kill <= 0) { g.i = N; break; } }
          if (p < 0 || p >= len) continue;
          oL[o + j] += L[p] * gain; oR[o + j] += R[p] * gain;
        }
      }
      i += m; this.cnt -= m;
    }
  }
}

export class Deck {
  constructor(sr, idx) {
    this.sr = sr; this.idx = idx;
    this.L = null; this.R = null; this.len = 0; this.bpm = 0; this.bt = null; this.nb = 0; this.hint = 0; this.firstBeat = 0;
    this.pos = 0; this.playing = false; this.motor = 0; this.rate = 0;
    this.tempoV = 0.5; this.range = 1; this.tempoReset = false; this.keylock = false;
    this.vinyl = true; this.speedAdj = 0; this.jogAdj = 0.5;
    this.touch = false; this.touchAuto = false; this.sEnd = 0; this.sPred = 0; this.sVel = 0; this.sLast = 0;
    this.bendAcc = 0; this.bend = 0; this.search = 0;
    this.dir = 0;
    this.slip = false; this.slipPos = 0; this.slipAct = false; this.hotHold = false;
    this.loop = { on: false, in: -1, out: -1 };
    this.cue = 0; this.cueHold = false; this.cueLatch = false;
    this.hot = new Float64Array(8).fill(-1);
    this.quant = true; this.sync = false; this.master = false;
    this.syncRate = 0; this.syncBend = 0; this.jumpBeats = 16;
    this.st = new Stretch(sr); this.wasSt = false;
    this.xf = 0; this.xfPos = 0; this.xfRate = 0;
    this.trackId = -1; this.gain = 1; this.mul = 1;      // mul: 45 rpm on a 33 rpm record
  }

  load(L, R, meta) {
    this.L = L; this.R = R; this.len = L.length;
    this.bpm = meta.bpm || 0;
    // beat grid: a list of beat positions in samples, so the tempo may move through the track
    let bt = meta.beats && meta.beats.length >= 2 ? meta.beats : null;
    if (!bt && this.bpm) { const bl = 60 / this.bpm * this.sr, n = Math.max(2, Math.floor(this.len / bl)); bt = new Float64Array(n); for (let i = 0; i < n; i++) bt[i] = (meta.firstBeat || 0) + i * bl; }
    this.bt = bt; this.nb = bt ? bt.length : 0; this.hint = 0;
    this.firstBeat = meta.firstBeat || 0; this.trackId = meta.id; this.gain = meta.gain || 1;
    this.playing = false; this.motor = 0; this.rate = 0; this.touch = false;
    this.loop.on = false; this.loop.in = -1; this.loop.out = -1;
    this.hot.fill(-1);
    this.cue = clamp(meta.cue ?? this.firstBeat, 0, this.len); this.pos = this.cue; this.slipPos = this.pos;
    this.cueHold = false; this.cueLatch = false; this.xf = 0; this.st.reset();
  }

  // turntable: analogue behaviour only (motor start and brake, +/-8 % pitch, no sync, loops, quantize or key lock)
  setTurntable(on) {
    this.sync = false; this.keylock = false; this.slip = false; this.loop.on = false; this.tempoReset = false; this.mul = 1; this.vinyl = true; this.dir = 0;
    this.quant = !on; this.range = on ? 4 : 1; this.speedAdj = on ? 0.7 : 0; this.turntable = on;
  }
  pitch() { return this.tempoReset ? 0 : (this.tempoV - 0.5) * 2 * RANGES[this.range]; }
  baseRate() { return this.sync && this.syncRate > 0 ? this.syncRate : (1 + this.pitch()) * this.mul; }
  // ---- beat grid helpers (positions outside the grid continue at the tempo of its first / last beat)
  beatPos(p = this.pos) {
    const bt = this.bt, n = this.nb; if (!bt) return 0;
    if (p <= bt[0]) return (p - bt[0]) / (bt[1] - bt[0]);
    if (p >= bt[n - 1]) return n - 1 + (p - bt[n - 1]) / (bt[n - 1] - bt[n - 2]);
    let k = this.hint;
    if (!(bt[k] <= p && p < bt[k + 1])) {
      if (bt[k + 1] <= p && k + 2 < n && p < bt[k + 2]) k++;          // the usual case: one beat further
      else { let lo = 0, hi = n - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bt[m] <= p) lo = m; else hi = m - 1; } k = lo; }
      this.hint = k;
    }
    return k + (p - bt[k]) / (bt[k + 1] - bt[k]);
  }
  posOfBeat(b) {
    const bt = this.bt, n = this.nb; if (!bt) return 0;
    if (b <= 0) return bt[0] + b * (bt[1] - bt[0]);
    if (b >= n - 1) return bt[n - 1] + (b - (n - 1)) * (bt[n - 1] - bt[n - 2]);
    const k = Math.floor(b); return bt[k] + (b - k) * (bt[k + 1] - bt[k]);
  }
  nearBeat(p) { return this.bt ? this.posOfBeat(Math.round(this.beatPos(p))) : p; }
  beatLenAt(p) { const b = Math.floor(this.beatPos(p)); return this.posOfBeat(b + 1) - this.posOfBeat(b); }
  // tempo of the track at the play head, measured over 16 beats so it reads steadily
  bpmNow(p = this.pos) { if (!this.bt) return this.bpm; const b = Math.round(this.beatPos(p)); return 60 * this.sr * 16 / (this.posOfBeat(b + 8) - this.posOfBeat(b - 8)); }
  bpmEff() { return this.bpmNow() * this.baseRate(); }
  q(p) { return this.quant ? clamp(this.nearBeat(p), 0, this.len) : p; }
  atCue() { return Math.abs(this.pos - this.cue) < this.sr * 0.004; }

  jump(p) {
    p = clamp(p, 0, this.len);
    this.xfPos = this.pos; this.xfRate = this.rate; this.xf = XF;
    this.pos = p; this.st.jump();
    if (this.touch) { this.sEnd = p; this.sPred = p; }
    const lp = this.loop;
    if (lp.on && (p < lp.in - 1 || p >= lp.out)) lp.on = false;
  }
  start() { this.playing = true; this.motor = 1; }
  halt() { this.playing = false; this.motor = 0; }

  btn(name, down, shift) {
    if (!this.L) return;
    const lp = this.loop, sr = this.sr;
    if (name.startsWith('hot')) {
      const i = +name[3];
      if (!down) { this.hotHold = false; return; }
      if (shift) { this.hot[i] = -1; return; }
      if (this.hot[i] < 0) { this.hot[i] = this.q(this.pos); return; }
      let t = this.hot[i];
      if (this.playing && this.quant && this.bt) t += this.pos - this.nearBeat(this.pos);
      if (this.slip && this.playing) { if (!this.slipAct) this.slipPos = this.pos; this.hotHold = true; this.slipAct = true; }
      this.jump(t); this.start();
      return;
    }
    switch (name) {
      case 'play':
        if (!down) return;
        if (this.cueHold) { this.cueLatch = true; return; }
        if (this.playing) this.playing = false;
        else { if (this.pos >= this.len - 1) this.jump(0); this.playing = true; if (this.speedAdj < 0.01) this.motor = 1; }
        break;
      case 'cue':
        if (down) {
          if (this.playing && !this.cueHold) { this.jump(this.cue); this.halt(); }
          else if (!this.playing) {
            if (this.atCue()) { this.cueHold = true; this.cueLatch = false; this.start(); }
            else { this.cue = this.q(this.pos); if (this.cue !== this.pos) this.jump(this.cue); this.motor = 0; }
          }
        } else if (this.cueHold) {
          if (!this.cueLatch) { this.jump(this.cue); this.halt(); }
          this.cueHold = false; this.cueLatch = false;
        }
        break;
      case 'loopIn':
        if (!down || lp.on) return;
        lp.in = this.q(this.pos); lp.out = -1; this.cue = lp.in;
        break;
      case 'loopOut': {
        if (!down || lp.on || lp.in < 0) return;
        let o = this.q(this.pos);
        if (o - lp.in < sr * 0.01) o = lp.in + (this.quant && this.bt ? this.beatLenAt(lp.in) : sr * 0.01);
        lp.out = Math.min(o, this.len); lp.on = true;
        if (this.pos >= lp.out) { this.jump(lp.in + (this.pos - lp.out)); lp.on = true; }
        break;
      }
      case 'reloop':
        if (!down) return;
        if (lp.on) lp.on = false;
        else if (lp.in >= 0 && lp.out > lp.in) { this.jump(lp.in); lp.on = true; this.start(); }
        break;
      case 'loop4': case 'loop8': {
        if (!down) return;
        const b = name === 'loop4' ? 4 : 8;
        if (lp.on) {
          const l = lp.out - lp.in;
          if (b === 4) {
            if (l / 2 < sr * 0.008) return;
            lp.out = lp.in + l / 2;
            if (this.pos >= lp.out) { this.jump(lp.in + (this.pos - lp.in) % (l / 2)); lp.on = true; }
          } else lp.out = Math.min(this.len, lp.in + l * 2);
        } else if (this.bt) {
          lp.in = this.q(this.pos); lp.out = Math.min(this.len, this.posOfBeat(this.beatPos(lp.in) + b)); lp.on = lp.out > lp.in;
        }
        break;
      }
      case 'jumpB': case 'jumpF': {
        if (!down || !this.bt) return;
        const s = name === 'jumpF' ? 1 : -1;
        if (shift) { this.jumpBeats = clamp(s > 0 ? this.jumpBeats * 2 : this.jumpBeats / 2, 1, 64); return; }
        const nb = s * this.jumpBeats, mv = (p) => this.posOfBeat(this.beatPos(p) + nb);     // move by whole beats on the grid
        if (lp.on) {
          const ni = mv(lp.in), no = mv(lp.out);
          if (ni < 0 || no > this.len) return;
          const np = mv(this.pos); lp.in = ni; lp.out = no; this.jump(np); lp.on = true;
        } else this.jump(mv(this.pos));
        break;
      }
      case 'searchB': this.search = down ? -6 : 0; break;
      case 'searchF': this.search = down ? 6 : 0; break;
      case 'slip': if (down) this.slip = !this.slip; break;
      case 'quant': if (down) this.quant = !this.quant; break;
      case 'keylock': if (down) this.keylock = !this.keylock; break;
      case 'tempoReset': if (down) this.tempoReset = !this.tempoReset; break;
      case 'vinyl': if (down) this.vinyl = !this.vinyl; break;
      case 'range': if (down) this.range = (this.range + 1) % 4; break;
    }
  }

  // da: jog rotation in radians (clockwise positive), dt: seconds it took,
  // kind: 1 = top surface touched, 2 = outer ring, 0 = released
  jog(da, dt, kind) {
    if (!this.L) return;
    if (kind === 0) { this.release(); return; }
    const top = kind === 1 && this.vinyl;
    if (top || !this.playing) {
      if (!this.touch) { this.touch = true; this.sEnd = this.pos; this.sPred = this.pos; this.sVel = 0; }
      this.touchAuto = !top;
      if (da !== 0) {
        this.sEnd += da / TAU * REV_SEC * this.sr;
        this.sVel = (this.sEnd - this.sPred) / (clamp(dt, 0.004, 0.05) * this.sr);
      }
      this.sLast = 0;
    } else this.bendAcc += da;
  }
  release() {
    if (!this.touch) return;
    this.touch = false;
    this.motor = this.playing ? (this.speedAdj < 0.01 ? 1 : clamp(this.rate / this.baseRate(), 0, 1)) : 0;
  }

  process(oL, oR, n) {
    const L = this.L, R = this.R;
    if (!L) { for (let i = 0; i < n; i++) { oL[i] = 0; oR[i] = 0; } return; }
    const sr = this.sr, len = this.len, lp = this.loop, base = this.baseRate(), blk = n / sr;

    // pitch bend from the jog ring: proportional to angular velocity
    const w = this.bendAcc / blk; this.bendAcc = 0;
    this.bend += (0.1 * w - this.bend) * 0.2;
    if (Math.abs(this.bend) < 1e-4) this.bend = 0;

    this.sLast += n;
    if (this.touch && this.touchAuto && this.sLast > sr * 0.09) this.release();

    const r0 = this.rate; let r1;
    if (this.touch) {
      // follow the predicted platter position
      const before = this.sPred, step = this.sVel * n;
      this.sPred = step >= 0 ? Math.min(this.sEnd, before + step) : Math.max(this.sEnd, before + step);
      const want = (this.sPred - before) / n + (before - this.pos) / (sr * 0.02);
      r1 = r0 + (want - r0) * 0.5;
      if (Math.abs(r1) < 1e-4) r1 = 0;
    } else {
      const target = this.playing ? 1 : 0;
      if (this.motor !== target) {
        if (this.speedAdj < 0.01) this.motor = target;
        else { const s = blk / this.speedAdj; this.motor += clamp(target - this.motor, -s, s); }
      }
      r1 = (this.dir ? -1 : 1) * this.motor * Math.max(0, base + this.bend + this.syncBend) + this.search;
    }

    // slip: a silent play head keeps running underneath
    const act = this.dir === 2 || (this.slip && (this.touch || lp.on || this.hotHold));
    if (act) { if (this.playing) this.slipPos += base * n; }
    else if (this.slipAct) { const on = lp.on; this.jump(this.slipPos); lp.on = on && lp.on; }
    this.slipAct = act;

    let pos = this.pos;
    const useSt = this.keylock && !this.touch && this.motor === 1 && this.dir === 0 && this.search === 0 &&
      r1 > 0.3 && r1 < 2.5 && Math.abs(r1 - 1) > 5e-4;
    if (useSt) {
      if (!this.wasSt) this.st.reset();
      let done = 0;
      while (done < n) {
        let m = n - done, wrap = false;
        if (lp.on && pos < lp.out) {
          const k = Math.ceil((lp.out - pos) / r1);
          if (k <= m) { m = Math.max(1, k); wrap = true; }
        }
        this.st.process(this, pos, r1, m, oL, oR, done);
        pos += r1 * m; done += m;
        if (wrap && pos >= lp.out) { pos = lp.in + (pos - lp.out) % (lp.out - lp.in); this.st.jump(); }
      }
      this.xf = 0;
    } else if (r0 === 0 && r1 === 0 && this.xf === 0) {
      for (let i = 0; i < n; i++) { oL[i] = 0; oR[i] = 0; }
    } else {
      const dr = (r1 - r0) / n; let r = r0;
      for (let i = 0; i < n; i++) {
        r += dr;
        let l = 0, rr = 0;
        const ip = Math.floor(pos);
        if (ip >= 1 && ip < len - 2) {
          const f = pos - ip, g = Math.min(1, Math.abs(r) * 10);
          const a = L[ip - 1], b = L[ip], c = L[ip + 1], d = L[ip + 2];
          l = (b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)))) * g;
          const a2 = R[ip - 1], b2 = R[ip], c2 = R[ip + 1], d2 = R[ip + 2];
          rr = (b2 + 0.5 * f * (c2 - a2 + f * (2 * a2 - 5 * b2 + 4 * c2 - d2 + f * (3 * (b2 - c2) + d2 - a2)))) * g;
        }
        if (this.xf > 0) {
          const a = this.xf / XF, xp = Math.floor(this.xfPos), g = Math.min(1, Math.abs(this.xfRate) * 10) * a;
          l *= 1 - a; rr *= 1 - a;
          if (xp >= 0 && xp < len) { l += L[xp] * g; rr += R[xp] * g; }
          this.xfPos += this.xfRate; this.xf--;
        }
        oL[i] = l; oR[i] = rr;
        const prev = pos;
        pos += r;
        if (lp.on) {
          const ll = lp.out - lp.in;
          if (r > 0 && pos >= lp.out && prev < lp.out + 1) {
            this.xfPos = pos; this.xfRate = r; this.xf = XF; pos = lp.in + (pos - lp.out) % ll;
          } else if (r < 0 && pos < lp.in && prev >= lp.in) {
            this.xfPos = pos; this.xfRate = r; this.xf = XF; pos += ll;
          }
        }
      }
    }
    if (this.gain !== 1) { const g = this.gain; for (let i = 0; i < n; i++) { oL[i] *= g; oR[i] *= g; } }
    this.wasSt = useSt;
    if (pos >= len) { pos = len; if (this.playing && r1 > 0) { this.playing = false; this.motor = 0; r1 = 0; } }
    if (pos < 0) pos = 0;
    this.pos = pos; this.rate = r1;
    if (!act) this.slipPos = pos;
  }

  snapshot() {
    const lp = this.loop;
    return {
      loaded: !!this.L, id: this.trackId, pos: this.pos, len: this.len, playing: this.playing, rate: this.rate,
      pitch: this.baseRate() - 1, range: this.range, bpm: this.bpmEff(), loopOn: lp.on, loopIn: lp.in, loopOut: lp.out,
      cue: this.cue, atCue: this.atCue(), hot: Array.from(this.hot), slip: this.slip, slipAct: this.slipAct,
      slipPos: this.slipPos, quant: this.quant, sync: this.sync, master: this.master, keylock: this.keylock,
      tempoReset: this.tempoReset, vinyl: this.vinyl, dir: this.dir, touch: this.touch, jumpBeats: this.jumpBeats,
      cueHold: this.cueHold,
    };
  }
}
