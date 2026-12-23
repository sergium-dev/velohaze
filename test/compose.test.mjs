import test from 'node:test'; import assert from 'node:assert/strict';
import { composer, tempoFor, GENRES } from '../src/compose.js'; import { rng } from '../src/world.js';
for (const g of Object.keys(GENRES)) test(g + ': three hours without repeating a phrase', () => {
  const next = composer(g, rng(7)), bars = Math.round(3 * 3600 / (60 / ((GENRES[g].bpm[0] + GENRES[g].bpm[1]) / 2) * 4)), sig = [];
  let lo = 200, hi = 0, max = 0;
  for (let i = 0; i < bars; i++) { const ev = next(); max = Math.max(max, ev.length); assert.ok(ev.length > 2);
    for (const e of ev) { assert.ok(Number.isFinite(e.step) && e.step >= 0 && e.step < 17 && e.len > 0 && e.vel > 0 && e.vel <= 1, JSON.stringify(e)); if (!['kick', 'snare', 'hat'].includes(e.inst)) { assert.ok(Number.isInteger(e.midi)); lo = Math.min(lo, e.midi); hi = Math.max(hi, e.midi); } }
    sig.push(ev.map((e) => Math.round(e.step) + e.inst + e.midi).join()); }
  const four = new Set(); let rep = 0; for (let i = 0; i + 4 <= sig.length; i++) { const k = sig.slice(i, i + 4).join('|'); if (four.has(k)) rep++; four.add(k); }
  console.log(`${g}: ${bars} bars, notes ${lo}-${hi}, up to ${max} events a bar, ${new Set(sig).size} different bars, ${rep} repeated 4-bar phrases`);
  assert.equal(rep, 0); assert.ok(lo >= 26 && hi <= 93);
});
test('two rides differ', () => { const a = composer('lofi', rng(1)), b = composer('lofi', rng(2)); assert.notDeepEqual([a(), a()], [b(), b()]); });
test('tempo follows cadence within the genre', () => { assert.equal(tempoFor('lofi', 40), 80); assert.equal(tempoFor('lofi', 80), 80); assert.equal(tempoFor('synthwave', 50), 100); for (const g of Object.keys(GENRES)) for (let c = 0; c < 140; c++) { const t = tempoFor(g, c); assert.ok(t >= GENRES[g].bpm[0] && t <= GENRES[g].bpm[1]); } });
