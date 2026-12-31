// Booth assembly: scene, devices, camera, UI and the wiring between the 3D
// controls and the audio engine.
import * as THREE from 'three';
import { OrbitControls } from '../vendor/OrbitControls.js';
import { EffectComposer } from '../vendor/pp/EffectComposer.js';
import { RenderPass } from '../vendor/pp/RenderPass.js';
import { UnrealBloomPass } from '../vendor/pp/UnrealBloomPass.js';
import { GradePass } from './grade.js';
import { bus, controls, setPrefix, GEO, MAT } from './scene/parts.js';
import { Interact } from './scene/interact.js';
import { setupVR } from './vr.js';
import { makeBatch } from './batch.js';
import { buildCDJ } from './scene/cdj.js';
import { buildMixer } from './scene/mixer.js';
import { buildRMX } from './scene/rmx.js';
import { buildTT } from './scene/turntable.js';
import { stageEnvironment } from './scene/environment.js';
import { buildStage, WORK } from './scene/stage.js';
import { buildDJs } from './scene/dj.js';
import { BoothAudio } from './audio.js';
import { TRACKS, keyName } from './dsp/synth.js';
import { drawDeck, drawJog, drawFx, drawRmx, renderOverview } from './displays.js';
import { mountFirstTrackAssistant } from './first-track-assistant.js';
import { recommendTracks } from './smart-track-match.js';
import { mixDeck, mountMixAssistant } from './mix-assistant.js';
import { readTags } from './tags.js';

const $ = (s) => document.querySelector(s);
const canvas = $('#gl');
canvas.addEventListener('pointerdown', () => canvas.focus({ preventScroll: true }));
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
// the gear only moves when you touch it: the shadow map is redrawn on demand instead of every frame
renderer.shadowMap.autoUpdate = false; let shadowDirty = 10;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x03040a); scene.fog = new THREE.Fog(0x03040a, 900, 4200);
scene.environment = stageEnvironment(renderer); scene.environmentIntensity = 0.42;
const camera = new THREE.PerspectiveCamera(42, 1, 1, 6000);
const orbit = new OrbitControls(camera, canvas);
orbit.enableDamping = true; orbit.dampingFactor = 0.12; orbit.minDistance = 14; orbit.maxDistance = 900; orbit.maxPolarAngle = 2.0; orbit.zoomSpeed = 0.7;

// booth lighting: one shadow-casting work light above the DJ, cool rim from the stage side
const key = new THREE.DirectionalLight(0xfff0dc, 2.3); key.target.position.set(0, 8, -6); key.position.copy(key.target.position).add(WORK); scene.add(key, key.target);
key.castShadow = true; key.shadow.mapSize.set(4096, 4096); key.shadow.bias = -0.0004; key.shadow.normalBias = 0.05; key.shadow.radius = 3;
Object.assign(key.shadow.camera, { left: -112, right: 112, top: 62, bottom: -62, near: 60, far: 330 }); key.shadow.camera.updateProjectionMatrix();
const fill = new THREE.DirectionalLight(0x6f8cff, 0.7); fill.position.set(90, 60, -80); scene.add(fill);
const RIM = new THREE.Color(0xff5ad0), FILL = new THREE.Color(0x6f8cff);
const rim = new THREE.DirectionalLight(0xff5ad0, 0.35); rim.position.set(-120, 40, -90); scene.add(rim);
scene.add(new THREE.HemisphereLight(0x8fa4ff, 0x101018, 0.25));

// post: bloom makes LEDs and screens glow like they do in a dark booth
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }));
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.32, 0.55, 0.92); composer.addPass(bloom);
composer.addPass(new GradePass());      // tone mapping and colour grade
const QUAL = new URLSearchParams(location.search).get('q');      // ?q=high locks full quality, ?q=low starts light
let usePost = QUAL !== 'low';
let inVR = false;                    // the optional VR mode (src/vr.js); false on the normal website

// ---- booths. Booth A is the standard set: 1 2 [mixer] 3 4 with the remix station raised behind the mixer.
// Booth B (face-to-face only) is a second complete set across the stage, turned to face booth A.
const DECK_X = [-71.4, -37.7, 37.7, 71.4];
const LAYOUT = { std: DECK_X, 4: DECK_X, 3: [-71.4, -37.7, 37.7, null], 2: [-37.7, 37.7, null, null], f2f: DECK_X };   // null = player not on the table
const frameA = new THREE.Group(), frameB = new THREE.Group(); scene.add(frameA, frameB);
frameB.visible = false;
// Face to face: both booths stand sideways to the crowd, left and right on the stage, the DJs looking at each other.
const F2F = { z: -40, x: 41 };        // x: half the distance between the booths, their backs nearly touching
function buildBooth(k, frame) {
  setPrefix(k ? 'b.' : '');
  const decks = DECK_X.map((x, n) => { const d = buildCDJ(n, k); d.group.position.set(x, 11, 0); frame.add(d.group); return d; });
  const mixer = buildMixer(); mixer.group.position.set(0, 10.8, 0.25); frame.add(mixer.group);
  const rmx = buildRMX(); rmx.group.position.set(0, 17.5, -32.5); rmx.group.rotation.x = 0.42; frame.add(rmx.group);
  setPrefix('');
  if (k) {      // booth A's table is part of the stage; booth B brings its own
    const table = new THREE.Mesh(GEO.box, new THREE.MeshStandardMaterial({ color: 0x08080a, roughness: 0.7, metalness: 0.3 })); table.scale.set(196, 5, 66); table.position.set(0, -2.5, -4); table.receiveShadow = true;
    const legs = new THREE.Mesh(GEO.box, MAT.dark); legs.scale.set(196, 96, 3); legs.position.set(0, -52, -36);
    const stand = new THREE.Mesh(GEO.box, MAT.dark); stand.scale.set(30, 9, 10); stand.position.set(0, 4.5, -30); stand.castShadow = true;
    frame.add(table, legs, stand, stage.makeFront());
  }
  return { decks, mixer, rmx, frame };
}
const stage = buildStage(scene); frameA.add(stage.furniture);          // booth A's table and LED front move with the booth
const booths = [buildBooth(0, frameA), null];
const decks = [...booths[0].decks];                  // all players that exist; booth B's are appended when it is built
const djs = buildDJs(scene, [frameA, frameB]); stage.stand([frameA, frameB], djs);
const batch = makeBatch(scene);                      // draws the small parts of both booths together
scene.matrixWorldAutoUpdate = false;                 // the frame loop does this once, before the batch reads the positions
let setup = 'std', viewBooth = 0;

