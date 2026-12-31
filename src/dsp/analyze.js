// Track analysis: 3 band waveform for the displays, tempo and beat grid.
export const WAVE_RATE = 150;   // waveform columns per second

export function waveform(L, R, sr) {
  const hop = sr / WAVE_RATE, n = Math.floor(L.length / hop);
  const lo = new Uint8Array(n), mid = new Uint8Array(n), hi = new Uint8Array(n);
  const k1 = 1 - Math.exp(-2 * Math.PI * 180 / sr), k2 = 1 - Math.exp(-2 * Math.PI * 2200 / sr);
  let a = 0, b = 0;
  for (let f = 0; f < n; f++) {
    const i0 = Math.floor(f * hop), i1 = Math.floor((f + 1) * hop);
    let pl = 0, pm = 0, ph = 0;
    for (let i = i0; i < i1; i++) {
      const x = (L[i] + R[i]) * 0.5;
      a += (x - a) * k1; b += (x - b) * k2;
      const l = Math.abs(a), m = Math.abs(b - a), h = Math.abs(x - b);
      if (l > pl) pl = l; if (m > pm) pm = m; if (h > ph) ph = h;
    }
    lo[f] = Math.min(255, Math.sqrt(pl) * 300); mid[f] = Math.min(255, Math.sqrt(pm) * 330); hi[f] = Math.min(255, Math.sqrt(ph) * 380);
  }
  return { lo, mid, hi };
}

// Tempo and first beat from the onset envelope of the waveform data.
export function beatgrid(w, sr) {
  const n = w.lo.length, on = new Float32Array(n);
  let prev = 0;
  for (let i = 0; i < n; i++) { const e = w.lo[i] * 2 + w.mid[i] + w.hi[i] * 0.5; on[i] = Math.max(0, e - prev); prev = e; }
  const maxLag = Math.ceil(WAVE_RATE * 60 / 70 * 4) + 2, acf = new Float32Array(maxLag + 1), m = Math.min(n, WAVE_RATE * 240);
  for (let lag = 1; lag <= maxLag; lag++) { let s = 0; for (let i = lag; i < m; i++) s += on[i] * on[i - lag]; acf[lag] = s / (m - lag); }
  const at = (x) => { const i = Math.floor(x); return i + 1 > maxLag ? 0 : acf[i] + (acf[i + 1] - acf[i]) * (x - i); };
  let best = 120, bs = -1;
  for (let bpm = 70; bpm <= 180; bpm += 0.05) {
    const P = WAVE_RATE * 60 / bpm, s = (at(P) + at(2 * P) + at(3 * P) + at(4 * P)) * (bpm >= 88 ? 1 : 0.8);
    if (s > bs) { bs = s; best = bpm; }
  }
  // refine against the whole track by folding the onsets onto one beat period
  const fold = (bpm) => {
    const P = WAVE_RATE * 60 / bpm, bins = Math.ceil(P), h = new Float32Array(bins);
    for (let i = 0; i < n; i++) h[Math.floor(i % P)] += on[i];
    let mx = 0, ph = 0; for (let i = 0; i < bins; i++) { const v = h[i] + 0.5 * (h[(i + 1) % bins] + h[(i + bins - 1) % bins]); if (v > mx) { mx = v; ph = i; } }
    return [mx, ph];
  };
  let fb = best, fs = -1, fp = 0;
  for (let bpm = best - 0.4; bpm <= best + 0.4; bpm += 0.01) { const [s, p] = fold(bpm); if (s > fs) { fs = s; fb = bpm; fp = p; } }
  let bpm = Math.round(fb * 100) / 100;
  if (Math.abs(bpm - Math.round(bpm)) < 0.045) { bpm = Math.round(bpm); fp = fold(bpm)[1]; }
  return { bpm, firstBeat: Math.round(fp / WAVE_RATE * sr) };
}

