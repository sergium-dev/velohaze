import test from 'node:test'; import assert from 'node:assert/strict';
import { bestsOf, overview, streak, condition, records, guessFtp, zoneTime, stressOf, period } from '../src/stats.js';
const NOW = new Date(2026, 11, 27, 15), near = (a, b, e = 0.01) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
const sample = (t, w, v = 8, start = 0) => { const s = Array(14).fill(0); s[0] = t; s[2] = v; s[3] = w; s[13] = start; return s; };
const ride = (daysAgo, t = {}, more = {}) => ({ id: `r${daysAgo}`, start: +new Date(2026, 11, 27 - daysAgo, 10) / 1000, totals: { distance: 10000, time: 1800, joules: 270000, up: 100, matched: 8000, np: 160, tss: null, ...t }, ...more });
test('best efforts: highest average for each length, and a pause ends one', () => {
  const r = Array.from({ length: 400 }, (_, i) => sample(i, i >= 100 && i < 160 ? 300 : 100, i === 9 ? 20 : 8)), b = bestsOf(r); near(b.power[0], 300); near(b.power[1], 300); near(b.power[2], (60 * 300 + 240 * 100) / 300); assert.deepEqual(b.power.slice(3), [null, null]); assert.equal(b.speed, 20);
  const cut = Array.from({ length: 80 }, (_, i) => sample(i + (i >= 40 ? 500 : 0), 200, 8, i === 40 ? 1 : 0)); assert.equal(bestsOf(cut).power[1], null); near(bestsOf(cut).power[0], 200); assert.deepEqual(bestsOf([]).power, Array(5).fill(null));
  const slow = Array.from({ length: 30 }, (_, i) => sample(i, (i * 37) % 90)), by = Math.max(...slow.slice(4).map((_, i) => slow.slice(i, i + 5).reduce((a, s) => a + s[3], 0) / 5)); near(bestsOf(slow).power[0], by);
});
test('ranges: totals, the time before, and every ride in exactly one bar', () => {
  const rides = [0, 3, 27, 28, 55, 56, 90, 91, 200, 400].map((d) => ride(d)), o = overview(rides, 'month', NOW); assert.deepEqual([o.now.rides, o.was.rides, o.bins.length], [3, 2, 28]); near(o.now.distance, 30000); near(o.now.kcal, 810); near(o.now.match, 0.8);
  assert.deepEqual([overview(rides, 'quarter', NOW).now.rides, overview(rides, 'quarter', NOW).bins.length], [7, 13]); assert.equal(overview(rides, 'year', NOW).bins.length, 12); assert.equal(overview(rides, 'all', NOW).was, null);
  for (const k of ['month', 'quarter', 'year', 'all']) { const x = overview(rides, k, NOW); assert.equal(x.bins.reduce((a, b) => a + b.rides, 0), x.now.rides, k); assert.ok(x.bins.every((b, i) => !i || +b.start === +x.bins[i - 1].end), k); }
  assert.equal(overview(rides, 'all', NOW).now.rides, 10); assert.equal(period('all', [ride(2000)], NOW).unit, 'year'); assert.equal(overview([], 'all', NOW).now.rides, 0); assert.equal(overview([ride(1)], 'month', NOW).was, null, 'nothing to compare with');
});
test('days follow the calendar when the clocks change', () => { const b = period('year', [], NOW).bins; assert.ok(b.every((x) => x.start.getDate() === 1 && x.start.getHours() === 0)); const now = new Date(2026, 3, 5, 12); assert.ok(period('month', [], now).bins.every((x) => x.start.getHours() === 0)); assert.equal(period('month', [], now).bins.length, 28); });
test('weeks in a row', () => { /* 27 Dec 2026 is a Sunday */ assert.equal(streak([], NOW), 0); assert.equal(streak([ride(0), ride(7), ride(14)], NOW), 3); assert.equal(streak([ride(7), ride(14)], NOW), 2, 'this week isn\'t over yet'); assert.equal(streak([ride(14)], NOW), 0); assert.equal(streak([ride(6), ride(7)], NOW), 2, 'Monday and the Sunday before'); });
test('fitness, fatigue and form', () => {
  assert.equal(condition([ride(1)], null, NOW), null, 'needs an FTP'); const steady = condition(Array.from({ length: 300 }, (_, i) => ride(i, { tss: 50 })), null, NOW), last = steady.at(-1); near(last.fitness, 50, 0.1); near(last.fatigue, 50, 0.01); near(last.form, 0, 0.1); assert.equal(steady.length, 300);
  const rest = condition([...Array.from({ length: 60 }, (_, i) => ride(i + 7, { tss: 80 }))], null, NOW).at(-1); assert.ok(rest.form > 10 && rest.fatigue < rest.fitness, 'a week off leaves you fresh'); const one = condition([ride(0, { tss: 42 })], null, NOW); near(one[0].fitness, 1); near(one[0].fatigue, 6); assert.equal(one[0].form, 0);
  near(stressOf(ride(0, { time: 3600, np: 200 }), 200), 100); assert.equal(stressOf(ride(0, { tss: 12, np: 200 }), 200), 12, 'a saved value wins'); assert.equal(stressOf({ totals: { time: 60 } }, 200), null);
});
test('records name their ride, and rides without bests don\'t break them', () => {
  const bests = (p, speed = 10) => ({ bests: { v: 1, power: [p + 200, p + 100, p + 50, p, null], speed } }), a = ride(1, { distance: 40000 }, bests(200)), b = ride(2, { up: 900 }, bests(180, 22)), r = records([a, b, ride(3)]); assert.deepEqual([r.power[3].ride, r.distance.ride, r.up.ride, r.speed.ride, r.power[4]], [a, a, b, b, null]);
  assert.equal(guessFtp([ride(1, { guessed: true }, bests(400)), b], NOW), 171, 'guessed power is no record'); assert.equal(guessFtp([a, b], NOW), 190); assert.equal(guessFtp([ride(200, {}, bests(400)), b], NOW), 171, 'only the last three months'); assert.equal(guessFtp([ride(1)], NOW), null); assert.equal(records([]).distance, null);
});
test('time in zones adds up over rides that have it', () => { assert.deepEqual(zoneTime([ride(1, { powerZones: [1, 2, 3] }), ride(2), ride(3, { powerZones: [1, 0, 1] })], 'powerZones'), [2, 2, 4]); assert.equal(zoneTime([ride(1)], 'heartZones'), null); });
test('a free ride, which asks for nothing, doesn\'t change how well you matched the land', () => { const s = overview([ride(1), ride(2, { matched: null, distance: 90000 })], 'all', NOW); assert.equal(s.total?.match ?? s.totals?.match ?? s.now?.match, 0.8); });
