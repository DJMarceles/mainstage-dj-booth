// Off-thread track preparation: synthesise a demo track or analyse a decoded
// file, and hand the audio + waveform + beat grid back to the page.
import { synth } from './dsp/synth.js';
import { waveform, trackBeats, uniformBeats } from './dsp/analyze.js';

self.onmessage = (ev) => {
  const m = ev.data;
  try {
    let L, R, bpm = 0, firstBeat = 0, key = '';
    if (m.kind === 'synth') ({ L, R, bpm, firstBeat, key } = synth(m.track, m.sr));
    else { L = m.L; R = m.R; bpm = m.bpm || 0; firstBeat = m.firstBeat || 0; }
    // auto gain: loud masters are brought down to the level the mixer expects, so the
    // meters sit around 0 dB with TRIM at 12 o'clock and the output stage is not driven into clipping
    let gain = 1;
    if (m.kind !== 'synth') {
      let sq = 0, cnt = 0; const step = 7;
      for (let i = 0; i < L.length; i += step) { const x = L[i], y = R[i]; sq += x * x + y * y; cnt += 2; }
      const rms = Math.sqrt(sq / Math.max(1, cnt));
      if (rms > 1e-4) gain = Math.min(1.5, Math.max(0.3, 0.2 / rms));
    }
    const wave = waveform(L, R, m.sr);
    // beat grid: exact for the synthesised tracks, measured (and tempo-following) for files
    let beats, dynamic = false;
    if (m.kind === 'synth') beats = uniformBeats(bpm, firstBeat, L.length, m.sr);
    else ({ bpm, firstBeat, beats, dynamic } = trackBeats(wave, m.sr, L.length));
    self.postMessage({ id: m.id, L, R, bpm, firstBeat, beats, dynamic, key, wave, gain }, [L.buffer, R.buffer, wave.lo.buffer, wave.mid.buffer, wave.hi.buffer]);
  } catch (err) { self.postMessage({ id: m.id, error: String(err) }); }
};
