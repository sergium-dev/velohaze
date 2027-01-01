import test from 'node:test'; import assert from 'node:assert/strict';
import { BUILT_IN, NO_FTP, aim, advise, describe, lengthOf, levelFor, listen, much, newRun, pulse, now, outcome, ride, seek, skip, spent, step, tipAt } from '../src/workout.js';
import { TORQUE, simPower } from '../src/world.js'; import { simulatedBike } from '../src/bike.js';
const W = (...steps) => ({ id: 'w', name: 'W', about: '', steps }), go = (r, secs, power, cadence, level = 6, dt = 0.1) => { let n = 0; for (let t = 0; t < secs - 1e-6; t += dt) n += ride(r, dt, { power, cadence, level, moving: true }); return n; };
test('every built-in step can be held on a knob bike, whatever your FTP', () => {
  for (const w of BUILT_IN) for (const st of w.steps) for (let ftp = 100; ftp <= 330; ftp += 10) for (const u of [0, 0.5, 1]) { const r = newRun(W(st), ftp); r.t = u * (st.secs - 0.01); const { lo, hi, cad } = now(r).target; if (lo === null) continue; const [a, b] = cad || [65, 105]; let ok = false; for (let l = 1; l <= 11 && !ok; l++) for (let c = a; c <= b && !ok; c++) { const p = simPower(l, c); ok = p >= lo && p <= hi; } assert.ok(ok, `${w.name}, ${st.name}, FTP ${ftp}: ${lo} to ${hi} W at ${a} to ${b} rpm`); }
  assert.equal(new Set(BUILT_IN.map((w) => w.id)).size, BUILT_IN.length); for (const w of BUILT_IN) assert.ok(lengthOf(w) >= 1200 && lengthOf(w) <= 3600 && !JSON.stringify(w).includes('#'), w.name);
});
test('time moves the steps on, stands still when you stop, and ends', () => {
  const r = newRun(W(step(10, 0.5), step(20, 1), step(5, null)), 200); assert.equal(ride(r, 0.1, { power: 0, cadence: 0, moving: false }), false); assert.equal(spent(r), 0); assert.equal(advise(r, { level: 4, cadence: 0 }).say, 'Pedal to start the clock');
  assert.equal(go(r, 9, 100, 85), 1); assert.equal(r.i, 0); assert.equal(go(r, 2, 100, 85), 1); assert.equal(r.i, 1); assert.ok(Math.abs(now(r).left - 19) < 0.15); assert.equal(now(r).next.power, null); go(r, 19.5, 200, 85); assert.equal(r.i, 2); assert.equal(now(r).free, true); go(r, 6, 100, 85); assert.equal(r.done, true); assert.equal(now(r), null); assert.equal(spent(r), 35); assert.equal(ride(r, 1, { power: 1, cadence: 1, moving: true }), false);
  const big = newRun(W(step(1, 0.5), step(1, 0.5), step(1, 0.5), step(9, 0.5)), 200); ride(big, 3.5, { power: 100, cadence: 80, moving: true }); assert.deepEqual([big.i, big.t], [3, 0.5], 'one long gap can pass several steps');
  seek(r, 12); assert.deepEqual([r.i, r.t, r.done], [1, 2, false]); skip(r); assert.deepEqual([r.i, r.t], [2, 0]); skip(r); assert.equal(r.done, true); skip(r); assert.equal(r.i, 2);
});
test('targets follow your FTP, ramps and the easier or harder buttons', () => {
  const s = step(100, [0.5, 1]); assert.deepEqual([aim(s, 0, 200).mid, aim(s, 0.5, 200).mid, aim(s, 1, 200).mid, aim(s, 1, 200, 0.9).mid], [100, 150, 200, 180]); assert.deepEqual(aim({ power: { from: 210, to: 210, give: 10, unit: 'w' }, cad: null }, 0, 999), { lo: 200, mid: 210, hi: 220, cad: null }); assert.equal(newRun(W(s), null).ftp, NO_FTP); assert.equal(aim(step(9, null, [50, 60]), 0, 200).lo, null);
});
test('only time on target counts, after a few seconds to settle', () => {
  const r = newRun(W(step(100, 1, [80, 90])), 200); go(r, 50, 200, 85); assert.ok(r.hits / r.seen > 0.99); go(r, 49, 120, 85); const o = outcome(r); assert.ok(o.share > 0.4 && o.share < 0.6, String(o.share)); assert.deepEqual([o.steps.length, o.steps[0].want, o.steps[0].rpm], [1, '200 W, 80–90 rpm', 85]); const legs = newRun(W(step(100, 1, [80, 90])), 200); go(legs, 60, 200, 60); assert.equal(outcome(legs).share, 0, 'right power, wrong legs');
  const free = newRun(W(step(50, null)), 200); go(free, 40, 200, 60); assert.equal(outcome(free).share, null); const dumb = newRun(W(step(100, 1, [80, 90])), 200); go(dumb, 60, 200, 0); assert.ok(outcome(dumb).share > 0.9, 'a bike that doesn\'t send cadence');
});
test('high gear: says to turn up and slow down, then that it fits', () => {
  const r = newRun(W(step(240, 0.8, [50, 60], 'High gear')), 200); go(r, 5, simPower(4, 85), 85, 4); let a = advise(r, { level: 4, cadence: 85 }); assert.match(a.say, /^Turn up to 7 \(\+3\), pedal slower$/); assert.deepEqual([a.power, a.legs], ['low', 'high']); go(r, 20, simPower(7, 56), 56, 7); a = advise(r, { level: 7, cadence: 56 }); assert.deepEqual([a.say, a.turn], ['On target', null]); assert.equal(r.fits, true);
  go(r, 20, simPower(7, 45), 45, 7); assert.equal(advise(r, { level: 7, cadence: 45 }).say, 'Pedal faster'); go(r, 20, 60, 55, null); assert.equal(advise(r, { level: null, cadence: 55 }).say, 'Turn the knob up', 'a bike that doesn\'t send its level');
});
test('learns a bike whose levels are lighter or heavier than usual', () => {
  assert.equal(levelFor(simPower(6, 80), 80, 1, 11), 6); for (const heavy of [0.5, 1, 1.7]) { const r = newRun(W(step(600, 0.9)), 200), p = (l, c) => TORQUE[l] * heavy * c * 2 * Math.PI / 60; let l = 4; for (let i = 0; i < 300; i++) { go(r, 1, p(l, 80), 80, l); const { turn } = advise(r, { level: l, cadence: 80 }); if (i % 12 === 11 && turn) l = turn; } assert.ok(Math.abs(p(l, 80) - 180) < 45, `${heavy}: level ${l} gives ${Math.round(p(l, 80))} W`); assert.ok(Math.abs(r.k - heavy) < 0.1 * heavy, String(r.k)); }
  assert.ok(levelFor(180, 80, 1, 100) > 40 && levelFor(180, 80, 1, 100) < 70, 'trainers that count to 100');
});
test('the knob advice doesn\'t flicker', () => { const r = newRun(W(step(300, [0.4, 1])), 220); let last = null, changes = 0; for (let i = 0; i < 2900; i++) { ride(r, 0.1, { power: 130 + 25 * Math.sin(i / 3), cadence: 80 + 6 * Math.sin(i / 7), level: 5, moving: true }); if (r.want !== last) { changes++; last = r.want; } } assert.ok(changes <= 7, `${changes} changes`); });
test('a rider who follows the advice stays on target', () => {
  for (const w of BUILT_IN.filter((x) => x.id !== 'ftp-test')) { const b = simulatedBike(), r = newRun(w, 200); let wait = 0; for (let t = 0; t < lengthOf(w) + 1; t += 0.1) { b.tick(0.1); ride(r, 0.1, { power: b.power, cadence: b.cadence, level: b.level, moving: true }); if ((wait += 0.1) > 1.5 && !r.done) { wait = 0; const a = advise(r, b), c = now(r); if (a.turn) b.turn(Math.sign(a.turn - b.level) * Math.min(3, Math.abs(a.turn - b.level))); if (/faster/.test(a.say)) b.pace(5); else if (/slower/.test(a.say)) b.pace(-5); assert.ok(c); } } assert.ok(r.done); const { share } = outcome(r); assert.ok(share > 0.75, `${w.name}: ${Math.round(share * 100)}%`); }
});
test('steps laid out along the road begin and end where they should', () => {
  const r = newRun({ id: 'route', name: 'R', steps: [{ s: 100, end: 300, power: { from: 200, to: 200, unit: 'w' }, cad: null, name: 'Bridge', tips: [] }, { s: 500, end: 1000, secs: 20, power: null, cad: [50, 60], name: 'Hill', tips: [[0, 'Big gear']] }] }, 200), at = (s) => ride(r, 0.1, { s, power: 100, cadence: 80, level: 4, moving: true }); at(10); assert.deepEqual([now(r).step, Math.round(now(r).left), now(r).next.name], [null, 90, 'Bridge']); at(150); assert.deepEqual([now(r).step.name, Math.round(now(r).left)], ['Bridge', 150]); at(400); assert.deepEqual([now(r).step, Math.round(now(r).left)], [null, 100]); assert.equal(at(510), true); assert.equal(tipAt(r), 'Big gear'); go(r, 0, 0, 0); for (let i = 0; i < 210; i++) at(510 + i); assert.equal(r.done, true); assert.deepEqual(describe(r.workout.steps[0], 200), ['Bridge', '200 m', '200 W']);
});
test('the target keeps its width through a step, on lighter and heavier bikes', () => {
  for (const heavy of [0.7, 1, 1.35]) for (const w of BUILT_IN) { const r = newRun(w, 180); let was = null; for (let t = 0, n = 0; !r.done && t < 4000; t += 0.1, n++) { const c = now(r), cad = c.target.cad, rpm = (cad ? (cad[0] + cad[1]) / 2 : 82) + 3 * Math.sin(n / 40), l = r.want || 4; const fresh = ride(r, 0.1, { power: TORQUE[l] * heavy * (1 + 0.06 * Math.sin(n / 13)) * rpm * 2 * Math.PI / 60, cadence: rpm, level: l, moving: true }), g = now(r)?.target; if (!g || g.mid === null) { was = null; continue; } const is = [g.lo / g.mid, g.hi / g.mid]; if (was && !fresh) assert.ok(Math.abs(is[0] - was[0]) < 0.03 && Math.abs(is[1] - was[1]) < 0.03, `${w.name} at ${Math.round(t)} s: ${was} to ${is}`); was = is; } }
});
const beats = (r, secs, bpm, watts = null) => { let n = 0; for (let t = 0; t < secs; t += 0.1) { const c = now(r); if (!c) break; ride(r, 0.1, { power: watts ?? c.target.mid ?? 100, cadence: 82, level: 5, moving: true }); n += Math.abs(listen(r, 0.1, bpm)); } return n; };
test('a heart that is too fast makes the workout easier, down to half', () => {
  const r = newRun(W(step(900, [0.45, 0.7], null, 'Warm-up')), 150, { maxHr: 180 }); assert.equal(beats(r, 25, 140), 0, 'not at once'); beats(r, 30, 140); assert.ok(much(r) < 1, String(much(r))); const mid = now(r).target.mid; assert.ok(mid < aim(r.workout.steps[0], now(r).u, 150).mid); beats(r, 800, 175); assert.equal(much(r), 0.5); assert.equal(advise(r, { level: 5, cadence: 82 }).say, 'Ease off and let your heart settle');
});
test('a slow heart makes it harder, but only while you do what is asked, and never by more than 15%', () => {
  const r = newRun(W(step(1800, 0.9)), 200, { maxHr: 180 }); beats(r, 300, 120, 60); assert.equal(much(r), 1, 'not pedalling hard enough'); beats(r, 1400, 120); assert.ok(Math.abs(much(r) - 1.15) < 1e-9, String(much(r)));
  const easy = newRun(W(step(900, 0.5)), 200, { maxHr: 180 }); beats(easy, 800, 70); assert.equal(much(easy), 1, 'an easy part stays easy');
});
test('without a heart rate, or with this switched off, the watts stay as written', () => {
  const r = newRun(W(step(600, 0.9)), 200); beats(r, 500, null); assert.equal(much(r), 1); const off = newRun(W(step(600, 0.9)), 200, { byHeart: false }); beats(off, 500, 200); assert.equal(much(off), 1); assert.equal(off.aims, null);
});
test('after something hard, a heart gets time to come down', () => { const r = newRun(W(step(200, 1.1), step(300, 0.5)), 200, { maxHr: 185 }); beats(r, 200, 170); const was = much(r); beats(r, 120, 165); assert.equal(much(r), was); beats(r, 150, 165); assert.ok(much(r) < was); });
test('each step has a heart rate that suits it', () => {
  const r = newRun(W(step(60, 0.9)), 200, { maxHr: 200 }), all = [0.5, 0.65, 0.8, 0.9, 1.12].map((x) => pulse(r, step(60, x)).hi); assert.deepEqual(all, [...all].sort((a, b) => a - b)); assert.ok(all.at(-1) <= 194); assert.equal(pulse(r, step(60, 0.5)).lo, null); assert.equal(pulse(r, step(60, null)), null);
});
