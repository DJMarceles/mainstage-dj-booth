// Page side of the audio engine: AudioContext, worklet node, output routing
// (speakers / headphone cue) and the track preparation worker.
export class BoothAudio {
  constructor() { this.state = null; this.stateTime = 0; this.route = 'master'; this.jobs = new Map(); this.pendingLoads = new Map(); this.jid = 0; this.onError = () => {}; }

  async init() {
    const ctx = this.ctx = new AudioContext({ latencyHint: 'interactive' });
    await ctx.audioWorklet.addModule(new URL('./worklet.js', import.meta.url));
    const node = this.node = new AudioWorkletNode(ctx, 'booth', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [4] });
    node.port.onmessage = (e) => {
      if (e.data.t === 'state') { this.state = e.data; this.stateTime = performance.now(); }
      else if (e.data.t === 'loadResult') {
        const pending = this.pendingLoads.get(e.data.requestId);
        if (pending) {
          this.pendingLoads.delete(e.data.requestId);
          if (e.data.error) pending.reject(new Error(e.data.error));
          else pending.resolve(e.data.applied);
        }
      }
      else if (e.data.t === 'error') this.onError(e.data.msg);
    };
    this.split = ctx.createChannelSplitter(4); node.connect(this.split);
    this.setRoute('master');
    this.worker = new Worker(new URL('./prep-worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = (e) => { const j = this.jobs.get(e.data.id); if (!j) return; this.jobs.delete(e.data.id); e.data.error ? j.rej(new Error(e.data.error)) : j.res(e.data); };
    if (ctx.state !== 'running') await ctx.resume();
    this.sr = ctx.sampleRate;
  }
  get maxChannels() { return this.ctx.destination.maxChannelCount; }

  // master: speakers get the master. phones: you hear the headphone bus.
  // split: left = headphone bus (mono), right = master (mono), for a splitter cable.
  // quad: outputs 1/2 master, 3/4 headphones on a multi channel interface.
  setRoute(mode) {
    const ctx = this.ctx, s = this.split;
    this.route = mode;
    try { s.disconnect(); } catch {}
    if (this.merge) try { this.merge.disconnect(); } catch {}
    const dest = ctx.destination;
    if (mode === 'quad' && dest.maxChannelCount >= 4) {
      dest.channelCount = 4; dest.channelCountMode = 'explicit'; dest.channelInterpretation = 'discrete';
      const m = this.merge = ctx.createChannelMerger(4);
      for (let i = 0; i < 4; i++) s.connect(m, i, i);
      m.connect(dest); return;
    }
    try { dest.channelCount = 2; dest.channelInterpretation = 'speakers'; } catch {}
    const m = this.merge = ctx.createChannelMerger(2);
    if (mode === 'phones') { s.connect(m, 2, 0); s.connect(m, 3, 1); }
    else if (mode === 'split') {
      const a = ctx.createGain(), b = ctx.createGain(); a.gain.value = b.gain.value = 0.5;
      s.connect(a, 2); s.connect(a, 3); s.connect(b, 0); s.connect(b, 1); a.connect(m, 0, 0); b.connect(m, 0, 1);
    } else { s.connect(m, 0, 0); s.connect(m, 1, 1); }
    m.connect(dest);
  }

  send(msg, transfer) { if (this.node) this.node.port.postMessage(msg, transfer || []); }
  loadIfPaused(deck, L, R, meta) {
    const requestId = ++this.jid;
    return new Promise((resolve, reject) => {
      this.pendingLoads.set(requestId, { resolve, reject });
      try {
        this.send({ t: 'load', k: deck >> 2, d: deck & 3, L, R, meta, requestId }, [L.buffer, R.buffer]);
      } catch (error) {
        this.pendingLoads.delete(requestId);
        reject(error);
      }
    });
  }
  prep(req, transfer) {
    return new Promise((res, rej) => { const id = ++this.jid; this.jobs.set(id, { res, rej }); this.worker.postMessage({ ...req, id, sr: this.sr }, transfer || []); });
  }
  // Decode a user file. Uses the callback form (older Safari rejects without an
  // error object) and retries without the ID3 tag / leading junk, which trips
  // some decoders on mp3 files with large embedded artwork.
  async decode(file) {
    const ab = await file.arrayBuffer();
    if (!ab.byteLength) throw new Error('het bestand is leeg (0 bytes). Staat het in de cloud en is het nog niet gedownload?');
    const tryDecode = (data) => new Promise((res, rej) => {
      const pr = this.ctx.decodeAudioData(data, res, (e) => rej(e || new Error('de browser kan dit formaat niet decoderen')));
      if (pr && pr.catch) pr.catch((e) => rej(e || new Error('de browser kan dit formaat niet decoderen')));
    });
    let buf;
    try { buf = await tryDecode(ab.slice(0)); } catch (first) {
      const start = audioStart(new Uint8Array(ab));
      if (start <= 0) throw first;
      try { buf = await tryDecode(ab.slice(start)); } catch { throw first; }
    }
    if (!buf.length) throw new Error('er zit geen audio in dit bestand');
    const L = new Float32Array(buf.length), R = new Float32Array(buf.length);
    buf.copyFromChannel(L, 0); buf.copyFromChannel(R, buf.numberOfChannels > 1 ? 1 : 0);
    return { L, R, dur: buf.duration };
  }
}

// offset of the first MPEG audio frame: skips an ID3v2 tag and any junk before the sync word
function audioStart(u) {
  let p = 0;
  if (u[0] === 0x49 && u[1] === 0x44 && u[2] === 0x33) p = 10 + ((u[6] & 127) << 21 | (u[7] & 127) << 14 | (u[8] & 127) << 7 | (u[9] & 127));
  const end = Math.min(u.length - 4, p + 262144);
  for (let i = p; i < end; i++) if (u[i] === 0xff && (u[i + 1] & 0xe0) === 0xe0 && (u[i + 1] & 0x06) !== 0 && (u[i + 2] & 0xf0) !== 0xf0) return i;
  return p;
}
