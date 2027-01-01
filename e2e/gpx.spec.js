import { test, expect, state, riding, gpx } from './helpers.js';

test('a GPX route is added, ridden, kept after a reload and removed', async ({ page }) => {
  await page.goto('/#ride'); await page.locator('#gpx').setInputFiles([gpx('Col du Test'), { name: 'broken.gpx', mimeType: 'text/xml', buffer: Buffer.from('not a route') }]);
  await expect(page.locator('#gpxMsg')).toContainText('Col du Test added: 3 km'); await expect(page.locator('#gpxMsg')).toContainText('broken.gpx:');
  await expect(page.locator('#road option:checked')).toHaveText('Col du Test, 3 km'); await page.locator('#simulate').click(); await riding(page); await expect(page.locator('#total')).toHaveText('of 3 km');
  await page.reload(); await expect(page.locator('#road option:checked')).toHaveText('Col du Test, 3 km');
  await page.getByRole('button', { name: 'Delete Col du Test' }).click(); await page.getByRole('button', { name: 'Sure? Press again to delete Col du Test' }).click(); await expect(page.locator('#gpxMsg')).toContainText('Col du Test deleted');
  await page.reload(); await expect(page.locator('#road option')).toHaveCount(5);
});

test('a GPX file can be dropped on the page', async ({ page }) => {
  await page.goto('/#ride'); const f = gpx('Dropped hill');
  await page.evaluate(({ name, text }) => { const data = new DataTransfer(); data.items.add(new File([text], name, { type: 'application/gpx+xml' })); for (const type of ['dragover', 'drop']) document.body.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true })); }, { name: f.name, text: f.buffer.toString() });
  await expect(page.locator('#gpxMsg')).toContainText('Dropped hill added'); await expect(page.locator('#road option:checked')).toHaveText('Dropped hill, 3 km'); await page.locator('#simulate').click(); await riding(page); await expect(page.locator('#total')).toHaveText('of 3 km');
});

test('a hairpin in the file is a hairpin on the road, and you brake for it', async ({ page }) => {
  let lat = 45, lon = 6, text = ''; for (let i = 0; i < 300; i++) { text += `<trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><ele>${(900 - i * 0.9).toFixed(1)}</ele></trkpt>`; const h = Math.floor(i / 50) % 2 ? -1.35 : 1.35; lat += Math.cos(h) * 10 / 111195; lon += Math.sin(h) * 10 / (111195 * Math.cos(Math.PI / 4)); }
  await page.goto('/#ride'); await page.locator('#gpx').setInputFiles([{ name: 'Lacets.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(`<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Lacets</name><trkseg>${text}</trkseg></trk></gpx>`) }]); await expect(page.locator('#gpxMsg')).toContainText('Lacets added'); await page.locator('#simulate').click(); await riding(page);
  const turn = await page.evaluate(() => { const { route, st } = window.velohaze; st.s = 380; st.v = 18; return Math.abs(route.H[115] - route.H[85]); }); expect(turn).toBeGreaterThan(2.3); // 9% down at 65 km/h, 120 m before the bend
  await expect.poll(() => page.evaluate(() => { const { st } = window.velohaze; window.slowest = Math.min(window.slowest ?? 99, st.s > 480 ? st.v : 99); return st.s; }), { timeout: 30_000, intervals: [100] }).toBeGreaterThan(560);
  expect(await page.evaluate(() => window.slowest)).toBeLessThan(11); expect(await page.evaluate(() => window.velohaze.view.info().error)).toBe(0);
});
