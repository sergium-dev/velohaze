import { test, expect, state, riding, gpx } from './helpers.js';

test('a GPX route is added, ridden, kept after a reload and removed', async ({ page }) => {
  await page.goto('/'); await page.locator('#gpx').setInputFiles([gpx('Col du Test'), { name: 'broken.gpx', mimeType: 'text/xml', buffer: Buffer.from('not a route') }]);
  await expect(page.locator('#gpxMsg')).toContainText('Col du Test added: 3 km'); await expect(page.locator('#gpxMsg')).toContainText('broken.gpx:');
  await page.getByRole('button', { name: 'Ride without a bike' }).click(); await riding(page); await expect(page.locator('#total')).toHaveText('of 3 km');
  await page.reload(); await expect(page.locator('.route', { hasText: 'Col du Test' }).getByRole('radio')).toBeChecked();
  await page.getByRole('button', { name: 'Remove this route' }).click(); await page.getByRole('button', { name: 'Remove it for good?' }).click(); await expect(page.locator('#gpxMsg')).toContainText('Col du Test removed');
  await page.reload(); await expect(page.locator('#routes .route')).toHaveCount(3);
});

test('a GPX file can be dropped on the page', async ({ page }) => {
  await page.goto('/'); const f = gpx('Dropped hill');
  await page.evaluate(({ name, text }) => { const data = new DataTransfer(); data.items.add(new File([text], name, { type: 'application/gpx+xml' })); for (const type of ['dragover', 'drop']) document.body.dispatchEvent(new DragEvent(type, { dataTransfer: data, bubbles: true, cancelable: true })); }, { name: f.name, text: f.buffer.toString() });
  await expect(page.locator('#gpxMsg')).toContainText('Dropped hill added'); await page.getByRole('button', { name: 'Test ride' }).click(); await page.getByRole('button', { name: 'Next climb' }).click(); expect((await state(page)).s).toBeLessThan(3000);
});
