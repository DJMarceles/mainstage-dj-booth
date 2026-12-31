// UX-003. The only state owned here is which two controls to show, in which order.
export function choosePair(decks, focus, previous = []) {
  const available = decks.map(d => d.id);
  if (available.length < 2) return [];
  const first = available.includes(previous[0]) ? previous[0] :
    decks.find(d => d.playing && d.percent > 0)?.id ??
    decks.find(d => d.playing)?.id ??
    (available.includes(focus) ? focus : available[0]);
  const second = [previous[1], focus, ...decks.filter(d => d.ready).map(d => d.id), ...available]
    .find(id => id !== first && available.includes(id));
  return [first, second];
}

export function mixDeck(id, ui, state, level, turntable) {
  // Loading can finish before the first matching worklet snapshot arrives.
  const loading = ui.loading || !!ui.tr && (!state?.loaded || state.id !== ui.tr.li);
  const ready = !loading && !!ui.tr && !!state?.loaded;
  return {
    id, percent: Math.round(level * 100), turntable, ready, loading,
    track: ui.tr, playing: ready && state.playing,
    title: loading ? 'Track laden…' : ready ? ui.tr.title : 'Geen track',
    bpm: ready && Number.isFinite(state.bpm) && state.bpm > 0
      ? state.bpm.toFixed(1).replace('.', ',') + ' BPM' : 'BPM onbekend'
  };
}

const name = id => 'Deck ' + (id % 4 + 1);

export function mixHint(a, b, route) {
  for (const deck of [a, b]) {
    if (deck.loading) return name(deck.id) + ' laadt je track. Wacht tot de knop Afspelen beschikbaar is.';
    if (!deck.ready) return 'Open Muziek en laad een track op ' + name(deck.id) + '.';
  }
  if (route === 'phones') return 'Je hoort alleen de koptelefoonbus. Kies bij de audio-uitgang de master om je mix te horen.';
  const from = name(a.id), to = name(b.id);
  if (b.playing && b.percent > 0 && (!a.playing || a.percent === 0)) {
    return to + ' staat open. Luister naar het resultaat. Kies Wissel voor de volgende overgang.';
  }
  if (!a.playing) return 'Start je eerste track op ' + from + '.';
  if (!a.percent) return 'Schuif het kanaalvolume van ' + from + ' langzaam omhoog.';
  if (!b.playing) return b.percent > 0
    ? 'Zet het kanaalvolume van ' + to + ' eerst op 0% om een plotselinge inzet te voorkomen.'
    : 'Start ' + to + ' met het volume op 0%. De eerste track blijft spelen.';
  if (!b.percent) return (b.turntable ? 'Vergelijk de beats op gehoor.' : 'Controleer de beats op gehoor of gebruik BEAT SYNC op de CDJ.') +
    ' Schuif ' + to + ' langzaam omhoog.';
  if (b.percent < 30) return 'Luister naar beide tracks en breng ' + to + ' geleidelijk verder omhoog.';
  return 'Luister naar de mix. Schuif ' + from + ' langzaam naar 0% terwijl je ' + to + ' op volume brengt.';
}

