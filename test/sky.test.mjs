import test from 'node:test'; import assert from 'node:assert/strict';
import { season, sunAt, lightFor, hoursOf, WEATHERS, newWeather, settle, stepWeather } from '../src/sky.js';
import { rng } from '../src/world.js';
const lum = (c) => c[0] * .3 + c[1] * .59 + c[2] * .11, day = { rise: 6, set: 18, peak: 45 }, clear = { cover: 0 };

test('the sun is up by day and down at night, without jumps', () => {
  assert.ok(sunAt(12, day).el > 44); assert.ok(sunAt(0, day).el < -40); assert.ok(Math.abs(sunAt(6, day).el) < .01); assert.ok(Math.abs(sunAt(18, day).el) < .01);
  for (let h = 0; h < 24; h += .01) assert.ok(Math.abs(sunAt(h + .01, day).el - sunAt(h, day).el) < .3, `jump at ${h}`);
  assert.equal(sunAt(20, day).day, 1); assert.equal(sunAt(4, day).day, 0);
});
test('days are longer in summer, and the clock change picks the half of the world', () => {
  const zone = (jan, jul) => (m, d) => ({ getFullYear: () => 2026, getMonth: () => m, getDate: () => d, getTimezoneOffset: () => (m > 2 && m < 9 ? jul : jan) }), long = (s) => s.set - s.rise, real = Date;
  const as = (jan, jul, f) => { globalThis.Date = class extends real { getTimezoneOffset() { return this.getMonth() > 2 && this.getMonth() < 9 ? jul : jan; } }; try { return f(zone(jan, jul)); } finally { globalThis.Date = real; } };
  as(0, -60, (at) => { const w = season(at(11, 21)), s = season(at(5, 21)); assert.ok(long(w) < 8.2 && long(s) > 16); assert.ok(w.summer < -.95); assert.ok(s.rise > 4.8 && s.rise < 5.3, 'summer time moves sunrise an hour later'); });
  as(-600, -660, (at) => assert.ok(long(season(at(5, 21))) > 16)); as(-660, -600, (at) => assert.ok(long(season(at(5, 21))) < 8.2)); as(-330, -330, (at) => assert.ok(Math.abs(long(season(at(5, 21))) - 12.2) < .01));
});
test('night is darker than day, cloud greys the sky and removes shadows', () => {
  const at = (h, w = clear) => lightFor(sunAt(h, day), w), spread = (c) => Math.max(...c) - Math.min(...c);
  assert.ok(lum(at(0).zen) < .15 * lum(at(12).hor)); assert.ok(lum(at(0).amb) < .6 * lum(at(12).amb)); assert.equal(at(0).stars, 1); assert.equal(at(12).stars, 0); assert.equal(at(0).night, 1); assert.equal(at(12).night, 0);
  assert.ok(at(12).shadow > .99); assert.equal(at(12, WEATHERS.rain).shadow, 0); assert.ok(spread(at(12, WEATHERS.rain).zen) < .4 * spread(at(12).zen)); assert.ok(at(7).disc[0] < 0 && at(17).disc[0] > 0, 'sun crosses the sky');
  for (let h = 0; h < 24; h += .02) for (const w of [clear, WEATHERS.rain]) { const a = at(h, w), b = at(h + .02, w); for (const k of ['hor', 'zen', 'amb', 'sun']) a[k].forEach((x, i) => { assert.ok(x >= 0 && x <= 1.2, `${k} at ${h}`); assert.ok(Math.abs(x - b[k][i]) < .05, `${k} jumps at ${h}`); }); assert.ok(a.key[1] > .4); if (a.night > .5 !== b.night > .5) assert.ok(a.shadow < .02 && b.shadow < .02, 'the switch from sun to moon is hidden'); }
});
test('weather wanders through every kind, smoothly, and snow keeps to winter', () => {
  const run = (summer, seed) => { const q = rng(seed), w = newWeather(summer, q), seen = new Set([w.kind]); for (let t = 0; t < 40 * 3600; t += 2) { const { cover, rain, snow } = w; stepWeather(w, 2, summer, q); seen.add(w.kind); for (const [a, b] of [[cover, w.cover], [rain, w.rain], [snow, w.snow]]) assert.ok(Math.abs(a - b) < .05); for (const k of ['cover', 'rain', 'snow', 'wet', 'white']) assert.ok(w[k] >= 0 && w[k] <= 1.0001); if (w.rain > .3) assert.ok(w.cover > .5, 'no rain from a clear sky'); } return seen; };
  assert.deepEqual([...run(0, 1)].sort(), ['clear', 'cloudy', 'drizzle', 'overcast', 'rain']); assert.ok(run(.6, 2).has('snow')); assert.ok(!run(0, 3).has('snow')); assert.ok(run(1, 4).has('snow') && !run(1, 4).has('rain'), 'too cold for rain');
  const w = settle({ kind: 'snow', left: 500 }); for (let t = 0; t < 120; t += 1) stepWeather(w, 1, 0); assert.equal(w.snow, 0, 'snow turns to rain on the way down'); assert.ok(w.rain > .3);
  assert.equal(new Set(Array.from({ length: 60 }, (_, i) => newWeather(0, rng(i)).kind)).size, 5, 'rides start in different weather'); const s = settle({ kind: 'rain', left: 1 }); assert.equal(s.wet, 1);
});
test('hours from a date', () => assert.equal(hoursOf(new Date(2026, 0, 1, 18, 30)), 18.5));
