import { test, expect, state } from './helpers.js';
// Stands in for a Bluetooth bike and replays messages captured from a real Basic-Fit bike. Counts anything written to it.
const fake = () => {
  const id = (h) => `0000${h}-0000-1000-8000-00805f9b34fb`, view = (hex) => new DataView(Uint8Array.from(hex.split(' ').map((x) => parseInt(x, 16))).buffer), on = {}; let away = false;
  const wrote = async () => { window.fakeBike.writes++; }, chr = (u, value) => ({ uuid: id(u), readValue: async () => value, startNotifications: async () => {}, writeValue: wrote, writeValueWithResponse: wrote, writeValueWithoutResponse: wrote }), data = chr('2ad2'), chars = [chr('2ad6', view('00 00 6e 00 0a 00')), data];
  const dev = { name: 'Fake bike', addEventListener: (k, f) => { on[k] = f; }, gatt: { connect: async () => { if (away) throw new Error('away'); return { getPrimaryServices: async () => [{ getCharacteristics: async () => chars }] }; }, disconnect() { on.gattserverdisconnected?.(); } } };
  window.fakeBike = { writes: 0, send: (hex) => data.oncharacteristicvaluechanged({ target: { value: view(hex) } }), drop() { away = true; on.gattserverdisconnected(); }, back() { away = false; } };
  Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { requestDevice: async () => dev } });
};
const LEVEL6 = 'fd 08 52 00 50 00 4e 01 00 06 00 5e 00 5e 00 6e 00', LEVEL2 = 'fd 08 52 00 57 00 93 00 00 02 00 0c 00 0c 00 30 00'; // 94 W and 12 W

const join = async (page) => { await page.goto('/'); await page.getByRole('button', { name: 'Connect bike', exact: true }).click(); await expect(page.locator('#msg')).toContainText('Fake bike is connected.'); }, start = async (page) => { await page.getByRole('button', { name: 'Next: choose your ride' }).click(); await page.getByRole('button', { name: 'Start riding' }).click(); };
const noBike = (wait, off = false) => { Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { getAvailability: async () => !off, requestDevice: async () => { await new Promise((r) => setTimeout(r, wait)); throw new DOMException('no', 'NotFoundError'); } } }); };

test('a Bluetooth bike drives the ride and is never written to', async ({ page }) => {
  await page.addInitScript(fake); await join(page); await start(page); await expect(page.locator('#hud')).toBeVisible();
  const send = (hex) => page.evaluate((h) => window.fakeBike.send(h), hex);
  await send(LEVEL6); await expect(page.locator('#cad')).toHaveText('41'); expect(await state(page)).toMatchObject({ level: 6, power: 94 }); await expect.poll(async () => (await state(page)).v).toBeGreaterThan(0.5);
  await expect(page.getByRole('button', { name: 'Faster legs' })).toBeHidden(); await expect(page.getByRole('button', { name: 'Test controls' })).toBeHidden();
  await send(LEVEL2); await expect(page.locator('#knobText')).toContainText('Level 2'); await page.keyboard.press('ArrowUp'); expect((await state(page)).level).toBe(2); // the real knob wins
  await page.evaluate(() => window.fakeBike.drop()); await expect(page.locator('#knobText')).toHaveText('Reconnecting…'); expect((await state(page)).power).toBe(0);
  await page.evaluate(() => window.fakeBike.back()); await expect(page.locator('#knobText')).toContainText('Level'); expect((await state(page)).writes).toBe(0);
});

test('a bike that stays away can be reconnected from the pause screen', async ({ page }) => {
  await page.addInitScript(fake); await page.clock.install(); await join(page); await page.evaluate(() => { window.velohaze.view.draw = () => {}; }); await start(page); await page.evaluate((h) => window.fakeBike.send(h), LEVEL6);
  await page.evaluate(() => window.fakeBike.drop()); await expect.poll(async () => { await page.clock.fastForward(16_000); return page.evaluate(() => !!window.velohaze.bike.lost); }, { timeout: 30_000, intervals: [30] }).toBe(true); await page.clock.runFor(500); await expect(page.locator('#knobText')).toHaveText('Bike lost. Pause to reconnect');
  await page.locator('#pause').click(); const again = page.getByRole('button', { name: 'Reconnect bike' }); await expect(again).toBeVisible(); await expect(page.locator('#bikeMsg')).toContainText('disconnected');
  await page.evaluate(() => window.fakeBike.back()); await again.click(); await expect(page.locator('#bikeMsg')).toHaveText('Fake bike is back.'); await expect(again).toBeHidden(); await page.getByRole('button', { name: 'Keep riding' }).click(); await page.clock.runFor(500);
  await page.evaluate((h) => window.fakeBike.send(h), LEVEL6); expect(await state(page)).toMatchObject({ power: 94, writes: 0 });
});

