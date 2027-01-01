import test from 'node:test'; import assert from 'node:assert/strict'; import { importGpx, trackRoute, readGpx, decode, clashes } from '../src/gpx.js'; import { makeCues, cueIndex, stepSpeed, simPower, roadAt, rng } from '../src/world.js'; import { toGpx } from '../src/files.js';
const enc = (s) => new TextEncoder().encode(s), M = 111195, prefs = { flat: 4, climb: 8, max: 11 };
const pt = ([la, lo, e], tag = 'trkpt') => `<${tag} lat="${la.toFixed(7)}" lon="${lo.toFixed(7)}">${e === null ? '' : `<ele>${e.toFixed(1)}</ele>`}<time>2025-06-01T08:00:00Z</time></${tag}>`;
const gpx = (parts, name = 'Test') => `<?xml version="1.0"?><gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>${name}</name>${parts.map((p) => `<trkseg>${p.map((x) => pt(x)).join('')}</trkseg>`).join('')}</trk></gpx>`;
function walk(steps, start = [46, 8, 800]) { let [la, lo, e] = start; const out = [[la, lo, e]]; for (const [heading, grade, len] of steps) for (let i = 0; i < len / 10; i++) { la += Math.cos(heading) * 10 / M; lo += Math.sin(heading) * 10 / (M * Math.cos(la * Math.PI / 180)); e += grade / 10; out.push([la, lo, e]); } return out; }
const open = (text) => { const r = importGpx(enc(text), 'file.gpx'); return { ...r, R: trackRoute(r.id, r.track, r.seed) }; };
const sound = (R) => { for (let i = 0; i < R.n; i++) { assert.ok(Number.isFinite(R.X[i] + R.Y[i] + R.Z[i] + R.G[i] + R.H[i]), 'numbers at ' + i); if (i) { assert.ok(Math.abs(Math.hypot(R.X[i] - R.X[i - 1], R.Z[i] - R.Z[i - 1]) - 5) < 0.001, 'even steps'); assert.ok(Math.abs(R.H[i] - R.H[i - 1]) <= 0.42, 'no bend tighter than 12 m'); } assert.ok(Math.abs(R.G[i]) <= 22); } assert.equal(clashes(R).length, 0, 'the road never runs into itself'); let s = 0; for (const g of R.segs) { assert.ok(Math.abs(g.s - s) < 0.01 && g.len > 0); s += g.len; } assert.ok(s >= R.length + 1000); };
const heightAt = (R, s) => roadAt(R, s).y + 200;

