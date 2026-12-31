// Run against a local static copy with @playwright/test. No production calls or music uploads.
import { test, expect as baseExpect } from '@playwright/test';
const expect = baseExpect.configure({timeout:20000});

test('manual mix, 3D controls, deck isolation and the original transport', async ({page}) => {
  test.setTimeout(300_000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // Skip the deployment manifest so the built-in demo tracks play in a clean checkout.
  await page.route('**/tracks/index.json', r => r.fulfill({json:[]}));
  await page.setViewportSize({width:1100, height:800});
  await page.goto('http://127.0.0.1:8412/?q=low');
  const el = selector => page.locator(selector);
  const panel = el('#mixPanel'), hint = el('#mixHint'), cards = el('.mix-deck');
  const left = cards.nth(0), right = cards.nth(1);
  const levels = () => page.evaluate(() => Array.from(__booth.controls)
    .filter(([id]) => /m\.ch\d\.fader$/.test(id)).map(([,c]) => c.value));
  const playing = () => page.evaluate(() => __booth.audio.state.d.map(s => s.playing));
  const selections = () => cards.locator('select').evaluateAll(nodes => nodes.map(n => Number(n.value)));
  const setup = value => el('#setup').selectOption(value);
  const loaded = async ids => page.waitForFunction(ids => ids.every(i =>
    __booth.audio.state?.d[i]?.loaded && !__booth.ui[i].loading), ids, {timeout:90000});

  await el('#power').click();
  await expect(el('#firstTrackGuide')).toBeVisible();
  await loaded([0,1,2,3]);
  await el('#transportPlay').click();
  await el('#channelLevel').press('End');
  await expect.poll(playing).toEqual([true,false,false,false]);
  await el('#bLib').click();
  await el('#trackMatch summary').click();
  await expect(el('#trackMatchResults button').first()).toBeVisible();
  await el('#lib .close-panel').click();
  await el('#mixToggle').click();
  await expect(panel).toBeVisible();
  await expect(el('#firstTrackGuide')).toBeHidden();
  await expect(left.locator('b')).toHaveText('Sunset Boulevard');
  await expect(left.locator('.mix-bpm')).toHaveText('124,0 BPM');
  await expect(right.locator('option[value="0"]')).toBeDisabled();
  await expect(hint).toContainText('Start Deck 2');
  await right.locator('button').press('Space');
  await expect.poll(playing).toEqual([true,true,false,false]);
  await expect(hint).toContainText('BEAT SYNC');
  await right.locator('input').press('End');
  await expect(hint).toContainText('Deck 1 langzaam naar 0%');
  await left.locator('input').press('Home');
  await expect(hint).toContainText('Luister naar het resultaat');
  expect(await levels()).toEqual([0,1,0,0]);

  // Drive the same mixer object used by a pointer on the 3D fader.
  await page.evaluate(() => __booth.controls.get('m.ch1.fader').set(0.57));
  await expect(right.locator('input')).toHaveValue('57');
  await expect(right.locator('.mix-value')).toHaveText('57%');
  await el('#mixSwap').click();
  expect(await selections()).toEqual([1,0]);
  expect(await levels()).toEqual([0,0.57,0,0]);
  await el('#mixSwap').click();
  await el('[data-view="d2"]').click();
  await el('#gl').press('Space');
  // Wait for new worklet snapshots so an accidental toggle cannot hide behind an old state.
  const stamp = await page.evaluate(() => __booth.audio.stateTime);
  await page.waitForFunction(time => __booth.audio.stateTime > time + 75, stamp);
  expect(await playing()).toEqual([true,true,false,false]);
  await el('#mixClose').press('Escape');
  await expect(el('#mixToggle')).toBeFocused();
  await expect(el('#deckName')).toHaveText('Deck 3');
  await el('#gl').press('Space');
  await expect.poll(playing).toEqual([true,true,true,false]);
  await el('#transportPlay').click();
  await expect.poll(playing).toEqual([true,true,false,false]);

  await el('#mixToggle').click();
  await right.locator('select').selectOption('3');
  await expect(right.locator('b')).toHaveText('Northern Lights');
  const oldSlider = await right.locator('input').elementHandle();
  await setup('3');
  await expect(right.locator('option')).toHaveCount(3);
  const before = await levels();
  // A last input from a removed slider must not spill over to its replacement.
  await oldSlider.evaluate(slider => { slider.value = 89; slider.dispatchEvent(new Event('input')); });
  expect(await levels()).toEqual(before);
  await setup('2');
  await expect(right.locator('option')).toHaveCount(2);
  expect(await selections()).toEqual([0,1]);
  await el('#outer').selectOption('tt');
  await expect(left.locator('button')).toBeEnabled();
  await el('#outer').selectOption('cdj');
  await setup('4');
  await expect(right.locator('option')).toHaveCount(4);
  await setup('f2f');
  await el('[data-view="b:d0"]').click();
  await expect(el('#mixBooth')).toHaveText('Booth B');
  await loaded([4,5]);
  await expect(right.locator('button')).toBeEnabled();
  expect(await selections()).toEqual([4,5]);
  const aBefore = (await levels()).slice(0,4);
  await right.locator('button').click();
  await right.locator('input').press('End');
  await expect.poll(playing).toEqual([true,true,false,false,false,true,false,false]);
  expect(await levels()).toEqual([...aBefore,0,1,0,0]);
  await el('[data-view="booth"]').click();
  await expect(el('#mixBooth')).toHaveText('Booth A');
  expect((await levels()).slice(0,4)).toEqual(aBefore);
  await setup('2');
  await expect(right.locator('option')).toHaveCount(2);
  await page.evaluate(() => __booth.audio.ctx.suspend());
  await expect(el('#mixResume')).toBeVisible();
  await expect(right.locator('button')).toBeDisabled();
  await el('#mixResume').click();
  await expect(right.locator('button')).toBeEnabled();

  for (const [width, height] of [[320,568],[375,720],[667,375],[1024,768]]) {
    await page.setViewportSize({width,height});
    await expect.poll(() => panel.evaluate(p => p.scrollWidth <= p.clientWidth)).toBe(true);
    await expect.poll(() => cards.locator('input').evaluateAll(inputs =>
      inputs.length === 2 && Math.abs(inputs[0].getBoundingClientRect().y - inputs[1].getBoundingClientRect().y) < 1)).toBe(true);
  }
  await page.setViewportSize({width:375,height:720});
  await el('#bSettings').click();
  await expect(panel).toBeHidden();
  await page.setViewportSize({width:1024,height:768});
  await expect(panel).toBeVisible();
  await el('#bHelp').click();
  await el('#firstTrackRestart').click();
  await expect(panel).toBeHidden();
  await expect(el('#firstTrackGuide')).toBeVisible();
  await expect(el('#err')).toBeHidden();
  expect(errors).toEqual([]);
});

test.describe('touch and pointer controls', () => {
  test.use({hasTouch:true});

  test('3D fader, gesture cancellation, safe titles and mobile layout', async ({page}) => {
    test.setTimeout(180_000);
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/tracks/index.json', r => r.fulfill({json:[]}));
    await page.addInitScript(() => localStorage.setItem('setup','2'));
    await page.setViewportSize({width:375, height:720});
    await page.goto('http://127.0.0.1:8412/?q=low');
    const el = selector => page.locator(selector);
    const left = el('.mix-deck').first(), right = el('.mix-deck').last();
    const levels = () => page.evaluate(() => [0,1].map(i => __booth.controls.get('m.ch'+i+'.fader').value));
    await el('#power').tap();
    await el('#mixToggle').tap();
    await expect(right.locator('button')).toBeEnabled({timeout:60000});
    await left.locator('button').tap();
    await expect(left.locator('.mix-state')).toHaveText('Speelt');
    const first = await left.locator('input').boundingBox();
    await page.touchscreen.tap(first.x + first.width * .7, first.y + first.height / 2);
    expect((await levels())[0]).toBeGreaterThan(.6);

    // Project a point on the second physical fader onto the canvas and click it.
    await page.setViewportSize({width:1200,height:840});
    await page.evaluate(() => __booth.setView('mixer',true));
    await page.waitForFunction(() => __booth.renderer.domElement.clientWidth === 1200);
    const point = await page.evaluate(() => {
      const {controls,camera,renderer} = __booth;
      const c = controls.get('m.ch1.fader');
      const v = c.obj.position.clone().set(c.x, .5, c.z - .25 * c.len);
      camera.updateMatrixWorld();
      c.dev.group.localToWorld(v).project(camera);
      const box = renderer.domElement.getBoundingClientRect();
      return {x:(1+v.x)*box.width/2, y:(1-v.y)*box.height/2};
    });
    const slider = right.locator('input');
    await page.mouse.click(point.x,point.y);
    await expect.poll(() => slider.evaluate(s => s.valueAsNumber)).toBeGreaterThan(65);
    await slider.press('Home');
    await expect(slider).toHaveValue('0');
    const rect = await slider.boundingBox();
    await page.mouse.move(rect.x + 7, rect.y + rect.height / 2);
    await page.mouse.down();
    await page.mouse.move(rect.x + rect.width * .6, rect.y + rect.height / 2, {steps:4});
    const before = await levels();
    expect(before[1]).toBeGreaterThan(.45);
    await el('#mixSwap').press('Enter');
    await page.mouse.move(rect.x + rect.width - 9, rect.y + rect.height / 2, {steps:4});
    await page.mouse.up();
    expect(await levels()).toEqual(before);
    await el('#mixSwap').click();

    // Simulate an in-flight replacement and an untrusted file title.
    await page.evaluate(() => { __booth.ui[1].loading = true; });
    await expect(slider).toBeDisabled();
    await expect(right.locator('button')).toBeDisabled();
    await page.evaluate(() => {
      __booth.ui[1].loading = false;
      __booth.ui[1].tr.title = '<img src=x>'.repeat(10);
    });
    await expect(right.locator('b')).toContainText('<img');
    await expect(right.locator('b img')).toHaveCount(0);
    await expect(slider).toBeEnabled();
    await page.setViewportSize({width:320,height:568});
    await el('#mixClose').click();
    await el('#loadStatus').evaluate(node => { node.textContent = 'Track geladen'; });
    await expect.poll(() => page.evaluate(() => document.querySelector('#loadStatus').getBoundingClientRect().bottom
      <= document.querySelector('.transport').getBoundingClientRect().top)).toBe(true);
    await expect(el('#tip')).toBeHidden();
    expect(errors).toEqual([]);
  });
});

test('load a recommendation, keep the first deck playing and block a second replacement', async ({page}) => {
  test.setTimeout(180_000);
  await page.route('**/tracks/index.json', r => r.fulfill({json:[]}));
  await page.addInitScript(() => localStorage.setItem('setup','2'));
  await page.goto('http://127.0.0.1:8412/?q=low');
  const el = selector => page.locator(selector);
  await el('#power').click();
  await expect(el('#transportPlay')).toBeEnabled({timeout:60000});
  await el('#transportPlay').click();
  await el('#channelLevel').press('End');
  await el('#bLib').click();
  await el('#trackMatch summary').click();
  const match = el('#trackMatchResults button[data-track="4"][data-deck="1"]');
  await expect(match).toBeEnabled({timeout:60000});
  await match.click();
  await el('#lib .close-panel').click();
  await el('#mixToggle').click();
  const right = el('.mix-deck').last();
  await expect(right.locator('b')).toHaveText('Deep Horizon', {timeout:60000});
  await expect(right.locator('.mix-bpm')).toHaveText('122,0 BPM');
  await expect(right.locator('input')).toHaveValue('0');
  await expect(el('.mix-deck').first().locator('.mix-state')).toHaveText('Speelt');
  await right.locator('button').click();
  await expect(right.locator('.mix-state')).toHaveText('Speelt');
  await el('#bLib').click();
  await expect(el('#trackMatchResults button[data-track="1"][data-deck="1"]')).toBeDisabled();
  await el('#lib .close-panel').click();
  await expect(right.locator('b')).toHaveText('Deep Horizon');
  await expect(el('#err')).toBeHidden();
});
