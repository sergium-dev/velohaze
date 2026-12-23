import test from 'node:test'; import assert from 'node:assert/strict'; import { getPlace, setPlace, addRide, nowhere } from '../src/place.js';
const box = (v = null) => ({ v, getItem() { return this.v; }, setItem(k, x) { this.v = x; } }), rode = (s, ride) => ({ s, ride, joules: ride * 100, up: 50, f: { clear: 10 } });
test('a stage ridden over three rides', () => {
  const b = box(); let before = nowhere();
  for (const [s, t] of [[90000, 14000], [200000, 17000], [299000, 15000]]) { setPlace(b, 'stage', addRide(before, rode(s - 500, t - 60))); assert.ok(setPlace(b, 'stage', addRide(before, rode(s, t)))); before = getPlace(b, 'stage', 3e5); assert.equal(before.s, s); }
  assert.deepEqual(before, { s: 299000, rides: 3, time: 46000, joules: 4600000, up: 150, matched: 30 }, 'saving twice in a ride counts once');
  setPlace(b, 'valley', addRide(nowhere(), rode(5000, 900))); setPlace(b, 'stage', null); assert.equal(getPlace(b, 'stage', 3e5), null); assert.equal(getPlace(b, 'valley', 4e4).s, 5000, 'other routes keep theirs');
});
test('damaged or impossible places are ignored', () => { for (const v of ['nonsense', 'null', '[]', '{"stage":{"s":"far"}}', '{"stage":{"s":400000}}', '{"stage":{"s":-5}}']) assert.equal(getPlace(box(v), 'stage', 3e5), null, v); assert.deepEqual(getPlace(box('{"stage":{"s":50,"time":"x"}}'), 'stage', 3e5), { ...nowhere(), s: 50, rides: 1 }); });
test('a full or blocked browser store is reported', () => assert.equal(setPlace({ getItem: () => null, setItem() { throw new Error('full'); } }, 'stage', nowhere()), false));