// ---- camera views (booth-local for the equipment views, so they also work for booth B)
const STATIC = { booth: [[0, 70, 112], [0, 10, -40]], mixer: [[0, 76, 40], [0, 10, -2]], rmx: [[0, 46, -6], [0, 18, -32]], top: [[0, 200, 6], [0, 0, -4]], crowd: [[0, 12, -310], [0, 45, 30]], dj: [[0, 78, -135], [0, 52, 45]] };
function viewDef(name) {
  const b = setup === 'f2f' && viewBooth === 1 && booths[1] ? 1 : 0, m = /^d(\d)$/.exec(name);
  let v = name === 'dj' && setup === 'f2f' ? [[0, 95, -270], [0, 45, F2F.z]] : STATIC[name];
  if (m) { const gi = b * 4 + +m[1]; if (!slotOn(gi)) return null; const x = booths[b].decks[+m[1]].group.position.x; v = [[x, 74, 46], [x, 11, -5]]; }
  if (!v) return null;
  const p = new THREE.Vector3(...v[0]), t = new THREE.Vector3(...v[1]);
  if (name !== 'crowd' && name !== 'dj') { const f = booths[b].frame; f.updateMatrixWorld(); f.localToWorld(p); f.localToWorld(t); }      // equipment views are booth-local
  return [p, t];
}
let fly = null, focus = 0;
let cameraPreset = 'booth';
orbit.addEventListener('start', () => { cameraPreset = null; fly = null; });
function setView(full, instant) {
  if (inVR) return;                  // in VR you look around with your head
  const isB = full.startsWith('b:'), name = isB ? full.slice(2) : full;
  if (name !== 'crowd' && name !== 'dj') viewBooth = isB && setup === 'f2f' ? 1 : 0;
  const v = viewDef(name); if (!v) return;
  if (/^d[0-3]$/.test(name)) focus = viewBooth * 4 + Number(name[1]);
  else if (name !== 'crowd' && name !== 'dj' && (focus >> 2) !== viewBooth) focus = viewBooth * 4;
  document.querySelectorAll('.view').forEach((button) => {
    const selected = button.dataset.view === full;
    button.classList.toggle('on', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  cameraPreset = full;
  const [p1, t1] = v;
  if (innerWidth < innerHeight) p1.sub(t1).multiplyScalar(name === 'booth' || name === 'top' ? 2.3 : 1.25).add(t1);   // portrait: step back
  if (instant) { fly = null; camera.position.copy(p1); orbit.target.copy(t1); orbit.update(); return; }
  fly = { p0: camera.position.clone(), t0: orbit.target.clone(), p1, t1, k: 0 };
}
$('.bar').addEventListener('click', (e) => { const b = e.target.closest('.view'); if (b) setView(b.dataset.view); });
setView('booth', true);

// ---- audio + library
const audio = new BoothAudio();
const lib = TRACKS.map((t, i) => ({ title: t.title, artist: t.artist, bpm: t.bpm, key: keyName(t.root), dur: 64 * 4 * 60 / t.bpm + 1.5, kind: 'synth', idx: i }));
const ui = [0, 1, 2, 3, 4, 5, 6, 7].map(() => ({ browse: false, sel: 0, remain: true, del: false, loading: false, tr: null, mem: [], rpm: 33 }));
let powered = false, pickDeck = -1;
// default cover for tracks without embedded artwork: the artist logo
let logoArt = null;
{ const im = new Image(); im.onload = () => { logoArt = im; for (const u of ui) if (u.tr && !u.tr.art) u.tr.art = im; }; im.src = 'assets/icon-512.png'; }
const drop = $('#drop'), file = $('#file');

let statusTimer;
function loadStatus(text) {
  $('#loadStatus').textContent = text;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { $('#loadStatus').textContent = ''; }, 5500);
}
function deckLabel(index) {
  const booth = setup === 'f2f' ? (index >= 4 ? 'Booth B · ' : 'Booth A · ') : '';
  return booth + 'Deck ' + ((index & 3) + 1);
}
function loadTrack(d, li, automatic = false) {
  if (!powered || !ui[d] || !slotOn(d)) return;
  if (deckState(d)?.playing) {
    if (!automatic) loadStatus(deckLabel(d) + ' speelt. Pauzeer het deck om een andere track te laden.');
    return;
  }
  const u = ui[d], track = lib[((li % lib.length) + lib.length) % lib.length];
  if (!track || (automatic && (u.loading || u.tr))) return;
  u.request = { track, automatic };
  u.sel = lib.indexOf(track);
  u.browse = false;
  if (!automatic) loadStatus(deckLabel(d) + ' · ' + track.title + ' laden…');
  if (!u.loading) u.loadJob = runDeckLoads(d, u);
  return u.loadJob;
}

async function prepareTrack(t) {
  let res;
  if (t.kind === 'synth') res = await audio.prep({ kind: 'synth', track: t.idx });
  else {
    if (t.kind === 'url' && !t.file) {          // a track that ships with the site: download it once
      const r = await fetch(t.url); if (!r.ok) throw new Error('downloaden mislukt (' + r.status + ')');
      t.file = new File([await r.blob()], t.name, { type: r.headers.get('content-type') || '' });
    }
    if (!t.tagged) { t.tagged = true; const tg = await readTags(t.file); if (tg.title) t.title = tg.title; if (tg.artist) t.artist = tg.artist; t.art = tg.art || null; }
    const { L, R } = await audio.decode(t.file); res = await audio.prep({ kind: 'pcm', L, R }, [L.buffer, R.buffer]);
  }
  return res;
}

async function runDeckLoads(d, u) {
  u.loading = true;
  // Coalesce successive choices while a decoder is working on this deck.
  while (u.request) {
    const request = u.request, t = request.track;
    try {
      const res = await prepareTrack(t);
      if (u.request !== request || !slotOn(d)) continue;
      t.bpm = res.bpm; t.firstBeat = res.firstBeat; t.dur = res.L.length / audio.sr; if (res.key) t.key = res.key;
      const li = lib.indexOf(t);
      const applied = await audio.loadIfPaused(d, res.L, res.R, { bpm: t.bpm, firstBeat: t.firstBeat, beats: res.beats, id: li, gain: res.gain || 1 });
      if (!applied) {
        if (!request.automatic && slotOn(d)) loadStatus(deckLabel(d) + ' speelt. Pauzeer het deck om de track te laden.');
        continue;
      }
      u.tr = { libraryTrack: t, title: t.title, artist: t.artist, bpm: t.bpm, key: t.key, firstBeat: t.firstBeat, beats: res.beats, dynamic: !!res.dynamic, wave: res.wave, ov: renderOverview(res.wave), li, art: t.art || logoArt };
      u.mem = [];
      if (!request.automatic && u.request === request) loadStatus(deckLabel(d) + ' · ' + t.title + ' staat klaar.');
      renderLib();
    } catch (err) {
      if (u.request !== request || !slotOn(d)) continue;
      reportLoadError(t, err);
    } finally {
      if (u.request === request) u.request = null;
    }
  }
  u.loading = false;
}

function reportLoadError(t, err) {
  const why = (err && (err.message || err.name)) || String(err) || 'onbekende fout';
  const size = t.file ? ` (${(t.file.size / 1048576).toFixed(1)} MB, ${t.file.type || 'onbekend type'})` : '';
  const hint = /alloc|memory|out of/i.test(why) ? '\nHet bestand is te groot voor het geheugen van deze browser. Probeer een losse track in plaats van een lange mix, of een desktopbrowser.'
    : /decod|format|EncodingError/i.test(why) ? '\nDe browser kan dit bestand niet lezen. Beveiligde (DRM) bestanden uit Apple Music of streamingdiensten werken niet. Probeer het bestand opnieuw te exporteren als mp3 of wav.' : '';
  showErr(`Kon "${t.title}"${size} niet laden: ${why}${hint}`);
}

// ---- control bus -> engine (a few controls are handled on the page).
// Ids of booth B carry the prefix 'b.'; d is the player number over both booths (0-3 booth A, 4-7 booth B).
const split = (id) => { const k = id.startsWith('b.') ? 1 : 0; if (k) id = id.slice(2); const tt = /^t\d\./.test(id); return [k, tt ? 'd' + id.slice(1) : id, tt]; };
// a control on a device that is not on the table (a replaced or removed player) must not reach the engine
const offTable = (fid) => { const c = controls.get(fid); if (!c || !c.dev) return false; for (let o = c.dev.group; o; o = o.parent) if (!o.visible) return true; return false; };
const deckOf = (id) => (id[0] === 'd' ? +id[1] : -1);
const deckState = (d) => (audio.state && audio.state.d[d]) || null;
bus.btn = (fid, down, shift) => {
  shadowDirty = 8;
  if (offTable(fid)) return;
  let [k, id, tt] = split(fid);
  const dl = deckOf(id), d = dl < 0 ? -1 : k * 4 + dl, name = id.slice(id.indexOf('.') + 1);
  if (tt && (name === 's33' || name === 's45')) {      // 45 rpm on a 33 rpm record
    if (down) { ui[d].rpm = name === 's45' ? 45 : 33; audio.send({ t: 'set', k, id: `d${dl}.mul`, v: ui[d].rpm === 45 ? 45 / (100 / 3) : 1 }); }
    return;
  }
  if (d >= 0) {
    focus = d; const u = ui[d], s = deckState(d);
    switch (name) {
      case 'browse': case 'playlist': if (down) u.browse = !u.browse; return;
      case 'source': if (down) { pickDeck = d; file.click(); } return;
      case 'mem': if (down && s && s.loaded && !u.mem.some((m) => Math.abs(m - s.cue) < 64)) { u.mem.push(s.cue); u.mem.sort((a, b) => a - b); } return;
      case 'memDel': if (down && s) u.mem = u.mem.filter((m) => Math.abs(m - s.cue) > 64); return;
      case 'callF': case 'callB': if (down && s && u.mem.length) {
        const fwd = name === 'callF', c = fwd ? u.mem.find((m) => m > s.cue + 64) : [...u.mem].reverse().find((m) => m < s.cue - 64);
        if (c !== undefined) audio.send({ t: 'cueTo', k, d: dl, pos: c });
      } return;
      case 'back': if (down) u.browse = false; return;
      case 'time': if (down) u.remain = !u.remain; return;
      case 'del': if (down) u.del = !u.del; return;
      case 'rotPush': if (down) { if (u.browse) loadTrack(d, u.sel); else u.browse = true; } return;
      case 'trackF': if (down) loadTrack(d, (u.tr ? u.tr.li : -1) + 1); return;
      case 'trackB': if (down) { if (s && s.loaded && s.pos > audio.sr) audio.send({ t: 'seek', k, d: dl, pos: s.cue < s.pos - audio.sr ? s.cue : 0 }); else loadTrack(d, (u.tr ? u.tr.li : 1) - 1); } return;
    }
    if (name.startsWith('hot') && down && u.del) { u.del = false; shift = true; }
  }
  if (id.startsWith('m.sel')) { const v = [0, 1, 2, 3, -1, 4, 5, 6][+id[5]]; if (down && v >= 0) audio.send({ t: 'set', k, id: 'm.fxSel', v }); return; }
  if (id.endsWith('.cueB')) id = id.slice(0, -1); else if (id === 'm.masterCueB') id = 'm.masterCue';
  audio.send({ t: 'btn', k, id, down, shift: !!shift });
};
bus.set = (fid, v) => {
  shadowDirty = 8;
  if (offTable(fid)) return;
  const [k, id, tt] = split(fid);
  if (tt && id.endsWith('.needle')) { const dl = deckOf(id), s = deckState(k * 4 + dl); focus = k * 4 + dl; if (s && s.loaded) audio.send({ t: 'seek', k, d: dl, pos: v * s.len }); return; }      // needle drop
  if (id === 'm.xpadStrip') { audio.send({ t: 'btn', k, id: 'm.xpad' + Math.max(0, v), down: v >= 0 }); return; }
  if (id.endsWith('.dir')) v = [2, 0, 1][v];            // lever positions: SLIP REV, FWD, REV
  audio.send({ t: 'set', k, id, v });
};
bus.enc = (fid, delta) => {
  shadowDirty = 8;
  const [k, id] = split(fid), dl = deckOf(id);
  if (dl >= 0) { const d = k * 4 + dl, u = ui[d]; focus = d; if (!u.browse) { u.browse = true; return; } u.sel = Math.min(lib.length - 1, Math.max(0, u.sel + delta)); return; }
  audio.send({ t: 'enc', k, id, delta });
};
bus.jog = (d, da, dt, kind) => { focus = d; shadowDirty = 4; audio.send({ t: 'jog', k: d >> 2, d: d & 3, da, dt, kind }); };
bus.screen = (fid, u, v, phase) => {
  const [k, id] = split(fid), dl = deckOf(id), d = k * 4 + dl, st = ui[d], s = deckState(d); focus = d;
  if (phase === 'up') return;
  const px = u * 800, py = v * 480;
  if (st.browse) {
    if (phase !== 'down' || py < 60) return;
    const top = Math.max(0, Math.min(st.sel - 4, lib.length - 11)), row = top + Math.floor((py - 60) / 36);
    if (row < lib.length) { if (row === st.sel) loadTrack(d, row); else st.sel = row; }
  } else if (phase === 'down' && py > 350 && py < 425 && px < 260) { st.remain = !st.remain;      // touch the time read-out
  } else if (s && s.loaded && py > 276 && py < 344 && !s.playing) {
    audio.send({ t: 'seek', k, d: dl, pos: Math.min(1, Math.max(0, (px - 28) / 744)) * s.len });     // needle search (paused only)
  }
};

// ---- DJ set-up: standard, 2 / 3 / 4 players, or two complete booths face to face
const tts = [], kind = ['cdj', 'cdj', 'cdj', 'cdj', 'cdj', 'cdj', 'cdj', 'cdj'];      // per player slot over both booths
const OUTER = { std: [0, 3], 4: [0, 3], f2f: [0, 3], 3: [0, 2], 2: [0, 1] };             // the outer players of each set-up
const slotOn = (gi) => (gi > 3 ? frameB.visible && !!booths[1] : LAYOUT[setup][gi] !== null);
const onTable = (dk) => slotOn(dk.gi);
const pushDev = (dev) => { for (const c of controls.values()) if (c.dev === dev && (c.type === 'knob' || c.type === 'fader') && !c.id.endsWith('.needle')) bus.set(c.id, c.steps ? Math.round(c.value * (c.steps - 1)) : c.value); };
const pushControls = (pfx) => { for (const c of controls.values()) if ((c.type === 'knob' || c.type === 'fader') && !c.id.endsWith('.needle') && c.id.startsWith('b.') === (pfx === 'b.')) bus.set(c.id, c.steps ? Math.round(c.value * (c.steps - 1)) : c.value); };
async function fillDecks() {          // give every player on the table a track: own tracks first, then the demo tracks
  await shipped;
  const order = [...lib.map((t, i) => (t.kind === 'url' ? i : -1)).filter((i) => i >= 0), ...lib.map((t, i) => (t.kind === 'synth' ? i : -1)).filter((i) => i >= 0)];
  for (const dk of decks) { if (!onTable(dk) || ui[dk.gi].tr || ui[dk.gi].loading) continue; const used = ui.flatMap((u) => [u.tr?.li, lib.indexOf(u.request?.track)]), li = order.find((i) => !used.includes(i)) ?? order[dk.gi % order.length]; await loadTrack(dk.gi, li, true); }
}
function applySetup(s) {
  setup = LAYOUT[s] ? s : 'std';
  const f2f = setup === 'f2f', pos = LAYOUT[setup];
  if (f2f && !booths[1]) { booths[1] = buildBooth(1, frameB); decks.push(...booths[1].decks); if (powered) pushControls('b.'); }
  frameB.visible = f2f;
  // every slot: on the table or not, and a CDJ or (for the outer ones, if chosen) a turntable
  const wantTT = $('#outer').value === 'tt';
  for (const dk of decks) {
    const gi = dk.gi, n = dk.n, on = slotOn(gi), x = dk.booth ? DECK_X[n] : pos[n], isTT = on && wantTT && OUTER[setup].includes(n);
    if (isTT && !tts[gi]) { setPrefix(dk.booth ? 'b.' : ''); tts[gi] = buildTT(n, dk.booth); setPrefix(''); tts[gi].group.position.y = 11; booths[dk.booth].frame.add(tts[gi].group); }
    if (on) dk.group.position.x = x;
    dk.group.visible = on && !isTT;
    if (tts[gi]) { tts[gi].group.visible = isTT; if (isTT) tts[gi].group.position.x = x + Math.sign(x) * 1.4; }      // a turntable is a little wider
    const was = kind[gi]; kind[gi] = isTT ? 'tt' : 'cdj';
    if (powered && on && was !== kind[gi]) { audio.send({ t: 'mode', k: gi >> 2, d: gi & 3, tt: isTT }); ui[gi].rpm = 33; pushDev(isTT ? tts[gi].dev : dk.dev); }
  }
  if (!slotOn(focus)) focus = 0;
  if (!f2f) viewBooth = 0;
  // standard: booth A in the middle facing the crowd. Face to face: A on the left, B on the right, both side-on.
  frameA.position.set(f2f ? -F2F.x : 0, 0, f2f ? F2F.z : 0); frameA.rotation.y = f2f ? -Math.PI / 2 : 0;
  frameB.position.set(F2F.x, 0, F2F.z); frameB.rotation.y = Math.PI / 2;
  document.querySelectorAll('.view').forEach((b) => { const m = /^d(\d)$/.exec(b.dataset.view); if (m) b.hidden = pos[+m[1]] === null; });
  document.querySelectorAll('.f2f').forEach((el) => { el.hidden = !f2f; });         // second row of view buttons for booth B
  // two booths are twice the work: render at a lower resolution in this set-up
  if (tier === 0 && !inVR) renderer.setPixelRatio(Math.min(devicePixelRatio, f2f ? 1.25 : 2));
  resize();                                   // the menu bar may have changed height
  shadowDirty = 10;
  // the work light and its shadow cover both booths when there are two
  key.position.set(-55, 170, f2f ? 85 + F2F.z : 85); key.target.position.set(0, 8, f2f ? F2F.z : -6);
  Object.assign(key.shadow.camera, f2f ? { left: -160, right: 160, top: 150, bottom: -150, far: 520 } : { left: -112, right: 112, top: 62, bottom: -62, far: 330 }); key.shadow.camera.updateProjectionMatrix();
  if (!inVR) batch.bake([frameA, frameB]);
  djs.set($('#dj').value, f2f); stage.setCrowd($('#crowd').value === 'boiler', f2f);
  if (powered) {
    audio.send({ t: 'rig', booths: f2f ? 2 : 1 });
    for (const dk of decks) if (!slotOn(dk.gi)) audio.send({ t: 'stop', k: dk.booth, d: dk.n });      // players taken off the table fall silent
    fillDecks();
  }
  setView('booth');
}

const tip = $('#tip');
const interact = new Interact(renderer, camera, orbit, tip);

// ---- VR (optional): the button only appears on a device that can do it, and only after POWER ON
const bVR = $('#bVR'), vrKeep = {};
const vr = setupVR({
  renderer, scene, camera, interact,
  onEnter() {
    // one booth, and a light picture: a headset draws everything twice at 72+ frames a second
    Object.assign(vrKeep, { setup, crowd: crowdSel.value, post: usePost, fogN: scene.fog.near, fogF: scene.fog.far });
    mixAssistant.dismiss(false);
    inVR = true; fly = null; orbit.enabled = false; batch.clear(); stage.cull(null); scene.matrixWorldAutoUpdate = true;       // VR makes its own batch (src/vr.js)
    if (setup === 'f2f') { applySetup('std'); renderLib(); }
    stage.setCrowd(false, false); stage.setCrowdSize(110, 260); stage.hop = 0.3;      // a hopping crowd that fills your view makes the booth seem to move
    key.castShadow = false; scene.fog.near /= 100; scene.fog.far /= 100;
    setPanel(null); bVR.classList.add('on');
  },
  onExit() {
    inVR = false; orbit.enabled = true; scene.matrixWorldAutoUpdate = false; bVR.classList.remove('on');
    key.castShadow = true; shadowDirty = 10; scene.fog.near = vrKeep.fogN; scene.fog.far = vrKeep.fogF;
    stage.setCrowdSize(undefined, tier >= 2 ? 400 : undefined); stage.hop = 1;
    applySetup(vrKeep.setup); renderLib(); setView('booth', true);
  },
});
bVR.onclick = () => { if (vr.active) return; vr.enter().catch((err) => showErr('VR starten mislukt: ' + (err.message || err))); };
const showVR = () => { bVR.hidden = !(vr.supported && powered); };
vr.onSupported = showVR;

// ---- library panel
// Optional recommendation panel, separate from the full library.
function renderTrackMatches(force = false) {
  const panel = $('#trackMatch'), results = $('#trackMatchResults'), status = $('#trackMatchStatus');
  if (!panel.open || !$('#lib').classList.contains('open')) { renderTrackMatches.key = null; return; }
  const reference = ui[focus]?.tr?.libraryTrack;
  const targets = decks.filter(dk => onTable(dk) && dk.gi !== focus && dk.booth === (focus >> 2));
  const blocked = dk => !powered || !audio.state || !!deckState(dk.gi)?.playing || !!ui[dk.gi]?.loading;
  const key = JSON.stringify([focus,lib.indexOf(reference),reference?.bpm,targets.map(dk=>[dk.gi,blocked(dk)])]);
  if (!force && renderTrackMatches.key === key) return;
  renderTrackMatches.key = key;
  const previous = results.contains(document.activeElement) ? document.activeElement.dataset : null;
  results.replaceChildren();
  if (!reference || !Number.isFinite(reference.bpm) || reference.bpm <= 0) {
    status.textContent = 'Kies een deck met een geladen track en bekende BPM.';
    return;
  }
  const matches = recommendTracks(reference,lib);
  const unknown = lib.filter(t=>t!==reference && !(Number.isFinite(t.bpm)&&t.bpm>0)).length;
  status.textContent = deckLabel(focus) + ': ' + reference.title + ' · ' + reference.bpm.toFixed(1) + ' BPM (origineel tempo). ' + (unknown ? unknown + ' track(s) zonder BPM staan alleen in de gewone lijst. ' : '') + (matches.length ? '' : 'Geen passende kandidaten met bekende BPM.');
  for (const {track,index,adjustment} of matches) {
    const row = document.createElement('div'); row.className = 'trk';
    const title = document.createElement('b'); title.textContent = track.title;
    const meta = document.createElement('small');
    const pct = Math.abs(adjustment) < .05 ? '0,0' : (adjustment>0?'+':'')+adjustment.toFixed(1).replace('.',',');
    meta.textContent = track.bpm.toFixed(1) + ' BPM · ' + pct + '% · ' + (Math.abs(adjustment)<=3?'klein tempoverschil':Math.abs(adjustment)<=6?'groter tempoverschil':'grote tempoaanpassing');
    const buttons = document.createElement('div'); buttons.className = 'ld';
    for (const dk of targets) {
      const button = document.createElement('button'); button.type = 'button';
      button.textContent = (dk.booth?'B':'')+(dk.n+1);
      button.title = 'Laad '+track.title+' op '+deckLabel(dk.gi);
      button.setAttribute('aria-label',button.title);
      button.dataset.track = index; button.dataset.deck = dk.gi;
      button.disabled = blocked(dk);
      button.onclick = () => {
        if (dk.gi === focus || dk.booth !== (focus >> 2) || !slotOn(dk.gi) || blocked(dk)) return;
        const currentIndex = lib.indexOf(track);
        if (currentIndex >= 0) loadTrack(dk.gi,currentIndex);
      };
      buttons.append(button);
    }
    row.append(title,buttons,meta); results.append(row);
  }
  if (previous?.track !== undefined) {
    const button = [...results.querySelectorAll('button')].find(b=>b.dataset.track===previous.track && b.dataset.deck===previous.deck);
    if (button && !button.disabled) button.focus({preventScroll:true});
  }
}
$('#trackMatch').addEventListener('toggle',()=>renderTrackMatches(true));
function renderLib() {
  const el = $('#list'), uploads = $('.upl');
  const previous = el.contains(document.activeElement) ? document.activeElement.dataset : null;
  const visibleDecks = decks.filter(onTable);
  const shape = visibleDecks.map(dk => dk.gi).join(',');
  if (uploads.dataset.shape !== shape) {
    uploads.querySelectorAll('button').forEach(button => button.remove());
    for (const dk of visibleDecks) {
      const button = document.createElement('button');
      button.type = 'button'; button.className = 'up'; button.dataset.deck = dk.gi;
      button.textContent = deckLabel(dk.gi);
      button.onclick = () => { pickDeck = dk.gi; file.click(); };
      uploads.append(button);
    }
    uploads.dataset.shape = shape;
  }
  el.replaceChildren();
  lib.forEach((t, i) => {
    const row = document.createElement('div'); row.className = 'trk';
    const a = document.createElement('b'); a.textContent = t.title;
    const b = document.createElement('small'); b.textContent = `${t.artist} · ${t.bpm ? t.bpm.toFixed(1) + ' BPM' : 'BPM na laden'} · ${t.key || '--'}`;
    const ld = document.createElement('div'); ld.className = 'ld';
    for (const dk of visibleDecks) {
      const button = document.createElement('button');
      button.textContent = (dk.booth ? 'B' : '') + (dk.n + 1);
      button.title = 'Laad ' + t.title + ' op ' + deckLabel(dk.gi);
      button.setAttribute('aria-label', button.title);
      button.dataset.track = i; button.dataset.deck = dk.gi;
      button.onclick = () => loadTrack(dk.gi, i);
      ld.append(button);
    }
    row.append(a, ld, b); el.append(row);
  });
  if (previous?.track !== undefined) {
    const button = el.querySelector('[data-track="' + previous.track + '"][data-deck="' + previous.deck + '"]');
    button?.focus({ preventScroll: true });
  }
  renderTrackMatches(true);
}
const isAudio = (f) => f.type.startsWith('audio') || /\.(mp3|wav|flac|ogg|oga|opus|m4a|aac|aiff?|webm)$/i.test(f.name);
// adds files to the library; with a deck number the first file is loaded straight onto that deck
function addFiles(files, deck = -1) {
  let first = -1;
  for (const f of files) if (isAudio(f)) { lib.push({ title: cleanTitle(f.name), artist: 'Eigen bestand', bpm: 0, key: '', dur: 0, kind: 'file', file: f }); if (first < 0) first = lib.length - 1; }
  if (first < 0) { showErr('Geen audiobestand herkend (mp3, wav, flac, ogg, m4a, aac, aiff).'); return; }
  renderLib();
  if (powered && deck >= 0 && slotOn(deck)) loadTrack(deck, first);
  else {
    if (powered) setPanel('lib');
    loadStatus('Muziek toegevoegd. Kies een deck bij de track.');
  }
}
// which deck is under a screen position (for dropping a file on a player)
function deckAt(x, y) {
  const r = canvas.getBoundingClientRect(), ray = new THREE.Raycaster(), hit = new THREE.Vector3();
  ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, -((y - r.top) / r.height) * 2 + 1), camera);
  if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -11), hit)) return -1;
  for (const dk of decks) {      // in the local space of the player's booth
    if (!onTable(dk)) continue; const p = dk.group.parent.worldToLocal(hit.clone());
    if (Math.abs(p.z) < 26 && Math.abs(p.x - dk.group.position.x) < 16.6) return dk.gi;
  }
  return -1;
}
renderLib();

