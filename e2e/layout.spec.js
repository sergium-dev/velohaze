import { test, expect, state } from './helpers.js';
const SIZES = [[1280, 800], [1440, 900], [1920, 1080], [1180, 820], [1080, 810], [1240, 760], [1024, 768], [1000, 700], [900, 640], [821, 1100], [820, 1180], [768, 1024], [634, 866], [560, 800], [430, 932], [390, 844], [390, 667], [375, 667], [900, 800], [844, 390]];
const noWorld = (page) => page.evaluate(() => { window.velohaze.view.draw = () => {}; }); // only the layout is measured, and drawing big windows without a GPU is slow
// which visible parts of the ride's display overlap, or leave the window. The banner is shown with its longest text.
const clashes = (page) => page.evaluate(() => {
  const cue = document.getElementById('cue'), was = cue.hidden; cue.hidden = false; cue.querySelector('b').textContent = 'Turn down to 11'; cue.querySelector('small').textContent = '(−10)'; cue.lastElementChild.textContent = 'in 105 m, gravel ahead'; const toast = document.getElementById('toast'); toast.textContent = 'Heart rate monitor: battery at 15%';
  const seen = [...(document.getElementById('guide').hidden ? ['cue'] : ['guide']), 'top', 'lab', 'knob', 'nums', 'sim', 'corner', 'profile', ...(document.getElementById('dash').checkVisibility({ visibilityProperty: true }) ? ['toast'] : []) /* in small windows the open test controls take the whole screen, and it lies on top of them */].map((id) => [id, document.getElementById(id)]).filter(([, e]) => e.checkVisibility({ visibilityProperty: true })).map(([id, e]) => [id, e.getBoundingClientRect()]), bad = [];
  for (const [id, r] of seen) { if (r.left < 0 || r.top < 0 || r.right > innerWidth + .5 || r.bottom > innerHeight + .5) bad.push(`${id} leaves the window`); for (const [other, q] of seen) if (id < other && r.left < q.right && q.left < r.right && r.top < q.bottom && q.top < r.bottom) bad.push(`${id} over ${other}`); }
  for (const c of document.querySelectorAll('[data-num]')) if (c.offsetWidth && [...c.children].some((e) => e.scrollWidth > e.clientWidth)) bad.push(`${c.dataset.num} is wider than its box`);
  const guide = document.getElementById('guide'); if (guide.checkVisibility({ visibilityProperty: true })) { const g = guide.getBoundingClientRect(), box = (id) => document.getElementById(id).getBoundingClientRect(), time = box('gLeft'); for (const e of guide.querySelectorAll('#gHead>*,#gHeart,#gauges>div,#gauges b,#gauges span')) { const r = e.getBoundingClientRect(); if (r.width && (r.left < g.left || r.right > g.right + .5 || r.bottom > g.bottom + .5)) bad.push(`${e.id || e.className || e.tagName} leaves the workout panel`); } const heart = document.getElementById('gHeart'); if (heart.scrollWidth > heart.clientWidth + 1 || (box('gHeart').width && box('gHeart').right > time.left + .5)) bad.push('the heart line runs into the clock'); for (const e of guide.querySelectorAll('#gauges>div')) if (e.offsetWidth && e.children[0].getBoundingClientRect().right > e.children[1].getBoundingClientRect().left) bad.push('a number runs into its aim'); }
  const top = document.getElementById('top'), end = top.lastElementChild.getBoundingClientRect(); if (end.right > innerWidth || top.offsetHeight !== 44) bad.push('top bar does not fit'); cue.hidden = was; toast.textContent = ''; return bad;
});
const guided = async (page, test) => { // a workout, held on a step with every part of its panel showing
  await page.goto(`/?workout=high-gear${test ? '&test' : '#ride'}`); if (!test) await page.locator('#simulate').click(); await noWorld(page); await page.evaluate(() => { const { run } = window.velohaze; run.workout = { ...run.workout, steps: run.workout.steps.map((s) => ({ ...s, tips: [[0, 'Knob up, legs slow. Stay seated and push smoothly all the way round.']] })) }; run.i = 1; run.t = 1; run.began = true; window.velohaze.lab.heart = 150; window.velohaze.bike.heartRate = 150; window.velohaze.bike.heartAt = 1e12; }); await expect(page.locator('#gHeart')).toContainText('aim 1'); await expect(page.locator('#gTip')).toHaveText(/^Knob up/); await expect(page.locator('#gLegs')).toBeVisible();
};
test('the workout panel never covers anything, at any window size', async ({ page }) => {
  await guided(page); const all = {};
  for (const [width, height] of SIZES) { await page.setViewportSize({ width, height }); await page.evaluate(() => { window.velohaze.run.t = 1; }); await page.waitForTimeout(150); const bad = await clashes(page); if (bad.length) all[`${width}x${height}`] = bad; } expect(all).toEqual({});
});
test('the workout panel fits beside the test controls', async ({ page }) => {
  await guided(page, true); const all = {};
  for (const [width, height] of SIZES) { await page.setViewportSize({ width, height }); for (const open of [true, false]) { if (await page.locator('#lab').isVisible() !== open) await page.locator('#labToggle').click(); await page.evaluate(() => { window.velohaze.run.t = 1; }); await page.waitForTimeout(150); const bad = await clashes(page); if (bad.length) all[`${width}x${height} ${open ? 'open' : 'closed'}`] = bad; } } expect(all).toEqual({});
});

