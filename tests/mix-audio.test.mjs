import test from 'node:test';
import assert from 'node:assert/strict';
import { Engine } from '../src/dsp/engine.js';

test('moving two channel faders leaves both other tracks and pre-fader cue intact', () => {
  const engine = new Engine(48000);
  const bins = [21, 41, 61, 81], n = 4096;
  const phase = (d, i) => 2 * Math.PI * bins[d] * i / n;
  const fader = (d, v) => engine.handle({ t: 'set', id: 'm.ch' + d + '.fader', v });
  for (const d of bins.keys()) {
    const tone = Float32Array.from({ length: 12 * n }, (_, i) => 0.1 * Math.sin(phase(d, i)));
    engine.handle({ t: 'load', d, L: tone, R: tone, meta: { id: d, bpm: 120 } });
    engine.handle({ t: 'btn', id: 'd' + d + '.play', down: true });
    fader(d, d === 1 ? 0 : 1);
  }
  engine.handle({ t: 'set', id: 'm.hpMix', v: 0 });
  engine.handle({ t: 'btn', id: 'm.ch1.cue', down: true });

  // One analysis bin per deck. Allow one window for the faders to settle.
  const out = bins.map(() => new Float32Array(128));
  function readLevels() {
    const levels = out.map(() => bins.map(() => [0, 0]));
    for (let offset = -n; offset < n; offset += 128) {
      engine.process(out, 128);
      if (offset < 0) continue;
      for (const c of out.keys()) {
        for (const d of bins.keys()) {
          const pair = levels[c][d];
          for (let i = 0; i < 128; i++) {
            const angle = phase(d, offset + i);
            pair[0] += out[c][i] * Math.sin(angle);
            pair[1] += out[c][i] * Math.cos(angle);
          }
        }
      }
    }
    return levels.map(channel => channel.map(pair => 2 * Math.hypot(...pair) / n));
  }
  const start = readLevels();
  fader(1, 0.6);
  const blend = readLevels();
  fader(1, 1);
  const both = readLevels();
  fader(0, 0);
  const end = readLevels();
  for (const c of [0, 1]) {
    assert.ok(start[c][0] > 0.05 && start[c][1] < 1e-6);
    assert.ok(blend[c][1] > 0.001 && blend[c][1] < both[c][1]);
    assert.ok(end[c][0] < 1e-6 && end[c][1] > 0.05);
    assert.ok(Math.abs(start[c][0] - both[c][0]) < 1e-6);
    assert.ok(Math.abs(end[c][1] - both[c][1]) < 1e-6);
    for (const levels of [start, blend, both, end]) {
      for (const d of [2, 3]) {
        assert.ok(levels[c][d] > 0.05 && Math.abs(levels[c][d] - start[c][d]) < 1e-6);
      }
      assert.ok(levels[c + 2][1] > 0.05 && Math.abs(levels[c + 2][1] - start[c + 2][1]) < 1e-6);
    }
  }
});