drop.onclick = () => { pickDeck = -1; file.click(); }; file.onchange = () => { addFiles(file.files, pickDeck); file.value = ''; };
addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
addEventListener('dragleave', () => drop.classList.remove('over'));
addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files, e.target === canvas ? deckAt(e.clientX, e.clientY) : -1); });
const panelButtons = { lib: $('#bLib'), help: $('#bHelp') };
const settings = $('#settings'), settingsButton = $('#bSettings');
function setSettings(open) {
  settings.classList.toggle('open', open);
  settingsButton.setAttribute('aria-expanded', String(open));
  mixAssistant.update();
}
matchMedia('(min-width: 851px) and (min-height: 501px)').addEventListener('change', event => {
  if (event.matches) setSettings(false);
});
function setPanel(id, restoreFocus = false) {
  if (id) setSettings(false);
  for (const [name, button] of Object.entries(panelButtons)) {
    const panel = document.getElementById(name);
    const wasOpen = panel.classList.contains('open');
    panel.classList.toggle('open', name === id);
    button.setAttribute('aria-expanded', String(name === id));
    if (wasOpen && !id && restoreFocus) button.focus();
  }
  if (id) document.querySelector('#' + id + ' .close-panel').focus();
  mixAssistant.update();
}
for (const [id, button] of Object.entries(panelButtons)) {
  button.onclick = () => setPanel(button.getAttribute('aria-expanded') === 'true' ? null : id, true);
  document.querySelector('#' + id + ' .close-panel').onclick = () => setPanel(null, true);
}
settingsButton.onclick = () => {
  setPanel(null);
  setSettings(!settings.classList.contains('open'));
};
const djSel = $('#dj'), djHint = $('#djHint');
djHint.onclick = () => setView('dj');
try { const m = localStorage.getItem('dj'); if (m) { djSel.value = m; djs.set(djSel.value); } } catch {}
djSel.onchange = () => { djs.set(djSel.value, setup === 'f2f'); try { localStorage.setItem('dj', djSel.value); } catch {} if (djSel.value !== 'none') setView('dj'); };
const crowdSel = $('#crowd');
try { const m = localStorage.getItem('crowd'); if (m) crowdSel.value = m; } catch {}
stage.setCrowd(crowdSel.value === 'boiler', setup === 'f2f');
crowdSel.onchange = () => { stage.setCrowd(crowdSel.value === 'boiler', setup === 'f2f'); try { localStorage.setItem('crowd', crowdSel.value); } catch {} };
const outerSel = $('#outer');
try { const m = localStorage.getItem('outer'); if (m) outerSel.value = m; } catch {}
outerSel.onchange = () => { applySetup(setup); renderLib(); try { localStorage.setItem('outer', outerSel.value); } catch {} };
const setupSel = $('#setup');
setupSel.onchange = () => { applySetup(setupSel.value); renderLib(); try { localStorage.setItem('setup', setupSel.value); } catch {} };
$('#route').onchange = (e) => { if (powered) audio.setRoute(e.target.value); };
// file name -> display title: no extension, no leading track number, no mastering-tool prefix, no copy suffix
function cleanTitle(name) {
  return name.replace(/\.[^.]+$/, '').replace(/^Mixea_[A-Za-z]+_/, '').replace(/^\d+[\s._-]+/, '').replace(/\s*\(\d+\)$/, '').replace(/_/g, ' ').trim();
}
// tracks that ship with the site: tracks/index.json is generated at deploy time from the tracks/ folder
const shipped = fetch('tracks/index.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : [])).then((names) => {
  names.forEach((name, k) => lib.splice(k, 0, { title: cleanTitle(name), artist: 'Holy House Knockers', bpm: 0, key: '', dur: 0, kind: 'url', name, url: 'tracks/' + encodeURIComponent(name) }));
  if (names.length) renderLib();
}).catch(() => {});
function showErr(msg) {
  const e = $('#err'); e.textContent = msg + '\n(klik om te sluiten)'; e.style.display = 'block'; console.error(msg);
  clearTimeout(showErr.t); showErr.t = setTimeout(() => { e.style.display = 'none'; }, 60000);
}
$('#err').onclick = () => { $('#err').style.display = 'none'; };
audio.onError = showErr;

