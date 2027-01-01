import { execFileSync } from 'node:child_process'; import { pathToFileURL } from 'node:url';
import { test, expect, state, riding, gpx } from './helpers.js';
test('the one-file version rides from a disk, and keeps the ride', async ({ page }, info) => {
  const file = info.outputPath('velohaze.html'); execFileSync(process.execPath, ['pack.mjs', file]); await page.goto(`${pathToFileURL(file)}#ride`); await page.locator('#simulate').click(); await riding(page); await expect.poll(async () => (await state(page)).readings, { timeout: 20_000 }).toBeGreaterThan(6);
  await page.keyboard.press('Escape'); await expect(page.locator('#saved')).toContainText('Saved so far'); await page.locator('#quit').click(); await page.locator('#quit').click(); await page.reload(); await page.locator('#toHistory').click(); await expect(page.locator('#ridesTitle')).toHaveText('Rides (1)');
  await page.goto(`${pathToFileURL(file)}#ride`); await page.locator('#gpx').setInputFiles([gpx('Disk hill')]); await expect.poll(() => page.evaluate(() => !!window.velohaze.route.near)).toBe(true); // the list of places is inside too
});
