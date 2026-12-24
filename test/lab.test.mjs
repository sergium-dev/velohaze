import test from 'node:test'; import assert from 'node:assert/strict';
import { findSpot, settles, riderTurns } from '../src/lab.js';
import { makeRoute, roadAt, forces, stepSpeed } from '../src/world.js';

test('jumps land just before what they name', () => {
  for (const kind of ['first', 'valley', 'stage']) { const R = makeRoute(kind), in_ = (s) => roadAt(R, s + 40 + 35).grade; // 35 m into the stretch, past the easing
    for (const [what, ok] of [['climb', (g) => g > 1], ['descent', (g) => g < -1]]) { let s = 0, n = 0, next; while ((next = findSpot(R, s, what)) !== null && n < 40) { assert.ok(next > s, 'always moves on'); assert.ok(ok(in_(next)), `${kind} ${what} at ${next}: ${in_(next)}`); s = next; n++; } assert.ok(n > 1, `${kind} ${what} ${n}`); }
    const g = findSpot(R, 0, 'gravel'); assert.equal(R.segs.find((x) => x.s <= g + 41 && x.s + x.len > g + 41).surface, 'gravel');
    const top = Math.max(...R.segs.filter((x) => x.s < R.length).map((x) => x.grade)); assert.ok(in_(findSpot(R, 0, 'steepest-climb')) > top - 0.5);
    assert.ok(in_(findSpot(R, 0, 'steepest-descent')) < -2); assert.equal(findSpot(R, R.length, 'climb'), null); assert.equal(findSpot(R, 0, 'finish'), R.length - 150); }
  const flat = { length: 1000, segs: [{ s: 0, len: 1000, grade: 0, surface: 'road' }] }; for (const w of ['climb', 'descent', 'gravel', 'steepest-climb', 'steepest-descent']) assert.equal(findSpot(flat, 0, w), null);
});
test('at the settled speed the forces balance', () => {
  for (const [p, g, s] of [[150, 0, 'road'], [94, 4, 'road'], [200, 0, 'gravel'], [0, -14, 'road'], [600, 9, 'road']]) { const v = settles(p, g, 85, s), f = forces(v, p, g, 85, s); assert.ok(Math.abs(f.push - f.hill - f.roll - f.air) < 0.5, `${p} W at ${g}%`); assert.ok(Math.abs(stepSpeed(v, p, g, 85, 1, s) - v) < 0.01); }
});
test('pretend riders', () => { assert.deepEqual([riderTurns('me', 99), riderTurns('ready', 2), riderTurns('ready', 3), riderTurns('late', 9), riderTurns('late', 15)], [false, false, true, false, true]); });
