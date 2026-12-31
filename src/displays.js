// 2D drawing for every screen in the booth: player touch screens, jog centre
// displays, the mixer's beat FX display and the remix station BPM readout.
import { WAVE_RATE } from './dsp/analyze.js';

export const HOT_COLORS = ['#30e060', '#30c8ff', '#4a7dff', '#a45cff', '#ff4fc3', '#ff4a4a', '#ff9a2a', '#ffe23a'];
const FONT = '"Helvetica Neue", Arial, sans-serif';
const fmtTime = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60), r = s - m * 60; return `${String(m).padStart(2, '0')}:${String(Math.floor(r)).padStart(2, '0')}.${Math.floor((r % 1) * 10)}`; };

// one-off overview strip for a track
export function renderOverview(wave, w = 744, h = 46) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const c = cv.getContext('2d'), n = wave.lo.length, mid = h / 2;
  for (let x = 0; x < w; x++) {
    const i0 = Math.floor(x / w * n), i1 = Math.max(i0 + 1, Math.floor((x + 1) / w * n));
    let l = 0, m = 0, hi = 0;
    for (let i = i0; i < i1; i++) { if (wave.lo[i] > l) l = wave.lo[i]; if (wave.mid[i] > m) m = wave.mid[i]; if (wave.hi[i] > hi) hi = wave.hi[i]; }
    c.fillStyle = '#1658e8'; c.fillRect(x, mid - l / 255 * mid, 1, l / 255 * h);
    c.fillStyle = '#4da3ff'; c.fillRect(x, mid - m / 255 * mid * 0.7, 1, m / 255 * h * 0.7);
    c.fillStyle = '#ffffff'; c.fillRect(x, mid - hi / 255 * mid * 0.4, 1, hi / 255 * h * 0.4);
  }
  return cv;
}

function badge(c, x, y, s, on, col) {
  c.font = `700 13px ${FONT}`; const w = c.measureText(s).width + 14;
  c.fillStyle = on ? col : '#1c1d22'; c.beginPath(); c.roundRect(x, y, w, 20, 4); c.fill();
  c.fillStyle = on ? '#000' : '#555a66'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText(s, x + 7, y + 10.5);
  return x + w + 6;
}

