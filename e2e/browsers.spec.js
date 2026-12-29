import { test, expect } from './helpers.js';
const without = (ua) => { Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: undefined }); if (ua) Object.defineProperty(navigator, 'userAgent', { configurable: true, value: ua }); };
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0', BRAVE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36';
// Behaves like the WebBT add-on: failures are bare text instead of errors, and events are plain objects
const addOn = (fails) => {
  const id = (h) => `0000${h}-0000-1000-8000-00805f9b34fb`, data = { uuid: id('2ad2'), startNotifications: async () => data }, heard = [];
  const dev = { name: 'Add-on bike', addEventListener: (k, f) => heard.push(f), gatt: { connected: false, connect: async () => { if (fails === 'connect') throw 'Unreachable'; dev.gatt.connected = true; return dev.gatt; }, getPrimaryServices: async () => [{ getCharacteristics: async () => [data] }], disconnect() { if (!dev.gatt.connected) return; dev.gatt.connected = false; heard.forEach((f) => f({ type: 'gattserverdisconnected' })); } } };
  window.addOnSends = (hex) => data.oncharacteristicvaluechanged({ type: 'characteristicvaluechanged', target: { value: new DataView(Uint8Array.from(hex.split(' ').map((x) => parseInt(x, 16))).buffer) } });
  Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { getAvailability: async () => true, requestDevice: async () => { if (fails && fails !== 'connect') throw fails; return dev; } } });
};
test('a browser without Bluetooth shows what it needs, and you can still ride @touch', async ({ page }) => {
  await page.addInitScript(without, FIREFOX); await page.goto('/'); const help = page.locator('#help'); await expect(help.getByRole('listitem')).toHaveCount(3); await expect(help.getByRole('link', { name: 'WebBT', exact: true })).toHaveAttribute('href', /^https:\/\/addons\.mozilla\.org\//); await expect(help.getByRole('link', { name: 'WebBT Server' })).toHaveAttribute('href', /^https:\/\/github\.com\/stevennyman\/webbt\//);
  for (const id of ['#connectBike', '#connectAll', '#heart', '#bikePick']) await expect(page.locator(id)).toBeHidden();
  for (const width of [390, 320]) { await page.setViewportSize({ width, height: 700 }); expect(await page.evaluate(() => { const s = document.querySelector('#connect .scroll'); return s.scrollWidth - s.clientWidth; })).toBeLessThanOrEqual(0); }
  await page.getByRole('button', { name: 'Check again' }).click(); await expect(page.locator('#msg')).toHaveText('Still no Bluetooth here. Check that every step is done.'); await page.reload(); await expect(page.locator('#msg')).toHaveText('');
  await page.getByRole('button', { name: 'No bike? Try it without one' }).click(); await page.getByRole('button', { name: 'Start riding' }).click(); await expect(page.locator('#hud')).toBeVisible();
});
test('an add-on that arrives while the page is open is noticed', async ({ page }) => {
  await page.addInitScript(without, FIREFOX); await page.goto('/'); await expect(page.locator('#help')).toBeVisible(); await page.evaluate(addOn); await expect(page.locator('#help')).toBeHidden(); await expect(page.locator('#msg')).toHaveText('Bluetooth is ready.'); await expect(page.locator('#heart')).toBeVisible();
  await page.locator('#connectBike').click(); await expect(page.locator('#msg')).toContainText('Add-on bike is connected.'); await page.evaluate(() => window.addOnSends('fd 08 52 00 50 00 4e 01 00 06 00 5e 00 5e 00 6e 00')); await expect(page.locator('#bikeState')).toHaveText('Add-on bike: 94 W, 41 rpm');
  await page.locator('#bikeGo').click(); await expect(page.locator('#bikeState')).toContainText('Not connected yet');
});
for (const [name, fails, says] of [['closing the add-on\'s list', 'User canceled device chooser', 'No bike chosen. Pedal to wake it up, then try again.'], ['a missing helper app', 'WebBT Server native host is not connected. Latest fatal error reason: WebBT Server not installed.', 'WebBT\'s helper isn\'t running. Install WebBT Server, restart Firefox, then try again.'], ['a bike the add-on can\'t reach', 'connect', 'Couldn\'t connect: Unreachable. Close other apps using the bike and try again.']])
  test(`${name} is explained in words`, async ({ page }) => { await page.addInitScript(addOn, fails); await page.goto('/'); await page.locator('#connectBike').click(); await expect(page.locator('#msg')).toHaveText(says); await expect(page.locator('#connectBike')).toBeEnabled(); });
test('Brave, which has Bluetooth switched off, shows where to switch it on', async ({ page }) => {
  await page.addInitScript((ua) => { Object.defineProperty(navigator, 'userAgent', { configurable: true, value: ua }); Object.defineProperty(navigator, 'brave', { configurable: true, value: {} }); Object.defineProperty(navigator, 'maxTouchPoints', { configurable: true, value: 0 }); Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: { getAvailability: async () => true, requestDevice: async () => { throw new DOMException('Web Bluetooth API globally disabled.', 'NotFoundError'); } } }); }, BRAVE);
  await page.goto('/'); await page.locator('#connectBike').click(); await expect(page.locator('#help')).toContainText('brave://flags'); await expect(page.locator('#connectBike')).toBeHidden(); await expect(page.getByRole('button', { name: 'Check again' })).toBeVisible();
});
