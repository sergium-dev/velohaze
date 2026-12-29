import { test, expect } from './helpers.js';
// Saves made-up rides through the app's own code: [days ago, minutes, watts, simulated]
const add = (page, rides, ftp = 200) => page.evaluate(async ([rides, ftp]) => {
  const { saveRide } = await import('/src/store.js'), { summary } = await import('/src/metrics.js');
  for (const [i, [ago, minutes, watts, simulated = false]] of rides.entries()) {
    const day = new Date(); day.setHours(0, 0, 0, 0); day.setDate(day.getDate() - ago); const start = day / 1000 + 1, time = minutes * 60, samples = Array.from({ length: time }, (_, k) => [start + k, k * 8, 8, watts, 80, 5, 5, 1, k % 100, 0, 0, 0, 0, k ? 0 : 1, 140, null, null]);
    await saveRide({ id: `r${i}`, version: 1, route: 'first', slug: 'first', name: `Ride ${i}`, tz: 0, bike: 'Bike', simulated, from: 0, start, end: start + time - 1, totals: { distance: time * 8, time, joules: time * watts, up: 100 + i, down: 0, matched: time * 4, ...summary(samples, { time, ftp, maxHr: 180 }), ftp, kcal: 0 } }, samples);
  }
}, [rides, ftp]);
const tile = (page, name) => page.locator('#tiles > div').filter({ hasText: name });

