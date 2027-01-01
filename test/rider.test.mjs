import test from 'node:test'; import assert from 'node:assert/strict';
import { LEVELS, startFtp, topHeart } from '../src/rider.js';
test('a guess at the FTP goes up with experience and weight, and is there only when there is something to go on', () => {
  assert.equal(startFtp({ level: '', sex: '', mass: 75 }), null); for (const sex of ['f', 'm', '']) { const all = Object.keys(LEVELS).map((level) => startFtp({ level, sex, mass: 70 })); assert.deepEqual(all, [...new Set(all)].sort((a, b) => a - b)); }
  for (const level of Object.keys(LEVELS)) { const [f, x, m] = ['f', '', 'm'].map((sex) => startFtp({ level, sex, mass: 70 })); assert.ok(f < m && f <= x && x <= m); } assert.equal(startFtp({ level: '', sex: 'f', mass: 60 }), startFtp({ level: 'new', sex: 'f', mass: 60 })); assert.ok(startFtp({ level: 'new', sex: 'f', mass: 30 }) >= 50);
});
test('a guess at the highest heart rate needs an age', () => { assert.equal(topHeart({ age: null, sex: 'f' }), null); assert.equal(topHeart({ age: 40, sex: 'm' }), 180); assert.equal(topHeart({ age: 40, sex: '' }), 180); assert.equal(topHeart({ age: 40, sex: 'f' }), 171); });