// a heart rate strap that joins the fake bike
const strap = () => {
  const id = (h) => `0000${h}-0000-1000-8000-00805f9b34fb`, bytes = (...x) => new DataView(Uint8Array.from(x).buffer), on = {}, beat = { uuid: id('2a37'), startNotifications: async () => {} }, cell = { uuid: id('2a19'), readValue: async () => bytes(15), startNotifications: async () => {} }; let away = false;
  const dev = { name: 'Fake strap', addEventListener: (k, f) => { on[k] = f; }, gatt: { connect: async () => { if (away) throw new Error('away'); return { getPrimaryServices: async () => [{ getCharacteristics: async () => [beat, cell] }] }; }, disconnect() { on.gattserverdisconnected?.(); } } }, bike = navigator.bluetooth;
  Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { requestDevice: async (o) => (o.filters?.[0].services[0] === id('180d') ? dev : bike.requestDevice(o)) } }); window.fakeStrap = { beat: (n) => beat.oncharacteristicvaluechanged({ target: { value: bytes(0x10, n, 0, 4) } }), drop() { away = true; on.gattserverdisconnected(); }, back() { away = false; } };
};
test('a heart rate monitor is shown, recorded, exported and kept for the next ride', async ({ page }) => {
  await page.addInitScript(fake); await page.addInitScript(strap); await join(page); await page.getByRole('button', { name: 'Connect', exact: true }).click(); const beat = (n) => page.evaluate((n) => window.fakeStrap.beat(n), n); await beat(140); await expect(page.locator('#heartState')).toHaveText('Fake strap: 140 bpm, battery 15%');
  await page.goto('/#settings'); await page.getByLabel('Highest heart rate').fill('180'); await page.getByLabel('FTP').fill('200'); await page.getByRole('button', { name: 'Back' }).click(); await expect(page.locator('#gearHeart')).toHaveText('Heart rate: 140 bpm');
  await page.getByRole('button', { name: 'Start riding' }).click(); await page.evaluate(() => { clearInterval(window.going); window.going = setInterval(() => { window.fakeBike.send('fd 08 52 00 50 00 4e 01 00 06 00 5e 00 5e 00 6e 00'); if (!window.quiet) window.fakeStrap.beat(140); }, 300); });
  await expect(page.locator('#bpm')).toHaveText('140'); await expect(page.locator('#zone')).toHaveText('Z3'); await expect(page.locator('#heartNote')).toHaveText('15% left'); await expect.poll(async () => (await state(page)).readings, { timeout: 20_000 }).toBeGreaterThan(7);
  await page.evaluate(() => { window.quiet = true; window.fakeStrap.drop(); }); await expect(page.locator('#bpm')).toHaveText('–'); await expect(page.locator('#heartNote')).toHaveText('reconnecting'); await page.evaluate(() => { window.fakeStrap.back(); window.quiet = false; }); await expect(page.locator('#bpm')).toHaveText('140');
  await page.locator('#pause').click(); await expect(page.locator('#done #heart')).toBeVisible(); await expect(page.locator('#stats')).toContainText('140 / 140 bpm'); await expect(page.locator('#stats2')).toContainText('Zone 3 (100%)');
  await page.getByRole('button', { name: 'Stop for today' }).click(); const wait = page.waitForEvent('download'); await page.getByText('Download this ride').click(); await page.locator('#done').getByRole('button', { name: 'Download TCX' }).click(); const file = await (await import('node:fs/promises')).readFile(await (await wait).path(), 'utf8'); expect(file).toContain('<HeartRateBpm><Value>140</Value></HeartRateBpm>');
  await page.getByRole('button', { name: 'Back to menu' }).click(); await expect(page.locator('#gearBike')).toHaveText('Fake bike'); await expect(page.locator('#gearHeart')).toHaveText('Heart rate: 140 bpm'); await page.getByRole('button', { name: 'History' }).click(); await page.locator('#rideList summary').first().click(); await expect(page.locator('#rideList')).toContainText('140 / 140 bpm'); expect((await state(page)).writes).toBe(0);
  await page.getByRole('button', { name: 'Back to menu' }).click(); await page.goto('/#connect'); await page.locator('#heartGo').click(); await expect(page.locator('#heartState')).toContainText('Optional');
});
test('changing your mind about the monitor offers every device', async ({ page }) => {
  await page.addInitScript(noBike, 2000); await page.goto('/'); await page.getByRole('button', { name: 'Connect', exact: true }).click(); await expect(page.locator('#heartState')).toHaveText('No monitor chosen.'); await expect(page.locator('#heartAll')).toBeVisible();
});

test('watch owners get steps for their make, and a watch that is not sharing says so', async ({ page }) => {
  await page.addInitScript(() => {
    const dev = { name: 'Quiet watch', addEventListener() {}, gatt: { connected: true, connect: async () => ({ getPrimaryServices: async () => { throw new DOMException('No Services found in device.', 'NotFoundError'); } }), disconnect() {} } };
    Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { requestDevice: async () => dev } });
  });
  await page.goto('/'); await page.getByText('Using a watch?').click(); const make = page.getByLabel('Make of watch'), steps = page.locator('#watchSteps'); await expect(steps).toContainText('HeartCast');
  for (const [name, says] of [['Samsung Galaxy Watch', 'Heart for Bluetooth'], ['Garmin', 'Virtual Run'], ['COROS', 'Broadcast HR']]) { await make.selectOption({ label: name }); await expect(steps).toContainText(says); }
  await page.reload(); await expect(make).toHaveValue('coros'); await expect(steps).toBeHidden(); await page.getByRole('button', { name: 'Connect', exact: true }).click(); await expect(page.locator('#heartState')).toHaveText('Quiet watch isn\'t sharing a heart rate yet.'); await expect(steps).toBeVisible(); await expect(page.locator('#heartAll')).toBeVisible();
});

