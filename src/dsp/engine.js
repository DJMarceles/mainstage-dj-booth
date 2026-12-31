// The whole booth as one DSP graph: 4 decks -> mixer -> remix station -> outputs.
// Pure JS, driven by messages, so it runs in the AudioWorklet and in Node tests.
import { clamp } from './util.js';
import { Deck } from './deck.js';
import { Mixer, BFX } from './mixer.js';
import { RMX } from './rmx.js';

const BLK = 128;

export class Engine {
  constructor(sr) {
    this.sr = sr; this.clock = 0;
    this.decks = [0, 1, 2, 3].map((i) => new Deck(sr, i));
    this.mixer = new Mixer(sr); this.rmx = new RMX(sr);
    this.out = this.decks.map(() => ({ L: new Float32Array(BLK), R: new Float32Array(BLK) }));
    this.bpms = [0, 0, 0, 0]; this.beats = [0, 0, 0, 0];
  }

  handle(m) {
    const now = this.clock / this.sr;
    if (m.t === 'load') { this.decks[m.d].load(m.L, m.R, m.meta); return; }
    if (m.t === 'jog') { this.decks[m.d].jog(m.da, m.dt, m.kind); return; }
    if (m.t === 'mode') { this.decks[m.d].setTurntable(!!m.tt); return; }
    if (m.t === 'stop') { const d = this.decks[m.d]; d.playing = false; d.motor = 0; d.cueHold = false; return; }
    if (m.t === 'cueTo') { const d = this.decks[m.d]; if (d.L) { d.cue = Math.max(0, Math.min(d.len, m.pos)); if (!d.playing) { d.jump(d.cue); d.motor = 0; } } return; }
    if (m.t === 'seek') { const d = this.decks[m.d]; if (d.L) d.jump(m.pos); return; }
    const [dev, a, b] = m.id.split('.');
    if (dev[0] === 'd') {
      const d = this.decks[+dev[1]];
      if (m.t === 'btn') {
        if (a === 'master') { if (m.down && d.L) { for (const o of this.decks) o.master = false; d.master = true; } }
        else if (a === 'sync') { if (m.down) d.sync = !d.sync; }
        else d.btn(a, m.down, m.shift);
      } else if (m.t === 'set') {
        if (a === 'tempo') d.tempoV = m.v;
        else if (a === 'speedAdj') d.speedAdj = m.v * m.v * 4;
        else if (a === 'jogAdj') d.jogAdj = m.v;
        else if (a === 'dir') d.dir = m.v;
        else if (a === 'mul') d.mul = m.v;
      }
      return;
    }
    if (dev === 'm') return this.mixerMsg(m, a, b, now);
    if (dev === 'r') return this.rmxMsg(m, a, now);
  }

  mixerMsg(m, a, b, now) {
    const mx = this.mixer, fx = mx.fx;
    if (a.startsWith('ch')) {
      const ch = mx.ch[+a[2]];
      if (m.t === 'btn') { if (b === 'cue' && m.down) ch.cue = !ch.cue; return; }
      if (b === 'trim') ch.trim = m.v; else if (b === 'low') ch.eq[0] = m.v; else if (b === 'mid') ch.eq[1] = m.v; else if (b === 'hi') ch.eq[2] = m.v;
      else if (b === 'color') ch.color = m.v; else if (b === 'fader') ch.fader = m.v; else if (b === 'assign') ch.assign = m.v;
      return;
    }
    if (m.t === 'enc') { if (a === 'fxTime') fx.nudge(m.delta); return; }
    if (m.t === 'set') {
      switch (a) {
        case 'xf': mx.xf = m.v; break; case 'master': mx.master = m.v; break; case 'balance': mx.balance = m.v; break;
        case 'booth': mx.booth = m.v; break; case 'hpMix': mx.hpMix = m.v; break; case 'hpLevel': mx.hpLevel = m.v; break;
        case 'colorParam': mx.colorParam = m.v; break; case 'fxDepth': fx.depth = m.v; break;
        case 'iso': mx.iso = m.v === 0; break; case 'chCurve': mx.chCurve = m.v; break; case 'xfCurve': mx.xfCurve = m.v; break;
        case 'split': mx.split = !!m.v; break;
        case 'fxType': if (fx.type !== m.v) { fx.type = clamp(m.v, 0, BFX.length - 1); fx.on = false; } break;
        case 'fxSel': fx.sel = m.v; break;
      }
      return;
    }
    if (a.startsWith('color')) { if (m.down) { const i = +a[5]; mx.colorType = mx.colorType === i ? -1 : i; } return; }
    if (a.startsWith('xpad')) {
      if (m.down) { fx.idx[fx.type] = clamp(+a[4], 0, fx.snapCount() - 1); fx.ovr[fx.type] = null; fx.on = true; fx.padHeld = true; }
      else if (fx.padHeld) { fx.on = false; fx.padHeld = false; }
      return;
    }
    if (!m.down) return;
    switch (a) {
      case 'masterCue': mx.masterCue = !mx.masterCue; break;
      case 'fxOn': fx.on = !fx.on; break;
      case 'fxBeatL': fx.step(-1); break; case 'fxBeatR': fx.step(1); break;
      case 'fxTap': fx.tap(now); break; case 'fxAuto': fx.auto = !fx.auto; break; case 'fxQuant': fx.quant = !fx.quant; break;
      case 'fxLow': fx.freq[0] = !fx.freq[0]; break; case 'fxMid': fx.freq[1] = !fx.freq[1]; break; case 'fxHi': fx.freq[2] = !fx.freq[2]; break;
    }
  }