export function drawDeck(c, W, H, o) {
  const { s, tr, sr } = o;
  c.fillStyle = '#05060a'; c.fillRect(0, 0, W, H);
  c.textBaseline = 'middle';
  // header
  c.fillStyle = '#11131a'; c.fillRect(0, 0, W, 34);
  c.fillStyle = '#ff8a1e'; c.beginPath(); c.roundRect(8, 6, 84, 22, 4); c.fill();
  c.fillStyle = '#000'; c.font = `800 14px ${FONT}`; c.textAlign = 'center'; c.fillText('PLAYER ' + (o.tag || '') + (o.n + 1), 50, 17.5);
  c.textAlign = 'left';
  if (tr) {
    let tx = 104;
    if (tr.art) { c.drawImage(tr.art, 100, 3, 28, 28); tx = 138; }
    c.fillStyle = '#fff'; c.font = `700 17px ${FONT}`; const ttl = clip(c, tr.title, 330); c.fillText(ttl, tx, 17);
    const tw = c.measureText(ttl).width;
    c.fillStyle = '#8b90a0'; c.font = `500 14px ${FONT}`; c.fillText(clip(c, tr.artist, 200), tx + 12 + tw, 18);
    c.textAlign = 'right'; c.fillStyle = '#7fe0a0'; c.font = `700 14px ${FONT}`; c.fillText((tr.key || '--') + '   ' + tr.bpm.toFixed(1) + ' BPM' + (tr.dynamic ? ' ~' : ''), W - 12, 18);
  }
  if (o.browse.open) return drawBrowse(c, W, H, o);
  if (!tr || !s || !s.loaded) {
    c.fillStyle = '#5c6170'; c.font = `600 22px ${FONT}`; c.textAlign = 'center';
    c.fillText(o.loading ? 'LOADING…' : 'NO TRACK LOADED', W / 2, H / 2 - 14);
    c.font = `500 15px ${FONT}`; c.fillText(o.loading ? 'analysing beat grid and waveform' : 'press BROWSE, turn the rotary selector, push to load', W / 2, H / 2 + 16);
    return;
  }
  const pos = o.pos, wv = tr.wave, bt = tr.beats, nb = bt.length;
  // beat index (fractional) of a sample position on the track's grid, and the other way round
  const beatAt = (p) => { if (p <= bt[0]) return (p - bt[0]) / (bt[1] - bt[0]); if (p >= bt[nb - 1]) return nb - 1 + (p - bt[nb - 1]) / (bt[nb - 1] - bt[nb - 2]); let lo = 0, hi = nb - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bt[m] <= p) lo = m; else hi = m - 1; } return lo + (p - bt[lo]) / (bt[lo + 1] - bt[lo]); };
  const posAt = (b) => (b <= 0 ? bt[0] + b * (bt[1] - bt[0]) : b >= nb - 1 ? bt[nb - 1] + (b - nb + 1) * (bt[nb - 1] - bt[nb - 2]) : bt[b]);
  // ---- scrolling waveform
  const y0 = 40, wh = 216, mid = y0 + wh / 2, pps = 112, cx = W / 2, D = wh - 168;
  c.fillStyle = '#0a0c12'; c.fillRect(0, y0, W, wh);
  const t0 = pos / sr - cx / pps, n = wv.lo.length;
  // loop region
  if (s.loopIn >= 0 && s.loopOut > s.loopIn) {
    const xa = cx + (s.loopIn - pos) / sr * pps, xb = cx + (s.loopOut - pos) / sr * pps;
    c.fillStyle = s.loopOn ? 'rgba(255,196,0,0.28)' : 'rgba(255,196,0,0.1)'; c.fillRect(xa, y0, xb - xa, wh);
  }
  for (const [band, col, sc] of [[wv.lo, '#1658e8', 1], [wv.mid, '#4da3ff', 0.72], [wv.hi, '#ffffff', 0.42]]) {
    c.fillStyle = col; c.beginPath();
    for (let x = 0; x < W; x += 2) {
      const i = Math.floor((t0 + x / pps) * WAVE_RATE);
      if (i < 0 || i >= n) continue;
      const v = band[i] / 255 * wh * 0.5 * sc;
      if (v > 0.5) c.rect(x, mid - v, 2, v * 2);
    }
    c.fill();
  }
  // beat grid
  const b0 = Math.ceil(beatAt(t0 * sr)), b1 = Math.floor(beatAt((t0 + W / pps) * sr));
  for (let b = b0; b <= b1; b++) {
    const x = cx + (posAt(b) - pos) / sr * pps, bar = ((b % 4) + 4) % 4 === 0;
    c.fillStyle = bar ? '#ff3b3b' : 'rgba(255,255,255,0.75)';
    c.fillRect(x - 0.5, y0, bar ? 2 : 1, 8); c.fillRect(x - 0.5, y0 + wh - 8, bar ? 2 : 1, 8);
  }
  const marker = (p, col, txt, top) => {
    const x = cx + (p - pos) / sr * pps; if (x < -10 || x > W + 10) return;
    c.fillStyle = col; c.beginPath();
    if (top) { c.moveTo(x - 7, y0); c.lineTo(x + 7, y0); c.lineTo(x, y0 + 11); } else { c.moveTo(x - 7, y0 + wh); c.lineTo(x + 7, y0 + wh); c.lineTo(x, y0 + wh - 11); }
    c.fill(); c.fillRect(x - 0.5, y0, 1, wh);
    if (txt) { c.font = `800 12px ${FONT}`; c.textAlign = 'center'; c.fillStyle = col; c.fillText(txt, x, y0 + 20); }
  };
  (o.mem || []).forEach((p) => marker(p, '#ff4040', '', false));
  marker(s.cue, '#ff9a1f', '', false);
  s.hot.forEach((p, i) => { if (p >= 0) marker(p, HOT_COLORS[i], 'ABCDEFGH'[i], true); });
  if (s.slipAct) { const x = cx + (s.slipPos - pos) / sr * pps; c.fillStyle = 'rgba(255,60,60,0.9)'; c.fillRect(x - 1, y0, 2, wh); }
  c.fillStyle = '#fff'; c.fillRect(cx - 1, y0 - 2, 2, wh + 4);
  // ---- beat counter + phase
  const bp = beatAt(pos), inBar = ((Math.floor(bp) % 4) + 4) % 4;
  for (let i = 0; i < 4; i++) { c.fillStyle = i === inBar ? (i === 0 ? '#ff3b3b' : '#4da3ff') : '#1a1d26'; c.beginPath(); c.roundRect(cx - 86 + i * 44, 214 + D, 40, 12, 3); c.fill(); }
  c.font = `600 12px ${FONT}`; c.textAlign = 'left'; c.fillStyle = '#7a8090';
  c.fillText(`BAR ${Math.floor(bp / 4) + 1}.${inBar + 1}`, 12, 220 + D);
  c.textAlign = 'right'; c.fillText(`BEAT JUMP ${s.jumpBeats}` + (s.loopOn ? `   LOOP ${fmtBeats(beatAt(s.loopOut) - beatAt(s.loopIn))}` : ''), W - 12, 220 + D);
  // ---- overview
  const oy = 238 + D, ow = 744, ox = (W - 744) / 2, oh = 46, len = s.len;
  c.drawImage(tr.ov, ox, oy);
  const px = ox + pos / len * ow;
  c.fillStyle = 'rgba(0,0,0,0.55)'; c.fillRect(ox, oy, px - ox, oh);
  if (s.loopIn >= 0 && s.loopOut > s.loopIn) { c.fillStyle = 'rgba(255,196,0,0.45)'; c.fillRect(ox + s.loopIn / len * ow, oy, Math.max(2, (s.loopOut - s.loopIn) / len * ow), oh); }
  (o.mem || []).forEach((p) => { c.fillStyle = '#ff4040'; c.fillRect(ox + p / len * ow - 1, oy + oh, 3, 6); });
  c.fillStyle = '#ff9a1f'; c.fillRect(ox + s.cue / len * ow - 1, oy + oh, 3, 6);
  s.hot.forEach((p, i) => { if (p >= 0) { c.fillStyle = HOT_COLORS[i]; c.fillRect(ox + p / len * ow - 1, oy - 6, 3, 6); } });
  c.fillStyle = '#fff'; c.fillRect(px - 1, oy - 3, 2, oh + 6);
  // ---- transport read-outs
  const el = pos / sr, rem = (len - pos) / sr / Math.max(0.01, 1 + s.pitch), y = 330 + D;
  c.textAlign = 'left'; c.fillStyle = '#7a8090'; c.font = `600 12px ${FONT}`; c.fillText(o.remain ? 'REMAIN' : 'TIME', 14, y - 22);
  c.fillStyle = rem < 30 && o.blink ? '#ff4040' : '#fff'; c.font = `700 40px ${FONT}`; c.fillText((o.remain ? '-' : '') + fmtTime(o.remain ? rem : el), 12, y + 8);
  c.textAlign = 'center'; c.fillStyle = '#7a8090'; c.font = `600 12px ${FONT}`; c.fillText('TEMPO  ' + ['±6', '±10', '±16', 'WIDE'][s.range], W / 2 + 6, y - 22);
  c.fillStyle = s.tempoReset ? '#7fe0a0' : '#fff'; c.font = `700 30px ${FONT}`; c.fillText((s.pitch >= 0 ? '+' : '') + (s.pitch * 100).toFixed(2) + '%', W / 2 + 6, y + 6);
  c.textAlign = 'right'; c.fillStyle = '#7a8090'; c.font = `600 12px ${FONT}`; c.fillText('BPM', W - 14, y - 22);
  c.fillStyle = s.master ? '#ff9a1f' : '#fff'; c.font = `700 46px ${FONT}`; c.fillText(s.bpm.toFixed(1), W - 12, y + 8);
  let bx = 12; const by = 384 + D;
  bx = badge(c, bx, by, 'MASTER', s.master, '#ff9a1f'); bx = badge(c, bx, by, 'BEAT SYNC', s.sync, '#4da3ff');
  bx = badge(c, bx, by, 'QUANTIZE', s.quant, '#ff4a4a'); bx = badge(c, bx, by, 'SLIP', s.slip, '#ff4a4a');
  bx = badge(c, bx, by, 'MASTER TEMPO', s.keylock, '#ff4a4a'); bx = badge(c, bx, by, s.vinyl ? 'VINYL' : 'CDJ', true, s.vinyl ? '#4da3ff' : '#c9cbd0');
  bx = badge(c, bx, by, ['FWD', 'REV', 'SLIP REV'][s.dir], s.dir > 0, '#ffe23a');
  if (o.delMode) badge(c, bx, by, 'HOT CUE DELETE', true, '#ff4a4a');
}
const fmtBeats = (b) => (b >= 0.99 ? String(Math.round(b)) : '1/' + Math.round(1 / b));