export function mountMixAssistant({ context, read, play, setLevel, resume, closePanels }) {
  const get = id => document.getElementById(id);
  const panel = get('mixPanel'), single = get('singleTransport'), toggle = get('mixToggle');
  const deckList = get('mixDecks'), close = get('mixClose'), hint = get('mixHint');
  const text = (el, value) => { if (el.textContent !== value) el.textContent = value; };
  let open = false, layout = '', pair = [], cards = [];
  let resuming = false, failed = false;

  function pick(side, id) {
    const ctx = context();
    if (panel.hidden || ctx.blocked || ctx.layout !== layout || !ctx.ids.includes(id) || id === pair[1 - side]) return;
    pair[side] = id;
    update();
    cards[side].select.focus({preventScroll:true});
  }

  function cardFor(side, deck, ctx) {
    const root = get('mixDeck').content.firstElementChild.cloneNode(true);
    const select = root.querySelector('select'), button = root.querySelector('button'), slider = root.querySelector('input');
    const title = root.querySelector('b'), bpm = root.querySelector('.mix-bpm');
    const status = root.querySelector('.mix-state'), value = root.querySelector('.mix-value');
    const id = deck.id;
    select.setAttribute('aria-label', side ? 'Volgende deck' : 'Eerste deck');
    for (const option of ctx.ids) select.add(new Option(name(option), option));
    select.value = String(id);
    select.onchange = () => pick(side, Number(select.value));
    slider.setAttribute('aria-label', 'Kanaalvolume ' + name(id));

    // Bind gestures to this card, never to a mutable index. Replacing the card
    // cancels a held slider when the user changes booths, decks or tracks.
    function canControl() {
      const now = context();
      if (panel.hidden || now.blocked || now.layout !== ctx.layout || !now.running || !now.fresh ||
          !root.isConnected || pair[side] !== id || !now.ids.includes(id)) return false;
      const current = read(id);
      return current.ready && current.track === deck.track;
    }
    button.onclick = () => { if (canControl()) play(id); };
    slider.oninput = () => {
      if (canControl()) setLevel(id, slider.valueAsNumber / 100);
      update();
    };

    return {
      root, select, id, track: deck.track,
      render(d, enabled) {
        for (const option of select.options) {
          const disabled = Number(option.value) === pair[1 - side];
          if (option.disabled !== disabled) option.disabled = disabled;
        }
        if (title.textContent !== d.title) { text(title, d.title); title.title = d.title; }
        text(bpm, d.bpm);
        text(status, d.loading ? 'Laden…' : !d.ready ? 'Leeg' : d.playing ? 'Speelt' : 'Pauze');
        const action = d.playing ? 'Pauzeren' : 'Afspelen';
        if (button.textContent !== action || !button.hasAttribute('aria-label')) {
          text(button, action);
          button.setAttribute('aria-label', action + ' op ' + name(id));
        }
        const disabled = !enabled || !d.ready;
        if (button.disabled !== disabled) button.disabled = slider.disabled = disabled;
        text(value, d.percent + '%');
        if (slider.valueAsNumber !== d.percent) slider.value = d.percent;
      }
    };
  }

  function update() {
    if (!open) return;
    const ctx = context();
    if (ctx.blocked || ctx.ids.length < 2) {
      if (panel.hidden) return;
      panel.hidden = true;
      single.hidden = false;
      toggle.setAttribute('aria-expanded', 'false');
      if (cards.length) { cards = []; deckList.replaceChildren(); }
      return;
    }
    if (ctx.layout !== layout) {
      pair = choosePair(ctx.ids.map(read), ctx.focus, pair);
      layout = ctx.layout;
      cards = [];
      deckList.replaceChildren();
      text(get('mixBooth'), ctx.booth);
    }
    if (panel.hidden) {
      panel.hidden = false;
      single.hidden = true;
      toggle.setAttribute('aria-expanded', 'true');
    }
    const decks = pair.map(read);
    decks.forEach((deck, side) => {
      const old = cards[side];
      if (!old || old.id !== deck.id || old.track !== deck.track) {
        const card = cards[side] = cardFor(side, deck, ctx);
        if (old) {
          const focused = old.root.contains(document.activeElement);
          old.root.replaceWith(card.root);
          if (focused) card.select.focus({preventScroll:true});
        } else deckList.append(card.root);
      }
      cards[side].render(deck, ctx.running && ctx.fresh);
    });
    if (ctx.running) failed = false;
    const hidden = ctx.running;
    if (get('mixResume').hidden !== hidden) get('mixResume').hidden = hidden;
    text(hint, !ctx.running ? (failed ? 'Audio hervatten mislukt. Probeer opnieuw.' : 'Je browser heeft de audio gepauzeerd.') :
      !ctx.fresh ? 'Wacht op de audiomotor…' : mixHint(decks[0], decks[1], ctx.route));
  }

  function dismiss(restore = true) {
    open = false;
    panel.hidden = true;
    single.hidden = false;
    toggle.setAttribute('aria-expanded', 'false');
    cards = [];
    deckList.replaceChildren();
    if (restore) toggle.focus({preventScroll:true});
  }
  toggle.onclick = () => {
    closePanels();
    if (context().blocked) return;
    open = true;
    update();
    close.focus({preventScroll:true});
  };
  close.onclick = () => dismiss();
  get('mixSwap').onclick = () => {
    if (panel.hidden || context().layout !== layout) return;
    pair.reverse();
    update();
  };
  get('mixResume').onclick = async () => {
    if (resuming) return;
    resuming = true;
    try { await resume(); } catch { failed = true; }
    finally { resuming = false; update(); }
  };
  return { update, dismiss, get visible() { return !panel.hidden; } };
}
