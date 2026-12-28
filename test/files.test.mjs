import test from 'node:test'; import assert from 'node:assert/strict'; import { execFileSync } from 'node:child_process';
import { createRecorder } from '../src/record.js'; import { toFit, toGpx, toTcx, toCsv, crc, fileName, place, slug } from '../src/files.js';
import { makeRoute, roadAt, stepSpeed, simPower, ROUTES } from '../src/world.js';

function ride(kind = 'first', { seconds = 600, pauseAt = 300, speed = 0, level = 5 } = {}) { // rides a real route through the real recorder
  const R = makeRoute(kind), st = { s: 0, v: 0, up: 0, down: 0, time: 0, joules: 0 }; let wall = Date.UTC(2026, 11, 23, 23, 30, 0, 400);
  const rec = createRecorder(() => { const r = roadAt(R, st.s); return [st.s, st.v, simPower(level, 65), 65.4, level, 4, 0.5, r.y, r.grade, r.x, r.z, 0]; }, async () => {}, () => wall);
  for (let i = 0; i < seconds * 4 && st.s < R.length; i++) {
    if (i === pauseAt * 4) { rec.tick(0.25, false); wall += 120000; }
    const r = roadAt(R, st.s); st.v = speed || stepSpeed(st.v, simPower(level, 65), r.grade, 85, 0.25); st.s = Math.min(R.length, st.s + st.v * 0.25);
    const rise = roadAt(R, st.s).y - r.y; st.up += Math.max(0, rise); st.down += Math.max(0, -rise); st.time += 0.25; st.joules += simPower(level, 65) * 0.25; wall += 250; rec.tick(0.25, true);
  }
  rec.stop();
  return { route: kind, name: ROUTES[kind].name, tz: 120, simulated: false, start: rec.samples[0][0], end: rec.samples.at(-1)[0], totals: { distance: st.s, time: st.time, joules: st.joules, up: st.up, down: st.down }, samples: rec.samples };
}

function readFit(b) { // a small reader written from the FIT layout
  const v = new DataView(b.buffer, b.byteOffset, b.length), out = [], defs = {};
  assert.equal(String.fromCharCode(...b.slice(8, 12)), '.FIT'); assert.equal(v.getUint32(4, true) + 16, b.length);
  assert.equal(crc(b, 0, 12), v.getUint16(12, true)); assert.equal(crc(b), 0, 'a file followed by its own checksum gives 0');
  let n = 14;
  while (n < b.length - 2) {
    const h = b[n++], id = h & 15;
    if (h & 0x40) { const f = [], num = v.getUint16(n + 2, true), k = b[n + 4]; n += 5; for (let i = 0; i < k; i++, n += 3) f.push([b[n], b[n + 1], b[n + 2]]); defs[id] = { num, f }; }
    else { const m = { num: defs[id].num }; for (const [k, size, ty] of defs[id].f) { m[k] = size === 10 ? [0, 2, 4, 6, 8].map((i) => v.getUint16(n + i, true)) : ty === 0x83 ? v.getInt16(n, true) : size === 1 ? b[n] : size === 2 ? v.getUint16(n, true) : v.getUint32(n, true); n += size; } out.push(m); }
  }
  assert.equal(n, b.length - 2); return out;
}
const R = ride();