const playButton = $('#transportPlay'), channelLevel = $('#channelLevel');
const deckName = $('#deckName'), trackName = $('#trackName'), levelLabel = $('#levelLabel');
function channelFader(id) {
  const prefix = id >= 4 ? 'b.' : '';
  return controls.get(prefix + 'm.ch' + (id & 3) + '.fader');
}
function togglePlayback(id = focus) {
  if (!powered || !slotOn(id) || !deckState(id)?.loaded) return;
  const message = { t: 'btn', k: id >> 2, id: 'd' + (id & 3) + '.play' };
  audio.send({ ...message, down: true });
  audio.send({ ...message, down: false });
}
function setText(element, value) {
  if (element.textContent !== value) element.textContent = value;
}
function updateTransport() {
  const deck = deckState(focus), channel = (focus & 3) + 1;
  const level = Math.round(channelFader(focus).value * 100);
  setText(deckName, (setup === 'f2f' ? (focus >= 4 ? 'Booth B · ' : 'Booth A · ') : '') + 'Deck ' + channel);
  setText(trackName, ui[focus].tr?.title || (ui[focus].loading ? 'Track wordt geladen…' : 'Kies een track bij Muziek'));
  setText(playButton, deck?.playing ? 'Pauzeren' : 'Afspelen');
  playButton.disabled = !deck?.loaded;
  setText(levelLabel, deck?.playing && level === 0 ? 'Volume omhoog ↑' : 'Kanaal ' + channel + ' · ' + level + '%');
  if (channelLevel.valueAsNumber !== level) channelLevel.value = level;
}
playButton.onclick = () => togglePlayback();
const setChannelLevel = (id, value) => channelFader(id).set(value);
channelLevel.oninput = () => setChannelLevel(focus, channelLevel.valueAsNumber / 100);

