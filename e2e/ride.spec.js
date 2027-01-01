import { readFile } from 'node:fs/promises';
import { test, expect, state, riding, readings, stored } from './helpers.js';

test('the world is drawn and the rider moves', async ({ page }) => {
  await page.goto('/#ride'); await page.locator('#simulate').click(); await riding(page);
  const look = await page.evaluate(() => { const { view, st } = window.velohaze, gl = view.gl; view.draw(st); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); const seen = new Set(); for (let i = 0; i < px.length; i += 404) seen.add(px[i] >> 4 << 8 | px[i + 1] >> 4 << 4 | px[i + 2] >> 4); return { colours: seen.size, ...view.info() }; });
  expect(look.error).toBe(0); expect(look.colours).toBeGreaterThan(30); expect(look.plants).toBeGreaterThan(500);
});

test('the arrow keys work the knob and the legs, and Esc pauses', async ({ page }) => {
  await page.goto('/#ride'); await page.locator('#simulate').click(); await riding(page);
  const { level } = await state(page); await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowUp'); expect((await state(page)).level).toBe(level + 2);
  await page.keyboard.press('ArrowDown'); expect((await state(page)).level).toBe(level + 1);
  for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight'); await expect.poll(async () => (await state(page)).cadence).toBeGreaterThan(80);
  await page.keyboard.press('Escape'); await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible(); const { s } = await state(page); await page.waitForTimeout(500); expect((await state(page)).s).toBe(s);
  await page.keyboard.press('Escape'); await expect.poll(async () => (await state(page)).s).toBeGreaterThan(s);
});

test('a ride is saved, exported, continued another day and deleted', async ({ page }) => {
  await page.goto('/#ride'); await page.locator('#simulate').click(); await readings(page, 7);
  await page.getByRole('button', { name: 'Pause' }).click(); await expect(page.locator('#saved')).toHaveText('Saved so far in this browser.');
  await page.getByRole('button', { name: 'Stop for today' }).click(); await expect(page.locator('#saved')).toContainText('You can continue from');
  const { s } = await state(page), files = {};
  await page.getByText('Download this ride').click(); for (const kind of ['FIT', 'GPX', 'TCX', 'CSV']) { const wait = page.waitForEvent('download'); await page.locator('#done').getByRole('button', { name: `Download ${kind}` }).click(); const d = await wait; expect(d.suggestedFilename()).toMatch(new RegExp(`\\.${kind.toLowerCase()}$`)); files[kind] = await readFile(await d.path()); }
  expect(files.FIT.subarray(8, 12).toString()).toBe('.FIT'); expect(files.GPX.toString()).toContain('<trkpt'); expect(files.TCX.toString()).toContain('<Trackpoint>'); expect(files.CSV.toString().trim().split('\n').length).toBeGreaterThanOrEqual(8);
  await page.getByRole('button', { name: 'Back to menu' }).click(); await page.getByRole('button', { name: 'History' }).click(); await expect(page.locator('#rideList details')).toHaveCount(1);

  await page.reload(); await expect(page.locator('#rideList details')).toHaveCount(1); await page.goto('/#ride'); await expect(page.locator('#road')).toHaveValue('first'); await expect(page.locator('#where option:checked')).toHaveText(/^Continue from/);
  await page.locator('#simulate').click(); expect((await state(page)).s).toBeGreaterThanOrEqual(s - 0.01);
  await page.getByRole('button', { name: 'Pause' }).click(); await page.getByRole('button', { name: 'Stop for today' }).click(); await page.getByRole('button', { name: 'Back to menu' }).click();
  await expect(page.locator('#ride')).toBeVisible(); await page.getByLabel('Start', { exact: true }).selectOption('Start again from 0 km'); await page.getByRole('button', { name: 'Start riding' }).click(); expect((await state(page)).s).toBeLessThan(5);

  await page.goto('/#history'); await page.reload(); await page.locator('#rideList summary').first().click(); await page.getByRole('button', { name: 'Delete' }).click(); await page.getByRole('button', { name: 'Delete for good?' }).click();
  await expect(page.locator('#histEmpty')).toBeVisible(); expect(await stored(page)).toBe(0);
});

test('every sound can be chosen while riding', async ({ page }) => {
  await page.goto('/#ride'); await page.locator('#simulate').click();
  for (const mode of ['ambient', 'synthwave', 'nature', 'off', 'lofi']) { await page.evaluate((m) => { const s = document.getElementById('sound2'); s.value = m; s.dispatchEvent(new Event('change')); }, mode); await page.waitForTimeout(250); expect(await page.evaluate(() => window.velohaze.audio.state.mode)).toBe(mode); }
});
test('a computer without sound rides just the same', async ({ page }) => { // the browser then never gets its sound going
  await page.addInitScript(() => { window.tries = 0; AudioContext.prototype.resume = () => { window.tries++; return Promise.reject(new DOMException('Navigated away from page', 'InvalidStateError')); }; });
  await page.goto('/#ride'); await page.locator('#simulate').click(); await riding(page); expect(await page.evaluate(() => window.tries)).toBeGreaterThan(0);
});
