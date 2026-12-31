// Reads title, artist and embedded cover art from a music file, in the
// browser, without uploading anything: ID3v2.2/2.3/2.4 (mp3) and FLAC.
const dec = (enc) => new TextDecoder(enc);
function text(u, enc) {
  if (!u.length) return '';
  let s;
  if (enc === 1) s = dec(u[0] === 0xfe && u[1] === 0xff ? 'utf-16be' : 'utf-16le').decode(u[0] === 0xff || u[0] === 0xfe ? u.subarray(2) : u);
  else if (enc === 2) s = dec('utf-16be').decode(u); else if (enc === 3) s = dec('utf-8').decode(u); else s = dec('iso-8859-1').decode(u);
  return s.replace(/\0+$/, '').split('\0')[0].trim();
}
const endOfString = (u, p, enc) => { if (enc === 1 || enc === 2) { while (p + 1 < u.length && (u[p] || u[p + 1])) p += 2; return p + 2; } while (p < u.length && u[p]) p++; return p + 1; };
const sync = (u, p) => (u[p] & 127) << 21 | (u[p + 1] & 127) << 14 | (u[p + 2] & 127) << 7 | (u[p + 3] & 127);
const be32 = (u, p) => (u[p] << 24 | u[p + 1] << 16 | u[p + 2] << 8 | u[p + 3]) >>> 0;

function id3(u) {
  const out = {}, ver = u[3], end = Math.min(u.length, 10 + sync(u, 6));
  let p = 10;
  if (u[5] & 0x40) p += ver === 4 ? sync(u, p) : be32(u, p) + 4;       // extended header
  while (p + (ver === 2 ? 6 : 10) < end) {
    let id, size, hs;
    if (ver === 2) { id = String.fromCharCode(u[p], u[p + 1], u[p + 2]); size = u[p + 3] << 16 | u[p + 4] << 8 | u[p + 5]; hs = 6; }
    else { id = String.fromCharCode(u[p], u[p + 1], u[p + 2], u[p + 3]); size = ver === 4 ? sync(u, p + 4) : be32(u, p + 4); hs = 10; }
    if (!size || !/^[A-Z0-9]+$/.test(id) || p + hs + size > end) break;
    const f = u.subarray(p + hs, p + hs + size), enc = f[0];
    if (id === 'TIT2' || id === 'TT2') out.title = text(f.subarray(1), enc);
    else if (id === 'TPE1' || id === 'TP1') out.artist = text(f.subarray(1), enc);
    else if ((id === 'APIC' || id === 'PIC') && !out.art) {
      let q = 1, mime;
      if (id === 'PIC') { mime = 'image/' + String.fromCharCode(f[1], f[2], f[3]).toLowerCase().replace('jpg', 'jpeg'); q = 4; }
      else { const e = endOfString(f, 1, 0); mime = text(f.subarray(1, e), 0) || 'image/jpeg'; q = e; }
      q = endOfString(f, q + 1, enc);                                    // picture type byte, then the description
      if (q < f.length) out.art = new Blob([f.slice(q)], { type: mime.includes('/') ? mime : 'image/' + mime });
    }
    p += hs + size;
  }
  return out;
}

function flac(u) {
  const out = {}; let p = 4;
  while (p + 4 < u.length) {
    const last = u[p] & 0x80, type = u[p] & 0x7f, len = u[p + 1] << 16 | u[p + 2] << 8 | u[p + 3]; p += 4;
    if (type === 4) {            // vorbis comment
      let q = p + 4 + (u[p] | u[p + 1] << 8 | u[p + 2] << 16 | u[p + 3] << 24); const n = u[q] | u[q + 1] << 8; q += 4;
      for (let i = 0; i < n && q + 4 <= p + len; i++) { const l = u[q] | u[q + 1] << 8 | u[q + 2] << 16 | u[q + 3] << 24; const s = dec('utf-8').decode(u.subarray(q + 4, q + 4 + l)), k = s.indexOf('='); const key = s.slice(0, k).toUpperCase(); if (key === 'TITLE') out.title = s.slice(k + 1); else if (key === 'ARTIST') out.artist = s.slice(k + 1); q += 4 + l; }
    } else if (type === 6 && !out.art) {
      let q = p + 4; const ml = be32(u, q); const mime = text(u.subarray(q + 4, q + 4 + ml), 0); q += 4 + ml; q += 4 + be32(u, q) + 16; const dl = be32(u, q);
      out.art = new Blob([u.slice(q + 4, q + 4 + dl)], { type: mime || 'image/jpeg' });
    }
    p += len; if (last) break;
  }
  return out;
}

export async function readTags(file) {
  try {
    const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    let out = {};
    if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) out = id3(new Uint8Array(await file.slice(0, 10 + sync(head, 6)).arrayBuffer()));
    else if (head[0] === 0x66 && head[1] === 0x4c && head[2] === 0x61 && head[3] === 0x43) out = flac(new Uint8Array(await file.slice(0, 8 * 1048576).arrayBuffer()));
    if (out.art) { try { out.art = await createImageBitmap(out.art); } catch { out.art = null; } }
    return out;
  } catch { return {}; }
}
