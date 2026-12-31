# Testing the booth

[Back to MainStage](../README.md)

## Node.js

From the project root, use Node.js 24 to run the [test files](../tests/). They exercise audio DSP, track suggestions, the teaching panels, crowd geometry and scene budgets. The scene tests use a canvas stub. They cannot establish GPU frame rates.

```sh
node --test tests/*.test.mjs
```

## Browser suite

Start a server in the project root and leave it running.

```sh
python3 -m http.server 8412 --bind 127.0.0.1
```

In another terminal at the same project root, install the test tools separately. These shell commands assume macOS or Linux.

```sh
qa_dir=$(mktemp -d)
cp tests/mix-assistant.spec.mjs "$qa_dir/"
cd "$qa_dir"
export PLAYWRIGHT_BROWSERS_PATH="$qa_dir/browsers"
npm install --ignore-scripts --no-audit --no-fund @playwright/test@1.60.0
npx playwright install chromium
```

Run the following in the same terminal with permission to launch a temporary browser. The config keeps browser settings out of the application. On a Mac it selects full Chromium with Metal. For the standard headless shell, omit the `BOOTH_METAL=1` prefix.

```sh
cat > playwright.config.cjs <<'CONFIG'
if (process.platform === 'darwin' && process.env.CODEX_SANDBOX === 'seatbelt') {
  throw new Error('Run the browser test outside the macOS seatbelt sandbox with approval.')
}
const metal = process.platform === 'darwin' && process.env.BOOTH_METAL === '1'
module.exports = metal ? {
  use: {
    channel: 'chromium',
    launchOptions: { args: ['--use-angle=metal', '--mute-audio'] }
  }
} : {}
CONFIG
BOOTH_METAL=1 npx playwright test mix-assistant.spec.mjs --workers=1
```

The [three scenarios](../tests/mix-assistant.spec.mjs) use a synthetic library by returning an empty list for the track manifest. They check a manual transition, independent booths, keyboard navigation, touch input, the 3D fader and the protection against replacing a playing track. The suite uses low graphics quality and simulated touch.

## Check the actual library

Open [the local app](http://127.0.0.1:8412/) in a fresh browser session outside the Playwright suite. Use the standard four-deck layout.

1. Choose **POWER ON**. Look for **Sunset Boulevard** on Deck 1. The library should contain six demos with no MP3 requests.
2. Start Deck 1 and raise its fader gradually. Check the first-track guide and keep the track playing while switching between **Booth** and **DJ**.
3. Choose **Deck 2**, start it with its fader closed, then press the 3D **BEAT SYNC** button. With the default demo order, the second deck should follow the first from 127 to 124 BPM.
4. Choose **Mixer** and **Mijn eerste mix**. Raise the right channel and lower the left. Check the corresponding 3D faders and the console for errors.

## Observations and limits

The portfolio check used Node 24.22.3 and Chromium 148.0.7778.96 on an Apple M3 Max. All 38 Node tests and all three Playwright scenarios passed with the full browser using Metal. In a separate standard headless run of the shared suite, the recommendation scenario passed. The keyboard start on Deck 2 and a simulated tap on Deck 1 failed.

The [mix panel](../src/mix-assistant.js) checks that the [audio snapshot](../src/main.js) is at most 500 ms old when it handles an action. A separate SwiftShader run reproduced a missed keyboard start at 560 ms. A tap at 496 ms succeeded in that run. Touch failure remains intermittent. Keep the rendering mode with any test report.

During an additional unmocked browser run, the selected track advanced with the worklet clock in both views. The channel and master meters registered signal. The browser was muted. Physical audio, headset routing, real touchscreens and VR hardware need separate checks.
