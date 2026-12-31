// Procedural demo tracks, so the booth has music without shipping any audio
// files. Each track is a 64 bar arrangement (intro, build, drop, break, drop,
// outro) rendered sample by sample from a small set of synth voices.
import { TAU, Noise } from './util.js';

export const TRACKS = [
  { title: 'Sunset Boulevard', artist: 'Demo · House', bpm: 124, root: 45, style: 'house', seed: 11 },
  { title: 'Concrete Jungle', artist: 'Demo · Tech House', bpm: 127, root: 41, style: 'tech', seed: 23 },
  { title: 'Warehouse 303', artist: 'Demo · Techno', bpm: 133, root: 38, style: 'techno', seed: 37 },
  { title: 'Northern Lights', artist: 'Demo · Trance', bpm: 138, root: 40, style: 'trance', seed: 41 },
  { title: 'Deep Horizon', artist: 'Demo · Progressive', bpm: 122, root: 36, style: 'prog', seed: 59 },
  { title: 'Neon Rush', artist: 'Demo · Drum & Bass', bpm: 174, root: 42, style: 'dnb', seed: 71 },
];
const NOTE = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const keyName = (root) => NOTE[root % 12] + 'm';
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const MINOR = [0, 2, 3, 5, 7, 8, 10];
const PROG = [0, -4, 3, -2];                    // i  VI  III  VII

