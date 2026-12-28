import test from 'node:test'; import assert from 'node:assert/strict';
import { placeAlong, placeOfZone, snowOdds, usualTemperature } from '../src/climate.js';
import { layOut } from '../src/gpx.js';
const on = (m, d = 15) => new Date(2026, m - 1, d), odds = (lat, lon, height, m) => snowOdds({ lat, lon, height }, on(m));
test('no snow where it is rare, even in January', () => { for (const [name, ...at] of [['Mallorca', 39.8, 2.8, 100], ['Nice', 43.7, 7.2, 10], ['Lisbon', 38.7, -9.1, 50], ['Dubai', 25.2, 55.3, 5], ['Singapore', 1.3, 103.8, 10], ['Tenerife', 28.2, -16.6, 300], ['Los Angeles', 34, -118, 100]]) for (let m = 1; m < 13; m++) assert.equal(odds(...at, m), 0, `${name}, month ${m}`); });
test('snow in winter where it is normal, and high up for longer', () => {
  assert.ok(odds(59.9, 10.7, 100, 1) > .9, 'Oslo'); assert.ok(odds(45.6, 25.6, 600, 1) > .9, 'Brasov'); assert.ok(odds(45.1, 6, 1800, 3) > .5, 'Alpe d\'Huez in March'); assert.ok(odds(46.5, 10.5, 2700, 5) > 0, 'Stelvio in May');
  assert.ok(odds(44.2, 5.3, 1900, 1) > odds(44.2, 5.3, 300, 1), 'the top of Ventoux, not its foot'); assert.equal(odds(44.2, 5.3, 300, 1), 0);
});
test('never in summer, whichever half of the world', () => { for (const m of [6, 7, 8]) assert.equal(odds(46.5, 10.5, 3500, m), 0); for (const m of [12, 1, 2]) assert.equal(odds(-45, 168.7, 3000, m), 0, 'New Zealand'); assert.ok(odds(-45, 168.7, 1600, 7) > .3); });
test('the time zone stands in for a place, and an unknown one means no snow', () => { assert.ok(Math.abs(usualTemperature(placeOfZone('Europe/London'), on(7)) - 18.5) < 1); assert.ok(placeOfZone('Europe/Kiev')); assert.equal(placeOfZone('Etc/UTC'), null); assert.equal(snowOdds(null, on(1)), 0); });
test('a GPX route remembers roughly where it is', () => {
  const track = layOut([Array.from({ length: 300 }, (_, i) => [45.123456 + i * .001, 6.06, 700])]); assert.deepEqual(track.spots[0], [0, 45.1, 6.1]); assert.ok(track.spots.length > 4 && track.spots.length < 9);
  assert.deepEqual(placeAlong(track.spots, 0), { lat: 45.1, lon: 6.1 }); assert.equal(placeAlong(track.spots, 1e9).lat, 45.4); assert.equal(placeAlong(undefined, 5), null);
});