test('what went wrong stays on the screen', async ({ page }) => {
  await page.addInitScript(noBike, 2000); await page.goto('/'); const msg = page.locator('#msg');
  for (const id of ['#connectBike', '#connectAll']) { await page.click(id); await expect(msg).toContainText('Choose your bike from the list'); await expect(msg).toContainText('No bike chosen.'); await page.waitForTimeout(1200); await expect(msg).toContainText('No bike chosen.'); await expect(msg).toHaveClass('wrong'); }
});
test('a browser that has no list of devices says so at once, and names one that does', async ({ page }) => {
  await page.addInitScript(noBike, 20); await page.goto('/'); const seen = await page.evaluate(async () => { const m = document.getElementById('msg'), all = []; new MutationObserver(() => all.push(m.textContent)).observe(m, { childList: true }); document.getElementById('connectBike').click(); await new Promise((r) => setTimeout(r, 900)); return all.filter(Boolean); });
  expect(seen).toEqual([expect.stringMatching(/can't show a list of Bluetooth devices\. Open localhost:\d+ in Chrome or Edge/)]); await page.click('#heartGo'); await expect(page.locator('#heartState')).toContainText('Chrome or Edge');
});
test('Bluetooth that is switched off is named as the reason', async ({ page }) => { await page.addInitScript(() => { Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { getAvailability: async () => false, requestDevice: async () => { throw new DOMException('no', 'NotFoundError'); } } }); }); await page.goto('/'); await page.click('#connectBike'); await expect(page.locator('#msg')).toHaveText('Bluetooth is off. Turn it on, then try again.'); });
test('the bike shows live numbers before the ride, stays connected after it, and can be let go', async ({ page }) => {
  await page.addInitScript(fake); await join(page); await expect(page.locator('#bikeState')).toContainText('Pedal to see your numbers'); await page.evaluate((h) => window.fakeBike.send(h), LEVEL6); await expect(page.locator('#bikeState')).toHaveText('Fake bike: 94 W, 41 rpm'); await start(page);
  await page.keyboard.press('Escape'); await page.locator('#quit').click(); await page.locator('#quit').click(); await expect(page.locator('#ride')).toBeVisible(); await expect(page.locator('#gearBike')).toHaveText('Fake bike'); await page.locator('#start').click(); await page.evaluate((h) => window.fakeBike.send(h), LEVEL6); expect((await state(page)).power).toBe(94);
  await page.keyboard.press('Escape'); await page.locator('#quit').click(); await page.locator('#quit').click(); await page.click('#toConnect'); await page.click('#bikeGo'); await expect(page.locator('#bikeState')).toContainText('Not connected yet'); await expect(page.locator('#connectBike')).toBeFocused(); expect((await state(page)).writes).toBe(0);
});
test('on your own bike, the game feels your effort and talks about gears', async ({ page }) => {
  await page.addInitScript(fake); await page.goto('/#settings'); await page.locator('#trainer').selectOption('My own bike on a trainer'); await expect(page.locator('#numbered')).toBeHidden(); await page.getByLabel('How hard the hills feel').selectOption('Hard'); await join(page); await expect(page.locator('#trainerSum')).toHaveText('My own bike on a trainer. Hard hills'); await expect(page.locator('#pitch')).toContainText('Shift gears'); await start(page);
  const push = (hex) => page.evaluate(async (h) => { for (let i = 0; i < 12; i++) { window.fakeBike.send(h); window.velohaze.step(0.5); await new Promise((r) => setTimeout(r, 20)); } }, hex);
  await push(LEVEL2); expect((await state(page)).level).toBe(2); await expect(page.locator('#knobText')).toHaveText('Too light'); await expect(page.locator('#cue b')).toHaveText('Harder gear'); await push(LEVEL6); expect((await state(page)).level).toBe(6); await expect(page.locator('#sim')).toBeHidden();
});
test('a bike that sends no power gets a guess, and says it is one', async ({ page }) => {
  await page.addInitScript(fake); await join(page); await page.evaluate(() => { window.going = setInterval(() => window.fakeBike.send('04 00 00 00 a0 00'), 200); }); // speed and 80 rpm, nothing else
  await expect(page.locator('#bikeState')).toContainText('so that\'s a guess'); await start(page); await expect(page.locator('#sim')).toBeVisible(); await expect(page.locator('.pace').first()).toBeHidden(); await page.keyboard.press('ArrowUp'); expect((await state(page)).level).toBe(5); await expect.poll(async () => (await state(page)).power).toBeGreaterThan(80);
  await page.keyboard.press('Escape'); await expect(page.locator('#stats')).toContainText('Average power, a guess');
});
