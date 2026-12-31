// AudioWorklet wrapper around the booth engine. In the face-to-face set-up a
// second complete booth (4 decks, mixer, remix station) runs next to the first
// and both are summed on the outputs.
import { Engine } from './dsp/engine.js';

class BoothProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.e = [new Engine(sampleRate), null]; this.booths = 1;
    this.tick = 0;
    this.tmp = [0, 1, 2, 3].map(() => new Float32Array(128)); this.b = [0, 1, 2, 3].map(() => new Float32Array(128));
    this.port.onmessage = (ev) => {
      const m = ev.data;
      try {
        if (m.t === 'rig') { this.booths = m.booths; if (m.booths > 1 && !this.e[1]) this.e[1] = new Engine(sampleRate); return; }
        const e = this.e[m.k || 0];
        if (m.t === 'load' && m.requestId !== undefined) {
          // Transport and load requests arrive on the same port, in performance order.
          const applied = m.k < this.booths && !!e && !e.decks[m.d].playing;
          if (applied) e.handle(m);
          this.port.postMessage({ t: 'loadResult', requestId: m.requestId, applied });
        } else if (e) e.handle(m);
      } catch (err) {
        const error = String(err && err.stack || err);
        if (m.t === 'load' && m.requestId !== undefined) this.port.postMessage({ t: 'loadResult', requestId: m.requestId, error });
        else this.port.postMessage({ t: 'error', msg: error });
      }
    };
  }
  process(_in, outputs) {
    const o = outputs[0], n = o[0].length, two = this.booths > 1 && this.e[1];
    const outs = o.length >= 4 && n === 128 ? o : this.tmp, len = Math.min(n, 128);
    try {
      this.e[0].process(outs, len, two ? this.e[1].masterDeck : null);
      if (two) {
        this.e[1].process(this.b, len, this.e[0].masterDeck);
        for (let c = 0; c < 4; c++) { const x = outs[c], y = this.b[c]; for (let i = 0; i < len; i++) { const v = x[i] + y[i]; x[i] = v > 1 ? 1 : v < -1 ? -1 : v; } }
      }
    } catch (err) {
      if (!this.dead) { this.dead = true; this.port.postMessage({ t: 'error', msg: String(err && err.stack || err) }); }
    }
    if (outs !== o) for (let c = 0; c < o.length; c++) o[c].set(this.tmp[c % 4].subarray(0, n));
    if ((this.tick += n) >= sampleRate / 30) {
      this.tick = 0; const s = this.e[0].snapshot();
      if (two) { const b = this.e[1].snapshot(); s.d = s.d.concat(b.d); s.m2 = b.m; s.r2 = b.r; }
      this.port.postMessage(s);
    }
    return true;
  }
}
registerProcessor('booth', BoothProcessor);