test('hills and distance match the file', () => {
  const { R, name, climb } = open(gpx([walk([[0, 0, 2000], [0.5, 6, 5000], [1, -5, 4000], [0.2, 0, 1000]])], 'Col &amp; &#233;tape')); sound(R);
  assert.equal(name, 'Col & étape'); assert.ok(Math.abs(R.length - 12000) < 15, 'length ' + R.length); assert.ok(Math.abs(climb - 300) < 6, 'climb ' + climb);
  assert.ok(Math.abs(heightAt(R, 7000) - 1100) < 6); assert.ok(Math.abs(heightAt(R, 11999) - 900) < 3); assert.ok(Math.abs(R.G[800] - 6) < 0.1); assert.ok(Math.abs(R.G[1900] + 5) < 0.1);
  const cues = makeCues(R, prefs).filter((c) => c.s < R.length); assert.deepEqual(cues.map((c) => c.level), [4, 7, 1, 4]);
});
const turned = (R, a, b) => R.H[Math.round(b / 5)] - R.H[Math.round(a / 5)];
test('bends follow the file: corners, hairpins and the way the road heads', () => {
  const { R } = open(gpx([walk([[0, 0, 1500], [Math.PI / 2, 0, 1500]])])); sound(R); assert.ok(Math.abs(R.H[100]) < 0.02 && Math.abs(turned(R, 1400, 1600) - Math.PI / 2) < 0.05, 'a right angle is a right angle'); assert.ok(Math.abs(R.X[600] - 1500) < 25 && Math.abs(R.Z[600] + 1500) < 25, 'and it ends up in the right place');
  const pins = []; for (let i = 0; i < 24; i++) pins.push([i % 2 ? -1.35 : 1.35, 8, 300]); const climb = open(gpx([walk(pins)])).R; sound(climb); for (let i = 1; i < 24; i++) assert.ok(Math.abs(Math.abs(turned(climb, i * 300 - 100, i * 300 + 100)) - 2.7) < 0.15, `hairpin ${i} turns ${turned(climb, i * 300 - 100, i * 300 + 100)}`); assert.equal(Math.max(...climb.give), 0, 'nothing had to be opened out');
});
test('laps, riding back and loops under a bridge never run into themselves', () => {
  const lap = (n, each) => Array.from({ length: n }, (_, i) => [i * 2 * Math.PI / 36, 0, each]), back = [[0, 3, 4000], [Math.PI, -3, 4000]], knot = [[0, 1, 1000], ...Array.from({ length: 27 }, (_, i) => [i * Math.PI / 18, 2, 20]), [1.5 * Math.PI, 1, 1500]];
  for (const w of [walk(lap(360, 10)), walk(lap(144, 100)), walk(back), walk(knot)]) { const { R } = open(gpx([w])); sound(R); }
  const { R } = open(gpx([walk(back)])); assert.ok(Math.abs(Math.abs(turned(R, 3800, 4200)) - Math.PI) < 0.2, 'turning round is turning round');
});
test('shaky recordings of a straight road stay straight', () => {
  const r = rng(4), w = walk([[0.7, 0, 6000]]).map(([a, b, e]) => [a + (r() - 0.5) * 6 / M, b + (r() - 0.5) * 6 / M, e]), { R } = open(gpx([w])); sound(R); assert.ok(Math.min(...R.limit) > 25, `slowed to ${Math.min(...R.limit)} m/s`);
});
test('you slow down for a hairpin, in time, and not for an ordinary bend', () => {
  const { R } = open(gpx([walk([[0, -8, 1500], [2.8, -8, 1500]])])), at = R.limit.indexOf(Math.min(...R.limit)) * 5; assert.ok(Math.abs(at - 1500) < 40 && Math.min(...R.limit) > 6 && Math.min(...R.limit) < 11, `${Math.min(...R.limit)} m/s at ${at} m`);
  for (let i = 1; i < R.n; i++) assert.ok(R.limit[i - 1] ** 2 - R.limit[i] ** 2 <= 2 * 2.5 * 5 + 0.01, 'braking is gentle'); assert.ok(R.limit[150] > 50, 'free to fly before it'); assert.ok(Math.min(...open(gpx([walk([[0, -8, 1500], [0.4, -8, 1500]])])).R.limit) > 11);
});
test('noisy recording: few knob changes, sensible climbing', () => {
  const r = rng(5), clean = walk([[0.3, 0.4, 20000]]), R0 = clean.map(([a, b, e]) => [a + (r() - 0.5) * 3 / M, b + (r() - 0.5) * 3 / M, Math.round(e + (r() - 0.5) * 2)]); const still = Array.from({ length: 500 }, () => [R0[900][0] + (r() - 0.5) * 2 / M, R0[900][1], R0[900][2]]); R0.splice(900, 0, ...still); R0.splice(500, 0, [47, 9, 0]);
  const { R, climb } = open(gpx([R0])); sound(R); assert.ok(Math.abs(R.length - 20000) < 900, 'length ' + R.length); assert.ok(climb > 60 && climb < 160, 'climb ' + climb); assert.ok(makeCues(R, prefs).length <= 8, 'changes ' + makeCues(R, prefs).length);
});
test('a gap in the recording is closed, on the ground and in height', () => { const a = walk([[0, 1, 3000]]), b = walk([[0, 1, 3000]], [46.5, 8, 2000]), { R, track } = open(gpx([a, b])); sound(R); assert.equal(track.skipped, 1); assert.ok(Math.abs(R.length - 6000) < 10); assert.ok(Math.abs(heightAt(R, 5999) - 860) < 4, String(heightAt(R, 5999))); });
test('missing heights', () => { const w = walk([[0, 4, 3000]]); let r = open(gpx([w.map(([a, b]) => [a, b, null])])); sound(r.R); assert.ok(r.track.flat && r.climb === 0); r = open(gpx([w.map((x, i) => (i % 50 ? [x[0], x[1], null] : x))])); assert.ok(!r.track.flat && Math.abs(r.climb - 120) < 5, 'partly missing ' + r.climb); });
test('other ways files are written', () => {
  const w = walk([[0, 0, 1000]]), body = w.map((x) => pt(x, 'rtept')).join('');
  assert.equal(readGpx(`<gpx><rte><name><![CDATA[A & <b>]]></name>${body}</rte></gpx>`).name, 'A &');
  assert.equal(readGpx(`<gpx><metadata><name>Meta</name></metadata><rte>${body}</rte></gpx>`).name, 'Meta');
  const odd = readGpx(`<g:gpx xmlns:g="x"><!-- <trkpt lat="1" lon="1"/> --><g:trk><g:trkseg><g:trkpt lon='8' lat='46'><g:ele> 12.5 </g:ele></g:trkpt><g:trkpt lat="46.1" lon="8"/><g:trkpt lat="46.2" lon="8"><g:ele>30</g:ele></g:trkpt><g:trkpt lat="abc" lon="8"/></g:trkseg></g:trk></g:gpx>`); assert.deepEqual(odd.parts, [[[46, 8, 12.5], [46.1, 8, null], [46.2, 8, 30]]]);
  const u16 = new Uint8Array(new Uint16Array([0xFEFF, ...[...'<gpx>é'].map((c) => c.charCodeAt(0))]).buffer); assert.match(decode(u16), /<gpx>é/);
  assert.equal(importGpx(enc(gpx([w], '')), 'my_sunday_loop.GPX').name, 'my sunday loop'); assert.equal(importGpx(enc(gpx([w]))).id, importGpx(enc(gpx([w], 'Renamed'))).id);
});
test('crossing the date line', () => { const { R } = open(gpx([walk([[Math.PI / 2, 0, 5000]], [-17, 179.98, 10]).map(([a, b, e]) => [a, b > 180 ? b - 360 : b, e])])); sound(R); assert.ok(Math.abs(R.length - 5000) < 10); });
test('files that can\'t be ridden say why', () => { const w = walk([[0, 0, 200]]); for (const [t, why] of [['hello', /isn't a GPX/], ['<html></html>', /isn't a GPX/], ['<gpx></gpx>', /no route/], ['<gpx><wpt lat="1" lon="2"/></gpx>', /only has separate places/], [gpx([w]), /shorter than 500/], [gpx([[[0.1, 0, 0], [20, 0, 0]]]), /longer than 1,000/], [gpx([[[46, 8, 1]]]), /shorter/]]) assert.throws(() => importGpx(enc(t)), why); });
test('a long file is quick, and riding it never stalls', () => {
  const steps = [], r = rng(9); for (let i = 0; i < 300; i++) steps.push([r() * 6, (r() - 0.5) * 14, 1000]); const text = gpx([walk(steps)]), t0 = performance.now(), { R } = open(text), ms = performance.now() - t0; sound(R);
  const cues = makeCues(R, prefs); let s = 0, v = 0, t = 0; while (s < 60000 && t < 60000) { v = stepSpeed(v, simPower(cues[cueIndex(cues, s)].level, 60), R.G[Math.floor(s / 5)], 85, 0.5); s += v * 0.5; t += 0.5; }
  const each = t / cues.filter((c) => c.s < s).length; console.log(`300 km, ${(text.length / 1e6).toFixed(1)} MB: ${ms.toFixed(0)} ms, a knob change every ${each.toFixed(0)} s, ${cues.length} in all`); assert.ok(ms < 3000 && s >= 60000 && each > 40);
});
