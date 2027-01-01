import test from 'node:test'; import assert from 'node:assert/strict'; import { landFor, shown, share, N, CH } from '../src/land.js'; import { layOut, trackRoute } from '../src/gpx.js'; import { roadAt } from '../src/world.js';
const M = 111195;
function road(heading, up, length) { let x = 0, z = 0; const p = []; for (let s = 0; s < length; s++) { if (s % 8 === 0) p.push([46 + z / M, 8 + x / (M * Math.cos(46 * Math.PI / 180)), 800 + s * up]); const h = heading(s); x += Math.sin(h); z += Math.cos(h); } return trackRoute('test', layOut([p]), 42); }
const zigzag = (leg, radius, a) => (s) => { const arc = 2 * a * radius, i = Math.floor(s / (leg + arc)), t = s % (leg + arc), side = i % 2 ? -1 : 1; return t < leg ? side * a : side * a * (1 - 2 * (t - leg) / arc); };
const ROADS = { 'tight hairpins': road(zigzag(150, 10, 1.35), 0.09, 4000), 'long hairpins': road(zigzag(500, 12, 1.3), 0.08, 4000), 'out and back': road((s) => (s < 1500 ? 0.3 : 0.3 + Math.PI), 0.02, 3000), bendy: road((s) => 1.3 * Math.sin(s / 90), 0.05, 3000) };
function over(T, x, z) { const [a, b, c] = T, d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]); if (Math.abs(d) < 1e-6) return null; const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / d, v = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / d; return u < 0 || v < 0 || u + v > 1 ? null : a[1] - a[4] + u * (b[1] - b[4] - a[1] + a[4]) + v * (c[1] - c[4] - a[1] + a[4]); } // the height of a triangle over a spot

for (const [name, R] of Object.entries(ROADS)) test(`${name}: no land over the road, and neighbours join up`, () => {
  const last = Math.floor(R.length / CH) - 1, land = Array.from({ length: last + 1 }, (_, k) => landFor(R, k));
  for (let k = 1; k <= last; k++) { const a = land[k - 1].at.at(-2), b = land[k].at[1]; a.forEach((p, c) => p.forEach((x, j) => assert.ok(Math.abs(x - b[c][j]) < 1e-6, `stretch ${k} starts where ${k - 1} ends`))); }
  let worst = -99; for (let k = 2; k <= last; k += 3) for (let s = k * CH + 2.5; s < (k + 1) * CH; s += 20) for (const side of [-2.5, 0, 2.5]) { const P = roadAt(R, s), x = P.x + Math.cos(P.heading) * side, z = P.z + Math.sin(P.heading) * side;
    for (let j = Math.max(0, k - 10); j <= Math.min(last, k + 19); j++) { if (Math.abs(j - k) < 1 || share(R, j, k)) continue; const { at } = land[j]; for (let r = 1; r < at.length - 2; r++) { const row = at[r], next = at[r + 1]; for (let c = 0; c < row.length - 1; c++) { const q = [row[c], row[c + 1], next[c], next[c + 1]]; if (q.every((p) => p[0] < x) || q.every((p) => p[0] > x) || q.every((p) => p[2] < z) || q.every((p) => p[2] > z)) continue; for (const T of [[q[0], q[2], q[1]], [q[1], q[2], q[3]]]) { const y = over(T, x, z); if (y !== null) worst = Math.max(worst, y - P.y); } } } } }
  assert.ok(worst < 0.1, `other land comes ${worst.toFixed(2)} m over the road`);
});
test('ordinary roads show the usual stretches; folded ones show what lies close by, in one piece', () => {
  const see = (R, s) => { const p = roadAt(R, s), k = Math.floor(s / CH); return shown(R, s, p.x, p.z, k - 1, k + 9); }, straight = road(() => 0.3, 0, 5000); assert.deepEqual(see(straight, 2050), [19, 29]); assert.deepEqual(see(straight, 10), [0, 9]);
  const [a, b] = see(ROADS['tight hairpins'], 2050); assert.ok(a < 17 && b > 29, `${a} to ${b}`); for (let i = a; i <= b; i++) for (let j = i + 11; j <= b; j++) assert.ok(!share(ROADS['tight hairpins'], i, j));
});
test('two stretches in one place, far apart along the route, are never shown together', () => {
  const R = road((s) => s / 1600 * 2 * Math.PI, 0, 6000); let met = 0; for (let k = 2; k < 40; k++) { const p = roadAt(R, k * CH), [a, b] = shown(R, k * CH, p.x, p.z, k - 1, k + 9); for (let i = a; i <= b; i++) for (let j = i + 11; j <= b; j++) assert.ok(!share(R, i, j)); for (let j = k + 11; j < 50; j++) met += share(R, k, j); } assert.ok(met > 10, 'the laps do meet'); assert.equal(N, 20);
});
