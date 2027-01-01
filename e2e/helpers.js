import { test as base, expect } from '@playwright/test';
// Every test also fails if the page logs an error. Firefox's own remote control (juggler) sometimes logs that it was cut short by a new page: that isn't ours
const ours = (text) => !text.includes('chrome://juggler/');
export const test = base.extend({ page: async ({ page }, use) => { const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && ours(m.text())) errors.push(m.text()); }); await use(page); expect(errors, 'errors on the page').toEqual([]); } });
export { expect };
export const state = (page) => page.evaluate(() => { const { st, bike, lab } = window.velohaze; return { s: st.s, v: st.v, flow: st.flow, level: bike?.level, power: bike?.power, cadence: bike?.cadence, writes: window.fakeBike?.writes, lab: { ...lab }, readings: window.velohaze.rec?.samples.length }; });
// Types over what's in a number box, the way a person does. fill() adds to it instead when the tests drive an ordinary Firefox
export const enter = async (box, value) => { await box.click(); await box.press('ControlOrMeta+a'); await box.pressSequentially(String(value)); };
export const riding = (page) => expect.poll(async () => (await state(page)).v).toBeGreaterThan(1);
export const readings = (page, n) => expect.poll(async () => (await state(page)).readings, { timeout: 20_000 }).toBeGreaterThanOrEqual(n);
export const stored = (page) => page.evaluate(() => new Promise((yes, no) => { const q = indexedDB.open('velohaze'); q.onerror = () => no(q.error); q.onsuccess = () => { const all = q.result.transaction('rides').objectStore('rides').getAll(); all.onsuccess = () => { q.result.close(); yes(all.result.length); }; }; }));
export function gpx(name, km = 3) { // a made-up route with one hill
  let pts = ''; for (let i = 0; i <= km * 50; i++) pts += `<trkpt lat="${(45 + i * 20 / 111320).toFixed(6)}" lon="${(6 + 0.0004 * Math.sin(i / 9)).toFixed(6)}"><ele>${(500 + 60 * Math.sin(i / (km * 50) * Math.PI)).toFixed(1)}</ele></trkpt>`;
  return { name: `${name}.gpx`, mimeType: 'application/gpx+xml', buffer: Buffer.from(`<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${name}</name><trkseg>${pts}</trkseg></trk></gpx>`) };
}
