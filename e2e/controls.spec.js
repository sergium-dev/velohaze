import { test, expect, state, gpx, enter } from './helpers.js';
const inPage = (page, f, arg) => page.evaluate(f, arg);

test('dragging a slider takes over from the game, and Auto or Reset all hands it back', async ({ page }) => {
  await page.goto('/?test'); const lab = async () => (await state(page)).lab, slide = (name, v) => page.getByRole('slider', { name }).fill(String(v)); expect(await lab()).toMatchObject({ watts: null, haze: null, hour: null });
  await expect(page.getByRole('button', { name: 'Reset all' })).toBeDisabled(); await slide('Power in watts', 200); await expect(page.locator('[data-lab=wattsOut]')).toHaveText('200 W'); await slide('Clarity', 80); expect(await lab()).toMatchObject({ watts: 200, haze: 0.8 });
  await page.getByRole('button', { name: 'Power: back to automatic' }).click(); expect((await lab()).watts).toBe(null); await expect(page.locator('[data-lab=wattsOut]')).toContainText('auto');
  const dark = async (name) => { await page.getByRole('button', { name, exact: true }).click(); await page.waitForTimeout(100); return inPage(page, () => window.velohaze.st.light.dark); };
  expect(await dark('Noon')).toBe(0); expect(await dark('Night')).toBe(1); for (const name of ['Dawn', 'Dusk']) expect(await dark(name)).toBeLessThan(0.5);
  await page.getByLabel('Weather').selectOption('rain'); await page.getByRole('button', { name: 'Reset all' }).click(); expect(await lab()).toMatchObject({ watts: null, haze: null, hour: null, weather: null }); await expect(page.getByRole('button', { name: 'Reset all' })).toBeDisabled();
});
test('shortcuts work with Caps Lock on, and are listed', async ({ page, hasTouch }) => {
  await page.goto('/?test'); const first = () => inPage(page, () => window.velohaze.st.first); await page.keyboard.press('V'); await expect.poll(first).toBe(true); await expect(page.locator('#toast')).toHaveText('First-person view (V)'); await expect(page.locator('#view')).toHaveAttribute('aria-label', /rider's eyes/); await page.keyboard.press('V'); await expect.poll(first).toBe(false); await expect(page.locator('#toast')).toBeHidden();
  await page.keyboard.press('T'); await expect(page.locator('#lab')).toBeHidden(); await page.keyboard.press('?'); await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible(); if (!hasTouch) await expect(page.getByText('More or less resistance')).toBeVisible(); await page.keyboard.press('Escape'); await expect(page.locator('#hud')).toBeVisible();
  for (const key of ['P', 'Space']) { await page.keyboard.press(key); await expect(page.getByRole('dialog', { name: 'Paused' })).toBeVisible(); await page.keyboard.press(key); await expect(page.locator('#hud')).toBeVisible(); }
});
test('muting goes back to the sound you had', async ({ page }) => {
  await page.goto('/#settings'); await page.locator('#sound').selectOption('ambient'); await page.goto('/#ride'); await page.locator('#simulate').click(); const mode = () => inPage(page, () => window.velohaze.audio.state.mode);
  await page.keyboard.press('m'); expect(await mode()).toBe('off'); await page.keyboard.press('m'); expect(await mode()).toBe('ambient'); await page.locator('#pause').click(); await page.getByLabel('Sound').last().selectOption('off'); await page.locator('#resume').click(); expect(await mode()).toBe('off'); await page.keyboard.press('m'); expect(await mode()).toBe('ambient');
  await page.locator('#pause').click(); await page.getByRole('button', { name: 'Mute', exact: true }).click(); expect(await mode()).toBe('off'); await page.getByRole('button', { name: 'Unmute' }).click(); expect(await mode()).toBe('ambient'); await expect(page.locator('#sound2')).toHaveValue('ambient');
});
test('a file held over the menu shows where to drop it', async ({ page }) => {
  await page.goto('/#ride'); const over = () => inPage(page, () => { const d = new DataTransfer(); d.items.add(new File(['x'], 'a.gpx')); dispatchEvent(new DragEvent('dragover', { dataTransfer: d, cancelable: true })); });
  await over(); await expect(page.locator('#drop')).toBeVisible(); await expect(page.locator('#drop')).toBeHidden(); // it leaves when the file does
  await page.locator('#simulate').click(); await over(); await expect(page.locator('#drop')).toBeHidden();
});
test('the banner says how far to turn, and screen readers hear each change once', async ({ page }) => {
  await page.goto('/?test&ride=valley&at=17000'); await expect(page.locator('#cue')).toBeVisible(); const { level, want } = await inPage(page, () => { const { bike, look } = window.velohaze; return { level: bike.level, want: look().want }; });
  await expect(page.locator('#cue small')).toHaveText(`(${want > level ? '+' : '−'}${Math.abs(want - level)})`); expect(await page.locator('#cue').getAttribute('role')).toBe(null);
  const said = await inPage(page, async () => { const e = document.getElementById('say'), all = [e.textContent]; const w = new MutationObserver(() => all.push(e.textContent)); w.observe(e, { childList: true, characterData: true, subtree: true }); await new Promise((r) => setTimeout(r, 2000)); return all; }); expect(said[0]).toMatch(/^Turn (up|down) to \d+$/); expect(said.length).toBeLessThanOrEqual(3);
});
test('the banner says what is at stake once the haze closes in', async ({ page }) => {
  await page.goto('/?test&at=1000'); const why = page.locator('#cue span'), set = (v) => inPage(page, (v) => { const { bike, st, look } = window.velohaze; bike.level = v ? look().want : look().want + 3; st.f.since = 0; }, v);
  await set(true); await expect(page.locator('#knobText')).toHaveText(/just right$/); await expect(page.locator('#slope')).toHaveText(/^\d+%$/); await expect(page.locator('#slopeWay')).toHaveText(/^(uphill|downhill|flat)$/); await set(false); await expect(page.locator('#knobText')).toHaveText(/^Level \d+ → \d+$/); await inPage(page, () => { window.velohaze.st.f.since = 4; }); await expect(why).toHaveText('to match the land'); await inPage(page, () => { window.velohaze.st.f.since = 20; }); await expect(why).toHaveText('to lift the haze');
});
test('a test ride can be dragged along the hills, an ordinary one can not', async ({ page }) => {
  const drag = async () => { const b = await page.locator('#profile').boundingBox(); await page.mouse.move(b.x + b.width * .3, b.y + 20); await page.mouse.down(); await page.mouse.move(b.x + b.width * .5, b.y + 20, { steps: 3 }); await page.mouse.up(); return (await state(page)).s; };
  await page.goto('/?test&ride=valley'); const s = await drag(); expect(s).toBeGreaterThan(19500); expect(s).toBeLessThan(20500); await page.goto('/?ride=valley#ride'); await page.locator('#simulate').click(); expect(await drag()).toBeLessThan(100);
});
test('a climb level below the flat one is pointed out', async ({ page }) => {
  await page.goto('/#settings'); await enter(page.getByLabel('Hard but doable on a climb'), '3'); await expect(page.locator('#knobMsg')).toContainText('higher than 4, so rides will use 5'); await expect(page.locator('#climb')).toHaveAttribute('aria-invalid', 'true'); await enter(page.getByLabel('Hard but doable on a climb'), '9'); await expect(page.locator('#knobMsg')).toBeHidden();
});

test('a test ride has a made-up heart rate that can be set, and its files can be downloaded', async ({ page }) => {
  await page.goto('/#settings'); await enter(page.getByLabel('Highest heart rate'), '200'); await page.reload(); await expect(page.locator('#maxHr')).toHaveValue('200'); await page.goto('/?test');
  await expect(page.locator('#bpm')).toHaveText(/^\d+$/); await page.getByRole('slider', { name: 'Heart rate' }).fill('185'); await expect(page.locator('#bpm')).toHaveText('185'); await expect(page.locator('#zone')).toHaveText('Z5');
  await page.getByRole('button', { name: '16×' }).click(); await expect.poll(async () => (await state(page)).readings, { timeout: 20_000 }).toBeGreaterThan(40); await page.locator('#pause').click(); await expect(page.locator('#stats2')).toContainText('Normalized power'); await expect(page.locator('#stats2')).toContainText('Left / right legs'); await page.getByRole('button', { name: 'End test ride' }).click();
  const wait = page.waitForEvent('download'); await page.getByText('Download this ride').click(); await page.locator('#done').getByRole('button', { name: 'Download CSV' }).click(); expect(await (await import('node:fs/promises')).readFile(await (await wait).path(), 'utf8')).toMatch(/,185,\d+(\.\d)?,\n/); await page.getByRole('button', { name: 'Back to menu' }).click(); await page.getByRole('button', { name: 'History' }).click(); await expect(page.locator('#histEmpty')).toBeVisible();
});
test('an ordinary ride without a monitor shows no heart rate', async ({ page }) => { await page.goto('/#ride'); await page.locator('#simulate').click(); await page.waitForTimeout(500); await expect(page.locator('#heartRow')).toBeHidden(); });