const mixAssistant = mountMixAssistant({
  context() {
    const booth = focus >> 2;
    return {
      focus, layout: setup + ':' + booth + ':' + outerSel.value,
      booth: setup === 'f2f' ? (booth ? 'Booth B' : 'Booth A') : '',
      ids: decks.filter(d => d.booth === booth && onTable(d)).map(d => d.gi),
      blocked: !powered || inVR || !!$('.side.open') || settings.classList.contains('open'),
      running: audio.ctx?.state === 'running',
      fresh: !!audio.state && performance.now() - audio.stateTime <= 500,
      route: audio.route
    };
  },
  read: id => mixDeck(id, ui[id], deckState(id), channelFader(id).value, kind[id] === 'tt'),
  play: togglePlayback,
  setLevel: setChannelLevel,
  closePanels() { setPanel(null); setSettings(false); },
  resume: () => audio.ctx.resume()
});

addEventListener('keydown', (event) => {
  if (!powered || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
  if (event.key === 'Escape') {
    if ($('.side.open')) setPanel(null, true);
    else if (settings.classList.contains('open')) { setSettings(false); settingsButton.focus(); }
    else if (mixAssistant.visible) mixAssistant.dismiss();
    return;
  }
  if (event.target.closest('input, select, textarea, [contenteditable="true"]') || $('.side.open')) return;
  const key = event.key.toLowerCase(), prefix = viewBooth ? 'b:' : '';
  if (/^[1-4]$/.test(key)) {
    if (!slotOn(viewBooth * 4 + Number(key) - 1)) return;
    setView(prefix + 'd' + (Number(key) - 1));
    canvas.focus({ preventScroll: true });
  } else if (['m', 'r', 'b'].includes(key)) {
    setView(prefix + ({ m: 'mixer', r: 'rmx', b: 'booth' })[key]);
    canvas.focus({ preventScroll: true });
  } else if (key === ' ' && !event.target.closest('button, a')) {
    event.preventDefault();
    if (!event.repeat && !mixAssistant.visible) togglePlayback();
  }
});

// ---- power on
$('#power').onclick = async () => {
  const b = $('#power'); b.disabled = true; b.textContent = 'STARTEN…';
  try {
    await audio.init(); powered = true;
    pushControls(''); if (booths[1]) pushControls('b.');
    $('#start').hidden = true;
    $('#boothUI').inert = false;
    canvas.focus({ preventScroll: true });
    if (audio.maxChannels < 4) $('#route').querySelector('[value=quad]').disabled = true;
    audio.send({ t: 'rig', booths: setup === 'f2f' ? 2 : 1 });
    kind.forEach((kd, gi) => { if (kd === 'tt' && slotOn(gi)) { audio.send({ t: 'mode', k: gi >> 2, d: gi & 3, tt: true }); pushDev(tts[gi].dev); } });
    showVR();
    await fillDecks(); renderLib();
  } catch (err) { b.disabled = false; b.textContent = 'POWER ON'; showErr('Audio starten mislukt: ' + (err.message || err)); b.focus(); }
};

// ---- frame loop
function resize() {
  if (inVR) return;                  // the headset decides the picture size
  const w = canvas.clientWidth, h = canvas.clientHeight;
  renderer.setSize(w, h, false); composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); 
  // the picture is centred in the area below the menu bar, so the bar never lies over the equipment in view
  const bar = Math.min(h * 0.4, $('.bar').offsetHeight || 0), H = h + bar, base = (w < h ? 58 : 42) * Math.PI / 180;
  camera.aspect = w / H; camera.fov = 2 * Math.atan(Math.tan(base / 2) * H / h) * 180 / Math.PI; camera.setViewOffset(w, H, 0, 0, w, h); camera.updateProjectionMatrix();
}
let portrait = innerWidth < innerHeight;
addEventListener('resize', () => {
  const nowPortrait = innerWidth < innerHeight;
  if (nowPortrait !== portrait && cameraPreset) setView(cameraPreset, true);
  portrait = nowPortrait;
  resize();
});
const bar = $('.bar'), transport = $('.transport');
const layoutObserver = new ResizeObserver(() => {
  const lowerMargin = parseFloat(getComputedStyle(transport).bottom) || 0;
  document.documentElement.style.setProperty('--transport-height', (transport.offsetHeight + lowerMargin * 2) + 'px');
  document.documentElement.style.setProperty('--panel-top', (bar.offsetHeight + 4) + 'px');
  resize();
});
layoutObserver.observe(bar);
layoutObserver.observe(transport);
resize();
const clock = new THREE.Clock(), v3a = new THREE.Vector3(); let frame = 0, slow = 0, tier = 0;
window.__booth = { audio, ui, lib, controls, decks, booths, tts, kind, setView, loadTrack, applySetup, camera, orbit, renderer, scene, djs, stage, batch, vr, interact };
// a set-up chosen earlier is restored; the default is the standard booth
try { const m = localStorage.getItem('setup'); if (m && LAYOUT[m]) setupSel.value = m; } catch {}
if (setupSel.value !== 'std' || outerSel.value === 'tt') { applySetup(setupSel.value); renderLib(); } else batch.bake([frameA, frameB]);

