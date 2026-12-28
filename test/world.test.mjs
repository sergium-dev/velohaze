import test from 'node:test'; import assert from 'node:assert/strict';
import * as W from '../src/world.js';
const prefs = { flat: 4, climb: 8, max: 11 };
const steady = (p, g, m = 85) => { let v = 5; for (let i = 0; i < 4000; i++) v = W.stepSpeed(v, p, g, m, 0.1); return v * 3.6; };

test('speeds are realistic', () => {
  assert.ok(Math.abs(steady(150, 0) - 29.5) < 2, 'flat ' + steady(150, 0));
  assert.ok(Math.abs(steady(94, 4) - 8.4) < 1, 'climb ' + steady(94, 4));
  assert.ok(steady(0, -14) > 95 && steady(0, -14) < 125, 'steep descent ' + steady(0, -14));
  assert.equal(steady(0, 3), 0);
});
test('crawling up the steepest climb still lifts the haze', () => { const f = W.newFlow(); for (let i = 0; i < 300; i++) W.stepFlow(f, { level: 8, target: 8, cue: 0, speed: 0.5, pedalling: true }, 0.05, 0.1); assert.ok(f.flow > 0.9); });
test('turning the knob up helps on a climb', () => assert.ok(steady(W.simPower(6, 60), 4) > 2 * steady(W.simPower(3, 60), 4)));
test('simulated bike matches the real one', () => { for (const [l, c, w] of [[1, 48, 7], [2, 41, 12], [6, 41, 94]]) assert.ok(Math.abs(W.simPower(l, c) - w) <= 3, `level ${l}: ${W.simPower(l, c)} vs ${w}`); });
for (const kind of Object.keys(W.ROUTES)) test('route ' + kind, () => {
  const t0 = performance.now(), R = W.makeRoute(kind), ms = performance.now() - t0, a = {}, b = {};
  assert.ok(ms < 500, 'took ' + ms); assert.ok(R.segs.at(-1).s + R.segs.at(-1).len >= R.length + W.TAIL);
  let up = 0, bad = 0, prev = 1; for (let i = 1; i < R.n; i++) { up += Math.max(0, R.Y[i] - R.Y[i - 1]); if (R.Z[i] >= R.Z[i - 1]) bad++; prev = R.Z[i]; assert.ok(Number.isFinite(R.X[i] + R.Y[i] + R.Z[i])); }
  assert.equal(bad, 0, 'the road never doubles back');
  for (const s of [0, 777, R.length / 2, R.length - 1]) { W.roadAt(R, s, a); W.roadAt(R, s + 0.1, b); assert.ok(Math.abs(Math.hypot(a.x - b.x, a.z - b.z) - 0.1) < 0.02); }
  const cues = W.makeCues(R, prefs), n = cues.filter((c) => c.s < R.length).length;
  for (let i = 1; i < cues.length; i++) { assert.notEqual(cues[i].level, cues[i - 1].level); assert.ok(cues[i].level >= 1 && cues[i].level <= 11); }
  assert.equal(cues[W.cueIndex(cues, cues[3].s + 1)], cues[3]); assert.equal(W.cueIndex(cues, 0), 0);
  // ride it with the right knob at 60 rpm
  let s = 0, v = 0, t = 0, vmax = 0; while (s < Math.min(R.length, 60000) && t < 40000) { const i = Math.floor(s / 5), c = cues[W.cueIndex(cues, s)]; v = W.stepSpeed(v, W.simPower(c.level, 60), R.G[i], 85, 0.5); s += v * 0.5; t += 0.5; vmax = Math.max(vmax, v); }
  console.log(`${kind}: ${R.length / 1000} km, ${Math.round(up)} m up, ${n} knob changes, built in ${ms.toFixed(0)} ms; first ${(s / 1000).toFixed(0)} km in ${(t / 60).toFixed(0)} min, one change every ${Math.round(t / cues.filter((c) => c.s < s).length)} s, top ${Math.round(vmax * 3.6)} km/h`);
  assert.ok(s >= Math.min(R.length, 60000) - 1, 'a rider using the right knob level never stalls');
});
test('every stage has a really steep climb, and none goes on for long', () => { for (const [kind, least, most] of [['first', 7, 10], ['valley', 12, 14], ['stage', 18, 20]]) { const R = W.makeRoute(kind), end = R.length / 5; let top = 0, run = 0, longest = 0; for (let i = 0; i < end; i++) { top = Math.max(top, R.G[i]); run = R.G[i] > 12 ? run + 5 : 0; longest = Math.max(longest, run); } assert.ok(top > least && top <= most, `${kind}: ${top}`); assert.ok(longest < 700, `${kind}: ${longest} m above 12%`); } });
test('haze clears on a match, holds during grace, closes when wrong', () => {
  const f = W.newFlow(), at = (level, sec, cue = 0) => { for (let i = 0; i < sec * 10; i++) W.stepFlow(f, { level, target: 5, cue, speed: 6, pedalling: true }, 0.6, 0.1); return f.flow; };
  assert.ok(at(5, 30) > 0.95); const before = f.flow; assert.equal(at(2, 8, 1), before); assert.ok(at(2, 20, 1) < 0.35); const low = f.flow; at(4, 10, 1); assert.ok(f.flow <= low && f.flow > low - 0.2); assert.ok(at(null, 30, 1) === 0);
});

test('steep starts: you reach your climbing speed within seconds, and any pedalling moves you', () => {
  const after = (p, g, secs, dt = 0.05) => { let v = 0; for (let t = 0; t < secs; t += dt) v = W.stepSpeed(v, p, g, 85, dt); return v * 3.6; };
  for (const [p, g] of [[68, 7.3], [68, 12], [100, 7.3], [150, 10], [60, 15], [120, 20], [40, 5]]) { const end = steady(p, g); assert.ok(end > 1, `${p} W on ${g}% moves`); assert.ok(after(p, g, 5) > end * 0.8, `${p} W on ${g}%: ${after(p, g, 5).toFixed(1)} of ${end.toFixed(1)} km/h after 5 s`); assert.ok(Math.abs(after(p, g, 20, 0.05) - after(p, g, 20, 1 / 60)) < 0.05, 'same at any frame rate'); }
  assert.equal(after(0, 8, 5), 0, 'no pedalling, no moving'); assert.ok(after(150, 0, 2) < 12, 'a flat start is still a push off, not a jump');
});
