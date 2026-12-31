# MainStage DJ Booth

[Play the live app](https://djset.marcelesai.com/) · [Run locally](#run-locally) · [Test the mix](docs/testing.md) · [Credits and rights](RIGHTS.md)

Mix two tracks in a festival booth built for the browser. Move a fader in the guided panel and the physical fader on the 3D mixer follows. Close the guide and the mix keeps playing. Both interfaces control the same audio engine.

[![View from the booth with four decks, a mixer and a moving audience](docs/booth.png)](https://djset.marcelesai.com/)

This edition starts with **six generated tracks** and a waveform graphic. It ships without MP3s or the original logo files. The live app above uses a different library.

## Try a transition

The controls are in Dutch. Start with a low output level.

1. Choose **POWER ON**. When Deck 1 is ready, press **Afspelen** (play) and gradually raise the slider marked **Volume omhoog ↑**. Its label changes to **Kanaal 1**.
2. Open **Mijn eerste mix** (my first mix). Keep Deck 2 at zero and start it. Compare the two BPM readouts and watch the playback indicators.
3. Raise Deck 2 while bringing Deck 1 down. **Wissel** only swaps the cards on screen. **Sluiten** closes the guide without resetting either channel.
4. Choose **Mixer** to see the faders. Select **DJ: man + vrouw** to see both performers and the LED wall from the audience.

| Guided mix and 3D controls | Stage view |
| --- | --- |
| [![Two-deck transition with the mixer in view](docs/mix.png)](docs/mix.png) | [![Two performers and the stage lighting](docs/dj.png)](docs/dj.png) |

With the canvas focused and the mix panel closed, **1–4** select a deck and **Space** toggles its playback. **M** opens the mixer view and **B** returns to the booth. In the mix panel, use **Tab** to focus either play button and **Space** to activate it.

## Run locally

Use Python 3 and a current browser with WebGL 2 and AudioWorklet. From the directory containing `index.html`, run

```sh
python3 -m http.server 8412 --bind 127.0.0.1
```

Open [the local booth](http://127.0.0.1:8412/). Serving over loopback provides the browser context needed by the audio worklet. Use HTTPS on a remote host. The JavaScript runs as native ES modules and the renderer is bundled locally. There is no application build or package install.

[The track list](tracks/index.json) is empty, so the first four synthesized tracks load in the default layout. To try a local audio file, open **Muziek** and choose a stopped deck. The browser decodes the selected file locally. Importing it does not add it to the repository. The optional [Dockerfile](Dockerfile) builds a static Caddy image and recreates the list from files in `tracks/`.

## Engineering decisions

### Keep audio timing independent of drawing

The [page audio controller](src/audio.js) opens the AudioContext after a user gesture and decodes files. A [worker](src/prep-worker.js) prepares PCM, waveforms and estimated beat grids, or renders [synth tracks](src/dsp/synth.js). The [AudioWorklet](src/worklet.js) processes audio in 128-frame blocks and sends snapshots to the UI roughly 30 times per second. The renderer reads those snapshots instead of driving the audio clock.

### Make two control surfaces agree

The [mix panel](src/mix-assistant.js) and [3D controls](src/scene/interact.js) use the same transport and channel values in [the application](src/main.js). The worklet checks whether a deck is still paused before replacing a track. The [first-track guide](src/first-track-assistant.js) checks for fresh channel and master activity over at least 250 ms. A meter cannot tell whether the headphones are connected or the speakers are audible.

The [mixer](src/dsp/mixer.js) applies trim, EQ and color effects before tapping the cue bus. That lets a DJ preview a track with its channel fader closed. Each [booth engine](src/dsp/engine.js) runs four deck slots, a mixer and a remix unit. Face-to-face mode sums two booth engines. The [output router](src/audio.js) supports stereo master, a headphone bus, mono split (cue left, master right) and four-channel output with a compatible interface.

### Separate tempo matching from a musical decision

The [recommendation list](src/smart-track-match.js) ranks known tempos by the absolute percentage change needed. On a digital deck, **BEAT SYNC** uses the [reference deck](src/dsp/engine.js) to set a playback ratio and correct beat phase while the decks play. The [beat grid](src/dsp/analyze.js) for an imported recording is an estimate. Listen for drift and choose the phrase, EQ and transition yourself. The simulated turntables use manual pitch control.

### Budget the graphics work

[Three.js](vendor/THREE-LICENSE) draws the [stage](src/scene/stage.js), the [crowd](src/scene/crowd.js) and the [DJs](src/scene/dj.js). [Instancing](src/batch.js) groups repeated equipment parts while keeping the original objects for pointer interaction. When frames stay slow, the app can reduce pixel density, post-processing and shadow detail. Use [low quality](http://127.0.0.1:8412/?q=low) on slower devices.

## Verification

Run the Node tests with Node.js 24.

```sh
node --test tests/*.test.mjs
```

[Browser checks and known limits](docs/testing.md) cover the guided transition, keyboard and touch controls, independent booths, synth playback and the difference between measured signal and a listening test. The browser suite deliberately uses synthesized tracks.

Built with AI-assisted development. The source and reproducible tests are included for technical review.
