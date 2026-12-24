import { test, expect, state, stored } from './helpers.js';
const slide = (page, name, value) => page.getByRole('slider', { name }).fill(String(value));

test('a test ride tries out physics, place, time and haze', async ({ page }) => {
  await page.goto('/?ride=stage'); await page.getByRole('button', { name: 'Test ride' }).click();
  await page.getByLabel('Who turns the knob').selectOption('A quick rider'); await page.getByRole('button', { name: '16×' }).click();
  await page.getByRole('button', { name: 'Steepest down' }).click(); expect((await state(page)).s).toBeGreaterThan(1000);
  await expect.poll(async () => (await state(page)).v * 3.6, { intervals: [50] }).toBeGreaterThan(90); // a 100 km/h descent
  await page.getByRole('button', { name: '1×', exact: true }).click(); await page.getByText('Set the power').click(); await slide(page, 'Power in watts', 350); await expect.poll(async () => (await state(page)).power).toBe(350);
  await page.getByText('Set the haze').click(); await slide(page, 'How clear the haze is', 20); await expect.poll(async () => (await state(page)).flow).toBe(0.2);
  await page.getByText('Set the power').click(); await expect.poll(async () => (await state(page)).power).not.toBe(350);
  await slide(page, 'Place on the route', 150000); expect((await state(page)).s).toBeGreaterThanOrEqual(150000);
});

test('time can be slowed and sped up', async ({ page }) => {
  await page.goto('/?test'); const rate = () => page.evaluate(async () => { const { st } = window.velohaze, a = st.time, t = performance.now(); await new Promise((r) => setTimeout(r, 1500)); return (st.time - a) / (performance.now() - t) * 1000; });
  for (const [name, want] of [['¼×', 0.25], ['4×', 4], ['16×', 16]]) { await page.getByRole('button', { name, exact: true }).click(); const got = await rate(); expect(got).toBeGreaterThan(want * 0.85); expect(got).toBeLessThan(want * 1.15); }
});

test('a late rider loses the haze, a quick one clears it', async ({ page }) => {
  const clear = async (rider) => { await page.goto('/?test&ride=valley'); await page.locator('#labRider').selectOption(rider); return page.evaluate(() => { const v = window.velohaze; while (v.st.s < 8000) v.step(0.05); return v.st.f.clear / v.st.s; }); }; // 8 km, ridden without drawing it
  const quick = await clear('ready'), late = await clear('late'); expect(quick).toBeGreaterThan(0.85); expect(late).toBeLessThan(quick - 0.1);
});

test('a test ride can be finished, and nothing about it is saved', async ({ page }) => {
  await page.goto('/'); await page.evaluate(() => localStorage.setItem('velohaze-places', '{"first":{"s":1234,"rides":2,"time":300,"joules":1,"up":1,"matched":1}}')); await page.reload(); const before = await page.evaluate(() => localStorage['velohaze-places']);
  await page.getByRole('button', { name: 'Test ride' }).click(); expect((await state(page)).s).toBeLessThan(50); await page.getByRole('button', { name: '16×' }).click(); await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Near finish' }).click(); await expect(page.getByRole('heading', { name: 'You made it' })).toBeVisible({ timeout: 20_000 }); await expect(page.locator('#saved')).toHaveText('Test rides aren\'t saved.'); await expect(page.locator('#files')).toBeHidden();
  await page.getByRole('button', { name: 'Back to menu' }).click(); await expect(page.locator('#rides')).toBeHidden(); expect(await stored(page)).toBe(0); expect(await page.evaluate(() => localStorage['velohaze-places'])).toBe(before); await expect(page.getByText('Continue from 1.2 km')).toBeVisible();
  await page.getByRole('button', { name: 'Ride without a bike' }).click(); await expect(page.locator('#lab')).toBeHidden(); await expect(page.locator('#labToggle')).toBeHidden(); expect((await state(page)).s).toBeGreaterThanOrEqual(1234); // an ordinary ride again
});

test('after using a slider with the mouse, the arrow keys still turn the knob', async ({ page }) => {
  await page.goto('/?test'); await page.getByText('Set the power').click(); await page.getByRole('slider', { name: 'Power in watts' }).click(); const { level } = await state(page); await page.keyboard.press('ArrowUp'); expect((await state(page)).level).toBe(level + 1);
  await page.keyboard.press('t'); await expect(page.locator('#lab')).toBeHidden(); await page.keyboard.press('t'); await expect(page.locator('#lab')).toBeVisible();
});

test('nothing overlaps or runs off the screen @touch', async ({ page }) => {
  await page.goto('/?test&ride=stage'); await page.getByRole('button', { name: 'Next climb' }).click(); await expect(page.locator('#cue')).toBeVisible();
  const { width, height } = page.viewportSize(), box = {}; for (const id of ['cue', 'top', 'lab', 'knob', 'left', 'right']) { box[id] = await page.locator(`#${id}`).boundingBox(); const b = box[id]; expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height, `${id} is on the screen`).toBe(true); }
  const ids = Object.keys(box); for (const a of ids) for (const b of ids) if (a < b) { const p = box[a], q = box[b]; expect(p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height, `${a} and ${b} overlap`).toBe(false); }
});

test('the test controls can be used by touch @touch', async ({ page, hasTouch }) => {
  test.skip(!hasTouch, 'needs a touch screen'); await page.goto('/'); await page.getByRole('button', { name: 'Test ride' }).tap(); await page.getByRole('button', { name: 'Next descent' }).tap(); expect((await state(page)).s).toBeGreaterThan(50); await page.getByRole('button', { name: 'Knob +' }).tap(); expect((await state(page)).level).toBe(5);
});