// A grid of evenly spaced beats, as a list of sample positions.
export function uniformBeats(bpm, firstBeat, len, sr) {
  const bl = 60 / bpm * sr; let f = firstBeat % bl; if (f < 0) f += bl;
  const n = Math.max(2, Math.floor((len - f) / bl) + 1), out = new Float64Array(n);
  for (let i = 0; i < n; i++) out[i] = f + i * bl;
  return out;
}

// Beat grid that follows the tempo through the track. The track is cut into
// overlapping windows; in each one the local tempo and the beat phase are
// measured, giving anchor points. If all anchors lie on one straight line the
// tempo is steady and a plain even grid is returned. Otherwise the beats are
// laid between the anchors, so the grid speeds up and slows down with the music.
export function trackBeats(w, sr, len) {
  const g = beatgrid(w, sr), n = w.lo.length, R = WAVE_RATE, on = new Float32Array(n);
  let prev = 0;
  for (let i = 0; i < n; i++) { const e = w.lo[i] * 2 + w.mid[i] + w.hi[i] * 0.5; on[i] = Math.max(0, e - prev); prev = e; }
  const steady = () => ({ bpm: g.bpm, firstBeat: g.firstBeat, beats: uniformBeats(g.bpm, g.firstBeat, len, sr), dynamic: false, drift: 0 });
  const WIN = Math.round(R * 12), HOP = Math.round(R * 4);
  if (n < WIN * 2) return steady();
  // 1. per window: local period (frames) and the candidate beat positions (peaks of the folded onsets)
  const lo = g.bpm * 0.965, hi = g.bpm * 1.035, wins = [], energies = [];
  for (let a = 0; a + WIN <= n; a += HOP) { let s = 0; for (let i = a; i < a + WIN; i++) s += on[i]; energies.push(s); }
  const med = [...energies].sort((x, y) => x - y)[energies.length >> 1] || 1;
  for (let a = 0, wi = 0; a + WIN <= n; a += HOP, wi++) {
    if (energies[wi] < med * 0.3) continue;                      // breakdown without a clear pulse
    let bs = 0, bP = 0, bh = null;
    for (let bpm = lo; bpm <= hi; bpm += 0.05) {
      const P = R * 60 / bpm, bins = Math.ceil(P), h = new Float32Array(bins);
      for (let i = a; i < a + WIN; i++) h[Math.floor((i - a) % P)] += on[i];
      for (let m = 0; m < bins; m++) { const v = h[m] + 0.6 * (h[(m + 1) % bins] + h[(m + bins - 1) % bins]); if (v > bs) { bs = v; bP = P; bh = h; } }
    }
    if (!bh || bs < energies[wi] * 0.05) continue;               // no dominant beat position (an even spread would give 0.03)
    const bins = bh.length, sv = (m) => bh[(m + bins) % bins] + 0.6 * (bh[(m + 1 + bins) % bins] + bh[(m - 1 + bins) % bins]), cands = [], c = a + WIN / 2;
    for (let m = 0; m < bins; m++) {
      const v = sv(m); if (v < bs * 0.5 || v < sv(m - 1) || v <= sv(m + 1)) continue;
      let num = 0, den = 0; for (let k = -2; k <= 2; k++) { const x = bh[(m + k + bins) % bins]; num += x * k; den += x; }
      const phase = m + 0.5 + num / den;                         // sub-frame: energy weighted centre of the peak
      cands.push({ t: a + phase + Math.round((c - a - phase) / bP) * bP, v });
    }
    if (cands.length) wins.push({ P: bP, q: bs / energies[wi], cands });
  }
  if (wins.length < 4) return steady();
  // 2. start at the clearest window and follow the beat from window to window in both directions:
  //    of the candidate positions, take the one that continues the previous beat most exactly
  let s0 = 0; for (let i = 1; i < wins.length; i++) if (wins[i].q > wins[s0].q) s0 = i;
  const best = wins[s0].cands.reduce((x, y) => (y.v > x.v ? y : x)), chain = [{ t: best.t, P: wins[s0].P, k: 0, q: wins[s0].q }];
  const follow = (dir) => {
    let p = chain[dir > 0 ? chain.length - 1 : 0];
    for (let i = s0 + dir; i >= 0 && i < wins.length; i += dir) {
      const w2 = wins[i], Pm = (w2.P + p.P) / 2; let bc = null, bd = 1, bk = 0;
      for (const cd of w2.cands) { const x = (cd.t - p.t) / Pm, k = Math.round(x), d = Math.abs(x - k) + (1 - cd.v / (w2.q * 1e9 + cd.v)) * 0; if (k * dir >= 1 && d < bd) { bd = d; bc = cd; bk = k; } }
      if (!bc || bd > 0.12) continue;                            // nothing continues the beat here: skip this window
      const a = { t: bc.t, P: w2.P, k: p.k + bk, q: w2.q };
      if (dir > 0) chain.push(a); else chain.unshift(a);
      p = a;
    }
  };
  follow(1); follow(-1);
  const keep = chain, k0 = keep[0].k; for (const a of keep) a.k -= k0;
  if (keep.length < 4) return steady();
  // 3. steady tempo? fit one line through the anchors
  let sk = 0, st = 0, skk = 0, skt = 0; const m = keep.length;
  for (const a of keep) { sk += a.k; st += a.t; skk += a.k * a.k; skt += a.k * a.t; }
  const T = (m * skt - sk * st) / (m * skk - sk * sk), t0 = (st - T * sk) / m;
  const res = keep.map((a) => Math.abs(a.t - (t0 + T * a.k)) / R * 1000).sort((x, y) => x - y), p90 = res[Math.floor(res.length * 0.9)];
  if (p90 < 14) {
    let bpm = Math.round(R * 60 / T * 100) / 100; if (Math.abs(bpm - Math.round(bpm)) < 0.06) bpm = Math.round(bpm);
    // phase: keep the anchors' average offset to the snapped grid
    const Ts = R * 60 / bpm; let off = 0; for (const a of keep) { let d = (a.t - t0) % Ts; if (d > Ts / 2) d -= Ts; if (d < -Ts / 2) d += Ts; off += d; }
    const first = (t0 + off / m) / R * sr;
    return { bpm, firstBeat: first, beats: uniformBeats(bpm, first, len, sr), dynamic: false, drift: p90 };
  }
  // 4. tempo moves: smooth the anchors a little, then lay the beats between them
  const sm = keep.map((a, i) => { let s = 0, c = 0; for (let j = Math.max(0, i - 2); j <= Math.min(m - 1, i + 2); j++) { const wgt = 3 - Math.abs(j - i), o = keep[j]; s += wgt * (o.t + (a.k - o.k) * o.P - 0) ; c += wgt; } return { k: a.k, t: s / c, P: a.P }; });
  const beats = [];
  const firstP = (keep[0].P + keep[1].P) / 2, lastP = (keep[m - 1].P + keep[m - 2].P) / 2;      // measured local tempo at both ends
  for (let t = sm[0].t - firstP; t >= 0; t -= firstP) beats.unshift(t);
  for (let i = 0; i < m - 1; i++) { const a = sm[i], b = sm[i + 1], kk = b.k - a.k; for (let j = 0; j < kk; j++) beats.push(a.t + (b.t - a.t) * j / kk); }
  for (let t = sm[m - 1].t; t < n; t += lastP) beats.push(t);
  const out = new Float64Array(beats.length); for (let i = 0; i < out.length; i++) out[i] = beats[i] / R * sr;
  const avg = 60 * sr / ((out[out.length - 1] - out[0]) / (out.length - 1));
  return { bpm: Math.round(avg * 10) / 10, firstBeat: out[0], beats: out, dynamic: true, drift: p90 };
}
