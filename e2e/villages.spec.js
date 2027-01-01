import { test, expect, riding, enter } from './helpers.js';
test('a ready-made stage says the name of each village, and the list of real places stays closed', async ({ page }) => {
  const asked = []; page.on('request', (r) => asked.push(r.url())); await page.goto('/?ride=first#ride'); await page.locator('#simulate').click(); await riding(page);
  const name = await page.evaluate(() => { const { route, st } = window.velohaze, town = route.near.towns[0]; st.s = town.s - 4; st.v = 6; return town.name; }); await expect(page.locator('#toast')).toHaveText(name); expect(await page.evaluate(() => window.velohaze.view.info().error)).toBe(0); expect(asked.some((u) => u.includes('places.js'))).toBe(false);
});
test('a free ride and a road made to your distance have villages too', async ({ page }) => {
  await page.goto('/?ride=free&seed=5#ride'); expect(await page.evaluate(() => window.velohaze.route.near.towns.length)).toBeGreaterThan(50); await page.locator('#road').selectOption('custom'); await enter(page.locator('#tripKm'), 30); await expect.poll(() => page.evaluate(() => [window.velohaze.route.length, window.velohaze.route.near?.towns.length])).toEqual([30000, 6]);
  const first = () => page.evaluate(() => window.velohaze.route.near.towns.map((t) => t.name).join()), was = await first(); await page.getByRole('button', { name: 'Show me another road' }).click(); await expect.poll(first).not.toBe(was);
});
