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
  await page.addInitScript(fake); await page.goto('/'); await page.getByRole('button', { name: 'Connect bike and ride' }).click(); await expect(page.locator('#hud')).toBeVisible();
  const send = (hex) => page.evaluate((h) => window.fakeBike.send(h), hex);
  await send(LEVEL6); await expect(page.locator('#cad')).toHaveText('41'); expect(await state(page)).toMatchObject({ level: 6, power: 94 }); await expect.poll(async () => (await state(page)).v).toBeGreaterThan(0.5);
  await expect(page.getByRole('button', { name: 'Faster legs' })).toBeHidden(); await expect(page.getByRole('button', { name: 'Test controls' })).toBeHidden();
  await send(LEVEL2); await expect(page.locator('#knobText')).toContainText('Level 2'); await page.keyboard.press('ArrowUp'); expect((await state(page)).level).toBe(2); // the real knob wins
  await page.evaluate(() => window.fakeBike.drop()); await expect(page.locator('#knobText')).toHaveText('Reconnecting…'); expect((await state(page)).power).toBe(0);
  await page.evaluate(() => window.fakeBike.back()); await expect(page.locator('#knobText')).toContainText('Level'); expect((await state(page)).writes).toBe(0);
});