test('the history page adds up, compares and filters', async ({ page }) => {
  await page.goto('/'); await add(page, [[1, 30, 200], [2, 30, 150], [40, 30, 100], [1, 30, 400, true]]); await page.getByRole('button', { name: 'History' }).click();
  await expect(page.getByRole('heading', { name: 'Ride history' })).toBeFocused(); await expect(tile(page, 'Rides')).toContainText('3'); await expect(tile(page, 'Distance')).toContainText('43.2 km'); await expect(tile(page, 'Matched the land')).toContainText('50%'); await expect(page.locator('#volumeChart .cols i')).toHaveCount(13);
  await page.getByRole('radio', { name: '4 weeks' }).check(); await expect(tile(page, 'Rides')).toContainText('1 more'); await expect(tile(page, 'Distance')).toContainText('28.8 km'); await expect(page.locator('#versus')).toHaveText('Compared with the 4 weeks before.'); await expect(page.locator('#rideList details')).toHaveCount(2);
  await expect(page.locator('#bests')).toContainText('200 W'); await expect(page.locator('#bests')).not.toContainText('400 W'); await page.getByLabel('Count 1 ride on the simulated bike').check(); await expect(page.locator('#bests')).toContainText('400 W'); await expect(tile(page, 'Rides')).toContainText('3');
  await page.getByLabel('What the bars show').selectOption('Climbing'); await expect(page.locator('#volumeTitle')).toHaveText('Climbing per day'); await expect(page.locator('#powerZonesBars')).toContainText('Threshold'); await expect(page.locator('#heartZonesBars')).toContainText('1 h 30, 100%');
});
test('charts answer to the mouse and the keyboard, and lead to the ride', async ({ page }) => {
  await page.goto('/'); await add(page, [[1, 30, 200], [2, 30, 150], [3, 30, 100]]); await page.goto('/#history'); const chart = page.locator('#trendChart .area'), tip = chart.locator('.tip'); await expect(chart).toBeVisible(); await expect(tip).toBeHidden();
  await chart.hover({ position: { x: 4, y: 60 } }); await expect(tip).toContainText('100 W'); await chart.focus(); await page.keyboard.press('ArrowRight'); await expect(tip).toContainText('150 W'); await page.keyboard.press('ArrowRight'); await expect(tip).toContainText('200 W');
  await page.keyboard.press('Escape'); await expect(tip).toBeHidden(); await expect(page.locator('#history')).toBeVisible(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter'); const open = page.locator('#rideList details[open]'); await expect(open).toHaveCount(1); await expect(open).toContainText('Ride 0'); await expect(open.locator('.curves .chart')).toHaveCount(3);
  await page.getByRole('button', { name: /^Open the ride from/ }).last().click(); await expect(open.first()).toBeVisible();
});
test('the page can suggest an FTP, and uses it', async ({ page }) => {
  await page.goto('/'); await add(page, [[1, 25, 200], [3, 25, 180]], null); await page.getByRole('button', { name: 'History' }).click(); await expect(page.locator('#ftpSay')).toContainText('about 190 W'); await expect(tile(page, 'Training stress')).toHaveCount(0);
  await page.getByRole('button', { name: 'Use it' }).click(); await expect(tile(page, 'Training stress')).toBeVisible(); await expect(page.locator('#shapeNow')).toContainText('Fitness'); await expect(page.locator('#ftpTip')).toBeHidden(); await page.reload(); await expect(page.locator('#ftp')).toHaveValue('190');
});
test('getting in and out: the Back button, Esc, and an empty history', async ({ page }) => {
  await page.goto('/'); await page.getByRole('button', { name: 'History' }).click(); await expect(page.locator('#histEmpty')).toBeVisible(); await expect(page.locator('#histBody')).toBeHidden(); await page.evaluate(() => history.back()); await expect(page.locator('#menu')).toBeVisible(); await expect(page.locator('#history')).toBeHidden();
  await page.getByRole('button', { name: 'History' }).click(); await page.keyboard.press('Escape'); await expect(page.getByRole('button', { name: 'History' })).toBeFocused(); expect(await page.evaluate(() => location.hash)).toBe('');
});
test('old rides without extras are shown, and nothing sticks out on any screen', async ({ page }) => {
  await page.goto('/'); await add(page, [[0, 1, 90], [100, 30, 210], [500, 90, 180]]); await page.evaluate(() => new Promise((ok) => { const q = indexedDB.open('velohaze'); q.onsuccess = () => { const tx = q.result.transaction('rides', 'readwrite'), s = tx.objectStore('rides'), g = s.get('r2'); g.onsuccess = () => { const { distance, time, joules, up, down, matched } = g.result.totals; s.put({ ...g.result, totals: { distance, time, joules, up, down, matched } }); }; tx.oncomplete = () => { q.result.close(); ok(); }; }; }));
  await page.goto('/#history'); await page.getByRole('radio', { name: 'All time' }).check(); await expect(page.locator('#rideList details')).toHaveCount(3); await expect(page.locator('#bests')).toContainText('1 h 30'); await page.locator('#rideList summary').last().click(); await expect(page.locator('#rideList details[open]')).not.toContainText(/NaN|undefined|null/); await expect(page.locator('#histNumbers')).not.toContainText(/NaN|undefined|Infinity/);
  for (const [width, height] of [[1280, 800], [820, 1180], [390, 844], [320, 568], [844, 390]]) { await page.setViewportSize({ width, height }); const wide = await page.evaluate(() => { const H = document.getElementById('history'); return [H.scrollWidth - H.clientWidth, H.scrollHeight - Math.ceil(H.firstElementChild.getBoundingClientRect().height)]; }); expect(wide[0], `${width} wide`).toBe(0); expect(wide[1], `nothing hangs below at ${width}`).toBeLessThanOrEqual(1); }
});

test('missing numbers lead to Settings, and Back leads to the history again', async ({ page }) => {
  await page.goto('/'); await add(page, [[1, 10, 200]], null); await page.click('#toHistory'); await expect(page.locator('#history')).not.toContainText('Your zones'); const open = page.locator('#shapeSettings'); await expect(open).toBeVisible(); await open.click();
  await expect(page.locator('#ftp')).toBeFocused(); await expect(page.locator('#history')).toBeHidden(); await page.locator('#settings .back').click(); await expect(page.locator('#histTitle')).toBeVisible();
  await page.getByRole('button', { name: 'Back to menu' }).click(); await expect(page.locator('#connect')).toBeVisible(); await expect(page.locator('#toHistory')).toBeFocused();
});

test('a very short first ride gets charts without repeated labels', async ({ page }) => {
  await page.goto('/'); await add(page, [[0, 0.6, 60]]); await page.getByRole('button', { name: 'History' }).click(); await page.locator('#rideList summary').first().click(); await expect(page.locator('.curves .area')).toHaveCount(3);
  for (const what of ['distance', 'time', 'up']) { await page.locator('#volume').selectOption(what); const twice = await page.evaluate(() => [...document.querySelectorAll('#history .area')].flatMap((a) => ['.rule', '.when'].map((q) => [...a.querySelectorAll(q)].map((x) => x.textContent))).filter((l) => new Set(l).size < l.length)); expect(twice, what).toEqual([]); }
});

test('the history page says why heart rate choices are off', async ({ page }) => {
  await page.goto('/'); await add(page, [[0, 10, 100]]); await page.evaluate(async () => { const { listRides, loadSamples, saveRide } = await import('/src/store.js'); const [r] = await listRides(), s = await loadSamples(r.id); await saveRide({ ...r, totals: { ...r.totals, avgHr: null, maxHr: null } }, s); });
  await page.getByRole('button', { name: 'History' }).click(); await expect(page.locator('#trend option[value=hr]')).toBeDisabled(); await expect(page.locator('#trendHint')).toContainText('need a ride with a heart rate monitor');
});

test('dates under the charts still fit after the window gets narrow', async ({ page }) => {
  await page.goto('/'); await add(page, [[0, 10, 100], [50, 10, 100]]); await page.getByRole('button', { name: 'History' }).click(); await expect(page.locator('#volumeChart .when').first()).toBeVisible(); await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll('#histBody .area')].filter((a) => { const r = [...a.querySelectorAll('.when')].map((x) => x.getBoundingClientRect()); return r.some((x, i) => i && x.left < r[i - 1].right + 6); }).length)).toBe(0);
});