export function synth(idx, sr) {
  const tk = TRACKS[idx], bars = 64, beat = 60 / tk.bpm, bar = beat * 4, s16 = beat / 4;
  const N = Math.ceil((bars * bar + 1.5) * sr);
  const L = new Float32Array(N), R = new Float32Array(N);       // drums + bass, dry
  const SL = new Float32Array(N), SR = new Float32Array(N);     // synth bus: delay + sidechain
  const rnd = new Noise(tk.seed * 7919), nz = new Noise(tk.seed * 31337);
  const rand = () => rnd.next() * 0.5 + 0.5, st = tk.style;

  const kick = (t0, g = 1) => {
    const i0 = Math.round(t0 * sr), n = Math.round(sr * 0.38); let ph = 0;
    const punch = st === 'techno' ? 1.9 : 1.4, f0 = st === 'dnb' ? 55 : 47;
    for (let i = 0; i < n && i0 + i < N; i++) {
      const t = i / sr; ph += TAU * (f0 + 190 * Math.exp(-t * 32)) / sr;
      const s = (Math.tanh(Math.sin(ph) * punch) * Math.exp(-t * 7) + nz.next() * 0.3 * Math.exp(-t * 400)) * 0.82 * g;
      L[i0 + i] += s; R[i0 + i] += s;
    }
  };
  const noiseHit = (t0, g, decay, hp, lpk, pan = 0, dur = 0.3) => {
    const i0 = Math.round(t0 * sr), n = Math.round(sr * dur); let a = 0, b = 0;
    const gl = g * (1 - pan * 0.5), gr = g * (1 + pan * 0.5);
    for (let i = 0; i < n && i0 + i < N; i++) {
      const w = nz.next(); a += (w - a) * hp; b += ((w - a) - b) * lpk;
      const s = b * Math.exp(-i / sr * decay);
      L[i0 + i] += s * gl; R[i0 + i] += s * gr;
    }
  };
  const hat = (t0, g, open, pan) => noiseHit(t0, g, open ? 14 : 70, 0.25, 0.9, pan, open ? 0.3 : 0.08);
  const clap = (t0, g) => { for (const o of [0, 0.01, 0.021]) noiseHit(t0 + o, g * 0.5, 180, 0.12, 0.35, 0, 0.03); noiseHit(t0 + 0.03, g, 16, 0.12, 0.35, 0, 0.3); };
  const snare = (t0, g) => {
    noiseHit(t0, g * 0.9, 18, 0.2, 0.6, 0, 0.25);
    const i0 = Math.round(t0 * sr), n = Math.round(sr * 0.15); let ph = 0;
    for (let i = 0; i < n && i0 + i < N; i++) { const t = i / sr; ph += TAU * (185 + 90 * Math.exp(-t * 45)) / sr; const s = Math.sin(ph) * Math.exp(-t * 26) * 0.45 * g; L[i0 + i] += s; R[i0 + i] += s; }
  };
  // subtractive voice: `voices` detuned saws through a one pole low pass with a decaying cutoff
  const voice = (BL, BR, t0, dur, midi, g, o) => {
    const i0 = Math.round(t0 * sr), n = Math.round((dur + (o.rel || 0.05)) * sr), nv = o.voices || 1, det = o.detune || 0;
    const ph = [], inc = [], pan = [];
    for (let v = 0; v < nv; v++) { ph.push(rand()); inc.push(hz(midi) * Math.pow(2, (v - (nv - 1) / 2) * det / 12) / sr); pan.push(nv > 1 ? (v / (nv - 1) - 0.5) * (o.width || 0) : (o.pan || 0)); }
    let lpL = 0, lpR = 0; const nd = dur * sr, att = (o.att || 0.003) * sr, rel = (o.rel || 0.05) * sr;
    for (let i = 0; i < n && i0 + i < N; i++) {
      const env = Math.min(1, i / att) * (i < nd ? 1 - (o.sus === undefined ? 0 : (1 - o.sus) * Math.min(1, i / nd)) : Math.max(0, 1 - (i - nd) / rel) * (o.sus === undefined ? 1 : o.sus));
      const k = Math.min(0.9, (o.cut || 0.2) * (o.cenv ? Math.exp(-i / sr * o.cenv) + (o.cmin || 0.1) : 1));
      let l = 0, r = 0;
      for (let v = 0; v < nv; v++) {
        ph[v] += inc[v]; if (ph[v] >= 1) ph[v] -= 1;
        const s = o.sq ? (ph[v] < 0.5 ? 0.6 : -0.6) + (2 * ph[v] - 1) * 0.4 : 2 * ph[v] - 1;
        l += s * (0.5 - pan[v]); r += s * (0.5 + pan[v]);
      }
      lpL += (l - lpL) * k; lpR += (r - lpR) * k;
      const a = env * g / Math.sqrt(nv);
      BL[i0 + i] += lpL * a; BR[i0 + i] += lpR * a;
    }
  };
  const sub = (t0, dur, midi, g) => {
    const i0 = Math.round(t0 * sr), n = Math.round(dur * sr), inc = TAU * hz(midi) / sr; let ph = 0;
    for (let i = 0; i < n && i0 + i < N; i++) { ph += inc; const e = Math.min(1, i / 200, (n - i) / 400); const s = Math.tanh(Math.sin(ph) * 1.5) * e * g; L[i0 + i] += s; R[i0 + i] += s; }
  };
  const riser = (t0, dur, g) => {
    const i0 = Math.round(t0 * sr), n = Math.round(dur * sr); let a = 0, b = 0;
    for (let i = 0; i < n && i0 + i < N; i++) {
      const p = i / n, k = 0.02 + 0.5 * p * p, w = nz.next(); a += (w - a) * k; b += (a - b) * k;
      const s = (a - b) * 3 * p * p * g; SL[i0 + i] += s; SR[i0 + i] -= s * 0.6 - nz.next() * 0.02 * p;
    }
  };

  // melodic material
  const sc = (deg, oct = 0) => tk.root + MINOR[((deg % 7) + 7) % 7] + 12 * (Math.floor(deg / 7) + oct);
  const arp = Array.from({ length: 16 }, (_, i) => [0, 2, 4, 7, 4, 2][i % 6] + (rand() < 0.2 ? 1 : 0));
  const melody = Array.from({ length: 16 }, (_, i) => (i % 4 === 3 && rand() < 0.5 ? -1 : [4, 2, 0, 1, 2, 4, 5, 4][Math.floor(rand() * 8)]));
  const stabPat = st === 'house' ? [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0] : [0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0];

  for (let b = 0; b < bars; b++) {
    const sec = b >> 3, t = b * bar, inBar = b & 7;
    const drop = sec === 3 || sec === 4 || sec === 6, brk = sec === 5, intro = sec === 0, outro = sec === 7;
    const build = sec === 2 && inBar >= 6, preDrop = (sec === 2 || sec === 5) && inBar === 7;
    const hasKick = !brk && !(preDrop && st !== 'techno'), hasBass = sec >= 1 && !brk && !(outro && inBar >= 4);
    const hasHats = !brk || inBar >= 4, hasSynth = sec >= 2 && !outro, full = drop;
    const chordRoot = st === 'techno' || st === 'tech' ? (b % 4 === 3 ? 1 : 0) : PROG[(b >> 1) % 4];
    const rootMidi = tk.root + chordRoot;

    // drums
    if (st === 'dnb') {
      if (hasKick) { kick(t, 1); kick(t + beat * 2.5, 0.9); if (b % 4 === 3) kick(t + beat * 3.25, 0.7); }
      if (!intro || inBar >= 4) if (!brk) { snare(t + beat, 0.8); snare(t + beat * 3, 0.8); }
      if (hasHats) for (let i = 0; i < 8; i++) hat(t + i * beat / 2, i % 2 ? 0.2 : 0.12, false, i % 2 ? 0.3 : -0.3);
    } else {
      if (hasKick) for (let i = 0; i < 4; i++) kick(t + i * beat);
      if ((sec >= 1 && !brk) || (brk && inBar >= 6)) { clap(t + beat, 0.5); clap(t + beat * 3, 0.5); }
      if (hasHats) {
        for (let i = 0; i < 4; i++) hat(t + i * beat + beat / 2, sec >= 1 ? 0.3 : 0.2, sec >= 1, 0.2);
        if (st === 'techno' || st === 'tech' || full) for (let i = 0; i < 16; i++) if (i % 4 !== 2) hat(t + i * s16, 0.07 + 0.05 * rand(), false, -0.3);
      }
    }
    if (build || preDrop) { const n = preDrop ? 16 : 8; for (let i = 0; i < n; i++) snare(t + i * bar / n, 0.25 + 0.5 * ((inBar - 6) * n + i) / (2 * n)); }
    if ((sec === 2 || sec === 5) && inBar === 4) riser(t, bar * 4, 0.5);
    if (inBar === 0 && (drop || sec === 1)) noiseHit(t, 0.35, 2.2, 0.3, 0.8, 0, 1.6);   // crash

    // bass
    if (hasBass) {
      if (st === 'dnb') {
        voice(L, R, t, bar * 0.98, rootMidi - 12, 0.5, { voices: 2, detune: 0.25, cut: 0.045, width: 0.1, att: 0.01 });
        sub(t, bar * 0.98, rootMidi - 12, 0.3);
      } else if (st === 'techno' || st === 'tech') {
        for (let i = 0; i < 16; i++) if (i % 4 !== 0) voice(L, R, t + i * s16, s16 * 0.8, rootMidi - 12 + (st === 'tech' && i % 8 === 7 ? 12 : 0), 0.42, { sq: true, cut: 0.12, cenv: 30, cmin: 0.25 });
      } else {
        for (let i = 0; i < 4; i++) {
          voice(L, R, t + i * beat + beat / 2, beat * 0.42, rootMidi - 12, 0.5, { cut: 0.1, cenv: 14, cmin: 0.3 });
          if (st === 'trance' && full) for (const o of [0.25, 0.75]) voice(L, R, t + i * beat + beat * o, s16 * 0.7, rootMidi - 12, 0.3, { cut: 0.1, cenv: 20, cmin: 0.3 });
          sub(t + i * beat + beat / 2, beat * 0.4, rootMidi - 24 + (rootMidi < 43 ? 12 : 0), 0.28);
        }
      }
    }
    // chords, arps, leads
    const triad = [0, 3, 7].map((x) => rootMidi + 12 + x);
    if (st !== 'techno' && st !== 'tech' && chordRoot !== 0) triad[1] += 1;   // VI, III, VII are major triads
    if (hasSynth || brk) {
      if ((st === 'house' || st === 'tech' || st === 'techno') && !brk) {
        for (let i = 0; i < 16; i++) if (stabPat[i]) for (const m of triad) voice(SL, SR, t + i * s16, s16 * 0.9, m + (st === 'techno' ? 0 : 12), st === 'techno' ? 0.16 : 0.13, { voices: 2, detune: 0.12, width: 0.5, cut: 0.25, cenv: 18, cmin: 0.15, rel: 0.08 });
      }
      if (st === 'trance' || st === 'prog') {
        const g = brk ? 0.1 : full ? 0.13 : 0.09;
        for (let i = 0; i < 16; i++) {
          const m = sc(arp[i] + (chordRoot === 0 ? 0 : MINOR.indexOf(((chordRoot % 12) + 12) % 12)), 1);
          voice(SL, SR, t + i * s16, s16 * 0.8, m, g, { voices: 2, detune: 0.1, width: 0.6, cut: brk ? 0.12 + 0.25 * inBar / 8 : 0.3, cenv: 16, cmin: 0.2, rel: 0.1 });
        }
      }
      if (brk || (st !== 'techno' && st !== 'tech' && (full || sec === 2)))
        if ((b & 1) === 0) for (const m of triad) voice(SL, SR, t, bar * 2, m, brk ? 0.11 : 0.06, { voices: 3, detune: 0.18, width: 0.9, cut: 0.06, att: 0.4, rel: 0.6 });
      if ((full || (brk && inBar >= 4)) && st !== 'techno') {
        for (let i = 0; i < 8; i++) {
          const d = melody[(i + (b % 2) * 8) % 16]; if (d < 0) continue;
          voice(SL, SR, t + i * beat / 2, beat * 0.45, sc(d, st === 'dnb' ? 2 : 2), st === 'trance' ? 0.11 : 0.08, { voices: st === 'trance' ? 5 : 2, detune: 0.2, width: 0.8, cut: 0.35, cenv: 6, cmin: 0.35, rel: 0.15 });
        }
      }
      if (st === 'techno' && (full || sec === 2) && b % 2 === 1) voice(SL, SR, t + beat * 2.5, beat * 1.4, tk.root + 24 + (b % 4 === 3 ? 1 : 0), 0.12, { voices: 2, detune: 0.3, width: 0.7, cut: 0.2, cenv: 3, cmin: 0.2, rel: 0.3 });
    }
  }

  // synth bus: dotted 8th feedback delay, then sidechain pump while the kick plays
  const dn = Math.round(beat * 0.75 * sr);
  for (let i = dn; i < N; i++) { SL[i] += SR[i - dn] * 0.32; SR[i] += SL[i - dn] * 0.32; }
  const beatN = beat * sr;
  for (let i = 0; i < N; i++) {
    const b = Math.floor(i / (bar * sr)), sec = b >> 3, pump = sec !== 5 && sec < 8 && st !== 'dnb';
    const ph = (i % beatN) / beatN, duck = pump ? 1 - 0.75 * Math.exp(-ph * 7) : 1;
    L[i] = Math.tanh((L[i] + SL[i] * duck) * 0.9); R[i] = Math.tanh((R[i] + SR[i] * duck) * 0.9);
  }
  // short fade at the very end
  const fo = Math.round(sr * 1.4);
  for (let i = 0; i < fo; i++) { const g = 1 - i / fo; L[N - fo + i] *= g; R[N - fo + i] *= g; }
  return { L, R, bpm: tk.bpm, firstBeat: 0, key: keyName(tk.root) };
}
