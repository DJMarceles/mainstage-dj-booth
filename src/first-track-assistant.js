// UX-001: optional, read-only onboarding; never manipulates mixer or playback.
export function firstTrackStep(s) {
  if (!s.running) return 'resume';
  if (!s.fresh) return 'connect';
  if (!s.loaded) return s.loading ? 'loading' : 'choose';
  if (!s.playing) return 'play';
  if (s.level <= 0) return 'volume';
  if (!['master','split','quad'].includes(s.route)) return 'route';
  if (s.otherPlaying) return 'solo';
  if (!(s.channelPeak > 0.001 && s.masterPeak > 0.001)) return 'noSignal';
  return 'signal';
}

export function nextSignal(previous, step, stamp, deck) {
  if (step !== 'signal' || !Number.isFinite(stamp)) return null;
  if (!previous || previous.deck !== deck || stamp < previous.last || stamp - previous.last > 500) return {deck,first:stamp,last:stamp,count:1,complete:false};
  if (stamp === previous.last) return previous;
  const count = previous.count + 1;
  return {deck,first:previous.first,last:stamp,count,complete:count >= 3 && stamp - previous.first >= 250};
}

export function mountFirstTrackAssistant({ read, closeHelp, resumeAudio }) {
  const $ = id => document.getElementById(id);
  const preference = 'mainstage.firstTrack.v1';
  const opt = $('firstTrackOpt'), panel = $('firstTrackGuide'), message = $('firstTrackMessage'), progress = $('firstTrackProgress'), resume = $('firstTrackResume'), dismiss = $('firstTrackDismiss');
  let active = true, finished = false, samples = null, marked = null, busy = false, error = '';
  try { active = !['off','done'].includes(localStorage.getItem(preference)); } catch {}
  const store = value => { try { localStorage.setItem(preference,value); } catch {} };
  const setText = (el, value) => { if (el.textContent !== value) el.textContent = value; };
  const setHidden = (el, hidden) => { if (el.hidden !== hidden) el.hidden = hidden; };
  function highlight(el) {
    if (marked === el) return;
    if (marked) marked.removeAttribute('data-first-track-highlight');
    marked = el;
    if (marked) marked.setAttribute('data-first-track-highlight','');
  }
  function reset(value) {
    active = value; finished = false; samples = null; error = ''; opt.checked = value;
    store(value ? 'on' : 'off');
    update();
  }
  opt.checked = active;
  setHidden($('firstTrackOptLabel'), false);
  opt.addEventListener('change', () => reset(opt.checked));
  dismiss.addEventListener('click', () => {
    if (finished) { active = false; finished = false; samples = null; update(); }
    else reset(false);
    $('bHelp').focus({preventScroll:true});
  });
  $('firstTrackRestart').addEventListener('click', () => { closeHelp(); reset(true); });
  resume.addEventListener('click', async () => {
    if (busy) return;
    busy = true; error = ''; resume.disabled = true;
    try { await resumeAudio(); }
    catch { error = 'Audio hervatten mislukt. Probeer opnieuw.'; }
    finally { busy = false; resume.disabled = false; update(); }
  });
  const steps = {
    connect: ['Stap 1 van 3','Wacht tot de audiomotor klaar is.',''],
    loading: ['Stap 1 van 3','Je track wordt geladen. Wacht tot Afspelen beschikbaar is.',''],
    choose: ['Stap 1 van 3','Open Muziek en kies een track voor het geselecteerde deck.','bLib'],
    resume: ['Audio activeren','De browser heeft audio gepauzeerd. Kies Hervat audio.','firstTrackResume'],
    play: ['Stap 2 van 3','Druk op Afspelen op het geselecteerde deck.','transportPlay'],
    volume: ['Stap 3 van 3','Schuif het kanaalvolume langzaam omhoog.','channelLevel'],
    route: ['Stap 3 van 3','Kies bij Audio-uitgang de master (speakers), niet alleen de koptelefoonbus.','route'],
    solo: ['Stap 3 van 3','Pauzeer de andere decks om het signaal van je eerste track te controleren.',''],
    noSignal: ['Stap 3 van 3','Nog geen mastersignaal. Controleer in Mixer het mastervolume, de crossfader en de kanaalinstellingen.','mixer'],
    signal: ['Stap 3 van 3','Mastersignaal wordt gecontroleerd…',''],
    done: ['Oefening voltooid','Mastersignaal gedetecteerd! Controleer of je de track ook hoort op je audio-uitgang.','']
  };
  function update() {
    const s = read();
    if (!active || !s.powered || s.inVR || s.panelOpen) {
      setHidden(panel,true); samples = null;
      highlight(active && !s.powered ? $('power') : null);
      return;
    }
    let step = finished ? 'done' : firstTrackStep(s);
    if (!finished) {
      samples = nextSignal(samples,step,s.stamp,s.deck);
      if (samples?.complete) { finished = true; store('done'); step = 'done'; }
    }
    const [label,copy,target] = steps[step];
    setText(progress,label);
    setText(message,step === 'resume' && error ? error : copy);
    setText(dismiss,finished ? 'Sluiten' : 'Stop hulp');
    setHidden(resume,step !== 'resume');
    let element = target === 'mixer' ? document.querySelector(`[data-view="${s.deck >= 4 ? 'b:' : ''}mixer"]`) : target ? $(target) : null;
    if (target === 'route' && !element.getClientRects().length) element = $('bSettings');
    setHidden(panel,false);
    highlight(element);
  }
  update();
  return {update};
}