test('recorder: one reading a second, a gap for the pause, totals agree', () => {
  const S = R.samples;
  for (let i = 1; i < S.length; i++) { const gap = S[i][0] - S[i - 1][0]; assert.ok(S[i][13] ? gap >= 120 : gap === 1, `gap ${gap} at ${i}`); assert.ok(S[i][1] >= S[i - 1][1]); }
  assert.equal(S.filter((s) => s[13]).length, 2); assert.ok(Math.abs(S.length - 600) <= 2); assert.equal(S.at(-1)[1], R.totals.distance);
});
test('recorder: a failed save is retried with everything missing from it', async () => {
  const from = []; let ok = false; const rec = createRecorder(() => Array(12).fill(1), async (f) => { from.push(f); if (!ok) throw new Error('full'); }, () => 1e12);
  for (let i = 0; i < 12; i++) rec.tick(1, true);
  await rec.save(); assert.match(rec.error.message, /full/); ok = true;
  await rec.save(); assert.equal(rec.error, null); assert.equal(from.at(-1), 0, from.join());
  await rec.save(); assert.equal(from.at(-1), rec.samples.length - 1);
});
test('FIT', () => {
  assert.equal(crc(new TextEncoder().encode('123456789')), 0xBB3D, 'standard CRC-16 check value');
  const m = readFit(toFit(R)), of = (n) => m.filter((x) => x.num === n), [s] = of(18), [l] = of(19), rec = of(20), S = R.samples;
  assert.deepEqual([m[0].num, m[0][0], of(18).length, of(19).length, of(34).length, rec.length], [0, 4, 1, 1, 1, S.length]);
  assert.deepEqual(of(21).map((e) => e[1]), [0, 4, 0, 4]); assert.deepEqual([s[5], s[6]], [2, 6]);
  assert.equal(rec[0][253] + 631065600, S[0][0]); assert.equal(s[9], Math.round(R.totals.distance * 100)); assert.equal(rec.at(-1)[5], s[9]);
  assert.equal(s[8], R.totals.time * 1000); assert.ok(s[7] >= s[8] + 119000); for (const k of [7, 8, 9]) assert.equal(s[k], l[k]);
  assert.equal(s[20], simPower(5, 65)); assert.deepEqual([rec[50][7], rec[50][4], rec[50][10]], [simPower(5, 65), 65, 5]);
  assert.equal(of(34)[0][5] - of(34)[0][253], 7200);
  for (let i = 2; i < m.length; i++) if (m[i - 1][253]) assert.ok(m[i][253] >= m[i - 1][253], 'in time order');
  const unknown = { ...R, samples: R.samples.map((x) => x.map((y, i) => (i === 5 ? null : y))) };
  assert.equal(readFit(toFit(unknown)).find((x) => x.num === 20)[10], 255, 'unknown knob level');
});
// xmllint comes with macOS but not with Windows; GitHub installs it, so there the check always runs.
const lint = (s) => { try { execFileSync('xmllint', ['--noout', '-'], { input: s }); } catch (e) { if (e.code !== 'ENOENT' || process.env.CI) throw e; } };
test('GPX', () => {
  const g = toGpx({ ...R, name: 'A & <B>' }); lint(g); assert.equal(g.match(/<trkseg>/g).length, 2); assert.equal(g.match(/<trkpt/g).length, R.samples.length); assert.match(g, /A &#38; &#60;B&#62;/);
  const p = [...g.matchAll(/lat="([^"]+)" lon="([^"]+)"/g)].map((x) => [x[1], x[2]].map((d) => d * Math.PI / 180)); let d = 0;
  for (let i = 1; i < p.length; i++) { const [a, b] = [p[i - 1], p[i]], h = Math.sin((b[0] - a[0]) / 2) ** 2 + Math.cos(a[0]) * Math.cos(b[0]) * Math.sin((b[1] - a[1]) / 2) ** 2; d += 2 * 6371008.8 * Math.asin(Math.sqrt(h)); }
  assert.ok(Math.abs(d / R.totals.distance - 1) < 0.01, `distance from the points ${d}, ridden ${R.totals.distance}`);
});
test('TCX', () => {
  const x = toTcx(R); lint(x); assert.equal(x.match(/<Trackpoint>/g).length, R.samples.length); assert.match(x, /<Id>2026-12-23T23:30:00Z<\/Id>/);
  assert.match(x, new RegExp(`<x:Watts>${simPower(5, 65)}<`)); assert.doesNotMatch(x + toGpx(R), /NaN|undefined|Infinity|\de-\d/);
});
test('CSV', () => { const rows = toCsv(R).trimEnd().split('\n').map((l) => l.split(',')); assert.equal(rows.length, R.samples.length + 1); assert.ok(rows.every((r) => r.length === rows[0].length)); assert.equal(Number(rows.at(-1)[1]), R.end - R.start); });
test('file name uses the rider\'s own date', () => assert.equal(fileName(R, 'fit'), 'velohaze-2026-12-24-0130-first.fit'));
test('a whole 300 km stage: quick to make, small enough to upload', () => {
  const L = ride('stage', { seconds: 60 * 3600, pauseAt: 9000, speed: 5.5 }); assert.ok(L.totals.distance > 299999);
  for (const [k, f] of Object.entries({ toFit, toGpx, toTcx, toCsv })) { const t = performance.now(), size = f(L).length / 1e6, ms = performance.now() - t; console.log(`${k}: ${L.samples.length} readings, ${size.toFixed(1)} MB, ${ms.toFixed(0)} ms`); assert.ok(size < 25 && ms < 3000); }
  const [lat, lon] = place(L.samples.at(-1)); assert.ok(lat < -45 && lat > -49 && lon < -124 && lon > -126);
});
test('names of added routes are safe in file names', () => { assert.equal(slug('Col de l\'Iséran / 2770 m'), 'col-de-l-iseran-2770-m'); assert.equal(slug('東京'), 'my-route'); assert.match(fileName({ ...R, route: 'gpx-1x', slug: slug('../My Loop') }, 'gpx'), /-0130-my-loop\.gpx$/); });

const H = { ...R, totals: { ...R.totals, ftp: 200 }, samples: R.samples.map((s, i) => [...s, i % 50 === 7 ? null : 120 + i % 40, i < 300 ? 49 : null, i % 2 ? [500, 510] : i === 4 ? [1, 2, 3, 4, 5, 6] : null]) };
test('heart rate, balance and beat gaps reach every file', () => {
  const m = readFit(toFit(H)), of = (n) => m.filter((x) => x.num === n), rec = of(20), [s] = of(18), [l] = of(19); assert.deepEqual([rec[1][3], rec[7][3], rec[1][30], rec[400][30]], [121, 255, 0x80 | 51, 255]); assert.deepEqual([s[17], l[16]], [159, 159]); assert.ok(s[16] > 135 && s[16] < 142 && s[16] === l[15]);
  const np = simPower(5, 65); assert.deepEqual([s[34], l[33], s[36], s[45]], [np, np, Math.round(np / 200 * 1000), 200]); assert.equal(s[35], Math.round(600 * np * np / 200 / (200 * 3600) * 1000));
  const gaps = of(78); assert.deepEqual(gaps[0][0], [500, 510, 65535, 65535, 65535]); const six = gaps.findIndex((g) => g[0][0] === 1); assert.deepEqual([gaps[six][0], gaps[six + 1][0]], [[1, 2, 3, 4, 5], [6, 65535, 65535, 65535, 65535]]);
  const g = toGpx(H), x = toTcx(H), c = toCsv(H).split('\n'); lint(g); lint(x); assert.equal(g.match(/<gpxtpx:hr>/g).length, H.samples.filter((s) => s[14]).length); assert.match(x, /<Calories>\d+<\/Calories><AverageHeartRateBpm><Value>\d+<\/Value><\/AverageHeartRateBpm><MaximumHeartRateBpm><Value>159</); assert.match(x, /<\/DistanceMeters><HeartRateBpm><Value>120<\/Value><\/HeartRateBpm><Cadence>/);
  assert.match(c[0], /surface,heart_rate_bpm,lr_balance_pct,rr_ms$/); assert.match(c[2], /,121,49,500;510$/); assert.ok(c.slice(0, -1).every((r) => r.split(',').length === c[0].split(',').length)); assert.doesNotMatch(g + x + c.join(), /NaN|undefined|null/);
});
test('rides saved before heart rate existed still export, with nothing made up', () => {
  assert.ok(R.samples.every((s) => s.length === 14)); const m = readFit(toFit(R)), s = m.find((x) => x.num === 18), r = m.find((x) => x.num === 20); assert.deepEqual([r[3], r[30], s[16], s[17], s[35], s[36], s[45]], [255, 255, 255, 255, 65535, 65535, 65535]); assert.ok(!m.some((x) => x.num === 78));
  assert.doesNotMatch(toGpx(R) + toTcx(R), /gpxtpx:hr|HeartRate/); assert.match(toCsv(R).split('\n')[1], /road,,,$/);
});
test('recorder: beat gaps from the last second survive a pause', () => {
  let wall = 1e12, rr = [800]; const rec = createRecorder(() => { const out = [...Array(12).fill(1), 140, 50, rr]; rr = null; return out; }, async () => {}, () => wall);
  rec.tick(1, true); rr = [810]; rec.stop(); assert.deepEqual(rec.samples[0].slice(13), [1, 140, 50, [800, 810]]);
});
