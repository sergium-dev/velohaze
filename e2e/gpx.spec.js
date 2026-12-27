import { test, expect, state, riding, gpx } from './helpers.js';

test('a GPX route is added, ridden, kept after a reload and removed', async ({ page }) => {
  await page.goto('/#ready'); await page.locator('#gpx').setInputFiles([gpx('Col du Test'), { name: 'broken.gpx', mimeType: 'text/xml', buffer: Buffer.from('not a route') }]);
  await expect(page.locator('#gpxMsg')).toContainText('Col du Test added: 3 km'); await expect(page.locator('#gpxMsg')).toContainText('broken.gpx:');
  await page.getByRole('button', { name: /^Col du Test/ }).click(); await expect(page.locator('#roadName')).toHaveText('Col du Test'); await page.getByRole('button', { name: 'No bike? Try it without one' }).click(); await riding(page); await expect(page.locator('#total')).toHaveText('of 3 km');
  await page.reload(); await expect(page.locator('#roadName')).toHaveText('Col du Test'); await page.goto('/#routes');
  await page.getByRole('button', { name: 'Delete Col du Test' }).click(); await page.getByRole('button', { name: 'Delete Col du Test for good?' }).click(); await expect(page.locator('#gpxMsg')).toContainText('Col du Test deleted');
  await page.reload(); await expect(page.locator('#routeList .choice')).toHaveCount(3);
});

test('a GPX file can be dropped on the page', async ({ page }) => {
  await page.goto('/#ready'); const f = gpx('Dropped hill');
  await page.evaluate(({ name, text }) => { const data = new DataTransfer(); data.items.add(new File([text], name, { type: 'application/gpx+xml' })); for (const type of ['dragover', 'drop']) document.body.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true })); }, { name: f.name, text: f.buffer.toString() });
  await expect(page.locator('#gpxMsg')).toContainText('Dropped hill added'); await page.getByRole('button', { name: /^Dropped hill/ }).click(); await page.locator('#simulate').click(); await riding(page); await expect(page.locator('#total')).toHaveText('of 3 km');
});
