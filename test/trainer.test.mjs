import test from 'node:test'; import assert from 'node:assert/strict';
import { TRAINERS, HILLS, newFeel, feelEffort, wheelPower, pedalPower } from '../src/trainer.js'; import { ROUTES, makeCues, makeRoute, newFlow, offBy, simPower, stepFlow } from '../src/world.js'; import { simulatedBike } from '../src/bike.js'; import { advise, newRun, ride, step } from '../src/workout.js';
const push = (f, level, cadence, secs, low = 2) => { let l; for (let i = 0; i < secs * 10; i++) l = feelEffort(f, { power: simPower(level, cadence), cadence }, low, 0.1); return l; };
test('every kind of trainer has its words', () => { for (const [k, T] of Object.entries(TRAINERS)) { for (const up of [true, false]) for (const s of [T.turn(up, 6), T.nudge(up, true), T.nudge(up, false)]) assert.ok(s.length < 40 && !/undefined/.test(s), k); assert.ok(T.name && T.about && T.call && T.buttons.length === 2); assert.equal(/6/.test(T.turn(true, 6)), T.numbered); } });
test('the effort is felt whatever the pedalling speed', () => { for (let l = 1; l <= 11; l++) for (const rpm of [55, 80, 100]) assert.equal(push(newFeel(), l, rpm, 1), l, `level ${l} at ${rpm}`); });
test('it settles within a few seconds and does not flicker', () => {
  const f = newFeel(); push(f, 4, 80, 5); assert.equal(push(f, 7, 80, 5), 7); let changes = 0, was = f.level; for (let i = 0; i < 600; i++) { const l = feelEffort(f, { power: simPower(7, 80) * (1 + 0.12 * Math.sin(i / 7)), cadence: 80 }, 2, 0.1); if (l !== was) { changes++; was = l; } } assert.equal(changes, 0);
});
test('coasting is the lightest effort, and nothing is known before the first push', () => { const f = newFeel(); assert.equal(feelEffort(f, { power: 0, cadence: 0 }, 3, 1), null); push(f, 6, 80, 3); for (let i = 0; i < 20; i++) feelEffort(f, { power: 0, cadence: 0 }, 3, 0.1); assert.equal(f.level, 3); });
test('a power meter without pedalling speed still works', () => { const f = newFeel(); for (let i = 0; i < 50; i++) feelEffort(f, { power: 180, cadence: 0 }, 2, 0.1); assert.equal(f.level, 6); });
test('guessed power is sensible', () => { assert.equal(wheelPower(0), 0); const p = wheelPower(30 / 3.6); assert.ok(p > 190 && p < 260, String(p)); assert.equal(pedalPower(6, 11, 80), simPower(6, 80)); assert.equal(pedalPower(0, 11, 0), 0); });
test('hills without numbers stay within what a road bike can do', () => { for (const h of Object.values(HILLS)) for (const k of ['first', 'valley', 'stage']) for (const c of makeCues(makeRoute(k), { ...h, max: 11 })) assert.ok(c.level >= h.low && c.level <= h.climb + 1); assert.ok(ROUTES.first); });
test('bikes that count to 32 or 100 get bigger steps, and close is good enough', () => {
  for (const max of [24, 32, 100]) { const flat = Math.round(max * 0.36), climb = Math.round(max * 0.73), n = (m, p) => makeCues(makeRoute('valley'), p).length, few = n(11, { flat: 4, climb: 8, max: 11 }), many = n(max, { flat, climb, max }); assert.ok(many < few * 1.35, `${max}: ${many} and ${few}`); }
  assert.equal(offBy(43, 40, 100), 0); assert.equal(offBy(50, 40, 100), 1); assert.equal(offBy(5, 4, 11), 1); assert.equal(offBy(null, 4), 9);
  const f = newFlow(); for (let i = 0; i < 400; i++) stepFlow(f, { level: 38, target: 40, max: 100, cue: 0, speed: 6, pedalling: true }, 0.6, 0.1); assert.ok(f.flow > 0.95);
  const b = simulatedBike({ max: 100 }), was = b.level; b.turn(1); assert.equal(b.level - was, 9); for (let i = 0; i < 100; i++) b.tick(0.1); assert.ok(b.power > 60 && b.power < 160, String(b.power));
});
test('a workout speaks the trainer\'s language', () => {
  const r = newRun({ id: 'x', name: 'x', steps: [step(600, 0.9, [80, 90])] }, 250); for (let i = 0; i < 200; i++) ride(r, 0.1, { power: simPower(4, 85), cadence: 85, level: 4, max: 11, moving: true }); const say = (k) => advise(r, { level: 4, cadence: 85, trainer: TRAINERS[k] }).say;
  assert.match(say('knob'), /^Turn up to \d+ \(\+\d\)$/); assert.match(say('levels'), /^Go up to \d+ \(\+\d\)$/); assert.equal(say('gears'), 'Shift to a harder gear'); assert.equal(say('plain'), 'Raise the resistance');
});
