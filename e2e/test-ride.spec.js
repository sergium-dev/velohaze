import { test, expect, state, stored } from './helpers.js';
const slide = (page, name, value) => page.getByRole('slider', { name }).fill(String(value));

test('a test ride tries out physics, place, time and haze', async ({ page }) => {
  await page.goto('/?test&ride=stage');
  await page.getByLabel('Who turns the knob').selectOption('A quick rider'); await page.getByRole('button', { name: '16×' }).click();
  await page.getByRole('button', { name: 'Steepest down' }).click(); expect((await state(page)).s).toBeGreaterThan(1000);
  await expect.poll(async () => (await state(page)).v * 3.6, { intervals: [50] }).toBeGreaterThan(90); // a 100 km/h descent
  await page.getByRole('button', { name: '1×', exact: true }).click(); await slide(page, 'Power in watts', 350); await expect.poll(async () => (await state(page)).power).toBe(350);
  await slide(page, 'Clarity', 20); await expect.poll(async () => (await state(page)).flow).toBe(0.2);
  await page.getByRole('button', { name: 'Power: back to automatic' }).click(); await expect.poll(async () => (await state(page)).power).not.toBe(350);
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
  await page.goto('/#ride'); await page.evaluate(() => localStorage.setItem('velohaze-places', '{"first":{"s":1234,"rides":2,"time":300,"joules":1,"up":1,"matched":1}}')); await page.reload(); const before = await page.evaluate(() => localStorage['velohaze-places']);
  await page.goto('/?test'); expect((await state(page)).s).toBeLessThan(50); await page.getByRole('button', { name: '16×' }).click(); await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Near finish' }).click(); await expect(page.getByRole('heading', { name: 'You made it' })).toBeVisible({ timeout: 20_000 }); await expect(page.locator('#saved')).toHaveText('Test rides aren\'t saved, but you can download this one.');
  await page.getByRole('button', { name: 'Back to menu' }).click(); expect(await stored(page)).toBe(0); expect(await page.evaluate(() => localStorage['velohaze-places'])).toBe(before); await page.goto('/#ride'); await expect(page.locator('#where option:checked')).toHaveText('Continue from 1.2 km');
  await page.locator('#simulate').click(); await expect(page.locator('#lab')).toBeHidden(); await expect(page.locator('#labToggle')).toBeHidden(); expect((await state(page)).s).toBeGreaterThanOrEqual(1234); // an ordinary ride again
});

test('after using a slider with the mouse, the arrow keys still turn the knob', async ({ page }) => {
  await page.goto('/?test'); await page.getByRole('slider', { name: 'Power in watts' }).click(); const { level } = await state(page); await page.keyboard.press('ArrowUp'); expect((await state(page)).level).toBe(level + 1);
  await page.keyboard.press('t'); await expect(page.locator('#lab')).toBeHidden(); await page.keyboard.press('t'); await expect(page.locator('#lab')).toBeVisible();
});

test('nothing overlaps or runs off the screen @touch', async ({ page }) => {
  await page.goto('/?test&ride=stage'); await page.getByRole('button', { name: 'Next climb' }).click(); await expect(page.locator('#cue')).toBeVisible();
  const { width, height } = page.viewportSize(), box = {}; for (const id of ['cue', 'top', 'lab', 'knob', 'nums', 'sim', 'corner']) { box[id] = await page.locator(`#${id}`).boundingBox(); const b = box[id]; expect(b.x >= 0 && b.y >= 0 && b.x + b.width <= width && b.y + b.height <= height, `${id} is on the screen`).toBe(true); }
  const ids = Object.keys(box); for (const a of ids) for (const b of ids) if (a < b) { const p = box[a], q = box[b]; expect(p.x < q.x + q.width && q.x < p.x + p.width && p.y < q.y + q.height && q.y < p.y + p.height, `${a} and ${b} overlap`).toBe(false); }
});

test('the test controls can be used by touch @touch', async ({ page, hasTouch }) => {
  test.skip(!hasTouch, 'needs a touch screen'); await page.goto('/?test'); await page.locator('#labToggle').tap(); if (!await page.locator('#lab').isVisible()) await page.locator('#labToggle').tap(); await page.getByRole('button', { name: 'Next descent' }).tap(); expect((await state(page)).s).toBeGreaterThan(50); await page.getByRole('button', { name: 'Knob +' }).tap(); expect((await state(page)).level).toBe(5);
});

