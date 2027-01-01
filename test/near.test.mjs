import test from 'node:test'; import assert from 'node:assert/strict'; import { layOut, trackRoute } from '../src/gpx.js'; import { ROUTES, makeRoute } from '../src/world.js'; import { makeTrip } from '../src/trip.js'; import { whereabouts, findNear, inventPlaces, placesOf, namesOf, builtAt } from '../src/near.js'; import { buildings, sightsOf, EACH } from '../src/build.js';
const M = 111195, line = (q, every = 15) => { const out = []; for (let i = 1; i < q.length; i++) { const [a, b] = [q[i - 1], q[i]], n = Math.ceil(Math.hypot((b[0] - a[0]) * M, (b[1] - a[1]) * M * Math.cos(a[0] * Math.PI / 180)) / every); for (let j = 0; j < n; j++) out.push([a[0] + (b[0] - a[0]) * j / n, a[1] + (b[1] - a[1]) * j / n, 100]); } return out; };

test('the route knows where in the world it is, to within a few metres over a long way', () => {
  const pts = line([[41.98, 2.82], [43.6, 3.9], [47.56, 13.65]], 40), w = whereabouts(layOut([pts])), end = pts.at(-1); assert.ok(Math.hypot((w.lat.at(-1) - end[0]) * M, (w.lon.at(-1) - end[1]) * M * 0.67) < 90);
  assert.equal(whereabouts({ d: [0, 1], turn: [0, 0], length: 1 }), null, 'a route saved before this has no exact places');
});
test('places land on the right side, at the right distance, and once', () => {
  const w = whereabouts(layOut([line([[46, 8], [46.05, 8]])])), { marks, towns, built } = findNear(w, [[46.02, 8.0005, 'C', 'Right'], [46.03, 7.998, 'W', 'Left'], [46.01, 8, 'P', 'Pass'], [46.01, 8.1, 'C', 'Too far'], [46.04, 8.001, 'f', 'Village']]);
  assert.deepEqual(marks.map((m) => [m.name, Math.sign(m.u)]).filter(([n]) => n !== 'Pass'), [['Right', 1], ['Left', -1]]); assert.ok(Math.abs(marks.find((m) => m.name === 'Right').s - 2224) < 30); assert.ok(marks.every((m) => Math.abs(m.u) <= 80)); assert.equal(towns[0].name, 'Village'); assert.equal(Math.max(...built), 0, 'no guessed houses on a real route');
});
test('the list that comes with the app has real places, and nothing is fetched', async () => {
  const was = globalThis.fetch; globalThis.fetch = () => { throw new Error('asked the internet'); }; try {
    const near = await placesOf(layOut([line([[47.40, 0.9], [47.41, 1.0], [47.33, 1.07]])])), names = namesOf(near).map((x) => x[1]); for (const n of ['Amboise', 'Château d\'Amboise', 'Château de Chenonceau']) assert.ok(names.includes(n), n); assert.deepEqual(near.marks.map((m) => m.s), near.marks.map((m) => m.s).sort((a, b) => a - b)); } finally { globalThis.fetch = was; }
});
test('a real route has landmarks, but no houses or churches nobody can vouch for', async () => {
  const track = layOut([line([[41.96, 2.81], [41.985, 2.824], [42.02, 2.83]])]), near = await placesOf(track); assert.ok(near.towns.some((t) => t.name === 'Girona')); assert.ok(near.marks.length > 0); assert.equal(Math.max(...near.built), 0); assert.equal(sightsOf(near, 0, track.length).length, near.marks.filter((m) => m.s < track.length).length);
});
test('no house stands on the road, and every landmark gets its place', () => {
  const R = makeRoute('stage'); R.near = inventPlaces(R, 46); let houses = 0, closest = 99; const flat = (u, along) => [u, 0, -along]; // a level, straight stretch
  for (let k = 0; k < 400; k++) { const b = buildings({ ...R, H: new Float64Array(R.n) }, k, 100, flat); if (!b) { assert.ok(builtAt(R.near, k * 100 + 50) < 0.15); continue; } houses += b.taken.length; assert.ok(b.taken.length >= sightsOf(R.near, k * 100, k * 100 + 100).length); for (let i = 0; i < b.data.length; i += EACH) { const x = Math.abs(b.data[i] + b.data[i + 7]); if (x < closest) closest = x; } assert.ok(b.data.every(Number.isFinite)); assert.ok(b.far <= b.all); }
  assert.ok(houses > 500, `${houses} houses`); assert.ok(closest > 3.5, `the closest wall is ${closest.toFixed(1)} m from the middle of the road`);
});
for (const kind of ['first', 'valley', 'stage']) test(`${ROUTES[kind].name} has made-up villages, the same ones every time`, () => {
  const R = makeRoute(kind), near = inventPlaces(R, ROUTES[kind].villages), names = [...near.towns, ...near.marks].map((x) => x.name); assert.deepEqual(inventPlaces(makeRoute(kind), ROUTES[kind].villages), near); assert.equal(new Set(names).size, names.length, 'no name twice'); assert.equal(builtAt(near, 0), 0, 'it starts in open country'); assert.ok(builtAt(near, R.length - 150) > 0.9, 'and ends in a village');
  assert.ok(near.towns.length >= R.length / 6500 && near.marks.length >= near.towns.length / 2); assert.ok(near.built.filter((x) => x > 0.3).length / near.built.length < 0.35, 'most of it is still countryside'); for (const m of near.marks) assert.ok(m.s > 0 && m.s < R.length && Number.isFinite(m.u)); for (const [s, name] of namesOf(near)) assert.ok(Number.isFinite(s) && name);
});
test('roads of any length and climbing get villages, and never a name twice', () => {
  const roads = [[1, 0], [1, 80], [3.9, 50], [4, 50], [20, 200], [100, 8000], [500, 40000]].map(([km, up]) => makeTrip('custom', { km, up }, 7)); roads.push(makeRoute('free', { km: 500, up: 7, down: 9, seed: 5 }));
  for (const R of roads) { const near = inventPlaces(R, 46), names = [...near.towns, ...near.marks].map((x) => x.name), what = `${R.length / 1000} km`; assert.equal(new Set(names).size, names.length, what); assert.equal(builtAt(near, 0), 0, what); assert.ok(builtAt(near, R.length - 100) > 0.9, what); for (const x of [...near.towns, ...near.marks]) assert.ok(x.s >= 0 && x.s < R.length, what); }
  assert.ok(inventPlaces(roads[5], 46).marks.some((m) => m.kind === 'P'), 'mountain passes on the long climbs'); assert.ok(!inventPlaces(roads[4], 46).marks.some((m) => m.kind === 'P'), 'none on gentle hills');
});
