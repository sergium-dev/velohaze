import test from 'node:test'; import assert from 'node:assert/strict'; import { createRecorder } from '../src/record.js';
test('saves never overlap, and the ones that wait are written together', async () => {
  let open = 0, most = 0, clock = 0; const from = [], rec = createRecorder(() => [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], async (f) => { from.push(f); most = Math.max(most, ++open); await new Promise((r) => setTimeout(r, 5)); open--; }, () => clock);
  for (let i = 0; i < 3000; i++) { clock += 100; rec.tick(0.1, true); } rec.stop(); await rec.save(); assert.equal(most, 1); assert.ok(from.length <= 3, `${from.length} writes`); assert.equal(from[0], 0); for (let i = 1; i < from.length; i++) assert.ok(from[i] >= from[i - 1] && from[i] < rec.samples.length);
});
