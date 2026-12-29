import { test, expect } from './helpers.js';
const shown = (page, where = 'nums') => page.evaluate((w) => [...document.querySelectorAll(`#${w} > div`)].filter((e) => e.offsetWidth).map((e) => e.dataset.num), where);
const pick = (page, n, name) => page.getByRole('combobox', { name: `Top ${n}`, exact: true }).selectOption(name);
test('the numbers are at the top, in the middle, and the rider chooses them', async ({ page }) => {
  await page.goto('/#ride'); await page.locator('#simulate').click(); await expect.poll(() => shown(page)).toEqual(['cadence', 'power', 'togo']); /* and heart rate, with a monitor */ expect(await shown(page, 'corner')).toEqual(['time', 'speed', 'slope', 'climbed']);
  const box = await page.locator('#nums').boundingBox(); expect(box.x + box.width / 2).toBeCloseTo(page.viewportSize().width / 2, 0); expect(box.y).toBeLessThan(80);
  await page.keyboard.press('Escape'); await page.locator('#numbersPause summary').click(); const corner = page.getByRole('combobox', { name: 'Bottom left 1' }); await expect(corner).toHaveValue('time'); await pick(page, 2, 'Time'); await expect(corner).toHaveValue('cadence'); await pick(page, 3, 'Speed'); await expect(page.getByRole('combobox', { name: 'Bottom left 2' })).toHaveValue('power'); await pick(page, 8, 'Climbed');
  await page.locator('#resume').click(); expect(await shown(page)).toEqual(['time', 'speed', 'togo', 'climbed']); expect(await shown(page, 'corner')).toEqual(['cadence', 'power', 'slope']);
  await page.keyboard.press('Escape'); await page.locator('#quit').click(); await expect(page.locator('#doneTitle')).toHaveText('Ride ended'); await expect(page.locator('#numbersPause')).toBeHidden(); // the choice is back in Settings
  await page.goto('/?again#settings'); await expect(page.getByRole('combobox', { name: 'Top 2', exact: true })).toHaveValue('time'); await page.locator('#usualNumbers').click(); await expect(page.getByRole('combobox', { name: 'Top 1', exact: true })).toHaveValue('heart'); await expect(page.locator('#usualNumbers')).toBeHidden();
});
test('all twelve numbers fit at every size, and nothing overlaps', async ({ page }) => {
  await page.goto('/?test&ride=stage&at=120000'); for (const [i, n] of ['Time', 'Heart rate', 'Distance to go', 'Climbed', 'Average speed', 'Average power', 'Distance', 'Power', 'Watts per kg', 'Speed', 'Slope', 'Cadence'].entries()) { await page.evaluate(([i, n]) => { const x = document.querySelectorAll('#numbersList select')[i]; x.value = [...x.options].find((o) => o.text === n).value; x.onchange(); }, [i, n]); }
  await page.locator('#labToggle').click(); await page.evaluate(() => { document.getElementById('showHour').click(); const { st, bike } = window.velohaze; st.ride = 36000; st.up = 10234; st.joules = 5e6; st.start = 0; bike.level = 1; document.getElementById('toast').textContent = 'Targets at 105%'; });
  for (const [width, height] of [[1600, 900], [1280, 800], [1100, 700], [1024, 768], [821, 800], [768, 1024], [390, 844], [360, 640], [844, 390]]) {
    await page.setViewportSize({ width, height }); await page.waitForTimeout(150);
    const bad = await page.evaluate(() => { const at = ['#nums', '#knob', '#cue', '#top', '#hour', '#sim', '#corner', '#profile'].map((q) => [q, document.querySelector(q)]).filter(([, e]) => e.offsetWidth).map(([q, e]) => [q, e.getBoundingClientRect(), e.scrollWidth - e.clientWidth]), out = []; at.forEach(([q, a, over], i) => { if (a.left < 0 || a.right > innerWidth || a.top < 0 || a.bottom > innerHeight || over > 0) out.push(`${q} sticks out`); for (const [p, b] of at.slice(i + 1)) if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`${q} over ${p}`); }); return out; });
    expect(bad, `${width}x${height}`).toEqual([]);
  }
});
// How often rain would be snow, for a device in this time zone on this day, with or without a GPX route
const snowy = async (browser, timezoneId, when, at) => { const c = await browser.newContext({ timezoneId }), page = await c.newPage(); await page.clock.install({ time: new Date(when) }); await page.goto('/#ride');
  if (at) { const pts = Array.from({ length: 200 }, (_, i) => `<trkpt lat="${at[0] + i * .0002}" lon="${at[1]}"><ele>${at[2]}</ele></trkpt>`).join(''); await page.locator('#gpx').setInputFiles({ name: 'r.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(`<gpx><trk><name>R</name><trkseg>${pts}</trkseg></trk></gpx>`) }); await page.clock.runFor(300); await expect(page.locator('#gpxMsg')).toContainText('R added'); }
  await page.clock.runFor(300); const n = await page.evaluate(() => window.velohaze.snowy()); await c.close(); return n; };
test('snow follows the place and the season', async ({ browser }) => {
  const [oslo, oslosummer, mallorca, alps, sydney] = await Promise.all([snowy(browser, 'Europe/Oslo', '2026-01-15T12:00:00Z'), snowy(browser, 'Europe/Oslo', '2026-07-15T12:00:00Z'), snowy(browser, 'Europe/Oslo', '2026-01-15T12:00:00Z', [39.6, 2.9, 100]), snowy(browser, 'Europe/Madrid', '2026-01-15T12:00:00Z', [45.1, 6.1, 1800]), snowy(browser, 'Europe/Oslo', '2026-01-15T12:00:00Z', [-33.9, 151.2, 100])]);
  expect(oslo).toBeGreaterThan(.95); expect(oslosummer).toBe(0); expect(mallorca).toBe(0); expect(alps).toBeGreaterThan(.95); expect(sydney).toBe(0);
});