  rmxMsg(m, a, now) {
    const r = this.rmx;
    if (m.t === 'set') {
      switch (a) {
        case 'scene': r.k = m.v; break; case 's1': r.s1 = m.v; break; case 's2': r.s2 = m.v; break;
        case 'low': r.v[0] = m.v; break; case 'mid': r.v[1] = m.v; break; case 'hi': r.v[2] = m.v; break;
        case 'level': r.level = m.v; break; case 'pitch': r.pitch = m.v; break; case 'lever': r.lever = m.v; break;
        case 'relType': r.relType = m.v; break;
        case 'pad': r.pad = m.v; if (m.v >= 0) r.padLatched = m.v; break;
      }
      return;
    }
    if (a === 'nudgeP') { r.nudge = m.down ? 1 : 0; return; }
    if (a === 'nudgeM') { r.nudge = m.down ? -1 : 0; return; }
    if (!m.down) return;
    if (a.startsWith('sc')) { const i = +a.slice(2); r.scene = r.scene === i ? -1 : i; }
    else if (a.startsWith('iso')) { const i = +a[3]; r.iso = r.iso === i ? -1 : i; }
    else if (a.startsWith('inst')) r.hit(+a[4], m.shift);
    else if (a === 'roll') r.roll = !r.roll;
    else if (a === 'overdub') r.setOverdub(!r.overdub);
    else if (a === 'hold') { r.hold = !r.hold; if (!r.hold) r.padLatched = -1; }
    else if (a === 'auto') { r.auto = !r.auto; r.off = 0; }
    else if (a === 'tap') r.tap(now);
    else if (a === 'quant') r.quant = !r.quant;
  }

  // ext: the master deck of the other booth (face-to-face). A booth's own master can follow it by switching SYNC on.
  sync(ext) {
    const ds = this.decks;
    let m = ds.find((d) => d.master) || null;
    if (!m || !m.playing) {
      const p = ds.find((d) => d.playing && d.L && d.bt);
      if (p && p !== m) { for (const o of ds) o.master = false; p.master = true; m = p; }
    }
    for (const d of ds) {
      d.syncRate = 0; d.syncBend = 0;
      const ref = d === m ? (ext && !ext.sync ? ext : null) : (m || ext);     // two masters never chase each other
      if (!d.sync || !ref || !ref.bt || !d.bt) continue;
      let ratio = ref.bpmEff() / d.bpmNow();           // follows the tempo of both tracks as it moves
      if (ratio > 1.42) ratio /= 2; else if (ratio < 0.71) ratio *= 2;
      d.syncRate = ratio;
      if (d.playing && ref.playing && !d.touch && !ref.touch && d.motor === 1 && !d.dir) {
        const pm = ref.beatPos(), pd = d.beatPos();
        let e = (pm - Math.floor(pm)) - (pd - Math.floor(pd));
        if (e > 0.5) e -= 1; else if (e < -0.5) e += 1;
        d.syncBend = Math.abs(e) < 0.002 ? 0 : clamp(e * 1.5, -0.5, 0.5);
      }
    }
    return m;
  }

  // outs: [masterL, masterR, phonesL, phonesR]
  process(outs, n, ext = null) {
    const m = this.sync(ext), mx = this.mixer; this.masterDeck = m && m.playing ? m : null;
    for (let i = 0; i < 4; i++) {
      const d = this.decks[i];
      d.process(this.out[i].L, this.out[i].R, n);
      this.bpms[i] = d.L ? d.bpmEff() : 0; this.beats[i] = d.beatPos();
    }
    const mb = m ? m.bpmEff() : 0, mbeat = m && m.L ? m.beatPos() : null;
    mx.process(this.out, outs[0], outs[1], n, this.bpms, this.beats, mb, mbeat);
    this.rmx.process(outs[0], outs[1], n, mb, mbeat);
    mx.finish(outs[0], outs[1], outs[2], outs[3], n);
    this.clock += n;
  }

  snapshot() {
    return { t: 'state', clock: this.clock, d: this.decks.map((d) => d.snapshot()), m: this.mixer.snapshot(), r: this.rmx.snapshot() };
  }
}
