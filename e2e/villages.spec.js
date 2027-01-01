import { test, expect, riding } from './helpers.js';
test('a ready-made stage says the name of each village, and the list of real places stays closed', async ({ page }) => {
  const asked = []; page.on('request', (r) => asked.push(r.url())); await page.goto('/?ride=first#ride'); await page.locator('#simulate').click(); await riding(page);
  const name = await page.evaluate(() => { const { route, st } = window.velohaze, town = route.near.towns[0]; st.s = town.s - 4; st.v = 6; return town.name; }); await expect(page.locator('#toast')).toHaveText(name); expect(await page.evaluate(() => window.velohaze.view.info().error)).toBe(0); expect(asked.some((u) => u.includes('places.js'))).toBe(false);
});
