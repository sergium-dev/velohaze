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

test('a Bluetooth bike drives the ride and is never written to', async ({ page }) => {
  await page.addInitScript(fake); await page.goto('/#ready'); await page.getByRole('button', { name: 'Connect bike and ride' }).click(); await expect(page.locator('#hud')).toBeVisible();
  const send = (hex) => page.evaluate((h) => window.fakeBike.send(h), hex);
  await send(LEVEL6); await expect(page.locator('#cad')).toHaveText('41'); expect(await state(page)).toMatchObject({ level: 6, power: 94 }); await expect.poll(async () => (await state(page)).v).toBeGreaterThan(0.5);
  await expect(page.getByRole('button', { name: 'Faster legs' })).toBeHidden(); await expect(page.getByRole('button', { name: 'Test controls' })).toBeHidden();
  await send(LEVEL2); await expect(page.locator('#knobText')).toContainText('Level 2'); await page.keyboard.press('ArrowUp'); expect((await state(page)).level).toBe(2); // the real knob wins
  await page.evaluate(() => window.fakeBike.drop()); await expect(page.locator('#knobText')).toHaveText('Reconnecting…'); expect((await state(page)).power).toBe(0);
  await page.evaluate(() => window.fakeBike.back()); await expect(page.locator('#knobText')).toContainText('Level'); expect((await state(page)).writes).toBe(0);
});

test('a bike that stays away can be reconnected from the pause screen', async ({ page }) => {
  await page.addInitScript(fake); await page.clock.install(); await page.goto('/#ready'); await page.evaluate(() => { window.velohaze.view.draw = () => {}; }); await page.getByRole('button', { name: 'Connect bike and ride' }).click(); await page.evaluate((h) => window.fakeBike.send(h), LEVEL6);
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
  await page.addInitScript(fake); await page.addInitScript(strap); await page.goto('/#ready'); await page.getByRole('button', { name: 'Connect', exact: true }).click(); const beat = (n) => page.evaluate((n) => window.fakeStrap.beat(n), n); await beat(140); await expect(page.locator('#heartState')).toHaveText('Fake strap: 140 bpm, battery 15%');
  await page.goto('/#settings'); await page.getByLabel('Highest heart rate').fill('180'); await page.getByLabel('FTP').fill('200'); await page.goto('/#ready');
  await page.getByRole('button', { name: 'Connect bike and ride' }).click(); await page.evaluate(() => { clearInterval(window.going); window.going = setInterval(() => { window.fakeBike.send('fd 08 52 00 50 00 4e 01 00 06 00 5e 00 5e 00 6e 00'); if (!window.quiet) window.fakeStrap.beat(140); }, 300); });
  await expect(page.locator('#bpm')).toHaveText('140'); await expect(page.locator('#zone')).toHaveText('Z3'); await expect(page.locator('#heartNote')).toHaveText('15% left'); await expect.poll(async () => (await state(page)).readings, { timeout: 20_000 }).toBeGreaterThan(7);
  await page.evaluate(() => { window.quiet = true; window.fakeStrap.drop(); }); await expect(page.locator('#bpm')).toHaveText('–'); await expect(page.locator('#heartNote')).toHaveText('reconnecting'); await page.evaluate(() => { window.fakeStrap.back(); window.quiet = false; }); await expect(page.locator('#bpm')).toHaveText('140');
  await page.locator('#pause').click(); await expect(page.locator('#done #heart')).toBeVisible(); await expect(page.locator('#stats')).toContainText('140 / 140 bpm'); await expect(page.locator('#stats2')).toContainText('Zone 3 (100%)');
  await page.getByRole('button', { name: 'Stop for today' }).click(); const wait = page.waitForEvent('download'); await page.getByText('Download this ride').click(); await page.locator('#done').getByRole('button', { name: 'Download TCX' }).click(); const file = await (await import('node:fs/promises')).readFile(await (await wait).path(), 'utf8'); expect(file).toContain('<HeartRateBpm><Value>140</Value></HeartRateBpm>');
  await page.getByRole('button', { name: 'Back to menu' }).click(); await expect(page.locator('#heartState')).toContainText('Fake strap: 140 bpm'); await page.getByRole('button', { name: 'History' }).click(); await page.locator('#rideList summary').first().click(); await expect(page.locator('#rideList')).toContainText('140 / 140 bpm'); expect((await state(page)).writes).toBe(0);
  await page.getByRole('button', { name: 'Back to menu' }).click(); await page.goto('/#ready'); await page.getByRole('button', { name: 'Disconnect' }).click(); await expect(page.locator('#heartState')).toContainText('Optional');
});
test('changing your mind about the monitor offers every device', async ({ page }) => {
  await page.addInitScript(() => { Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { requestDevice: async () => { throw new DOMException('no', 'NotFoundError'); } } }); }); await page.goto('/#ready'); await page.getByRole('button', { name: 'Connect', exact: true }).click(); await expect(page.locator('#heartState')).toHaveText('No monitor chosen.'); await expect(page.locator('#heartAll')).toBeVisible();
});

test('watch owners get steps for their make, and a watch that is not sharing says so', async ({ page }) => {
  await page.addInitScript(() => {
    const dev = { name: 'Quiet watch', addEventListener() {}, gatt: { connected: true, connect: async () => ({ getPrimaryServices: async () => { throw new DOMException('No Services found in device.', 'NotFoundError'); } }), disconnect() {} } };
    Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { requestDevice: async () => dev } });
  });
  await page.goto('/#ready'); await page.getByText('Using a watch?').click(); const make = page.getByLabel('Make of watch'), steps = page.locator('#watchSteps'); await expect(steps).toContainText('HeartCast');
  for (const [name, says] of [['Samsung Galaxy Watch', 'Heart for Bluetooth'], ['Garmin', 'Virtual Run'], ['COROS', 'Broadcast HR']]) { await make.selectOption({ label: name }); await expect(steps).toContainText(says); }
  await page.reload(); await expect(make).toHaveValue('coros'); await expect(steps).toBeHidden(); await page.getByRole('button', { name: 'Connect', exact: true }).click(); await expect(page.locator('#heartState')).toHaveText('Quiet watch isn\'t sharing a heart rate yet.'); await expect(steps).toBeVisible(); await expect(page.locator('#heartAll')).toBeVisible();
});
