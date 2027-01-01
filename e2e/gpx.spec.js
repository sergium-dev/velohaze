import { test, expect, state, riding, gpx } from './helpers.js';

test('a GPX route is added, ridden, kept after a reload and removed', async ({ page }) => {
  await page.goto('/#ride'); await page.locator('#gpx').setInputFiles([gpx('Col du Test'), { name: 'broken.gpx', mimeType: 'text/xml', buffer: Buffer.from('not a route') }]);
  await expect(page.locator('#gpxMsg')).toContainText('Col du Test added: 3 km'); await expect(page.locator('#gpxMsg')).toContainText('broken.gpx:');
  await expect(page.locator('#road option:checked')).toHaveText('Col du Test, 3 km'); await page.locator('#simulate').click(); await riding(page); await expect(page.locator('#total')).toHaveText('of 3 km');
  await page.reload(); await expect(page.locator('#road option:checked')).toHaveText('Col du Test, 3 km');
  await page.getByRole('button', { name: 'Delete Col du Test' }).click(); await page.getByRole('button', { name: 'Sure? Press again to delete Col du Test' }).click(); await expect(page.locator('#gpxMsg')).toContainText('Col du Test deleted');
  await page.reload(); await expect(page.locator('#road option')).toHaveCount(6);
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

const amboise = { name: 'Loire.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(`<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Loire</name><trkseg>${Array.from({ length: 300 }, (_, i) => `<trkpt lat="${(47.405 + i * 4e-5).toFixed(6)}" lon="${(0.955 + i * 1.6e-4).toFixed(6)}"><ele>60</ele></trkpt>`).join('')}</trkseg></trk></gpx>`) };
test('a route passes its real landmarks, among trees and not houses, without asking the internet', async ({ page }) => {
  const outside = []; page.on('request', (r) => { if (!/^(http:\/\/localhost|blob:|data:)/.test(r.url())) outside.push(r.url()); });
  await page.goto('/#ride'); await page.locator('#gpx').setInputFiles([amboise]); await expect(page.locator('#gpxMsg')).toContainText('Loire added'); await expect.poll(() => page.evaluate(() => window.velohaze.route.names?.map((x) => x[1]).join())).toContain('Amboise');
  await page.locator('#simulate').click(); await riding(page); const at = await page.evaluate(() => { const { route, st } = window.velohaze, town = route.names.find((x) => x[1] === 'Château d\'Amboise'); st.s = town[0] - 4; st.v = 6; return town[0]; }); expect(at).toBeGreaterThan(0); expect(await page.evaluate(() => Math.max(...window.velohaze.route.near.built))).toBe(0);
  await expect(page.locator('#toast')).toHaveText('Château d\'Amboise'); expect(await page.evaluate(() => window.velohaze.view.info().error)).toBe(0); expect(outside).toEqual([]);
});

test('a route saved before landmarks were known says how to get them', async ({ page }) => {
  await page.goto('/#ride'); await page.locator('#gpx').setInputFiles([amboise]); await expect(page.locator('#gpxMsg')).toContainText('Loire added');
  await page.evaluate(() => new Promise((ok, no) => { const q = indexedDB.open('velohaze'); q.onerror = no; q.onsuccess = () => { const tx = q.result.transaction('routes', 'readwrite'), all = tx.objectStore('routes'); all.getAll().onsuccess = (e) => { for (const r of e.target.result) { delete r.track.fixes; all.put(r); } }; tx.oncomplete = () => { q.result.close(); ok(); }; }; }));
  await page.reload(); await page.locator('#road').selectOption({ label: 'Loire, 3.8 km' }); await expect(page.locator('#roadAbout')).toContainText('Add the file again'); expect(await page.evaluate(() => !!window.velohaze.route.near)).toBe(false);
  await page.locator('#gpx').setInputFiles([amboise]); await expect.poll(() => page.evaluate(() => !!window.velohaze.route.near)).toBe(true); await expect(page.locator('#roadAbout')).not.toContainText('Add the file again'); await page.reload(); await page.locator('#road').selectOption({ label: 'Loire, 3.8 km' }); await expect.poll(() => page.evaluate(() => !!window.velohaze.route.near)).toBe(true);
});
test('a route and a workout file can be added from their lists', async ({ page }) => {
  await page.goto('/#ride'); const road = page.getByLabel('Road', { exact: true }); await expect(page.locator('#addGpx')).toBeHidden();
  const add = async (list, button, name) => { const open = page.waitForEvent('filechooser'); await page.getByLabel(list, { exact: true }).selectOption('add'); if (await page.locator(button).isVisible()) await page.locator(button).click(); await (await open).setFiles([name]); }; // a list chosen by a script doesn't count as a press in every browser
  await add('Road', '#addGpx', gpx('From the list')); await expect(road.locator('option:checked')).toHaveText('From the list, 3 km'); await road.selectOption('add'); await expect(road.locator('option:checked')).toHaveText('From the list, 3 km'); // closing the file window changes nothing
});
