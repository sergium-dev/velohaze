import test from 'node:test'; import assert from 'node:assert/strict'; import { ticks } from '../src/charts.js';
test('axis labels never repeat, never round and always cover the values', () => {
  for (const [grain, places] of [[1, 0], [0.1, 1], [0.01, 2]]) for (const lo of [0, 0.4, 60.3, 99.5]) for (const size of [0, 0.004, 0.04, 0.3, 0.51, 1, 2.2, 7, 7.5, 31, 312, 54000]) {
    const t = ticks(lo, lo + size, grain), said = t.map((x) => x.toFixed(places)), about = `${lo} to ${lo + size} by ${grain}: ${said}`;
    assert.equal(new Set(said).size, t.length, about); assert.ok(t.every((x, i) => Math.abs(x - said[i]) < 1e-6), about); assert.ok(t[0] <= lo + 1e-6 && t.at(-1) >= lo + size - 1e-6 && t.length >= 2 && t.length <= 6, about);
  }
});