const firstTrackGuide = mountFirstTrackAssistant({
  read() {
    const st = audio.state, deck = deckState(focus);
    const mixer = focus >= 4 ? st?.m2 : st?.m;
    return {
      powered, inVR, panelOpen: mixAssistant.visible || !!$('.side.open'), deck: focus,
      running: audio.ctx?.state === 'running',
      fresh: !!st && performance.now() - audio.stateTime <= 500,
      stamp: audio.stateTime, loading: !!ui[focus]?.loading, loaded: !!deck?.loaded,
      playing: !!deck?.playing, level: channelFader(focus)?.value ?? 0, route: audio.route,
      otherPlaying: !!st?.d.some((d, i) => i !== focus && d.playing),
      channelPeak: mixer?.peaks?.[focus & 3] ?? 0,
      masterPeak: Math.max(mixer?.peakL ?? 0, mixer?.peakR ?? 0)
    };
  },
  closeHelp: () => { mixAssistant.dismiss(false); setPanel(null, true); },
  resumeAudio: () => audio.ctx.resume()
});

renderer.setAnimationLoop(() => {
  const raw = clock.getDelta(), dt = Math.min(0.05, raw), t = clock.elapsedTime; frame++;
  // adaptive quality: after ~2 s of slow frames, drop resolution, then crowd detail
  if (frame > 30 && tier < 3 && !document.hidden && QUAL !== 'high' && !inVR) { slow = raw > 0.034 ? slow + raw : Math.max(0, slow - raw * 2); if (slow > 2) { slow = 0; tier++; if (tier === 1) { renderer.setPixelRatio(1); resize(); } else if (tier === 2) { usePost = false; stage.lowDetail(); } else { key.shadow.mapSize.set(2048, 2048); if (key.shadow.map) { key.shadow.map.dispose(); key.shadow.map = null; } } } }
  if (fly && !inVR) {
    fly.k = Math.min(1, fly.k + dt * 2.2); const e = 1 - Math.pow(1 - fly.k, 3);
    camera.position.lerpVectors(fly.p0, fly.p1, e); orbit.target.lerpVectors(fly.t0, fly.t1, e);
    if (fly.k >= 1) fly = null;
  }
  if (inVR) vr.update(dt); else orbit.update();
  interact.update(dt);
  mixAssistant.update();
  if (powered && !inVR) updateTransport();
  firstTrackGuide.update();
  if (!inVR) renderTrackMatches();
  const st = audio.state, blink = (t * 2) % 1 < 0.5, fast = (t * 6) % 1 < 0.5, sr = audio.sr || 44100;
  const age = st ? Math.min(0.1, (performance.now() - audio.stateTime) / 1000) : 0;
  for (const dk of decks) {
    if (!onTable(dk)) continue;
    const n = dk.gi, s = st ? st.d[n] || null : null, u = ui[n];
    if (kind[n] === 'tt') {
      const tt = tts[n], p2 = s && s.loaded ? Math.min(s.len, Math.max(0, s.pos + s.rate * age * sr)) : 0; let grabbed = false;
      for (const g of interact.active.values()) if (g.c === tt.needle) grabbed = true;
      tt.update(s, u, p2, sr, grabbed); continue;
    }
    dk.update(s, u, blink, fast, sr);
    const pos = s && s.loaded ? Math.min(s.len, Math.max(0, s.pos + s.rate * age * sr)) : 0;
    // screens are the most expensive thing to refresh. A screen close to the camera redraws every 2nd frame,
    // further away every 4th or 8th, and one whose picture has not changed is not redrawn at all.
    const dist = dk.group.getWorldPosition(v3a).distanceTo(camera.position) * (inVR ? 100 : 1), every = (dist < 170 ? 2 : dist < 420 ? 4 : 8) * (inVR ? 3 : 1);
    if ((frame + n) % every) continue;
    const sig = s && s.loaded ? `${Math.round(pos / 256)}|${s.playing}${s.loopOn}${s.master}${s.sync}${s.quant}${s.slip}${s.keylock}${s.vinyl}${s.dir}${s.touch}|${s.hot.join()}|${s.cue | 0}|${s.pitch.toFixed(4)}|${s.range}|${s.jumpBeats}|${s.loopIn | 0}|${s.loopOut | 0}` : 'x';
    const key2 = `${sig}|${u.browse}${u.sel}${u.remain}${u.del}${u.loading}|${u.tr ? u.tr.li : -1}|${u.tr && u.tr.art ? 1 : 0}|${u.mem.length}|${lib.length}|${s && s.loaded && s.len - pos < 30 * sr ? blink : 0}`;
    if (key2 === dk.drawn) continue;
    dk.drawn = key2;
    const o = { n: dk.n, tag: dk.booth ? 'B' : '', s, tr: u.tr, sr, pos, remain: u.remain, blink, loading: u.loading, delMode: u.del, mem: u.mem, browse: { open: u.browse, sel: u.sel, list: lib } };
    drawDeck(dk.scr.ctx, dk.scr.w, dk.scr.h, o); dk.scr.dirty();
    drawJog(dk.jog.disp.ctx, dk.jog.disp.w, o); dk.jog.disp.dirty();
  }
  if (st) {
    booths[0].mixer.update(st.m, blink, drawFx); booths[0].rmx.update(st.r, blink, fast, drawRmx);
    if (booths[1] && frameB.visible && st.m2) { booths[1].mixer.update(st.m2, blink, drawFx); booths[1].rmx.update(st.r2, blink, fast, drawRmx); }
    const playing = st.d.some((d) => d.playing), lvl = Math.max(st.m.peakL, st.m.peakR, st.m2 ? Math.max(st.m2.peakL, st.m2.peakR) : 0);
    djs.update(t, Math.min(0.5, raw), st.r.beat + age * st.r.bpm / 60, Math.min(1, lvl * 1.6), camera, stage.hue, playing ? stage.pulse : 0);
    stage.update(t, lvl, st.r.beat + age * st.r.bpm / 60, playing);
  } else { stage.update(t, 0, t * 2, false); djs.update(t, Math.min(0.5, raw), t * 2, 0, camera); }
  // the show colours the two coloured lights on the equipment a little; the white work light stays as it is
  const show = st && st.d.some((d) => d.playing) ? 1 : 0;
  rim.color.copy(RIM).lerp(stage.light, 0.55 * show); rim.intensity = 0.35 + 0.5 * stage.pulse * show; fill.color.copy(FILL).lerp(stage.light, 0.2 * show);
  djHint.hidden = !(djs.mode !== 'none' && djs.hidden);          // a chip in the menu bar: it must never lie over the equipment
  const shadows = shadowDirty > 0 || interact.active.size > 0;
  if (shadows) { renderer.shadowMap.needsUpdate = true; shadowDirty--; }
  // parts outside the view are skipped, except when the shadows are redrawn: those can fall into view
  if (inVR) vr.sync(); else { scene.updateMatrixWorld(); camera.updateMatrixWorld(); batch.sync(shadows ? null : camera); stage.cull(camera); }
  if (usePost && !inVR) composer.render(); else renderer.render(scene, camera);
});
