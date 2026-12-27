// The companion apps must send exactly these bytes. This checks that Velohaze reads them back as the same heart rate.
import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync } from 'node:fs'; import { heartRate } from '../src/decode.js';
const examples = JSON.parse(readFileSync(new URL('./heart-rate-messages.json', import.meta.url)));
test('Velohaze reads every example message', () => {
  for (const { bpm, hex } of examples) assert.deepEqual(heartRate(new DataView(Uint8Array.from(hex.split(' '), (h) => parseInt(h, 16)).buffer)), { heartRate: bpm }, hex);
});
