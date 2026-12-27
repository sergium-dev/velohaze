import test from 'node:test'; import assert from 'node:assert/strict';
import { MOST, climbOf, feel, makeTrip, mostUp, tidy } from '../src/trip.js'; import { STEP, makeRoute, makeCues, roadAt } from '../src/world.js';
test('a made-to-order road has the distance and climbing asked for', () => {
  for (const [km, up] of [[1, 0], [1, 80], [5, 30], [10, 800], [20, 200], [42.2, 500], [60, 1500], [100, 3000], [180, 900], [500, 9000]]) for (const seed of [1, 77, 4242]) {
    const R = makeTrip('custom', { km, up }, seed), got = climbOf(R); assert.equal(R.length, km * 1000); assert.ok(Math.abs(got - up) <= Math.max(3, up * 0.02), `${km} km, ${up} m: ${got.toFixed(0)} m`);
    let steepest = 0; for (let i = 0; i < R.n; i++) { assert.ok(Number.isFinite(R.X[i] + R.Y[i] + R.Z[i])); steepest = Math.max(steepest, Math.abs(R.G[i])); } assert.ok(steepest <= 15, `${km} km, ${up} m: ${steepest.toFixed(1)}%`);
  }
});
test('it ends about as high as it starts, unless the climbing needs the whole road', () => { const end = (km, up) => { const R = makeTrip('c', { km, up }, 5); return roadAt(R, R.length).y; }; assert.ok(Math.abs(end(40, 400)) < 160); assert.ok(end(10, 800) > 500); });
test('the same numbers and seed give the same road, another seed gives another', () => { const at = (seed) => makeTrip('c', { km: 20, up: 200 }, seed).Y[2000]; assert.equal(at(3), at(3)); assert.notEqual(at(3), at(4)); });
test('the knob isn\'t turned all the time', () => { for (const [km, up] of [[20, 100], [40, 600], [100, 3000]]) { const R = makeTrip('c', { km, up }, 9), n = makeCues(R, { flat: 4, climb: 8, max: 11 }).filter((c) => c.s < R.length).length; assert.ok(n / km < 4 && n > 3, `${n} changes in ${km} km`); } });
test('numbers out of reach are brought back', () => { assert.deepEqual(tidy(0, -5), { km: 1, up: 0 }); assert.deepEqual(tidy(9999, 1e9), { km: MOST.km, up: mostUp(MOST.km) }); assert.deepEqual(tidy(20.04, 150.6), { km: 20, up: 151 }); assert.deepEqual(tidy(NaN, NaN), { km: 1, up: 0 }); assert.equal(feel({ km: 10, up: 0 }), 'Flat'); });
test('the endless road is quick to make and sound for any seed', () => { for (const seed of [1, 999, 54321]) { const t = performance.now(), R = makeRoute('free', { km: 500, up: 7, down: 9, seed }); assert.ok(performance.now() - t < 1500); assert.ok(R.n * STEP > 500e3); let lo = 0, hi = 0; for (const y of R.Y) { lo = Math.min(lo, y); hi = Math.max(hi, y); } assert.ok(lo > -900 && hi < 900, `${lo} to ${hi}`); } });