test('the display never overlaps itself, at any window size, with test controls open or closed', async ({ page }) => {
  await page.goto('/?test'); await noWorld(page); const all = {};
  for (const [width, height] of SIZES) { await page.setViewportSize({ width, height }); for (const open of [true, false]) { if (await page.locator('#lab').isVisible() !== open) await page.locator('#labToggle').click(); const bad = await clashes(page); if (bad.length) all[`${width}x${height} ${open ? 'open' : 'closed'}`] = bad; } }
  expect(all).toEqual({});
});
test('an ordinary ride fits too', async ({ page }) => {
  await page.goto('/#ride'); await page.locator('#simulate').click(); await noWorld(page); const all = {};
  for (const [width, height] of SIZES) { await page.setViewportSize({ width, height }); const bad = await clashes(page); if (bad.length) all[`${width}x${height}`] = bad; }
  
  expect(all).toEqual({});
});
test('pausing puts the ride display away, and going on brings it back', async ({ page }) => {
  await page.goto('/?test'); const { level } = await state(page); await page.getByRole('button', { name: 'Pause' }).click(); await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible(); await expect(page.locator('#hud')).toBeHidden();
  await page.keyboard.press('ArrowUp'); expect((await state(page)).level).toBe(level); // the knob is out of reach while paused
  await page.getByRole('button', { name: 'Keep riding' }).click(); await expect(page.locator('#hud')).toBeVisible(); await expect(page.getByRole('button', { name: 'Pause' })).toBeFocused(); await page.keyboard.press('ArrowUp'); expect((await state(page)).level).toBe(level + 1);
  await page.keyboard.press('Escape'); await page.getByRole('button', { name: 'End test ride' }).click(); await expect(page.getByRole('dialog', { name: 'Ride ended' })).toBeVisible(); await expect(page.locator('#hud')).toBeHidden();
  await page.getByRole('button', { name: 'Back to menu' }).click(); await page.goto('/#ride'); await page.locator('#simulate').click(); await expect(page.locator('#hud')).toBeVisible(); await page.getByRole('button', { name: 'Knob +' }).click();
});
test('every way to start a ride is in view without scrolling', async ({ page }) => {
  const sizes = [[1280, 800], [1280, 700], [1024, 768], [390, 844]], seen = async (ids) => { for (const [width, height] of sizes) { await page.setViewportSize({ width, height }); for (const id of ids) await expect(page.locator(`#${id}`), `${id} at ${width}x${height}`).toBeInViewport({ ratio: 1 }); } };
  await page.addInitScript(() => Object.defineProperty(navigator, 'bluetooth', { configurable: true, value: location.protocol === 'http:' && sessionStorage.without ? undefined : {} })); await page.goto('/'); await seen(['connectBike', 'connectAll', 'noBike']);
  await page.evaluate(() => { sessionStorage.without = '1'; }); await page.reload(); await expect(page.locator('#connectBike')).toBeHidden(); await expect(page.locator('#help')).toContainText('Chrome'); await seen(['noBike']);
  await page.click('#noBike'); for (const [width, height] of [[1280, 700], [390, 844], [375, 667]]) { await page.setViewportSize({ width, height }); await expect(page.locator('#start')).toBeInViewport({ ratio: 1 }); }
});
test('the rider stands clear of the menu, and in the middle once riding', async ({ page }) => {
  await page.goto('/#ride'); const pan = () => page.evaluate(() => window.velohaze.st.pan * innerWidth / 2); await expect.poll(pan).toBeCloseTo(200, 0);
  await page.locator('#simulate').click(); await expect.poll(pan).toBe(0); await page.setViewportSize({ width: 390, height: 844 }); await page.keyboard.press('Escape'); await page.waitForTimeout(300); expect(await pan()).toBe(0);
});
test('the numbers stay readable over a white sky, and dragging does not select them', async ({ page }) => {
  await page.goto('/?test');
  const seen = await page.evaluate(() => ['nums', 'corner'].flatMap((id) => [...document.getElementById(id).querySelectorAll('b, small, small span')].map((e) => {
    const nums = (c) => c.match(/[\d.]+/g).map(Number), [r, g, b, a = 1] = nums(getComputedStyle(document.getElementById(id)).backgroundColor), lum = (c) => c.map((x) => x / 255).map((x) => (x <= .04045 ? x / 12.92 : ((x + .055) / 1.055) ** 2.4)).reduce((n, x, i) => n + x * [.2126, .7152, .0722][i], 0);
    const back = lum([r, g, b].map((x) => x * a + 255 * (1 - a))), ink = lum(nums(getComputedStyle(e).color).slice(0, 3)); return (ink + .05) / (back + .05); }))); // white is brighter than snow or sky ever gets
  expect(Math.min(...seen)).toBeGreaterThan(4.5);
  const box = await page.locator('#nums').boundingBox(); await page.mouse.move(box.x + 5, box.y + 5); await page.mouse.down(); await page.mouse.move(box.x + 180, box.y + 120, { steps: 4 }); await page.mouse.up(); expect(await page.evaluate(() => String(getSelection()))).toBe('');
});
test('the test controls fit at 1280 by 800, and the banner is centred once they are closed', async ({ page }) => {
  await page.goto('/?test'); expect(await page.locator('#lab').evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0);
  await page.getByText('Diagnostics').click(); await expect(page.locator('[data-lab=fps]')).toBeVisible(); await page.locator('#labToggle').click(); await expect(page.locator('#labToggle')).toHaveText('Test controls');
  const middle = await page.evaluate(() => { const c = document.getElementById('cue'); c.hidden = false; const r = c.getBoundingClientRect(); return r.left + r.width / 2; }); expect(middle).toBeCloseTo(640, 0);
  await page.setViewportSize({ width: 390, height: 844 }); await expect(page.locator('#labToggle span')).toBeHidden(); await page.locator('#labToggle').click(); await expect(page.locator('#labToggle span')).toBeHidden(); await expect(page.locator('#labToggle b')).toHaveText('Hide');
});
test('bikes with many levels keep the knob box small', async ({ page }) => {
  await page.goto('/#ride'); await page.locator('#simulate').click();
  for (const max of [8, 11, 16, 24, 100]) { await page.evaluate((n) => { window.velohaze.bike.max = n; window.velohaze.bike.level = n / 2; }, max); await expect(page.locator('#cells')).toHaveAttribute('data-n', String(max)); await expect(page.locator('#cells i')).toHaveCount(max > 16 ? 2 : max);
    const [k, c] = await page.evaluate(() => ['knob', 'cells'].map((id) => document.getElementById(id)).map((e) => ({ w: e.offsetWidth, over: e.scrollWidth - e.clientWidth }))); expect(k.w).toBeLessThanOrEqual(480); expect(k.over).toBeLessThanOrEqual(0); expect(c.over).toBeLessThanOrEqual(5); }
  await expect.poll(() => page.locator('#cells i.on').evaluate((e) => e.style.width)).toBe('50%');
});

test('menus are big enough to tap and show one arrow', async ({ page }) => {
  for (const [where, ids] of [['ride', ['road', 'plan']], ['settings', ['trainer', 'sound']]]) { await page.goto(`/#${where}`); await page.reload(); for (const id of ids) { const m = page.locator(`#${id}`); expect((await m.boundingBox()).height, id).toBeGreaterThanOrEqual(43.5); expect((await m.boundingBox()).height, id).toBeLessThan(50); await expect(m).toHaveCSS('appearance', 'none'); await expect(m).toHaveCSS('background-image', /svg/); } }
});