function drawBrowse(c, W, H, o) {
  const { list, sel } = o.browse, rh = 36, rows = 11, top = Math.max(0, Math.min(sel - 4, list.length - rows));
  c.fillStyle = '#0a0c12'; c.fillRect(0, 34, W, H - 34);
  c.font = `700 12px ${FONT}`; c.fillStyle = '#7a8090'; c.textAlign = 'left';
  c.fillText('TRACK', 20, 48); c.fillText('ARTIST', 330, 48); c.textAlign = 'right'; c.fillText('BPM', 620, 48); c.fillText('KEY', 680, 48); c.fillText('TIME', W - 16, 48);
  for (let r = 0; r < rows && top + r < list.length; r++) {
    const t = list[top + r], y = 60 + r * rh, on = top + r === sel;
    c.fillStyle = on ? '#1f5dff' : r % 2 ? '#0d1018' : '#10131c'; c.fillRect(8, y, W - 16, rh - 3);
    c.fillStyle = on ? '#fff' : '#d2d5de'; c.font = `${on ? 700 : 500} 16px ${FONT}`; c.textAlign = 'left';
    c.fillText(clip(c, t.title, 295), 20, y + 17); c.fillStyle = on ? '#dfe7ff' : '#8b90a0'; c.fillText(clip(c, t.artist, 220), 330, y + 17);
    c.textAlign = 'right'; c.fillText(t.bpm ? t.bpm.toFixed(1) : '--', 620, y + 17); c.fillText(t.key || '--', 680, y + 17); c.fillText(t.dur ? fmtTime(t.dur).slice(0, 5) : '--:--', W - 16, y + 17);
  }
  c.textAlign = 'center'; c.fillStyle = '#5c6170'; c.font = `500 12px ${FONT}`; c.fillText('turn the rotary selector · push or tap a row to load · BACK to close', W / 2, H - 9);
}
function clip(c, s, w) { if (c.measureText(s).width <= w) return s; while (s.length > 1 && c.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; }

export function drawJog(c, S, o) {
  const { s, tr, sr } = o, r = S / 2;
  c.fillStyle = '#000'; c.fillRect(0, 0, S, S);
  c.save(); c.translate(r, r);
  const g = c.createRadialGradient(0, 0, 10, 0, 0, r); g.addColorStop(0, '#141826'); g.addColorStop(1, '#05060a');
  c.fillStyle = g; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill();
  c.strokeStyle = '#20242e'; c.lineWidth = 10; c.beginPath(); c.arc(0, 0, r - 16, 0, 7); c.stroke();
  if (s && s.loaded && tr) {
    const a = (o.pos / sr / 1.8) * Math.PI * 2 - Math.PI / 2;
    // cue point marker and play position marker (one turn = 1.8 s)
    const ca = (s.cue / sr / 1.8) * Math.PI * 2 - Math.PI / 2;
    c.strokeStyle = '#ff9a1f'; c.lineWidth = 10; c.beginPath(); c.arc(0, 0, r - 16, ca - 0.05, ca + 0.05); c.stroke();
    c.strokeStyle = s.slipAct ? '#ff4040' : '#fff'; c.lineWidth = 12; c.lineCap = 'round'; c.beginPath(); c.arc(0, 0, r - 16, a - 0.22, a + 0.22); c.stroke();
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle';
    if (tr.art) {      // cover art in the centre, like the real jog display
      c.save(); c.beginPath(); c.arc(0, 0, r - 34, 0, 7); c.clip();
      const k = Math.max((r - 34) * 2 / tr.art.width, (r - 34) * 2 / tr.art.height), w = tr.art.width * k, h = tr.art.height * k;
      c.drawImage(tr.art, -w / 2, -h / 2, w, h); c.fillStyle = 'rgba(0,0,0,0.45)'; c.fillRect(-r, 28, r * 2, r); c.restore(); c.fillStyle = '#fff';
      c.font = `800 30px ${FONT}`; c.fillText(String(o.n + 1), -58, 62);
    } else { c.font = `800 86px ${FONT}`; c.fillText(String(o.n + 1), 0, -18); }
    c.font = `700 22px ${FONT}`; c.fillStyle = s.master ? '#ff9a1f' : s.sync ? '#4da3ff' : '#8b90a0'; c.fillText(s.master ? 'MASTER' : s.sync ? 'SYNC' : s.vinyl ? 'VINYL' : 'CDJ', 0, 48);
    c.font = `600 18px ${FONT}`; c.fillStyle = '#c9cbd0'; c.fillText(s.bpm.toFixed(1), 0, 78);
    if (s.touch) { c.strokeStyle = '#4da3ff'; c.lineWidth = 4; c.beginPath(); c.arc(0, 0, r - 34, 0, 7); c.stroke(); }
  } else {
    c.fillStyle = '#3a3f4c'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `800 86px ${FONT}`; c.fillText(String(o.n + 1), 0, -6);
  }
  c.restore();
}

export function drawFx(c, W, H, m, names, sel) {
  const fx = m.fx;
  c.fillStyle = '#04060a'; c.fillRect(0, 0, W, H); c.textBaseline = 'middle';
  c.fillStyle = fx.on ? '#4da3ff' : '#9aa3b5'; c.font = `800 30px ${FONT}`; c.textAlign = 'left'; c.fillText(names[fx.type], 12, 26);
  c.textAlign = 'right'; c.fillStyle = '#ff9a1f'; c.font = `700 18px ${FONT}`; c.fillText(sel[fx.sel], W - 12, 24);
  c.textAlign = 'left'; c.fillStyle = '#fff'; c.font = `700 44px ${FONT}`; c.fillText(fx.bpm.toFixed(1), 12, 82);
  c.fillStyle = '#7a8090'; c.font = `600 13px ${FONT}`; c.fillText('BPM  ' + (fx.auto ? 'AUTO' : 'TAP'), 14, 114);
  c.textAlign = 'right'; c.fillStyle = fx.manual ? '#ffe23a' : '#fff'; c.font = `700 44px ${FONT}`; c.fillText(fx.manual && !fx.pct ? '--' : fx.label, W - 12, 82);
  c.fillStyle = '#7a8090'; c.font = `600 13px ${FONT}`; c.fillText(fx.pct ? Math.round(fx.value) + ' %' : Math.round(fx.value) + ' ms', W - 12, 114);
  const n = fx.count, w = (W - 24) / n;
  for (let i = 0; i < n; i++) { c.fillStyle = i === fx.idx && !fx.manual ? '#4da3ff' : '#1a1d26'; c.fillRect(12 + i * w, 136, w - 3, 12); }
  c.textAlign = 'left'; c.font = `700 12px ${FONT}`;
  let x = 12; ['LOW', 'MID', 'HI'].forEach((s, i) => { c.fillStyle = fx.freq[i] ? '#7fe0a0' : '#3a3f4c'; c.fillText(s, x, 166); x += 44; });
  c.textAlign = 'right'; c.fillStyle = fx.quant ? '#ff4a4a' : '#3a3f4c'; c.fillText('QUANTIZE', W - 12, 166);
}

export function drawRmx(c, W, H, r) {
  c.fillStyle = '#080000'; c.fillRect(0, 0, W, H); c.textBaseline = 'middle'; c.textAlign = 'right';
  c.fillStyle = '#ff2a1a'; c.font = `800 62px "Courier New", monospace`; c.fillText(r.bpm.toFixed(1), W - 10, H / 2 - 8);
  c.font = `700 14px ${FONT}`; c.textAlign = 'left'; c.fillStyle = r.auto ? '#ff2a1a' : '#501008'; c.fillText('AUTO', 10, H - 14);
  c.fillStyle = !r.auto ? '#ff2a1a' : '#501008'; c.fillText('TAP', 64, H - 14);
  const b = ((Math.floor(r.beat) % 4) + 4) % 4;
  for (let i = 0; i < 4; i++) { c.fillStyle = i === b ? '#ff2a1a' : '#401008'; c.fillRect(W - 100 + i * 23, H - 20, 18, 9); }
}
