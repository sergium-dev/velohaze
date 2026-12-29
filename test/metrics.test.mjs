import test from 'node:test'; import assert from 'node:assert/strict';
import { heartZone, powerZone, normalizedPower, intensity, stress, summary, mainZone } from '../src/metrics.js';
const row = (w, hr, bal) => { const s = Array(14).fill(0); s[3] = w; if (hr !== undefined) s.push(hr, bal ?? null, null); return s; }, near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
test('zones change exactly at their edges', () => {
  assert.deepEqual([119, 120, 139, 140, 160, 180, 210].map((b) => heartZone(b, 200)), [1, 2, 2, 3, 4, 5, 5]); assert.deepEqual([null, 0].map((b) => heartZone(b, 200)), [null, null]); assert.equal(heartZone(150, null), null);
  assert.deepEqual([0, 110, 111, 150, 151, 180, 210, 240, 300, 301].map((w) => powerZone(w, 200)), [1, 1, 2, 2, 3, 3, 4, 5, 6, 7]); assert.equal(powerZone(200, null), null);
});
test('normalized power: steady riding gives the average, surges give more', () => {
  assert.equal(normalizedPower(Array(29).fill(row(200))), null); near(normalizedPower(Array(30).fill(row(200))), 200); near(normalizedPower(Array(3600).fill(row(200))), 200);
  const surges = Array.from({ length: 3600 }, (_, i) => row(i % 240 < 120 ? 300 : 100)); assert.ok(normalizedPower(surges) > 230 && normalizedPower(surges) < 260);
  const r = Array.from({ length: 400 }, (_, i) => row((i * 7919) % 401)), slow = r.slice(29).map((_, i) => (r.slice(i, i + 30).reduce((a, s) => a + s[3], 0) / 30) ** 4); near(normalizedPower(r), (slow.reduce((a, b) => a + b) / slow.length) ** 0.25, 1e-6);
});
test('an hour at FTP is 100 stress points', () => { near(stress(3600, 200, 200), 100); near(stress(1800, 180, 200), 40.5); near(intensity(180, 200), 0.9); assert.equal(stress(3600, 200, null), null); });
test('a ride summary skips dropouts, and leaves out what it can\'t know', () => {
  const s = summary([...Array(30).fill(row(200, 150, 48)), ...Array(30).fill(row(200, null)), ...Array(30).fill(row(200, 130, 50))], { time: 90, ftp: 200, maxHr: 200 });
  near(s.avgHr, 140); assert.equal(s.maxHr, 150); near(s.avgBal, 49); near(s.ef, 200 / 140); assert.deepEqual(s.heartZones, [0, 30, 30, 0, 0]); assert.deepEqual(s.powerZones, [0, 0, 0, 90, 0, 0, 0]); assert.deepEqual(mainZone(s.powerZones), { zone: 4, share: 1 });
  const old = summary(Array(60).fill(row(200))); assert.deepEqual([old.avgHr, old.maxHr, old.avgBal, old.if, old.tss, old.ef, old.heartZones, old.powerZones], Array(8).fill(null)); near(old.np, 200); assert.equal(summary([]).np, null); assert.equal(summary([]).avgCad, null); { const turning = (rpm) => { const r = row(200); r[4] = rpm; return r; }, legs = summary([turning(80), turning(0), turning(100)]); assert.deepEqual([legs.avgCad, legs.maxCad], [90, 100], 'freewheeling isn\'t counted'); } assert.equal(mainZone(null), null);
});