const pixels = (page) => page.evaluate(() => { const { view, st } = window.velohaze, gl = view.gl, w = 64, p = new Uint8Array(4 * w * w); view.draw(st); gl.readPixels(gl.drawingBufferWidth / 2 - w / 2, gl.drawingBufferHeight - w - 4, w, w, gl.RGBA, gl.UNSIGNED_BYTE, p); let sum = 0; p.forEach((x, i) => { if (i % 4 < 3) sum += x; }); return { error: view.info().error, sky: sum / (w * w * 3) }; });
test('the time of day and the weather can be set, and change the picture', async ({ page }) => {
  await page.goto('/?test&hour=12&weather=clear'); const noon = await pixels(page); expect(noon.error).toBe(0); expect(noon.sky).toBeGreaterThan(90);
  await page.getByRole('slider', { name: 'Time of day' }).fill('0'); await expect(page.locator('[data-lab=sky]')).toHaveText('00:00, clear');
  await expect.poll(async () => (await pixels(page)).sky).toBeLessThan(noon.sky * .6);
  for (const kind of ['cloudy', 'overcast', 'drizzle', 'rain', 'snow']) { await page.getByLabel('Weather').selectOption(kind); await expect.poll(() => page.evaluate(() => window.velohaze.st.weather.kind)).toBe(kind); expect((await pixels(page)).error).toBe(0); }
});
test('the top bar keeps to one line and off the numbers at any width', async ({ page }) => {
  await page.goto('/?test');
  for (const width of [375, 480, 634, 768, 820, 1024, 1180, 1440]) { await page.setViewportSize({ width, height: 866 }); const [t, r] = await Promise.all(['top', 'nums'].map((id) => page.locator(`#${id}`).boundingBox())); expect(t.x >= 0 && t.x + t.width <= width && t.height < 60, `one line at ${width}`).toBe(true); expect(t.y + t.height <= r.y || t.x + t.width <= r.x || r.x + r.width <= t.x, `clear of the numbers at ${width}`).toBe(true); }
});
test('an ordinary ride follows the clock on this device', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 5, 15, 23, 30) }); await page.goto('/#ride'); await page.clock.runFor(200);
  const at = () => page.evaluate(() => ({ hour: window.velohaze.st.hour, dark: window.velohaze.st.light.dark })); const night = await at(); expect(night.hour).toBeCloseTo(23.5, 1); expect(night.dark).toBe(1);
  await page.clock.setSystemTime(new Date(2026, 5, 15, 13, 0)); await page.clock.runFor(200); const day = await at(); expect(day.hour).toBeCloseTo(13, 1); expect(day.dark).toBe(0);
});
test('the test controls are filled in from the start', async ({ page }) => {
  await page.goto('/?test'); expect(await page.evaluate(() => { const e = document.getElementById('lab'), t = document.getElementById('labToggle'); if (!e.hidden) t.click(); for (const o of e.querySelectorAll('output')) o.textContent = ''; t.click(); return [...e.querySelectorAll('output')].filter((o) => !o.textContent).length; })).toBe(0);
});
test('first person can be switched on and off, and is remembered', async ({ page }) => {
  await page.goto('/?test'); const b = page.getByLabel('View', { exact: true }), on = () => page.evaluate(() => window.velohaze.st.first); expect(await on()).toBe(false);
  await page.locator('#pause').click(); await b.selectOption('First person'); await page.locator('#resume').click(); await expect.poll(on).toBe(true); expect((await pixels(page)).error).toBe(0);
  await page.goto('/?test'); await expect.poll(on).toBe(true); await page.keyboard.press('v'); await expect.poll(on).toBe(false); await expect(b).toHaveValue('');
});
test('the rider stands up on steep climbs and in a sprint, and otherwise the camera is still', async ({ page }) => {
  const still = { x: 0, y: 0, back: 0, roll: 0, wide: 0, stand: 0, rock: 0 }, pose = () => page.evaluate(() => ({ ...window.velohaze.st.pose })), ride = (s, w) => page.evaluate(([s, w]) => { const v = window.velohaze; v.lab.watts = w; for (let i = 0; i < 160; i++) { v.st.s = s; v.step(0.05); } return { ...v.st.pose }; }, [s, w]);
  await page.goto('/?test'); await page.getByRole('button', { name: '30%: a very steep road' }).click(); expect(await page.evaluate(() => window.velohaze.route.kind)).toBe('steep'); expect(await ride(60, 200)).toEqual(still); expect((await ride(60, 600)).stand).toBeGreaterThan(.9);
  await page.keyboard.press('Escape'); await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible(); const a = await pose(); await page.waitForTimeout(300); expect(await pose()).toEqual(a); await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Steepest up' }).click(); const { s } = await state(page); expect((await ride(s + 200, 150)).stand).toBeGreaterThan(.9); await expect(page.locator('#slope')).toHaveText('30%'); await expect(page.locator('#slopeWay')).toHaveText('uphill'); await page.getByRole('button', { name: 'Steepest down' }).click(); const down = (await state(page)).s; expect(await ride(down + 200, 150)).toEqual(still); await expect(page.locator('#slope')).toHaveText('30%'); await expect(page.locator('#slopeWay')).toHaveText('downhill'); expect((await pixels(page)).error).toBe(0);
  await page.keyboard.press('Escape'); await page.locator('#quit').click(); await page.locator('#quit').click(); await page.goto('/?test#ride'); await page.emulateMedia({ reducedMotion: 'reduce' }); await page.reload(); if (await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches)) expect(await ride(60, 600)).toEqual(still); // an ordinary Firefox can't be told to ask for less motion
});
test('behind the rider, they are in the middle of the picture, on bends too', async ({ page }) => {
  await page.goto('/?test&ride=steep&hour=12&weather=clear'); await page.setViewportSize({ width: 800, height: 600 }); await page.waitForTimeout(200);
  const at = (s) => page.evaluate((s) => { const v = window.velohaze, { gl } = v.view; if (!document.getElementById('lab').hidden) document.getElementById('labToggle').click(); v.lab.watts = 100; v.lab.haze = 1; for (let i = 0; i < 100; i++) { v.st.s = s; v.step(0.05); } v.st.pan = 0; v.st.crank = 0; v.view.draw(v.st); const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px); // the jersey, in sun or shade, is the lowest orange thing; autumn trees further up are just as orange
    let n = 0, sum = 0; for (let y = Math.round(h * .25), top = h * .75; y < top; y++) { let row = 0; for (let x = Math.round(w * .4); x < w * .6; x++) { const i = (y * w + x) * 4; if (px[i] > 80 && px[i] > px[i + 1] * 1.3 && px[i + 1] > px[i + 2] * 1.5) { n++; row++; sum += x; } } if (row > 3) top = Math.min(top, y + h * .1); } return { n, x: sum / n / w }; }, s);
  for (const s of [150, 900, 2300]) { const { n, x } = await at(s); expect(n).toBeGreaterThan(12); expect(Math.abs(x - .5), `${n} at ${s}`).toBeLessThan(.03); }
});
